export type ColorwayId = 'orange' | 'obsidian' | 'chalk' | 'cobalt';

export interface ColorwayConfig {
  id: ColorwayId;
  name: string;
  code: string;
  tagline: string;
  shellHex: string;
  caseClearHex: string;
  shellDarkHex: string;
  innerTrayHex: string;
  dialMetalHex: string;
  tipHex: string;
  accentHex: string;
  accentRgb: string;
  badgeTextHex: string;
}

export const COLORWAYS: Record<ColorwayId, ColorwayConfig> = {
  orange: {
    id: 'orange',
    name: 'Signal Crimson Clear',
    code: 'CLR // 01-RED',
    tagline: 'Liquid-gloss ruby polycarbonate pebble capsule with flush equatorial glide-ring',
    shellHex: '#DE1628',
    caseClearHex: '#E31428',
    shellDarkHex: '#630811',
    innerTrayHex: '#260D12',
    dialMetalHex: '#E6EAF2',
    tipHex: '#17191F',
    accentHex: '#E6192E',
    accentRgb: '230, 25, 46',
    badgeTextHex: '#F7F6F2',
  },
  obsidian: {
    id: 'obsidian',
    name: 'Smoked Graphite Clear',
    code: 'CLR // 02-OBS',
    tagline: 'Liquid smoked-onyx polycarbonate pebble exposing gold-bus encoder architecture',
    shellHex: '#1E2128',
    caseClearHex: '#2E3440',
    shellDarkHex: '#0F1115',
    innerTrayHex: '#151820',
    dialMetalHex: '#B4BDCC',
    tipHex: '#14161B',
    accentHex: '#E6192E',
    accentRgb: '230, 25, 46',
    badgeTextHex: '#F7F6F2',
  },
  chalk: {
    id: 'chalk',
    name: 'Crystal Frost Clear',
    code: 'CLR // 03-CHK',
    tagline: 'Pure aqua-ice optical polycarbonate pebble with satin ceramic-ivory buds',
    shellHex: '#E6E3DC',
    caseClearHex: '#DCE8F5',
    shellDarkHex: '#B8B4AC',
    innerTrayHex: '#1D212B',
    dialMetalHex: '#E4E8F0',
    tipHex: '#23262D',
    accentHex: '#D91A2A',
    accentRgb: '217, 26, 42',
    badgeTextHex: '#141518',
  },
  cobalt: {
    id: 'cobalt',
    name: 'Cobalt Ice Clear',
    code: 'CLR // 04-CBL',
    tagline: 'Liquid sapphire-aero polycarbonate pebble with flush titanium glide-ring',
    shellHex: '#1E50F2',
    caseClearHex: '#1C56FF',
    shellDarkHex: '#102F9E',
    innerTrayHex: '#0E1836',
    dialMetalHex: '#E2E7F2',
    tipHex: '#1A2030',
    accentHex: '#3B6BFF',
    accentRgb: '59, 107, 255',
    badgeTextHex: '#FFFFFF',
  },
};

export type CameraPreset =
  | 'hero'
  | 'case-open'
  | 'smart-dial'
  | 'buds-float'
  | 'exploded';

export type AncMode = 'anc' | 'transparency' | 'off';

export type AmbientScene = 'cabin' | 'metro' | 'cafe';

export type EarTipSize = 'S' | 'M' | 'L';

export type DialActionType = 'volume' | 'anc' | 'track' | 'bass' | 'spatial';

export interface SmartDialBindings {
  rotate: 'volume' | 'bass';
  singlePress: 'playPause' | 'anc';
  doublePress: 'nextTrack' | 'spatial';
  longPress: 'anc' | 'voiceAssistant';
}

export interface ExplodedPartInfo {
  id: string;
  index: string;
  name: string;
  material: string;
  spec: string;
  description: string;
}

export const EXPLODED_PARTS: ExplodedPartInfo[] = [
  {
    id: 'eartip',
    index: '01',
    name: 'Memory-Foam Acoustic Tip',
    material: 'Slow-Rebound Micro-Cellular Polyurethane Foam',
    spec: '-22 dB Passive Ear-Canal Isolation',
    description:
      'High-density micro-cellular memory foam conforms seamlessly to the ear canal for velvet-matte comfort and deep passive bass lock.',
  },
  {
    id: 'nozzle',
    index: '02',
    name: 'Micro-Etched Acoustic Damper Mesh',
    material: '316L Stainless Etched Honeycomb Grille',
    spec: '0.08mm Laser-Perforated Aperture',
    description:
      'Linearizes acoustic impedance spikes at 6.5 kHz while preventing debris ingress (IP55 rated).',
  },
  {
    id: 'tweeter',
    index: '03',
    name: '6mm Micro-Planar High-Freq Tweeter',
    material: 'PEI + Copper Etched Planar Diaphragm',
    spec: 'Up to 40,000 Hz Hi-Res Certified Extension',
    description:
      'Dedicated ultra-low-mass planar magnetic driver delivers crystalline transients and air without sibilance.',
  },
  {
    id: 'woofer',
    index: '04',
    name: '11mm Titanium-Coated Bass Driver',
    material: 'PU Suspension + PVD Titanium Dome + N52 Magnet',
    spec: '0.65mm High-Excursion Linear Stroke',
    description:
      'Dual-magnetic circuit drives visceral sub-20Hz Ultra Bass 2.0 slam with <0.08% THD.',
  },
  {
    id: 'pcb',
    index: '05',
    name: 'BES2700 Dual-Core ANC + LDAC DSP',
    material: '4-Layer High-Density Gold-Immersion FPC',
    spec: '50 dB Hybrid ANC @ 5,000 Hz Bandwidth',
    description:
      'Samples 6 beamforming mics 48,000 times/sec to synthesize real-time inverse anti-noise waves.',
  },
  {
    id: 'battery',
    index: '06',
    name: '70mAh Compact Coin-Stack Cell',
    material: 'Silicon-Anode High-Density Micro Li-Ion',
    spec: '18h Standalone / 46h Total Capsule Power',
    description:
      'Ultra-compact Beats-Solo-inspired axial cell architecture recovers 7 hours of playback from a 10-minute dock.',
  },
  {
    id: 'shell',
    index: '07',
    name: 'Ergonomic Pill-Button Acoustic Shell',
    material: 'Recycled Matte Polycarbonate + Tactile Pill Switch',
    spec: 'Stemless Ergonomic Axial Chassis',
    description:
      'Compact stemless ergonomic capsule crowned by an iconic oblong multi-function pill button with zero wind drag.',
  },
];

export interface CartItem {
  id: string;
  colorway: ColorwayId;
  tipSize: EarTipSize;
  includeLanyard: boolean;
  engraving: string;
  quantity: number;
  unitPrice: number;
}
