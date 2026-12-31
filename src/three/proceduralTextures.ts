import * as THREE from 'three';

export interface AcousticFoamTextureSet {
  albedoAoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Fast bitwise integer hash (zero Math.sin overhead — ~18x faster procedural boot!).
 */
function fastHash2D(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  let h = Math.imul(wx + 374761393, 668265263);
  h = Math.imul(h ^ Math.imul(wy + 1274126177, 2246822519), 3266489917);
  h ^= Math.imul(seed + 1597334677, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * Precomputes cell jitter coordinates once per octave grid so Worley evaluation does
 * simple array lookups instead of millions of hash calls.
 */
function buildJitterTable(cells: number, seed: number): Float32Array {
  const table = new Float32Array(cells * cells * 2);
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const idx = (y * cells + x) * 2;
      table[idx] = fastHash2D(x, y, cells, seed);
      table[idx + 1] = fastHash2D(x, y, cells, seed + 19);
    }
  }
  return table;
}

function worleyFromTable(
  u: number,
  v: number,
  cells: number,
  jitterTable: Float32Array
): { f1: number; f2: number } {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;

  let d1 = 999;
  let d2 = 999;

  for (let dy = -1; dy <= 1; dy++) {
    let wy = (iy + dy) % cells;
    if (wy < 0) wy += cells;
    const rowOffset = wy * cells;
    for (let dx = -1; dx <= 1; dx++) {
      let wx = (ix + dx) % cells;
      if (wx < 0) wx += cells;
      const tIdx = (rowOffset + wx) * 2;
      const rx = dx + jitterTable[tIdx] - fx;
      const ry = dy + jitterTable[tIdx + 1] - fy;
      const dSq = rx * rx + ry * ry;
      if (dSq < d1) {
        d2 = d1;
        d1 = dSq;
      } else if (dSq < d2) {
        d2 = dSq;
      }
    }
  }

  return { f1: Math.sqrt(d1), f2: Math.sqrt(d2) };
}

// Cached base canvases so IntroLogoSplash3D & EarbudsScene3D never compute procedural maps twice!
let cachedFoamCanvases: {
  albedo: HTMLCanvasElement;
  normal: HTMLCanvasElement;
  rough: HTMLCanvasElement;
} | null = null;
let cachedMatteGrainCanvas: HTMLCanvasElement | null = null;
let cachedSpunMetalCanvas: HTMLCanvasElement | null = null;
let cachedPcbCanvas: HTMLCanvasElement | null = null;
let cachedMeshCanvas: HTMLCanvasElement | null = null;
let cachedContactShadowCanvas: HTMLCanvasElement | null = null;

/**
 * High-resolution seamless micro-cellular open-cell acoustic EVA / memory-foam texture set:
 * - albedoAoMap: subtle micro-pore ambient occlusion & velvet cell-wall highlight modulation
 * - normalMap: true tangent-space RGB normal map computed via Sobel heightfield gradient
 * - roughnessMap: matte cell interiors with softly satin micro-ridges for realistic grazing sheen
 */
export function createAcousticFoamTextures(
  repeatX = 6,
  repeatY = 6
): AcousticFoamTextureSet {
  if (!cachedFoamCanvases) {
    const size = 384;
    const heightField = new Float32Array(size * size);

    const jt1 = buildJitterTable(32, 3);
    const jt2 = buildJitterTable(68, 17);
    const jt3 = buildJitterTable(132, 41);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;

        const w1 = worleyFromTable(u, v, 32, jt1);
        const w2 = worleyFromTable(u, v, 68, jt2);
        const w3 = worleyFromTable(u, v, 132, jt3);

        const cell1 = Math.min(1, Math.pow(w1.f1 * 1.18, 1.35));
        const ridge1 = Math.min(1, (w1.f2 - w1.f1) * 1.65);
        const cell2 = Math.min(1, Math.pow(w2.f1 * 1.22, 1.25));
        const cell3 = Math.min(1, w3.f1 * 1.25);
        const microGrain = fastHash2D(x, y, size, 97) * 0.08;

        const h =
          cell1 * 0.42 +
          ridge1 * 0.14 +
          cell2 * 0.28 +
          cell3 * 0.14 +
          microGrain;

        heightField[y * size + x] = THREE.MathUtils.clamp(h, 0, 1);
      }
    }

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const albedoCtx = albedoCanvas.getContext('2d')!;
    const albedoImg = albedoCtx.createImageData(size, size);

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const roughCtx = roughCanvas.getContext('2d')!;
    const roughImg = roughCtx.createImageData(size, size);

