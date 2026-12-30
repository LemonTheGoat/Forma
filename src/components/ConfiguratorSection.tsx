import React from 'react';
import { COLORWAYS, ColorwayId, EarTipSize } from '../types/product';
import {
  ApertureButton,
  Diamond,
  Frame,
  LedgerOption,
  SectionHeading,
} from './Editorial';

interface ConfiguratorSectionProps {
  colorwayId: ColorwayId;
  tipSize: EarTipSize;
  includeLanyard: boolean;
  engraving: string;
  onSelectColorway: (id: ColorwayId) => void;
  onSelectTipSize: (size: EarTipSize) => void;
  onToggleLanyard: () => void;
  onChangeEngraving: (text: string) => void;
  onAddToCart: () => void;
  onPreviewIn3D: () => void;
}

export const ConfiguratorSection: React.FC<ConfiguratorSectionProps> = ({
  colorwayId,
  tipSize,
  includeLanyard,
  engraving,
  onSelectColorway,
  onSelectTipSize,
  onToggleLanyard,
  onChangeEngraving,
  onAddToCart,
  onPreviewIn3D,
}) => {
  const cw = COLORWAYS[colorwayId];
  const basePrice = 69;
  const totalPrice = basePrice + (includeLanyard ? 12 : 0);

  return (
    <section id="configurator" className="relative py-32 bg-[#0A0B0E]">
      <div className="editorial-hairline-center absolute top-0 inset-x-0" />
      <div className="max-w-[1760px] mx-auto px-5 sm:px-10 xl:px-16">
        <SectionHeading
          index="V"
          label="Bespoke Studio Commission"
          title="Configure your"
          emphasis="object."
          accent={cw.accentHex}
          description="Every change updates the 3D hardware sculpture in real time — from optical polycarbonate attenuation and laser lid typography to the corner lanyard anchor."
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left 5 Cols: Open Commission Dossier */}
          <Frame
            className="lg:col-span-5 lg:sticky lg:top-24"
            label="Commission Dossier"
            meta={cw.code}
          >
            <div className="flex items-start justify-between gap-4 pb-6 border-b border-white/[0.08]">
              <div>
                <h3 className="text-2xl sm:text-3xl font-light tracking-[-0.03em] text-white">
                  FORMA <em className="font-serif italic">Solo Pro 02</em>
                </h3>
                <p className="text-xs text-white/45 font-light mt-2 leading-relaxed max-w-sm">
                  {cw.tagline}
                </p>
              </div>
              <div className="pt-1 pr-1 shrink-0">
                <Diamond color={cw.shellHex} size={16} active />
              </div>
            </div>

            <div className="py-6 space-y-3.5 border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-[0.24em]">
              <div className="flex justify-between gap-4">
                <span className="text-white/35">Finish</span>
                <span className="text-white text-right">{cw.name}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-white/35">Pre-Mounted Flange</span>
                <span className="text-white">Size {tipSize} (+ S/M/L Set)</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-white/35">Paracord Loop</span>
                <span className="text-white">
                  {includeLanyard ? 'Included (+$12)' : 'None'}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-white/35">Lid Laser Etch</span>
                <span style={{ color: cw.accentHex }}>
                  {engraving.trim()
                    ? `// ${engraving.trim().toUpperCase()} //`
                    : 'Standard'}
                </span>
              </div>
            </div>

            <div className="pt-5">
              <button
                onClick={() => {
                  onPreviewIn3D();
                  document
                    .getElementById('hero-studio')
                    ?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/45 hover:text-white transition-colors"
              >
                Inspect closed capsule in 3D ↑
              </button>
            </div>

            <div className="mt-8 pt-6 border-t border-white/[0.08] flex flex-wrap items-end justify-between gap-6">
              <div>
                <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-white/35 block">
                  Direct Studio Dispatch
                </span>
                <span className="mt-1 block text-4xl sm:text-5xl font-light tracking-[-0.04em] text-white tabular-nums">
                  ${totalPrice}
                </span>
                <span className="mt-1.5 block font-mono text-[9px] uppercase tracking-[0.26em] text-white/40">
                  In Stock · Calibrated to Order
                </span>
              </div>

              <ApertureButton primary accent={cw.accentHex} onClick={onAddToCart}>
                <span>Reserve Build</span>
                <span>→</span>
              </ApertureButton>
            </div>
          </Frame>

          {/* Right 7 Cols: Configuration Steps */}
          <div className="lg:col-span-7 space-y-8">
            {/* Step 01: Colorway */}
            <Frame label="01 — Optical Shell & Satin Chassis">
              <div className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8">
                {(Object.keys(COLORWAYS) as ColorwayId[]).map((id, idx) => {
                  const item = COLORWAYS[id];
                  const active = id === colorwayId;
                  return (
                    <LedgerOption
                      key={id}
                      index={['I', 'II', 'III', 'IV'][idx]}
                      accent={cw.accentHex}
                      active={active}
                      onClick={() => onSelectColorway(id)}
                      label={
                        <span className="inline-flex items-center gap-3">
                          <Diamond color={item.shellHex} size={8} active={active} />
                          <span>{item.name}</span>
                        </span>
                      }
                      meta={item.code.replace('CLR // ', '')}
                    />
                  );
                })}
              </div>
            </Frame>

            {/* Step 02: Laser Engraving */}
            <Frame
              label="02 — Optical Lid Laser Monogram"
              meta={`${engraving.length} / 12`}
            >
              <p className="text-sm text-white/45 font-light mb-5">
                Etched directly onto the upper optical polycarbonate window in
                wide-tracked technical monospace — rendered live on the 3D capsule.
              </p>
              <div className="flex items-center gap-4 border-b border-white/20 focus-within:border-white/70 transition-colors pb-2.5">
                <span
                  className="font-mono text-[10px] tracking-[0.2em]"
                  style={{ color: cw.accentHex }}
                >
                  //
                </span>
                <input
                  type="text"
                  maxLength={12}
                  value={engraving}
                  onChange={(e) => onChangeEngraving(e.target.value)}
                  placeholder="ENTER CALLSIGN OR INITIALS"
                  className="flex-1 bg-transparent font-mono text-sm uppercase tracking-[0.28em] text-white placeholder:text-white/20 focus:outline-none"
                />
                {engraving && (
                  <button
                    onClick={() => onChangeEngraving('')}
                    className="font-mono text-[9px] uppercase tracking-[0.3em] text-white/40 hover:text-white transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>
            </Frame>

            {/* Step 03 & 04 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
              <Frame label="03 — Corner Paracord Anchor" meta="+$12">
                <p className="text-sm text-white/45 font-light mb-6 leading-relaxed">
                  Braided acoustic-grade cord anchored to the rear-left CNC eyelet,
                  clear of the rotary crown slot.
                </p>
                <LedgerOption
                  accent={cw.accentHex}
                  active={includeLanyard}
                  onClick={onToggleLanyard}
                  label={includeLanyard ? 'Attached to 3D capsule' : 'Add braided loop'}
                  meta={includeLanyard ? 'Active' : 'Optional'}
                />
              </Frame>

              <Frame label="04 — Factory Silicone Flange">
                <p className="text-sm text-white/45 font-light mb-4 leading-relaxed">
                  All three pairs ship in the box; select which flange arrives
                  mounted on the titanium nozzles.
                </p>
                <div>
                  {(['S', 'M', 'L'] as EarTipSize[]).map((sz, i) => (
                    <LedgerOption
                      key={sz}
                      index={['I', 'II', 'III'][i]}
                      accent={cw.accentHex}
                      active={tipSize === sz}
                      onClick={() => onSelectTipSize(sz)}
                      label={`Size ${sz}`}
                      meta={sz === 'S' ? '10.6 mm' : sz === 'M' ? '12.1 mm' : '13.7 mm'}
                    />
                  ))}
                </div>
              </Frame>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
