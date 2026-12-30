import React from 'react';
import { motion } from 'framer-motion';

/**
 * Shared editorial primitives — the visual grammar of the intro sculpture:
 * hairlines, L-bracket corner ticks, roman indices, wide-tracked mono, zero rounded boxes.
 */

export const CornerTicks: React.FC<{
  size?: number;
  color?: string;
  className?: string;
}> = ({ size = 10, color = 'rgba(255,255,255,0.28)', className = '' }) => {
  const s: React.CSSProperties = { width: size, height: size, borderColor: color };
  const base = `pointer-events-none absolute transition-all duration-300 ${className}`;
  return (
    <>
      <span aria-hidden className={`${base} top-0 left-0 border-t border-l`} style={s} />
      <span aria-hidden className={`${base} top-0 right-0 border-t border-r`} style={s} />
      <span aria-hidden className={`${base} bottom-0 left-0 border-b border-l`} style={s} />
      <span aria-hidden className={`${base} bottom-0 right-0 border-b border-r`} style={s} />
    </>
  );
};

export const Kicker: React.FC<{ index: string; label: string; accent: string }> = ({
  index,
  label,
  accent,
}) => (
  <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.38em] text-white/40">
    <span style={{ color: accent }}>{index}</span>
    <span className="h-px w-8 bg-white/20" />
    <span>{label}</span>
  </div>
);

export const SectionHeading: React.FC<{
  index: string;
  label: string;
  title: string;
  emphasis: string;
  description?: React.ReactNode;
  accent: string;
  aside?: React.ReactNode;
}> = ({ index, label, title, emphasis, description, accent, aside }) => (
  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-16">
    <div className="max-w-3xl">
      <Kicker index={index} label={label} accent={accent} />
      <h2 className="mt-6 text-4xl sm:text-6xl font-light tracking-[-0.035em] leading-[0.98] text-white">
        {title}{' '}
        <em className="font-serif italic font-normal tracking-[-0.01em]" style={{ color: accent }}>
          {emphasis}
        </em>
      </h2>
      {description && (
        <p className="mt-6 text-white/50 max-w-xl text-[15px] leading-relaxed font-light">
          {description}
        </p>
      )}
    </div>
    {aside}
  </div>
);

/** Open frame: corner ticks + whisper-faint fill instead of a rounded card. */
export const Frame: React.FC<{
  children: React.ReactNode;
  className?: string;
  label?: string;
  meta?: React.ReactNode;
}> = ({ children, className = '', label, meta }) => (
  <div className={`relative p-6 sm:p-7 bg-white/[0.012] ${className}`}>
    <CornerTicks />
    {(label || meta) && (
      <div className="flex items-center justify-between gap-4 mb-5 font-mono text-[10px] uppercase tracking-[0.3em] text-white/40">
        <span>{label}</span>
        {meta && <span>{meta}</span>}
      </div>
    )}
    {children}
  </div>
);

/** Ledger row selector — hairline divided, accent blade on the left when active. */
export const LedgerOption: React.FC<{
  active: boolean;
  onClick: () => void;
  label: React.ReactNode;
  meta?: React.ReactNode;
  index?: string;
  accent: string;
}> = ({ active, onClick, label, meta, index, accent }) => (
  <button
    onClick={onClick}
    className="group relative w-full flex items-baseline justify-between gap-4 py-3 pl-4 pr-1 text-left border-b border-white/[0.08] transition-colors"
  >
    <span
      className="absolute left-0 top-2.5 bottom-2.5 transition-all duration-300"
      style={{
        width: active ? 2 : 1,
        backgroundColor: active ? accent : 'rgba(255,255,255,0.12)',
      }}
    />
    <span className="flex items-baseline gap-3">
      {index && (
        <span
          className="font-mono text-[9px] tracking-[0.2em]"
          style={{ color: active ? accent : 'rgba(255,255,255,0.25)' }}
        >
          {index}
        </span>
      )}
      <span
        className={`text-sm font-light transition-colors ${
          active ? 'text-white' : 'text-white/45 group-hover:text-white/80'
        }`}
      >
        {label}
      </span>
    </span>
    {meta && (
      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/35">
        {meta}
      </span>
    )}
  </button>
);

