import type {
  ChatMessage,
  Conversation,
  StorageStats,
  StoredMediaBlob,
  UserProfile,
} from '../types';
import { blobToDataUrl, dataUrlToBlob } from './format';

const DB_NAME = 'namechat_local_store';
const DB_VERSION = 1;

const STORE_META = 'meta';
const STORE_CONVERSATIONS = 'conversations';
const STORE_MESSAGES = 'messages';
const STORE_MEDIA = 'media';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
        db.createObjectStore(STORE_CONVERSATIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        const msgStore = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' });
        msgStore.createIndex('by_conversation', 'conversationId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        const mediaStore = db.createObjectStore(STORE_MEDIA, { keyPath: 'mediaId' });
        mediaStore.createIndex('by_conversation', 'conversationId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Profile
export async function loadProfile(): Promise<UserProfile | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const row = await reqToPromise<{ key: string; value: UserProfile } | undefined>(
    tx.objectStore(STORE_META).get('profile')
  );
  return row ? row.value : null;
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  tx.objectStore(STORE_META).put({ key: 'profile', value: profile });
  await txDone(tx);
}

// Theme & look preferences stored locally
export async function loadThemePref(): Promise<'light' | 'dark'> {
  try {
    const saved = localStorage.getItem('namechat_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'dark'; // Default to sleek Dark Mode on fresh visits
}

export function saveThemePref(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem('namechat_theme', theme);
  } catch {
    // ignore
  }
}

export function loadLookPrefs(): { wallpaper: 'paper' | 'aurora' | 'cosmic' | 'sunset' | 'jade'; accent: 'emerald' | 'ocean' | 'violet' | 'coral' | 'amber' } {
  try {
    const w = localStorage.getItem('namechat_wallpaper');
    const a = localStorage.getItem('namechat_accent');
    const validW = ['paper', 'aurora', 'cosmic', 'sunset', 'jade'];
    const validA = ['emerald', 'ocean', 'violet', 'coral', 'amber'];
    return {
      wallpaper: (validW.includes(w || '') ? w : 'aurora') as 'paper' | 'aurora' | 'cosmic' | 'sunset' | 'jade',
      accent: (validA.includes(a || '') ? a : 'emerald') as 'emerald' | 'ocean' | 'violet' | 'coral' | 'amber',
    };
  } catch {
    return { wallpaper: 'aurora', accent: 'emerald' };
  }
}

export function saveLookPrefs(wallpaper: string, accent: string): void {
  try {
    localStorage.setItem('namechat_wallpaper', wallpaper);
    localStorage.setItem('namechat_accent', accent);
  } catch {
    // ignore
  }
}

// Conversations
export async function loadConversations(): Promise<Conversation[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_CONVERSATIONS, 'readonly');
  const rows = await reqToPromise<Conversation[]>(tx.objectStore(STORE_CONVERSATIONS).getAll());
  return rows.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
  });
}

export async function saveConversation(conversation: Conversation): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_CONVERSATIONS, 'readwrite');
  tx.objectStore(STORE_CONVERSATIONS).put(conversation);
  await txDone(tx);
}

export async function deleteConversationLocal(conversationId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES, STORE_MEDIA], 'readwrite');
  tx.objectStore(STORE_CONVERSATIONS).delete(conversationId);

  const msgIndex = tx.objectStore(STORE_MESSAGES).index('by_conversation');
  const msgKeys = await reqToPromise<IDBValidKey[]>(msgIndex.getAllKeys(conversationId));
  for (const key of msgKeys) {
    tx.objectStore(STORE_MESSAGES).delete(key);
  }

  const mediaIndex = tx.objectStore(STORE_MEDIA).index('by_conversation');
  const mediaKeys = await reqToPromise<IDBValidKey[]>(mediaIndex.getAllKeys(conversationId));
  for (const key of mediaKeys) {
    tx.objectStore(STORE_MEDIA).delete(key);
  }

  await txDone(tx);
}

// Messages
export async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_MESSAGES, 'readonly');
  const index = tx.objectStore(STORE_MESSAGES).index('by_conversation');
  const rows = await reqToPromise<ChatMessage[]>(index.getAll(conversationId));
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

