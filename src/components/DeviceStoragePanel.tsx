import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  HardDrive,
  Moon,
  Palette,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { AVATAR_COLORS, type StorageStats, type UserProfile } from '../types';
import { formatBytes, resizeAvatarToDataUrl, triggerDownload } from '../lib/format';
import { exportLocalBackup, importLocalBackup } from '../lib/localDb';
import { Avatar } from './Avatar';

interface DeviceStoragePanelProps {
  profile: UserProfile;
  stats: StorageStats;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenLook?: () => void;
  onUpdateProfile: (next: UserProfile) => void;
  onBackupImported: () => void;
  onRequestClearMedia: () => void;
  onRequestResetAll: () => void;
  onToast: (msg: string) => void;
}

export const DeviceStoragePanel: React.FC<DeviceStoragePanelProps> = ({
  profile,
  stats,
  theme,
  onToggleTheme,
  onOpenLook,
  onUpdateProfile,
  onBackupImported,
  onRequestClearMedia,
  onRequestResetAll,
  onToast,
}) => {
  const [nameInput, setNameInput] = useState(profile.name);
  const [editingName, setEditingName] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleSaveName = () => {
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    onUpdateProfile({ ...profile, name: cleaned.slice(0, 40) });
    setEditingName(false);
    onToast('Display name updated');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeAvatarToDataUrl(file);
      onUpdateProfile({ ...profile, avatar: dataUrl });
      onToast('Profile photo saved locally');
    } catch {
      onToast('Could not read that image');
    }
    e.target.value = '';
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      onToast('Link copied — open on another phone or laptop');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onToast('Copy the URL from your browser address bar');
    }
  };

  const handleExportBackup = async () => {
    setExporting(true);
    try {
      const blob = await exportLocalBackup(true);
      const dateStr = new Date().toISOString().slice(0, 10);
      await triggerDownload(blob, `namechat-backup-${dateStr}.json`);
      onToast('Backup downloaded to your device');
    } catch {
      onToast('Backup failed — try clearing large videos first');
    } finally {
      setExporting(false);
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const res = await importLocalBackup(file);
      onBackupImported();
      onToast(`Restored ${res.messagesImported} messages & ${res.mediaImported} files`);
    } catch {
      onToast('Could not restore — select a valid NameChat backup file');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const totalBytes = stats.totalMediaBytes;
  const imgPct = totalBytes > 0 ? (stats.imageBytes / totalBytes) * 100 : 0;
  const vidPct = totalBytes > 0 ? (stats.videoBytes / totalBytes) * 100 : 0;
  const audPct = totalBytes > 0 ? (stats.audioBytes / totalBytes) * 100 : 0;

  return (
    <div className="thin-scroll h-full overflow-y-auto bg-white dark:bg-[#111B21]">
      {/* Profile section */}
      <div className="border-b border-[#ECEAE4] p-5 dark:border-[#202C33]">
        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar
              name={profile.name}
              color={profile.color}
              src={profile.avatar}
              size="lg"
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              aria-label="Change profile photo"
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#111B21] text-white hover:bg-[#008069] dark:border-[#111B21] dark:bg-[#2A3942]"
            >
              <Camera className="h-3 w-3" />
            </button>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="hidden"
            />
          </div>

          <div className="min-w-0 flex-1">
            {editingName ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                    if (e.key === 'Escape') {
                      setNameInput(profile.name);
                      setEditingName(false);
                    }
                  }}
                  maxLength={40}
                  autoFocus
                  className="h-9 min-w-0 flex-1 rounded-lg border border-[#008069] bg-[#FAF9F6] px-2.5 text-sm text-[#111B21] focus:outline-none dark:bg-[#202C33] dark:text-[#E9EDEF]"
                />
                <button
                  type="button"
                  onClick={handleSaveName}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#008069] text-white dark:bg-[#00A884] dark:text-[#0B141A]"
                  aria-label="Save name"
                >
                  <Check className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[16px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                    {profile.name}
                  </p>
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                    Name-only profile · No account ID
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(profile.name);
                    setEditingName(true);
                  }}
                  className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#008069] hover:bg-[#008069]/10 dark:text-[#00A884]"
                >
                  Edit
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {AVATAR_COLORS.map((swatch) => (
            <button
              key={swatch}
              type="button"
              onClick={() => onUpdateProfile({ ...profile, color: swatch, avatar: undefined })}
              style={{ backgroundColor: swatch }}
              aria-label={`Set color ${swatch}`}
              className={`h-5 w-5 rounded-full transition ${
                profile.color === swatch && !profile.avatar
                  ? 'ring-2 ring-[#111B21] ring-offset-2 dark:ring-white dark:ring-offset-[#111B21]'
                  : 'hover:scale-110'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Invite & Theme */}
      <div className="divide-y divide-[#ECEAE4] border-b border-[#ECEAE4] dark:divide-[#202C33] dark:border-[#202C33]">
        <button
          type="button"
          onClick={handleCopyInvite}
          className="flex min-h-[56px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-[#F7F6F3] dark:hover:bg-[#202C33]"
        >
          <div>
            <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
              Open on another phone or laptop
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              Copy link to chat live without creating an account
            </p>
          </div>
          {copiedLink ? (
            <Check className="h-4 w-4 shrink-0 text-[#008069] dark:text-[#00A884]" />
          ) : (
            <Copy className="h-4 w-4 shrink-0 text-[#667781] dark:text-[#8696A0]" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex min-h-[58px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition active:scale-[0.99] hover:bg-[#F7F6F3] dark:hover:bg-[#202C33]"
        >
          <div>
            <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
              Appearance
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              {theme === 'dark' ? 'Dark theme active' : 'Light theme active'}
            </p>
          </div>
          <div
            className={`relative flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors duration-300 ${
              theme === 'dark' ? 'nc-accent-bg' : 'bg-[#DCDAD3]'
            }`}
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#111B21] shadow-sm transition-transform duration-300 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] ${
                theme === 'dark' ? 'translate-x-6' : 'translate-x-0'
              }`}
            >
              {theme === 'dark' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </span>
          </div>
        </button>

        {onOpenLook && (
          <button
            type="button"
            onClick={onOpenLook}
            className="flex min-h-[56px] w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-[#F7F6F3] dark:hover:bg-[#202C33]"
          >
            <div>
              <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                Wallpapers & colors
              </p>
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">
                Animated backdrops and custom bubble accent
              </p>
            </div>
            <Palette className="nc-accent-text h-4.5 w-4.5 shrink-0" />
          </button>
        )}
      </div>

      {/* Local Storage Breakdown */}
      <div className="border-b border-[#ECEAE4] p-5 dark:border-[#202C33]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-[#008069] dark:text-[#00A884]" />
            <h3 className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              Local device storage
            </h3>
          </div>
          <span className="font-mono text-xs font-medium tabular-nums text-[#54656F] dark:text-[#AEBAC1]">
            {formatBytes(totalBytes)}
          </span>
        </div>

        <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[#ECEAE4] dark:bg-[#202C33]">
          {totalBytes > 0 && (
            <>
              <div
                className="h-full bg-[#008069] transition-all duration-500 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)]"
                style={{ width: `${imgPct}%` }}
              />
              <div
                className="h-full bg-[#1F6E8C] transition-all duration-500 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)]"
                style={{ width: `${vidPct}%` }}
              />
              <div
                className="h-full bg-[#B85D43] transition-all duration-500 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)]"
                style={{ width: `${audPct}%` }}
              />
            </>
          )}
        </div>

        <div className="mt-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[#54656F] dark:text-[#AEBAC1]">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#008069]" />
              Photos ({stats.imageCount})
            </span>
            <span className="font-mono tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
              {formatBytes(stats.imageBytes)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[#54656F] dark:text-[#AEBAC1]">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1F6E8C]" />
              Videos ({stats.videoCount})
            </span>
            <span className="font-mono tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
              {formatBytes(stats.videoBytes)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-[#54656F] dark:text-[#AEBAC1]">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#B85D43]" />
              Voice notes ({stats.audioCount})
            </span>
            <span className="font-mono tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
              {formatBytes(stats.audioBytes)}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-[#ECEAE4] pt-2.5 dark:border-[#202C33]">
            <span className="text-[#54656F] dark:text-[#AEBAC1]">
              Chats & messages
            </span>
            <span className="font-mono tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
              {stats.totalConversations} · {stats.totalMessages}
            </span>
          </div>
          {stats.quotaBytes ? (
            <div className="flex items-center justify-between text-[#667781] dark:text-[#8696A0]">
              <span>Available browser space</span>
              <span className="font-mono tabular-nums">
                {formatBytes(Math.max(0, stats.quotaBytes - (stats.usageBytes || 0)))}
              </span>
            </div>
          ) : null}
        </div>

        <p className="mt-4 text-[11.5px] leading-relaxed text-[#667781] dark:text-[#8696A0]">
          Everything is stored locally in IndexedDB on this phone or laptop. Zero messages, photos, or videos are saved to any cloud server.
        </p>
      </div>

      {/* Backup & Restore */}
      <div className="space-y-2 border-b border-[#ECEAE4] p-5 dark:border-[#202C33]">
        <h3 className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
          Local backup
        </h3>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportBackup}
            className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#D9D6CE] bg-[#FAF9F6] px-3 text-xs font-semibold text-[#111B21] transition hover:bg-[#F0EFEA] disabled:opacity-50 dark:border-[#2A3942] dark:bg-[#202C33] dark:text-[#E9EDEF] dark:hover:bg-[#2A3942]"
          >
            <Download className="h-4 w-4 text-[#008069] dark:text-[#00A884]" />
            {exporting ? 'Exporting…' : 'Export'}
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => importInputRef.current?.click()}
            className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#D9D6CE] bg-[#FAF9F6] px-3 text-xs font-semibold text-[#111B21] transition hover:bg-[#F0EFEA] disabled:opacity-50 dark:border-[#2A3942] dark:bg-[#202C33] dark:text-[#E9EDEF] dark:hover:bg-[#2A3942]"
          >
            <Upload className="h-4 w-4 text-[#008069] dark:text-[#00A884]" />
            {importing ? 'Restoring…' : 'Import'}
          </button>
        </div>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportBackup}
          className="hidden"
        />
      </div>

      {/* Danger Zone */}
      <div className="space-y-2 p-5">
        <button
          type="button"
          onClick={onRequestClearMedia}
          className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 text-left text-sm font-medium text-[#54656F] transition hover:bg-[#F4F3EE] dark:text-[#AEBAC1] dark:hover:bg-[#202C33]"
        >
          <span>Clear saved photos & videos</span>
          <Trash2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onRequestResetAll}
          className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 text-left text-sm font-medium text-[#B42318] transition hover:bg-[#B42318]/10 dark:text-[#F97066]"
        >
          <span>Erase all local data & sign out</span>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
