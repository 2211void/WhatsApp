import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Copy,
  Film,
  HardDrive,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  Moon,
  Palette,
  Plus,
  Search,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type {
  AccentTheme,
  ActiveTab,
  CallKind,
  ChatMessage,
  Conversation,
  MessageMediaMeta,
  PeerPresence,
  PeerVibe,
  ReplyPreview,
  StorageStats,
  StoredMediaBlob,
  UserProfile,
  WallpaperTheme,
  WirePayload,
} from './types';
import {
  extractImageMeta,
  extractVideoMeta,
  formatBytes,
  formatConversationTime,
  makeId,
} from './lib/format';
import {
  clearAllMedia,
  deleteConversationLocal,
  deleteMediaBlob,
  deleteMessageLocal,
  getStorageStats,
  loadAllMediaMeta,
  loadConversations,
  loadLookPrefs,
  loadMessages,
  loadProfile,
  loadThemePref,
  saveConversation,
  saveLookPrefs,
  saveMediaBlob,
  saveMessage,
  saveProfile,
  saveThemePref,
  updateMessage,
  wipeAllLocalData,
} from './lib/localDb';
import { LocalMeshTransport } from './lib/transport';
import { IOS_EASE, IOS_ICON_TAP, IOS_SHEET_SPRING, IOS_SNAP } from './lib/motion';
import { Avatar } from './components/Avatar';
import { CallOverlay, type ActiveCallSession } from './components/CallOverlay';
import { ChatPane, type StagedFile } from './components/ChatPane';
import { ConfirmModal } from './components/ConfirmModal';
import { DeviceStoragePanel } from './components/DeviceStoragePanel';
import { EmojiBurst } from './components/EmojiBurst';
import { LookCustomizerModal } from './components/LookCustomizerModal';
import { MediaGalleryPanel } from './components/MediaGalleryPanel';
import { MediaLightbox, type LightboxItem } from './components/MediaLightbox';
import { NewGroupModal } from './components/NewGroupModal';
import { OnboardingScreen } from './components/OnboardingScreen';
import { VibeEditorModal, VibeViewerModal } from './components/VibeModal';

const SELF_CONVERSATION_ID = 'self';

const EMPTY_STATS: StorageStats = {
  totalMessages: 0,
  totalConversations: 0,
  imageCount: 0,
  imageBytes: 0,
  videoCount: 0,
  videoBytes: 0,
  audioCount: 0,
  audioBytes: 0,
  totalMediaBytes: 0,
};

function makeSelfConversation(now = Date.now()): Conversation {
  return {
    id: SELF_CONVERSATION_ID,
    kind: 'self',
    title: 'Notes & Media',
    color: '#008069',
    lastMessageText: 'Save photos, videos & notes on this device',
    lastMessageAt: now,
    unreadCount: 0,
    pinned: true,
  };
}

function summarizeMedia(kind: 'image' | 'video' | 'audio', caption?: string): string {
  if (caption?.trim()) return caption.trim();
  if (kind === 'image') return 'Photo';
  if (kind === 'video') return 'Video';
  return 'Voice note';
}

