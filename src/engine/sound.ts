interface MusicInstrument extends Array<number> {
  0: number; // mChar
  1: number; // cChar
  2: number; // mScale
  3: number; // cScale
  4: number; // mAD
  5: number; // cAD
  6: number; // mSR
  7: number; // cSR
  8: number; // mWave
  9: number; // cWave
  10: number; // fbConn
}

interface MusicTrack {
  id: number;
  name: string;
  tpb: number;
  tempo: number;
  instruments: MusicInstrument[];
  // [dt, op(0=off,1=on,2=prog), ch, p1, p2]
  events: [number, number, number, number, number][];
}

interface MusicBundle {
  tracks: MusicTrack[];
}

interface ActiveVoice {
  key: string;
  startedAt: number;
  stop: (atTime: number) => void;
}

const MULT_TABLE = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 12, 15, 15];

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  return audioCtx;
}

export function playTone(
  kind: 'click' | 'drum' | 'chime' | 'cheat' | 'clash',
  enabled: boolean
): void {
  if (!enabled) return;
  try {
    const ctx = getCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;

    if (kind === 'clash') {
      // Metallic blade clash + impact thud
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      const gain2 = ctx.createGain();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(980, now);
      osc1.frequency.exponentialRampToValueAtTime(260, now + 0.14);
      gain1.gain.setValueAtTime(0.14, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.16);

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(175, now);
      osc2.frequency.exponentialRampToValueAtTime(48, now + 0.18);
      gain2.gain.setValueAtTime(0.18, now);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now);
      osc2.stop(now + 0.2);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'click') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (kind === 'drum') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.22);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (kind === 'cheat') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(660, now + 0.08);
      osc.frequency.setValueAtTime(880, now + 0.16);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.start(now);
      osc.stop(now + 0.32);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.12);
      osc.frequency.setValueAtTime(783.99, now + 0.24);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.start(now);
      osc.stop(now + 0.45);
    }
  } catch {
    // ignore audio restrictions
  }
}