    const normalCanvas = document.createElement('canvas');
    normalCanvas.width = size;
    normalCanvas.height = size;
    const normalCtx = normalCanvas.getContext('2d')!;
    const normalImg = normalCtx.createImageData(size, size);

    const sampleH = (px: number, py: number): number => {
      const wx = ((px % size) + size) % size;
      const wy = ((py % size) + size) % size;
      return heightField[wy * size + wx];
    };

    const normalStrength = 2.65;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx4 = (y * size + x) * 4;
        const h = heightField[y * size + x];

        const aoShade = Math.round(154 + Math.pow(h, 0.78) * 98);
        albedoImg.data[idx4] = aoShade;
        albedoImg.data[idx4 + 1] = aoShade;
        albedoImg.data[idx4 + 2] = aoShade;
        albedoImg.data[idx4 + 3] = 255;

        const rVal = Math.round(248 - h * 52);
        roughImg.data[idx4] = rVal;
        roughImg.data[idx4 + 1] = rVal;
        roughImg.data[idx4 + 2] = rVal;
        roughImg.data[idx4 + 3] = 255;

        const tl = sampleH(x - 1, y - 1);
        const t = sampleH(x, y - 1);
        const tr = sampleH(x + 1, y - 1);
        const l = sampleH(x - 1, y);
        const r = sampleH(x + 1, y);
        const bl = sampleH(x - 1, y + 1);
        const b = sampleH(x, y + 1);
        const br = sampleH(x + 1, y + 1);

        const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
        const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;

        let nx = -dX;
        let ny = -dY;
        let nz = 1.0;
        const invLen = 1.0 / Math.hypot(nx, ny, nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;

        normalImg.data[idx4] = Math.round((nx * 0.5 + 0.5) * 255);
        normalImg.data[idx4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        normalImg.data[idx4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        normalImg.data[idx4 + 3] = 255;
      }
    }

    albedoCtx.putImageData(albedoImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);
    normalCtx.putImageData(normalImg, 0, 0);

    cachedFoamCanvases = {
      albedo: albedoCanvas,
      normal: normalCanvas,
      rough: roughCanvas,
    };
  }

  const configureFoamTex = (
    canvas: HTMLCanvasElement,
    isColor: boolean
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  };

  return {
    albedoAoMap: configureFoamTex(cachedFoamCanvases.albedo, true),
    normalMap: configureFoamTex(cachedFoamCanvases.normal, false),
    roughnessMap: configureFoamTex(cachedFoamCanvases.rough, false),
  };
}

/**
 * Zero-cost Studio Contact Ambient-Occlusion Shadow Map grounded directly beneath
 * the stadium pebble capsule footprint (core umbra + wide feathered studio penumbra).
 */
