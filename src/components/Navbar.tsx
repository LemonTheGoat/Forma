import React from 'react';
import { COLORWAYS, ColorwayId } from '../types/product';
import { Diamond } from './Editorial';

interface NavbarProps {
  colorwayId: ColorwayId;
  isPlayingAudio: boolean;
  cartCount: number;
  cartSubtotal: number;
  onToggleAudio: () => void;
  onOpenCart: () => void;
  onSelectColorway: (id: ColorwayId) => void;
  onOpenLogoIntro: () => void;
}

const LINKS = [
  { href: '#hero-studio', index: 'I', label: 'Studio' },
  { href: '#smart-dial-os', index: 'II', label: 'Crown' },
  { href: '#acoustic-lab', index: 'III', label: 'Acoustics' },
  { href: '#fit-endurance', index: 'IV', label: 'Fit & Power' },
  { href: '#configurator', index: 'V', label: 'Configure' },
];

export const FormaMark: React.FC<{ color: string; className?: string }> = ({
  color,
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    {/* Playful 45°-slanted cyber-keycap spine with soft rounded fillets */}
    <path
      d="M4.6 5.4 L6.1 3.7 Q6.4 3.5 6.8 3.5 L8.0 3.5 Q8.5 3.5 8.5 4.0 L8.5 20.0 Q8.5 20.5 8.0 20.5 L6.6 20.5 Q6.2 20.5 5.9 20.2 L4.6 18.8 Q4.4 18.5 4.4 18.1 L4.4 6.0 Q4.4 5.6 4.6 5.4 Z"
      fill="#EEF2FA"
    />
    {/* Swept cyber-pop top bar */}
    <path
      d="M10.2 3.5 L19.4 3.5 Q20.1 3.5 19.7 4.1 L17.9 6.5 Q17.6 6.8 17.2 6.8 L10.2 6.8 Q9.7 6.8 9.7 6.3 L9.7 4.0 Q9.7 3.5 10.2 3.5 Z"
      fill={color}
    />
    {/* Tactile angled mid keycap bar */}
    <path
      d="M10.2 9.8 L15.1 9.8 Q15.5 9.8 15.8 10.1 L16.7 11.0 Q17.0 11.3 16.7 11.6 L15.8 12.5 Q15.5 12.8 15.1 12.8 L10.2 12.8 Q9.7 12.8 9.7 12.3 L9.7 10.3 Q9.7 9.8 10.2 9.8 Z"
      fill="#EEF2FA"
    />
    {/* Playful holo-ringed bass orb */}
    <circle cx="16.3" cy="17.5" r="2.1" fill={color} />
    <circle cx="16.3" cy="17.5" r="3.0" fill="none" stroke={color} strokeOpacity="0.45" strokeWidth="0.9" />
  </svg>
);

export const Navbar: React.FC<NavbarProps> = ({
  colorwayId,
  isPlayingAudio,
  cartCount,
  cartSubtotal,
  onToggleAudio,
  onOpenCart,
  onSelectColorway,
  onOpenLogoIntro,
}) => {
  const cw = COLORWAYS[colorwayId];

  return (
    <header className="fixed top-0 inset-x-0 z-40 bg-[#0A0B0E]/80 backdrop-blur-xl">
      <div className="max-w-[1760px] mx-auto px-5 sm:px-10 xl:px-16 h-16 flex items-center justify-between gap-6">
        {/* Brand */}
        <button
          onClick={onOpenLogoIntro}
          title="Return to the sculpture"
          className="group flex items-center gap-4 text-left whitespace-nowrap shrink-0"
        >
          <FormaMark
            color={cw.accentHex}
            className="w-6 h-6 transition-transform duration-500 group-hover:rotate-[-8deg]"
          />
          <span className="flex flex-col leading-none">
            <span className="font-mono text-[12px] tracking-[0.5em] text-white/90">FORMA</span>
            <span className="mt-1.5 font-mono text-[9px] tracking-[0.34em] uppercase text-white/30 hidden sm:block">
              Acoustic Objects · 02
            </span>
          </span>
        </button>

        {/* Navigation */}
        <nav className="hidden lg:flex items-center gap-7 xl:gap-10 whitespace-nowrap">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="group relative flex items-baseline gap-2 py-2"
            >
              <span className="font-mono text-[9px] tracking-[0.2em] text-white/25 group-hover:text-[color:var(--accent)] transition-colors">
                {l.index}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/50 group-hover:text-white transition-colors">
                {l.label}
              </span>
              <span className="absolute bottom-0 left-0 right-0 h-px origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-500 bg-gradient-to-r from-transparent via-[color:var(--accent)] to-transparent" />
            </a>
          ))}
        </nav>

        {/* Right controls */}
        <div className="flex items-center gap-5 sm:gap-7">
          <div className="hidden sm:flex items-center gap-3.5">
            {(Object.keys(COLORWAYS) as ColorwayId[]).map((id) => (
              <button
                key={id}
                onClick={() => onSelectColorway(id)}
                title={COLORWAYS[id].name}
                className="p-1"
              >
                <Diamond color={COLORWAYS[id].shellHex} size={8} active={id === colorwayId} />
              </button>
            ))}
          </div>

          <span className="hidden sm:block w-px h-5 bg-white/10" />

          <button
            onClick={onToggleAudio}
            className="group flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.3em] whitespace-nowrap"
          >
            <span className="flex items-end gap-[2px] h-3">
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`w-[2px] ${isPlayingAudio ? 'animate-eq-bar' : ''}`}
                  style={{
                    height: isPlayingAudio ? [9, 12, 7, 10][i] : 3,
                    backgroundColor: isPlayingAudio ? cw.accentHex : 'rgba(255,255,255,0.35)',
                    animationDelay: `${i * 110}ms`,
                  }}
                />
              ))}
            </span>
            <span
              className={`hidden md:inline transition-colors ${
                isPlayingAudio ? 'text-white' : 'text-white/45 group-hover:text-white/80'
              }`}
            >
              {isPlayingAudio ? 'Audio Live' : 'Test Audio'}
            </span>
          </button>

          <button
            onClick={onOpenCart}
            className="chamfer-sm flex items-center gap-3 px-4 py-2 font-mono text-[10px] uppercase tracking-[0.28em] text-white whitespace-nowrap transition-[filter] hover:brightness-110"
            style={{ backgroundColor: cw.accentHex }}
          >
            <span>Bag</span>
            <span className="w-px h-3 bg-white/40" />
            <span className="tabular-nums">
              {cartCount > 0 ? `${String(cartCount).padStart(2, '0')} · $${cartSubtotal}` : '00'}
            </span>
          </button>
        </div>
      </div>
      <div className="editorial-hairline-center" />
    </header>
  );
};