/** Roman-numeral tab strip with a single gliding 1px laser underline (mirrors intro modes). */
export function TabStrip<T extends string>({
  items,
  active,
  onSelect,
  accent,
  layoutId,
  className = '',
}: {
  items: { id: T; label: string; index: string }[];
  active: T;
  onSelect: (id: T) => void;
  accent: string;
  layoutId: string;
  className?: string;
}) {
  return (
    <nav className={`flex flex-wrap items-center gap-x-6 gap-y-2 ${className}`}>
      {items.map((m) => {
        const isActive = active === m.id;
        return (
          <button
            key={m.id}
            onClick={() => onSelect(m.id)}
            className="group relative py-2 flex items-baseline gap-2"
          >
            <span
              className="font-mono text-[9px] tracking-[0.2em] transition-colors"
              style={{ color: isActive ? accent : 'rgba(255,255,255,0.22)' }}
            >
              {m.index}
            </span>
            <span
              className={`font-mono text-[10px] uppercase tracking-[0.28em] transition-colors ${
                isActive ? 'text-white/90' : 'text-white/35 group-hover:text-white/70'
              }`}
            >
              {m.label}
            </span>
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                className="absolute bottom-0 inset-x-0 h-px"
                style={{
                  background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
                }}
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}

/** Aperture trigger: corner-tick hairline button; `primary` fills a chamfered accent plate. */
export const ApertureButton: React.FC<{
  children: React.ReactNode;
  onClick?: () => void;
  accent: string;
  primary?: boolean;
  disabled?: boolean;
  className?: string;
}> = ({ children, onClick, accent, primary, disabled, className = '' }) => {
  if (primary) {
    return (
      <button
        onClick={onClick}
        disabled={disabled}
        className={`chamfer-cut group relative inline-flex items-center justify-center gap-3 px-7 py-3.5 font-mono text-[11px] uppercase tracking-[0.32em] text-white transition-[filter,transform] duration-300 hover:brightness-110 active:scale-[0.98] disabled:opacity-50 ${className}`}
        style={{ backgroundColor: accent }}
      >
        {children}
      </button>
    );
  }
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`group relative inline-flex items-center justify-center gap-3 px-6 py-3 font-mono text-[10px] uppercase tracking-[0.3em] text-white/65 hover:text-white transition-colors duration-300 disabled:opacity-50 ${className}`}
    >
      <CornerTicks
        size={8}
        color="rgba(255,255,255,0.3)"
        className="group-hover:!w-3 group-hover:!h-3 group-hover:!border-white/70"
      />
      <span
        className="w-1.5 h-1.5 rotate-45 transition-transform duration-300 group-hover:scale-125"
        style={{ backgroundColor: accent }}
      />
      {children}
    </button>
  );
};

export const Readout: React.FC<{
  label: string;
  value: React.ReactNode;
  color?: string;
}> = ({ label, value, color }) => (
  <div className="border-l border-white/10 pl-4">
    <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-white/35 block">
      {label}
    </span>
    <span
      className="mt-2 block text-3xl sm:text-4xl font-light tracking-[-0.03em] tabular-nums"
      style={{ color: color ?? '#ffffff' }}
    >
      {value}
    </span>
  </div>
);

/** Small rotated-square swatch (diamond) — replaces round colour dots. */
export const Diamond: React.FC<{ color: string; size?: number; active?: boolean; ring?: string }> = ({
  color,
  size = 10,
  active,
  ring = '#ffffff',
}) => (
  <span
    className="inline-block rotate-45 transition-transform duration-300"
    style={{
      width: size,
      height: size,
      backgroundColor: color,
      outline: active ? `1px solid ${ring}` : '1px solid rgba(255,255,255,0.18)',
      outlineOffset: active ? 3 : 1,
    }}
  />
);
