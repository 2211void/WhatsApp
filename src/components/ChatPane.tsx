import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CornerUpLeft,
  Download,
  Eye,
  EyeOff,
  Film,
  HardDrive,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Phone,
  Search,
  Send,
  Smile,
  Square,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  QUICK_EMOJIS,
  QUICK_REACTIONS,
  type ChatMessage,
  type Conversation,
  type PeerPresence,
  type ReplyPreview,
  type UserProfile,
} from '../types';
import {
  detectMediaKind,
  formatBytes,
  formatDateDivider,
  formatDuration,
  formatMessageTime,
  triggerDownload,
} from '../lib/format';
import { IOS_BUBBLE_SPRING, IOS_EASE, IOS_ICON_TAP, IOS_SNAP } from '../lib/motion';
import { Avatar } from './Avatar';
import { MediaBubble } from './MediaBubble';
import type { LightboxItem } from './MediaLightbox';

export interface StagedFile {
  id: string;
  file: File;
  kind: 'image' | 'video' | 'audio';
  previewUrl: string;
}

interface ChatPaneProps {
  profile: UserProfile;
  conversation: Conversation;
  messages: ChatMessage[];
  peerPresence?: PeerPresence;
  typingNames: string[];
  onBack: () => void;
  onSendText: (text: string, replyTo?: ReplyPreview) => void;
  onSendFiles: (
    files: StagedFile[],
    caption: string,
    replyTo?: ReplyPreview,
    viewOnce?: boolean
  ) => void;
  onSendVoiceNote: (blob: Blob, durationSec: number, replyTo?: ReplyPreview) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onToggleStar: (messageId: string) => void;
  onStartCall: (kind: 'audio' | 'video') => void;
  onEmojiEffect: (emoji: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onDeleteConversation: () => void;
  onTypingChange: (isTyping: boolean) => void;
  onOpenLightbox: (item: LightboxItem) => void;
  onToast: (msg: string) => void;
}

export const ChatPane: React.FC<ChatPaneProps> = ({
  profile,
  conversation,
  messages,
  peerPresence,
  typingNames,
  onBack,
  onSendText,
  onSendFiles,
  onSendVoiceNote,
  onToggleReaction,
  onToggleStar,
  onStartCall,
  onEmojiEffect,
  onDeleteMessage,
  onDeleteConversation,
  onTypingChange,
  onOpenLightbox,
  onToast,
}) => {
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ReplyPreview | null>(null);
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [viewOnce, setViewOnce] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  // Clean up preview URLs when leaving conversation or unmounting
  useEffect(() => {
    return () => {
      for (const f of stagedFiles) {
        URL.revokeObjectURL(f.previewUrl);
      }
    };
  }, [conversation.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset UI states when switching conversations
  useEffect(() => {
    setReplyTo(null);
    setShowEmoji(false);
    setShowAttachMenu(false);
    setActiveActionMsgId(null);
    setSearchQuery('');
    setStarredOnly(false);
    setViewOnce(false);
    setShowSearch(false);
    stopRecording(true);
  }, [conversation.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll to latest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typingNames.length]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (starredOnly && !m.starred) return false;
      if (!q) return true;
      return (
        m.text.toLowerCase().includes(q) ||
        m.media?.fileName.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q)
      );
    });
  }, [messages, searchQuery, starredOnly]);

  // Group messages by date divider
  const renderedRows = useMemo(() => {
    const rows: Array<
      | { kind: 'date'; id: string; label: string }
      | { kind: 'msg'; id: string; msg: ChatMessage }
    > = [];
    let lastDateLabel = '';
    for (const msg of filteredMessages) {
      const label = formatDateDivider(msg.createdAt);
      if (label !== lastDateLabel) {
        rows.push({ kind: 'date', id: `d_${label}_${msg.id}`, label });
        lastDateLabel = label;
      }
      rows.push({ kind: 'msg', id: msg.id, msg });
    }
    return rows;
  }, [filteredMessages]);

  const stageFileList = (fileList: FileList | File[]) => {
    const added: StagedFile[] = [];
    for (const file of Array.from(fileList)) {
      const kind = detectMediaKind(file.type, file.name);
      if (!kind) {
        onToast(`Unsupported file type: ${file.name}`);
        continue;
      }
      // Guard browser IndexedDB / relay sanity (100MB hard safety cap)
      if (file.size > 100 * 1024 * 1024) {
        onToast(`${file.name} is larger than 100 MB`);
        continue;
      }
      added.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        kind,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (added.length > 0) {
      setStagedFiles((prev) => [...prev, ...added]);
    }
    setShowAttachMenu(false);
  };

  const removeStagedFile = (id: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleInputChange = (val: string) => {
    setText(val);
    onTypingChange(val.trim().length > 0);
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      onTypingChange(false);
    }, 2200);
  };

  const handleSend = () => {
    const burstMatch = ['❤️', '🔥', '🎉', '✨'].find((e) => text.includes(e));

    if (stagedFiles.length > 0) {
      const filesToSend = [...stagedFiles];
      const caption = text.trim();
      const sendAsViewOnce = viewOnce;
      setStagedFiles([]);
      setViewOnce(false);
      setText('');
      setShowEmoji(false);
      onTypingChange(false);
      onSendFiles(filesToSend, caption, replyTo ?? undefined, sendAsViewOnce);
      if (burstMatch) onEmojiEffect(burstMatch);
      setReplyTo(null);
      return;
    }

    const cleaned = text.trim();
    if (!cleaned) return;
    onSendText(cleaned, replyTo ?? undefined);
    if (burstMatch) onEmojiEffect(burstMatch);
    setText('');
    setReplyTo(null);
    setShowEmoji(false);
    onTypingChange(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const startRecording = async () => {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onToast('Voice recording is not supported in this browser');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch {
      onToast('Allow microphone access to record a voice note');
    }
  };

  const stopRecording = (cancel: boolean) => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (!recorder) {
      setRecording(false);
      return;
    }

    const durationSec = Math.max(1, (Date.now() - recordStartRef.current) / 1000);
    const mime = recorder.mimeType || 'audio/webm';

    if (!cancel) {
      const originalOnStop = recorder.onstop;
      recorder.onstop = (ev) => {
        if (originalOnStop) originalOnStop.call(recorder, ev);
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        if (blob.size > 200) {
          onSendVoiceNote(blob, durationSec, replyTo ?? undefined);
          setReplyTo(null);
        }
        recordedChunksRef.current = [];
      };
    }

    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {
      // ignore
    }
    setRecording(false);
    setRecordSeconds(0);
  };

  const handleExportTranscript = () => {
    const lines = messages.map((m) => {
      const stamp = new Date(m.createdAt).toLocaleString();
      const mediaTag = m.media ? `[${m.media.kind}: ${m.media.fileName}] ` : '';
      return `[${stamp}] ${m.senderName}: ${mediaTag}${m.text}`;
    });
    const content = `NameChat transcript — ${conversation.title}\nExported ${new Date().toLocaleString()}\n\n${lines.join('\n')}\n`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const safeName = conversation.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'chat';
    triggerDownload(blob, `${safeName}-chat.txt`);
    onToast('Chat transcript saved to your device');
  };

  // Status subtitle under contact/group name
  const subtitle = useMemo(() => {
    if (typingNames.length > 0) {
      return typingNames.length === 1
        ? `${typingNames[0]} is typing…`
        : `${typingNames.join(', ')} are typing…`;
    }
    if (conversation.kind === 'self') {
      return 'Notes, photos & videos saved on this device';
    }
    if (conversation.kind === 'group') {
      const count = conversation.members?.length || 1;
      return `${count} ${count === 1 ? 'member' : 'members'} · Stored locally`;
    }
    if (peerPresence) {
      if (peerPresence.p2pConnected) return 'Online · Direct P2P';
      if (peerPresence.source === 'local-tab') return 'Online · Same browser';
      return 'Online now';
    }
    return 'Offline · Local history';
  }, [conversation, peerPresence, typingNames]);

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragActive) setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files?.length) {
          stageFileList(e.dataTransfer.files);
        }
      }}
    >
      {/* Top Chat Header (iOS frosted glass) */}
      <header className="ios-glass z-20 flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[#E5E3DD]/70 px-2 sm:px-4 dark:border-[#202C33]/80">
        <div className="flex min-w-0 items-center gap-2.5">
          <motion.button
            whileTap={IOS_ICON_TAP}
            type="button"
            onClick={onBack}
            aria-label="Back to chats"
            className="nc-accent-text flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/5 md:hidden dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-5 w-5" />
          </motion.button>

          <Avatar
            name={conversation.title}
            color={conversation.color}
            src={peerPresence?.avatar || conversation.avatar}
            kind={conversation.kind}
            online={conversation.kind === 'dm' && !!peerPresence}
            size="md"
          />

          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold leading-tight text-[#111B21] dark:text-[#E9EDEF]">
              {conversation.title}
            </h2>
            <p
              className={`truncate text-xs leading-tight ${
                typingNames.length > 0
                  ? 'nc-accent-text font-medium'
                  : 'text-[#667781] dark:text-[#8696A0]'
              }`}
            >
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {conversation.kind === 'dm' && peerPresence && (
            <>
              <motion.button
                whileTap={IOS_ICON_TAP}
                type="button"
                onClick={() => onStartCall('audio')}
                aria-label="Voice call"
                title="Direct voice call"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
              >
                <Phone className="h-[18px] w-[18px]" />
              </motion.button>
              <motion.button
                whileTap={IOS_ICON_TAP}
                type="button"
                onClick={() => onStartCall('video')}
                aria-label="Video call"
                title="Direct video call"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
              >
                <Video className="h-[19px] w-[19px]" />
              </motion.button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowSearch((prev) => !prev)}
            aria-label="Search messages"
            title="Search messages"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
          >
            <Search className="h-[19px] w-[19px]" />
          </button>
          <button
            type="button"
            onClick={handleExportTranscript}
            aria-label="Export chat transcript"
            title="Export chat text"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
          >
            <Download className="h-[19px] w-[19px]" />
          </button>
          {conversation.kind !== 'self' && (
            <button
              type="button"
              onClick={onDeleteConversation}
              aria-label="Delete chat"
              title="Delete chat from device"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[#54656F] transition hover:bg-[#B42318]/10 hover:text-[#B42318] dark:text-[#AEBAC1] dark:hover:text-[#F97066]"
            >
              <Trash2 className="h-[19px] w-[19px]" />
            </button>
          )}
        </div>
      </header>

      {/* Animated Search bar */}
      <AnimatePresence>
        {showSearch && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: IOS_EASE }}
            className="ios-glass-light z-10 flex items-center gap-2 border-b border-[#E5E3DD]/70 px-3 py-2 dark:border-[#202C33]"
          >
            <Search className="h-4 w-4 shrink-0 text-[#667781]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search messages or filenames…"
              autoFocus
              className="h-8 flex-1 bg-transparent text-sm text-[#111B21] placeholder:text-[#8696A0] focus:outline-none dark:text-[#E9EDEF]"
            />
            {(searchQuery || starredOnly) && (
              <span className="font-mono text-xs tabular-nums text-[#667781]">
                {filteredMessages.length} found
              </span>
            )}
            <motion.button
              whileTap={IOS_ICON_TAP}
              type="button"
              onClick={() => setStarredOnly((prev) => !prev)}
              aria-label="Filter starred messages"
              title="Starred messages only"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                starredOnly
                  ? 'bg-amber-500/15 text-amber-500'
                  : 'text-[#54656F] hover:bg-[#F4F3EE] dark:text-[#AEBAC1] dark:hover:bg-[#202C33]'
              }`}
            >
              <Star className={`h-4 w-4 ${starredOnly ? 'fill-current' : ''}`} />
            </motion.button>
            <motion.button
              whileTap={IOS_ICON_TAP}
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStarredOnly(false);
                setShowSearch(false);
              }}
              aria-label="Close search"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#54656F] hover:bg-[#F4F3EE] dark:hover:bg-[#202C33]"
            >
              <X className="h-4 w-4" />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Drag & Drop Overlay */}
      <AnimatePresence>
        {dragActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: IOS_EASE }}
            className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#008069]/15 backdrop-blur-[4px] md:absolute"
          >
            <motion.div
              initial={{ scale: 0.9, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.92, y: 4 }}
              transition={IOS_SNAP}
              className="rounded-3xl bg-white/95 px-8 py-6 text-center shadow-2xl dark:bg-[#202C33]/95"
            >
              <ImageIcon className="nc-accent-text mx-auto h-8 w-8" />
              <p className="mt-2 text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                Drop photos or videos to share
              </p>
              <p className="mt-1 text-xs text-[#667781] dark:text-[#8696A0]">
                Stored locally on your device
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scrollable Messages */}
      <div
        className="chat-wallpaper thin-scroll flex-1 overflow-y-auto px-3 py-4 sm:px-6 lg:px-10"
        onClick={() => {
          setActiveActionMsgId(null);
          setShowAttachMenu(false);
          setShowEmoji(false);
        }}
      >
        {/* Quiet local storage notice at top of thread */}
        <div className="mx-auto mb-5 flex max-w-md items-center justify-center gap-1.5 text-center text-[11.5px] leading-snug text-[#54656F] dark:text-[#8696A0]">
          <HardDrive className="nc-accent-text h-3.5 w-3.5 shrink-0" />
          <span>
            Messages, photos, and videos are saved only on your device. No cloud server keeps your history.
          </span>
        </div>

        {renderedRows.length === 0 ? (
          <div className="mx-auto mt-12 max-w-xs text-center text-sm text-[#667781] dark:text-[#8696A0]">
            {starredOnly
              ? 'No starred messages in this chat yet.'
              : searchQuery
                ? 'No messages match your search.'
                : conversation.kind === 'self'
                  ? 'Send yourself a note, photo, video, or voice memo. It stays stored right here on this device.'
                  : `Say hello to ${conversation.title}.`}
          </div>
        ) : (
          <div className="mx-auto flex max-w-[920px] flex-col gap-1.5">
            {renderedRows.map((row) => {
              if (row.kind === 'date') {
                return (
                  <div key={row.id} className="my-3 flex justify-center">
                    <span className="rounded-lg bg-white/90 px-3 py-1 text-[11.5px] font-medium text-[#54656F] shadow-[0_1px_1px_rgba(17,27,33,0.06)] dark:bg-[#182229] dark:text-[#8696A0]">
                      {row.label}
                    </span>
                  </div>
                );
              }

              const msg = row.msg;
              const isMine = msg.senderPeerId === profile.peerId;
              const showSenderName = conversation.kind === 'group' && !isMine;
              const groupedReactions = new Map<string, number>();
              for (const r of msg.reactions || []) {
                groupedReactions.set(r.emoji, (groupedReactions.get(r.emoji) || 0) + 1);
              }
              const actionsOpen = activeActionMsgId === msg.id;

              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 12, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={IOS_BUBBLE_SPRING}
                  style={{ originX: isMine ? 1 : 0, originY: 1 }}
                  className={`group flex w-full flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`relative max-w-[85%] sm:max-w-[70%] md:max-w-[64%] ${
                      groupedReactions.size > 0 ? 'mb-3' : ''
                    }`}
                  >
                    {/* Quick Action Bar on hover or tap */}
                    {!msg.deleted && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={`absolute -top-9 z-20 flex items-center gap-0.5 rounded-xl border border-[#E5E3DD] bg-white px-1 py-0.5 shadow-md transition dark:border-[#2A3942] dark:bg-[#233138] ${
                          isMine ? 'right-0' : 'left-0'
                        } ${
                          actionsOpen
                            ? 'pointer-events-auto opacity-100'
                            : 'pointer-events-none opacity-0 md:group-hover:pointer-events-auto md:group-hover:opacity-100'
                        }`}
                      >
                        {QUICK_REACTIONS.slice(0, 4).map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onToggleReaction(msg.id, emoji);
                              if (['❤️', '🔥', '🎉', '✨'].includes(emoji)) {
                                onEmojiEffect(emoji);
                              }
                              setActiveActionMsgId(null);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-sm transition hover:bg-[#F4F3EE] dark:hover:bg-[#2A3942]"
                          >
                            {emoji}
                          </button>
                        ))}
                        <span className="mx-0.5 h-4 w-px bg-[#ECEAE4] dark:bg-[#2A3942]" />
                        <button
                          type="button"
                          onClick={() => {
                            onToggleStar(msg.id);
                            setActiveActionMsgId(null);
                          }}
                          aria-label={msg.starred ? 'Unstar message' : 'Star message'}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg transition hover:bg-[#F4F3EE] dark:hover:bg-[#2A3942] ${
                            msg.starred
                              ? 'text-amber-500'
                              : 'text-[#54656F] dark:text-[#AEBAC1]'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${msg.starred ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo({
                              messageId: msg.id,
                              senderName: isMine ? 'You' : msg.senderName,
                              text: msg.text || (msg.media ? msg.media.fileName : ''),
                              mediaKind: msg.media?.kind,
                            });
                            setActiveActionMsgId(null);
                            textareaRef.current?.focus();
                          }}
                          aria-label="Reply"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#54656F] hover:bg-[#F4F3EE] dark:text-[#AEBAC1] dark:hover:bg-[#2A3942]"
                        >
                          <CornerUpLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteMessage(msg.id);
                            setActiveActionMsgId(null);
                          }}
                          aria-label="Delete message"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#54656F] hover:bg-[#B42318]/10 hover:text-[#B42318] dark:text-[#AEBAC1] dark:hover:text-[#F97066]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Message Bubble */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!msg.deleted) {
                          setActiveActionMsgId((prev) => (prev === msg.id ? null : msg.id));
                        }
                      }}
                      className={`relative rounded-xl px-2.5 pb-1.5 pt-1.5 shadow-[0_1px_1px_rgba(17,27,33,0.06)] transition ${
                        isMine
                          ? 'nc-bubble-out rounded-tr-sm'
                          : 'rounded-tl-sm bg-white text-[#111B21] dark:bg-[#202C33] dark:text-[#E9EDEF]'
                      }`}
                    >
                      {showSenderName && (
                        <p className="nc-accent-text px-0.5 pb-0.5 text-[12px] font-semibold">
                          {msg.senderName}
                        </p>
                      )}

                      {msg.replyTo && !msg.deleted && (
                        <div className="mb-1.5 rounded-lg bg-black/[0.045] px-2.5 py-1.5 text-xs dark:bg-black/25">
                          <p className="nc-accent-text font-semibold">
                            {msg.replyTo.senderName}
                          </p>
                          <p className="truncate text-[#54656F] dark:text-[#AEBAC1]">
                            {msg.replyTo.mediaKind ? `${msg.replyTo.mediaKind}: ` : ''}
                            {msg.replyTo.text}
                          </p>
                        </div>
                      )}

                      {msg.deleted ? (
                        <p className="px-1 py-0.5 text-[13.5px] italic text-[#667781] dark:text-[#8696A0]">
                          Message deleted
                        </p>
                      ) : (
                        <>
                          {msg.media && (
                            <div className={msg.text ? 'mb-1.5' : 'mb-0.5'}>
                              <MediaBubble
                                media={msg.media}
                                isMine={isMine}
                                progress={msg.transferProgress}
                                onOpenLightbox={(media, blobUrl, blob) =>
                                  onOpenLightbox({ media, blobUrl, blob, messageId: msg.id })
                                }
                              />
                            </div>
                          )}

                          {msg.text && (
                            <p className="whitespace-pre-wrap break-words px-1 text-[14.5px] leading-[1.42]">
                              {msg.text}
                            </p>
                          )}
                        </>
                      )}

                      <div className="mt-0.5 flex items-center justify-end gap-1 px-1 text-[11px] opacity-75">
                        {msg.starred && !msg.deleted && (
                          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                        )}
                        <span className="font-mono tabular-nums">
                          {formatMessageTime(msg.createdAt)}
                        </span>
                        {isMine && !msg.deleted && (
                          <span className="inline-flex items-center" title={msg.status}>
                            {msg.status === 'read' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-[#53BDEB]" />
                            ) : msg.status === 'delivered' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-[#667781] dark:text-[#AEBAC1]" />
                            ) : msg.status === 'sending' ? (
                              <Check className="h-3.5 w-3.5 opacity-60" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-[#667781] dark:text-[#AEBAC1]" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Reaction pills attached neatly to bottom corner */}
                    <AnimatePresence>
                      {groupedReactions.size > 0 && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.6 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.6 }}
                          transition={IOS_SNAP}
                          className={`absolute -bottom-3 flex items-center gap-0.5 rounded-full border border-[#E5E3DD] bg-white px-1.5 py-0.5 text-xs shadow-sm dark:border-[#2A3942] dark:bg-[#233138] ${
                            isMine ? 'right-2' : 'left-2'
                          }`}
                        >
                          {Array.from(groupedReactions.entries()).map(([emoji, count]) => (
                            <motion.button
                              whileTap={{ scale: 0.8 }}
                              key={emoji}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleReaction(msg.id, emoji);
                              }}
                              className="inline-flex items-center gap-0.5 px-0.5"
                            >
                              <span>{emoji}</span>
                              {count > 1 && (
                                <span className="font-mono text-[10px] tabular-nums text-[#54656F] dark:text-[#AEBAC1]">
                                  {count}
                                </span>
                              )}
                            </motion.button>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              );
            })}

            {/* Live iOS bouncing typing bubble */}
            <AnimatePresence>
              {typingNames.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.9 }}
                  transition={IOS_SNAP}
                  className="flex items-start"
                >
                  <div className="inline-flex items-center gap-1 rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 shadow-[0_1px_1px_rgba(17,27,33,0.06)] dark:bg-[#202C33]">
                    <span className="typing-dot h-2 w-2 rounded-full bg-[#8696A0]" />
                    <span className="typing-dot h-2 w-2 rounded-full bg-[#8696A0]" />
                    <span className="typing-dot h-2 w-2 rounded-full bg-[#8696A0]" />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Reply Preview Banner */}
      <AnimatePresence>
        {replyTo && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: IOS_EASE }}
            className="ios-glass flex items-center justify-between gap-3 border-t border-[#E5E3DD]/70 px-4 py-2 dark:border-[#202C33]"
          >
            <div className="min-w-0 flex-1">
              <p className="nc-accent-text text-xs font-semibold">
                Replying to {replyTo.senderName}
              </p>
              <p className="truncate text-xs text-[#54656F] dark:text-[#AEBAC1]">
                {replyTo.mediaKind ? `${replyTo.mediaKind}: ` : ''}
                {replyTo.text}
              </p>
            </div>
            <motion.button
              whileTap={IOS_ICON_TAP}
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#54656F] hover:bg-black/5 dark:text-[#AEBAC1]"
            >
              <X className="h-4 w-4" />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Staged Photos / Videos Preview Tray */}
      <AnimatePresence>
        {stagedFiles.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.2, ease: IOS_EASE }}
            className="ios-glass flex items-center gap-2.5 overflow-x-auto border-t border-[#E5E3DD]/70 px-3 py-2.5 dark:border-[#202C33]"
          >
            {stagedFiles.map((item) => (
              <motion.div
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.75 }}
                transition={IOS_SNAP}
                key={item.id}
                className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-[#E5E3DD] dark:bg-[#202C33]"
              >
                {item.kind === 'image' ? (
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-[#111B21] p-1 text-center text-white">
                    <Film className="h-5 w-5" />
                    <span className="mt-1 font-mono text-[10px] tabular-nums text-white/80">
                      {formatBytes(item.file.size)}
                    </span>
                  </div>
                )}
                <motion.button
                  whileTap={{ scale: 0.82 }}
                  type="button"
                  onClick={() => removeStagedFile(item.id)}
                  aria-label={`Remove ${item.file.name}`}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black"
                >
                  <X className="h-3.5 w-3.5" />
                </motion.button>
              </motion.div>
            ))}
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-20 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border border-dashed border-[#C7C5BE] text-xs text-[#54656F] hover:bg-black/5 dark:border-[#3A4A54] dark:text-[#AEBAC1]"
            >
              <Paperclip className="h-4 w-4" />
              <span className="mt-1">Add</span>
            </motion.button>
            {conversation.kind !== 'self' &&
              stagedFiles.every((f) => f.kind === 'image' || f.kind === 'video') && (
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  type="button"
                  onClick={() => setViewOnce((prev) => !prev)}
                  title="Send as view-once media"
                  className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border text-[11px] font-medium transition ${
                    viewOnce
                      ? 'nc-accent-soft border-[var(--nc-accent)]'
                      : 'border-[#D9D6CE] text-[#54656F] hover:bg-black/5 dark:border-[#3A4A54] dark:text-[#AEBAC1]'
                  }`}
                >
                  {viewOnce ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  <span>{viewOnce ? 'Once ON' : 'View once'}</span>
                </motion.button>
              )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Composer Bar (iOS frosted glass) */}
      <footer className="ios-glass pb-safe relative shrink-0 border-t border-[#E5E3DD]/70 px-2 pt-2 sm:px-3 sm:pb-2 dark:border-[#202C33]/80">
        {/* Emoji Quick Picker Popover */}
        <AnimatePresence>
          {showEmoji && (
            <motion.div
              initial={{ opacity: 0, scale: 0.86, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.88, y: 6 }}
              transition={IOS_SNAP}
              style={{ originX: 0.1, originY: 1 }}
              onClick={(e) => e.stopPropagation()}
              className="ios-glass-light absolute bottom-[68px] left-2 z-30 w-[280px] rounded-3xl border border-[#E5E3DD]/80 p-3 shadow-2xl dark:border-[#2A3942]"
            >
              <div className="grid grid-cols-8 gap-1">
                {QUICK_EMOJIS.map((emoji) => (
                  <motion.button
                    whileTap={{ scale: 0.78 }}
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setText((prev) => prev + emoji);
                      textareaRef.current?.focus();
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    {emoji}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Attachment Menu Popover */}
        <AnimatePresence>
          {showAttachMenu && (
            <motion.div
              initial={{ opacity: 0, scale: 0.86, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.88, y: 6 }}
              transition={IOS_SNAP}
              style={{ originX: 0.15, originY: 1 }}
              onClick={(e) => e.stopPropagation()}
              className="ios-glass-light absolute bottom-[68px] left-12 z-30 w-56 rounded-3xl border border-[#E5E3DD]/80 p-1.5 shadow-2xl dark:border-[#2A3942]"
            >
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3 text-sm font-medium text-[#111B21] hover:bg-black/5 dark:text-[#E9EDEF] dark:hover:bg-white/10"
              >
                <ImageIcon className="h-4 w-4 text-[#008069] dark:text-[#00A884]" />
                Photos
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3 text-sm font-medium text-[#111B21] hover:bg-black/5 dark:text-[#E9EDEF] dark:hover:bg-white/10"
              >
                <Film className="h-4 w-4 text-[#1F6E8C] dark:text-[#53BDEB]" />
                Videos
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3 text-sm font-medium text-[#111B21] hover:bg-black/5 dark:text-[#E9EDEF] dark:hover:bg-white/10"
              >
                <Paperclip className="h-4 w-4 text-[#7C5295] dark:text-[#C299D6]" />
                Any photo, video, audio
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hidden file inputs */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => {
            if (e.target.files) stageFileList(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          multiple
          onChange={(e) => {
            if (e.target.files) stageFileList(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*,audio/*"
          multiple
          onChange={(e) => {
            if (e.target.files) stageFileList(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />

        {recording ? (
          <div className="flex items-center gap-2 px-1">
            <button
              type="button"
              onClick={() => stopRecording(true)}
              aria-label="Cancel voice recording"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#B42318] hover:bg-[#B42318]/10 dark:text-[#F97066]"
            >
              <Trash2 className="h-5 w-5" />
            </button>
            <div className="flex h-11 flex-1 items-center gap-3 rounded-full bg-white px-4 dark:bg-[#2A3942]">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#B42318]" />
              <span className="font-mono text-sm font-medium tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
                {formatDuration(recordSeconds)}
              </span>
              <span className="text-xs text-[#667781] dark:text-[#AEBAC1]">
                Recording voice note…
              </span>
            </div>
            <button
              type="button"
              onClick={() => stopRecording(false)}
              aria-label="Send voice note"
              className="nc-accent-bg flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition hover:opacity-90"
            >
              <Square className="h-4 w-4 fill-current" />
            </button>
          </div>
        ) : (
          <div className="flex items-end gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowEmoji((prev) => !prev);
                setShowAttachMenu(false);
              }}
              aria-label="Emoji"
              className="flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
            >
              <Smile className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowAttachMenu((prev) => !prev);
                setShowEmoji(false);
              }}
              aria-label="Attach photo or video"
              className="flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 dark:text-[#AEBAC1] dark:hover:bg-white/10"
            >
              <Paperclip className="h-5 w-5" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={text}
              onChange={(e) => {
                handleInputChange(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                stagedFiles.length > 0 ? 'Add a caption…' : 'Type a message'
              }
              className="thin-scroll max-h-[120px] min-h-[44px] flex-1 resize-none rounded-2xl border border-transparent bg-white px-4 py-2.5 text-[15px] leading-snug text-[#111B21] placeholder:text-[#8696A0] focus:border-[#008069]/30 focus:outline-none dark:bg-[#2A3942] dark:text-[#E9EDEF] dark:focus:border-[#00A884]/40"
            />

            <AnimatePresence mode="popLayout" initial={false}>
              {text.trim().length > 0 || stagedFiles.length > 0 ? (
                <motion.button
                  key="send-btn"
                  initial={{ scale: 0.5, opacity: 0, rotate: -20 }}
                  animate={{ scale: 1, opacity: 1, rotate: 0 }}
                  exit={{ scale: 0.5, opacity: 0, rotate: 20 }}
                  whileTap={IOS_ICON_TAP}
                  transition={IOS_SNAP}
                  type="button"
                  onClick={handleSend}
                  aria-label="Send message"
                  className="nc-accent-bg flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition hover:opacity-90"
                >
                  <Send className="h-4.5 w-4.5" />
                </motion.button>
              ) : (
                <motion.button
                  key="mic-btn"
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  whileTap={IOS_ICON_TAP}
                  transition={IOS_SNAP}
                  type="button"
                  onClick={startRecording}
                  aria-label="Record voice note"
                  title="Record voice note"
                  className="nc-accent-bg flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition hover:opacity-90"
                >
                  <Mic className="h-5 w-5" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        )}
      </footer>
    </div>
  );
};