export async function loadAllMessages(): Promise<ChatMessage[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_MESSAGES, 'readonly');
  return reqToPromise<ChatMessage[]>(tx.objectStore(STORE_MESSAGES).getAll());
}

export async function saveMessage(message: ChatMessage): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MESSAGES, 'readwrite');
  tx.objectStore(STORE_MESSAGES).put(message);
  await txDone(tx);
}

export async function updateMessage(
  messageId: string,
  updater: (prev: ChatMessage) => ChatMessage
): Promise<ChatMessage | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_MESSAGES, 'readwrite');
  const store = tx.objectStore(STORE_MESSAGES);
  const existing = await reqToPromise<ChatMessage | undefined>(store.get(messageId));
  if (!existing) {
    await txDone(tx);
    return null;
  }
  const updated = updater(existing);
  store.put(updated);
  await txDone(tx);
  return updated;
}

export async function deleteMessageLocal(messageId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_MESSAGES, STORE_MEDIA], 'readwrite');
  const msg = await reqToPromise<ChatMessage | undefined>(
    tx.objectStore(STORE_MESSAGES).get(messageId)
  );
  if (msg?.media?.mediaId) {
    tx.objectStore(STORE_MEDIA).delete(msg.media.mediaId);
  }
  tx.objectStore(STORE_MESSAGES).delete(messageId);
  await txDone(tx);
}

// Media Blobs (stored natively as binary Blob in phone/laptop IndexedDB)
export async function saveMediaBlob(media: StoredMediaBlob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MEDIA, 'readwrite');
  tx.objectStore(STORE_MEDIA).put(media);
  await txDone(tx);
}

export async function getMediaBlob(mediaId: string): Promise<StoredMediaBlob | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_MEDIA, 'readonly');
  const row = await reqToPromise<StoredMediaBlob | undefined>(
    tx.objectStore(STORE_MEDIA).get(mediaId)
  );
  return row ?? null;
}

export async function loadAllMediaMeta(): Promise<StoredMediaBlob[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_MEDIA, 'readonly');
  const rows = await reqToPromise<StoredMediaBlob[]>(tx.objectStore(STORE_MEDIA).getAll());
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteMediaBlob(mediaId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MEDIA, 'readwrite');
  tx.objectStore(STORE_MEDIA).delete(mediaId);
  await txDone(tx);
}

export async function clearAllMedia(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_MEDIA, STORE_MESSAGES], 'readwrite');
  tx.objectStore(STORE_MEDIA).clear();
  const msgs = await reqToPromise<ChatMessage[]>(tx.objectStore(STORE_MESSAGES).getAll());
  for (const m of msgs) {
    if (m.media) {
      tx.objectStore(STORE_MESSAGES).put({
        ...m,
        media: undefined,
        text: m.text || `[${m.media.kind === 'image' ? 'Photo' : m.media.kind === 'video' ? 'Video' : 'Voice note'} removed from device]`,
      });
    }
  }
  await txDone(tx);
}

export async function wipeAllLocalData(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(
    [STORE_META, STORE_CONVERSATIONS, STORE_MESSAGES, STORE_MEDIA],
    'readwrite'
  );
  tx.objectStore(STORE_META).clear();
  tx.objectStore(STORE_CONVERSATIONS).clear();
  tx.objectStore(STORE_MESSAGES).clear();
  tx.objectStore(STORE_MEDIA).clear();
  await txDone(tx);
}