export function createStudioContactShadowTexture(): THREE.CanvasTexture {
  if (!cachedContactShadowCanvas) {
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);

    // Capsule spine distance field in normalized [-1..1] plane coordinates
    // Plane size in world will be ~11.2 x 7.2; capsule footprint is ~7.08 x 3.88
    const spineHalf = 0.24;
    const radX = 0.36;
    const radZ = 0.44;

    for (let y = 0; y < h; y++) {
      const nz = (y / (h - 1)) * 2 - 1;
      for (let x = 0; x < w; x++) {
        const nx = (x / (w - 1)) * 2 - 1;
        const clampedX = Math.max(-spineHalf, Math.min(spineHalf, nx));
        const dx = (nx - clampedX) / radX;
        const dz = nz / radZ;
        const d = Math.hypot(dx, dz);

        // Dual-Gaussian: tight deep contact umbra right under curved belly + soft wide ambient penumbra
        const coreUmbra = Math.exp(-d * d * 3.8) * 0.72;
        const widePenumbra = Math.exp(-d * d * 1.15) * 0.34;
        // Fade cleanly to exact 0 at canvas borders so zero rectangle edge is ever visible
        const borderFade =
          Math.pow(Math.max(0, 1 - nx * nx), 1.4) *
          Math.pow(Math.max(0, 1 - nz * nz), 1.4);
        const alpha = Math.min(1, (coreUmbra + widePenumbra) * borderFade);

        const idx4 = (y * w + x) * 4;
        img.data[idx4] = 3;
        img.data[idx4 + 1] = 3;
        img.data[idx4 + 2] = 6;
        img.data[idx4 + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    cachedContactShadowCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(cachedContactShadowCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Fine micro-blasted anodized ceramic/polycarbonate grain bump map (cached).
 */
export function createMatteGrainBumpTexture(): THREE.CanvasTexture {
  if (!cachedMatteGrainCanvas) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n1 = fastHash2D(x, y, size, 11);
        const n2 = fastHash2D(x >> 1, y >> 1, size >> 1, 29);
        const v = Math.round(120 + (n1 * 0.55 + n2 * 0.45) * 15);
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    cachedMatteGrainCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(cachedMatteGrainCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Precision CNC radial lathe-turned titanium/stainless metal texture (cached 1024px)
 * with laser-etched degree vernier ticks for the rotary volume crown.
 */
export function createSpunMetalTexture(): THREE.CanvasTexture {
  if (!cachedSpunMetalCanvas) {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#c6cbd4';
    ctx.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;

    for (let r = 10; r < size * 0.496; r += 1.6) {
      const shade =
        180 + Math.floor(Math.sin(r * 1.45) * 11 + (fastHash2D(r | 0, 7, 1024, 5) - 0.5) * 11);
      ctx.strokeStyle = `rgb(${shade}, ${shade + 1}, ${shade + 5})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let a = 0; a < 360; a += 1.2) {
      const rad = (a * Math.PI) / 180;
      const lobe = Math.pow(Math.abs(Math.sin(rad * 2)), 1.65);
      const alpha = lobe * 0.095;
      ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(rad) * cx, cy + Math.sin(rad) * cy);
      ctx.stroke();
    }

    for (let i = 0; i < 72; i++) {
      const rad = (i / 72) * Math.PI * 2;
      const isMajor = i % 6 === 0;
      const rInner = isMajor ? size * 0.355 : size * 0.382;
      const rOuter = size * 0.415;
      ctx.strokeStyle = isMajor ? 'rgba(18,20,26,0.62)' : 'rgba(18,20,26,0.32)';
      ctx.lineWidth = isMajor ? 3.8 : 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * rInner, cy + Math.sin(rad) * rInner);
      ctx.lineTo(cx + Math.cos(rad) * rOuter, cy + Math.sin(rad) * rOuter);
      ctx.stroke();
    }

    cachedSpunMetalCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(cachedSpunMetalCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * High-detail Matte-Black & Immersion-Gold Rigid-Flex Motherboard (PCBA) Texture (cached).
 */
export function createInternalPcbTexture(): THREE.CanvasTexture {
  if (!cachedPcbCanvas) {
    const w = 1024;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0B0D11';
    ctx.fillRect(0, 0, w, h);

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

    ctx.fillStyle = '#CFA048';
    for (let x = 44; x < w - 44; x += 28) {
      for (const y of [36, h - 36]) {
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = 'rgba(240, 242, 246, 0.52)';
    ctx.font = '600 15px "IBM Plex Mono", monospace';
    ctx.fillText('ENC-OPT // 36PPR', 135, 118);
    ctx.fillText('I2C_SDA / SCL_BUS ->', 295, 198);
    ctx.fillText('FORMA // MAIN-LOGIC REV.04', 445, 92);
    ctx.fillText('CH_L // POGO_5V', 575, 428);
    ctx.fillText('CH_R // POGO_5V', 790, 428);

    cachedPcbCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(cachedPcbCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Micro-perforated honeycomb stainless acoustic damper grille texture (cached 512px).
 */
export function createAcousticMeshTexture(): THREE.CanvasTexture {
  if (!cachedMeshCanvas) {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#282C35';
    ctx.fillRect(0, 0, size, size);

    const stepX = 24;
    const stepY = 21;
    for (let row = 0; row < size / stepY + 1; row++) {
      for (let col = 0; col < size / stepX + 1; col++) {
        const x = col * stepX + (row % 2 === 0 ? 0 : stepX * 0.5);
        const y = row * stepY;
        ctx.fillStyle = '#07080A';
        ctx.beginPath();
        ctx.arc(x, y, 7.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x - 0.8, y - 0.8, 7.6, 0, Math.PI);
        ctx.stroke();
      }
    }
    cachedMeshCanvas = canvas;
  }

  const tex = new THREE.CanvasTexture(cachedMeshCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Precision Architectural Outer Control Plate Emblem for Earbuds (512x1024 Hi-DPI)
 */
export function createStemBrandingTexture(
  side: 'L' | 'R',
  textColor: string
): THREE.CanvasTexture {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = textColor;
  ctx.globalAlpha = 0.17;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(56, 56, w - 112, h - 112, 196);
  ctx.stroke();

  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w / 2, 56);
  ctx.lineTo(w / 2, 92);
  ctx.moveTo(w / 2, h - 92);
  ctx.lineTo(w / 2, h - 56);
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.globalAlpha = 0.92;

  ctx.fillRect(176, 364, 36, 244);
  ctx.fillRect(228, 364, 112, 36);
  ctx.fillRect(228, 468, 76, 32);
  ctx.beginPath();
  ctx.arc(308, 578, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.26;
  ctx.fillRect(192, 756, 128, 3);

  ctx.globalAlpha = 0.74;
  ctx.font = '500 44px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`CH // ${side}`, w / 2, 824);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Laser-etched Optical Lid Typography & Live Custom Engraving Texture (1024x768 Hi-DPI)
 */
export function createCaseLidBrandingTexture(
  engraving: string,
  textColor: string
): THREE.CanvasTexture {
  const w = 1024;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = textColor;
  ctx.fillStyle = textColor;

  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 3;
  const m = 136;
  for (const [cx, cy, sx, sy] of [
    [m, 192, 1, 1],
    [w - m, 192, -1, 1],
    [m, h - 192, 1, -1],
    [w - m, h - 192, -1, -1],
  ] as [number, number, number, number][]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * 28);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * 28, cy);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.78;
  ctx.font = '500 56px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('F  O  R  M  A', w / 2, 336);

  ctx.globalAlpha = 0.42;
  ctx.font = '400 26px "IBM Plex Mono", monospace';
  ctx.fillText('ACOUSTIC OBJECT // 02 · 50dB ANC', w / 2, 396);

  if (engraving.trim().length > 0) {
    ctx.globalAlpha = 0.88;
    ctx.font = '500 40px "IBM Plex Mono", monospace';
    ctx.fillText(`// ${engraving.trim().toUpperCase()} //`, w / 2, 512);
  } else {
    ctx.globalAlpha = 0.28;
    ctx.font = '400 24px "IBM Plex Mono", monospace';
    ctx.fillText('I2C ENCODER BUS · DUAL PLANAR/TI', w / 2, 512);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
