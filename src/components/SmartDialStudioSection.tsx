import React, { useRef, useState } from 'react';
import {
  AncMode,
  COLORWAYS,
  ColorwayId,
  SmartDialBindings,
} from '../types/product';
import { ApertureButton, Frame, LedgerOption, SectionHeading } from './Editorial';

interface SmartDialStudioSectionProps {
  colorwayId: ColorwayId;
  volume: number;
  ultraBass: number;
  ancMode: AncMode;
  isPlayingAudio: boolean;
  bindings: SmartDialBindings;
  lastDialEvent: string;
  onUpdateBindings: (next: SmartDialBindings) => void;
  onDialRotate: (deltaSteps: number) => void;
  onDialPress: (kind: 'single' | 'double' | 'hold') => void;
  onFocus3DDial: () => void;
}

export const SmartDialStudioSection: React.FC<SmartDialStudioSectionProps> = ({
  colorwayId,
  volume,
  ultraBass,
  ancMode,
  isPlayingAudio,
  bindings,
  lastDialEvent,
  onUpdateBindings,
  onDialRotate,
  onDialPress,
  onFocus3DDial,
}) => {
  const cw = COLORWAYS[colorwayId];
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const lastAngleRef = useRef<number | null>(null);
  const accumDegRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);
  const didHoldRef = useRef(false);
  const didRotateRef = useRef(false);
  const lastTapTimeRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  const computeAngleDeg = (clientX: number, clientY: number) => {
    if (!wheelRef.current) return 0;
    const rect = wheelRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    setIsPressed(true);
    didHoldRef.current = false;
    didRotateRef.current = false;
    lastAngleRef.current = computeAngleDeg(e.clientX, e.clientY);
    accumDegRef.current = 0;
    holdTimerRef.current = window.setTimeout(() => {
      if (!didRotateRef.current) {
        didHoldRef.current = true;
        onDialPress('hold');
      }
    }, 550);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || lastAngleRef.current === null) return;
    const angle = computeAngleDeg(e.clientX, e.clientY);
    let delta = angle - lastAngleRef.current;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    lastAngleRef.current = angle;
    accumDegRef.current += delta;
    if (Math.abs(accumDegRef.current) >= 10) {
      didRotateRef.current = true;
      if (holdTimerRef.current) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      const steps = Math.trunc(accumDegRef.current / 10);
      accumDegRef.current -= steps * 10;
      onDialRotate(steps);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
    setIsPressed(false);
    lastAngleRef.current = null;
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (!didRotateRef.current && !didHoldRef.current) {
      const now = performance.now();
      if (now - lastTapTimeRef.current < 280) {
        if (tapTimerRef.current) {
          window.clearTimeout(tapTimerRef.current);
          tapTimerRef.current = null;
        }
        lastTapTimeRef.current = 0;
        onDialPress('double');
      } else {
        lastTapTimeRef.current = now;
        tapTimerRef.current = window.setTimeout(() => {
          onDialPress('single');
          tapTimerRef.current = null;
        }, 240);
      }
    }
  };

  const activeMetricPct =
    bindings.rotate === 'volume' ? volume : (ultraBass / 5) * 100;
  const visualRotationDeg =
    bindings.rotate === 'volume'
      ? (volume / 100) * 300 - 150
      : (ultraBass / 5) * 260 - 130;

  const TICK_COUNT = 60;

  return (
    <section
      id="smart-dial-os"
      className="relative py-32 bg-[#0C0D10] bg-tech-grid overflow-hidden"
    >
      <div className="editorial-hairline-center absolute top-0 inset-x-0" />
      <div className="max-w-[1760px] mx-auto px-5 sm:px-10 xl:px-16">
        <SectionHeading
          index="II"
          label="Mechanical Case Control"
          title="A titanium crown."
          emphasis="No screen required."
          accent={cw.accentHex}
          description="Lathe-turned, 84 micro-flutes, 36 physical detents. Its 36-tooth gear drives an optical pinion; every click travels a gold I²C bus to the DSP and on to both buds. Twist, tap, double-tap or hold the crown below."
          aside={
            <ApertureButton
              accent={cw.accentHex}
              onClick={() => {
                onFocus3DDial();
                document.getElementById('hero-studio')?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              View crown in 3D
            </ApertureButton>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Dial simulator */}
          <div className="lg:col-span-6 flex flex-col items-center">
            <div className="w-full flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.3em] text-white/35 mb-8">
              <span>Encoder · 36 Step Optical</span>
              <span className="text-white/80 text-[11px] tracking-[0.2em]">
                {bindings.rotate === 'volume' ? `Vol ${volume}%` : `Bass ${ultraBass}/5`}
              </span>
            </div>

            <div className="relative w-80 h-80 sm:w-[22rem] sm:h-[22rem] flex items-center justify-center select-none">
              {/* Vernier tick scale */}
              {Array.from({ length: TICK_COUNT }).map((_, i) => {
                const norm = i / (TICK_COUNT - 1);
                const angleDeg = -225 + norm * 270;
                const lit = norm * 100 <= activeMetricPct + 0.5;
                const major = i % 5 === 0;
                return (
                  <span
                    key={i}
                    className="absolute left-1/2 top-1/2 origin-left transition-colors duration-100"
                    style={{
                      width: major ? 14 : 8,
                      height: 1,
                      transform: `rotate(${angleDeg}deg) translateX(${major ? 150 : 156}px)`,
                      backgroundColor: lit ? cw.accentHex : 'rgba(255,255,255,0.16)',
                      boxShadow: lit && major ? `0 0 8px ${cw.accentHex}` : 'none',
                    }}
                  />
                );
              })}

              {/* Hairline housing ring */}
              <div className="absolute w-64 h-64 sm:w-72 sm:h-72 rounded-full border border-white/[0.08]" />

              {/* Crown */}
              <div
                ref={wheelRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                style={{
                  transform: `scale(${isPressed ? 0.965 : 1}) rotate(${visualRotationDeg}deg)`,
                  background:
                    'conic-gradient(from 20deg, #b9bec8, #f2f4f8, #8f96a3, #e4e7ec, #9aa1ad, #f5f6f9, #b9bec8)',
                  boxShadow:
                    '0 30px 60px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.7), inset 0 -2px 6px rgba(0,0,0,0.35)',
                }}
                className="relative w-52 h-52 sm:w-56 sm:h-56 rounded-full cursor-grab active:cursor-grabbing transition-transform duration-75 flex items-center justify-center"
              >
                {/* Micro-flutes */}
                <div
                  className="absolute inset-0 rounded-full"
                  style={{
                    background:
                      'repeating-conic-gradient(rgba(0,0,0,0.22) 0deg 1.4deg, transparent 1.4deg 4.28deg)',
                    WebkitMask:
                      'radial-gradient(circle, transparent 66%, #000 67%)',
                    mask: 'radial-gradient(circle, transparent 66%, #000 67%)',
                  }}
                />
                {/* Recessed face */}
                <div
                  className="w-[64%] h-[64%] rounded-full flex items-center justify-center"
                  style={{
                    background: 'radial-gradient(circle at 35% 30%, #2a2e36, #12141a 70%)',
                    boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.7)',
                  }}
                >
                  <div className="w-[38%] h-[38%] rounded-full border border-white/10" />
                </div>
                {/* Calibration needle */}
                <span
                  className="absolute top-[10%] left-1/2 -translate-x-1/2 w-[2px] h-[16%]"
                  style={{ backgroundColor: cw.accentHex, boxShadow: `0 0 10px ${cw.accentHex}` }}
                />
              </div>
            </div>

            <div className="mt-10 w-full flex items-center gap-4">
              <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-white/30 shrink-0">
                Last event
              </span>
              <span className="flex-1 h-px bg-white/10" />
              <span
                className="font-mono text-[10px] uppercase tracking-[0.22em] text-right"
                style={{ color: cw.accentHex }}
              >
                {lastDialEvent}
              </span>
            </div>
            <div className="mt-3 w-full font-mono text-[9px] uppercase tracking-[0.25em] text-white/25">
              Drag around the crown to twist · tap · double-tap · hold
            </div>
          </div>

          {/* Gesture mapping */}
          <div className="lg:col-span-6 space-y-6">
            <Frame label="Gesture 01 — Twist" meta="Live on 3D model">
              <LedgerOption
                index="A"
                accent={cw.accentHex}
                active={bindings.rotate === 'volume'}
                onClick={() => onUpdateBindings({ ...bindings, rotate: 'volume' })}
                label="Master volume"
                meta="0 – 100%"
              />
              <LedgerOption
                index="B"
                accent={cw.accentHex}
                active={bindings.rotate === 'bass'}
                onClick={() => onUpdateBindings({ ...bindings, rotate: 'bass' })}
                label="Ultra Bass gain"
                meta="0 – 5"
              />
            </Frame>

            <Frame label="Gesture 02 — Single press">
              <LedgerOption
                index="A"
                accent={cw.accentHex}
                active={bindings.singlePress === 'playPause'}
                onClick={() => onUpdateBindings({ ...bindings, singlePress: 'playPause' })}
                label="Play / pause"
                meta={isPlayingAudio ? 'Playing' : 'Paused'}
              />
              <LedgerOption
                index="B"
                accent={cw.accentHex}
                active={bindings.singlePress === 'anc'}
                onClick={() => onUpdateBindings({ ...bindings, singlePress: 'anc' })}
                label="Cycle noise control"
                meta={ancMode}
              />
            </Frame>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <Frame label="03 — Double press">
                <LedgerOption
                  accent={cw.accentHex}
                  active={bindings.doublePress === 'nextTrack'}
                  onClick={() => onUpdateBindings({ ...bindings, doublePress: 'nextTrack' })}
                  label="Skip track"
                />
                <LedgerOption
                  accent={cw.accentHex}
                  active={bindings.doublePress === 'spatial'}
                  onClick={() => onUpdateBindings({ ...bindings, doublePress: 'spatial' })}
                  label="Shift spatial stage"
                />
              </Frame>
              <Frame label="04 — Hold 550ms">
                <LedgerOption
                  accent={cw.accentHex}
                  active={bindings.longPress === 'anc'}
                  onClick={() => onUpdateBindings({ ...bindings, longPress: 'anc' })}
                  label="Cycle hybrid ANC"
                />
                <LedgerOption
                  accent={cw.accentHex}
                  active={bindings.longPress === 'voiceAssistant'}
                  onClick={() => onUpdateBindings({ ...bindings, longPress: 'voiceAssistant' })}
                  label="Voice assistant"
                />
              </Frame>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-white/30 mr-2">
                Trigger
              </span>
              <ApertureButton accent={cw.accentHex} onClick={() => onDialPress('single')}>
                1× Click
              </ApertureButton>
              <ApertureButton accent={cw.accentHex} onClick={() => onDialPress('double')}>
                2× Click
              </ApertureButton>
              <ApertureButton accent={cw.accentHex} onClick={() => onDialPress('hold')}>
                Hold
              </ApertureButton>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
