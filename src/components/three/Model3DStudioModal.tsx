"use client";

import { Box, X } from "lucide-react";
import { Attachment } from "@/types/chat";
import { BuiltIn3DPreset, Model3DViewer } from "./Model3DViewer";

interface Model3DStudioModalProps {
  open: boolean;
  defaultPreset?: BuiltIn3DPreset;
  onClose: () => void;
  onAttachSnapshot: (attachment: Attachment, suggestedPrompt: string) => void;
}

export function Model3DStudioModal({
  open,
  defaultPreset = "crystal",
  onClose,
  onAttachSnapshot,
}: Model3DStudioModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="3D Model Explorer"
    >
      <div className="w-full max-w-3xl rounded-3xl glass-elevated shadow-2xl border border-black/10 dark:border-white/15 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/10 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#4F46E5]/15 to-[#06B6D4]/20 text-aurora flex items-center justify-center">
              <Box className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">Interactive 3D Studio</h2>
              <p className="text-[11px] text-[#475569] dark:text-[#94A3B8]">
                Inspect built-in 3D science models or upload any .glb, .gltf, .obj, or .stl file, then click Ask AI.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            aria-label="Close 3D Studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          <Model3DViewer
            initialPreset={defaultPreset}
            heightClass="h-[340px] sm:h-[420px]"
            onCaptureSnapshot={(dataUrl, label) => {
              onAttachSnapshot(
                {
                  id: crypto.randomUUID(),
                  name: `${label.replace(/[^a-zA-Z0-9._-]/g, "_")}-3d-view.png`,
                  mimeType: "image/png",
                  sizeBytes: Math.round((dataUrl.length * 3) / 4),
                  base64Data: dataUrl,
                },
                `Explain the key concepts, structure, and real-world significance of this 3D model (${label}).`
              );
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
