import { AmbientScene, AncMode, EarTipSize } from '../types/product';

export interface SynthTrack {
  id: number;
  code: string;
  title: string;
  bpm: number;
  keySignature: string;
  chords: number[][];
  bassline: number[];
}

export const SYNTH_TRACKS: SynthTrack[] = [
  {
    id: 0,
    code: 'TRK // 01',
    title: 'KINETIC PULSE (LDAC 990kbps)',
    bpm: 116,
    keySignature: 'F Minor',
    chords: [
      [174.61, 207.65, 261.63, 311.13], // Fm7
      [138.59, 174.61, 207.65, 261.63], // DbMaj7
      [155.56, 196.0, 233.08, 293.66],  // Eb6
      [130.81, 164.81, 196.0, 246.94],  // Cm7
    ],
    bassline: [43.65, 43.65, 34.65, 38.89],
  },
  {
    id: 1,
    code: 'TRK // 02',
    title: 'SUB-ZERO ARCHITECTURE',
    bpm: 124,
    keySignature: 'D Minor',
    chords: [
      [146.83, 174.61, 220.0, 261.63],  // Dm7
      [116.54, 146.83, 174.61, 220.0],  // BbMaj7
      [130.81, 164.81, 196.0, 246.94],  // C6
      [110.0, 138.59, 164.81, 207.65],  // A7alt
    ],
    bassline: [36.71, 29.14, 32.7, 27.5],
  },
  {
    id: 2,
    code: 'TRK // 03',
    title: 'DIETER HORIZON (SPATIAL)',
    bpm: 98,
    keySignature: 'G Minor',
    chords: [
      [196.0, 233.08, 293.66, 349.23],  // Gm7
      [155.56, 196.0, 233.08, 293.66],  // EbMaj7
      [174.61, 220.0, 261.63, 329.63],  // F6
      [146.83, 174.61, 220.0, 261.63],  // Dm7
    ],
    bassline: [49.0, 38.89, 43.65, 36.71],
  },
];

