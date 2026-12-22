import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PeerInfo {
  peerId: string;
  name: string;
  color: string;
  avatar?: string; // small compressed dataURL or undefined
  about?: string;
  joinedAt: number;
}

interface ClientRecord {
  ws: WebSocket;
  info: PeerInfo;
}

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Ephemeral in-memory presence table only.
// No messages, photos, videos, or histories are ever stored on this server.
const clients = new Map<string, ClientRecord>();

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getPresenceList(): PeerInfo[] {
  return Array.from(clients.values()).map((c) => c.info);
}

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore transient write errors on closing sockets
    }
  }
}

function broadcastPresence(): void {
  const peers = getPresenceList();
  const payload = { type: 'presence:list', peers };
  for (const client of clients.values()) {
    safeSend(client.ws, payload);
  }
}

function sendToPeer(targetId: string, payload: unknown): boolean {
  const target = clients.get(targetId);
  if (!target) return false;
  safeSend(target.ws, payload);
  return true;
}

async function startServer() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'ephemeral-relay', online: clients.size });
  });

  if (isProd) {
    const distDir = path.resolve(__dirname);
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        res.status(404).end();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 20 * 1024 * 1024, // Allows transient chunk pass-through when WebRTC isn't direct
  });

  // Keep-alive ping so mobile phones / NATs don't silently drop idle sockets
  const heartbeat = setInterval(() => {
    for (const [peerId, client] of clients.entries()) {
      if (client.ws.readyState !== WebSocket.OPEN) {
        clients.delete(peerId);
        continue;
      }
      try {
        client.ws.ping();
      } catch {
        clients.delete(peerId);
      }
    }
  }, 25000);

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws) => {
    let registeredPeerId: string | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      // 1. Register or update presence (name-only identity)
      if (type === 'presence:join') {
        const peerId = sanitizeString(msg.peerId, 80);
        const name = sanitizeString(msg.name, 48);
        const color = sanitizeString(msg.color, 24) || '#008069';
        const about = sanitizeString(msg.about, 120);
        const rawAvatar = typeof msg.avatar === 'string' ? msg.avatar : undefined;
        // Guard against oversized avatar payloads in presence broadcast
        const avatar = rawAvatar && rawAvatar.startsWith('data:image/') && rawAvatar.length < 180000
          ? rawAvatar
          : undefined;
        const rawVibe = msg.vibe && typeof msg.vibe === 'object' ? (msg.vibe as Record<string, unknown>) : null;
        const vibe = rawVibe
          ? {
              emoji: sanitizeString(rawVibe.emoji, 12),
              text: sanitizeString(rawVibe.text, 60),
              updatedAt: typeof rawVibe.updatedAt === 'number' ? rawVibe.updatedAt : Date.now(),
            }
          : undefined;

        if (!peerId || !name) return;

        // If peerId switched, drop previous entry for this socket
        if (registeredPeerId && registeredPeerId !== peerId) {
          clients.delete(registeredPeerId);
        }

        registeredPeerId = peerId;
        const info: PeerInfo & { vibe?: { emoji: string; text: string; updatedAt: number } } = {
          peerId,
          name,
          color,
          avatar,
          about,
          vibe: vibe && (vibe.emoji || vibe.text) ? vibe : undefined,
          joinedAt: Date.now(),
        };

        clients.set(peerId, { ws, info });
        broadcastPresence();
        return;
      }

      if (type === 'presence:request') {
        safeSend(ws, { type: 'presence:list', peers: getPresenceList() });
        return;
      }

      if (!registeredPeerId) return;

      // 2. Heartbeat / ping from client
      if (type === 'ping') {
        safeSend(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      // 3. Direct ephemeral forwarding (WebRTC signals, messages, receipts, reactions, media chunks)
      // Server NEVER inspects content or saves anything.
      if (type === 'direct') {
        const to = sanitizeString(msg.to, 80);
        if (!to) return;
        const delivered = sendToPeer(to, {
          type: 'direct',
          from: registeredPeerId,
          payload: msg.payload,
        });
        if (!delivered && msg.ackId) {
          safeSend(ws, {
            type: 'direct:undelivered',
            to,
            ackId: msg.ackId,
          });
        }
        return;
      }

      // 4. Multi-target ephemeral forwarding for group chats
      if (type === 'group') {
        const targets = Array.isArray(msg.targets) ? msg.targets : [];
        const sentTo: string[] = [];
        for (const t of targets) {
          const targetId = sanitizeString(t, 80);
          if (!targetId || targetId === registeredPeerId) continue;
          if (
            sendToPeer(targetId, {
              type: 'group',
              from: registeredPeerId,
              payload: msg.payload,
            })
          ) {
            sentTo.push(targetId);
          }
        }
        if (msg.ackId) {
          safeSend(ws, {
            type: 'group:ack',
            ackId: msg.ackId,
            deliveredCount: sentTo.length,
          });
        }
      }
    });

    ws.on('close', () => {
      if (registeredPeerId) {
        const existing = clients.get(registeredPeerId);
        if (existing && existing.ws === ws) {
          clients.delete(registeredPeerId);
          broadcastPresence();
        }
      }
    });

    ws.on('error', () => {
      if (registeredPeerId) {
        const existing = clients.get(registeredPeerId);
        if (existing && existing.ws === ws) {
          clients.delete(registeredPeerId);
          broadcastPresence();
        }
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NameChat ephemeral relay listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
