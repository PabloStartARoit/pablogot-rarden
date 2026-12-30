export interface BeatInfo {
  beatIndex: number;
  barBeat: number;
  beatPhase: number;
  pulse: number;
  subPulse: number;
  dropActive: boolean;
  justDropped: boolean;
}

const BEAT_SEC = 60 / 87.5; // 0.6857142857s (GALI - STRIPELIF3)
const BEAT_OFFSET_SEC = 0.21;

function dataUriToBlobUrl(dataUri: string): string {
  const comma = dataUri.indexOf(',');
  if (comma === -1) return dataUri;
  const header = dataUri.slice(0, comma);
  const mimeMatch = /^data:([^;]+)/.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'audio/mpeg';
  const bin = atob(dataUri.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

export class ArcadeAudio {
  private ctx: AudioContext | null = null;
  private bgmEl: HTMLAudioElement | null = null;
  private muted = false;
  private noiseBuf: AudioBuffer | null = null;
  private lastShotTime = 0;
  private lastLaserTime = 0;
  private lastDropState = false;
  private activeVoices = 0;
  private useSynthBgm = false;
  private synthTimer: number | null = null;
  private synthStep = 0;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  public getBeatInfo(): BeatInfo {
    const t =
      this.bgmEl && !this.bgmEl.paused && this.bgmEl.currentTime > 0
        ? this.bgmEl.currentTime
        : performance.now() / 1000;
    const rawBeat = Math.max(0, t - BEAT_OFFSET_SEC) / BEAT_SEC;
    const beatIndex = Math.floor(rawBeat);
    const beatPhase = rawBeat - beatIndex;
    const pulse = Math.exp(-beatPhase * 5.2);
    const subPhase = (rawBeat * 2) - Math.floor(rawBeat * 2);
    const subPulse = Math.exp(-subPhase * 4.5);
    const dropActive = t >= 20.78;
    const justDropped =
      this.bgmEl !== null && !this.bgmEl.paused && dropActive && !this.lastDropState && t < 21.8;
    this.lastDropState = dropActive;
    return {
      beatIndex,
      barBeat: ((beatIndex % 4) + 4) % 4,
      beatPhase,
      pulse,
      subPulse,
      dropActive,
      justDropped,
    };
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.noiseBuf = this.createNoiseBuffer(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.bgmEl && !this.useSynthBgm) {
      const emb = window.__EMBEDDED_ASSETS__;
      const src = emb?.bgmMp3 ? dataUriToBlobUrl(emb.bgmMp3) : './assets/bgm.mp3?v=2.1';
      const audio = new Audio(src);
      audio.loop = true;
      audio.preload = 'metadata';
      audio.volume = this.muted ? 0 : 0.42;
      audio.addEventListener('ended', () => {
        if (!this.muted) {
          audio.currentTime = 0;
          void audio.play().catch(() => {});
        }
      });
      audio.addEventListener('error', () => {
        this.enableSynthBgm();
      });
      this.bgmEl = audio;
    }
    if (this.useSynthBgm) {
      this.startSynthLoop();
    } else if (!this.muted && this.bgmEl && this.bgmEl.paused) {
      void this.bgmEl.play().catch(() => {});
    }
  }

  private enableSynthBgm(): void {
    this.useSynthBgm = true;
    this.bgmEl = null;
    if (!this.muted) this.startSynthLoop();
  }

  private startSynthLoop(): void {
    if (this.synthTimer !== null || this.muted) return;
    // 87.5 BPM eighth-note retro arcade groove fallback (for mp3-free sandboxes)
    const eighthMs = Math.round((60 / 87.5 / 2) * 1000);
    const bassNotes = [55, 55, 65.41, 55, 73.42, 73.42, 65.41, 49];
    this.synthTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const step = this.synthStep % 8;
      this.synthStep += 1;
      if (step === 0 || step === 4 || step === 6) {
        this.playTone(135, 38, 0.14, 'triangle', 0.14);
      }
      if (step === 2 || step === 6) {
        this.playNoise(0.08, 2800, 900, 0.06);
      }
      this.playTone(bassNotes[step], bassNotes[step] * 0.98, 0.16, 'sawtooth', 0.045);
      if (step % 2 === 1) {
        this.playNoise(0.03, 7200, 4800, 0.025);
      }
    }, eighthMs);
  }

  private stopSynthLoop(): void {
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.bgmEl) {
      this.bgmEl.volume = muted ? 0 : 0.42;
      if (muted) {
        this.bgmEl.pause();
      } else {
        void this.bgmEl.play().catch(() => {});
      }
    }
    if (this.useSynthBgm) {
      if (muted) this.stopSynthLoop();
      else this.startSynthLoop();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 1.2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private playTone(freqStart: number, freqEnd: number, duration: number, type: OscillatorType, gainVal: number): void {
    if (this.muted || !this.ctx || this.activeVoices >= 16) return;
    this.activeVoices += 1;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(now);
    osc.stop(now + duration);
  }

  private playNoise(duration: number, filterFreqStart: number, filterFreqEnd: number, gainVal: number): void {
    if (this.muted || !this.ctx || !this.noiseBuf || this.activeVoices >= 16) return;
    this.activeVoices += 1;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreqEnd), now + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    src.start(now);
    src.stop(now + duration);
  }

  public shoot(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotTime < 0.065) return;
    this.lastShotTime = now;
    this.playTone(760, 220, 0.06, 'square', 0.045);
  }

  public laser(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastLaserTime < 0.09) return;
    this.lastLaserTime = now;
    this.playTone(420, 560, 0.08, 'sawtooth', 0.035);
  }

  public hit(): void {
    this.playTone(260, 110, 0.04, 'triangle', 0.04);
  }

  public explode(big = false): void {
    if (big) {
      this.playNoise(0.65, 900, 75, 0.24);
      this.playTone(130, 32, 0.55, 'sawtooth', 0.14);
    } else {
      this.playNoise(0.24, 1400, 140, 0.13);
      this.playTone(210, 60, 0.18, 'square', 0.06);
    }
  }

  public bomb(): void {
    this.playNoise(0.95, 2200, 55, 0.28);
    this.playTone(180, 28, 0.85, 'sawtooth', 0.16);
  }

  public powerup(): void {
    if (this.muted || !this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      setTimeout(() => this.playTone(f, f * 1.02, 0.09, 'square', 0.07), i * 55);
    });
  }

  public coin(): void {
    if (this.muted || !this.ctx) return;
    this.playTone(987.77, 987.77, 0.07, 'square', 0.08);
    setTimeout(() => this.playTone(1318.51, 1318.51, 0.18, 'square', 0.08), 75);
  }

  public incoming(): void {
    if (this.muted || !this.ctx) return;
    for (let i = 0; i < 3; i++) {
      setTimeout(() => this.playTone(540, 320, 0.22, 'sawtooth', 0.09), i * 280);
    }
  }

  public tick(): void {
    this.playTone(620, 480, 0.05, 'square', 0.05);
  }

  public laserReady(): void {
    if (this.muted || !this.ctx) return;
    this.playTone(660, 880, 0.08, 'square', 0.06);
    setTimeout(() => this.playTone(990, 1320, 0.12, 'square', 0.055), 70);
  }
}
