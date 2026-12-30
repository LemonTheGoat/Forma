import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { soundEngine, SYNTH_TRACKS } from './audio/SoundEngine';
import { AcousticLabSection } from './components/AcousticLabSection';
import { CartDrawer } from './components/CartDrawer';
import { ConfiguratorSection } from './components/ConfiguratorSection';
import { EarbudsScene3D } from './components/EarbudsScene3D';
import {
  ApertureButton,
  CornerTicks,
  Diamond,
  Kicker,
  TabStrip,
} from './components/Editorial';
import { FitAndEnduranceSection } from './components/FitAndEnduranceSection';
import { IntroLogoSplash3D } from './components/IntroLogoSplash3D';
import { FormaMark, Navbar } from './components/Navbar';
import { SmartDialStudioSection } from './components/SmartDialStudioSection';
import {
  AncMode,
  CameraPreset,
  CartItem,
  COLORWAYS,
  ColorwayId,
  EarTipSize,
  EXPLODED_PARTS,
  SmartDialBindings,
} from './types/product';

type StudioStage = 'intro' | 'morphing' | 'studio';

export function App() {
  // Interactive 3D Brand Logo Intro Gate -> 3D Buds Assembly Morph -> Full-Bleed Studio
  const [studioStage, setStudioStage] = useState<StudioStage>('intro');

  // Master Product & 3D Studio State
  const [colorwayId, setColorwayId] = useState<ColorwayId>('orange');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('hero');
  const [caseOpen, setCaseOpen] = useState<boolean>(true);
  const [budsFloating, setBudsFloating] = useState<boolean>(true);
  const [explodeAmount, setExplodeAmount] = useState<number>(0);
  const [selectedPartId, setSelectedPartId] = useState<string>('woofer');
  const [showHotspots, setShowHotspots] = useState<boolean>(true);

  // Hardware Customizer State (live-linked to 3D rig!)
  const [tipSize, setTipSize] = useState<EarTipSize>('M');
  const [includeLanyard, setIncludeLanyard] = useState<boolean>(false);
  const [engraving, setEngraving] = useState<string>('');

  // Live Web Audio & Smart Dial Firmware State
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [trackIndex, setTrackIndex] = useState<number>(0);
  const [volume, setVolume] = useState<number>(76);
  const [ultraBass, setUltraBass] = useState<number>(3);
  const [ancMode, setAncMode] = useState<AncMode>('anc');
  const [dialBindings, setDialBindings] = useState<SmartDialBindings>({
    rotate: 'volume',
    singlePress: 'playPause',
    doublePress: 'nextTrack',
    longPress: 'anc',
  });
  const [lastDialEvent, setLastDialEvent] = useState<string>(
    'READY // SPIN OR CLICK 3D DIAL'
  );
  const [hudToast, setHudToast] = useState<string | null>(null);

  // Shopping Bag State
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [cartItems, setCartItems] = useState<CartItem[]>([
    {
      id: 'initial-orange',
      colorway: 'orange',
      tipSize: 'M',
      includeLanyard: true,
      engraving: 'FORMA 02',
      quantity: 1,
      unitPrice: 81,
    },
  ]);

  const cw = COLORWAYS[colorwayId];

  // Sync CSS custom accent properties whenever colorway changes
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', cw.accentHex);
    document.documentElement.style.setProperty('--accent-rgb', cw.accentRgb);
  }, [cw]);

  const triggerToast = (msg: string) => {
    setHudToast(msg);
    setLastDialEvent(msg);
  };

  useEffect(() => {
    if (!hudToast) return;
    const t = window.setTimeout(() => setHudToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [hudToast]);

  // --- Unified Hardware Actions ---
  const handleToggleAudio = () => {
    const playing = soundEngine.toggleMusic();
    setIsPlayingAudio(playing);
    triggerToast(
      playing
        ? `PLAYING // ${SYNTH_TRACKS[trackIndex].title}`
        : 'AUDIO PAUSED'
    );
  };

  const handleToggleCaseOpen = () => {
    if (caseOpen) {
      // Closing case docks buds cleanly first!
      setExplodeAmount(0);
      setBudsFloating(false);
      setCaseOpen(false);
      soundEngine.playCaseSnap(false);
      triggerToast('CASE LID // MAGNETIC LATCH CLOSED');
    } else {
      setCaseOpen(true);
      soundEngine.playCaseSnap(true);
      triggerToast('CASE LID // OPENED (PAIRING READY)');
    }
  };

  const handleToggleBudsFloating = () => {
    if (budsFloating) {
      setExplodeAmount(0);
      setBudsFloating(false);
      soundEngine.playBudDock(true);
      triggerToast('EARBUDS // DOCKED ON POGO FAST-CHARGE');
    } else {
      setCaseOpen(true);
      setBudsFloating(true);
      soundEngine.playBudDock(false);
      triggerToast('EARBUDS // UNDOCKED & ACTIVE');
    }
  };

  const handleCycleAnc = () => {
    const order: AncMode[] = ['anc', 'transparency', 'off'];
    const next = order[(order.indexOf(ancMode) + 1) % order.length];
    setAncMode(next);
    soundEngine.setAncMode(next);
    soundEngine.playDialClick('hold');
    const label =
      next === 'anc'
        ? '50dB HYBRID ANC ACTIVE'
        : next === 'transparency'
        ? 'TRANSPARENCY PASS-THROUGH'
        : 'ANC OFF (PASSIVE SEAL)';
    triggerToast(`ANC // ${label}`);
  };

  const handleDialRotate = (deltaSteps: number) => {
    if (dialBindings.rotate === 'volume') {
      setVolume((prev) => {
        const next = Math.max(0, Math.min(100, prev + deltaSteps * 3));
        soundEngine.setVolume(next / 100);
        soundEngine.playDialTick(deltaSteps, next);
        setLastDialEvent(`ROTATE // VOLUME ${next}%`);
        return next;
      });
    } else {
      setUltraBass((prev) => {
        const next = Math.max(0, Math.min(5, prev + (deltaSteps > 0 ? 1 : -1)));
        soundEngine.setUltraBass(next);
        soundEngine.playDialTick(deltaSteps, next * 20);
        setLastDialEvent(`ROTATE // ULTRA BASS LEVEL ${next}/5`);
        return next;
      });
    }
  };

  const handleDialPress = (kind: 'single' | 'double' | 'hold') => {
    if (kind === 'single') {
      if (dialBindings.singlePress === 'playPause') {
        soundEngine.playDialClick('single');
        handleToggleAudio();
      } else {
        handleCycleAnc();
      }
    } else if (kind === 'double') {
      if (dialBindings.doublePress === 'nextTrack') {
        const nextIdx = soundEngine.nextTrack();
        setTrackIndex(nextIdx);
        triggerToast(`2X CLICK // ${SYNTH_TRACKS[nextIdx].title}`);
      } else {
        soundEngine.playDialClick('double');
        const pan = (Math.random() * 1.6 - 0.8).toFixed(2);
        soundEngine.setSpatialPosition(Number(pan), 0.85);
        triggerToast(`2X CLICK // 360° SPATIAL STAGE SHIFT (${pan})`);
      }
    } else {
      if (dialBindings.longPress === 'anc') {
        handleCycleAnc();
      } else {
        soundEngine.playBudDock(false);
        triggerToast('HOLD // VOICE ASSISTANT READY');
      }
    }
  };

  const handleTapTouchDimple = (side: 'L' | 'R') => {
    soundEngine.playTouchDimple();
    const playing = soundEngine.toggleMusic();
    setIsPlayingAudio(playing);
    triggerToast(
      `${side}-BUD PILL BUTTON // ${playing ? 'PLAY SYNTH' : 'PAUSE SYNTH'}`
    );
  };

  const handleSelectPreset = (preset: CameraPreset) => {
    const wasExploded = explodeAmount > 0.1 || cameraPreset === 'exploded';
    setCameraPreset(preset);
    if (preset === 'exploded') {
      setCaseOpen(true);
      setBudsFloating(true);
      if (explodeAmount < 0.8) setExplodeAmount(1);
    } else if (preset === 'case-open') {
      setExplodeAmount(0);
      setCaseOpen(true);
    } else if (preset === 'buds-float') {
      setCaseOpen(true);
      setBudsFloating(true);
      setExplodeAmount(0);
    } else if (preset === 'smart-dial') {
      setExplodeAmount(0);
    } else {
      setExplodeAmount(0);
      if (wasExploded) {
        setCaseOpen(true);
        setBudsFloating(true);
      }
    }
  };

  const handleChangeExplodeSlider = (val: number) => {
    setExplodeAmount(val);
    if (val > 0.05) {
      setCaseOpen(true);
      setBudsFloating(true);
      if (val > 0.5 && cameraPreset !== 'exploded') {
        setCameraPreset('exploded');
      }
    }
  };

  const handleAddToCart = () => {
    const unitPrice = 69 + (includeLanyard ? 12 : 0);
    const key = `${colorwayId}-${tipSize}-${includeLanyard}-${engraving.trim().toUpperCase()}`;
    setCartItems((prev) => {
      const existing = prev.find((i) => i.id === key);
      if (existing) {
        return prev.map((i) =>
          i.id === key ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          id: key,
          colorway: colorwayId,
          tipSize,
          includeLanyard,
          engraving: engraving.trim(),
          quantity: 1,
          unitPrice,
        },
      ];
    });
    soundEngine.playBudDock(false);
    setCartOpen(true);
  };

  const selectedPart =
    EXPLODED_PARTS.find((p) => p.id === selectedPartId) || EXPLODED_PARTS[3];

  const totalCartCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const totalCartSubtotal = cartItems.reduce(
    (acc, item) => acc + item.unitPrice * item.quantity,
    0
  );


  const camItems: { id: CameraPreset; label: string; index: string }[] = [
    { id: 'hero', label: 'Three-Quarter', index: 'I' },
    { id: 'smart-dial', label: 'Crown', index: 'II' },
    { id: 'case-open', label: 'Sockets', index: 'III' },
    { id: 'buds-float', label: 'Buds', index: 'IV' },
    { id: 'exploded', label: 'Exploded', index: 'V' },
  ];

  const isStudioVisible = studioStage === 'morphing' || studioStage === 'studio';
  const isStudioLive = studioStage === 'studio';

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#F3F2EE] flex flex-col">
      <AnimatePresence>
        {studioStage !== 'studio' && (
          <IntroLogoSplash3D
            colorwayId={colorwayId}
            isPlayingAudio={isPlayingAudio}
            volume={volume}
            tipSize={tipSize}
            includeLanyard={includeLanyard}
            engraving={engraving}
            onSelectColorway={(id) => setColorwayId(id)}
            onToggleAudio={handleToggleAudio}
            onStartMorph={() => {
              setExplodeAmount(0);
              setCaseOpen(true);
              setBudsFloating(true);
              setCameraPreset('hero');
              setStudioStage('morphing');
            }}
            onCompleteMorph={() => setStudioStage('studio')}
          />
        )}
      </AnimatePresence>

      {/* Pre-mounted from boot so clicking ENTER STUDIO triggers ZERO React mount or WebGL init lag! */}
      <div
        aria-hidden={!isStudioVisible}
        className={`min-h-screen flex flex-col ${
          isStudioVisible ? '' : 'opacity-0 pointer-events-none fixed inset-0 overflow-hidden'
        }`}
      >
          <motion.div
            initial={false}
            animate={{
              opacity: isStudioVisible ? 1 : 0,
              y: isStudioVisible ? 0 : -16,
            }}
            transition={{
              delay: studioStage === 'morphing' ? 1.55 : 0,
              duration: 0.65,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative z-40"
          >
            <Navbar
              colorwayId={colorwayId}
              isPlayingAudio={isPlayingAudio}
              cartCount={totalCartCount}
              cartSubtotal={totalCartSubtotal}
              onToggleAudio={handleToggleAudio}
              onOpenCart={() => setCartOpen(true)}
              onSelectColorway={(id) => {
                setColorwayId(id);
                soundEngine.playTouchDimple();
              }}
              onOpenLogoIntro={() => setStudioStage('intro')}
            />
          </motion.div>

          <main className="flex-1">
            {/* I — HERO STUDIO (Full-Bleed Edge-to-Edge 3D Stage — Zero Box Clipping) */}
            <section
              id="hero-studio"
              className="relative min-h-screen flex flex-col justify-center bg-dot-matrix overflow-hidden"
            >
              {/* Ambient glow */}
              <div
                className="pointer-events-none absolute top-1/2 left-[64%] -translate-x-1/2 -translate-y-1/2 w-[760px] h-[760px] rounded-full blur-[220px] opacity-[0.17] transition-colors duration-700 z-0"
                style={{ backgroundColor: cw.accentHex }}
              />

              {/* Ghost watermark typography (behind the 3D object) */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-end pr-[4vw] z-0">
                <span className="font-serif italic text-[26vw] leading-none text-white/[0.025] select-none">
                  02
                </span>
              </div>

              {/* FULL-BLEED 3D HARDWARE STAGE (Spans entire hero section seamlessly!) */}
              <div
                className={`relative w-full h-[500px] sm:h-[600px] mt-16 lg:mt-0 lg:absolute lg:inset-0 lg:h-full z-[2] transition-opacity duration-200 ${
                  isStudioLive
                    ? 'opacity-100 pointer-events-auto'
                    : 'opacity-0 pointer-events-none'
                }`}
              >
                <EarbudsScene3D
                  colorwayId={colorwayId}
                  cameraPreset={cameraPreset}
                  caseOpen={caseOpen}
                  budsFloating={budsFloating}
                  explodeAmount={explodeAmount}
                  tipSize={tipSize}
                  includeLanyard={includeLanyard}
                  engraving={engraving}
                  volume={volume}
                  ancMode={ancMode}
                  isPlayingAudio={isPlayingAudio}
                  selectedPartId={selectedPartId}
                  showHotspots={showHotspots}
                  isRevealed={isStudioLive}
                  onToggleCaseOpen={handleToggleCaseOpen}
                  onToggleBudsFloating={handleToggleBudsFloating}
                  onDialRotate={handleDialRotate}
                  onDialPress={(kind) => handleDialPress(kind)}
                  onTapTouchDimple={handleTapTouchDimple}
                  onSelectExplodedPart={(id) => setSelectedPartId(id)}
                />
              </div>

              {/* Atmospheric Edge Vignettes so 3D hardware melts organically into the page */}
              <div className="pointer-events-none hidden lg:block absolute inset-y-0 left-0 w-[40%] bg-gradient-to-r from-[#0A0B0E]/80 via-[#0A0B0E]/35 to-transparent z-[3]" />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#0A0B0E]/65 to-transparent z-[3]" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0A0B0E] via-[#0A0B0E]/45 to-transparent z-[3]" />

              {/* Top-left coordinates */}
              <motion.div
                initial={false}
                animate={{ opacity: isStudioVisible ? 1 : 0 }}
                transition={{ delay: studioStage === 'morphing' ? 1.65 : 0.1, duration: 0.7 }}
                className="pointer-events-none absolute top-24 left-5 sm:left-10 xl:left-16 font-mono text-[9px] tracking-[0.3em] text-white/20 hidden md:block z-10"
              >
                51.5072° N · 0.1276° W
              </motion.div>

              {/* Foreground Interactive Editorial & HUD Grid (pointer-events-none lets open space orbit 3D freely!) */}
              <div className="pointer-events-none relative z-10 max-w-[1760px] w-full mx-auto px-5 sm:px-10 xl:px-16 pb-10 pt-4 lg:pt-24 lg:pb-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-14 items-center">
                {/* Left — editorial column */}
                <motion.div
                  initial={false}
                  animate={{
                    opacity: isStudioVisible ? 1 : 0,
                    x: isStudioVisible ? 0 : -24,
                  }}
                  transition={{
                    delay: studioStage === 'morphing' ? 1.55 : 0.05,
                    duration: 0.75,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="lg:col-span-4 pointer-events-auto max-w-md order-2 lg:order-1"
                >
                  <Kicker index="I" label="Optical Polycarbonate Edition" accent={cw.accentHex} />

                  <h1 className="mt-8 text-5xl sm:text-6xl xl:text-7xl 2xl:text-[5.5rem] font-light tracking-[-0.045em] leading-[0.92] text-white">
                    Sound you
                    <br />
                    can{' '}
                    <em
                      className="font-serif italic font-normal tracking-[-0.02em]"
                      style={{ color: cw.accentHex }}
                    >
                      twist.
                    </em>
                  </h1>

                  <p className="mt-8 text-[15px] text-white/50 leading-relaxed max-w-md font-light">
                    FORMA Solo Pro 02. Stemless two-tone buds inside a water-clear
                    capsule — every gear, trace and contact visible. Turn the
                    titanium crown and watch the signal travel from the encoder,
                    through the spine, into both buds.
                  </p>

                  {/* Finish */}
                  <div className="mt-10">
                    <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.3em] text-white/35 mb-4">
                      <span>Finish</span>
                      <span>{cw.code}</span>
                    </div>
                    <div className="grid grid-cols-4 border-t border-white/[0.08]">
                      {(Object.keys(COLORWAYS) as ColorwayId[]).map((id) => {
                        const item = COLORWAYS[id];
                        const active = id === colorwayId;
                        return (
                          <button
                            key={id}
                            onClick={() => {
                              setColorwayId(id);
                              soundEngine.playTouchDimple();
                            }}
                            className="group relative flex flex-col items-start gap-3 pt-4 pb-3 pr-2 text-left"
                          >
                            <span
                              className="absolute top-[-1px] left-0 h-px transition-all duration-500"
                              style={{
                                width: active ? '100%' : '0%',
                                backgroundColor: cw.accentHex,
                              }}
                            />
                            <Diamond color={item.shellHex} size={9} active={active} />
                            <span
                              className={`font-mono text-[10px] uppercase tracking-[0.2em] transition-colors ${
                                active ? 'text-white' : 'text-white/35 group-hover:text-white/70'
                              }`}
                            >
                              {item.name.split(' ')[0]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mechanical controls */}
                  <div className="mt-8 flex flex-wrap gap-3">
                    <ApertureButton accent={cw.accentHex} onClick={handleToggleCaseOpen}>
                      {caseOpen ? 'Close Lid' : 'Open Lid'}
                    </ApertureButton>
                    <ApertureButton accent={cw.accentHex} onClick={handleToggleBudsFloating}>
                      {budsFloating ? 'Dock Buds' : 'Lift Buds'}
                    </ApertureButton>
                  </div>

                  {/* Disassembly */}
                  <div className="mt-9">
                    <div className="flex items-baseline justify-between font-mono text-[9px] uppercase tracking-[0.3em] mb-3">
                      <span className="text-white/35">Disassembly · 7 Layers</span>
                      <span className="text-white/80 text-[11px] tabular-nums">
                        {String(Math.round(explodeAmount * 100)).padStart(3, '0')}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={explodeAmount}
                      onChange={(e) => handleChangeExplodeSlider(Number(e.target.value))}
                      className="industrial-slider w-full"
                    />
                  </div>

                  {/* Telemetry */}
                  <div className="mt-8 grid grid-cols-3 font-mono text-[9px] uppercase tracking-[0.25em]">
                    <div className="border-l border-white/10 pl-3">
                      <span className="block text-white/30">Volume</span>
                      <span className="block mt-1.5 text-[13px] text-white tabular-nums tracking-normal">
                        {volume}%
                      </span>
                    </div>
                    <button
                      onClick={handleCycleAnc}
                      className="border-l border-white/10 pl-3 text-left group"
                    >
                      <span className="block text-white/30">Noise</span>
                      <span className="block mt-1.5 text-[13px] text-white group-hover:text-[color:var(--accent)] transition-colors tracking-normal">
                        {ancMode === 'anc' ? 'ANC' : ancMode === 'transparency' ? 'Aware' : 'Off'}
                      </span>
                    </button>
                    <button
                      onClick={() => setShowHotspots(!showHotspots)}
                      className="border-l border-white/10 pl-3 text-left group"
                    >
                      <span className="block text-white/30">Labels</span>
                      <span className="block mt-1.5 text-[13px] text-white group-hover:text-[color:var(--accent)] transition-colors tracking-normal">
                        {showHotspots ? 'On' : 'Off'}
                      </span>
                    </button>
                  </div>
                </motion.div>

                {/* Right — Transparent HUD overlay anchored over the full-bleed 3D stage */}
                <motion.div
                  initial={false}
                  animate={{
                    opacity: isStudioVisible ? 1 : 0,
                    y: isStudioVisible ? 0 : 14,
                  }}
                  transition={{
                    delay: studioStage === 'morphing' ? 1.7 : 0.1,
                    duration: 0.7,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="lg:col-span-8 relative lg:min-h-[calc(100vh-10rem)] flex flex-col justify-between items-center order-1 lg:order-2 pointer-events-none"
                >
                  <div className="w-full flex justify-center pt-2">
                    <AnimatePresence>
                      {hudToast && (
                        <motion.div
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          className="pointer-events-none flex items-center gap-3 whitespace-nowrap"
                        >
                          <span className="h-px w-10 bg-gradient-to-r from-transparent to-white/30" />
                          <span
                            className="w-1.5 h-1.5 rotate-45"
                            style={{ backgroundColor: cw.accentHex }}
                          />
                          <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/85">
                            {hudToast}
                          </span>
                          <span className="h-px w-10 bg-gradient-to-l from-transparent to-white/30" />
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Bottom HUD: Floating Exploded Layer Inspector + Camera Horizon */}
                  <div className="w-full flex flex-col items-center mt-auto">
                    <AnimatePresence>
                      {explodeAmount > 0.2 && (
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 12 }}
                          className="pointer-events-auto relative mb-6 w-full max-w-3xl p-6 bg-[#0A0B0E]/80 backdrop-blur-xl"
                        >
                          <CornerTicks />
                          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                            <div className="flex items-center gap-5">
                              {EXPLODED_PARTS.map((p) => {
                                const active = p.id === selectedPart.id;
                                return (
                                  <button
                                    key={p.id}
                                    onClick={() => {
                                      setSelectedPartId(p.id);
                                      soundEngine.playTouchDimple();
                                    }}
                                    className="relative font-mono text-[11px] tabular-nums pb-1.5 transition-colors"
                                    style={{ color: active ? '#fff' : 'rgba(255,255,255,0.3)' }}
                                  >
                                    {p.index}
                                    {active && (
                                      <motion.span
                                        layoutId="layerUnderline"
                                        className="absolute bottom-0 inset-x-0 h-px"
                                        style={{ backgroundColor: cw.accentHex }}
                                      />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                            <span
                              className="font-mono text-[10px] uppercase tracking-[0.25em]"
                              style={{ color: cw.accentHex }}
                            >
                              {selectedPart.spec}
                            </span>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
                            <div>
                              <h3 className="text-2xl font-light tracking-[-0.02em] text-white">
                                <span className="font-serif italic text-white/40 mr-3">
                                  {selectedPart.index}
                                </span>
                                {selectedPart.name}
                              </h3>
                              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-white/35 mt-2">
                                {selectedPart.material}
                              </p>
                              <p className="text-sm text-white/55 mt-3 max-w-2xl font-light leading-relaxed">
                                {selectedPart.description}
                              </p>
                            </div>
                            <ApertureButton
                              accent={cw.accentHex}
                              onClick={() => {
                                const idx = EXPLODED_PARTS.findIndex(
                                  (p) => p.id === selectedPart.id
                                );
                                const next = EXPLODED_PARTS[(idx + 1) % EXPLODED_PARTS.length];
                                setSelectedPartId(next.id);
                                soundEngine.playTouchDimple();
                              }}
                            >
                              Next Layer →
                            </ApertureButton>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Camera horizon */}
                    <div className="w-full flex flex-col items-center gap-3 px-2">
                      <div className="pointer-events-auto">
                        <TabStrip
                          items={camItems}
                          active={cameraPreset}
                          onSelect={handleSelectPreset}
                          accent={cw.accentHex}
                          layoutId="heroCamUnderline"
                          className="justify-center"
                        />
                      </div>
                      <div className="w-full max-w-xl flex items-center gap-5">
                        <div className="flex-1 h-px bg-gradient-to-r from-transparent to-white/15" />
                        <button
                          onClick={() => {
                            setExplodeAmount(0);
                            setCaseOpen(true);
                            setBudsFloating(true);
                            setCameraPreset('hero');
                          }}
                          className="pointer-events-auto font-mono text-[9px] uppercase tracking-[0.35em] text-white/35 hover:text-white transition-colors"
                        >
                          Reset View
                        </button>
                        <div className="flex-1 h-px bg-gradient-to-l from-transparent to-white/15" />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 font-mono text-[9px] uppercase tracking-[0.25em] text-white/25">
                      <span>Drag to orbit</span>
                      <span className="text-white/15">/</span>
                      <span>Scroll the crown for volume</span>
                      <span className="text-white/15">/</span>
                      <span>Click lid to open</span>
                      <span className="text-white/15">/</span>
                      <span>Tap a bud to play</span>
                    </div>
                  </div>
                </motion.div>
              </div>
            </section>

            <SmartDialStudioSection
              colorwayId={colorwayId}
              volume={volume}
              ultraBass={ultraBass}
              ancMode={ancMode}
              isPlayingAudio={isPlayingAudio}
              bindings={dialBindings}
              lastDialEvent={lastDialEvent}
              onUpdateBindings={(next) => {
                setDialBindings(next);
                soundEngine.playTouchDimple();
              }}
              onDialRotate={handleDialRotate}
              onDialPress={handleDialPress}
              onFocus3DDial={() => handleSelectPreset('smart-dial')}
            />

            <AcousticLabSection
              colorwayId={colorwayId}
              isPlayingAudio={isPlayingAudio}
              trackIndex={trackIndex}
              ancMode={ancMode}
              ultraBass={ultraBass}
              onToggleAudio={handleToggleAudio}
              onChangeTrack={(idx) => {
                setTrackIndex(idx);
                soundEngine.setTrack(idx);
                if (!isPlayingAudio) {
                  soundEngine.startMusic();
                  setIsPlayingAudio(true);
                }
              }}
              onChangeAncMode={(mode) => {
                setAncMode(mode);
                soundEngine.setAncMode(mode);
                soundEngine.playDialClick('single');
              }}
              onChangeUltraBass={(lvl) => {
                setUltraBass(lvl);
                soundEngine.setUltraBass(lvl);
              }}
            />

            <FitAndEnduranceSection
              colorwayId={colorwayId}
              tipSize={tipSize}
              onSelectTipSize={(sz) => setTipSize(sz)}
            />

            <ConfiguratorSection
              colorwayId={colorwayId}
              tipSize={tipSize}
              includeLanyard={includeLanyard}
              engraving={engraving}
              onSelectColorway={(id) => {
                setColorwayId(id);
                soundEngine.playTouchDimple();
              }}
              onSelectTipSize={(sz) => setTipSize(sz)}
              onToggleLanyard={() => {
                setIncludeLanyard(!includeLanyard);
                soundEngine.playDialClick('single');
              }}
              onChangeEngraving={setEngraving}
              onAddToCart={handleAddToCart}
              onPreviewIn3D={() => {
                setExplodeAmount(0);
                setCaseOpen(false);
                setBudsFloating(false);
                setCameraPreset('hero');
              }}
            />
          </main>

          {/* Footer */}
          <footer className="relative bg-[#08090B] pt-20 pb-10 overflow-hidden">
            <div className="editorial-hairline-center absolute top-0 inset-x-0" />
            <div className="max-w-[1760px] mx-auto px-5 sm:px-10 xl:px-16">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-10">
                <div className="flex items-center gap-4">
                  <FormaMark color={cw.accentHex} className="w-7 h-7" />
                  <div>
                    <span className="font-mono text-[12px] tracking-[0.5em] text-white/80 block">
                      FORMA
                    </span>
                    <span className="font-mono text-[9px] tracking-[0.3em] uppercase text-white/30 block mt-1.5">
                      Acoustic Objects — Interactive Concept
                    </span>
                  </div>
                </div>
                <nav className="flex flex-wrap gap-x-8 gap-y-3 font-mono text-[10px] uppercase tracking-[0.3em] text-white/35">
                  <a href="#hero-studio" className="hover:text-white transition-colors">Studio</a>
                  <a href="#smart-dial-os" className="hover:text-white transition-colors">Crown</a>
                  <a href="#acoustic-lab" className="hover:text-white transition-colors">Acoustics</a>
                  <button onClick={() => setCartOpen(true)} className="uppercase hover:text-white transition-colors">
                    Bag ({String(totalCartCount).padStart(2, '0')})
                  </button>
                </nav>
              </div>
              <div className="mt-16 font-light tracking-[-0.05em] leading-none text-[18vw] text-white/[0.03] select-none pointer-events-none">
                forma
              </div>
              <div className="mt-6 flex justify-between font-mono text-[9px] tracking-[0.3em] uppercase text-white/20">
                <span>© 2026 Forma Acoustic Objects</span>
                <span>Rev 04 · Signal Crimson</span>
              </div>
            </div>
          </footer>

          <CartDrawer
            isOpen={cartOpen}
            colorwayId={colorwayId}
            items={cartItems}
            onClose={() => setCartOpen(false)}
            onUpdateQty={(id, delta) => {
              setCartItems((prev) =>
                prev
                  .map((item) =>
                    item.id === id ? { ...item, quantity: item.quantity + delta } : item
                  )
                  .filter((item) => item.quantity > 0)
              );
            }}
            onRemoveItem={(id) => {
              setCartItems((prev) => prev.filter((item) => item.id !== id));
            }}
            onClearCart={() => setCartItems([])}
          />
        </div>
    </div>
  );
}

export default App;
