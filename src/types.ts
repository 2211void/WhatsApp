export type MediaKind = 'image' | 'video' | 'audio';

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'saved';

export type WallpaperTheme = 'paper' | 'aurora' | 'cosmic' | 'sunset' | 'jade';
export type AccentTheme = 'emerald' | 'ocean' | 'violet' | 'coral' | 'amber';

export interface PeerVibe {
  emoji: string;
  text: string;
  updatedAt: number;
}

export interface UserProfile {
  peerId: string; // Internal routing handle generated automatically; never shown as an ID to enter
  name: string;
  color: string;
  avatar?: string; // Small local data URL
  about: string;
  vibe?: PeerVibe;
  createdAt: number;
}

export interface PeerPresence {
  peerId: string;
  name: string;
  color: string;
  avatar?: string;
  about?: string;
  vibe?: PeerVibe;
  joinedAt: number;
  source?: 'online' | 'local-tab';
  p2pConnected?: boolean;
}

export interface Conversation {
  id: string; // "self" | "dm:<peerId>" | "group:<uuid>"
  kind: 'self' | 'dm' | 'group';
  title: string;
  color: string;
  avatar?: string;
  peerId?: string; // for DM
  members?: Array<{ peerId: string; name: string; color: string }>; // for group
  lastMessageText: string;
  lastMessageKind?: 'text' | MediaKind;
  lastMessageAt: number;
  unreadCount: number;
  pinned?: boolean;
}

export interface MessageMediaMeta {
  mediaId: string;
  kind: MediaKind;
  mimeType: string;
  fileName: string;
  size: number;
  width?: number;
  height?: number;
  duration?: number; // seconds for video/audio
  thumbnail?: string; // small JPEG data URL for video preview
  viewOnce?: boolean;
  viewed?: boolean;
}

export interface ReplyPreview {
  messageId: string;
  senderName: string;
  text: string;
  mediaKind?: MediaKind;
}

export interface MessageReaction {
  emoji: string;
  senderPeerId: string;
  senderName: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderPeerId: string;
  senderName: string;
  text: string;
  createdAt: number;
  status: MessageStatus;
  media?: MessageMediaMeta;
  replyTo?: ReplyPreview;
  reactions?: MessageReaction[];
  starred?: boolean;
  deleted?: boolean;
  transferProgress?: number; // 0-100 during chunked send/receive
  transport?: 'local' | 'p2p' | 'relay' | 'tab';
}

export interface StoredMediaBlob {
  mediaId: string;
  conversationId: string;
  messageId: string;
  kind: MediaKind;
  mimeType: string;
  fileName: string;
  size: number;
  blob: Blob;
  thumbnail?: string;
  width?: number;
  height?: number;
  duration?: number;
  createdAt: number;
}

export interface StorageStats {
  totalMessages: number;
  totalConversations: number;
  imageCount: number;
  imageBytes: number;
  videoCount: number;
  videoBytes: number;
  audioCount: number;
  audioBytes: number;
  totalMediaBytes: number;
  quotaBytes?: number;
  usageBytes?: number;
}

export type ActiveTab = 'chats' | 'people' | 'media' | 'device';

export type CallKind = 'audio' | 'video';

// Wire protocol payloads sent over WebRTC DataChannel, BroadcastChannel, or ephemeral WebSocket relay
export type WirePayload =
  | { kind: 'rtc:offer'; sdp: RTCSessionDescriptionInit }
  | { kind: 'rtc:answer'; sdp: RTCSessionDescriptionInit }
  | { kind: 'rtc:ice'; candidate: RTCIceCandidateInit }
  | {
      kind: 'call:offer';
      callId: string;
      callKind: CallKind;
      callerName: string;
      callerColor: string;
      callerAvatar?: string;
      sdp: RTCSessionDescriptionInit;
    }
  | { kind: 'call:answer'; callId: string; sdp: RTCSessionDescriptionInit }
  | { kind: 'call:ice'; callId: string; candidate: RTCIceCandidateInit }
  | { kind: 'call:decline'; callId: string }
  | { kind: 'call:end'; callId: string }
  | { kind: 'typing'; conversationId: string; senderName: string; isTyping: boolean }
  | {
      kind: 'chat:text';
      message: Omit<ChatMessage, 'conversationId' | 'status' | 'transferProgress' | 'transport'>;
      groupMeta?: {
        groupId: string;
        title: string;
        color: string;
        members: Array<{ peerId: string; name: string; color: string }>;
      };
    }
  | {
      kind: 'media:start';
      transferId: string;
      message: Omit<ChatMessage, 'conversationId' | 'status' | 'transferProgress' | 'transport'>;
      totalChunks: number;
      totalSize: number;
      groupMeta?: {
        groupId: string;
        title: string;
        color: string;
        members: Array<{ peerId: string; name: string; color: string }>;
      };
    }
  | {
      kind: 'media:chunk';
      transferId: string;
      index: number;
      data: string; // base64 chunk
    }
  | {
      kind: 'media:complete';
      transferId: string;
    }
  | {
      kind: 'receipt:delivered';
      messageId: string;
      conversationKey: string;
    }
  | {
      kind: 'receipt:read';
      messageIds: string[];
      conversationKey: string;
    }
  | {
      kind: 'reaction:toggle';
      messageId: string;
      conversationKey: string;
      emoji: string;
      senderName: string;
    }
  | {
      kind: 'message:delete';
      messageId: string;
      conversationKey: string;
    }
  | {
      kind: 'media:viewed';
      messageId: string;
    };

