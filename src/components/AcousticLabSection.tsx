import React, { useEffect, useRef, useState } from 'react';
import { soundEngine, SYNTH_TRACKS } from '../audio/SoundEngine';
import {
  AmbientScene,
  AncMode,
  COLORWAYS,
  ColorwayId,
} from '../types/product';
import { ApertureButton, CornerTicks, Frame, LedgerOption, SectionHeading } from './Editorial';

interface AcousticLabSectionProps {
  colorwayId: ColorwayId;
  isPlayingAudio: boolean;
  trackIndex: number;
  ancMode: AncMode;
  ultraBass: number;
  onToggleAudio: () => void;
  onChangeTrack: (index: number) => void;
  onChangeAncMode: (mode: AncMode) => void;
  onChangeUltraBass: (level: number) => void;
}

const EQ_LABELS = ['60', '250', '1k', '4k', '12k'];

const EQ_PRESETS: Record<string, number[]> = {
  'Dirac Opteo': [3, 1, 0, 2, 3],
  'Ultra Bass': [7, 4, -1, 1, 2],
  'Vocal': [-2, 1, 5, 4, 2],
  'Flat': [0, 0, 0, 0, 0],
};

export const AcousticLabSection: React.FC<AcousticLabSectionProps> = ({
  colorwayId,
  isPlayingAudio,
  trackIndex,
  ancMode,
  ultraBass,
  onToggleAudio,
  onChangeTrack,
  onChangeAncMode,
  onChangeUltraBass,
}) => {
  const cw = COLORWAYS[colorwayId];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const radarRef = useRef<HTMLDivElement | null>(null);

  const [ambientScene, setAmbientScene] = useState<AmbientScene>('cabin');
  const [ambientEnabled, setAmbientEnabled] = useState(true);
  const [eqBands, setEqBands] = useState<number[]>([3, 1, 0, 2, 3]);
  const [activePreset, setActivePreset] = useState<string>('Dirac Opteo');
  const [spatialPos, setSpatialPos] = useState<{ x: number; y: number }>({ x: 0, y: -0.55 });
  const [draggingSpatial, setDraggingSpatial] = useState(false);

  const handleSelectScene = (scene: AmbientScene) => {
    setAmbientScene(scene);
    setAmbientEnabled(true);
    soundEngine.setAmbientEnabled(true);
    soundEngine.setAmbientScene(scene);
  };

  const handleToggleAmbient = () => {
    const next = !ambientEnabled;
    setAmbientEnabled(next);
    soundEngine.setAmbientEnabled(next);
  };

  const handleEqChange = (idx: number, val: number) => {
    const next = [...eqBands];
    next[idx] = val;
    setEqBands(next);
    setActivePreset('Custom');
    soundEngine.setEqBand(idx, val);
  };

  const handleApplyPreset = (name: string) => {
    const vals = EQ_PRESETS[name];
    if (!vals) return;
    setEqBands([...vals]);
    setActivePreset(name);
    vals.forEach((v, idx) => soundEngine.setEqBand(idx, v));
    soundEngine.playTouchDimple();
  };

  const updateSpatialFromPointer = (clientX: number, clientY: number) => {
    if (!radarRef.current) return;
    const rect = radarRef.current.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    const dist = Math.hypot(nx, ny);
    const clampedX = dist > 0.88 ? (nx / dist) * 0.88 : nx;
    const clampedY = dist > 0.88 ? (ny / dist) * 0.88 : ny;
    setSpatialPos({ x: clampedX, y: clampedY });
    const closeness = 1 - Math.min(0.75, Math.hypot(clampedX, clampedY) * 0.65);
    soundEngine.setSpatialPosition(clampedX, closeness);
  };

  // Live FFT + anti-noise oscilloscope (pauses automatically when scrolled offscreen for zero GPU waste!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let inView = false;

    const render = () => {
      if (!inView) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(render);
      phase += 0.065;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Drafting baseline grid
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      for (let y = 24; y < h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
        ctx.stroke();
      }

      const telemetry = soundEngine.getAudioTelemetry();
      const bins = telemetry.freqBins;

      // Spectrum — thin hairline bars
      const barCount = 64;
      const gap = 3;
      const barW = Math.max(1, (w - gap * (barCount - 1)) / barCount);
      for (let i = 0; i < barCount; i++) {
        const raw = isPlayingAudio
          ? (bins[Math.floor(i * 0.56)] ?? 0) / 255
          : 0.05 + Math.sin(phase * 0.6 + i * 0.3) * 0.02;
        const barH = Math.max(2, raw * (h * 0.66));
        const x = i * (barW + gap);
        ctx.fillStyle = isPlayingAudio ? cw.accentHex : 'rgba(255,255,255,0.18)';
        ctx.globalAlpha = isPlayingAudio ? 0.25 + raw * 0.75 : 0.5;
        ctx.fillRect(x, h - barH, barW, barH);
      }
      ctx.globalAlpha = 1;

      // Ambient noise vs. residual after ANC
      const midY = h * 0.33;
      const noiseAmp = !ambientEnabled ? 2 : ancMode === 'anc' ? 3.5 : ancMode === 'transparency' ? 24 : 16;

      if (ambientEnabled) {
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.setLineDash([2, 5]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 4) {
          const y = midY + Math.sin(x * 0.028 + phase) * 18 + Math.cos(x * 0.065 - phase * 1.4) * 7;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.strokeStyle = cw.accentHex;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const y =
          midY +
          (Math.sin(x * 0.028 + phase) * 0.7 + Math.cos(x * 0.065 - phase * 1.4) * 0.3) * noiseAmp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.restore();
    };

    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries[0]?.isIntersecting ?? false;
        inView = vis;
        if (vis && !rafId) {
          rafId = requestAnimationFrame(render);
        }
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);

    return () => {
      io.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlayingAudio, ancMode, ambientEnabled, cw.accentHex]);

  const currentTrack = SYNTH_TRACKS[trackIndex];

  return (
    <section id="acoustic-lab" className="relative py-32 bg-[#0A0B0E]">
      <div className="editorial-hairline-center absolute top-0 inset-x-0" />
      <div className="max-w-[1760px] mx-auto px-5 sm:px-10 xl:px-16">
        <SectionHeading
          index="III"
          label="Live Web Audio DSP"
          title="Fifty decibels of quiet."
          emphasis="Hear it now."
          accent={cw.accentHex}
          description="Start the built-in synthesiser to hear real-time noise cancellation, five-band EQ and 360° spatial panning through your own speakers or headphones."
          aside={
            <ApertureButton primary accent={cw.accentHex} onClick={onToggleAudio}>
              <span className="w-1.5 h-1.5 bg-white rotate-45" />
              {isPlayingAudio ? 'Pause Demo' : 'Start Audio Demo'}
            </ApertureButton>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left */}
          <div className="lg:col-span-7 flex flex-col gap-8">
            <Frame
              label={`${currentTrack.code} — ${currentTrack.title}`}
              meta={
                <span className="flex items-center gap-4">
                  <span className="text-white/30">┄ Raw noise</span>
                  <span style={{ color: cw.accentHex }}>
                    ── {ancMode === 'anc' ? '−50 dB residual' : 'At eardrum'}
                  </span>
                </span>
              }
            >
              <div className="relative h-56 w-full border-y border-white/[0.07]">
                <canvas ref={canvasRef} className="w-full h-full block" />
                {!isPlayingAudio && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#0A0B0E]/40">
                    <ApertureButton accent={cw.accentHex} onClick={onToggleAudio}>
                      Activate audio engine
                    </ApertureButton>
                  </div>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  {SYNTH_TRACKS.map((trk, idx) => {
                    const active = idx === trackIndex;
                    return (
                      <button
                        key={trk.id}
                        onClick={() => onChangeTrack(idx)}
                        className="relative pb-1.5 font-mono text-[10px] uppercase tracking-[0.22em] transition-colors"
                        style={{ color: active ? '#fff' : 'rgba(255,255,255,0.35)' }}
                      >
                        {trk.code} · {trk.bpm}
                        <span
                          className="absolute bottom-0 left-0 h-px transition-all duration-300"
                          style={{ width: active ? '100%' : 0, backgroundColor: cw.accentHex }}
                        />
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={() => onChangeTrack((trackIndex + 1) % SYNTH_TRACKS.length)}
                  className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/45 hover:text-white transition-colors"
                >
                  Next →
                </button>
              </div>
            </Frame>

            <Frame
              label="Adaptive noise control · 5,000 Hz"
              meta={
                <span style={{ color: cw.accentHex }}>
                  {ancMode === 'anc'
                    ? '98.4% cancelled'
                    : ancMode === 'transparency'
                    ? 'Vocal pass-through'
                    : 'Passive seal −18 dB'}
                </span>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 sm:gap-6">
                {(
                  [
                    { id: 'anc', title: 'Hybrid ANC', sub: '−50 dB' },
                    { id: 'transparency', title: 'Aware', sub: '6 mics' },
                    { id: 'off', title: 'Off', sub: 'Passive' },
                  ] as { id: AncMode; title: string; sub: string }[]
                ).map((item, i) => (
                  <LedgerOption
                    key={item.id}
                    index={['I', 'II', 'III'][i]}
                    accent={cw.accentHex}
                    active={ancMode === item.id}
                    onClick={() => onChangeAncMode(item.id)}
                    label={item.title}
                    meta={item.sub}
                  />
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                <button
                  onClick={handleToggleAmbient}
                  className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.25em] text-white/45 hover:text-white transition-colors"
                >
                  <span>Noise floor</span>
                  <span
                    className="w-6 h-px"
                    style={{ backgroundColor: ambientEnabled ? cw.accentHex : 'rgba(255,255,255,0.2)' }}
                  />
                  <span className={ambientEnabled ? 'text-white' : ''}>
                    {ambientEnabled ? 'On' : 'Muted'}
                  </span>
                </button>
                <div className="flex items-center gap-6">
                  {(
                    [
                      { id: 'cabin', label: 'Cabin 78dB' },
                      { id: 'metro', label: 'Metro 84dB' },
                      { id: 'cafe', label: 'Café 68dB' },
                    ] as { id: AmbientScene; label: string }[]
                  ).map((env) => {
                    const active = ambientScene === env.id && ambientEnabled;
                    return (
                      <button
                        key={env.id}
                        onClick={() => handleSelectScene(env.id)}
                        className="relative pb-1.5 font-mono text-[10px] uppercase tracking-[0.22em] transition-colors"
                        style={{ color: active ? '#fff' : 'rgba(255,255,255,0.35)' }}
                      >
                        {env.label}
                        <span
                          className="absolute bottom-0 left-0 h-px transition-all duration-300"
                          style={{ width: active ? '100%' : 0, backgroundColor: cw.accentHex }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </Frame>
          </div>

          {/* Right */}
          <div className="lg:col-span-5 flex flex-col gap-8">
            <Frame label="Five-band parametric EQ" meta={<span style={{ color: cw.accentHex }}>{activePreset}</span>}>
              <div className="flex flex-wrap gap-x-5 gap-y-2 mb-6">
                {Object.keys(EQ_PRESETS).map((preset) => {
                  const active = activePreset === preset;
                  return (
                    <button
                      key={preset}
                      onClick={() => handleApplyPreset(preset)}
                      className="relative pb-1.5 font-mono text-[10px] uppercase tracking-[0.22em] transition-colors"
                      style={{ color: active ? '#fff' : 'rgba(255,255,255,0.35)' }}
                    >
                      {preset}
                      <span
                        className="absolute bottom-0 left-0 h-px transition-all duration-300"
                        style={{ width: active ? '100%' : 0, backgroundColor: cw.accentHex }}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="relative grid grid-cols-5 gap-2 pt-2 pb-1">
                <span className="pointer-events-none absolute left-0 right-0 top-[calc(50%+2px)] h-px bg-white/[0.06]" />
                {eqBands.map((gain, idx) => (
                  <div key={EQ_LABELS[idx]} className="flex flex-col items-center">
                    <span className="font-mono text-[10px] text-white/75 mb-2 tabular-nums">
                      {gain > 0 ? `+${gain}` : gain}
                    </span>
                    <div className="h-28 flex items-center justify-center">
                      <input
                        type="range"
                        min={-8}
                        max={8}
                        step={1}
                        value={gain}
                        onChange={(e) => handleEqChange(idx, Number(e.target.value))}
                        className="industrial-slider w-24 -rotate-90"
                      />
                    </div>
                    <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/35 mt-2">
                      {EQ_LABELS[idx]}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-7 pt-5 border-t border-white/[0.08]">
                <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.3em] mb-3">
                  <span className="text-white/40">Ultra Bass 2.0</span>
                  <span style={{ color: cw.accentHex }}>{ultraBass} / 5</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={ultraBass}
                  onChange={(e) => onChangeUltraBass(Number(e.target.value))}
                  className="industrial-slider w-full"
                />
              </div>
            </Frame>

            <Frame label="HRTF 360° spatial stage">
              <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-7">
                <div
                  ref={radarRef}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDraggingSpatial(true);
                    updateSpatialFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (draggingSpatial) updateSpatialFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerUp={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    setDraggingSpatial(false);
                  }}
                  className="relative w-44 h-44 shrink-0 cursor-crosshair select-none flex items-center justify-center"
                >
                  <CornerTicks size={8} />
                  <span className="absolute left-1/2 top-2 bottom-2 w-px bg-white/[0.07]" />
                  <span className="absolute top-1/2 left-2 right-2 h-px bg-white/[0.07]" />
                  <div className="w-36 h-36 rounded-full border border-white/[0.09] flex items-center justify-center">
                    <div className="w-20 h-20 rounded-full border border-dashed border-white/[0.12] flex items-center justify-center">
                      <span className="w-2 h-2 rotate-45 border border-white/50" />
                    </div>
                  </div>
                  <span
                    className="absolute w-3 h-3 rotate-45 transition-[left,top] duration-75"
                    style={{
                      backgroundColor: cw.accentHex,
                      left: `${(spatialPos.x * 0.5 + 0.5) * 100}%`,
                      top: `${(spatialPos.y * 0.5 + 0.5) * 100}%`,
                      transform: 'translate(-50%, -50%) rotate(45deg)',
                      boxShadow: `0 0 14px ${cw.accentHex}`,
                    }}
                  />
                </div>

                <div className="flex-1">
                  <h3 className="text-xl font-light tracking-[-0.02em] text-white">
                    Drag the <em className="font-serif italic">source</em> around your head.
                  </h3>
                  <p className="text-sm text-white/45 mt-2 leading-relaxed font-light">
                    Real-time stereo azimuth panning and distance filtering.
                  </p>
                  <div className="mt-4 flex items-center gap-5 font-mono text-[10px] uppercase tracking-[0.22em]">
                    <span className="text-white/70 tabular-nums">
                      Pan {Math.round(spatialPos.x * 100)}%
                    </span>
                    <button
                      onClick={() => {
                        setSpatialPos({ x: 0, y: -0.55 });
                        soundEngine.setSpatialPosition(0, 0.9);
                      }}
                      className="text-white/35 hover:text-white transition-colors"
                    >
                      Re-centre
                    </button>
                  </div>
                </div>
              </div>
            </Frame>
          </div>
        </div>
      </div>
    </section>
  );
};
