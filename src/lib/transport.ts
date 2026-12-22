import type { ChatMessage, PeerPresence, UserProfile, WirePayload } from '../types';
import { arrayBufferToBase64, base64ToUint8Array, makeId } from './format';

const CHUNK_SIZE = 64 * 1024; // 64 KB chunks for smooth progress & WebRTC DataChannel compatibility
const BC_NAME = 'namechat_local_channel_v1';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface IncomingTransfer {
  transferId: string;
  fromPeerId: string;
  message: Omit<ChatMessage, 'conversationId' | 'status' | 'transferProgress' | 'transport'>;
  totalChunks: number;
  totalSize: number;
  chunks: Map<number, Uint8Array>;
  groupMeta?: {
    groupId: string;
    title: string;
    color: string;
    members: Array<{ peerId: string; name: string; color: string }>;
  };
  transport: 'p2p' | 'relay' | 'tab';
}

export interface TransportCallbacks {
  onConnectionState: (state: 'connected' | 'reconnecting' | 'local-only') => void;
  onPeersChange: (peers: PeerPresence[]) => void;
  onIncomingPayload: (
    fromPeerId: string,
    payload: WirePayload,
    transport: 'p2p' | 'relay' | 'tab'
  ) => void;
  onMediaReceiveStart: (
    fromPeerId: string,
    message: Omit<ChatMessage, 'conversationId' | 'status' | 'transferProgress' | 'transport'>,
    transport: 'p2p' | 'relay' | 'tab',
    groupMeta?: {
      groupId: string;
      title: string;
      color: string;
      members: Array<{ peerId: string; name: string; color: string }>;
    }
  ) => void;
  onMediaReceiveProgress: (messageId: string, progress: number) => void;
  onMediaReceiveComplete: (
    fromPeerId: string,
    message: Omit<ChatMessage, 'conversationId' | 'status' | 'transferProgress' | 'transport'>,
    blob: Blob,
    transport: 'p2p' | 'relay' | 'tab',
    groupMeta?: {
      groupId: string;
      title: string;
      color: string;
      members: Array<{ peerId: string; name: string; color: string }>;
    }
  ) => void;
}

export class LocalMeshTransport {
  private profile: UserProfile;
  private callbacks: TransportCallbacks;
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private reconnectTimer: number | null = null;
  private destroyed = false;

  private wsPeers = new Map<string, PeerPresence>();
  private tabPeers = new Map<string, { info: PeerPresence; lastSeen: number }>();
  private tabHeartbeat: number | null = null;

  private rtcPeers = new Map<string, RTCPeerConnection>();
  private dataChannels = new Map<string, RTCDataChannel>();
  private incomingTransfers = new Map<string, IncomingTransfer>();

  constructor(profile: UserProfile, callbacks: TransportCallbacks) {
    this.profile = profile;
    this.callbacks = callbacks;
  }

  public start(): void {
    this.destroyed = false;
    this.setupBroadcastChannel();
    this.connectWebSocket();
  }

