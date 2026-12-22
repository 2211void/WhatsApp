import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import type { CallKind } from '../types';
import { formatDuration } from '../lib/format';
import { IOS_SHEET_SPRING, IOS_TAP } from '../lib/motion';
import { Avatar } from './Avatar';

export interface ActiveCallSession {
  callId: string;
  peerId: string;
  peerName: string;
  peerColor: string;
  peerAvatar?: string;
  callKind: CallKind;
  direction: 'incoming' | 'outgoing';
  status: 'ringing' | 'connecting' | 'connected';
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
}

interface CallOverlayProps {
  call: ActiveCallSession | null;
  onAccept: () => void;
  onDecline: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  call,
  onAccept,
  onDecline,
  onHangup,
  onToggleMute,
  onToggleCamera,
}) => {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (localVideoRef.current && call?.localStream) {
      localVideoRef.current.srcObject = call.localStream;
    }
  }, [call?.localStream, call?.cameraOff]);

  useEffect(() => {
    if (remoteVideoRef.current && call?.remoteStream) {
      remoteVideoRef.current.srcObject = call.remoteStream;
    }
    if (remoteAudioRef.current && call?.remoteStream) {
      remoteAudioRef.current.srcObject = call.remoteStream;
    }
  }, [call?.remoteStream]);

  useEffect(() => {
    if (call?.status !== 'connected') {
      setElapsed(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [call?.status]);

  return (
    <AnimatePresence>
      {call && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex flex-col bg-[#060E14]/95 text-white backdrop-blur-2xl"
        >
          {/* Remote audio sink */}
          <audio ref={remoteAudioRef} autoPlay playsInline />

          {/* Incoming ringing card */}
          {call.direction === 'incoming' && call.status === 'ringing' ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <motion.div
                animate={{ scale: [1, 1.07, 1] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                className="rounded-full p-1.5 vibe-ring"
              >
                <div className="rounded-full bg-[#060E14] p-1">
                  <Avatar
                    name={call.peerName}
                    color={call.peerColor}
                    src={call.peerAvatar}
                    size="xl"
                  />
                </div>
              </motion.div>
              <h2 className="mt-6 text-2xl font-bold tracking-tight">{call.peerName}</h2>
              <p className="mt-1.5 text-sm text-white/70">
                Incoming direct {call.callKind === 'video' ? 'video' : 'voice'} call
              </p>

              <div className="mt-12 flex items-center gap-8">
                <div className="flex flex-col items-center gap-2">
                  <motion.button
                    whileTap={IOS_TAP}
                    type="button"
                    onClick={onDecline}
                    aria-label="Decline call"
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-[#E11D48] text-white shadow-xl transition hover:bg-[#BE123C]"
                  >
                    <PhoneOff className="h-7 w-7" />
                  </motion.button>
                  <span className="text-xs text-white/75">Decline</span>
                </div>
                <div className="flex flex-col items-center gap-2">
                  <motion.button
                    whileTap={IOS_TAP}
                    type="button"
                    onClick={onAccept}
                    aria-label="Accept call"
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-[#00A884] text-[#060E14] shadow-xl transition hover:bg-[#06CF9C]"
                  >
                    {call.callKind === 'video' ? (
                      <Video className="h-7 w-7" />
                    ) : (
                      <Phone className="h-7 w-7" />
                    )}
                  </motion.button>
                  <span className="text-xs text-white/75">Accept</span>
                </div>
              </div>
            </div>
          ) : (
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={IOS_SHEET_SPRING}
              className="relative flex flex-1 flex-col items-center justify-between overflow-hidden"
            >
              {/* Remote Video Stage */}
              {call.callKind === 'video' && call.remoteStream ? (
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : null}

              {/* Top Caller Info */}
              <div className="relative z-10 flex w-full flex-col items-center pt-12 text-center">
                {(!call.remoteStream || call.callKind === 'audio') && (
                  <div className="mb-5 rounded-full p-1 vibe-ring">
                    <div className="rounded-full bg-[#060E14] p-1">
                      <Avatar
                        name={call.peerName}
                        color={call.peerColor}
                        src={call.peerAvatar}
                        size="xl"
                      />
                    </div>
                  </div>
                )}
                <h2 className="text-2xl font-bold tracking-tight drop-shadow">
                  {call.peerName}
                </h2>
                <p className="mt-1 font-mono text-sm tabular-nums text-white/80 drop-shadow">
                  {call.status === 'connected'
                    ? formatDuration(elapsed)
                    : call.status === 'connecting'
                      ? 'Connecting directly…'
                      : 'Ringing…'}
                </p>
              </div>

              {/* Local Video PIP */}
              {call.callKind === 'video' && call.localStream && !call.cameraOff && (
                <motion.video
                  drag
                  dragMomentum={false}
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="absolute bottom-28 right-5 z-20 h-36 w-24 cursor-grab rounded-2xl border border-white/25 object-cover shadow-2xl sm:h-44 sm:w-32"
                />
              )}

              {/* Bottom Call Controls */}
              <div className="relative z-10 mb-10 flex items-center gap-4 rounded-3xl bg-white/12 px-6 py-4 backdrop-blur-xl pb-safe">
                <motion.button
                  whileTap={IOS_TAP}
                  type="button"
                  onClick={onToggleMute}
                  aria-label={call.muted ? 'Unmute' : 'Mute'}
                  className={`flex h-13 w-13 items-center justify-center rounded-full transition ${
                    call.muted ? 'bg-white text-[#0B141A]' : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  {call.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </motion.button>

                {call.callKind === 'video' && (
                  <motion.button
                    whileTap={IOS_TAP}
                    type="button"
                    onClick={onToggleCamera}
                    aria-label={call.cameraOff ? 'Turn camera on' : 'Turn camera off'}
                    className={`flex h-13 w-13 items-center justify-center rounded-full transition ${
                      call.cameraOff ? 'bg-white text-[#0B141A]' : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                  >
                    {call.cameraOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                  </motion.button>
                )}

                <motion.button
                  whileTap={IOS_TAP}
                  type="button"
                  onClick={onHangup}
                  aria-label="End call"
                  className="flex h-13 w-13 items-center justify-center rounded-full bg-[#E11D48] text-white shadow-lg transition hover:bg-[#BE123C]"
                >
                  <PhoneOff className="h-5 w-5" />
                </motion.button>
              </div>
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
