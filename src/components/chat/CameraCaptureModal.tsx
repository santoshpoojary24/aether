"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, X } from "lucide-react";
import { Attachment } from "@/types/chat";

export function CameraCaptureModal({
  open,
  onCapture,
  onClose,
}: {
  open: boolean;
  onCapture: (att: Attachment) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("environment");
  const [error, setError] = useState<string | null>(null);

  const stopTracks = useCallback(() => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      stopTracks();
      return;
    }
    let active = true;
    setError(null);
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode, width: 1280, height: 720 } })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch((err) => setError((err as Error)?.message || "Camera access denied"));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKey);
      stopTracks();
    };
  }, [open, facingMode, onClose, stopTracks]);

  if (!open) return null;

  const snapPhoto = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    onCapture({
      id: crypto.randomUUID(),
      name: `camera-${Date.now()}.jpg`,
      mimeType: "image/jpeg",
      sizeBytes: dataUrl.length,
      base64Data: dataUrl,
    });
    stopTracks();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-3xl glass-elevated p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold tracking-tight text-xl flex items-center gap-2">
            <Camera className="w-5 h-5 text-aurora" /> Capture Photo
          </h2>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error ? (
          <div className="p-4 rounded-2xl bg-red-500/10 text-red-600 text-xs">{error}</div>
        ) : (
          <div className="rounded-2xl overflow-hidden bg-black aspect-video">
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          </div>
        )}

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === "user" ? "environment" : "user"))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/10 text-xs font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Flip Camera
          </button>
          <button
            type="button"
            disabled={Boolean(error)}
            onClick={snapPhoto}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-aurora hover:bg-aurora-hover text-white text-xs font-medium disabled:opacity-40"
          >
            <Camera className="w-4 h-4" /> Attach Snapshot
          </button>
        </div>
      </div>
    </div>
  );
}