export const AVATAR_COLORS = [
  '#008069',
  '#1F6E8C',
  '#7C5295',
  '#B85D43',
  '#3A6B35',
  '#4A5D85',
  '#9A6324',
  '#5D6D7E',
];

export const ACCENT_PRESETS: Array<{
  id: AccentTheme;
  label: string;
  primary: string;
  darkPrimary: string;
  bubbleLight: string;
  bubbleDark: string;
}> = [
  { id: 'emerald', label: 'Emerald', primary: '#008069', darkPrimary: '#00A884', bubbleLight: '#D9FDD3', bubbleDark: '#005C4B' },
  { id: 'ocean', label: 'Ocean', primary: '#0284C7', darkPrimary: '#38BDF8', bubbleLight: '#E0F2FE', bubbleDark: '#075985' },
  { id: 'violet', label: 'Violet', primary: '#7C3AED', darkPrimary: '#A78BFA', bubbleLight: '#EDE9FE', bubbleDark: '#4C1D95' },
  { id: 'coral', label: 'Coral', primary: '#E11D48', darkPrimary: '#FB7185', bubbleLight: '#FFE4E6', bubbleDark: '#881337' },
  { id: 'amber', label: 'Amber', primary: '#D97706', darkPrimary: '#FBBF24', bubbleLight: '#FEF3C7', bubbleDark: '#78350F' },
];

export const WALLPAPER_PRESETS: Array<{
  id: WallpaperTheme;
  label: string;
  swatchLight: string;
  swatchDark: string;
}> = [
  { id: 'paper', label: 'Classic', swatchLight: 'linear-gradient(135deg,#EFECE6,#E2DDD3)', swatchDark: 'linear-gradient(135deg,#0B141A,#18242C)' },
  { id: 'aurora', label: 'Aurora', swatchLight: 'linear-gradient(135deg,#C8F5E5,#D8E4FF,#FBE0F0)', swatchDark: 'linear-gradient(135deg,#062426,#17173E,#2C1638)' },
  { id: 'cosmic', label: 'Cosmic', swatchLight: 'linear-gradient(135deg,#DDE8FF,#EFE4FF,#D6F6F2)', swatchDark: 'linear-gradient(135deg,#050816,#121A3A,#0B2A30)' },
  { id: 'sunset', label: 'Sunset', swatchLight: 'linear-gradient(135deg,#FFE4D6,#FAD1E8,#E6DBFF)', swatchDark: 'linear-gradient(135deg,#1D0D18,#361626,#151833)' },
  { id: 'jade', label: 'Cyber Jade', swatchLight: 'linear-gradient(135deg,#D1FAE5,#CCFBF1,#E0F2FE)', swatchDark: 'linear-gradient(135deg,#031917,#082F2C,#0A2436)' },
];

export const QUICK_VIBES: Array<{ emoji: string; text: string }> = [
  { emoji: '⚡', text: 'Online & ready' },
  { emoji: '☕', text: 'Grabbing coffee' },
  { emoji: '🎧', text: 'Listening to music' },
  { emoji: '📸', text: 'Sharing photos' },
  { emoji: '🎮', text: 'Gaming' },
  { emoji: '🌙', text: 'Late night chat' },
];

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
export const QUICK_EMOJIS = [
  '😀', '😂', '😍', '🥰', '😎', '🤔', '😭', '🙌',
  '👍', '👏', '🔥', '❤️', '🎉', '🙏', '✨', '👌',
  '📷', '🎥', '🎵', '📍', '☀️', '🌙', '☕', '🌿',
];
