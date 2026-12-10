import { LiveMusicServerMessage, LiveServerMessage, Modality } from '@google/genai';
import { createGeminiClient } from './geminiClient';

// ─── PCM Audio Utilities (16kHz Mic Input, 24kHz/48kHz Output) ──────────────
function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export class PcmAudioPlayer {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private sampleRate: number;
  private channels: number;

  constructor(sampleRate = 24000, channels = 1) {
    this.sampleRate = sampleRate;
    this.channels = channels;
  }

  private ensureCtx(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext({ sampleRate: this.sampleRate });
      this.nextStartTime = this.ctx.currentTime;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  enqueueBase64Pcm(base64: string): void {
    const ctx = this.ensureCtx();
    const float32 = base64Pcm16ToFloat32(base64);
    const frameCount = Math.floor(float32.length / this.channels);
    if (frameCount <= 0) return;

    const buffer = ctx.createBuffer(this.channels, frameCount, this.sampleRate);
    if (this.channels === 1) {
      buffer.getChannelData(0).set(float32);
    } else {
      for (let ch = 0; ch < this.channels; ch++) {
        const chData = buffer.getChannelData(ch);
        for (let i = 0; i < frameCount; i++) {
          chData[i] = float32[i * this.channels + ch] ?? 0;
        }
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    const now = ctx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.04;
    }
    src.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;
  }

  interrupt(): void {
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.nextStartTime = 0;
    }
  }
}

export interface MicStreamer {
  stop: () => void;
}

export async function startMicPcmStream(
  onPcmBase64: (base64: string) => void
): Promise<MicStreamer> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      sampleRate: 16000,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });

  const ctx = new AudioContext({ sampleRate: 16000 });
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);

  processor.onaudioprocess = (ev) => {
    const input = ev.inputBuffer.getChannelData(0);
    onPcmBase64(float32ToPcm16Base64(input));
  };

  source.connect(processor);
  processor.connect(ctx.destination);

  return {
    stop: () => {
      try {
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        if (ctx.state !== 'closed') ctx.close().catch(() => {});
      } catch {
        // ignore
      }
    },
  };
}

// ─── 1. Live Voice GATE Tutor (gemini-3.8-live / extended-thinking) ──────────
export interface LiveTutorCallbacks {
  onStatus: (status: 'connecting' | 'connected' | 'closed' | 'error', detail?: string) => void;
  onUserTranscript: (text: string) => void;
  onTutorTranscript: (text: string) => void;
  onTurnComplete?: () => void;
}

export interface LiveTutorController {
  sendText: (text: string) => void;
  toggleMute: (muted: boolean) => void;
  disconnect: () => void;
}

