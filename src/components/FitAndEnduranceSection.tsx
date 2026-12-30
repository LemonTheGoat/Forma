import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { soundEngine } from '../audio/SoundEngine';
import { COLORWAYS, ColorwayId, EarTipSize } from '../types/product';
import {
  ApertureButton,
  Frame,
  LedgerOption,
  Readout,
  SectionHeading,
} from './Editorial';

interface FitAndEnduranceSectionProps {
  colorwayId: ColorwayId;
  tipSize: EarTipSize;
  onSelectTipSize: (size: EarTipSize) => void;
}

const TIP_SPECS: Record<
  EarTipSize,
  { diameterMm: string; sealScore: string; canalNote: string; index: string }
> = {
  S: {
    index: 'I',
    diameterMm: '10.6 mm',
    sealScore: '98.9%',
    canalNote: 'Compact profile for narrow ear canals and zero tragus pressure.',
  },
  M: {
    index: 'II',
    diameterMm: '12.1 mm',
    sealScore: '99.6%',
    canalNote: 'Pre-mounted reference acoustic seal across 20 Hz – 40 kHz.',
  },
  L: {
    index: 'III',
    diameterMm: '13.7 mm',
    sealScore: '99.4%',
    canalNote: 'Maximum sub-bass chamber lock for deeper concha geometry.',
  },
};

