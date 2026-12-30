import * as THREE from 'three';
import { ColorwayConfig, EarTipSize } from '../types/product';
import {
  createAcousticMeshTexture,
  createCaseLidBrandingTexture,
  createInternalPcbTexture,
  createMatteGrainBumpTexture,
  createSpunMetalTexture,
  createStemBrandingTexture,
} from './proceduralTextures';

export interface BudRig {
  root: THREE.Group;
  dockPos: THREE.Vector3;
  dockRot: THREE.Euler;
  floatPos: THREE.Vector3;
  floatRot: THREE.Euler;
  explodedPos: THREE.Vector3;
  explodedRot: THREE.Euler;
  nozzleAxis: THREE.Vector3;
  touchRipple: THREE.Mesh;
  earTipGroup: THREE.Group;
  wooferConeGroup: THREE.Group;
  explodedLayers: {
    id: string;
    group: THREE.Group;
    offsetScalar: number;
    internalOnly?: boolean;
  }[];
  guideLine: THREE.Line;
  stemDecalMesh: THREE.Mesh;
}

export interface CmfHardwareRig {
  root: THREE.Group;
  caseGroup: THREE.Group;
  lidPivot: THREE.Group;
  smartDialGroup: THREE.Group;
  smartDialWheel: THREE.Group;
  encoderPinionGear: THREE.Group;
  detentArmGroup: THREE.Group;
  tactSwitchPlunger: THREE.Mesh;
  signalPulseNodes: THREE.Mesh[];
  lanyardGroup: THREE.Group;
  statusLedMat: THREE.MeshStandardMaterial;
  lidDecalMesh: THREE.Mesh;
  leftBud: BudRig;
  rightBud: BudRig;
  materials: {
    shellMat: THREE.MeshPhysicalMaterial;
    caseClearMat: THREE.MeshPhysicalMaterial;
    shellDarkMat: THREE.MeshPhysicalMaterial;
    innerTrayMat: THREE.MeshStandardMaterial;
    socketInteriorMat: THREE.MeshStandardMaterial;
    dialMetalMat: THREE.MeshPhysicalMaterial;
    earTipMat: THREE.MeshStandardMaterial;
    accentMat: THREE.MeshStandardMaterial;
  };
  updateBranding: (colorway: ColorwayConfig, engraving: string) => void;
  updateTipSize: (size: EarTipSize) => void;
}

/**
 * Preserves deep, luscious Frutiger Aero / Beats-Solo-style saturated jelly-glass color
 * (88% saturated resin hue + 12% optical highlight clarity) instead of washing out to pale pink.
 */
export function computeOpticalSurfaceTint(hex: string): THREE.Color {
  const resin = new THREE.Color(hex);
  const highlight = new THREE.Color('#FFFFFF');
  return resin.lerp(highlight, 0.12);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createStadiumShape(w: number, h: number, r?: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r ?? Math.min(hw, hh), hw, hh);

  shape.moveTo(-hw + cr, -hh);
  shape.lineTo(hw - cr, -hh);
  shape.absarc(hw - cr, -hh + cr, cr, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hh - cr);
  shape.absarc(hw - cr, hh - cr, cr, 0, Math.PI / 2, false);
  shape.lineTo(-hw + cr, hh);
  shape.absarc(-hw + cr, hh - cr, cr, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hh + cr);
  shape.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false);
  return shape;
}

function createWorldAlignedStadiumPts(
  worldCx: number,
  worldCz: number,
  yaw: number,
  widthX: number,
  lengthZ: number,
  localOffsetX = 0,
  localOffsetZ = 0,
  segments = 48
): THREE.Vector2[] {
  const baseShape = createStadiumShape(widthX, lengthZ);
  const rawPts = baseShape.getSpacedPoints(segments);
  rawPts.pop();
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  return rawPts.map((p) => {
    const lx = p.x + localOffsetX;
    const lz = p.y + localOffsetZ;
    const wx = worldCx + lx * cosY + lz * sinY;
    const wz = worldCz - lx * sinY + lz * cosY;
    return new THREE.Vector2(wx, -wz);
  });
}