  public updateProfile(profile: UserProfile): void {
    this.profile = profile;
    this.announceWs();
    this.announceTab();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.tabHeartbeat !== null) {
      window.clearInterval(this.tabHeartbeat);
      this.tabHeartbeat = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'tab:leave', peerId: this.profile.peerId });
      } catch {
        // ignore
      }
      this.bc.close();
      this.bc = null;
    }
    for (const pc of this.rtcPeers.values()) {
      pc.close();
    }
    this.rtcPeers.clear();
    this.dataChannels.clear();
  }

  public isPeerP2PConnected(peerId: string): boolean {
    const dc = this.dataChannels.get(peerId);
    return !!dc && dc.readyState === 'open';
  }

  private emitPeers(): void {
    const merged = new Map<string, PeerPresence>();
    const now = Date.now();

    for (const [id, entry] of this.tabPeers.entries()) {
      if (now - entry.lastSeen > 12000) {
        this.tabPeers.delete(id);
        continue;
      }
      if (id === this.profile.peerId) continue;
      merged.set(id, {
        ...entry.info,
        source: 'local-tab',
        p2pConnected: this.isPeerP2PConnected(id),
      });
    }

    for (const [id, peer] of this.wsPeers.entries()) {
      if (id === this.profile.peerId) continue;
      merged.set(id, {
        ...peer,
        source: merged.has(id) ? 'local-tab' : 'online',
        p2pConnected: this.isPeerP2PConnected(id),
      });
    }

    const list = Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
    this.callbacks.onPeersChange(list);
  }

  // --- BroadcastChannel (instant same-device tab sync even offline) ---
  private setupBroadcastChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(BC_NAME);
      this.bc.onmessage = (event) => {
        const msg = event.data as Record<string, unknown>;
        if (!msg || typeof msg.type !== 'string') return;
        const from = typeof msg.from === 'string' ? msg.from : '';
        if (from === this.profile.peerId) return;

        if (msg.type === 'tab:hello' && msg.info) {
          const info = msg.info as PeerPresence;
          if (info.peerId === this.profile.peerId) return;
          const isNew = !this.tabPeers.has(info.peerId);
          this.tabPeers.set(info.peerId, { info, lastSeen: Date.now() });
          this.emitPeers();
          if (isNew) {
            this.announceTab();
          }
          return;
        }

        if (msg.type === 'tab:leave' && typeof msg.peerId === 'string') {
          this.tabPeers.delete(msg.peerId);
          this.emitPeers();
          return;
        }

        if (msg.type === 'tab:direct' && msg.to === this.profile.peerId && msg.payload) {
          this.handleWirePayload(from, msg.payload as WirePayload, 'tab');
          return;
        }

        if (
          msg.type === 'tab:group' &&
          Array.isArray(msg.targets) &&
          msg.targets.includes(this.profile.peerId) &&
          msg.payload
        ) {
          this.handleWirePayload(from, msg.payload as WirePayload, 'tab');
        }
      };

      this.announceTab();
      this.tabHeartbeat = window.setInterval(() => {
        this.announceTab();
        this.emitPeers();
      }, 4000);
    } catch {
      this.bc = null;
    }
  }

  private announceTab(): void {
    if (!this.bc) return;
    try {
      this.bc.postMessage({
        type: 'tab:hello',
        from: this.profile.peerId,
        info: {
          peerId: this.profile.peerId,
          name: this.profile.name,
          color: this.profile.color,
          avatar: this.profile.avatar,
          about: this.profile.about,
          vibe: this.profile.vibe,
          joinedAt: Date.now(),
        },
      });
    } catch {
      // ignore
    }
  }

  // --- Stateless WebSocket Signaling / Ephemeral Relay ---
  private connectWebSocket(): void {
    if (this.destroyed) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.destroyed) {
          ws.close();
          return;
        }
        this.callbacks.onConnectionState('connected');
        this.announceWs();
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'presence:list' && Array.isArray(msg.peers)) {
          this.wsPeers.clear();
          for (const p of msg.peers as PeerPresence[]) {
            if (p && p.peerId && p.peerId !== this.profile.peerId) {
              this.wsPeers.set(p.peerId, p);
            }
          }
          // Prune closed RTC connections for departed peers
          for (const peerId of Array.from(this.rtcPeers.keys())) {
            if (!this.wsPeers.has(peerId)) {
              this.closeRtcPeer(peerId);
            }
          }
          this.emitPeers();
          return;
        }

        if ((type === 'direct' || type === 'group') && typeof msg.from === 'string' && msg.payload) {
          this.handleWirePayload(msg.from, msg.payload as WirePayload, 'relay');
        }
      };

      ws.onclose = () => {
        if (this.destroyed) return;
        this.callbacks.onConnectionState(this.bc ? 'local-only' : 'reconnecting');
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        // onclose will handle retry
      };
    } catch {
      this.callbacks.onConnectionState(this.bc ? 'local-only' : 'reconnecting');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket();
    }, 2500);
  }

  public requestPresence(): void {
    this.sendWsRaw({ type: 'presence:request' });
    this.announceTab();
  }

  private announceWs(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'presence:join',
        peerId: this.profile.peerId,
        name: this.profile.name,
        color: this.profile.color,
        avatar: this.profile.avatar,
        about: this.profile.about,
        vibe: this.profile.vibe,
      })
    );
  }

  private sendWsRaw(data: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  // --- WebRTC Peer-to-Peer DataChannel (direct device-to-device transfer) ---
  public ensureP2PConnection(remotePeerId: string): void {
    if (typeof RTCPeerConnection === 'undefined') return;
    if (remotePeerId === this.profile.peerId) return;
    if (this.rtcPeers.has(remotePeerId)) return;

    // Avoid glare: only the lexicographically smaller peerId initiates
    const shouldInitiate = this.profile.peerId < remotePeerId;
    if (!shouldInitiate) return;

    const pc = this.createPeerConnection(remotePeerId);
    const dc = pc.createDataChannel('namechat', { ordered: true });
    this.bindDataChannel(remotePeerId, dc);

    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer).then(() => offer))
      .then((offer) => {
        this.sendSignal(remotePeerId, { kind: 'rtc:offer', sdp: offer });
      })
      .catch(() => {
        this.closeRtcPeer(remotePeerId);
      });
  }

  private createPeerConnection(remotePeerId: string): RTCPeerConnection {
    const existing = this.rtcPeers.get(remotePeerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    this.rtcPeers.set(remotePeerId, pc);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal(remotePeerId, {
          kind: 'rtc:ice',
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.ondatachannel = (ev) => {
      this.bindDataChannel(remotePeerId, ev.channel);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') {
        this.closeRtcPeer(remotePeerId);
        this.emitPeers();
      }
    };

    return pc;
  }

  private bindDataChannel(remotePeerId: string, dc: RTCDataChannel): void {
    dc.onopen = () => {
      this.dataChannels.set(remotePeerId, dc);
      this.emitPeers();
    };
    dc.onclose = () => {
      if (this.dataChannels.get(remotePeerId) === dc) {
        this.dataChannels.delete(remotePeerId);
        this.emitPeers();
      }
    };
    dc.onmessage = (ev) => {
      try {
        const payload = JSON.parse(String(ev.data)) as WirePayload;
        this.handleWirePayload(remotePeerId, payload, 'p2p');
      } catch {
        // ignore
      }
    };
  }

  private closeRtcPeer(remotePeerId: string): void {
    const dc = this.dataChannels.get(remotePeerId);
    if (dc) {
      dc.onopen = null;
      dc.onclose = null;
      dc.onmessage = null;
      try {
        dc.close();
      } catch {
        // ignore
      }
      this.dataChannels.delete(remotePeerId);
    }
    const pc = this.rtcPeers.get(remotePeerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ondatachannel = null;
      pc.onconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        // ignore
      }
      this.rtcPeers.delete(remotePeerId);
    }
  }

  private sendSignal(remotePeerId: string, payload: WirePayload): void {
    this.sendWsRaw({
      type: 'direct',
      to: remotePeerId,
      payload,
    });
  }

  // --- Unified Incoming Handler ---
  private async handleWirePayload(
    fromPeerId: string,
    payload: WirePayload,
    transport: 'p2p' | 'relay' | 'tab'
  ): Promise<void> {
    if (payload.kind === 'rtc:offer') {
      try {
        const pc = this.createPeerConnection(fromPeerId);
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal(fromPeerId, { kind: 'rtc:answer', sdp: answer });
      } catch {
        this.closeRtcPeer(fromPeerId);
      }
      return;
    }

    if (payload.kind === 'rtc:answer') {
      const pc = this.rtcPeers.get(fromPeerId);
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      } catch {
        this.closeRtcPeer(fromPeerId);
      }
      return;
    }

    if (payload.kind === 'rtc:ice') {
      const pc = this.rtcPeers.get(fromPeerId);
      if (!pc) return;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch {
        // ignore late candidate
      }
      return;
    }

    if (payload.kind === 'media:start') {
      this.incomingTransfers.set(payload.transferId, {
        transferId: payload.transferId,
        fromPeerId,
        message: payload.message,
        totalChunks: payload.totalChunks,
        totalSize: payload.totalSize,
        chunks: new Map(),
        groupMeta: payload.groupMeta,
        transport,
      });
      this.callbacks.onMediaReceiveStart(fromPeerId, payload.message, transport, payload.groupMeta);
      return;
    }

    if (payload.kind === 'media:chunk') {
      const transfer = this.incomingTransfers.get(payload.transferId);
      if (!transfer) return;
      transfer.chunks.set(payload.index, base64ToUint8Array(payload.data));
      const progress = Math.min(
        99,
        Math.round((transfer.chunks.size / Math.max(1, transfer.totalChunks)) * 100)
      );
      this.callbacks.onMediaReceiveProgress(transfer.message.id, progress);
      return;
    }

    if (payload.kind === 'media:complete') {
      const transfer = this.incomingTransfers.get(payload.transferId);
      if (!transfer) return;
      this.incomingTransfers.delete(payload.transferId);

      const ordered: BlobPart[] = [];
      for (let i = 0; i < transfer.totalChunks; i++) {
        const chunk = transfer.chunks.get(i);
        if (chunk) {
          ordered.push(new Uint8Array(chunk));
        }
      }
      const mime = transfer.message.media?.mimeType || 'application/octet-stream';
      const blob = new Blob(ordered, { type: mime });
      this.callbacks.onMediaReceiveComplete(
        transfer.fromPeerId,
        transfer.message,
        blob,
        transfer.transport,
        transfer.groupMeta
      );
      return;
    }

    this.callbacks.onIncomingPayload(fromPeerId, payload, transport);
  }

  // --- Unified Outgoing Send (Prefers direct P2P -> BroadcastChannel -> Ephemeral Relay) ---
  public sendDirect(
    targetPeerId: string,
    payload: WirePayload
  ): { sent: boolean; transport: 'p2p' | 'relay' | 'tab' } {
    // 1. Same-browser tab (instant, zero network)
    if (this.tabPeers.has(targetPeerId) && this.bc) {
      try {
        this.bc.postMessage({
          type: 'tab:direct',
          from: this.profile.peerId,
          to: targetPeerId,
          payload,
        });
        return { sent: true, transport: 'tab' };
      } catch {
        // fallback below
      }
    }

    // 2. Direct WebRTC DataChannel (device-to-device, zero server memory)
    const dc = this.dataChannels.get(targetPeerId);
    if (dc && dc.readyState === 'open') {
      try {
        dc.send(JSON.stringify(payload));
        return { sent: true, transport: 'p2p' };
      } catch {
        // fallback below
      }
    }

    // 3. Stateless ephemeral WebSocket relay (forwarded in RAM, never saved)
    const ok = this.sendWsRaw({
      type: 'direct',
      to: targetPeerId,
      payload,
    });
    return { sent: ok, transport: 'relay' };
  }

  public sendGroup(targetPeerIds: string[], payload: WirePayload): number {
    let delivered = 0;
    const uniqueTargets = Array.from(new Set(targetPeerIds)).filter((id) => id !== this.profile.peerId);
    for (const id of uniqueTargets) {
      if (this.sendDirect(id, payload).sent) {
        delivered++;
      }
    }
    return delivered;
  }

  public async sendMediaToTargets(
    targetPeerIds: string[],
    message: Omit<ChatMessage, 'conversationId' | 'status' | 'transferProgress' | 'transport'>,
    blob: Blob,
    onProgress: (pct: number) => void,
    groupMeta?: {
      groupId: string;
      title: string;
      color: string;
      members: Array<{ peerId: string; name: string; color: string }>;
    }
  ): Promise<{ deliveredCount: number; transport: 'p2p' | 'relay' | 'tab' }> {
    const uniqueTargets = Array.from(new Set(targetPeerIds)).filter((id) => id !== this.profile.peerId);
    if (uniqueTargets.length === 0) {
      onProgress(100);
      return { deliveredCount: 0, transport: 'tab' };
    }

    const buffer = await blob.arrayBuffer();
    const totalChunks = Math.max(1, Math.ceil(buffer.byteLength / CHUNK_SIZE));
    const transferId = makeId('tx');

    // Notify receivers
    const usedTransports: Array<'p2p' | 'relay' | 'tab'> = [];
    const activeTargets: string[] = [];

    for (const targetId of uniqueTargets) {
      const res = this.sendDirect(targetId, {
        kind: 'media:start',
        transferId,
        message,
        totalChunks,
        totalSize: buffer.byteLength,
        groupMeta,
      });
      if (res.sent) {
        activeTargets.push(targetId);
        usedTransports.push(res.transport);
      }
    }

    if (activeTargets.length === 0) {
      return { deliveredCount: 0, transport: 'relay' };
    }

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(buffer.byteLength, start + CHUNK_SIZE);
      const chunkBase64 = arrayBufferToBase64(buffer.slice(start, end));

      for (const targetId of activeTargets) {
        // Respect WebRTC DataChannel backpressure if using P2P
        const dc = this.dataChannels.get(targetId);
        if (dc && dc.readyState === 'open' && dc.bufferedAmount > 1024 * 1024) {
          await new Promise((r) => setTimeout(r, 40));
        }
        this.sendDirect(targetId, {
          kind: 'media:chunk',
          transferId,
          index: i,
          data: chunkBase64,
        });
      }

      onProgress(Math.round(((i + 1) / totalChunks) * 100));
      // Yield briefly to keep mobile UI smooth during video sends
      if (i % 4 === 0) {
        await new Promise((r) => setTimeout(r, 8));
      }
    }

    for (const targetId of activeTargets) {
      this.sendDirect(targetId, {
        kind: 'media:complete',
        transferId,
      });
    }

    const primaryTransport = usedTransports.includes('p2p')
      ? 'p2p'
      : usedTransports.includes('tab')
        ? 'tab'
        : 'relay';

    return { deliveredCount: activeTargets.length, transport: primaryTransport };
  }
}