// Local device storage metrics
export async function getStorageStats(): Promise<StorageStats> {
  const db = await openDb();
  const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES, STORE_MEDIA], 'readonly');
  const [convs, msgs, mediaItems] = await Promise.all([
    reqToPromise<Conversation[]>(tx.objectStore(STORE_CONVERSATIONS).getAll()),
    reqToPromise<ChatMessage[]>(tx.objectStore(STORE_MESSAGES).getAll()),
    reqToPromise<StoredMediaBlob[]>(tx.objectStore(STORE_MEDIA).getAll()),
  ]);

  let imageCount = 0;
  let imageBytes = 0;
  let videoCount = 0;
  let videoBytes = 0;
  let audioCount = 0;
  let audioBytes = 0;

  for (const item of mediaItems) {
    const size = item.blob?.size ?? item.size ?? 0;
    if (item.kind === 'image') {
      imageCount++;
      imageBytes += size;
    } else if (item.kind === 'video') {
      videoCount++;
      videoBytes += size;
    } else if (item.kind === 'audio') {
      audioCount++;
      audioBytes += size;
    }
  }

  let quotaBytes: number | undefined;
  let usageBytes: number | undefined;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota;
      usageBytes = est.usage;
    } catch {
      // ignore
    }
  }

  return {
    totalMessages: msgs.length,
    totalConversations: convs.length,
    imageCount,
    imageBytes,
    videoCount,
    videoBytes,
    audioCount,
    audioBytes,
    totalMediaBytes: imageBytes + videoBytes + audioBytes,
    quotaBytes,
    usageBytes,
  };
}

// Export full local backup (optionally including raw media blobs up to ~40MB total)
export interface LocalBackupFile {
  version: 1;
  exportedAt: number;
  profile: UserProfile | null;
  conversations: Conversation[];
  messages: ChatMessage[];
  media: Array<{
    mediaId: string;
    conversationId: string;
    messageId: string;
    kind: StoredMediaBlob['kind'];
    mimeType: string;
    fileName: string;
    size: number;
    thumbnail?: string;
    width?: number;
    height?: number;
    duration?: number;
    createdAt: number;
    dataUrl: string;
  }>;
}

export async function exportLocalBackup(includeMedia = true): Promise<Blob> {
  const [profile, conversations, messages, mediaRows] = await Promise.all([
    loadProfile(),
    loadConversations(),
    loadAllMessages(),
    includeMedia ? loadAllMediaMeta() : Promise.resolve([]),
  ]);

  const media: LocalBackupFile['media'] = [];
  for (const row of mediaRows) {
    try {
      const dataUrl = await blobToDataUrl(row.blob);
      media.push({
        mediaId: row.mediaId,
        conversationId: row.conversationId,
        messageId: row.messageId,
        kind: row.kind,
        mimeType: row.mimeType,
        fileName: row.fileName,
        size: row.size,
        thumbnail: row.thumbnail,
        width: row.width,
        height: row.height,
        duration: row.duration,
        createdAt: row.createdAt,
        dataUrl,
      });
    } catch {
      // Skip unreadable blob
    }
  }

  const payload: LocalBackupFile = {
    version: 1,
    exportedAt: Date.now(),
    profile,
    conversations,
    messages,
    media,
  };

  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

export async function importLocalBackup(file: File): Promise<{
  conversationsImported: number;
  messagesImported: number;
  mediaImported: number;
}> {
  const text = await file.text();
  const parsed = JSON.parse(text) as LocalBackupFile;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.conversations)) {
    throw new Error('Invalid NameChat backup file.');
  }

  const db = await openDb();
  const tx = db.transaction([STORE_CONVERSATIONS, STORE_MESSAGES], 'readwrite');
  for (const conv of parsed.conversations) {
    if (conv && conv.id) tx.objectStore(STORE_CONVERSATIONS).put(conv);
  }
  for (const msg of parsed.messages || []) {
    if (msg && msg.id && msg.conversationId) tx.objectStore(STORE_MESSAGES).put(msg);
  }
  await txDone(tx);

  let mediaImported = 0;
  for (const m of parsed.media || []) {
    if (!m?.mediaId || !m?.dataUrl) continue;
    try {
      const blob = await dataUrlToBlob(m.dataUrl);
      await saveMediaBlob({
        mediaId: m.mediaId,
        conversationId: m.conversationId,
        messageId: m.messageId,
        kind: m.kind,
        mimeType: m.mimeType,
        fileName: m.fileName,
        size: blob.size,
        blob,
        thumbnail: m.thumbnail,
        width: m.width,
        height: m.height,
        duration: m.duration,
        createdAt: m.createdAt,
      });
      mediaImported++;
    } catch {
      // ignore corrupted entry
    }
  }

  return {
    conversationsImported: parsed.conversations.length,
    messagesImported: (parsed.messages || []).length,
    mediaImported,
  };
}
