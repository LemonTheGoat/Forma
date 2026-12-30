import * as THREE from 'three';

/**
 * Fine micro-blasted anodized ceramic/polycarbonate grain bump map.
 */
export function createMatteGrainBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const v = 121 + Math.floor(Math.random() * 14);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

/**
 * Precision CNC radial lathe-turned titanium/stainless metal texture
 * with laser-etched degree vernier ticks for the rotary volume crown.
 */
export function createSpunMetalTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c4c9d2';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Fine CNC diamond-lathe concentric micro-grooves
  for (let r = 6; r < size * 0.495; r += 1.2) {
    const shade =
      178 + Math.floor(Math.sin(r * 2.1) * 14 + (Math.random() - 0.5) * 16);
    ctx.strokeStyle = `rgb(${shade}, ${shade + 1}, ${shade + 5})`;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Anisotropic metallic sheen lobes
  for (let a = 0; a < 360; a += 1.5) {
    const rad = (a * Math.PI) / 180;
    const lobe = Math.pow(Math.abs(Math.sin(rad * 2)), 1.6);
    const alpha = lobe * 0.11;
    ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(rad) * cx, cy + Math.sin(rad) * cy);
    ctx.stroke();
  }

  // Precision laser-etched vernier scale ticks (72 subdivisions) visible on top rotor face
  for (let i = 0; i < 72; i++) {
    const rad = (i / 72) * Math.PI * 2;
    const isMajor = i % 6 === 0;
    const rInner = isMajor ? size * 0.355 : size * 0.382;
    const rOuter = size * 0.415;
    ctx.strokeStyle = isMajor ? 'rgba(18,20,26,0.62)' : 'rgba(18,20,26,0.32)';
    ctx.lineWidth = isMajor ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * rInner, cy + Math.sin(rad) * rInner);
    ctx.lineTo(cx + Math.cos(rad) * rOuter, cy + Math.sin(rad) * rOuter);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * High-detail Matte-Black & Immersion-Gold Rigid-Flex Motherboard (PCBA) Texture
 * showing routed I2C encoder traces, differential L/R audio pairs, ground vias, and silkscreen.
 */