export const FitAndEnduranceSection: React.FC<FitAndEnduranceSectionProps> = ({
  colorwayId,
  tipSize,
  onSelectTipSize,
}) => {
  const cw = COLORWAYS[colorwayId];

  const [testingSeal, setTestingSeal] = useState(false);
  const [sealVerified, setSealVerified] = useState(true);

  const [hoursPerDay, setHoursPerDay] = useState(3.5);
  const [useAnc, setUseAnc] = useState(true);
  const [useLdac, setUseLdac] = useState(false);
  const [quickChargeMins, setQuickChargeMins] = useState(10);

  const [openSpecIdx, setOpenSpecIdx] = useState<number | null>(0);
  const [metricUnits, setMetricUnits] = useState(true);

  const runSealSweep = () => {
    setTestingSeal(true);
    setSealVerified(false);
    soundEngine.playSealSweep(tipSize);
    window.setTimeout(() => {
      setTestingSeal(false);
      setSealVerified(true);
    }, 650);
  };

  const baseBudHrs = useAnc ? 6.5 : 11.0;
  const baseCaseHrs = useAnc ? 26.0 : 43.0;
  const ldacFactor = useLdac ? 0.78 : 1.0;

  const budHours = +(baseBudHrs * ldacFactor).toFixed(1);
  const totalCaseHours = +(baseCaseHrs * ldacFactor).toFixed(1);
  const daysBetweenCharges = +(totalCaseHours / hoursPerDay).toFixed(1);

  const chargeRatio = Math.min(1, Math.pow(quickChargeMins / 60, 0.62));
  const quickChargeUnlockedHrs = +(totalCaseHours * chargeRatio * 0.42).toFixed(1);

  const specGroups = [
    {
      index: 'I',
      title: 'Axial Dual-Driver Architecture',
      rows: [
        ['Low-Frequency Driver', '11 mm PVD Titanium Axial Woofer · N52 Dual Magnet'],
        ['High-Frequency Driver', '6 mm Ultra-Low-Mass Micro-Planar Magnetic Tweeter'],
        ['Ear-Tip Isolation', 'High-Density Matte Medical Elastomer (−19 dB Passive)'],
        ['Digital Correction', 'Dirac Opteo™ Impulse Alignment · Ultra Bass 2.0'],
      ],
    },
    {
      index: 'II',
      title: 'Hybrid ANC & Encoder Bus',
      rows: [
        ['Active Cancellation', 'Up to 50 dB Depth · 5,000 Hz Ultra-Wide Bandwidth'],
        ['Beamforming Array', '6 HD Mics (3 / channel) · Laser-Slotted Wind Ducts'],
        ['Mechanical Interface', '84-Flute CNC Titanium Crown · 36T→18T Optical Pinion · Gold I²C Bus'],
      ],
    },
    {
      index: 'III',
      title: 'Dimensions, Mass & Sealing',
      rows: [
        [
          'Earbud Envelope',
          metricUnits
            ? '20.5 × 18.5 × 19.0 mm · 5.4 g per channel'
            : '0.81 × 0.73 × 0.75 in · 0.19 oz per channel',
        ],
        [
          'Optical Capsule',
          metricUnits
            ? '68.0 × 38.4 × 24.0 mm · 39.0 g capsule / 49.8 g total'
            : '2.68 × 1.51 × 0.94 in · 1.38 oz capsule / 1.76 oz total',
        ],
        ['Ingress Rating', 'IP55 Dust, Sweat & Water Protection (Earbuds)'],
      ],
    },
    {
      index: 'IV',
      title: 'Radio, Codecs & Latency',
      rows: [
        ['Radio Transport', 'Bluetooth 5.4 · Simultaneous Dual-Host Multipoint'],
        ['Codec Stack', 'LDAC™ (990 kbps · 24-bit / 96 kHz), AAC, SBC'],
        ['End-to-End Latency', '< 85 ms Low-Lag Mode · Fast Pair / Swift Pair'],
      ],
    },
  ];

  return (
    <section
      id="fit-endurance"
      className="relative py-32 bg-[#0C0D10] bg-dot-matrix overflow-hidden"
    >
      <div className="editorial-hairline-center absolute top-0 inset-x-0" />
      <div className="max-w-[1760px] mx-auto px-5 sm:px-10 xl:px-16 space-y-20">
        <SectionHeading
          index="IV"
          label="Ergonomics & Power Telemetry"
          title="5.4 grams in the ear."
          emphasis="Forty-three hours in reserve."
          accent={cw.accentHex}
          description="Select a medical-silicone flange below — the 3D ear tips resize live in the studio above — or calibrate daily listening endurance across the 460 mAh capsule."
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left 5 Cols: Ear-Tip Acoustic Fit */}
          <Frame
            className="lg:col-span-5 flex flex-col justify-between"
            label="Canal Seal Calibration"
            meta={
              <span style={{ color: sealVerified ? cw.accentHex : 'rgba(255,255,255,0.45)' }}>
                {testingSeal
                  ? 'Sweeping 140 Hz – 1.3 kHz'
                  : `${TIP_SPECS[tipSize].sealScore} Airtight`}
              </span>
            }
          >
            <div>
              {/* Architectural Concentric Caliper Visual + Ledger */}
              <div className="grid grid-cols-3 border-t border-white/[0.08] mb-6">
                {(['S', 'M', 'L'] as EarTipSize[]).map((sz) => {
                  const active = tipSize === sz;
                  const spec = TIP_SPECS[sz];
                  const gaugePx = sz === 'S' ? 22 : sz === 'M' ? 30 : 38;
                  return (
                    <button
                      key={sz}
                      onClick={() => {
                        onSelectTipSize(sz);
                        soundEngine.playTouchDimple();
                      }}
                      className="group relative flex flex-col items-start pt-5 pb-4 pr-3 text-left border-b border-white/[0.08]"
                    >
                      <span
                        className="absolute top-[-1px] left-0 h-px transition-all duration-500"
                        style={{
                          width: active ? '100%' : '0%',
                          backgroundColor: cw.accentHex,
                        }}
                      />
                      <div className="h-12 flex items-center mb-3">
                        <span
                          className="block rotate-45 transition-all duration-300"
                          style={{
                            width: gaugePx * 0.72,
                            height: gaugePx * 0.72,
                            border: `1px solid ${
                              active ? cw.accentHex : 'rgba(255,255,255,0.28)'
                            }`,
                            backgroundColor: active
                              ? `rgba(${cw.accentRgb}, 0.18)`
                              : 'transparent',
                          }}
                        />
                      </div>
                      <span className="font-mono text-[9px] tracking-[0.25em] text-white/30">
                        {spec.index}
                      </span>
                      <span
                        className={`mt-1 text-lg font-light tracking-[-0.02em] transition-colors ${
                          active ? 'text-white' : 'text-white/45 group-hover:text-white/80'
                        }`}
                      >
                        Size {sz}
                      </span>
                      <span className="font-mono text-[10px] tracking-[0.18em] text-white/35 mt-0.5">
                        {spec.diameterMm}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="border-l border-white/15 pl-4 py-1">
                <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-white/35 block">
                  Acoustic Profile · {tipSize}
                </span>
                <p className="text-sm text-white/60 font-light leading-relaxed mt-2">
                  {TIP_SPECS[tipSize].canalNote}
                </p>
              </div>
            </div>

            <div className="mt-8 pt-5 border-t border-white/[0.08] flex items-center justify-between gap-4">
              <span className="font-mono text-[9px] uppercase tracking-[0.28em] text-white/30">
                3-Tone Canal Sweep
              </span>
              <ApertureButton
                accent={cw.accentHex}
                onClick={runSealSweep}
                disabled={testingSeal}
              >
                {testingSeal ? 'Calibrating…' : 'Run Seal Test'}
              </ApertureButton>
            </div>
          </Frame>

          {/* Right 7 Cols: 43h Endurance Telemetry */}
          <Frame
            className="lg:col-span-7 flex flex-col justify-between"
            label="460 mAh Capsule + 70 mAh Coin-Stack Telemetry"
            meta="10 min USB-C = 7 hrs"
          >
            <div>
              <div className="grid grid-cols-3 gap-6 pb-8 border-b border-white/[0.08]">
                <Readout label="Single Bud" value={`${budHours}h`} />
                <Readout
                  label="With Capsule"
                  value={`${totalCaseHours}h`}
                  color={cw.accentHex}
                />
                <Readout label="Charge Interval" value={`${daysBetweenCharges}d`} />
              </div>

              {/* 32-Blade Architectural Hairline Charge Bar */}
              <div className="my-7 flex items-center gap-1.5">
                {Array.from({ length: 32 }).map((_, i) => {
                  const pct = (i + 1) / 32;
                  const active = pct <= totalCaseHours / 43 + 0.02;
                  return (
                    <div
                      key={i}
                      className="flex-1 h-4 transition-colors duration-300"
                      style={{
                        backgroundColor: active
                          ? cw.accentHex
                          : 'rgba(255,255,255,0.07)',
                      }}
                    />
                  );
                })}
              </div>

              <div className="space-y-6">
                <div>
                  <div className="flex justify-between font-mono text-[10px] uppercase tracking-[0.26em] mb-2.5">
                    <span className="text-white/40">Daily Listening Window</span>
                    <span className="text-white tabular-nums">{hoursPerDay} hrs / day</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={0.5}
                    value={hoursPerDay}
                    onChange={(e) => setHoursPerDay(Number(e.target.value))}
                    className="industrial-slider w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-mono text-[10px] uppercase tracking-[0.26em] mb-2.5">
                    <span className="text-white/40">
                      USB-C Warp Charge · {quickChargeMins} min
                    </span>
                    <span style={{ color: cw.accentHex }} className="tabular-nums">
                      +{quickChargeUnlockedHrs} hrs recovered
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={60}
                    step={5}
                    value={quickChargeMins}
                    onChange={(e) => setQuickChargeMins(Number(e.target.value))}
                    className="industrial-slider w-full"
                  />
                </div>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 sm:gap-6">
              <LedgerOption
                index="A"
                accent={cw.accentHex}
                active={useAnc}
                onClick={() => setUseAnc(!useAnc)}
                label="50 dB Hybrid ANC"
                meta={useAnc ? 'Enabled' : 'Bypassed'}
              />
              <LedgerOption
                index="B"
                accent={cw.accentHex}
                active={useLdac}
                onClick={() => setUseLdac(!useLdac)}
                label="LDAC 990 kbps Hi-Res"
                meta={useLdac ? '24-bit' : 'AAC'}
              />
            </div>
          </Frame>
        </div>

        {/* Open Architectural Specification Ledger */}
        <Frame
          label="Specification Ledger // Rev 04"
          meta={
            <button
              onClick={() => setMetricUnits(!metricUnits)}
              className="hover:text-white transition-colors uppercase"
            >
              Units: {metricUnits ? 'Metric (mm · g)' : 'Imperial (in · oz)'}
            </button>
          }
        >
          <div className="divide-y divide-white/[0.08] border-t border-white/[0.08]">
            {specGroups.map((group, idx) => {
              const isOpen = openSpecIdx === idx;
              return (
                <div key={group.title} className="py-5">
                  <button
                    onClick={() => setOpenSpecIdx(isOpen ? null : idx)}
                    className="w-full flex items-baseline justify-between gap-4 text-left group"
                  >
                    <span className="flex items-baseline gap-4">
                      <span
                        className="font-mono text-[10px] tracking-[0.25em]"
                        style={{
                          color: isOpen ? cw.accentHex : 'rgba(255,255,255,0.28)',
                        }}
                      >
                        {group.index}
                      </span>
                      <span className="text-lg sm:text-xl font-light tracking-[-0.02em] text-white group-hover:text-white/80 transition-colors">
                        {group.title}
                      </span>
                    </span>
                    <span className="font-mono text-xs text-white/40">
                      {isOpen ? '—' : '+'}
                    </span>
                  </button>

                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-4 pl-7"
                    >
                      {group.rows.map(([label, val]) => (
                        <div
                          key={label}
                          className="border-l border-white/10 pl-4 py-0.5"
                        >
                          <span className="font-mono text-[9px] uppercase tracking-[0.28em] text-white/35 block">
                            {label}
                          </span>
                          <span className="text-sm text-white/85 font-light mt-1 block">
                            {val}
                          </span>
                        </div>
                      ))}
                    </motion.div>
                  )}
                </div>
              );
            })}
          </div>
        </Frame>
      </div>
    </section>
  );
};