const EQ_FREQUENCIES = [60, 250, 1000, 4000, 12000];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private bassBoostFilter: BiquadFilterNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private spatialPanner: StereoPannerNode | null = null;
  private spatialDistanceFilter: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;

  // Ambient Noise / ANC simulation chain
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseSceneFilter: BiquadFilterNode | null = null;
  private noiseAncFilter: BiquadFilterNode | null = null;
  private noiseAncGain: GainNode | null = null;

  private isPlaying = false;
  private stepTimer: number | null = null;
  private currentStep = 0;
  private currentTrackIndex = 0;
  private volume = 0.76; // 0..1
  private ultraBassLevel = 3; // 0..5
  private eqGains = [3, 1, 0, 2, 3]; // dB per band
  private ancMode: AncMode = 'anc';
  private ambientScene: AmbientScene = 'cabin';
  private ambientEnabled = true;
  private spatialAzimuth = 0; // -1..1 pan
  private spatialDistance = 0.85; // 0.3..1

  private freqData = new Uint8Array(64);
  private timeData = new Uint8Array(64);
  private lastKickTime = -10;
  private lastSnareTime = -10;
  private musicStartCtxTime = 0;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.85;

      // Ultra Bass 2.0 Low-Shelf Filter
      this.bassBoostFilter = this.ctx.createBiquadFilter();
      this.bassBoostFilter.type = 'lowshelf';
      this.bassBoostFilter.frequency.value = 95;
      this.bassBoostFilter.gain.value = this.ultraBassLevel * 2.4;

      // 5-Band Parametric EQ
      this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
        const f = this.ctx!.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === 4 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.1;
        f.gain.value = this.eqGains[idx];
        return f;
      });

      // Spatial Panner & Distance HF rolloff
      this.spatialPanner = this.ctx.createStereoPanner();
      this.spatialPanner.pan.value = this.spatialAzimuth;

      this.spatialDistanceFilter = this.ctx.createBiquadFilter();
      this.spatialDistanceFilter.type = 'lowpass';
      this.spatialDistanceFilter.frequency.value = 18000;

      // Master Analyser for 2D & 3D reactive visuals
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.78;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.frequencyBinCount);

      // Connect music chain:
      // musicGain -> bassBoost -> eq[0..4] -> spatialDistance -> spatialPanner -> masterGain -> analyser -> destination
      let head: AudioNode = this.musicGain;
      head.connect(this.bassBoostFilter);
      head = this.bassBoostFilter;
      for (const eq of this.eqFilters) {
        head.connect(eq);
        head = eq;
      }
      head.connect(this.spatialDistanceFilter);
      this.spatialDistanceFilter.connect(this.spatialPanner);
      this.spatialPanner.connect(this.masterGain);

      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this.setupAmbientNoiseChain();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  private setupAmbientNoiseChain() {
    if (!this.ctx || !this.masterGain || !this.analyser) return;

    // Create 3-second seamless pink/brown noise buffer for realistic cabin/metro rumble
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }

    this.noiseSource = this.ctx.createBufferSource();
    this.noiseSource.buffer = buffer;
    this.noiseSource.loop = true;

    this.noiseSceneFilter = this.ctx.createBiquadFilter();
    this.noiseAncFilter = this.ctx.createBiquadFilter();
    this.noiseAncGain = this.ctx.createGain();
    this.noiseAncGain.gain.value = 0; // silent until audio demo starts

    this.noiseSource.connect(this.noiseSceneFilter);
    this.noiseSceneFilter.connect(this.noiseAncFilter);
    this.noiseAncFilter.connect(this.noiseAncGain);
    this.noiseAncGain.connect(this.analyser);

    this.noiseSource.start();
    this.applyAmbientSceneParams();
    this.applyAncParams();
  }

  private applyAmbientSceneParams() {
    if (!this.noiseSceneFilter || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.ambientScene === 'cabin') {
      this.noiseSceneFilter.type = 'lowpass';
      this.noiseSceneFilter.frequency.setTargetAtTime(420, now, 0.08);
      this.noiseSceneFilter.Q.setTargetAtTime(0.9, now, 0.08);
    } else if (this.ambientScene === 'metro') {
      this.noiseSceneFilter.type = 'bandpass';
      this.noiseSceneFilter.frequency.setTargetAtTime(680, now, 0.08);
      this.noiseSceneFilter.Q.setTargetAtTime(0.65, now, 0.08);
    } else {
      this.noiseSceneFilter.type = 'bandpass';
      this.noiseSceneFilter.frequency.setTargetAtTime(1350, now, 0.08);
      this.noiseSceneFilter.Q.setTargetAtTime(0.55, now, 0.08);
    }
  }

  private applyAncParams() {
    if (!this.noiseAncGain || !this.noiseAncFilter || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (!this.isPlaying || !this.ambientEnabled) {
      this.noiseAncGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    if (this.ancMode === 'anc') {
      // -50dB Hybrid ANC cancels 98% of low/mid rumble!
      this.noiseAncFilter.type = 'highpass';
      this.noiseAncFilter.frequency.setTargetAtTime(1800, now, 0.1);
      this.noiseAncGain.gain.setTargetAtTime(0.022, now, 0.1);
    } else if (this.ancMode === 'transparency') {
      // Transparency passes natural external environment clearly
      this.noiseAncFilter.type = 'peaking';
      this.noiseAncFilter.frequency.setTargetAtTime(1600, now, 0.1);
      this.noiseAncFilter.gain.setTargetAtTime(5, now, 0.1);
      this.noiseAncGain.gain.setTargetAtTime(0.52, now, 0.1);
    } else {
      // Passive seal only: muffled low rumble remains
      this.noiseAncFilter.type = 'lowpass';
      this.noiseAncFilter.frequency.setTargetAtTime(950, now, 0.1);
      this.noiseAncGain.gain.setTargetAtTime(0.32, now, 0.1);
    }
  }

  public startMusic(): boolean {
    const ctx = this.ensureContext();
    if (this.isPlaying) return true;
    this.isPlaying = true;
    this.currentStep = 0;
    this.musicStartCtxTime = ctx.currentTime;
    this.applyAncParams();
    this.scheduleNextStep();
    // Subtle start confirmation blip
    if (ctx) this.playTouchDimple();
    return true;
  }

  public stopMusic(): boolean {
    this.isPlaying = false;
    if (this.stepTimer !== null) {
      window.clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
    this.applyAncParams();
    return false;
  }

  public toggleMusic(): boolean {
    return this.isPlaying ? this.stopMusic() : this.startMusic();
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  private scheduleNextStep() {
    if (!this.isPlaying || !this.ctx || !this.musicGain) return;
    const track = SYNTH_TRACKS[this.currentTrackIndex];
    const sixteenthMs = (60 / track.bpm / 4) * 1000;
    this.triggerSequencerStep(this.currentStep, track);
    this.currentStep = (this.currentStep + 1) % 64;
    this.stepTimer = window.setTimeout(() => this.scheduleNextStep(), sixteenthMs);
  }

  private triggerSequencerStep(step: number, track: SynthTrack) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const bar = Math.floor(step / 16) % 4;
    const stepInBar = step % 16;

    // 1. Punchy Analog Kick on 0, 6 (syncopated), 8, 12
    if (stepInBar === 0 || stepInBar === 8 || (stepInBar === 10 && bar % 2 === 1)) {
      this.lastKickTime = now;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(138, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.13);
      gain.gain.setValueAtTime(0.55, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.25);
    }

    // 2. Deep Sub-Bass Groove
    if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6 || stepInBar === 12) {
      const bassFreq = track.bassline[bar];
      const osc = this.ctx.createOscillator();
      const subFilter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassFreq, now);
      subFilter.type = 'lowpass';
      subFilter.frequency.setValueAtTime(260, now);
      subFilter.frequency.exponentialRampToValueAtTime(95, now + 0.22);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(subFilter);
      subFilter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.28);
    }

    // 3. Warm Polyphonic Synth Chord Stab on step 0 and 10
    if (stepInBar === 0 || stepInBar === 10) {
      const chord = track.chords[bar];
      const dur = stepInBar === 0 ? 0.85 : 0.45;
      chord.forEach((freq, i) => {
        if (!this.ctx || !this.musicGain) return;
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2400, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.085, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      });
    }

    // 4. Crisp Planar Tweeter Hi-Hat / Rim Clicks (Tests 6mm Planar Tweeter clarity!)
    if (stepInBar % 2 === 0) {
      if (stepInBar === 4 || stepInBar === 12) {
        this.lastSnareTime = now;
      }
      const osc = this.ctx.createOscillator();
      const hp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(stepInBar === 4 || stepInBar === 12 ? 6400 : 8800, now);
      hp.type = 'highpass';
      hp.frequency.value = 5500;
      const accent = stepInBar === 4 || stepInBar === 12 ? 0.075 : 0.028;
      gain.gain.setValueAtTime(accent, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
      osc.connect(hp);
      hp.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.05);
    }

    // 5. Crystalline Arpeggio Pluck on steps 2, 7, 14
    if (stepInBar === 2 || stepInBar === 7 || stepInBar === 14) {
      const chord = track.chords[bar];
      const note = chord[(stepInBar + bar) % chord.length] * 2;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note, now);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.21);
    }
  }

  public setTrack(index: number) {
    this.currentTrackIndex = ((index % SYNTH_TRACKS.length) + SYNTH_TRACKS.length) % SYNTH_TRACKS.length;
    this.currentStep = 0;
  }

  public nextTrack(): number {
    this.setTrack(this.currentTrackIndex + 1);
    this.playDialClick('double');
    return this.currentTrackIndex;
  }

  public setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public setUltraBass(level: number) {
    this.ultraBassLevel = Math.max(0, Math.min(5, level));
    if (this.bassBoostFilter && this.ctx) {
      this.bassBoostFilter.gain.setTargetAtTime(
        this.ultraBassLevel * 2.5,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  public setEqBand(bandIndex: number, gainDb: number) {
    this.eqGains[bandIndex] = gainDb;
    if (this.eqFilters[bandIndex] && this.ctx) {
      this.eqFilters[bandIndex].gain.setTargetAtTime(gainDb, this.ctx.currentTime, 0.04);
    }
  }

  public setAncMode(mode: AncMode) {
    this.ancMode = mode;
    this.applyAncParams();
  }

  public setAmbientScene(scene: AmbientScene) {
    this.ambientScene = scene;
    this.applyAmbientSceneParams();
  }

  public setAmbientEnabled(enabled: boolean) {
    this.ambientEnabled = enabled;
    this.applyAncParams();
  }

  public setSpatialPosition(pan: number, distance: number) {
    this.spatialAzimuth = Math.max(-1, Math.min(1, pan));
    this.spatialDistance = Math.max(0.25, Math.min(1, distance));
    if (this.spatialPanner && this.spatialDistanceFilter && this.ctx) {
      const now = this.ctx.currentTime;
      this.spatialPanner.pan.setTargetAtTime(this.spatialAzimuth, now, 0.04);
      const cutoff = 3500 + this.spatialDistance * 15500;
      this.spatialDistanceFilter.frequency.setTargetAtTime(cutoff, now, 0.04);
    }
  }

  // --- Tactile Hardware SFX ---
  public playDialTick(direction: number, volumePct: number) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 900 + volumePct * 5 + (direction > 0 ? 90 : -60);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.018);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.022);
  }

  public playDialClick(type: 'single' | 'double' | 'hold' = 'single') {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const notes =
      type === 'single' ? [660] : type === 'double' ? [660, 880] : [520, 390];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.065);
    });
  }

  public playCaseSnap(isOpen: boolean) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    if (isOpen) {
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.055);
    } else {
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.065);
    }
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playBudDock(docked: boolean) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const freqs = docked ? [784, 1046.5] : [1046.5, 1318.5];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

  public playTouchDimple() {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.032);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /**
   * Playful ascending harmonic synth chord boop for the interactive 3D Brand Logo!
   */
  public playLogoBoop(comboCount: number) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    // Lush F-minor9 pentatonic ascending notes
    const scale = [261.63, 311.13, 349.23, 392.0, 466.16, 523.25, 622.25, 698.46, 783.99, 932.33];
    const rootFreq = scale[comboCount % scale.length];

    // Tactile sub-pop + shimmering fifth harmonic
    [rootFreq, rootFreq * 1.5, rootFreq * 2].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.045);

      const amp = idx === 0 ? 0.15 : idx === 1 ? 0.07 : 0.04;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32 + idx * 0.06);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.42);
    });
  }

  /**
   * LEGO Star Wars "Force-Build" Audio Choreography:
   * 1. Force-Push Shatter Thump (0.00s)
   * 2. Telekinetic Zero-G Levitation Hum (0.10s -> 2.05s)
   * 3. Rapid-Fire 18-Piece Ascending Brick-Snap Cascade (0.40s -> 2.04s)
   * 4. Final Magnetic Assembly Complete Chime (2.10s)
   */
  public playLaunchTransition() {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    // 1. Force-Push Shatter Sub-Thump + Detach Pop
    const boomOsc = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(155, now);
    boomOsc.frequency.exponentialRampToValueAtTime(34, now + 0.24);
    boomGain.gain.setValueAtTime(0.28, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    boomOsc.connect(boomGain);
    boomGain.connect(ctx.destination);
    boomOsc.start(now);
    boomOsc.stop(now + 0.3);

    // 2. Telekinetic Zero-G Force Levitation Shimmer Hum
    [110, 111.8, 164.81].forEach((freq, idx) => {
      const humOsc = ctx.createOscillator();
      const humFilter = ctx.createBiquadFilter();
      const humGain = ctx.createGain();
      humOsc.type = idx === 2 ? 'sine' : 'triangle';
      humOsc.frequency.setValueAtTime(freq * 0.92, now + 0.06);
      humOsc.frequency.linearRampToValueAtTime(freq * 1.18, now + 1.95);
      humFilter.type = 'lowpass';
      humFilter.frequency.setValueAtTime(340, now + 0.06);
      humFilter.frequency.linearRampToValueAtTime(620, now + 1.6);
      humGain.gain.setValueAtTime(0.0008, now + 0.06);
      humGain.gain.linearRampToValueAtTime(0.048, now + 0.38);
      humGain.gain.setValueAtTime(0.048, now + 1.55);
      humGain.gain.exponentialRampToValueAtTime(0.0008, now + 2.12);
      humOsc.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(ctx.destination);
      humOsc.start(now + 0.06);
      humOsc.stop(now + 2.15);
    });

    // 3. Rapid-Fire 18-Step Tactile LEGO Polycarbonate/CNC Brick-Snap Clicks!
    const snapTimes = [
      0.42, 0.54, 0.65, 0.75, 0.84, 0.92, 1.0, 1.08, 1.16,
      1.24, 1.32, 1.4, 1.49, 1.58, 1.67, 1.77, 1.88, 2.0,
    ];
    snapTimes.forEach((delay, idx) => {
      const t = now + delay;
      const frac = idx / (snapTimes.length - 1);
      // Crisp high-transient snap click
      const clickOsc = ctx.createOscillator();
      const clickGain = ctx.createGain();
      clickOsc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const basePitch = 520 + frac * 1180;
      clickOsc.frequency.setValueAtTime(basePitch * 1.45, t);
      clickOsc.frequency.exponentialRampToValueAtTime(basePitch * 0.72, t + 0.028);
      clickGain.gain.setValueAtTime(0.085, t);
      clickGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.036);
      clickOsc.connect(clickGain);
      clickGain.connect(ctx.destination);
      clickOsc.start(t);
      clickOsc.stop(t + 0.04);

      // Subtle hollow polycarbonate "clack" body resonance
      const bodyOsc = ctx.createOscillator();
      const bodyGain = ctx.createGain();
      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(240 + frac * 310, t);
      bodyOsc.frequency.exponentialRampToValueAtTime(145, t + 0.022);
      bodyGain.gain.setValueAtTime(0.06, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.026);
      bodyOsc.connect(bodyGain);
      bodyGain.connect(ctx.destination);
      bodyOsc.start(t);
      bodyOsc.stop(t + 0.03);
    });

    // 4. Final Force-Build Complete Lock Chime
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      const t = now + 2.06 + idx * 0.035;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playSealSweep(size: EarTipSize) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const mult = size === 'S' ? 1.15 : size === 'M' ? 1.0 : 0.88;
    const tones = [140 * mult, 440 * mult, 1320 * mult];
    tones.forEach((freq, i) => {
      const t = now + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  // Real-time Telemetry Data for 2D Spectrum, Beat-Reactive 3D Logo & 3D Woofer Excursion
  public getAudioTelemetry(): {
    freqBins: Uint8Array;
    waveform: Uint8Array;
    bassEnergy: number;
    midEnergy: number;
    highEnergy: number;
    kickPulse: number;
    snarePulse: number;
    beatPhase: number;
  } {
    if (!this.analyser || !this.isPlaying || !this.ctx) {
      this.freqData.fill(0);
      this.timeData.fill(128);
      return {
        freqBins: this.freqData,
        waveform: this.timeData,
        bassEnergy: 0,
        midEnergy: 0,
        highEnergy: 0,
        kickPulse: 0,
        snarePulse: 0,
        beatPhase: 0,
      };
    }
    this.analyser.getByteFrequencyData(this.freqData);
    this.analyser.getByteTimeDomainData(this.timeData);

    let bassSum = 0;
    for (let i = 0; i < 6; i++) bassSum += this.freqData[i];
    const bassEnergy = bassSum / (6 * 255);

    let midSum = 0;
    for (let i = 6; i < 20; i++) midSum += this.freqData[i];
    const midEnergy = midSum / (14 * 255);

    let highSum = 0;
    for (let i = 20; i < 40; i++) highSum += this.freqData[i];
    const highEnergy = highSum / (20 * 255);

    const now = this.ctx.currentTime;
    const kickAge = Math.max(0, now - this.lastKickTime);
    const kickPulse = kickAge < 0.6 ? Math.exp(-kickAge * 10.5) : 0;

    const snareAge = Math.max(0, now - this.lastSnareTime);
    const snarePulse = snareAge < 0.5 ? Math.exp(-snareAge * 13.5) : 0;

    const track = SYNTH_TRACKS[this.currentTrackIndex];
    const beatDur = 60 / track.bpm;
    const beatPhase = (((now - this.musicStartCtxTime) / beatDur) % 1 + 1) % 1;

    return {
      freqBins: this.freqData,
      waveform: this.timeData,
      bassEnergy,
      midEnergy,
      highEnergy,
      kickPulse,
      snarePulse,
      beatPhase,
    };
  }
}

export const soundEngine = new SoundEngine();