export async function connectLiveVoiceTutor(params: {
  model: 'gemini-3.8-live' | 'gemini-3.8-live-extended-thinking' | 'gemini-2.5-flash-native-audio-preview-12-2025';
  systemInstruction: string;
  callbacks: LiveTutorCallbacks;
}): Promise<LiveTutorController> {
  const { model, systemInstruction, callbacks } = params;
  callbacks.onStatus('connecting');

  const ai = createGeminiClient();
  const player = new PcmAudioPlayer(24000, 1);
  let mic: MicStreamer | null = null;
  let isMuted = false;

  const session = await ai.live.connect({
    model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: { parts: [{ text: systemInstruction }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
    callbacks: {
      onopen: () => {
        callbacks.onStatus('connected');
      },
      onmessage: (msg: LiveServerMessage) => {
        const sc = msg.serverContent;
        if (!sc) return;

        if (sc.interrupted) {
          player.interrupt();
        }

        if (sc.inputTranscription?.text) {
          callbacks.onUserTranscript(sc.inputTranscription.text);
        }

        if (sc.outputTranscription?.text) {
          callbacks.onTutorTranscript(sc.outputTranscription.text);
        }

        const parts = sc.modelTurn?.parts || [];
        for (const p of parts) {
          if (p.inlineData?.data && p.inlineData?.mimeType?.startsWith('audio/')) {
            player.enqueueBase64Pcm(p.inlineData.data);
          } else if (p.text) {
            callbacks.onTutorTranscript(p.text);
          }
        }

        if (sc.turnComplete) {
          callbacks.onTurnComplete?.();
        }
      },
      onerror: (e: ErrorEvent) => {
        callbacks.onStatus('error', e.message || 'Live WebSocket error');
      },
      onclose: (e: CloseEvent) => {
        mic?.stop();
        player.interrupt();
        callbacks.onStatus('closed', e.reason || undefined);
      },
    },
  });

  try {
    mic = await startMicPcmStream((b64) => {
      if (isMuted) return;
      session.sendRealtimeInput({
        audio: { data: b64, mimeType: 'audio/pcm;rate=16000' },
      });
    });
  } catch (err) {
    session.close();
    throw err;
  }

  return {
    sendText: (text: string) => {
      session.sendRealtimeInput({ text });
    },
    toggleMute: (muted: boolean) => {
      isMuted = muted;
    },
    disconnect: () => {
      mic?.stop();
      player.interrupt();
      try {
        session.close();
      } catch {
        // ignore
      }
    },
  };
}

// ─── 2. Live Lecture Transcriber (gemini-3.5-transcribe-live) ────────────────
export async function connectLiveTranscriber(params: {
  model?: 'gemini-3.5-transcribe-live' | 'gemini-3.5-live-translate-preview';
  targetLanguage?: string;
  onStatus: (status: 'connecting' | 'connected' | 'closed' | 'error', detail?: string) => void;
  onTranscriptChunk: (text: string) => void;
}): Promise<{ stop: () => void }> {
  const { model = 'gemini-3.5-transcribe-live', targetLanguage, onStatus, onTranscriptChunk } = params;
  onStatus('connecting');

  const ai = createGeminiClient();
  let mic: MicStreamer | null = null;

  const instruction =
    model === 'gemini-3.5-live-translate-preview' && targetLanguage
      ? `Translate the incoming speech into ${targetLanguage} clearly.`
      : 'Transcribe all spoken lecture audio accurately with clean punctuation.';

  const session = await ai.live.connect({
    model,
    config: {
      responseModalities: [Modality.TEXT],
      systemInstruction: { parts: [{ text: instruction }] },
      inputAudioTranscription: {},
    },
    callbacks: {
      onopen: () => onStatus('connected'),
      onmessage: (msg: LiveServerMessage) => {
        const sc = msg.serverContent;
        if (!sc) return;
        if (sc.inputTranscription?.text) {
          onTranscriptChunk(sc.inputTranscription.text);
        }
        const parts = sc.modelTurn?.parts || [];
        for (const p of parts) {
          if (p.text) onTranscriptChunk(p.text);
        }
      },
      onerror: (e: ErrorEvent) => onStatus('error', e.message || 'Transcriber error'),
      onclose: (e: CloseEvent) => {
        mic?.stop();
        onStatus('closed', e.reason || undefined);
      },
    },
  });

  try {
    mic = await startMicPcmStream((b64) => {
      session.sendRealtimeInput({
        audio: { data: b64, mimeType: 'audio/pcm;rate=16000' },
      });
    });
  } catch (err) {
    session.close();
    throw err;
  }

  return {
    stop: () => {
      mic?.stop();
      try {
        session.close();
      } catch {
        // ignore
      }
    },
  };
}

// ─── 3. Lyria Realtime AI Focus Music (lyria-realtime-exp) ───────────────────
export interface LyriaController {
  updateMood: (promptText: string, bpm: number) => void;
  stop: () => void;
}

export async function connectLyriaMusic(params: {
  promptText: string;
  bpm: number;
  onStatus: (status: 'connecting' | 'playing' | 'stopped' | 'error', detail?: string) => void;
}): Promise<LyriaController> {
  params.onStatus('connecting');
  const client = createGeminiClient('v1alpha');
  // Lyria Realtime outputs 48kHz stereo PCM16
  const player = new PcmAudioPlayer(48000, 2);

  const session = await client.live.music.connect({
    model: 'lyria-realtime-exp',
    callbacks: {
      onmessage: (message: LiveMusicServerMessage) => {
        const chunks = message.serverContent?.audioChunks;
        if (chunks && chunks.length > 0) {
          for (const c of chunks) {
            if (c.data) {
              player.enqueueBase64Pcm(c.data);
            }
          }
          params.onStatus('playing');
        }
      },
      onerror: (e: ErrorEvent) => {
        params.onStatus('error', e.message || 'Lyria stream error');
      },
      onclose: (e: CloseEvent) => {
        player.interrupt();
        params.onStatus('stopped', e.reason || undefined);
      },
    },
  });

  await session.setMusicGenerationConfig({
    musicGenerationConfig: { bpm: params.bpm },
  });
  await session.setWeightedPrompts({
    weightedPrompts: [{ text: params.promptText, weight: 1.0 }],
  });
  session.play();
  params.onStatus('playing');

  return {
    updateMood: (nextPrompt: string, nextBpm: number) => {
      session.setMusicGenerationConfig({ musicGenerationConfig: { bpm: nextBpm } });
      session.setWeightedPrompts({ weightedPrompts: [{ text: nextPrompt, weight: 1.0 }] });
    },
    stop: () => {
      player.interrupt();
      try {
        session.pause();
        session.close();
      } catch {
        // ignore
      }
      params.onStatus('stopped');
    },
  };
}

// ─── 4. Persistent Live Stock Advisor (gemini-3.8-live, Unlimited RPM/RPD) ───
export interface LiveStockAdvisorController {
  sendTick: (tickSummary: string) => void;
  disconnect: () => void;
}

export async function connectLiveStockAdvisor(params: {
  symbol: string;
  style: string;
  onStatus: (status: 'connecting' | 'connected' | 'closed' | 'error', detail?: string) => void;
  onVerdictChunk: (text: string, isTurnComplete: boolean) => void;
}): Promise<LiveStockAdvisorController> {
  params.onStatus('connecting');
  const ai = createGeminiClient();

  const session = await ai.live.connect({
    model: 'gemini-3.8-live',
    config: {
      responseModalities: [Modality.TEXT],
      systemInstruction: {
        parts: [
          {
            text: `You are an ultra-fast Indian NSE/BSE ${params.style} signal engine for ${params.symbol}.
For each market tick, reply in ONE crisp line starting with:
BUY | <reason in <=12 words>
or
SELL | <reason in <=12 words>
or
HOLD | <reason in <=12 words>`,
          },
        ],
      },
    },
    callbacks: {
      onopen: () => params.onStatus('connected'),
      onmessage: (msg: LiveServerMessage) => {
        const sc = msg.serverContent;
        if (!sc) return;
        const parts = sc.modelTurn?.parts || [];
        let chunk = '';
        for (const p of parts) {
          if (p.text) chunk += p.text;
        }
        if (chunk || sc.turnComplete) {
          params.onVerdictChunk(chunk, Boolean(sc.turnComplete));
        }
      },
      onerror: (e: ErrorEvent) => params.onStatus('error', e.message || 'Live Stock Advisor error'),
      onclose: (e: CloseEvent) => params.onStatus('closed', e.reason || undefined),
    },
  });

  return {
    sendTick: (tickSummary: string) => {
      session.sendRealtimeInput({ text: tickSummary });
    },
    disconnect: () => {
      try {
        session.close();
      } catch {
        // ignore
      }
    },
  };
}