function createRightClamshellShape(
  totalW: number,
  totalD: number,
  splitX: number
): THREE.Shape {
  const hw = totalW / 2;
  const hd = totalD / 2;
  const r = hd;
  const rightArcCx = hw - r;

  const shape = new THREE.Shape();
  shape.moveTo(splitX, -hd);
  shape.lineTo(rightArcCx, -hd);
  shape.absarc(rightArcCx, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(splitX, hd);
  shape.lineTo(splitX, -hd);
  return shape;
}

/**
 * Evaluates the universal compound-curved 3D pebble surface height at any (x, z).
 * Both the Left Scroller Dome, Right Hinged Clamshell Lid, and Lower Pebble Bowl
 * share this exact super-ellipsoid capsule equation so the closed silhouette forms
 * one unbroken, pillowy Frutiger Aero river-stone pebble.
 */
function evalPebbleDomeFraction(
  x: number,
  z: number,
  spineHalf: number,
  radiusR: number
): number {
  const sx = THREE.MathUtils.clamp(x, -spineHalf, spineHalf);
  const rho = Math.hypot(x - sx, z);
  const u = Math.min(1, rho / Math.max(0.001, radiusR));
  return Math.pow(Math.max(0, 1 - Math.pow(u, 2.12)), 0.52);
}

/**
 * Generates clockwise-from-top 2D perimeter points (x, z) for:
 * - 'full': entire rounded stadium capsule
 * - 'left': left scroller dome lobe (x <= splitX)
 * - 'right': right clamshell dome lid (x >= splitX)
 */
function samplePebblePerimeterLoop(
  mode: 'full' | 'left' | 'right',
  totalW: number,
  totalD: number,
  splitX: number,
  segments = 144
): { x: number; z: number }[] {
  const hw = totalW / 2;
  const hd = totalD / 2;
  const r = hd;
  const cxR = hw - r;
  const cxL = -hw + r;

  // Build THREE.Shape in (x, z) so clockwise in +X/+Z gives T_i = (0, 0, +1) at (+hw, 0)
  const path = new THREE.Path();
  if (mode === 'full') {
    path.moveTo(cxL, -hd);
    path.lineTo(cxR, -hd);
    path.absarc(cxR, 0, r, -Math.PI / 2, Math.PI / 2, false);
    path.lineTo(cxL, hd);
    path.absarc(cxL, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  } else if (mode === 'right') {
    path.moveTo(splitX, -hd);
    path.lineTo(cxR, -hd);
    path.absarc(cxR, 0, r, -Math.PI / 2, Math.PI / 2, false);
    path.lineTo(splitX, hd);
    path.lineTo(splitX, -hd);
  } else {
    path.moveTo(cxL, -hd);
    path.lineTo(splitX, -hd);
    path.lineTo(splitX, hd);
    path.lineTo(cxL, hd);
    path.absarc(cxL, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  }

  const pts = path.getSpacedPoints(segments);
  pts.pop();
  return pts.map((p) => ({ x: p.x, z: p.y }));
}

/**
 * Builds a watertight, compound-curved 3D hollow pebble shell with:
 * - Outer curved super-ellipsoid surface
 * - Inner hollow cavity surface (true optical wall thickness for real refraction!)
 * - Smooth semicircular rounded glass rim lip
 * - Seamless sculpted thumb-scroller eyelid aperture on the left nose
 */
function buildHollowPebbleShellGeometry(opts: {
  mode: 'full' | 'left' | 'right';
  totalW: number;
  totalD: number;
  wallThickness: number;
  splitX: number;
  equatorY: number;
  apexY: number; // > equatorY for upper domes, < equatorY for lower bowl
  sculptLeftScrollerLip: boolean;
  localOffset?: THREE.Vector3;
}): THREE.BufferGeometry {
  const {
    mode,
    totalW,
    totalD,
    wallThickness,
    splitX,
    equatorY,
    apexY,
    sculptLeftScrollerLip,
    localOffset,
  } = opts;

  const isUpper = apexY > equatorY;
  const dirSign = isUpper ? 1 : -1;
  const spineHalf = totalW / 2 - totalD / 2;
  const outerR = totalD / 2;
  const innerW = totalW - wallThickness * 2;
  const innerD = totalD - wallThickness * 2;
  const innerR = innerD / 2;
  const innerSplitX =
    mode === 'right'
      ? splitX + wallThickness * 0.65
      : mode === 'left'
      ? splitX - wallThickness * 0.65
      : splitX;
  const innerApexY = apexY - dirSign * wallThickness;

  const N = 144;
  const M = 26; // radial/vertical dome rings
  const LIP_STEPS = 5; // rounded glass rim lip subdivisions

  const outerLoop = samplePebblePerimeterLoop(mode, totalW, totalD, splitX, N);
  const innerLoop = samplePebblePerimeterLoop(
    mode,
    innerW,
    innerD,
    innerSplitX,
    N
  );

  // Focal spine clamp range so split planes stay razor-planar while rounded ends curve smoothly
  const minFocalX = mode === 'right' ? splitX : -spineHalf;
  const maxFocalX = mode === 'left' ? splitX : spineHalf;
  const minInnerFocalX = mode === 'right' ? innerSplitX : -spineHalf;
  const maxInnerFocalX = mode === 'left' ? innerSplitX : spineHalf;

  // Sculpted aerodynamic eyelid rim height around the left scroller nose (x < -2.46)
  const evalRimY = (x: number) => {
    if (!sculptLeftScrollerLip) return equatorY;
    // Smoothly parts from equatorY (0.11) at x=-2.46 to +-0.148 at x=-2.96 (hugging the 0.25-tall sleek scroller!)
    const mask = smoothstep(-2.46, -2.96, x);
    return equatorY + dirSign * 0.148 * mask;
  };

  // Subtle inward ergonomic cove tuck around the left scroller aperture so the wheel merges into the curve
  const applyNoseCove = (x: number, z: number, theta: number) => {
    if (!sculptLeftScrollerLip) return { x, z };
    const rimProximity = Math.pow(Math.cos(theta), 3.0);
    const mask = smoothstep(-2.52, -3.05, x) * rimProximity;
    if (mask <= 0.0001) return { x, z };
    const sx = -spineHalf;
    const dx = x - sx;
    const dz = z;
    const len = Math.hypot(dx, dz) || 1;
    const tuck = 0.055 * mask;
    return {
      x: x - (dx / len) * tuck,
      z: z - (dz / len) * tuck,
    };
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ox = localOffset?.x ?? 0;
  const oy = localOffset?.y ?? 0;
  const oz = localOffset?.z ?? 0;

  const pushVert = (wx: number, wy: number, wz: number) => {
    positions.push(wx + ox, wy + oy, wz + oz);
    uvs.push((wx + totalW / 2) / totalW, (wz + totalD / 2) / totalD);
  };

  // 1. OUTER SURFACE RINGS: j = 0 (rim) .. M (crown spine)
  const outerBaseIdx = 0;
  for (let j = 0; j <= M; j++) {
    const theta = (j / M) * (Math.PI / 2);
    const lam = Math.cos(theta);
    for (let i = 0; i < N; i++) {
      const bp = outerLoop[i];
      const fx = THREE.MathUtils.clamp(bp.x, minFocalX, maxFocalX);
      const rawX = fx + (bp.x - fx) * lam;
      const rawZ = bp.z * lam;
      const coved = applyNoseCove(rawX, rawZ, theta);
      const rimY = evalRimY(rawX);
      const frac = evalPebbleDomeFraction(rawX, rawZ, spineHalf, outerR);
      // Blend smoothly from exact sculpted rimY at j=0 into full pebble dome arch
      const domeY = equatorY + (apexY - equatorY) * frac;
      const rimWeight = Math.pow(1 - j / M, 3.2);
      const wy = domeY + (rimY - equatorY) * rimWeight;
      pushVert(coved.x, wy, coved.z);
    }
  }

  // 2. INNER HOLLOW CAVITY RINGS: j = 0 (inner rim) .. M (inner crown spine)
  const innerBaseIdx = positions.length / 3;
  for (let j = 0; j <= M; j++) {
    const theta = (j / M) * (Math.PI / 2);
    const lam = Math.cos(theta);
    for (let i = 0; i < N; i++) {
      const bp = innerLoop[i];
      const fx = THREE.MathUtils.clamp(bp.x, minInnerFocalX, maxInnerFocalX);
      const rawX = fx + (bp.x - fx) * lam;
      const rawZ = bp.z * lam;
      const coved = applyNoseCove(rawX, rawZ, theta);
      const rimY = evalRimY(outerLoop[i].x);
      const frac = evalPebbleDomeFraction(rawX, rawZ, spineHalf, innerR);
      const domeY = equatorY + (innerApexY - equatorY) * frac;
      const rimWeight = Math.pow(1 - j / M, 3.2);
      const wy = domeY + (rimY - equatorY) * rimWeight;
      pushVert(coved.x, wy, coved.z);
    }
  }

  // 3. ROUNDED LIQUID-GLASS RIM LIP RINGS: k = 0 (outer j=0) .. LIP_STEPS (inner j=0)
  const lipBaseIdx = positions.length / 3;
  for (let k = 0; k <= LIP_STEPS; k++) {
    const alpha = k / LIP_STEPS;
    const lipArch = Math.sin(alpha * Math.PI) * (wallThickness * 0.24) * -dirSign;
    for (let i = 0; i < N; i++) {
      const oIdx = (outerBaseIdx + i) * 3;
      const iIdx = (innerBaseIdx + i) * 3;
      const lx = THREE.MathUtils.lerp(positions[oIdx], positions[iIdx], alpha);
      const ly =
        THREE.MathUtils.lerp(positions[oIdx + 1], positions[iIdx + 1], alpha) +
        lipArch;
      const lz = THREE.MathUtils.lerp(
        positions[oIdx + 2],
        positions[iIdx + 2],
        alpha
      );
      positions.push(lx, ly, lz);
      uvs.push((lx - ox + totalW / 2) / totalW, (lz - oz + totalD / 2) / totalD);
    }
  }

  const addQuad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (!flip) {
      indices.push(a, b, d, b, c, d);
    } else {
      indices.push(a, d, b, b, d, c);
    }
  };

  // Stitch Outer Surface
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const inxt = (i + 1) % N;
      const v00 = outerBaseIdx + j * N + i;
      const v01 = outerBaseIdx + (j + 1) * N + i;
      const v11 = outerBaseIdx + (j + 1) * N + inxt;
      const v10 = outerBaseIdx + j * N + inxt;
      addQuad(v00, v01, v11, v10, !isUpper);
    }
  }

  // Stitch Inner Surface (flipped normals pointing into hollow interior)
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const inxt = (i + 1) % N;
      const v00 = innerBaseIdx + j * N + i;
      const v01 = innerBaseIdx + (j + 1) * N + i;
      const v11 = innerBaseIdx + (j + 1) * N + inxt;
      const v10 = innerBaseIdx + j * N + inxt;
      addQuad(v00, v01, v11, v10, isUpper);
    }
  }

  // Stitch Rounded Rim Lip
  for (let k = 0; k < LIP_STEPS; k++) {
    for (let i = 0; i < N; i++) {
      const inxt = (i + 1) % N;
      const v00 = lipBaseIdx + k * N + i;
      const v01 = lipBaseIdx + (k + 1) * N + i;
      const v11 = lipBaseIdx + (k + 1) * N + inxt;
      const v10 = lipBaseIdx + k * N + inxt;
      addQuad(v00, v01, v11, v10, isUpper);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Projects a subdivided branding decal mesh directly onto the curved 3D pebble lid dome
 * so laser-etched typography conforms seamlessly to the rounded Frutiger Aero lid curvature.
 */
function buildCurvedLidDecalGeometry(
  widthX: number,
  depthZ: number,
  centerX: number,
  centerZ: number,
  totalW: number,
  totalD: number,
  equatorY: number,
  apexY: number,
  localOffset: THREE.Vector3
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(widthX, depthZ, 28, 22);
  geo.rotateX(-Math.PI / 2);

  const spineHalf = totalW / 2 - totalD / 2;
  const outerR = totalD / 2;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + centerX;
    const wz = pos.getZ(i) + centerZ;
    const frac = evalPebbleDomeFraction(wx, wz, spineHalf, outerR);
    const wy = equatorY + (apexY - equatorY) * frac + 0.008;
    pos.setXYZ(i, wx + localOffset.x, wy + localOffset.y, wz + localOffset.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a precision flagship audiophile stemless IEM earbud (KEPT 100% INTACT!)
 */
function buildSingleBeatsSoloBud(
  side: 'L' | 'R',
  materials: CmfHardwareRig['materials'],
  pvdChamberMat: THREE.MeshPhysicalMaterial,
  goldMat: THREE.MeshStandardMaterial,
  meshTex: THREE.CanvasTexture,
  colorway: ColorwayConfig,
  dockPos: THREE.Vector3,
  dockYaw: number
): BudRig {
  const mirror = side === 'L' ? 1 : -1;
  const root = new THREE.Group();
  root.name = `bud-${side}`;

  const nozzleAxis = new THREE.Vector3(0.28 * mirror, -0.94, 0.16).normalize();
  const nozzleQuat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    nozzleAxis
  );

  // LAYER 07: Precision Two-Tone Anodized Chassis + Machined Control Plate
  const shellGroup = new THREE.Group();

  const bodyGeo = new THREE.SphereGeometry(0.55, 44, 34);
  const posAttr = bodyGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    let vx = posAttr.getX(i);
    let vy = posAttr.getY(i);
    let vz = posAttr.getZ(i);
    vz *= 1.38;
    vx *= 0.91;
    vy *= 0.65;
    if (vy < 0) {
      vx += 0.085 * mirror * (-vy / 0.55);
    }
    posAttr.setXYZ(i, vx, vy, vz);
  }
  bodyGeo.computeVertexNormals();

  const bodyMesh = new THREE.Mesh(bodyGeo, pvdChamberMat);
  bodyMesh.position.set(0, -0.07, 0);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData = {
    interactiveType: side === 'L' ? 'bud-left' : 'bud-right',
    partId: 'shell',
    label: `${side === 'L' ? 'Left' : 'Right'} PVD Acoustic Chamber`,
  };
  shellGroup.add(bodyMesh);

  const collarShape = createStadiumShape(0.82, 1.56);
  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: 0.17,
    bevelEnabled: true,
    bevelThickness: 0.038,
    bevelSize: 0.035,
    bevelSegments: 4,
    curveSegments: 28,
  });
  const collarMesh = new THREE.Mesh(collarGeo, materials.shellMat);
  collarMesh.rotation.x = -Math.PI / 2;
  collarMesh.position.set(0, 0.085, 0);
  collarMesh.castShadow = true;
  collarMesh.receiveShadow = true;
  collarMesh.userData = {
    interactiveType: side === 'L' ? 'bud-left' : 'bud-right',
    partId: 'shell',
    label: `${side === 'L' ? 'Left' : 'Right'} Satin Anodized Chassis`,
  };
  shellGroup.add(collarMesh);

  const titaniumBezelShape = createStadiumShape(0.755, 1.485);
  const titaniumBezelHole = createStadiumShape(0.685, 1.415);
  titaniumBezelShape.holes.push(new THREE.Path(titaniumBezelHole.getPoints(28)));
  const titaniumBezel = new THREE.Mesh(
    new THREE.ExtrudeGeometry(titaniumBezelShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
      curveSegments: 28,
    }),
    materials.dialMetalMat
  );
  titaniumBezel.rotation.x = -Math.PI / 2;
  titaniumBezel.position.set(0, 0.258, 0);
  shellGroup.add(titaniumBezel);

  const seamShape = createStadiumShape(0.695, 1.425);
  const seamMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(seamShape, {
      depth: 0.045,
      bevelEnabled: false,
      curveSegments: 24,
    }),
    materials.socketInteriorMat
  );
  seamMesh.rotation.x = -Math.PI / 2;
  seamMesh.position.set(0, 0.262, 0);
  shellGroup.add(seamMesh);

  const pillBtnShape = createStadiumShape(0.665, 1.395);
  const pillBtnGeo = new THREE.ExtrudeGeometry(pillBtnShape, {
    depth: 0.068,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 3,
    curveSegments: 28,
  });
  const pillBtnMesh = new THREE.Mesh(pillBtnGeo, materials.shellMat);
  pillBtnMesh.rotation.x = -Math.PI / 2;
  pillBtnMesh.position.set(0, 0.285, 0);
  pillBtnMesh.castShadow = true;
  const interactivePillType =
    side === 'L' ? 'touch-dimple-left' : 'touch-dimple-right';
  pillBtnMesh.userData = {
    interactiveType: interactivePillType,
    label: `${side}-Channel Tactile Plate // Trigger Synth`,
  };
  shellGroup.add(pillBtnMesh);

  const decalMat = new THREE.MeshBasicMaterial({
    map: createStemBrandingTexture(side, colorway.badgeTextHex),
    transparent: true,
    depthWrite: false,
  });
  const stemDecalMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.61, 1.24),
    decalMat
  );
  stemDecalMesh.rotation.x = -Math.PI / 2;
  stemDecalMesh.position.set(0, 0.374, 0);
  shellGroup.add(stemDecalMesh);

  const rippleShape = createStadiumShape(0.76, 1.5);
  const rippleHole = createStadiumShape(0.66, 1.4);
  rippleShape.holes.push(rippleHole);
  const rippleMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorway.accentHex),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const touchRipple = new THREE.Mesh(
    new THREE.ShapeGeometry(rippleShape, 28),
    rippleMat
  );
  touchRipple.rotation.x = -Math.PI / 2;
  touchRipple.position.set(0, 0.38, 0);
  shellGroup.add(touchRipple);

  for (const cz of [-0.36, 0.36]) {
    const padCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.078, 0.036, 20),
      materials.socketInteriorMat
    );
    padCollar.position.set(-0.24 * mirror, -0.355, cz);
    const contactPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.058, 0.042, 20),
      goldMat
    );
    contactPad.position.set(-0.24 * mirror, -0.358, cz);
    shellGroup.add(padCollar, contactPad);
  }

  const micMeshMat = new THREE.MeshStandardMaterial({
    map: meshTex,
    metalness: 0.78,
    roughness: 0.36,
  });
  const sideVentFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.038, 0.082, 0.42),
    materials.dialMetalMat
  );
  sideVentFrame.position.set(-0.475 * mirror, 0.055, 0);
  const sideVent = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.056, 0.37),
    micMeshMat
  );
  sideVent.position.set(-0.48 * mirror, 0.055, 0);
  shellGroup.add(sideVentFrame, sideVent);

  const irSensor = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 18, 16),
    new THREE.MeshPhysicalMaterial({
      color: '#050608',
      roughness: 0.04,
      clearcoat: 1.0,
    })
  );
  irSensor.scale.set(0.52, 0.85, 1.3);
  irSensor.position.set(0.38 * mirror, -0.16, -0.22);
  shellGroup.add(irSensor);

  root.add(shellGroup);

  // LAYER 06: 70mAh Silicon-Anode Coin Cell
  const batteryGroup = new THREE.Group();
  const battAlign = new THREE.Group();
  battAlign.quaternion.copy(nozzleQuat);
  const battCell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.31, 0.24, 32),
    new THREE.MeshStandardMaterial({
      color: '#9BA4B4',
      metalness: 0.92,
      roughness: 0.18,
    })
  );
  const battWrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.315, 0.315, 0.08, 32),
    materials.accentMat
  );
  battCell.userData = {
    interactiveType: 'exploded-part',
    partId: 'battery',
    label: '06 // 70mAh Silicon-Anode Micro Cell',
  };
  battAlign.add(battCell, battWrap);
  batteryGroup.add(battAlign);
  batteryGroup.position.set(0.03 * mirror, -0.04, 0.02);
  root.add(batteryGroup);

  // LAYER 05: BES2700 Dual-Core ANC + LDAC DSP PCB
  const pcbGroup = new THREE.Group();
  const pcbAlign = new THREE.Group();
  pcbAlign.quaternion.copy(nozzleQuat);
  const pcbDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.045, 32),
    new THREE.MeshStandardMaterial({
      color: '#0B0E13',
      roughness: 0.32,
      metalness: 0.3,
    })
  );
  const socChip = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.075, 0.24),
    new THREE.MeshStandardMaterial({
      color: '#191C23',
      roughness: 0.22,
      metalness: 0.65,
    })
  );
  socChip.position.y = 0.03;
  const goldTraceRing = new THREE.Mesh(
    new THREE.RingGeometry(0.25, 0.31, 32),
    goldMat
  );
  goldTraceRing.rotation.x = -Math.PI / 2;
  goldTraceRing.position.y = 0.025;
  pcbDisc.userData = {
    interactiveType: 'exploded-part',
    partId: 'pcb',
    label: '05 // BES2700 Dual-Core ANC DSP',
  };
  pcbAlign.add(pcbDisc, socChip, goldTraceRing);
  pcbGroup.add(pcbAlign);
  pcbGroup.position.set(0.06 * mirror, -0.14, 0.04);
  root.add(pcbGroup);

  // LAYER 04: 11mm PVD Titanium-Coated Axial Bass Driver
  const wooferGroup = new THREE.Group();
  const wooferAlign = new THREE.Group();
  wooferAlign.quaternion.copy(nozzleQuat);
  const magnetBasket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.39, 0.33, 0.14, 36),
    new THREE.MeshStandardMaterial({
      color: '#8E96A4',
      metalness: 0.92,
      roughness: 0.2,
    })
  );
  const wooferConeGroup = new THREE.Group();
  const surroundTorus = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.052, 16, 36),
    new THREE.MeshStandardMaterial({
      color: '#181A20',
      roughness: 0.5,
      metalness: 0.15,
    })
  );
  surroundTorus.rotation.x = Math.PI / 2;
  surroundTorus.position.y = 0.075;

  const titaniumDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.42),
    new THREE.MeshPhysicalMaterial({
      color: '#DCE3F0',
      metalness: 0.96,
      roughness: 0.1,
      clearcoat: 0.65,
    })
  );
  titaniumDome.position.y = -0.02;
  magnetBasket.userData = {
    interactiveType: 'exploded-part',
    partId: 'woofer',
    label: '04 // 11mm PVD Titanium Axial Woofer',
  };
  titaniumDome.userData = {
    interactiveType: 'exploded-part',
    partId: 'woofer',
    label: '04 // 11mm PVD Titanium Axial Woofer',
  };
  wooferConeGroup.add(surroundTorus, titaniumDome);
  wooferAlign.add(magnetBasket, wooferConeGroup);
  wooferGroup.add(wooferAlign);
  wooferGroup.position.set(0.09 * mirror, -0.23, 0.06);
  root.add(wooferGroup);

  // LAYER 03: 6mm Micro-Planar Tweeter
  const tweeterGroup = new THREE.Group();
  const tweeterAlign = new THREE.Group();
  tweeterAlign.quaternion.copy(nozzleQuat);
  const planarFrame = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.25, 0.055, 32),
    new THREE.MeshStandardMaterial({
      color: '#C87D4B',
      metalness: 0.92,
      roughness: 0.18,
    })
  );
  const planarFoil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.19, 0.062, 32),
    new THREE.MeshStandardMaterial({
      color: '#EEF2F8',
      metalness: 0.95,
      roughness: 0.1,
    })
  );
  planarFrame.userData = {
    interactiveType: 'exploded-part',
    partId: 'tweeter',
    label: '03 // 6mm Micro-Planar Tweeter',
  };
  tweeterAlign.add(planarFrame, planarFoil);
  tweeterGroup.add(tweeterAlign);
  tweeterGroup.position.set(0.12 * mirror, -0.32, 0.07);
  root.add(tweeterGroup);

  // LAYER 02: Angled Acoustic Nozzle & 316L Etched Honeycomb Damper
  const nozzleGroup = new THREE.Group();
  const nozzleAlign = new THREE.Group();
  nozzleAlign.quaternion.copy(nozzleQuat);
  const nozzleTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.26, 0.28, 28),
    pvdChamberMat
  );
  const damperGrille = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195, 0.195, 0.03, 28),
    micMeshMat
  );
  damperGrille.position.y = 0.14;
  nozzleTube.userData = {
    interactiveType: 'exploded-part',
    partId: 'nozzle',
    label: '02 // 316L Laser-Etched Acoustic Damper',
  };
  damperGrille.userData = {
    interactiveType: 'exploded-part',
    partId: 'nozzle',
    label: '02 // 316L Laser-Etched Acoustic Damper',
  };
  nozzleAlign.add(nozzleTube, damperGrille);
  nozzleGroup.add(nozzleAlign);
  nozzleGroup.position.set(0.15 * mirror, -0.44, 0.09);
  root.add(nozzleGroup);

  // LAYER 01: High-Density Matte Medical Silicone Ear Tip
  const earTipGroup = new THREE.Group();
  const tipAlign = new THREE.Group();
  tipAlign.quaternion.copy(nozzleQuat);

  const tipPoints = [
    new THREE.Vector2(0.145, 0.22),
    new THREE.Vector2(0.22, 0.22),
    new THREE.Vector2(0.36, 0.11),
    new THREE.Vector2(0.41, -0.05),
    new THREE.Vector2(0.38, -0.17),
    new THREE.Vector2(0.33, -0.17),
    new THREE.Vector2(0.22, -0.02),
    new THREE.Vector2(0.19, -0.15),
    new THREE.Vector2(0.145, -0.15),
    new THREE.Vector2(0.145, 0.22),
  ];
  const tipMesh = new THREE.Mesh(
    new THREE.LatheGeometry(tipPoints, 40),
    materials.earTipMat
  );
  tipMesh.castShadow = true;
  tipMesh.receiveShadow = true;
  tipMesh.userData = {
    interactiveType: side === 'L' ? 'bud-left' : 'bud-right',
    partId: 'eartip',
    label: '01 // Matte Medical-Elastomer Acoustic Tip',
  };

  const boreCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.142, 0.142, 0.28, 24),
    new THREE.MeshBasicMaterial({ color: '#050608' })
  );
  boreCore.position.y = 0.04;

  tipAlign.add(tipMesh, boreCore);
  earTipGroup.add(tipAlign);
  earTipGroup.position.set(0.2 * mirror, -0.62, 0.11);
  root.add(earTipGroup);

  const lineStart = nozzleAxis.clone().multiplyScalar(-1.0);
  const lineEnd = nozzleAxis.clone().multiplyScalar(3.5);
  const guideLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([lineStart, lineEnd]),
    new THREE.LineBasicMaterial({
      color: new THREE.Color(colorway.accentHex),
      transparent: true,
      opacity: 0,
    })
  );
  guideLine.position.set(0.06 * mirror, -0.18, 0.04);
  root.add(guideLine);

  const explodedLayers = [
    { id: 'shell', group: shellGroup, offsetScalar: -0.65 },
    { id: 'battery', group: batteryGroup, offsetScalar: -0.05, internalOnly: true },
    { id: 'pcb', group: pcbGroup, offsetScalar: 0.52, internalOnly: true },
    { id: 'woofer', group: wooferGroup, offsetScalar: 1.12, internalOnly: true },
    { id: 'tweeter', group: tweeterGroup, offsetScalar: 1.72, internalOnly: true },
    { id: 'nozzle', group: nozzleGroup, offsetScalar: 2.3 },
    { id: 'eartip', group: earTipGroup, offsetScalar: 2.95 },
  ];

  for (const layer of explodedLayers) {
    layer.group.userData.basePos = layer.group.position.clone();
    if (layer.internalOnly) {
      layer.group.visible = false;
    }
  }

  const dockRot = new THREE.Euler(0, dockYaw, 0);

  const floatPos =
    side === 'L'
      ? new THREE.Vector3(-0.35, 2.25, 0.55)
      : new THREE.Vector3(2.15, 2.25, 0.55);
  const floatRot =
    side === 'L'
      ? new THREE.Euler(0.92, 0.42, -0.35)
      : new THREE.Euler(0.92, -0.42, 0.35);

  const explodedPos =
    side === 'L'
      ? new THREE.Vector3(-1.35, 2.3, 0.45)
      : dockPos.clone();
  const explodedRot =
    side === 'L'
      ? new THREE.Euler(0.08, 0.16, 1.28)
      : dockRot.clone();

  root.position.copy(dockPos);
  root.rotation.copy(dockRot);

  return {
    root,
    dockPos,
    dockRot,
    floatPos,
    floatRot,
    explodedPos,
    explodedRot,
    nozzleAxis,
    touchRipple,
    earTipGroup,
    wooferConeGroup,
    explodedLayers,
    guideLine,
    stemDecalMesh,
  };
}

