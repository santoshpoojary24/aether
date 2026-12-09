"use client";

import { useEffect } from "react";
import { Mic, MicOff, Video, VideoOff, X, Hand } from "lucide-react";
import { useLiveVoice } from "@/hooks/useLiveVoice";

export function LiveVoiceModal({
  open,
  modelId,
  onClose,
}: {
  open: boolean;
  modelId: string;
  onClose: () => void;
}) {
  const voice = useLiveVoice({ modelId });

  useEffect(() => {
    if (open) {
      voice.startSession();
    } else {
      voice.stopSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        voice.stopSession();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose]);

  if (!open) return null;

  const orbScale = 1 + voice.audioLevel * 0.45;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 bg-[#090D16]/[0.92] backdrop-blur-2xl text-[#F4F7FB]">
      {/* Top Bar */}
      <div className="w-full max-w-3xl flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-aurora animate-pulse" />
          <span className="font-display font-semibold tracking-tight text-lg">Aether Live</span>
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-white/10 text-white/75 uppercase tracking-wider">
            {voice.status}
          </span>
          <span className="hidden sm:inline text-[10px] px-2 py-0.5 rounded-full bg-aurora/25 text-[#F1F5F9]">
            {voice.transportMode === "gemini-live-websocket" ? "Gemini Live WS (PCM)" : "Multimodal Stream"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            voice.stopSession();
            onClose();
          }}
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Center Stage: Live Camera Feed + Reactive Glass Orb */}
      <div className="flex flex-col items-center gap-6 max-w-xl w-full text-center">
        <div
          className={`relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl transition-all duration-500 ${
            voice.cameraActive ? "w-80 h-48 opacity-100" : "w-0 h-0 opacity-0"
          }`}
        >
          <video
            ref={voice.videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          {voice.cameraActive && (
            <span className="absolute top-2.5 left-2.5 text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md">
              Live Vision Feed
            </span>
          )}
        </div>

        <div
          style={{ transform: `scale(${orbScale})` }}
          className="w-36 h-36 rounded-full bg-gradient-to-tr from-[#4F46E5] via-[#06B6D4] to-[#F4F7FB] opacity-90 shadow-[0_0_80px_rgba(79,70,229,0.50)] transition-transform duration-100 flex items-center justify-center"
        >
          <div className="w-28 h-28 rounded-full bg-[#090D16]/35 backdrop-blur-xl border border-white/30" />
        </div>

        <div className="space-y-2 min-h-[84px]">
          {voice.error && (
            <p className="text-xs text-red-400 bg-red-500/10 px-3 py-1.5 rounded-xl">
              {voice.error}
            </p>
          )}
          {voice.transcript && (
            <p className="text-sm text-white/60 italic">&ldquo;{voice.transcript}&rdquo;</p>
          )}
          {voice.aiResponse && (
            <p className="text-lg font-display font-semibold tracking-tight leading-relaxed text-[#F4F7FB]">
              {voice.aiResponse}
            </p>
          )}
          {!voice.transcript && !voice.aiResponse && (
            <p className="text-sm text-white/50">
              Speak naturally — interrupt anytime, or turn on your camera for live vision.
            </p>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => voice.setMuted(!voice.muted)}
          className={`p-4 rounded-full transition-all ${
            voice.muted ? "bg-red-500/80" : "bg-white/10 hover:bg-white/20"
          }`}
          title={voice.muted ? "Unmute" : "Mute"}
        >
          {voice.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={voice.toggleCamera}
          className={`p-4 rounded-full transition-all ${
            voice.cameraActive ? "bg-aurora" : "bg-white/10 hover:bg-white/20"
          }`}
          title="Toggle Live Video Feed"
        >
          {voice.cameraActive ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={voice.interruptBargeIn}
          className="px-4 py-3.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-2 transition-all"
          title="Interrupt Assistant (Barge-In)"
        >
          <Hand className="w-4 h-4" /> Interrupt
        </button>
      </div>
    </div>
  );
}