function midiToFreq(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

function oplWaveToType(wave: number): OscillatorType {
  const w = wave & 0x03;
  if (w === 1 || w === 2) return 'triangle';
  if (w === 3) return 'sawtooth';
  return 'sine';
}

class Opl2BgmPlayer {
  private bundle: MusicBundle | null = null;
  private loadingPromise: Promise<MusicBundle | null> | null = null;
  private enabled = true;
  private playing = false;
  private trackIndex = 13; // Default WSM14 theme
  private eventIdx = 0;
  private nextEventTime = 0;
  private timerId: number | null = null;
  private channelProgram: number[] = new Array(16).fill(0);
  private voices: ActiveVoice[] = [];
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private listeners = new Set<() => void>();
  private unlockAttached = false;

  private notify() {
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // ignore
      }
    });
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public getMeta() {
    const track = this.bundle?.tracks[this.trackIndex];
    return {
      enabled: this.enabled,
      playing: this.playing && this.enabled,
      trackIndex: this.trackIndex,
      trackName: track?.name ?? `WSM${String(this.trackIndex + 1).padStart(2, '0')}`,
      totalTracks: this.bundle?.tracks.length ?? 16,
    };
  }

  private ensureMaster(ctx: AudioContext): AudioNode {
    if (!this.masterGain || !this.masterFilter) {
      this.masterFilter = ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.value = 4200;
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0.18;
      this.masterFilter.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);
    }
    return this.masterFilter;
  }

  private async loadBundle(): Promise<MusicBundle | null> {
    if (this.bundle) return this.bundle;
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
    if (!this.loadingPromise) {
      this.loadingPromise = fetch('./assets/music.json')
        .then((res) => (res.ok ? (res.json() as Promise<MusicBundle>) : null))
        .then((data) => {
          if (data && Array.isArray(data.tracks) && data.tracks.length > 0) {
            this.bundle = data;
            this.notify();
          }
          return this.bundle;
        })
        .catch(() => null);
    }
    return this.loadingPromise;
  }

  private attachUnlockListener() {
    if (this.unlockAttached || typeof window === 'undefined') return;
    this.unlockAttached = true;
    const onInteract = () => {
      const ctx = getCtx();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().then(() => {
          if (this.enabled && this.playing && !this.timerId) {
            this.beginLoop();
          }
        });
      }
      window.removeEventListener('pointerdown', onInteract);
      window.removeEventListener('keydown', onInteract);
      this.unlockAttached = false;
    };
    window.addEventListener('pointerdown', onInteract, { passive: true });
    window.addEventListener('keydown', onInteract, { passive: true });
  }

  public setEnabled(next: boolean) {
    this.enabled = next;
    if (!next) {
      this.stopScheduler();
    } else if (this.playing) {
      void this.startTrack(this.trackIndex);
    }
    this.notify();
  }

  public async startTrack(index: number) {
    const cleanIdx = ((index % 16) + 16) % 16;
    const switched = this.trackIndex !== cleanIdx;
    this.trackIndex = cleanIdx;
    this.playing = true;
    if (!this.enabled) {
      this.notify();
      return;
    }

    const bundle = await this.loadBundle();
    if (!bundle || !this.playing || !this.enabled) return;

    if (switched || this.timerId === null) {
      this.stopVoices(0.04);
      this.eventIdx = 0;
      this.channelProgram.fill(0);
      const ctx = getCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        this.attachUnlockListener();
        void ctx.resume().then(() => {
          if (this.playing && this.enabled && !this.timerId) {
            this.beginLoop();
          }
        });
      } else {
        this.beginLoop();
      }
    }
    this.notify();
  }

  public nextTrack() {
    const total = this.bundle?.tracks.length ?? 16;
    const nextIdx = (this.trackIndex + 1) % total;
    this.playing = true;
    this.trackIndex = nextIdx;
    this.stopVoices(0.03);
    this.eventIdx = 0;
    this.channelProgram.fill(0);
    if (this.enabled) {
      const ctx = getCtx();
      if (ctx) {
        if (ctx.state === 'suspended') void ctx.resume();
        this.nextEventTime = ctx.currentTime + 0.05;
        if (!this.timerId) {
          void this.startTrack(nextIdx);
        }
      }
    }
    this.notify();
  }

  public stop() {
    this.playing = false;
    this.stopScheduler();
    this.notify();
  }

  private stopScheduler() {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.stopVoices(0.05);
  }

  private stopVoices(fadeSec: number) {
    const ctx = getCtx();
    const now = ctx ? ctx.currentTime : 0;
    for (const v of this.voices) {
      v.stop(now + fadeSec);
    }
    this.voices = [];
  }

  private beginLoop() {
    if (typeof window === 'undefined') return;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    const ctx = getCtx();
    if (!ctx) return;
    this.ensureMaster(ctx);
    this.nextEventTime = ctx.currentTime + 0.05;
    this.timerId = window.setInterval(() => this.tick(), 60);
  }

  private tick() {
    if (!this.playing || !this.enabled || !this.bundle) return;
    const ctx = getCtx();
    if (!ctx || ctx.state !== 'running') return;
    const track = this.bundle.tracks[this.trackIndex];
    if (!track || track.events.length === 0) return;

    const tempo = Math.max(24, track.tempo || 96);
    const lookAhead = ctx.currentTime + 0.18;

    // Reset if behind by too much (e.g. tab backgrounded)
    if (this.nextEventTime < ctx.currentTime - 0.5) {
      this.nextEventTime = ctx.currentTime + 0.05;
    }

    let guard = 0;
    while (guard++ < 400) {
      if (this.eventIdx >= track.events.length) {
        this.eventIdx = 0;
        this.channelProgram.fill(0);
        this.nextEventTime += 0.35;
        break;
      }
      const ev = track.events[this.eventIdx];
      const dtSec = ev[0] / tempo;
      const evTime = this.nextEventTime + dtSec;
      if (evTime > lookAhead) break;

      this.nextEventTime = evTime;
      this.eventIdx += 1;

      const [, op, ch, p1, p2] = ev;
      if (op === 2) {
        this.channelProgram[ch & 0x0f] = p1;
      } else if (op === 0) {
        this.noteOff(ch, p1, evTime);
      } else if (op === 1) {
        this.noteOn(track, ch, p1, p2, evTime);
      }
    }
  }

  private noteOff(ch: number, note: number, atTime: number) {
    const key = `${ch}:${note}`;
    const remaining: ActiveVoice[] = [];
    for (const v of this.voices) {
      if (v.key === key) {
        v.stop(atTime);
      } else {
        remaining.push(v);
      }
    }
    this.voices = remaining;
  }

  private noteOn(track: MusicTrack, ch: number, note: number, vel: number, atTime: number) {
    const ctx = getCtx();
    if (!ctx) return;
    const dest = this.ensureMaster(ctx);
    const key = `${ch}:${note}`;

    // Re-trigger same note cleanly
    this.noteOff(ch, note, atTime);

    // Voice polyphony limit (mobile performance protection)
    while (this.voices.length >= 12) {
      const oldest = this.voices.shift();
      oldest?.stop(atTime + 0.01);
    }

    // Rhythm mode / percussion channels (ch >= 11 in CMF)
    if (ch >= 11) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, atTime);
      osc.frequency.exponentialRampToValueAtTime(55, atTime + 0.08);
      const amp = Math.min(0.35, (vel / 127) * 0.28);
      gain.gain.setValueAtTime(0.0001, atTime);
      gain.gain.linearRampToValueAtTime(amp, atTime + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.09);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(atTime);
      osc.stop(atTime + 0.1);
      return;
    }

    const prog = this.channelProgram[ch & 0x0f] ?? 0;
    const inst = track.instruments[prog] ?? track.instruments[0] ?? [1, 1, 16, 0, 242, 242, 85, 85, 0, 0, 0];
    const mChar = inst[0] ?? 1;
    const cChar = inst[1] ?? 1;
    const mScale = inst[2] ?? 16;
    const cScale = inst[3] ?? 0;
    const mAD = inst[4] ?? 242;
    const cAD = inst[5] ?? 242;
    const mSR = inst[6] ?? 85;
    const cSR = inst[7] ?? 85;
    const mWave = inst[8] ?? 0;
    const cWave = inst[9] ?? 0;
    const fbConn = inst[10] ?? 0;

    const baseFreq = midiToFreq(note);
    const cMult = MULT_TABLE[cChar & 0x0f] ?? 1;
    const mMult = MULT_TABLE[mChar & 0x0f] ?? 1;
    const cFreq = Math.min(10000, Math.max(30, baseFreq * cMult));
    const mFreq = Math.min(12000, Math.max(30, baseFreq * mMult));

    const cTl = cScale & 0x3f;
    const mTl = mScale & 0x3f;
    const velFactor = Math.max(0.25, vel / 127);
    const peakGain = Math.max(0.04, ((63 - cTl) / 63) * 0.34 * velFactor);

    const cAtt = (cAD >> 4) & 0x0f;
    const cDec = cAD & 0x0f;
    const cSus = (cSR >> 4) & 0x0f;
    const cRel = cSR & 0x0f;

    const attSec = Math.max(0.008, (15 - cAtt) * 0.012);
    const decSec = Math.max(0.04, (15 - cDec) * 0.04);
    const susGain = Math.max(0.01, peakGain * Math.max(0.15, (15 - cSus) / 15));
    const relSec = Math.max(0.04, Math.min(0.35, (15 - cRel) * 0.035));

    const carrier = ctx.createOscillator();
    const cGain = ctx.createGain();
    carrier.type = oplWaveToType(cWave);
    carrier.frequency.setValueAtTime(cFreq, atTime);

    cGain.gain.setValueAtTime(0.0001, atTime);
    cGain.gain.linearRampToValueAtTime(peakGain, atTime + attSec);
    cGain.gain.linearRampToValueAtTime(susGain, atTime + attSec + decSec);
    carrier.connect(cGain);
    cGain.connect(dest);

    const mod = ctx.createOscillator();
    const mGain = ctx.createGain();
    mod.type = oplWaveToType(mWave);
    mod.frequency.setValueAtTime(mFreq, atTime);

    const conn = fbConn & 1;
    const mIndex = Math.max(0.05, (63 - mTl) / 63);
    if (conn === 0) {
      // Series FM: modulator modulates carrier frequency
      const modDepth = mIndex * cFreq * 1.4;
      const mAtt = (mAD >> 4) & 0x0f;
      const mDec = mAD & 0x0f;
      const mSus = (mSR >> 4) & 0x0f;
      const mAttSec = Math.max(0.006, (15 - mAtt) * 0.01);
      const mDecSec = Math.max(0.03, (15 - mDec) * 0.035);
      mGain.gain.setValueAtTime(0.0001, atTime);
      mGain.gain.linearRampToValueAtTime(modDepth, atTime + mAttSec);
      mGain.gain.linearRampToValueAtTime(
        Math.max(1, modDepth * Math.max(0.1, (15 - mSus) / 15)),
        atTime + mAttSec + mDecSec
      );
      mod.connect(mGain);
      mGain.connect(carrier.frequency);
    } else {
      // Additive parallel: modulator adds harmonic body to output
      mGain.gain.setValueAtTime(0.0001, atTime);
      mGain.gain.linearRampToValueAtTime(peakGain * 0.45 * mIndex, atTime + attSec);
      mGain.gain.linearRampToValueAtTime(susGain * 0.45 * mIndex, atTime + attSec + decSec);
      mod.connect(mGain);
      mGain.connect(dest);
    }

    carrier.start(atTime);
    mod.start(atTime);

    let stopped = false;
    const stop = (stopAt: number) => {
      if (stopped) return;
      stopped = true;
      const t = Math.max(ctx.currentTime, stopAt);
      try {
        cGain.gain.cancelScheduledValues(t);
        cGain.gain.setValueAtTime(Math.max(0.0001, cGain.gain.value), t);
        cGain.gain.exponentialRampToValueAtTime(0.0001, t + relSec);
        if (conn === 1) {
          mGain.gain.cancelScheduledValues(t);
          mGain.gain.setValueAtTime(Math.max(0.0001, mGain.gain.value), t);
          mGain.gain.exponentialRampToValueAtTime(0.0001, t + relSec);
        }
        carrier.stop(t + relSec + 0.02);
        mod.stop(t + relSec + 0.02);
      } catch {
        // ignore already stopped
      }
    };

    // Safety cap: stop notes longer than 5s so hung notes never linger
    const safetyTimer = typeof window !== 'undefined' ? window.setTimeout(() => stop(ctx.currentTime), 5000) : 0;
    const cleanupStop = (stopAt: number) => {
      if (safetyTimer && typeof window !== 'undefined') window.clearTimeout(safetyTimer);
      stop(stopAt);
    };

    this.voices.push({
      key,
      startedAt: atTime,
      stop: cleanupStop,
    });
  }
}

export const bgmPlayer = new Opl2BgmPlayer();

export function startBgm(trackIndex: number): void {
  void bgmPlayer.startTrack(trackIndex);
}

export function stopBgm(): void {
  bgmPlayer.stop();
}

export function setBgmEnabled(enabled: boolean): void {
  bgmPlayer.setEnabled(enabled);
}

export function nextBgmTrack(): void {
  bgmPlayer.nextTrack();
}

export function getCurrentBgmMeta() {
  return bgmPlayer.getMeta();
}

export function subscribeBgm(cb: () => void): () => void {
  return bgmPlayer.subscribe(cb);
}
