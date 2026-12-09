"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Attachment } from "@/types/chat";
import { GeminiLiveClient } from "@/lib/voice/gemini-live";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export type VoiceStatus = "idle" | "listening" | "thinking" | "speaking";

interface UseLiveVoiceOptions {
  modelId: string;
  onTurnComplete?: (userText: string, aiText: string) => void;
}

export function useLiveVoice({ modelId, onTurnComplete }: UseLiveVoiceOptions) {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [transportMode, setTransportMode] = useState<"gemini-live-websocket" | "gemini-multimodal-stream" | "browser-fallback">("gemini-multimodal-stream");
  const [transcript, setTranscript] = useState("");
  const [aiResponse, setAiResponse] = useState("");
  const [audioLevel, setAudioLevel] = useState(0);
  const [cameraActive, setCameraActive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const liveClientRef = useRef<GeminiLiveClient | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestFrameRef = useRef<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const frameIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const historyRef = useRef<{ role: "user" | "assistant"; content: string }[]>([]);

  const interruptBargeIn = useCallback(() => {
    if (liveClientRef.current) {
      liveClientRef.current.stopPlaybackQueue();
    }
    if (typeof window !== "undefined" && window.speechSynthesis?.speaking) {
      window.speechSynthesis.cancel();
    }
    abortRef.current?.abort();
    setStatus("listening");
  }, []);

  const captureLiveVideoFrame = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return null;
    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    const width = 640;
    const height = Math.round((video.videoHeight / Math.max(video.videoWidth, 1)) * width) || 360;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    latestFrameRef.current = dataUrl;
    return dataUrl;
  }, []);

  const speakResponse = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setStatus("listening");
      return;
    }
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/```[\s\S]*?```/g, " Code block omitted. ").replace(/[#*_`]/g, "");
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = 1.04;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => /Google|Natural|Samantha|Aria/i.test(v.name) && v.lang.startsWith("en")) ??
      voices[0];
    if (preferred) utterance.voice = preferred;
    utterance.onstart = () => setStatus("speaking");
    utterance.onend = () => setStatus("listening");
    utterance.onerror = () => setStatus("listening");
    window.speechSynthesis.speak(utterance);
  }, []);

  const sendVoiceTurn = useCallback(
    async (spokenText: string) => {
      if (!spokenText.trim()) return;
      setStatus("thinking");
      setAiResponse("");
      abortRef.current?.abort();
      abortRef.current = new AbortController();

      const frame = cameraActive ? captureLiveVideoFrame() ?? latestFrameRef.current : null;
      const attachments: Attachment[] = frame
        ? [
            {
              id: crypto.randomUUID(),
              name: "live-camera-frame.jpg",
              mimeType: "image/jpeg",
              sizeBytes: frame.length,
              base64Data: frame,
            },
          ]
        : [];

      historyRef.current = [
        ...historyRef.current.slice(-10),
        { role: "user", content: spokenText },
      ];

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: abortRef.current.signal,
          body: JSON.stringify({
            modelId,
            incognito: true,
            enableThinking: false,
            enableMcpTools: false,
            writingStyle: "concise",
            customMemory:
              "You are in a live real-time voice & video conversation. Reply naturally in 1-3 crisp spoken sentences without markdown formatting.",
            messages: historyRef.current.map((m, idx) =>
              idx === historyRef.current.length - 1 ? { ...m, attachments } : m
            ),
          }),
        });

        if (!res.ok || !res.body) throw new Error(`Voice API returned ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let full = "";
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            try {
              const evt = JSON.parse(line.slice(5).trim());
              if (evt.type === "text" && evt.delta) {
                full += evt.delta;
                setAiResponse(full);
              }
            } catch {}
          }
        }

        if (full) {
          historyRef.current = [...historyRef.current, { role: "assistant", content: full }];
          onTurnComplete?.(spokenText, full);
          speakResponse(full);
        } else {
          setStatus("listening");
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setError((err as Error)?.message || "Voice request failed");
          setStatus("listening");
        }
      }
    },
    [cameraActive, captureLiveVideoFrame, modelId, onTurnComplete, speakResponse]
  );

  const startSession = useCallback(async () => {
    setError(null);
    setAiResponse("");
    setTranscript("");
    try {
      const sessionRes = await fetch("/api/voice/session", { method: "POST" });
      const sessionCfg = sessionRes.ok ? await sessionRes.json() : { mode: "browser-fallback" };
      setTransportMode(sessionCfg.mode);

      // Path A: Native low-latency Gemini Live WebSocket + AudioWorklet PCM
      if (sessionCfg.mode === "gemini-live-websocket" && sessionCfg.wsUrl) {
        const client = new GeminiLiveClient();
        liveClientRef.current = client;
        await client.connect(sessionCfg.wsUrl, sessionCfg.model, {
          onStatus: (s) => setStatus(s),
          onText: (delta) => setAiResponse((prev) => prev + delta),
          onAudioLevel: (lvl) => setAudioLevel(lvl),
          onError: (msg) => setError(msg),
        });
        return;
      }

      // Path B: Server-proxied multimodal streaming + Web Audio VAD barge-in
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      let bargeInFrames = 0;
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        const normalized = Math.min(1, avg / 75);
        setAudioLevel(normalized);

        if (normalized > 0.42 && window.speechSynthesis?.speaking) {
          bargeInFrames += 1;
          if (bargeInFrames > 6) {
            interruptBargeIn();
            bargeInFrames = 0;
          }
        } else {
          bargeInFrames = 0;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();

      const win = window as Window & {
        SpeechRecognition?: SpeechRecognitionConstructor;
        webkitSpeechRecognition?: SpeechRecognitionConstructor;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";
        rec.onresult = (event: SpeechRecognitionEventLike) => {
          let interim = "";
          let finalText = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            if (res.isFinal) finalText += res[0].transcript;
            else interim += res[0].transcript;
          }
          if (interim) {
            setTranscript(interim);
            if (window.speechSynthesis?.speaking) interruptBargeIn();
          }
          if (finalText.trim()) {
            setTranscript(finalText.trim());
            sendVoiceTurn(finalText.trim());
          }
        };
        rec.start();
        recognitionRef.current = rec;
      }

      setStatus("listening");
    } catch (err) {
      setError((err as Error)?.message || "Microphone access denied");
    }
  }, [interruptBargeIn, sendVoiceTurn]);

  const toggleCamera = useCallback(async () => {
    if (cameraActive) {
      if (frameIntervalRef.current) clearInterval(frameIntervalRef.current);
      if (videoRef.current?.srcObject) {
        (videoRef.current.srcObject as MediaStream).getVideoTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = null;
      }
      setCameraActive(false);
      latestFrameRef.current = null;
      return;
    }

    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: 640, height: 360 },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = videoStream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      const intervalMs = liveClientRef.current ? 1000 : 2000;
      frameIntervalRef.current = setInterval(() => {
        const frame = captureLiveVideoFrame();
        if (frame && liveClientRef.current) {
          liveClientRef.current.sendVideoFrame(frame);
        }
      }, intervalMs);
    } catch (err) {
      setError((err as Error)?.message || "Camera access denied");
    }
  }, [cameraActive, captureLiveVideoFrame]);

  const stopSession = useCallback(() => {
    liveClientRef.current?.disconnect();
    liveClientRef.current = null;
    abortRef.current?.abort();
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (frameIntervalRef.current) clearInterval(frameIntervalRef.current);
    try {
      recognitionRef.current?.stop();
    } catch {}
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
    }
    setCameraActive(false);
    setStatus("idle");
  }, []);

  useEffect(() => {
    return () => stopSession();
  }, [stopSession]);

  return {
    status,
    transportMode,
    transcript,
    aiResponse,
    audioLevel,
    cameraActive,
    muted,
    error,
    videoRef,
    setMuted: (val: boolean) => {
      setMuted(val);
      liveClientRef.current?.setMuted(val);
      streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !val));
    },
    startSession,
    stopSession,
    toggleCamera,
    interruptBargeIn,
    sendManualPrompt: sendVoiceTurn,
  };
}
