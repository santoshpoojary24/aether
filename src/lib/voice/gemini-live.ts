/**
 * Native Gemini Live Multimodal WebSocket client using BidiGenerateContent,
 * 16kHz PCM AudioWorklet capture, 24kHz PCM playback queue, instant barge-in,
 * and continuous JPEG video frame streaming.
 */

const PCM_WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) {
      const float32 = input[0];
      const int16 = new Int16Array(float32.length);
      for (let i = 0; i < float32.length; i++) {
        const s = Math.max(-1, Math.min(1, float32[i]));
        int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      this.port.postMessage(int16.buffer, [int16.buffer]);
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
`;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToInt16(b64: string): Int16Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

export interface GeminiLiveCallbacks {
  onStatus: (status: "listening" | "thinking" | "speaking") => void;
  onText: (delta: string) => void;
  onAudioLevel: (level: number) => void;
  onError: (msg: string) => void;
}

export class GeminiLiveClient {
  private ws: WebSocket | null = null;
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private nextPlayTime = 0;
  private activeSources: AudioBufferSourceNode[] = [];
  private stream: MediaStream | null = null;
  private workletUrl: string | null = null;
  private muted = false;

  async connect(wsUrl: string, model: string, callbacks: GeminiLiveCallbacks) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, sampleRate: 16000, echoCancellation: true, noiseSuppression: true },
    });

    this.playbackCtx = new AudioContext({ sampleRate: 24000 });
    this.captureCtx = new AudioContext({ sampleRate: 16000 });

    const blob = new Blob([PCM_WORKLET_CODE], { type: "application/javascript" });
    this.workletUrl = URL.createObjectURL(blob);
    await this.captureCtx.audioWorklet.addModule(this.workletUrl);

    const source = this.captureCtx.createMediaStreamSource(this.stream);
    const workletNode = new AudioWorkletNode(this.captureCtx, "pcm-capture-processor");

    this.ws = new WebSocket(wsUrl);
    this.ws.onopen = () => {
      this.ws?.send(
        JSON.stringify({
          setup: {
            model: `models/${model}`,
            generationConfig: {
              responseModalities: ["AUDIO", "TEXT"],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } },
              },
            },
            tools: [{ googleSearch: {} }],
            systemInstruction: {
              parts: [
                {
                  text: "You are Aether AI in a live voice and video session. Keep responses concise, natural, and conversational. Always use Google Search for time-sensitive queries such as current leaders, news, dates, prices, or recent events.",
                },
              ],
            },
          },
        })
      );
      callbacks.onStatus("listening");
    };

    this.ws.onmessage = async (evt) => {
      try {
        const textData = evt.data instanceof Blob ? await evt.data.text() : String(evt.data);
        const msg = JSON.parse(textData);

        if (msg.serverContent?.interrupted) {
          this.stopPlaybackQueue();
          callbacks.onStatus("listening");
          return;
        }

        const parts = msg.serverContent?.modelTurn?.parts ?? [];
        for (const p of parts) {
          if (p.text) {
            callbacks.onText(p.text);
          }
          if (p.inlineData?.data && String(p.inlineData.mimeType || "").includes("audio/pcm")) {
            callbacks.onStatus("speaking");
            this.enqueuePcm24k(p.inlineData.data);
          }
        }

        if (msg.serverContent?.turnComplete) {
          callbacks.onStatus("listening");
        }
      } catch {
        // Skip non-JSON frames
      }
    };

    this.ws.onerror = () => callbacks.onError("Gemini Live WebSocket connection failed.");

    workletNode.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (this.muted || this.ws?.readyState !== WebSocket.OPEN) return;
      const samples = new Int16Array(e.data);
      let sum = 0;
      for (let i = 0; i < samples.length; i += 8) sum += Math.abs(samples[i]);
      const level = Math.min(1, sum / Math.max(1, samples.length / 8) / 8000);
      callbacks.onAudioLevel(level);

      // Instant local barge-in when speaking over AI playback
      if (level > 0.35 && this.activeSources.length > 0) {
        this.stopPlaybackQueue();
        callbacks.onStatus("listening");
      }

      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            mediaChunks: [
              {
                mimeType: "audio/pcm;rate=16000",
                data: arrayBufferToBase64(e.data),
              },
            ],
          },
        })
      );
    };

    source.connect(workletNode);
  }

  sendVideoFrame(jpegDataUrl: string) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    const base64 = jpegDataUrl.includes(",") ? jpegDataUrl.split(",")[1] : jpegDataUrl;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          mediaChunks: [{ mimeType: "image/jpeg", data: base64 }],
        },
      })
    );
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  }

  stopPlaybackQueue() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {}
    }
    this.activeSources = [];
    if (this.playbackCtx) {
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
  }

  private enqueuePcm24k(base64Pcm: string) {
    if (!this.playbackCtx) return;
    const pcm16 = base64ToInt16(base64Pcm);
    const audioBuffer = this.playbackCtx.createBuffer(1, pcm16.length, 24000);
    const ch = audioBuffer.getChannelData(0);
    for (let i = 0; i < pcm16.length; i++) ch[i] = pcm16[i] / 32768;

    const src = this.playbackCtx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(this.playbackCtx.destination);
    const startAt = Math.max(this.playbackCtx.currentTime, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + audioBuffer.duration;
    this.activeSources.push(src);
    src.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== src);
    };
  }

  disconnect() {
    this.stopPlaybackQueue();
    try {
      this.ws?.close();
    } catch {}
    this.ws = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.captureCtx && this.captureCtx.state !== "closed") {
      this.captureCtx.close().catch(() => {});
    }
    if (this.playbackCtx && this.playbackCtx.state !== "closed") {
      this.playbackCtx.close().catch(() => {});
    }
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
  }
}