export function createInternalPcbTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Matte black solder mask substrate
  ctx.fillStyle = '#0B0D11';
  ctx.fillRect(0, 0, w, h);

  // Subtle copper ground-plane crosshatch grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Immersion Gold (ENIG) Multi-Lane Differential Signal Bus Traces
  // Left (x=120..360: Optical Encoder) -> Center Spine (x=360..520: PMIC/DSP) -> Right (x=520..920: L & R Pogo Sockets)
  const goldStroke = '#D9A84E';
  const copperStroke = '#B86B35';

  const drawBusTrace = (
    pts: [number, number][],
    color: string,
    width: number
  ) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach(([px, py], idx) => {
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Plated micro-via pads at endpoints
    for (const [vx, vy] of [pts[0], pts[pts.length - 1]]) {
      ctx.fillStyle = '#F0C76E';
      ctx.beginPath();
      ctx.arc(vx, vy, width * 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#08090C';
      ctx.beginPath();
      ctx.arc(vx, vy, width * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // 6 parallel I2C + Quadrature Encoder bus lines from Wheel Spindle across Spine to Central DSP
  for (let i = 0; i < 6; i++) {
    const yOff = (i - 2.5) * 14;
    drawBusTrace(
      [
        [150, 256 + yOff * 1.4],
        [260, 256 + yOff * 1.4],
        [310, 256 + yOff],
        [490, 256 + yOff],
      ],
      i % 2 === 0 ? goldStroke : copperStroke,
      2.4
    );
  }

  // Branch A: Central DSP -> Left Bud Pogo Pads (x ~ 580..650)
  for (let i = 0; i < 4; i++) {
    const spread = (i - 1.5) * 22;
    drawBusTrace(
      [
        [520, 256 + (i - 1.5) * 10],
        [575, 256 + spread],
        [635, 256 + spread * 2.1],
      ],
      goldStroke,
      2.8
    );
  }

  // Branch B: Central DSP -> Right Bud Pogo Pads (x ~ 820..895)
  for (let i = 0; i < 4; i++) {
    const spread = (i - 1.5) * 24;
    drawBusTrace(
      [
        [530, 256 + (i - 1.5) * 12],
        [740, 256 + (i - 1.5) * 12],
        [810, 256 + spread * 1.9],
        [880, 256 + spread * 1.9],
      ],
      i === 0 || i === 3 ? copperStroke : goldStroke,
      2.8
    );
  }

  // Gold Via Stitching Ring around Perimeter
  ctx.fillStyle = '#CFA048';
  for (let x = 44; x < w - 44; x += 28) {
    for (const y of [36, h - 36]) {
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crisp Technical Engineering Silkscreen Markings
  ctx.fillStyle = 'rgba(240, 242, 246, 0.52)';
  ctx.font = '600 15px "IBM Plex Mono", monospace';
  ctx.fillText('ENC-OPT // 36PPR', 135, 118);
  ctx.fillText('I2C_SDA / SCL_BUS ->', 295, 198);
  ctx.fillText('FORMA // MAIN-LOGIC REV.04', 445, 92);
  ctx.fillText('CH_L // POGO_5V', 575, 428);
  ctx.fillText('CH_R // POGO_5V', 790, 428);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Micro-perforated honeycomb stainless acoustic damper grille texture.
 */
export function createAcousticMeshTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#262A32';
  ctx.fillRect(0, 0, size, size);

  const stepX = 12;
  const stepY = 10.5;
  for (let row = 0; row < size / stepY + 1; row++) {
    for (let col = 0; col < size / stepX + 1; col++) {
      const x = col * stepX + (row % 2 === 0 ? 0 : stepX * 0.5);
      const y = row * stepY;
      ctx.fillStyle = '#07080A';
      ctx.beginPath();
      ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(x - 0.4, y - 0.4, 3.8, 0, Math.PI);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/**
 * Precision Architectural Outer Control Plate Emblem for Earbuds
 * (Fine laser hairline reticle + clean geometric FORMA monogram + L/R telemetry index)
 */
export function createStemBrandingTexture(
  side: 'L' | 'R',
  textColor: string
): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Delicate laser-etched stadium hairline inset
  ctx.strokeStyle = textColor;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(28, 28, w - 56, h - 56, 98);
  ctx.stroke();

  // Architectural cross-tick calibration marks top & bottom
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2, 28);
  ctx.lineTo(w / 2, 46);
  ctx.moveTo(w / 2, h - 46);
  ctx.lineTo(w / 2, h - 28);
  ctx.stroke();

  // Crisp Geometric FORMA Monogram (Sharp precision bars + signature resonance dot)
  ctx.fillStyle = textColor;
  ctx.globalAlpha = 0.9;

  // Vertical pillar
  ctx.fillRect(88, 182, 18, 122);
  // Top horizontal beam
  ctx.fillRect(114, 182, 56, 18);
  // Mid acoustic beam
  ctx.fillRect(114, 234, 38, 16);
  // Signature acoustic resonance dot
  ctx.beginPath();
  ctx.arc(154, 289, 12, 0, Math.PI * 2);
  ctx.fill();

  // Hairline divider + L / R channel index
  ctx.globalAlpha = 0.25;
  ctx.fillRect(96, 378, 64, 1.5);

  ctx.globalAlpha = 0.72;
  ctx.font = '500 22px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`CH // ${side}`, w / 2, 412);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Laser-etched Optical Lid Typography & Live Custom Engraving Texture
 * (Minimal architectural coordinates & wide-tracked technical markings)
 */
export function createCaseLidBrandingTexture(
  engraving: string,
  textColor: string
): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = textColor;
  ctx.fillStyle = textColor;

  // Subtle corner registration micro-crosshairs on lid
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 1.5;
  const m = 68;
  for (const [cx, cy, sx, sy] of [
    [m, 96, 1, 1],
    [w - m, 96, -1, 1],
    [m, h - 96, 1, -1],
    [w - m, h - 96, -1, -1],
  ] as [number, number, number, number][]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * 14);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * 14, cy);
    ctx.stroke();
  }

  // Wide-tracked architectural FORMA wordmark
  ctx.globalAlpha = 0.78;
  ctx.font = '500 28px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('F  O  R  M  A', w / 2, 168);

  ctx.globalAlpha = 0.42;
  ctx.font = '400 13px "IBM Plex Mono", monospace';
  ctx.fillText('ACOUSTIC OBJECT // 02 · 50dB ANC', w / 2, 198);

  if (engraving.trim().length > 0) {
    ctx.globalAlpha = 0.88;
    ctx.font = '500 20px "IBM Plex Mono", monospace';
    ctx.fillText(`// ${engraving.trim().toUpperCase()} //`, w / 2, 256);
  } else {
    ctx.globalAlpha = 0.28;
    ctx.font = '400 12px "IBM Plex Mono", monospace';
    ctx.fillText('I2C ENCODER BUS · DUAL PLANAR/TI', w / 2, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