function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
  });
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [wallpaper, setWallpaper] = useState<WallpaperTheme>('aurora');
  const [accent, setAccent] = useState<AccentTheme>('emerald');
  const [activeTab, setActiveTab] = useState<ActiveTab>('chats');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatSearch, setChatSearch] = useState('');

  const [peers, setPeers] = useState<PeerPresence[]>([]);
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting' | 'local-only'>('local-only');
  const [typingMap, setTypingMap] = useState<Record<string, Record<string, string>>>({});

  const [allMedia, setAllMedia] = useState<StoredMediaBlob[]>([]);
  const [stats, setStats] = useState<StorageStats>(EMPTY_STATS);
  const [lightboxItem, setLightboxItem] = useState<LightboxItem | null>(null);

  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showLookModal, setShowLookModal] = useState(false);
  const [showVibeEditor, setShowVibeEditor] = useState(false);
  const [viewingVibePeer, setViewingVibePeer] = useState<PeerPresence | null>(null);
  const [emojiBurst, setEmojiBurst] = useState<{ emoji: string | null; id: number }>({
    emoji: null,
    id: 0,
  });
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const transportRef = useRef<LocalMeshTransport | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  const conversationsRef = useRef<Conversation[]>([]);
  const peersRef = useRef<PeerPresence[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const burstTimerRef = useRef<number | null>(null);
  const callPcRef = useRef<RTCPeerConnection | null>(null);
  const pendingOfferRef = useRef<{ callId: string; peerId: string; sdp: RTCSessionDescriptionInit } | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const prevPeerIdsRef = useRef<Set<string>>(new Set());
  const hasInitialPeersRef = useRef(false);

  profileRef.current = profile;
  activeConvIdRef.current = activeConversationId;
  conversationsRef.current = conversations;
  peersRef.current = peers;
  activeCallRef.current = activeCall;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const triggerEmojiBurst = useCallback((emoji: string) => {
    setEmojiBurst((prev) => ({ emoji, id: prev.id + 1 }));
    if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current);
    burstTimerRef.current = window.setTimeout(() => {
      setEmojiBurst((prev) => ({ ...prev, emoji: null }));
    }, 2200);
  }, []);

  const cleanupCall = useCallback(() => {
    const cur = activeCallRef.current;
    if (cur?.localStream) {
      cur.localStream.getTracks().forEach((t) => t.stop());
    }
    if (cur?.remoteStream) {
      cur.remoteStream.getTracks().forEach((t) => t.stop());
    }
    if (callPcRef.current) {
      try {
        callPcRef.current.close();
      } catch {
        // ignore
      }
      callPcRef.current = null;
    }
    pendingOfferRef.current = null;
    setActiveCall(null);
  }, []);

  const createCallPeerConnection = useCallback(
    (peerId: string, callId: string, localStream: MediaStream) => {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          transportRef.current?.sendDirect(peerId, {
            kind: 'call:ice',
            callId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };
      pc.ontrack = (ev) => {
        const stream = ev.streams[0] || new MediaStream([ev.track]);
        setActiveCall((prev) =>
          prev && prev.callId === callId
            ? { ...prev, remoteStream: stream, status: 'connected' }
            : prev
        );
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setActiveCall((prev) =>
            prev && prev.callId === callId ? { ...prev, status: 'connected' } : prev
          );
        } else if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed' ||
          pc.connectionState === 'disconnected'
        ) {
          if (activeCallRef.current?.callId === callId) {
            showToast('Call ended');
            cleanupCall();
          }
        }
      };
      callPcRef.current = pc;
      return pc;
    },
    [cleanupCall, showToast]
  );

  // Theme, animated wallpaper & accent color root attribute sync
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    root.setAttribute('data-wallpaper', wallpaper);
    root.setAttribute('data-accent', accent);
  }, [theme, wallpaper, accent]);

  const refreshStatsAndMedia = useCallback(async () => {
    const [mediaRows, nextStats] = await Promise.all([
      loadAllMediaMeta(),
      getStorageStats(),
    ]);
    setAllMedia(mediaRows);
    setStats(nextStats);
  }, []);

  const refreshConversations = useCallback(async () => {
    const rows = await loadConversations();
    setConversations(sortConversations(rows));
  }, []);

  // Initial local IndexedDB load
  useEffect(() => {
    let mounted = true;
    Promise.all([loadProfile(), loadConversations(), loadThemePref(), loadLookPrefs()])
      .then(async ([savedProfile, savedConvs, savedTheme, savedLook]) => {
        if (!mounted) return;
        setTheme(savedTheme);
        setWallpaper(savedLook.wallpaper);
        setAccent(savedLook.accent);
        if (savedProfile) {
          setProfile(savedProfile);
          let convs = savedConvs;
          if (!convs.some((c) => c.id === SELF_CONVERSATION_ID)) {
            const selfConv = makeSelfConversation();
            await saveConversation(selfConv);
            convs = [selfConv, ...convs];
          }
          setConversations(sortConversations(convs));
          await refreshStatsAndMedia();
        }
        setHydrated(true);
      })
      .catch(() => {
        if (mounted) setHydrated(true);
      });
    return () => {
      mounted = false;
    };
  }, [refreshStatsAndMedia]);

  // Load messages when active conversation changes + clear unread + emit read receipts
  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }
    let mounted = true;
    loadMessages(activeConversationId).then(async (rows) => {
      if (!mounted) return;
      setMessages(rows);

      // Clear unread badge locally
      const conv = conversationsRef.current.find((c) => c.id === activeConversationId);
      if (conv && conv.unreadCount > 0) {
        const updated = { ...conv, unreadCount: 0 };
        await saveConversation(updated);
        setConversations((prev) =>
          sortConversations(prev.map((c) => (c.id === updated.id ? updated : c)))
        );
      }

      // Send read receipt to DM peer for unread incoming messages
      const me = profileRef.current;
      if (conv?.kind === 'dm' && conv.peerId && me) {
        const unreadIds = rows
          .filter((m) => m.senderPeerId !== me.peerId && m.status !== 'read')
          .map((m) => m.id);
        if (unreadIds.length > 0) {
          transportRef.current?.sendDirect(conv.peerId, {
            kind: 'receipt:read',
            messageIds: unreadIds,
            conversationKey: me.peerId,
          });
        }
      }
    });
    return () => {
      mounted = false;
    };
  }, [activeConversationId]);

  // Helper: ensure DM or group conversation exists locally
  const upsertConversationFromIncoming = useCallback(
    async (
      fromPeerId: string,
      senderName: string,
      lastMessageText: string,
      lastMessageKind: 'text' | 'image' | 'video' | 'audio',
      timestamp: number,
      groupMeta?: {
        groupId: string;
        title: string;
        color: string;
        members: Array<{ peerId: string; name: string; color: string }>;
      }
    ): Promise<Conversation> => {
      const convId = groupMeta ? `group:${groupMeta.groupId}` : `dm:${fromPeerId}`;
      const existing = conversationsRef.current.find((c) => c.id === convId);
      const isActive = activeConvIdRef.current === convId;
      const peer = peersRef.current.find((p) => p.peerId === fromPeerId);

      const next: Conversation = existing
        ? {
            ...existing,
            title: groupMeta?.title || peer?.name || senderName || existing.title,
            avatar: groupMeta ? existing.avatar : peer?.avatar || existing.avatar,
            color: groupMeta?.color || peer?.color || existing.color,
            members: groupMeta?.members || existing.members,
            lastMessageText,
            lastMessageKind,
            lastMessageAt: Math.max(existing.lastMessageAt || 0, timestamp),
            unreadCount: isActive ? 0 : (existing.unreadCount || 0) + 1,
          }
        : {
            id: convId,
            kind: groupMeta ? 'group' : 'dm',
            title: groupMeta?.title || peer?.name || senderName || 'Contact',
            color: groupMeta?.color || peer?.color || '#008069',
            avatar: groupMeta ? undefined : peer?.avatar,
            peerId: groupMeta ? undefined : fromPeerId,
            members: groupMeta?.members,
            lastMessageText,
            lastMessageKind,
            lastMessageAt: timestamp,
            unreadCount: isActive ? 0 : 1,
          };

      await saveConversation(next);
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === next.id);
        const list = exists
          ? prev.map((c) => (c.id === next.id ? next : c))
          : [...prev, next];
        return sortConversations(list);
      });
      return next;
    },
    []
  );

  // Start hybrid P2P / BroadcastChannel / ephemeral WebSocket transport when profile is ready
  useEffect(() => {
    if (!profile) return;

    const transport = new LocalMeshTransport(profile, {
      onConnectionState: (state) => setConnectionState(state),
      onPeersChange: (nextPeers) => {
        const nextIds = new Set(nextPeers.map((p) => p.peerId));
        if (hasInitialPeersRef.current) {
          for (const p of nextPeers) {
            if (!prevPeerIdsRef.current.has(p.peerId)) {
              showToast(`${p.name} joined — tap to chat`);
              break;
            }
          }
        } else {
          hasInitialPeersRef.current = true;
        }
        prevPeerIdsRef.current = nextIds;
        setPeers(nextPeers);
        // Proactively try direct WebRTC DataChannel with newly seen peers
        for (const p of nextPeers) {
          if (p.source !== 'local-tab') {
            transport.ensureP2PConnection(p.peerId);
          }
        }
      },
      onIncomingPayload: async (fromPeerId, payload, usedTransport) => {
        const me = profileRef.current;
        if (!me) return;

        if (payload.kind === 'typing') {
          const targetConvId =
            payload.conversationId.startsWith('group:')
              ? payload.conversationId
              : `dm:${fromPeerId}`;
          setTypingMap((prev) => {
            const current = { ...(prev[targetConvId] || {}) };
            if (payload.isTyping) {
              current[fromPeerId] = payload.senderName;
            } else {
              delete current[fromPeerId];
            }
            return { ...prev, [targetConvId]: current };
          });
          return;
        }

        if (payload.kind === 'chat:text') {
          const incoming = payload.message;
          const conv = await upsertConversationFromIncoming(
            fromPeerId,
            incoming.senderName,
            incoming.text,
            'text',
            incoming.createdAt,
            payload.groupMeta
          );

          const fullMsg: ChatMessage = {
            ...incoming,
            conversationId: conv.id,
            status: activeConvIdRef.current === conv.id ? 'read' : 'delivered',
            transport: usedTransport,
          };

          await saveMessage(fullMsg);
          if (activeConvIdRef.current === conv.id) {
            setMessages((prev) =>
              prev.some((m) => m.id === fullMsg.id)
                ? prev
                : [...prev, fullMsg].sort((a, b) => a.createdAt - b.createdAt)
            );
          }

          // Clear typing state
          setTypingMap((prev) => {
            const cur = { ...(prev[conv.id] || {}) };
            delete cur[fromPeerId];
            return { ...prev, [conv.id]: cur };
          });

          // Acknowledge delivery (and read if chat is open)
          if (!payload.groupMeta) {
            transport.sendDirect(fromPeerId, {
              kind: 'receipt:delivered',
              messageId: fullMsg.id,
              conversationKey: me.peerId,
            });
            if (activeConvIdRef.current === conv.id) {
              transport.sendDirect(fromPeerId, {
                kind: 'receipt:read',
                messageIds: [fullMsg.id],
                conversationKey: me.peerId,
              });
            }
          }
          await refreshStatsAndMedia();
          return;
        }

        if (payload.kind === 'receipt:delivered') {
          const updated = await updateMessage(payload.messageId, (m) => ({
            ...m,
            status: m.status === 'read' ? 'read' : 'delivered',
          }));
          if (updated && activeConvIdRef.current === updated.conversationId) {
            setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          }
          return;
        }

        if (payload.kind === 'receipt:read') {
          const idSet = new Set(payload.messageIds);
          for (const id of idSet) {
            await updateMessage(id, (m) => ({ ...m, status: 'read' }));
          }
          setMessages((prev) =>
            prev.map((m) => (idSet.has(m.id) ? { ...m, status: 'read' } : m))
          );
          return;
        }

        if (payload.kind === 'reaction:toggle') {
          const updated = await updateMessage(payload.messageId, (m) => {
            const existing = m.reactions || [];
            const has = existing.some(
              (r) => r.senderPeerId === fromPeerId && r.emoji === payload.emoji
            );
            const next = has
              ? existing.filter(
                  (r) => !(r.senderPeerId === fromPeerId && r.emoji === payload.emoji)
                )
              : [
                  ...existing,
                  {
                    emoji: payload.emoji,
                    senderPeerId: fromPeerId,
                    senderName: payload.senderName,
                  },
                ];
            return { ...m, reactions: next };
          });
          if (updated && activeConvIdRef.current === updated.conversationId) {
            setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          }
          return;
        }

        if (payload.kind === 'message:delete') {
          const updated = await updateMessage(payload.messageId, (m) => {
            if (m.media?.mediaId) {
              deleteMediaBlob(m.media.mediaId).catch(() => {});
            }
            return { ...m, deleted: true, text: '', media: undefined };
          });
          if (updated && activeConvIdRef.current === updated.conversationId) {
            setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          }
          await refreshStatsAndMedia();
          return;
        }

        if (payload.kind === 'media:viewed') {
          const updated = await updateMessage(payload.messageId, (m) =>
            m.media ? { ...m, media: { ...m.media, viewed: true } } : m
          );
          if (updated && activeConvIdRef.current === updated.conversationId) {
            setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          }
          return;
        }

        if (payload.kind === 'call:offer') {
          if (activeCallRef.current) {
            transport.sendDirect(fromPeerId, { kind: 'call:decline', callId: payload.callId });
            return;
          }
          const peer = peersRef.current.find((p) => p.peerId === fromPeerId);
          pendingOfferRef.current = {
            callId: payload.callId,
            peerId: fromPeerId,
            sdp: payload.sdp,
          };
          setActiveCall({
            callId: payload.callId,
            peerId: fromPeerId,
            peerName: payload.callerName || peer?.name || 'Contact',
            peerColor: payload.callerColor || peer?.color || '#008069',
            peerAvatar: payload.callerAvatar || peer?.avatar,
            callKind: payload.callKind,
            direction: 'incoming',
            status: 'ringing',
            localStream: null,
            remoteStream: null,
            muted: false,
            cameraOff: payload.callKind === 'audio',
          });
          return;
        }

        if (payload.kind === 'call:answer') {
          if (
            activeCallRef.current?.callId === payload.callId &&
            callPcRef.current
          ) {
            try {
              await callPcRef.current.setRemoteDescription(
                new RTCSessionDescription(payload.sdp)
              );
              setActiveCall((prev) =>
                prev && prev.callId === payload.callId
                  ? { ...prev, status: 'connecting' }
                  : prev
              );
            } catch {
              cleanupCall();
            }
          }
          return;
        }

        if (payload.kind === 'call:ice') {
          if (
            activeCallRef.current?.callId === payload.callId &&
            callPcRef.current
          ) {
            try {
              await callPcRef.current.addIceCandidate(
                new RTCIceCandidate(payload.candidate)
              );
            } catch {
              // ignore stale ice candidate
            }
          }
          return;
        }

        if (payload.kind === 'call:decline') {
          if (activeCallRef.current?.callId === payload.callId) {
            showToast(`${activeCallRef.current.peerName} declined the call`);
            cleanupCall();
          }
          return;
        }

        if (payload.kind === 'call:end') {
          if (activeCallRef.current?.callId === payload.callId) {
            showToast('Call ended');
            cleanupCall();
          }
        }
      },
      onMediaReceiveStart: async (fromPeerId, incoming, usedTransport, groupMeta) => {
        const previewText = summarizeMedia(incoming.media?.kind || 'image', incoming.text);
        const conv = await upsertConversationFromIncoming(
          fromPeerId,
          incoming.senderName,
          previewText,
          incoming.media?.kind || 'image',
          incoming.createdAt,
          groupMeta
        );

        const placeholder: ChatMessage = {
          ...incoming,
          conversationId: conv.id,
          status: 'delivered',
          transferProgress: 5,
          transport: usedTransport,
        };
        await saveMessage(placeholder);
        if (activeConvIdRef.current === conv.id) {
          setMessages((prev) =>
            prev.some((m) => m.id === placeholder.id)
              ? prev
              : [...prev, placeholder].sort((a, b) => a.createdAt - b.createdAt)
          );
        }
      },
      onMediaReceiveProgress: (messageId, progress) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, transferProgress: progress } : m))
        );
      },
      onMediaReceiveComplete: async (fromPeerId, incoming, blob, usedTransport, groupMeta) => {
        const me = profileRef.current;
        if (!me) return;
        const convId = groupMeta ? `group:${groupMeta.groupId}` : `dm:${fromPeerId}`;
        if (incoming.media) {
          await saveMediaBlob({
            mediaId: incoming.media.mediaId,
            conversationId: convId,
            messageId: incoming.id,
            kind: incoming.media.kind,
            mimeType: incoming.media.mimeType,
            fileName: incoming.media.fileName,
            size: blob.size,
            blob,
            thumbnail: incoming.media.thumbnail,
            width: incoming.media.width,
            height: incoming.media.height,
            duration: incoming.media.duration,
            createdAt: incoming.createdAt,
          });
        }

        const finalMsg: ChatMessage = {
          ...incoming,
          conversationId: convId,
          status: activeConvIdRef.current === convId ? 'read' : 'delivered',
          transferProgress: 100,
          transport: usedTransport,
        };
        await saveMessage(finalMsg);
        if (activeConvIdRef.current === convId) {
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === finalMsg.id);
            return exists
              ? prev.map((m) => (m.id === finalMsg.id ? finalMsg : m))
              : [...prev, finalMsg].sort((a, b) => a.createdAt - b.createdAt);
          });
        }

        if (!groupMeta) {
          transport.sendDirect(fromPeerId, {
            kind: 'receipt:delivered',
            messageId: finalMsg.id,
            conversationKey: me.peerId,
          });
          if (activeConvIdRef.current === convId) {
            transport.sendDirect(fromPeerId, {
              kind: 'receipt:read',
              messageIds: [finalMsg.id],
              conversationKey: me.peerId,
            });
          }
        }
        await refreshStatsAndMedia();
      },
    });

    transportRef.current = transport;
    transport.start();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        transport.requestPresence();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      transport.destroy();
      transportRef.current = null;
    };
  }, [profile?.peerId, cleanupCall, refreshStatsAndMedia, showToast, upsertConversationFromIncoming]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOnboardingComplete = async (nextProfile: UserProfile) => {
    await saveProfile(nextProfile);
    const selfConv = makeSelfConversation();
    await saveConversation(selfConv);
    setProfile(nextProfile);
    setConversations([selfConv]);
    setActiveConversationId(SELF_CONVERSATION_ID);
    await refreshStatsAndMedia();
  };

  const handleUpdateProfile = async (next: UserProfile) => {
    await saveProfile(next);
    setProfile(next);
    transportRef.current?.updateProfile(next);
  };

  const handleSaveVibe = async (vibe?: PeerVibe) => {
    if (!profile) return;
    const next: UserProfile = { ...profile, vibe };
    await handleUpdateProfile(next);
    showToast(vibe ? 'Live status updated' : 'Status cleared');
  };

  const handleSetTheme = (next: 'light' | 'dark') => {
    setTheme(next);
    saveThemePref(next);
  };

  const handleToggleTheme = () => {
    handleSetTheme(theme === 'light' ? 'dark' : 'light');
  };

  const handleSetWallpaper = (next: WallpaperTheme) => {
    setWallpaper(next);
    saveLookPrefs(next, accent);
  };

  const handleSetAccent = (next: AccentTheme) => {
    setAccent(next);
    saveLookPrefs(wallpaper, next);
  };

  const openDirectChat = async (peer: PeerPresence) => {
    const convId = `dm:${peer.peerId}`;
    let conv = conversationsRef.current.find((c) => c.id === convId);
    if (!conv) {
      conv = {
        id: convId,
        kind: 'dm',
        title: peer.name,
        color: peer.color,
        avatar: peer.avatar,
        peerId: peer.peerId,
        lastMessageText: 'Start a local chat',
        lastMessageAt: Date.now(),
        unreadCount: 0,
      };
      await saveConversation(conv);
      setConversations((prev) => sortConversations([...prev, conv!]));
    } else if (conv.title !== peer.name || conv.avatar !== peer.avatar) {
      conv = { ...conv, title: peer.name, avatar: peer.avatar, color: peer.color };
      await saveConversation(conv);
      setConversations((prev) =>
        sortConversations(prev.map((c) => (c.id === conv!.id ? conv! : c)))
      );
    }
    setActiveConversationId(conv.id);
    setActiveTab('chats');
  };

  const handleCreateGroup = async (
    title: string,
    color: string,
    selectedPeers: PeerPresence[]
  ) => {
    if (!profile) return;
    const groupId = makeId('g');
    const members = [
      { peerId: profile.peerId, name: profile.name, color: profile.color },
      ...selectedPeers.map((p) => ({ peerId: p.peerId, name: p.name, color: p.color })),
    ];
    const conv: Conversation = {
      id: `group:${groupId}`,
      kind: 'group',
      title,
      color,
      members,
      lastMessageText: `${members.length} members`,
      lastMessageAt: Date.now(),
      unreadCount: 0,
    };
    await saveConversation(conv);
    setConversations((prev) => sortConversations([...prev, conv]));
    setActiveConversationId(conv.id);
    setActiveTab('chats');
    showToast(`Created "${title}"`);
  };

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const buildGroupMeta = (conv: Conversation) => {
    if (conv.kind !== 'group') return undefined;
    return {
      groupId: conv.id.replace(/^group:/, ''),
      title: conv.title,
      color: conv.color,
      members: conv.members || [],
    };
  };

  const updateConversationPreview = async (
    conv: Conversation,
    lastMessageText: string,
    lastMessageKind: 'text' | 'image' | 'video' | 'audio',
    ts: number
  ) => {
    const updated: Conversation = {
      ...conv,
      lastMessageText,
      lastMessageKind,
      lastMessageAt: ts,
      unreadCount: 0,
    };
    await saveConversation(updated);
    setConversations((prev) =>
      sortConversations(prev.map((c) => (c.id === updated.id ? updated : c)))
    );
  };

  const handleSendText = async (text: string, replyTo?: ReplyPreview) => {
    if (!profile || !activeConversation) return;
    const now = Date.now();
    const wireMsg = {
      id: makeId('m'),
      senderPeerId: profile.peerId,
      senderName: profile.name,
      text,
      createdAt: now,
      replyTo,
    };

    let status: ChatMessage['status'] = 'saved';
    let usedTransport: ChatMessage['transport'] = 'local';

    if (activeConversation.kind === 'dm' && activeConversation.peerId) {
      const res = transportRef.current?.sendDirect(activeConversation.peerId, {
        kind: 'chat:text',
        message: wireMsg,
      });
      status = res?.sent ? 'sent' : 'saved';
      usedTransport = res?.transport || 'local';
    } else if (activeConversation.kind === 'group') {
      const targets = (activeConversation.members || []).map((m) => m.peerId);
      const count = transportRef.current?.sendGroup(targets, {
        kind: 'chat:text',
        message: wireMsg,
        groupMeta: buildGroupMeta(activeConversation),
      }) || 0;
      status = count > 0 ? 'sent' : 'saved';
      usedTransport = count > 0 ? 'relay' : 'local';
    }

    const localMsg: ChatMessage = {
      ...wireMsg,
      conversationId: activeConversation.id,
      status,
      transport: usedTransport,
    };

    await saveMessage(localMsg);
    setMessages((prev) => [...prev, localMsg]);
    await updateConversationPreview(activeConversation, text, 'text', now);
    await refreshStatsAndMedia();
  };

  const sendMediaBlob = async (
    blob: Blob,
    kind: 'image' | 'video' | 'audio',
    fileName: string,
    caption: string,
    replyTo?: ReplyPreview,
    knownDuration?: number,
    viewOnce?: boolean
  ) => {
    if (!profile || !activeConversation) return;
    const now = Date.now();
    const mediaId = makeId('med');
    const messageId = makeId('m');

    const extracted: {
      width?: number;
      height?: number;
      duration?: number;
      thumbnail?: string;
    } =
      kind === 'image'
        ? await extractImageMeta(blob)
        : kind === 'video'
          ? await extractVideoMeta(blob)
          : {};

    const mediaMeta: MessageMediaMeta = {
      mediaId,
      kind,
      mimeType: blob.type || (kind === 'image' ? 'image/jpeg' : kind === 'video' ? 'video/mp4' : 'audio/webm'),
      fileName,
      size: blob.size,
      width: extracted.width,
      height: extracted.height,
      duration: knownDuration ?? extracted.duration,
      thumbnail: extracted.thumbnail,
      viewOnce: viewOnce && activeConversation.kind !== 'self' && kind !== 'audio' ? true : undefined,
    };

    // Save raw binary Blob strictly inside local IndexedDB on this device
    await saveMediaBlob({
      mediaId,
      conversationId: activeConversation.id,
      messageId,
      kind,
      mimeType: mediaMeta.mimeType,
      fileName,
      size: blob.size,
      blob,
      thumbnail: mediaMeta.thumbnail,
      width: mediaMeta.width,
      height: mediaMeta.height,
      duration: mediaMeta.duration,
      createdAt: now,
    });

    const wireMsg = {
      id: messageId,
      senderPeerId: profile.peerId,
      senderName: profile.name,
      text: caption,
      createdAt: now,
      media: mediaMeta,
      replyTo,
    };

    const isRemote = activeConversation.kind !== 'self';
    const localMsg: ChatMessage = {
      ...wireMsg,
      conversationId: activeConversation.id,
      status: isRemote ? 'sending' : 'saved',
      transferProgress: isRemote ? 0 : 100,
      transport: 'local',
    };

    await saveMessage(localMsg);
    setMessages((prev) => [...prev, localMsg]);
    await updateConversationPreview(
      activeConversation,
      summarizeMedia(kind, caption),
      kind,
      now
    );

    if (isRemote && transportRef.current) {
      const targets =
        activeConversation.kind === 'dm' && activeConversation.peerId
          ? [activeConversation.peerId]
          : (activeConversation.members || []).map((m) => m.peerId);

      const res = await transportRef.current.sendMediaToTargets(
        targets,
        wireMsg,
        blob,
        (pct) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, transferProgress: pct } : m))
          );
        },
        buildGroupMeta(activeConversation)
      );

      const finalStatus: ChatMessage['status'] =
        res.deliveredCount > 0 ? 'sent' : 'saved';

      const updated = await updateMessage(messageId, (m) => ({
        ...m,
        status: finalStatus,
        transferProgress: 100,
        transport: res.deliveredCount > 0 ? res.transport : 'local',
      }));

      if (updated) {
        setMessages((prev) => prev.map((m) => (m.id === messageId ? updated : m)));
      }
    }

    await refreshStatsAndMedia();
  };

  const handleSendFiles = async (
    files: StagedFile[],
    caption: string,
    replyTo?: ReplyPreview,
    viewOnce?: boolean
  ) => {
    for (let i = 0; i < files.length; i++) {
      const item = files[i];
      await sendMediaBlob(
        item.file,
        item.kind,
        item.file.name,
        i === files.length - 1 ? caption : '',
        i === 0 ? replyTo : undefined,
        undefined,
        viewOnce
      );
      URL.revokeObjectURL(item.previewUrl);
    }
  };

  const handleSendVoiceNote = async (
    blob: Blob,
    durationSec: number,
    replyTo?: ReplyPreview
  ) => {
    const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
    const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '-');
    await sendMediaBlob(
      blob,
      'audio',
      `voice-${stamp}.${ext}`,
      '',
      replyTo,
      durationSec
    );
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!profile || !activeConversation) return;
    const updated = await updateMessage(messageId, (m) => {
      const existing = m.reactions || [];
      const has = existing.some(
        (r) => r.senderPeerId === profile.peerId && r.emoji === emoji
      );
      const next = has
        ? existing.filter(
            (r) => !(r.senderPeerId === profile.peerId && r.emoji === emoji)
          )
        : [
            ...existing,
            { emoji, senderPeerId: profile.peerId, senderName: profile.name },
          ];
      return { ...m, reactions: next };
    });

    if (updated) {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? updated : m)));
      if (activeConversation.kind === 'dm' && activeConversation.peerId) {
        transportRef.current?.sendDirect(activeConversation.peerId, {
          kind: 'reaction:toggle',
          messageId,
          conversationKey: profile.peerId,
          emoji,
          senderName: profile.name,
        });
      } else if (activeConversation.kind === 'group') {
        transportRef.current?.sendGroup(
          (activeConversation.members || []).map((m) => m.peerId),
          {
            kind: 'reaction:toggle',
            messageId,
            conversationKey: activeConversation.id,
            emoji,
            senderName: profile.name,
          }
        );
      }
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!profile || !activeConversation) return;
    const target = messages.find((m) => m.id === messageId);
    if (!target) return;

    await deleteMessageLocal(messageId);
    setMessages((prev) => prev.filter((m) => m.id !== messageId));

    if (target.senderPeerId === profile.peerId && activeConversation.kind !== 'self') {
      if (activeConversation.kind === 'dm' && activeConversation.peerId) {
        transportRef.current?.sendDirect(activeConversation.peerId, {
          kind: 'message:delete',
          messageId,
          conversationKey: profile.peerId,
        });
      } else if (activeConversation.kind === 'group') {
        transportRef.current?.sendGroup(
          (activeConversation.members || []).map((m) => m.peerId),
          {
            kind: 'message:delete',
            messageId,
            conversationKey: activeConversation.id,
          }
        );
      }
    }

    await refreshStatsAndMedia();
    showToast('Message removed from this device');
  };

  const handleToggleStar = async (messageId: string) => {
    const updated = await updateMessage(messageId, (m) => ({
      ...m,
      starred: !m.starred,
    }));
    if (updated) {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? updated : m)));
      showToast(updated.starred ? 'Message starred' : 'Star removed');
    }
  };

  const handleCloseLightbox = async () => {
    const item = lightboxItem;
    setLightboxItem(null);
    if (!item?.media.viewOnce || !item.messageId || !profile) return;

    const targetMsg = messages.find((m) => m.id === item.messageId);
    // Only wipe once the receiver (not sender) closes it
    if (targetMsg && targetMsg.senderPeerId !== profile.peerId && !targetMsg.media?.viewed) {
      await deleteMediaBlob(item.media.mediaId).catch(() => {});
      const updated = await updateMessage(item.messageId, (m) =>
        m.media ? { ...m, media: { ...m.media, viewed: true } } : m
      );
      if (updated) {
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      }
      if (activeConversation?.kind === 'dm' && activeConversation.peerId) {
        transportRef.current?.sendDirect(activeConversation.peerId, {
          kind: 'media:viewed',
          messageId: item.messageId,
        });
      }
      await refreshStatsAndMedia();
      showToast('View-once media closed & removed');
    }
  };

  const handleStartCall = async (kind: CallKind) => {
    if (!profile || !activeConversation || activeConversation.kind !== 'dm' || !activeConversation.peerId) return;
    const peer = peers.find((p) => p.peerId === activeConversation.peerId);
    if (!peer) {
      showToast('This person is offline right now');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Calling is not supported in this browser');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: kind === 'video',
      });
      const callId = makeId('call');
      const pc = createCallPeerConnection(peer.peerId, callId, stream);
      setActiveCall({
        callId,
        peerId: peer.peerId,
        peerName: peer.name,
        peerColor: peer.color,
        peerAvatar: peer.avatar,
        callKind: kind,
        direction: 'outgoing',
        status: 'ringing',
        localStream: stream,
        remoteStream: null,
        muted: false,
        cameraOff: kind === 'audio',
      });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      transportRef.current?.sendDirect(peer.peerId, {
        kind: 'call:offer',
        callId,
        callKind: kind,
        sdp: offer,
        callerName: profile.name,
        callerColor: profile.color,
        callerAvatar: profile.avatar,
      });
    } catch {
      showToast(kind === 'video' ? 'Allow camera & mic to video call' : 'Allow microphone to call');
      cleanupCall();
    }
  };

  const handleAcceptCall = async () => {
    const call = activeCallRef.current;
    const pending = pendingOfferRef.current;
    if (!call || !pending || pending.callId !== call.callId) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.callKind === 'video',
      });
      const pc = createCallPeerConnection(call.peerId, call.callId, stream);
      setActiveCall((prev) =>
        prev ? { ...prev, localStream: stream, status: 'connecting' } : null
      );
      await pc.setRemoteDescription(new RTCSessionDescription(pending.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      transportRef.current?.sendDirect(call.peerId, {
        kind: 'call:answer',
        callId: call.callId,
        sdp: answer,
      });
      pendingOfferRef.current = null;
    } catch {
      showToast('Could not access camera or microphone');
      transportRef.current?.sendDirect(call.peerId, {
        kind: 'call:decline',
        callId: call.callId,
      });
      cleanupCall();
    }
  };

  const handleDeclineCall = () => {
    const call = activeCallRef.current;
    if (call) {
      transportRef.current?.sendDirect(call.peerId, {
        kind: 'call:decline',
        callId: call.callId,
      });
    }
    cleanupCall();
  };

  const handleHangupCall = () => {
    const call = activeCallRef.current;
    if (call) {
      transportRef.current?.sendDirect(call.peerId, {
        kind: 'call:end',
        callId: call.callId,
      });
    }
    cleanupCall();
  };

  const handleToggleCallMute = () => {
    setActiveCall((prev) => {
      if (!prev) return null;
      const nextMuted = !prev.muted;
      prev.localStream?.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
      return { ...prev, muted: nextMuted };
    });
  };

  const handleToggleCallCamera = () => {
    setActiveCall((prev) => {
      if (!prev) return null;
      const nextOff = !prev.cameraOff;
      prev.localStream?.getVideoTracks().forEach((t) => {
        t.enabled = !nextOff;
      });
      return { ...prev, cameraOff: nextOff };
    });
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (!profile || !activeConversation || activeConversation.kind === 'self') return;
    const payload: WirePayload = {
      kind: 'typing',
      conversationId: activeConversation.id,
      senderName: profile.name,
      isTyping,
    };
    if (activeConversation.kind === 'dm' && activeConversation.peerId) {
      transportRef.current?.sendDirect(activeConversation.peerId, payload);
    } else if (activeConversation.kind === 'group') {
      transportRef.current?.sendGroup(
        (activeConversation.members || []).map((m) => m.peerId),
        payload
      );
    }
  };

  const filteredConversations = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q)
    );
  }, [conversations, chatSearch]);

  const activePeerPresence = useMemo(() => {
    if (!activeConversation || activeConversation.kind !== 'dm') return undefined;
    return peers.find((p) => p.peerId === activeConversation.peerId);
  }, [activeConversation, peers]);

  const activeTypingNames = useMemo(() => {
    if (!activeConversation) return [];
    return Object.values(typingMap[activeConversation.id] || {});
  }, [activeConversation, typingMap]);

  if (!hydrated) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#EFECE6] dark:bg-[#0B141A]">
        <div className="text-sm font-medium text-[#54656F] dark:text-[#8696A0]">
          Opening local storage…
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <OnboardingScreen
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onComplete={handleOnboardingComplete}
      />
    );
  }

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative flex h-[100dvh] w-full overflow-hidden bg-[#EFECE6] text-[#111B21] dark:bg-[#0B141A] dark:text-[#E9EDEF]">
      {/* Left Sidebar (full-width on mobile; gently scales back when chat pushes over it on mobile) */}
      <aside
        className={`flex h-full w-full shrink-0 flex-col border-r border-[#E5E3DD] bg-white transition-transform duration-300 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] md:w-[340px] md:translate-x-0 md:scale-100 lg:w-[376px] dark:border-[#202C33] dark:bg-[#111B21] ${
          activeConversation ? 'max-md:-translate-x-[22%] max-md:opacity-80' : 'translate-x-0 opacity-100'
        }`}
      >
        {/* Sidebar Top Header (iOS frosted glass) */}
        <div className="ios-glass flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[#E5E3DD]/70 px-4 dark:border-[#202C33]/80">
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => setActiveTab('device')}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <Avatar
              name={profile.name}
              color={profile.color}
              src={profile.avatar}
              size="sm"
            />
            <span className="truncate text-[15px] font-semibold tracking-tight text-[#111B21] dark:text-[#E9EDEF]">
              {profile.name}
            </span>
          </motion.button>

          <div className="flex shrink-0 items-center gap-0.5">
            <motion.button
              whileTap={IOS_ICON_TAP}
              type="button"
              onClick={handleToggleTheme}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle dark mode"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
            >
              {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </motion.button>
            <motion.button
              whileTap={IOS_ICON_TAP}
              type="button"
              onClick={() => setShowLookModal(true)}
              title="Wallpapers & colors"
              aria-label="Customize look"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
            >
              <Palette className="h-[18px] w-[18px]" />
            </motion.button>
            <motion.button
              whileTap={IOS_ICON_TAP}
              type="button"
              onClick={() => setShowNewGroup(true)}
              title="New group chat"
              aria-label="New group chat"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
            >
              <Plus className="h-5 w-5" />
            </motion.button>
            <motion.button
              whileTap={IOS_ICON_TAP}
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.origin);
                  showToast('Link copied — open on another phone or laptop');
                } catch {
                  showToast('Share this page URL with friends to chat');
                }
              }}
              title="Copy invite link"
              aria-label="Copy invite link"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
            >
              <Copy className="h-[17px] w-[17px]" />
            </motion.button>
          </div>
        </div>

        {/* Desktop Segmented Navigation Tabs with sliding iOS indicator */}
        <div className="hidden border-b border-[#ECEAE4] px-3 py-2 md:block dark:border-[#202C33]">
          <div className="relative grid grid-cols-4 rounded-xl bg-[#F4F3EE] p-1 dark:bg-[#202C33]">
            {([
              ['chats', 'Chats', totalUnread > 0 ? totalUnread : 0],
              ['people', 'People', peers.length],
              ['media', 'Media', 0],
              ['device', 'Device', 0],
            ] as Array<[ActiveTab, string, number]>).map(([key, label, count]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`relative z-10 min-h-[34px] whitespace-nowrap rounded-lg px-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'text-[#111B21] dark:text-[#E9EDEF]'
                      : 'text-[#54656F] hover:text-[#111B21] dark:text-[#8696A0] dark:hover:text-[#E9EDEF]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-segment-pill"
                      transition={IOS_SNAP}
                      className="absolute inset-0 -z-10 rounded-lg bg-white shadow-[0_1px_4px_rgba(17,27,33,0.08)] dark:bg-[#111B21]"
                    />
                  )}
                  {label}
                  {count > 0 && (
                    <span className="nc-accent-text ml-1 font-mono text-[10px] tabular-nums">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sidebar Body with smooth cross-slide transitions */}
        <div className="min-h-0 flex-1 overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
          {activeTab === 'chats' && (
            <motion.div
              key="tab-chats"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: IOS_EASE }}
              className="flex h-full flex-col"
            >
              {/* Online Now & Live Vibes Strip */}
              <div className="border-b border-[#ECEAE4] px-3 pb-2.5 pt-2.5 dark:border-[#202C33]">
                <div className="thin-scroll flex items-start gap-3 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setShowVibeEditor(true)}
                    className="group flex w-14 shrink-0 flex-col items-center gap-1 text-center"
                  >
                    <div
                      className={`relative rounded-full p-[2px] ${
                        profile.vibe ? 'vibe-ring' : 'bg-[#E5E3DD] dark:bg-[#2A3942]'
                      }`}
                    >
                      <div className="rounded-full bg-white p-[1.5px] dark:bg-[#111B21]">
                        <Avatar
                          name={profile.name}
                          color={profile.color}
                          src={profile.avatar}
                          size="md"
                        />
                      </div>
                      <span className="nc-accent-bg absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white text-[10px] font-bold dark:border-[#111B21]">
                        {profile.vibe ? profile.vibe.emoji : '+'}
                      </span>
                    </div>
                    <span className="w-full truncate text-[11px] font-medium text-[#54656F] dark:text-[#AEBAC1]">
                      {profile.vibe ? 'You' : 'Status'}
                    </span>
                  </button>

                  {peers.map((peer) => (
                    <button
                      key={peer.peerId}
                      type="button"
                      onClick={() => {
                        if (peer.vibe) setViewingVibePeer(peer);
                        else openDirectChat(peer);
                      }}
                      className="flex w-14 shrink-0 flex-col items-center gap-1 text-center"
                    >
                      <div
                        className={`relative rounded-full p-[2px] ${
                          peer.vibe
                            ? 'vibe-ring'
                            : 'bg-emerald-500/70'
                        }`}
                      >
                        <div className="rounded-full bg-white p-[1.5px] dark:bg-[#111B21]">
                          <Avatar
                            name={peer.name}
                            color={peer.color}
                            src={peer.avatar}
                            size="md"
                          />
                        </div>
                        {peer.vibe && (
                          <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#182229] text-[10px] dark:border-[#111B21]">
                            {peer.vibe.emoji}
                          </span>
                        )}
                      </div>
                      <span className="w-full truncate text-[11px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                        {peer.name}
                      </span>
                    </button>
                  ))}

                  {peers.length === 0 && (
                    <div className="flex h-[54px] flex-1 items-center pl-1 text-[11.5px] leading-snug text-[#667781] dark:text-[#8696A0]">
                      Others who open NameChat show up here by name.
                    </div>
                  )}
                </div>
              </div>

              {/* Search chats */}
              <div className="px-3 py-2">
                <div className="flex h-10 items-center gap-2 rounded-xl bg-[#F4F3EE] px-3 dark:bg-[#202C33]">
                  <Search className="h-4 w-4 shrink-0 text-[#667781] dark:text-[#8696A0]" />
                  <input
                    type="text"
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    placeholder="Search chats"
                    className="w-full bg-transparent text-sm text-[#111B21] placeholder:text-[#8696A0] focus:outline-none dark:text-[#E9EDEF]"
                  />
                  {chatSearch && (
                    <button
                      type="button"
                      onClick={() => setChatSearch('')}
                      aria-label="Clear search"
                      className="text-[#667781] hover:text-[#111B21] dark:hover:text-[#E9EDEF]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Conversation list */}
              <div className="thin-scroll flex-1 overflow-y-auto divide-y divide-[#F0EFEA] dark:divide-[#202C33]">
                {filteredConversations.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  const livePeer =
                    conv.kind === 'dm'
                      ? peers.find((p) => p.peerId === conv.peerId)
                      : undefined;
                  const typingNames = Object.values(typingMap[conv.id] || {});

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setActiveConversationId(conv.id)}
                      className={`flex min-h-[72px] w-full items-center gap-3 px-4 py-2.5 text-left transition ${
                        isActive
                          ? 'bg-[#EFECE6] dark:bg-[#2A3942]'
                          : 'hover:bg-[#F7F6F3] dark:hover:bg-[#202C33]/70'
                      }`}
                    >
                      <Avatar
                        name={conv.title}
                        color={livePeer?.color || conv.color}
                        src={livePeer?.avatar || conv.avatar}
                        kind={conv.kind}
                        online={conv.kind === 'dm' && !!livePeer}
                        size="lg"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[15px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                            {conv.title}
                          </span>
                          <span
                            className={`shrink-0 font-mono text-[11px] tabular-nums ${
                              conv.unreadCount > 0
                                ? 'nc-accent-text font-medium'
                                : 'text-[#667781] dark:text-[#8696A0]'
                            }`}
                          >
                            {formatConversationTime(conv.lastMessageAt)}
                          </span>
                        </div>

                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p
                            className={`flex min-w-0 items-center gap-1 truncate text-[13px] ${
                              typingNames.length > 0
                                ? 'nc-accent-text font-medium'
                                : 'text-[#667781] dark:text-[#8696A0]'
                            }`}
                          >
                            {typingNames.length > 0 ? (
                              'typing…'
                            ) : (
                              <>
                                {conv.lastMessageKind === 'image' && (
                                  <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                                )}
                                {conv.lastMessageKind === 'video' && (
                                  <Film className="h-3.5 w-3.5 shrink-0" />
                                )}
                                {conv.lastMessageKind === 'audio' && (
                                  <Mic className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span className="truncate">{conv.lastMessageText}</span>
                              </>
                            )}
                          </p>
                          {conv.unreadCount > 0 && (
                            <span className="nc-accent-bg flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-semibold tabular-nums">
                              {conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {activeTab === 'people' && (
            <motion.div
              key="tab-people"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: IOS_EASE }}
              className="thin-scroll flex h-full flex-col overflow-y-auto"
            >
              <div className="border-b border-[#ECEAE4] px-4 py-3.5 dark:border-[#202C33]">
                <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  Online right now ({peers.length})
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#667781] dark:text-[#8696A0]">
                  {connectionState === 'connected'
                    ? 'Anyone who opens NameChat with just their name appears here instantly.'
                    : 'Local tab discovery active. Reconnecting for other devices…'}
                </p>
              </div>

              {peers.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F3EE] text-[#667781] dark:bg-[#202C33] dark:text-[#8696A0]">
                    <Users className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                    Waiting for someone to join
                  </p>
                  <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-[#667781] dark:text-[#8696A0]">
                    Open this link in another browser tab, phone, or laptop and type a name to chat live and share photos or videos.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(window.location.origin);
                        showToast('Invite link copied');
                      } catch {
                        showToast('Copy the page URL from the address bar');
                      }
                    }}
                    className="nc-accent-bg mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-semibold transition hover:opacity-90"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy invite link
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#F0EFEA] dark:divide-[#202C33]">
                  {peers.map((peer) => (
                    <button
                      key={peer.peerId}
                      type="button"
                      onClick={() => openDirectChat(peer)}
                      className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-[#F7F6F3] dark:hover:bg-[#202C33]"
                    >
                      <Avatar
                        name={peer.name}
                        color={peer.color}
                        src={peer.avatar}
                        size="lg"
                        online
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                          {peer.name}
                        </p>
                        <p className="truncate text-xs text-[#667781] dark:text-[#8696A0]">
                          {peer.vibe
                            ? `${peer.vibe.emoji} ${peer.vibe.text}`
                            : peer.p2pConnected
                              ? 'Direct P2P ready'
                              : peer.source === 'local-tab'
                                ? 'Open in another tab'
                                : 'Online · Tap to message'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'media' && (
            <motion.div
              key="tab-media"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: IOS_EASE }}
              className="h-full"
            >
              <MediaGalleryPanel
                mediaItems={allMedia}
                onOpenLightbox={(item) => setLightboxItem(item)}
              />
            </motion.div>
          )}

          {activeTab === 'device' && (
            <motion.div
              key="tab-device"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: IOS_EASE }}
              className="h-full"
            >
              <DeviceStoragePanel
                profile={profile}
                stats={stats}
                theme={theme}
                onToggleTheme={handleToggleTheme}
                onOpenLook={() => setShowLookModal(true)}
                onUpdateProfile={handleUpdateProfile}
                onBackupImported={async () => {
                  await refreshConversations();
                  await refreshStatsAndMedia();
                  if (activeConversationId) {
                    setMessages(await loadMessages(activeConversationId));
                  }
                }}
                onRequestClearMedia={() =>
                  setConfirmState({
                    title: 'Clear saved photos & videos?',
                    description:
                      'This removes all photos, videos, and voice notes stored in this browser. Text messages remain.',
                    confirmLabel: 'Clear media',
                    danger: true,
                    onConfirm: async () => {
                      await clearAllMedia();
                      await refreshStatsAndMedia();
                      if (activeConversationId) {
                        setMessages(await loadMessages(activeConversationId));
                      }
                      setConfirmState(null);
                      showToast('Local media cleared');
                    },
                  })
                }
                onRequestResetAll={() =>
                  setConfirmState({
                    title: 'Erase all local data?',
                    description:
                      'Everything saved on this device—your name, chats, photos, videos, and voice notes—will be permanently deleted.',
                    confirmLabel: 'Erase everything',
                    danger: true,
                    onConfirm: async () => {
                      await wipeAllLocalData();
                      setConfirmState(null);
                      setActiveConversationId(null);
                      setMessages([]);
                      setConversations([]);
                      setAllMedia([]);
                      setStats(EMPTY_STATS);
                      setProfile(null);
                    },
                  })
                }
                onToast={showToast}
              />
            </motion.div>
          )}
          </AnimatePresence>
        </div>

        {/* Mobile Bottom Thumb-Zone Navigation Bar (iOS frosted glass) */}
        <nav className="ios-glass pb-safe grid min-h-[64px] shrink-0 grid-cols-4 items-center border-t border-[#E5E3DD]/70 pt-1 md:hidden dark:border-[#202C33]/80">
          {([
            ['chats', 'Chats', MessageSquare],
            ['people', 'People', Users],
            ['media', 'Media', ImageIcon],
            ['device', 'Device', HardDrive],
          ] as Array<[ActiveTab, string, React.ComponentType<{ className?: string }>]>).map(
            ([key, label, Icon]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 transition ${
                    active
                      ? 'nc-accent-text'
                      : 'text-[#667781] dark:text-[#8696A0]'
                  }`}
                >
                  <div className="relative">
                    <Icon className="h-5 w-5" />
                    {key === 'chats' && totalUnread > 0 && (
                      <span className="nc-accent-bg absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold tabular-nums">
                        {totalUnread}
                      </span>
                    )}
                    {key === 'people' && peers.length > 0 && (
                      <span className="nc-accent-bg absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold tabular-nums">
                        {peers.length}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-medium">{label}</span>
                </button>
              );
            }
          )}
        </nav>
      </aside>

      {/* Right Main Chat Pane (iOS push-in slide on mobile, crisp swap on desktop) */}
      <main
        className={`fixed inset-0 z-30 flex min-w-0 flex-1 flex-col bg-[#EFECE6] shadow-2xl transition-transform duration-300 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] md:static md:z-auto md:translate-x-0 md:shadow-none dark:bg-[#0B141A] ${
          activeConversation
            ? 'translate-x-0 pointer-events-auto'
            : 'translate-x-full pointer-events-none md:pointer-events-auto md:translate-x-0'
        }`}
      >
        {activeConversation ? (
          <ChatPane
            key={activeConversation.id}
            profile={profile}
            conversation={activeConversation}
            messages={messages}
            peerPresence={activePeerPresence}
            typingNames={activeTypingNames}
            onBack={() => setActiveConversationId(null)}
            onSendText={handleSendText}
            onSendFiles={handleSendFiles}
            onSendVoiceNote={handleSendVoiceNote}
            onToggleReaction={handleToggleReaction}
            onToggleStar={handleToggleStar}
            onStartCall={handleStartCall}
            onEmojiEffect={triggerEmojiBurst}
            onDeleteMessage={handleDeleteMessage}
            onDeleteConversation={() =>
              setConfirmState({
                title: `Delete "${activeConversation.title}"?`,
                description:
                  'Removes this chat and its locally saved photos and videos from this device.',
                confirmLabel: 'Delete chat',
                danger: true,
                onConfirm: async () => {
                  const delId = activeConversation.id;
                  await deleteConversationLocal(delId);
                  setConversations((prev) => prev.filter((c) => c.id !== delId));
                  setActiveConversationId(null);
                  setConfirmState(null);
                  await refreshStatsAndMedia();
                  showToast('Chat deleted from this device');
                },
              })
            }
            onTypingChange={handleTypingChange}
            onOpenLightbox={(item) => setLightboxItem(item)}
            onToast={showToast}
          />
        ) : (
          <div className="chat-wallpaper flex h-full w-full flex-col items-center justify-center p-8 text-center">
            <div className="max-w-md rounded-2xl bg-white/90 px-8 py-9 shadow-[0_8px_32px_rgba(17,27,33,0.06)] backdrop-blur-sm dark:bg-[#111B21]/90">
              <div className="nc-accent-bg mx-auto flex h-12 w-12 items-center justify-center rounded-2xl">
                <MessageSquare className="h-6 w-6" />
              </div>
              <h2 className="mt-5 text-2xl font-bold tracking-tight text-[#111B21] dark:text-[#E9EDEF]">
                NameChat
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#54656F] dark:text-[#8696A0]">
                Pick a chat on the left, open People to message anyone currently online by name, or use Notes & Media to store photos and videos right on this device.
              </p>
              <div className="mt-6 flex items-center justify-center gap-3 text-xs text-[#667781] dark:text-[#8696A0]">
                <span className="font-mono tabular-nums">
                  {formatBytes(stats.totalMediaBytes)} saved locally
                </span>
                <span aria-hidden="true">·</span>
                <span>No cloud database</span>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveConversationId(SELF_CONVERSATION_ID)}
                  className="nc-accent-bg inline-flex min-h-[42px] items-center justify-center rounded-xl px-5 text-sm font-semibold transition hover:opacity-90"
                >
                  Open Notes & Media
                </button>
                <button
                  type="button"
                  onClick={() => setShowLookModal(true)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#D9D6CE] bg-white/80 px-4 text-sm font-medium text-[#111B21] transition hover:bg-white dark:border-[#2A3942] dark:bg-[#202C33]/80 dark:text-[#E9EDEF]"
                >
                  <Palette className="h-4 w-4" />
                  Customize look
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modals & Overlays */}
      <NewGroupModal
        open={showNewGroup}
        peers={peers}
        onClose={() => setShowNewGroup(false)}
        onCreate={handleCreateGroup}
      />

      <LookCustomizerModal
        open={showLookModal}
        theme={theme}
        wallpaper={wallpaper}
        accent={accent}
        onSetTheme={handleSetTheme}
        onSetWallpaper={handleSetWallpaper}
        onSetAccent={handleSetAccent}
        onClose={() => setShowLookModal(false)}
      />

      <VibeEditorModal
        open={showVibeEditor}
        currentVibe={profile.vibe}
        onSave={handleSaveVibe}
        onClose={() => setShowVibeEditor(false)}
      />

      <VibeViewerModal
        peer={viewingVibePeer}
        onClose={() => setViewingVibePeer(null)}
        onMessagePeer={(peer) => openDirectChat(peer)}
      />

      <CallOverlay
        call={activeCall}
        onAccept={handleAcceptCall}
        onDecline={handleDeclineCall}
        onHangup={handleHangupCall}
        onToggleMute={handleToggleCallMute}
        onToggleCamera={handleToggleCallCamera}
      />

      <EmojiBurst emoji={emojiBurst.emoji} triggerId={emojiBurst.id} />

      <MediaLightbox
        item={lightboxItem}
        onClose={handleCloseLightbox}
        onDelete={
          lightboxItem?.messageId
            ? async (item) => {
                setLightboxItem(null);
                if (item.messageId) {
                  await handleDeleteMessage(item.messageId);
                }
              }
            : undefined
        }
      />

      <ConfirmModal
        open={!!confirmState}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        danger={confirmState?.danger}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => confirmState?.onConfirm()}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.94 }}
            transition={IOS_SHEET_SPRING}
            role="status"
            aria-live="polite"
            className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-2xl bg-[#111B21]/92 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-md md:bottom-6 dark:bg-[#E9EDEF]/95 dark:text-[#111B21]"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