/**
 * Builds the Rounded Frutiger Aero / Beats-Solo-Style Liquid-Glass Pebble Capsule
 * + Seamlessly Integrated Sleek Equatorial Convex Glide-Scroller
 * + Connected Functional Internal Drivetrain & Gold Bus Harnesses
 */
export function buildCmfHardware(initialColorway: ColorwayConfig): CmfHardwareRig {
  const root = new THREE.Group();

  const matteBump = createMatteGrainBumpTexture();
  const spunMetal = createSpunMetalTexture();
  const meshTex = createAcousticMeshTexture();
  const pcbTex = createInternalPcbTexture();

  // 1. Satin Ceramic-Anodized Aluminum/Composite for Earbud Chassis (UNCHANGED)
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialColorway.shellHex),
    roughness: 0.32,
    metalness: 0.18,
    clearcoat: 0.22,
    clearcoatRoughness: 0.34,
    bumpMap: matteBump,
    bumpScale: 0.0022,
  });

  // 2. FRUTIGER AERO LIQUID-RUBY POLYCARBONATE PEBBLE RESIN
  // Saturated dyed optical resin + wet liquid-glass outer clearcoat + deep Beer-Lambert ruby depth!
  const initialAttenuation = new THREE.Color(
    initialColorway.caseClearHex
  ).multiplyScalar(0.68);
  const caseClearMat = new THREE.MeshPhysicalMaterial({
    color: computeOpticalSurfaceTint(initialColorway.caseClearHex),
    transmission: 0.88,
    opacity: 1.0,
    transparent: false,
    roughness: 0.068,
    metalness: 0.0,
    ior: 1.54,
    thickness: 0.88,
    attenuationColor: initialAttenuation,
    attenuationDistance: 1.05,
    specularIntensity: 1.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    envMapIntensity: 1.55,
  });

  const shellDarkMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialColorway.shellDarkHex),
    roughness: 0.42,
    metalness: 0.18,
    bumpMap: matteBump,
    bumpScale: 0.0025,
  });

  const pvdChamberMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#14171E'),
    roughness: 0.26,
    metalness: 0.76,
    clearcoat: 0.35,
    clearcoatRoughness: 0.2,
  });

  const innerTrayMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialColorway.innerTrayHex),
    roughness: 0.38,
    metalness: 0.18,
    bumpMap: matteBump,
    bumpScale: 0.0018,
  });

  const socketInteriorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#0C080B'),
    roughness: 0.65,
    metalness: 0.14,
  });

  const dialMetalMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialColorway.dialMetalHex),
    map: spunMetal,
    bumpMap: spunMetal,
    bumpScale: 0.0035,
    metalness: 0.96,
    roughness: 0.12,
    clearcoat: 0.82,
    clearcoatRoughness: 0.06,
  });

  const earTipMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialColorway.tipHex),
    roughness: 0.78,
    metalness: 0.02,
    bumpMap: matteBump,
    bumpScale: 0.0022,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialColorway.accentHex),
    roughness: 0.2,
    metalness: 0.25,
    emissive: new THREE.Color(initialColorway.accentHex),
    emissiveIntensity: 0.38,
  });

  const materials = {
    shellMat,
    caseClearMat,
    shellDarkMat,
    innerTrayMat,
    socketInteriorMat,
    dialMetalMat,
    earTipMat,
    accentMat,
  };

  // ============================================================================
  // 1. COMPOUND-CURVED 3D PEBBLE CAPSULE SHELL (Zero Flat Box Walls!)
  // ============================================================================
  const caseGroup = new THREE.Group();
  root.add(caseGroup);

  const CASE_W = 7.08;
  const CASE_D = 3.88;
  const WALL_T = 0.135;
  const SPLIT_X = -0.68;
  const EQUATOR_Y = 0.11;
  const BOWL_BOTTOM_Y = -1.14;
  const DOME_APEX_Y = 0.92;

  // Sleek Equatorial Glide-Scroller Placement (Concentric-blended into left pebble curve!)
  const WHEEL_X = -2.21;
  const WHEEL_Y = EQUATOR_Y;
  const WHEEL_Z = 0.0;
  const WHEEL_RADIUS = 1.38;

  // Symmetrically Nestled Dual Earbud Sockets inside Rounded Right Bay
  const LEFT_DOCK_POS = new THREE.Vector3(0.36, -0.04, 0.0);
  const LEFT_DOCK_YAW = 0.16;
  const RIGHT_DOCK_POS = new THREE.Vector3(2.04, -0.04, 0.0);
  const RIGHT_DOCK_YAW = -0.16;
  const SOCKET_W = 1.44;
  const SOCKET_L = 1.88;

  // 1A) Unified 3D Rounded Lower Pebble Bowl (with sculpted left scroller lower lip!)
  const lowerBowlGeo = buildHollowPebbleShellGeometry({
    mode: 'full',
    totalW: CASE_W,
    totalD: CASE_D,
    wallThickness: WALL_T,
    splitX: SPLIT_X,
    equatorY: EQUATOR_Y,
    apexY: BOWL_BOTTOM_Y,
    sculptLeftScrollerLip: true,
  });
  const lowerBowlMesh = new THREE.Mesh(lowerBowlGeo, caseClearMat);
  lowerBowlMesh.castShadow = true;
  lowerBowlMesh.receiveShadow = true;
  lowerBowlMesh.userData = {
    interactiveType: 'case-body',
    label: 'Liquid-Polycarbonate Pebble Capsule',
  };
  caseGroup.add(lowerBowlMesh);

  // 1B) Seamless Left Scroller Upper Pebble Dome (Continues exact 3D dome curvature over the sleek glide-ring!)
  const leftDomeGeo = buildHollowPebbleShellGeometry({
    mode: 'left',
    totalW: CASE_W,
    totalD: CASE_D,
    wallThickness: WALL_T,
    splitX: SPLIT_X - 0.012,
    equatorY: EQUATOR_Y,
    apexY: DOME_APEX_Y,
    sculptLeftScrollerLip: true,
  });
  const leftDomeMesh = new THREE.Mesh(leftDomeGeo, caseClearMat);
  leftDomeMesh.castShadow = true;
  leftDomeMesh.userData = {
    interactiveType: 'case-body',
    label: 'Sculpted Optical Rotor Dome',
  };
  caseGroup.add(leftDomeMesh);

  // Internal Low-Profile Contoured Titanium Bulkhead Rib at SPLIT_X (Below equator, milled bus pass-through!)
  const spineRib = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.42, 2.2),
    pvdChamberMat
  );
  spineRib.position.set(SPLIT_X - 0.02, -0.28, 0);
  caseGroup.add(spineRib);

  // ============================================================================
  // 1C) CONNECTED FUNCTIONAL INTERNAL ARCHITECTURE (Packaged Inside Curved Bowl!)
  // ============================================================================
  const goldPinMat = new THREE.MeshStandardMaterial({
    color: '#F2C14E',
    metalness: 0.96,
    roughness: 0.14,
  });
  const brassGearMat = new THREE.MeshStandardMaterial({
    color: '#D8A648',
    metalness: 0.93,
    roughness: 0.19,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: '#CD743C',
    metalness: 0.9,
    roughness: 0.22,
  });
  const rfShieldMat = new THREE.MeshPhysicalMaterial({
    color: '#C8D0DC',
    metalness: 0.95,
    roughness: 0.16,
    clearcoat: 0.4,
  });
  const kaptonDarkMat = new THREE.MeshStandardMaterial({
    color: '#161419',
    metalness: 0.35,
    roughness: 0.4,
  });

  // A. CONTOURED RIGID-FLEX MOTHERBOARD (Sized precisely to nest inside the rounded pebble belly at y = -0.68!)
  const PCBA_W = 5.42;
  const PCBA_D = 2.28;
  const pcbaShape = createStadiumShape(PCBA_W, PCBA_D);
  const pcbaMat = new THREE.MeshStandardMaterial({
    map: pcbTex,
    roughness: 0.32,
    metalness: 0.3,
  });
  const mainPcbaGeo = new THREE.ExtrudeGeometry(pcbaShape, {
    depth: 0.048,
    bevelEnabled: false,
    curveSegments: 36,
  });
  const uvAttr = mainPcbaGeo.attributes.uv;
  const posA = mainPcbaGeo.attributes.position;
  for (let i = 0; i < uvAttr.count; i++) {
    const u = (posA.getX(i) + PCBA_W / 2) / PCBA_W;
    const v = (posA.getY(i) + PCBA_D / 2) / PCBA_D;
    uvAttr.setXY(i, u, v);
  }
  const mainPcba = new THREE.Mesh(mainPcbaGeo, pcbaMat);
  mainPcba.rotation.x = -Math.PI / 2;
  mainPcba.position.y = -0.68;
  mainPcba.receiveShadow = true;
  caseGroup.add(mainPcba);

  // Gold Micro-Standoffs securing the Motherboard inside the Pebble Bowl
  for (const [sx, sy, sz] of [
    [-2.15, -0.62, -0.78],
    [-2.15, -0.62, 0.78],
    [-0.95, -0.62, -0.92],
    [-0.95, -0.62, 0.92],
    [2.18, -0.62, -0.74],
    [2.18, -0.62, 0.74],
  ] as [number, number, number][]) {
    const screwHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.025, 16),
      goldPinMat
    );
    screwHead.position.set(sx, sy, sz);
    caseGroup.add(screwHead);
  }

  // B. CONCEALED MESHING 18T BRASS OPTICAL ENCODER PINION GEAR (Tucked below equator at y = -0.11!)
  // Meshes directly with the sleek scroller's lower 36T drive ring (pitch r = 0.72 + 0.30 = 1.02 from WHEEL_X=-2.21)!
  const encoderPinionGear = new THREE.Group();
  encoderPinionGear.position.set(-1.33, -0.11, 0.52);
  caseGroup.add(encoderPinionGear);

  const pinionDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.27, 0.07, 28),
    brassGearMat
  );
  const pinionHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.1, 18),
    dialMetalMat
  );
  encoderPinionGear.add(pinionDisc, pinionHub);

  const PINION_TEETH = 18;
  const pinionToothGeo = new THREE.BoxGeometry(0.038, 0.068, 0.065);
  for (let i = 0; i < PINION_TEETH; i++) {
    const a = (i / PINION_TEETH) * Math.PI * 2;
    const pt = new THREE.Mesh(pinionToothGeo, brassGearMat);
    pt.position.set(Math.cos(a) * 0.29, 0, Math.sin(a) * 0.29);
    pt.rotation.y = -a + Math.PI / 2;
    encoderPinionGear.add(pt);
  }

  // Optical Quadrature IR Sensor Bridge straddling the Pinion Gear
  const optoSensorHousing = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.18, 0.22),
    kaptonDarkMat
  );
  optoSensorHousing.position.set(-1.08, -0.11, 0.68);
  caseGroup.add(optoSensorHousing);

  const sensorDropRibbon = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.08, -0.2, 0.68),
        new THREE.Vector3(-1.02, -0.44, 0.52),
        new THREE.Vector3(-0.92, -0.64, 0.34),
      ]),
      18,
      0.024,
      8,
      false
    ),
    copperMat
  );
  caseGroup.add(sensorDropRibbon);

  // C. SPRING-LOADED RUBY-ROLLER DETENT PAWL ARM (Rides the lower 36T drive ring at r = 0.75!)
  const detentArmGroup = new THREE.Group();
  detentArmGroup.position.set(-1.34, -0.11, -0.62);
  caseGroup.add(detentArmGroup);

  const detentPivotPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.08, 16),
    dialMetalMat
  );
  const detentLeafBeam = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.035, 0.035),
    brassGearMat
  );
  detentLeafBeam.position.set(-0.15, 0.01, 0.09);
  detentLeafBeam.rotation.y = -2.6;
  const detentRubyRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.048, 0.07, 16),
    accentMat
  );
  detentRubyRoller.position.set(-0.29, 0.01, 0.17);
  detentArmGroup.add(detentPivotPost, detentLeafBeam, detentRubyRoller);

  // D. INWARD SIDE-CLICK TACTILE MICROSWITCH (Tucked cleanly beneath inner rotor shroud at y = -0.09!)
  const tactSwitchBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.11, 0.26),
    rfShieldMat
  );
  tactSwitchBody.position.set(-0.74, -0.09, 0);
  caseGroup.add(tactSwitchBody);

  const tactSwitchPlunger = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.045, 16),
    goldPinMat
  );
  tactSwitchPlunger.rotation.z = Math.PI / 2;
  tactSwitchPlunger.position.set(-0.775, -0.09, 0);
  caseGroup.add(tactSwitchPlunger);

  caseGroup.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.68, 0.0, 0.04),
          new THREE.Vector3(-0.66, -0.35, 0.04),
          new THREE.Vector3(-0.62, -0.64, 0.04),
        ]),
        16,
        0.022,
        8,
        false
      ),
      goldPinMat
    )
  );

  // E. CENTRAL BLUETOOTH 5.4 / PMIC DSP MODULE & TOROIDAL COPPER INDUCTOR (y = -0.60)
  const dspShieldCan = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.11, 0.72),
    rfShieldMat
  );
  dspShieldCan.position.set(-0.28, -0.6, 0);
  const powerInductorCoil = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.045, 12, 24),
    copperMat
  );
  powerInductorCoil.rotation.x = Math.PI / 2;
  powerInductorCoil.position.set(-0.28, -0.61, 0.58);
  caseGroup.add(dspShieldCan, powerInductorCoil);

  // F. 3D SCULPTED GOLD & COPPER SIGNAL BUS HARNESSES (Scroller -> Spine -> DSP -> Both Buds!)
  const buildBusHarness = (
    pts: [number, number, number][],
    radius: number,
    mat: THREE.Material
  ) => {
    const curve = new THREE.CatmullRomCurve3(
      pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))
    );
    caseGroup.add(
      new THREE.Mesh(new THREE.TubeGeometry(curve, 28, radius, 10, false), mat)
    );
  };

  for (const zLane of [-0.12, -0.04, 0.04, 0.12]) {
    buildBusHarness(
      [
        [WHEEL_X, -0.44, zLane * 1.2],
        [WHEEL_X + 0.42, -0.63, zLane * 1.1],
        [SPLIT_X, -0.63, zLane],
        [-0.28, -0.63, zLane],
      ],
      0.017,
      Math.abs(zLane) > 0.08 ? copperMat : goldPinMat
    );
  }

  const getWorldPogoXZ = (
    dockPos: THREE.Vector3,
    yaw: number,
    mirrorSign: number,
    localZ: number
  ): [number, number] => {
    const lx = -0.24 * mirrorSign;
    const lz = localZ;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    return [
      dockPos.x + lx * cosY + lz * sinY,
      dockPos.z - lx * sinY + lz * cosY,
    ];
  };

  const [lPogo1X, lPogo1Z] = getWorldPogoXZ(LEFT_DOCK_POS, LEFT_DOCK_YAW, 1, -0.36);
  const [lPogo2X, lPogo2Z] = getWorldPogoXZ(LEFT_DOCK_POS, LEFT_DOCK_YAW, 1, 0.36);
  const [rPogo1X, rPogo1Z] = getWorldPogoXZ(RIGHT_DOCK_POS, RIGHT_DOCK_YAW, -1, -0.36);
  const [rPogo2X, rPogo2Z] = getWorldPogoXZ(RIGHT_DOCK_POS, RIGHT_DOCK_YAW, -1, 0.36);

  buildBusHarness(
    [
      [-0.14, -0.63, -0.09],
      [0.0, -0.63, lPogo1Z],
      [lPogo1X, -0.61, lPogo1Z],
      [lPogo1X, -0.44, lPogo1Z],
    ],
    0.022,
    goldPinMat
  );
  buildBusHarness(
    [
      [-0.14, -0.63, 0.09],
      [0.0, -0.63, lPogo2Z],
      [lPogo2X, -0.61, lPogo2Z],
      [lPogo2X, -0.44, lPogo2Z],
    ],
    0.022,
    copperMat
  );
  buildBusHarness(
    [
      [-0.1, -0.63, -0.14],
      [1.2, -0.63, -0.45],
      [rPogo1X, -0.61, rPogo1Z],
      [rPogo1X, -0.44, rPogo1Z],
    ],
    0.022,
    goldPinMat
  );
  buildBusHarness(
    [
      [-0.1, -0.63, 0.14],
      [1.2, -0.63, 0.45],
      [rPogo2X, -0.61, rPogo2Z],
      [rPogo2X, -0.44, rPogo2Z],
    ],
    0.022,
    copperMat
  );

  // Nested 460mAh Foil Battery Cell tucked inside lower curved pebble belly (y = -0.82)
  const internalBattery = new THREE.Mesh(
    new THREE.BoxGeometry(1.96, 0.09, 1.12),
    kaptonDarkMat
  );
  internalBattery.position.set(1.18, -0.81, 0);
  const batteryStripe = new THREE.Mesh(
    new THREE.BoxGeometry(1.97, 0.095, 0.14),
    accentMat
  );
  batteryStripe.position.set(1.18, -0.808, 0.32);
  caseGroup.add(internalBattery, batteryStripe);

  // G. SEQUENTIAL OPTICAL TELEMETRY SIGNAL NODES (Pulse live from Scroller -> DSP -> L & R Pogo Sockets!)
  const signalPulseNodes: THREE.Mesh[] = [];
  const nodeCoords: [number, number, number][] = [
    [-1.72, -0.61, 0.0],
    [-1.18, -0.61, 0.0],
    [SPLIT_X, -0.61, 0.0],
    [-0.28, -0.53, 0.0],
    [lPogo1X, -0.59, lPogo1Z],
    [lPogo2X, -0.59, lPogo2Z],
    [rPogo1X, -0.59, rPogo1Z],
    [rPogo2X, -0.59, rPogo2Z],
  ];
  const signalNodeGeo = new THREE.BoxGeometry(0.08, 0.04, 0.08);
  for (const [nx, ny, nz] of nodeCoords) {
    const nodeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialColorway.accentHex),
      emissive: new THREE.Color(initialColorway.accentHex),
      emissiveIntensity: 0.35,
      roughness: 0.2,
    });
    const nodeMesh = new THREE.Mesh(signalNodeGeo, nodeMat);
    nodeMesh.position.set(nx, ny, nz);
    caseGroup.add(nodeMesh);
    signalPulseNodes.push(nodeMesh);
  }

  // ============================================================================
  // 1D) SMOOTH MOLDED CRADLE DECK, SOCKET CUPS & SLEEK ARCH BULKHEAD SEAL
  // ============================================================================
  const spineHalfForArch = CASE_W / 2 - CASE_D / 2;

  const createContouredArchShape = (
    xPlane: number,
    halfZ: number,
    topApexY: number,
    bottomCenterY: number,
    bottomEdgeY: number,
    samples = 64
  ): THREE.Shape => {
    const s = new THREE.Shape();
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const z = -halfZ + u * halfZ * 2;
      const frac = evalPebbleDomeFraction(xPlane, z, spineHalfForArch, halfZ);
      const y = bottomEdgeY + (topApexY - bottomEdgeY) * frac;
      if (i === 0) s.moveTo(z, y);
      else s.lineTo(z, y);
    }
    for (let i = samples; i >= 0; i--) {
      const u = i / samples;
      const z = -halfZ + u * halfZ * 2;
      const edgeT = Math.pow(Math.abs(z) / Math.max(0.001, halfZ), 3.4);
      const yBot = THREE.MathUtils.lerp(bottomCenterY, bottomEdgeY, edgeT);
      s.lineTo(z, yBot);
    }
    s.closePath();
    return s;
  };

  // Extended flush cradle deck meeting inner bowl glass & tucking seamlessly beneath the arch bulkhead
  const deckShape = createRightClamshellShape(
    CASE_W - WALL_T * 2 + 0.015,
    CASE_D - WALL_T * 2 + 0.015,
    SPLIT_X - 0.04
  );

  const leftHolePts = createWorldAlignedStadiumPts(
    LEFT_DOCK_POS.x,
    LEFT_DOCK_POS.z,
    LEFT_DOCK_YAW,
    SOCKET_W,
    SOCKET_L,
    0.05,
    0.02
  );
  const rightHolePts = createWorldAlignedStadiumPts(
    RIGHT_DOCK_POS.x,
    RIGHT_DOCK_POS.z,
    RIGHT_DOCK_YAW,
    SOCKET_W,
    SOCKET_L,
    -0.05,
    0.02
  );
  deckShape.holes.push(new THREE.Path(leftHolePts), new THREE.Path(rightHolePts));

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.105,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 4,
    curveSegments: 44,
  });
  const innerDeck = new THREE.Mesh(deckGeo, innerTrayMat);
  innerDeck.rotation.x = -Math.PI / 2;
  innerDeck.position.y = -0.015;
  innerDeck.receiveShadow = true;
  caseGroup.add(innerDeck);

  // Precision Dark PVD Perimeter Seal Gasket around the Right Bay Equator Rim (Zero edge gap!)
  const bayRimOuter = createRightClamshellShape(
    CASE_W - WALL_T * 2 + 0.025,
    CASE_D - WALL_T * 2 + 0.025,
    SPLIT_X - 0.022
  );
  const bayRimInner = createRightClamshellShape(
    CASE_W - WALL_T * 2 - 0.075,
    CASE_D - WALL_T * 2 - 0.075,
    SPLIT_X + 0.035
  );
  bayRimOuter.holes.push(new THREE.Path(bayRimInner.getPoints(64)));
  const bayRimGasket = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bayRimOuter, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 44,
    }),
    pvdChamberMat
  );
  bayRimGasket.rotation.x = -Math.PI / 2;
  bayRimGasket.position.y = EQUATOR_Y - 0.016;
  caseGroup.add(bayRimGasket);

  // Sleek Sculpted Left Rotor Bay Cowling (Frames the optical rotor cleanly under the left translucent dome!)
  const leftCowlOuterPts = samplePebblePerimeterLoop(
    'left',
    CASE_W - WALL_T * 2 + 0.01,
    CASE_D - WALL_T * 2 + 0.01,
    SPLIT_X - 0.025,
    96
  );
  const leftCowlShape = new THREE.Shape(
    leftCowlOuterPts.map((p) => new THREE.Vector2(p.x, -p.z)).reverse()
  );
  // Circular rotor well aperture centered at WHEEL_X (note shape Y = -worldZ)
  const rotorWellPath = new THREE.Path();
  rotorWellPath.absarc(WHEEL_X, 0, 1.07, 0, Math.PI * 2, true);
  leftCowlShape.holes.push(rotorWellPath);

  // Subtle watchmaker's encoder pinion sight-aperture so the meshing brass gear reads intentionally
  const pinionWindowPath = new THREE.Path();
  pinionWindowPath.absarc(-1.33, -0.52, 0.31, 0, Math.PI * 2, true);
  leftCowlShape.holes.push(pinionWindowPath);

  const leftCowlMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(leftCowlShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
      curveSegments: 36,
    }),
    pvdChamberMat
  );
  leftCowlMesh.rotation.x = -Math.PI / 2;
  leftCowlMesh.position.y = -0.025;
  leftCowlMesh.receiveShadow = true;
  caseGroup.add(leftCowlMesh);

  // Brushed Titanium Bezel Ring framing the watchmaker's pinion sight-window
  const pinionBezel = new THREE.Mesh(
    new THREE.RingGeometry(0.305, 0.345, 36),
    dialMetalMat
  );
  pinionBezel.rotation.x = -Math.PI / 2;
  pinionBezel.position.set(-1.33, 0.032, 0.52);
  caseGroup.add(pinionBezel);

  // SLEEK CONTOURED ARCH BULKHEAD WALL Sealing the Open Left Dome Arch at SPLIT_X!
  const ARCH_X = SPLIT_X - 0.012;
  const ARCH_HALF_Z = CASE_D / 2 - WALL_T - 0.004;
  const ARCH_TOP_Y = DOME_APEX_Y - WALL_T + 0.008;

  // 1) Recessed Satin PVD Hermetic Arch Bulkhead Panel (Seals 100% of the open arch cavern!)
  const bulkheadPanelShape = createContouredArchShape(
    ARCH_X,
    ARCH_HALF_Z,
    ARCH_TOP_Y,
    -0.03,
    EQUATOR_Y - 0.005,
    72
  );
  const bulkheadPanelGeo = new THREE.ExtrudeGeometry(bulkheadPanelShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  bulkheadPanelGeo.rotateY(Math.PI / 2);
  const bulkheadPanelMesh = new THREE.Mesh(bulkheadPanelGeo, pvdChamberMat);
  bulkheadPanelMesh.position.x = ARCH_X - 0.068;
  bulkheadPanelMesh.castShadow = true;
  bulkheadPanelMesh.receiveShadow = true;
  caseGroup.add(bulkheadPanelMesh);

  // 2) Flush CNC-Machined Brushed Titanium Outer Arch Collar Frame
  const archBezelOuter = createContouredArchShape(
    ARCH_X,
    ARCH_HALF_Z + 0.003,
    ARCH_TOP_Y + 0.004,
    0.078,
    EQUATOR_Y - 0.002,
    72
  );
  const archBezelInner = createContouredArchShape(
    ARCH_X,
    ARCH_HALF_Z - 0.085,
    ARCH_TOP_Y - 0.068,
    0.132,
    EQUATOR_Y + 0.024,
    64
  );
  archBezelOuter.holes.push(
    new THREE.Path(archBezelInner.getPoints(64).reverse())
  );
  const archBezelGeo = new THREE.ExtrudeGeometry(archBezelOuter, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  archBezelGeo.rotateY(Math.PI / 2);
  const archBezelMesh = new THREE.Mesh(archBezelGeo, dialMetalMat);
  archBezelMesh.position.x = ARCH_X - 0.026;
  caseGroup.add(archBezelMesh);

  // 3) Inset Architectural Telemetry Bus Light-Slit & Anodized Datum Louvers on Bulkhead Face
  const busSlitBezelShape = createStadiumShape(0.96, 0.075, 0.037);
  const busSlitBezelGeo = new THREE.ExtrudeGeometry(busSlitBezelShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  busSlitBezelGeo.rotateY(Math.PI / 2);
  const busSlitBezel = new THREE.Mesh(busSlitBezelGeo, dialMetalMat);
  busSlitBezel.position.set(ARCH_X - 0.016, 0.34, 0);
  caseGroup.add(busSlitBezel);

  const busSlitCoreShape = createStadiumShape(0.84, 0.026, 0.013);
  const busSlitCoreGeo = new THREE.ExtrudeGeometry(busSlitCoreShape, {
    depth: 0.014,
    bevelEnabled: false,
  });
  busSlitCoreGeo.rotateY(Math.PI / 2);
  const busSlitCore = new THREE.Mesh(busSlitCoreGeo, accentMat);
  busSlitCore.position.set(ARCH_X - 0.015, 0.34, 0);
  caseGroup.add(busSlitCore);

  for (const ribY of [0.22, 0.47, 0.56]) {
    const ribW = ribY > 0.5 ? 1.15 : ribY > 0.4 ? 1.65 : 2.25;
    const louver = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, 0.012, ribW),
      innerTrayMat
    );
    louver.position.set(ARCH_X - 0.011, ribY, 0);
    caseGroup.add(louver);
  }

  const buildMoldedSocketCup = (
    dockPos: THREE.Vector3,
    yaw: number,
    mirrorSign: number
  ) => {
    const cupGroup = new THREE.Group();
    cupGroup.position.set(dockPos.x, 0, dockPos.z);
    cupGroup.rotation.y = yaw;

    const sleeveOuter = createStadiumShape(SOCKET_W + 0.12, SOCKET_L + 0.12);
    const sleeveInner = createStadiumShape(SOCKET_W - 0.01, SOCKET_L - 0.01);
    sleeveOuter.holes.push(new THREE.Path(sleeveInner.getPoints(36)));

    const sleeveMesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(sleeveOuter, {
        depth: 0.44,
        bevelEnabled: true,
        bevelThickness: 0.016,
        bevelSize: 0.015,
        bevelSegments: 3,
        curveSegments: 28,
      }),
      innerTrayMat
    );
    sleeveMesh.rotation.x = -Math.PI / 2;
    sleeveMesh.position.set(0.05 * mirrorSign, -0.46, -0.02);
    sleeveMesh.receiveShadow = true;
    cupGroup.add(sleeveMesh);

    const floorShape = createStadiumShape(SOCKET_W + 0.04, SOCKET_L + 0.04);
    const cupFloor = new THREE.Mesh(
      new THREE.ExtrudeGeometry(floorShape, { depth: 0.035, bevelEnabled: false }),
      socketInteriorMat
    );
    cupFloor.rotation.x = -Math.PI / 2;
    cupFloor.position.set(0.05 * mirrorSign, -0.48, -0.02);
    cupGroup.add(cupFloor);

    // Gold-Plated Pogo Barrels rising from Motherboard (-0.65) through Socket Floor to Earbud Contacts (-0.38)!
    for (const pz of [-0.36, 0.36]) {
      const pogoRiserSleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.058, 0.068, 0.24, 18),
        pvdChamberMat
      );
      pogoRiserSleeve.position.set(-0.24 * mirrorSign, -0.54, pz);

      const pogoGoldBarrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.32, 18),
        goldPinMat
      );
      pogoGoldBarrel.position.set(-0.24 * mirrorSign, -0.51, pz);

      cupGroup.add(pogoRiserSleeve, pogoGoldBarrel);
    }

    caseGroup.add(cupGroup);
  };

  buildMoldedSocketCup(LEFT_DOCK_POS, LEFT_DOCK_YAW, 1);
  buildMoldedSocketCup(RIGHT_DOCK_POS, RIGHT_DOCK_YAW, -1);

  // Beats-Solo-Style Front Center Pairing Contacts / Sensor Window on Inner Deck (Matches 2nd Attachment!)
  const centerBridgeRecess = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.025, 0.34),
    socketInteriorMat
  );
  centerBridgeRecess.position.set(1.2, 0.092, 0.92);
  caseGroup.add(centerBridgeRecess);
  for (const bx of [1.11, 1.29]) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.03, 0.18),
      accentMat
    );
    bar.position.set(bx, 0.098, 0.92);
    caseGroup.add(bar);
  }

  // Internal Diffused Status Light-Pipe (Glows softly THROUGH the translucent ruby pebble front wall — zero ugly exterior sticker!)
  const statusLedMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    emissive: new THREE.Color(initialColorway.accentHex),
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });
  const statusLed = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.028, 0.18, 8, 16),
    statusLedMat
  );
  statusLed.rotation.z = Math.PI / 2;
  statusLed.position.set(1.2, -0.08, CASE_D / 2 - 0.15);
  caseGroup.add(statusLed);

  // Sleek Flush Rear Hinge & Recessed Rear USB-C Port nestled into curved pebble back
  const hingeBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.062, 2.05, 24),
    dialMetalMat
  );
  hingeBarrel.rotation.z = Math.PI / 2;
  hingeBarrel.position.set(1.2, EQUATOR_Y, -CASE_D / 2 + 0.04);
  caseGroup.add(hingeBarrel);

  const usbcGroup = new THREE.Group();
  usbcGroup.position.set(1.2, -0.34, -CASE_D / 2 + 0.1);
  const usbcCollar = new THREE.Mesh(
    new THREE.ExtrudeGeometry(createStadiumShape(0.74, 0.25), {
      depth: 0.05,
      bevelEnabled: false,
    }),
    dialMetalMat
  );
  const usbcHole = new THREE.Mesh(
    new THREE.ExtrudeGeometry(createStadiumShape(0.64, 0.16), {
      depth: 0.065,
      bevelEnabled: false,
    }),
    new THREE.MeshBasicMaterial({ color: '#050608' })
  );
  usbcHole.position.z = -0.01;
  const usbcTongue = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.038, 0.05),
    goldPinMat
  );
  usbcTongue.position.z = 0.008;
  usbcGroup.add(usbcCollar, usbcHole, usbcTongue);
  caseGroup.add(usbcGroup);

  // ============================================================================
  // 2. SLEEK EQUATORIAL CONVEX LIQUID-TITANIUM & RUBY-HALO GLIDE SCROLLER
  //    (Zero spiky cog teeth, zero gaping hole, flush optical rotor under dome!)
  // ============================================================================
  const smartDialGroup = new THREE.Group();
  smartDialGroup.position.set(WHEEL_X, WHEEL_Y, WHEEL_Z);
  caseGroup.add(smartDialGroup);

  // Concealed Lower Precision Gold Spindle connecting wheel down into Main PCBA (-0.68)
  // (Stops flush at y = +0.10 inside the wheel so NO brass post sticks up into the dome!)
  const spindleShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.13, 0.84, 28),
    goldPinMat
  );
  spindleShaft.position.y = -0.36;
  smartDialGroup.add(spindleShaft);

  const smartDialWheel = new THREE.Group();
  smartDialGroup.add(smartDialWheel);

  // Smooth Aerodynamic Convex-Edge Toroidal Glide Disc (Follows the rounded pebble contour!)
  // Total height = 0.252 (local y in [-0.126, +0.126]), hugging the sculpted [-0.038, +0.258] ruby lips!
  const sleekWheelProfile: THREE.Vector2[] = [];
  const RIM_STEPS = 20;
  const innerHubR = 0.22;
  const maxRimR = WHEEL_RADIUS;
  const shoulderR = WHEEL_RADIUS - 0.16;
  const halfH = 0.124;

  sleekWheelProfile.push(new THREE.Vector2(innerHubR, -halfH));
  sleekWheelProfile.push(new THREE.Vector2(shoulderR, -halfH));
  // Smooth convex barrel arc from bottom shoulder (-halfH) through equator (0, maxRimR) to top shoulder (+halfH)
  for (let s = 0; s <= RIM_STEPS; s++) {
    const ang = -Math.PI / 2 + (s / RIM_STEPS) * Math.PI;
    // Recessed micro-channel right at equator (ang ~ 0) for the inlaid glowing ruby halo ring!
    const notch = Math.exp(-Math.pow(ang / 0.18, 2)) * 0.016;
    const r = shoulderR + Math.cos(ang) * (maxRimR - shoulderR) - notch;
    const y = Math.sin(ang) * halfH;
    sleekWheelProfile.push(new THREE.Vector2(r, y));
  }
  sleekWheelProfile.push(new THREE.Vector2(1.08, halfH));
  sleekWheelProfile.push(new THREE.Vector2(1.04, halfH - 0.025));
  sleekWheelProfile.push(new THREE.Vector2(0.36, halfH - 0.025));
  sleekWheelProfile.push(new THREE.Vector2(0.34, halfH));
  sleekWheelProfile.push(new THREE.Vector2(innerHubR, halfH));

  const wheelCore = new THREE.Mesh(
    new THREE.LatheGeometry(sleekWheelProfile, 96),
    dialMetalMat
  );
  wheelCore.castShadow = true;
  wheelCore.receiveShadow = true;
  wheelCore.userData = {
    interactiveType: 'smart-dial',
    label: 'Equatorial Glide Ring // Scroll Volume · Click Inward',
  };
  smartDialWheel.add(wheelCore);

  // Flush Inlaid Glowing Frutiger-Aero Ruby Light-Ring around the Scroller Equator!
  const equatorialHaloRing = new THREE.Mesh(
    new THREE.TorusGeometry(WHEEL_RADIUS - 0.016, 0.016, 16, 96),
    accentMat
  );
  equatorialHaloRing.rotation.x = Math.PI / 2;
  equatorialHaloRing.userData = {
    interactiveType: 'smart-dial',
    label: 'Equatorial Glide Ring // Scroll Volume · Click Inward',
  };
  smartDialWheel.add(equatorialHaloRing);

  // 36 Ultra-Sleek Flush Micro-Traction Grooves (Subtle satin ribs so spin motion reads crisply without cog teeth!)
  const ribGeo = new THREE.CapsuleGeometry(0.0075, 0.065, 4, 8);
  const RIB_COUNT = 36;
  for (let i = 0; i < RIB_COUNT; i++) {
    const angle = (i / RIB_COUNT) * Math.PI * 2;
    const isIndex = i === 0;
    const rib = new THREE.Mesh(
      ribGeo,
      isIndex ? accentMat : pvdChamberMat
    );
    rib.scale.set(isIndex ? 1.6 : 1, 1, 0.55);
    rib.position.set(
      Math.cos(angle) * (WHEEL_RADIUS - 0.003),
      0,
      Math.sin(angle) * (WHEEL_RADIUS - 0.003)
    );
    rib.rotation.y = -angle;
    rib.userData = {
      interactiveType: 'smart-dial',
      label: 'Equatorial Glide Ring // Scroll Volume · Click Inward',
    };
    smartDialWheel.add(rib);
  }

  // Flush Obsidian-Sapphire Optical Rotor Disc under the Curved Left Ruby Dome (Sleek minimal halo + single laser needle!)
  const sapphireRotorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0E0D12'),
    roughness: 0.08,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const opticalRotorDisc = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 1.05, 72),
    sapphireRotorMat
  );
  opticalRotorDisc.rotation.x = -Math.PI / 2;
  opticalRotorDisc.position.y = halfH - 0.022;
  smartDialWheel.add(opticalRotorDisc);

  // Flush Brushed Titanium Center Cap (Zero protruding turret!)
  const centerCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.02, 48),
    dialMetalMat
  );
  centerCap.position.y = halfH - 0.008;
  smartDialWheel.add(centerCap);

  // Delicate Concentric Optical Halo Ring + Single Luminous Laser Index Line on Top Rotor
  const opticalHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.705, 72),
    dialMetalMat
  );
  opticalHalo.rotation.x = -Math.PI / 2;
  opticalHalo.position.y = halfH - 0.019;
  smartDialWheel.add(opticalHalo);

  const laserIndexNeedle = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.012, 0.56),
    accentMat
  );
  laserIndexNeedle.position.set(0, halfH - 0.016, 0.7);
  smartDialWheel.add(laserIndexNeedle);

  // 12 Minimal Micro-Tick Marks around Optical Rotor
  for (let s = 1; s < 12; s++) {
    const ang = (s / 12) * Math.PI * 2;
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.008, 0.16),
      dialMetalMat
    );
    tick.position.set(Math.sin(ang) * 0.9, halfH - 0.018, Math.cos(ang) * 0.9);
    tick.rotation.y = ang;
    smartDialWheel.add(tick);
  }

  // Concealed Lower 36-Tooth Brass Drive Gear under the Wheel (Tucked at world y = -0.11 inside lower bowl, meshing with encoderPinionGear!)
  const driveGearDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 0.7, 0.065, 48),
    brassGearMat
  );
  driveGearDisc.position.y = -0.22;
  smartDialWheel.add(driveGearDisc);

  const DRIVE_TEETH = 36;
  const driveToothGeo = new THREE.BoxGeometry(0.038, 0.062, 0.07);
  for (let i = 0; i < DRIVE_TEETH; i++) {
    const a = (i / DRIVE_TEETH) * Math.PI * 2;
    const dtMesh = new THREE.Mesh(driveToothGeo, brassGearMat);
    dtMesh.position.set(Math.cos(a) * 0.73, -0.22, Math.sin(a) * 0.73);
    dtMesh.rotation.y = -a + Math.PI / 2;
    smartDialWheel.add(dtMesh);
  }

  // Optional Braided Paracord Lanyard Loop anchored cleanly to rear-left pebble contour
  const lanyardGroup = new THREE.Group();
  lanyardGroup.position.set(-1.95, -0.35, -CASE_D / 2 + 0.08);
  lanyardGroup.rotation.y = Math.PI;

  const eyeletAnchor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.12, 20),
    dialMetalMat
  );
  eyeletAnchor.rotation.x = Math.PI / 2;
  lanyardGroup.add(eyeletAnchor);

  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.06, 0, 0),
    new THREE.Vector3(-0.38, -0.04, 0.6),
    new THREE.Vector3(-0.46, -0.08, 1.45),
    new THREE.Vector3(0, -0.1, 1.8),
    new THREE.Vector3(0.46, -0.08, 1.45),
    new THREE.Vector3(0.38, -0.04, 0.6),
    new THREE.Vector3(0.06, 0, 0),
  ]);
  const cordMesh = new THREE.Mesh(
    new THREE.TubeGeometry(cordCurve, 44, 0.055, 14, false),
    accentMat
  );
  cordMesh.castShadow = true;

  const cordClasp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.26, 20),
    pvdChamberMat
  );
  cordClasp.rotation.x = Math.PI / 2;
  cordClasp.position.set(0, -0.03, 0.38);
  lanyardGroup.add(cordMesh, cordClasp);
  lanyardGroup.visible = false;
  caseGroup.add(lanyardGroup);

  // ============================================================================
  // 3. COMPOUND-CURVED HINGED CLAMSHELL PEBBLE DOME LID (Matches 2nd Attachment!)
  // ============================================================================
  const HINGE_Z = -CASE_D / 2 + 0.08;
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, EQUATOR_Y, HINGE_Z);
  caseGroup.add(lidPivot);

  const lidLocalOffset = new THREE.Vector3(0, -EQUATOR_Y, -HINGE_Z);

  const rightLidDomeGeo = buildHollowPebbleShellGeometry({
    mode: 'right',
    totalW: CASE_W,
    totalD: CASE_D,
    wallThickness: WALL_T,
    splitX: SPLIT_X + 0.012,
    equatorY: EQUATOR_Y,
    apexY: DOME_APEX_Y,
    sculptLeftScrollerLip: false,
    localOffset: lidLocalOffset,
  });
  const lidDomeMesh = new THREE.Mesh(rightLidDomeGeo, caseClearMat);
  lidDomeMesh.castShadow = true;
  lidDomeMesh.userData = {
    interactiveType: 'case-lid',
    label: 'Liquid-Polycarbonate Dome Lid // Click to Open/Close',
  };
  lidPivot.add(lidDomeMesh);

  // Translucent Optical End-Wall Capping the Hinged Lid's Left Arch Face (Zero hollow open edge when open!)
  const LID_ARCH_X = SPLIT_X + 0.014;
  const lidArchCapShape = createContouredArchShape(
    LID_ARCH_X,
    CASE_D / 2 - WALL_T * 0.52,
    DOME_APEX_Y - WALL_T * 0.48,
    EQUATOR_Y + 0.004,
    EQUATOR_Y + 0.004,
    72
  );
  const lidArchCapGeo = new THREE.ExtrudeGeometry(lidArchCapShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  lidArchCapGeo.rotateY(Math.PI / 2);
  const lidArchCapMesh = new THREE.Mesh(lidArchCapGeo, caseClearMat);
  lidArchCapMesh.position.set(
    LID_ARCH_X + lidLocalOffset.x,
    lidLocalOffset.y,
    lidLocalOffset.z
  );
  lidArchCapMesh.userData = {
    interactiveType: 'case-lid',
    label: 'Liquid-Polycarbonate Dome Lid // Click to Open/Close',
  };
  lidPivot.add(lidArchCapMesh);

  // Molded Translucent Inner Front Latch Tab inside the Dome Lid (Just like Beats Solo Buds in 2nd Attachment!)
  const latchTabShape = createStadiumShape(0.96, 0.14, 0.07);
  const latchTabGeo = new THREE.ExtrudeGeometry(latchTabShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  const latchTabMesh = new THREE.Mesh(latchTabGeo, caseClearMat);
  latchTabMesh.position.set(
    1.2 + lidLocalOffset.x,
    0.04,
    CASE_D / 2 - WALL_T - 0.03 + lidLocalOffset.z
  );
  lidPivot.add(latchTabMesh);

  // Surface-Conforming Laser Branding Decal projected smoothly across the Curved Dome!
  const lidDecalMat = new THREE.MeshBasicMaterial({
    map: createCaseLidBrandingTexture('', initialColorway.badgeTextHex),
    transparent: true,
    depthWrite: false,
  });
  const lidDecalGeo = buildCurvedLidDecalGeometry(
    3.1,
    2.25,
    1.28,
    0.0,
    CASE_W,
    CASE_D,
    EQUATOR_Y,
    DOME_APEX_Y,
    lidLocalOffset
  );
  const lidDecalMesh = new THREE.Mesh(lidDecalGeo, lidDecalMat);
  lidPivot.add(lidDecalMesh);

  // ============================================================================
  // 4. LEFT & RIGHT PRECISION TWO-TONE AUDIOPHILE EARBUDS (100% PRESERVED!)
  // ============================================================================
  const leftBud = buildSingleBeatsSoloBud(
    'L',
    materials,
    pvdChamberMat,
    goldPinMat,
    meshTex,
    initialColorway,
    LEFT_DOCK_POS,
    LEFT_DOCK_YAW
  );
  const rightBud = buildSingleBeatsSoloBud(
    'R',
    materials,
    pvdChamberMat,
    goldPinMat,
    meshTex,
    initialColorway,
    RIGHT_DOCK_POS,
    RIGHT_DOCK_YAW
  );
  root.add(leftBud.root, rightBud.root);

  const updateBranding = (colorway: ColorwayConfig, engraving: string) => {
    const lidMat = lidDecalMesh.material as THREE.MeshBasicMaterial;
    if (lidMat.map) lidMat.map.dispose();
    lidMat.map = createCaseLidBrandingTexture(engraving, colorway.badgeTextHex);
    lidMat.needsUpdate = true;

    const lMat = leftBud.stemDecalMesh.material as THREE.MeshBasicMaterial;
    if (lMat.map) lMat.map.dispose();
    lMat.map = createStemBrandingTexture('L', colorway.badgeTextHex);
    lMat.needsUpdate = true;

    const rMat = rightBud.stemDecalMesh.material as THREE.MeshBasicMaterial;
    if (rMat.map) rMat.map.dispose();
    rMat.map = createStemBrandingTexture('R', colorway.badgeTextHex);
    rMat.needsUpdate = true;

    (leftBud.touchRipple.material as THREE.MeshBasicMaterial).color.set(
      colorway.accentHex
    );
    (rightBud.touchRipple.material as THREE.MeshBasicMaterial).color.set(
      colorway.accentHex
    );
    (leftBud.guideLine.material as THREE.LineBasicMaterial).color.set(
      colorway.accentHex
    );
    (rightBud.guideLine.material as THREE.LineBasicMaterial).color.set(
      colorway.accentHex
    );
  };

  const updateTipSize = (size: EarTipSize) => {
    const scale = size === 'S' ? 0.86 : size === 'M' ? 1.0 : 1.1;
    leftBud.earTipGroup.scale.setScalar(scale);
    rightBud.earTipGroup.scale.setScalar(scale);
  };

  return {
    root,
    caseGroup,
    lidPivot,
    smartDialGroup,
    smartDialWheel,
    encoderPinionGear,
    detentArmGroup,
    tactSwitchPlunger,
    signalPulseNodes,
    lanyardGroup,
    statusLedMat,
    lidDecalMesh,
    leftBud,
    rightBud,
    materials,
    updateBranding,
    updateTipSize,
  };
}
