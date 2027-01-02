import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { motion } from 'framer-motion';
import { soundEngine } from '../audio/SoundEngine';
import {
  buildCmfHardware,
  computeOpticalSurfaceTint,
} from '../three/buildCmfHardware';
import {
  createCyberPixelMatrixTextures,
  createCyberSoftTouchDimpleTextures,
  createCyberSynthRibTextures,
  createStudioContactShadowTexture,
} from '../three/proceduralTextures';
import { COLORWAYS, ColorwayId, EarTipSize } from '../types/product';
import {
  applyStageCameraOffset,
  CAMERA_TARGETS,
  computeOptimalStudioPixelRatio,
} from './EarbudsScene3D';

export type LogoPlayMode = 'gyro' | 'bounce' | 'explode' | 'party';

interface IntroLogoSplash3DProps {
  colorwayId: ColorwayId;
  isPlayingAudio: boolean;
  volume: number;
  tipSize: EarTipSize;
  includeLanyard: boolean;
  engraving: string;
  onSelectColorway: (id: ColorwayId) => void;
  onToggleAudio: () => void;
  onStartMorph: () => void;
  onCompleteMorph: () => void;
}

const COLORWAY_ORDER: ColorwayId[] = ['orange', 'obsidian', 'chalk', 'cobalt'];

const LOGO_THEMES: Record<
  ColorwayId,
  {
    name: string;
    primary: string;
    secondary: string;
    dotColor: string;
    metal: string;
    darkTrim: string;
  }
> = {
  orange: {
    name: 'Signal Crimson',
    primary: '#FF1E42',
    secondary: '#00F0FF',
    dotColor: '#FF1E42',
    metal: '#F2F5FC',
    darkTrim: '#1A1E2E',
  },
  obsidian: {
    name: 'Smoked Graphite',
    primary: '#FF2048',
    secondary: '#00F0FF',
    dotColor: '#6E7891',
    metal: '#353D52',
    darkTrim: '#141824',
  },
  chalk: {
    name: 'Crystal Frost',
    primary: '#00D8FF',
    secondary: '#FF2A78',
    dotColor: '#00D8FF',
    metal: '#F3F7FF',
    darkTrim: '#1E2538',
  },
  cobalt: {
    name: 'Cobalt Ice',
    primary: '#2E6BFF',
    secondary: '#00F5D4',
    dotColor: '#2E6BFF',
    metal: '#EFF4FC',
    darkTrim: '#151C30',
  },
};

const MORPH_DURATION = 2.38;

function quintic(u: number): number {
  const x = THREE.MathUtils.clamp(u, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function rangeEase(t: number, a: number, b: number): number {
  return quintic((t - a) / Math.max(0.0001, b - a));
}

/**
 * Fast telekinetic whip + crisp +5.2% LEGO brick-snap overshoot that locks to exact 1.0 at u=1.
 */
function forceSnapEase(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const c1 = 1.42;
  const m = u - 1;
  return 1 + (c1 + 1) * m * m * m + c1 * m * m;
}

function wrapAngle(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

/**
 * Builds an edgy 45°-slanted cyber-pop polygon whose vertices are smoothly filleted
 * with quadratic curves so every piece feels sleek, playful, and tactile (never jagged!).
 */
function createRoundedPolygonShape(
  pts: [number, number][],
  radius: number
): THREE.Shape {
  const s = new THREE.Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y) || 1;
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len2 = Math.hypot(v2x, v2y) || 1;

    const r = Math.min(radius, len1 * 0.42, len2 * 0.42);
    const pStartX = curr[0] + (v1x / len1) * r;
    const pStartY = curr[1] + (v1y / len1) * r;
    const pEndX = curr[0] + (v2x / len2) * r;
    const pEndY = curr[1] + (v2y / len2) * r;

    if (i === 0) s.moveTo(pStartX, pStartY);
    else s.lineTo(pStartX, pStartY);
    s.quadraticCurveTo(curr[0], curr[1], pEndX, pEndY);
  }
  s.closePath();
  return s;
}

/**
 * Scales existing smooth UVs without breaking indexed smooth vertex normals!
 */
function scaleSmoothUVs(
  geo: THREE.BufferGeometry,
  scaleU: number,
  scaleV = scaleU
): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * scaleU, uv.getY(i) * scaleV);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function createSmoothCyberRingGeo(
  outerR: number,
  innerR: number,
  depth: number,
  bevel: number,
  uvScale = 0.72
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const ext = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
    bevelSegments: 4,
    curveSegments: 64,
  });
  ext.center();
  return scaleSmoothUVs(ext, uvScale);
}

function createSmoothArcBumperGeo(
  outerR: number,
  innerR: number,
  startAng: number,
  endAng: number,
  depth: number,
  bevel: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, startAng, endAng, false);
  shape.absarc(0, 0, innerR, endAng, startAng, true);
  shape.closePath();

  const ext = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 28,
  });
  ext.translate(0, 0, -depth / 2);
  return scaleSmoothUVs(ext, 0.85);
}

export const IntroLogoSplash3D: React.FC<IntroLogoSplash3DProps> = ({
  colorwayId,
  isPlayingAudio,
  volume,
  tipSize,
  includeLanyard,
  engraving,
  onSelectColorway,
  onToggleAudio,
  onStartMorph,
  onCompleteMorph,
}) => {
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const [playMode, setPlayMode] = useState<LogoPlayMode>('gyro');
  const [boopCombo, setBoopCombo] = useState<number>(0);
  const [isLaunching, setIsLaunching] = useState<boolean>(false);

  const callbacksRef = useRef({
    onSelectColorway,
    onCompleteMorph,
  });
  callbacksRef.current = {
    onSelectColorway,
    onCompleteMorph,
  };

  const liveRef = useRef({
    playMode: 'gyro' as LogoPlayMode,
    colorwayId,
    isPlayingAudio,
    volume,
    tipSize,
    includeLanyard,
    engraving,
    boopCombo: 0,
    isLaunching: false,
    // Interactive physics state
    spinVelX: 0.0,
    spinVelY: 0.8,
    jellyScale: 1,
    jellyVel: 0,
    beatBounceY: 0,
    beatScaleSmooth: 1,
    hoverExplode: 0,
    pointerNdcX: 0,
    pointerNdcY: 0,
    isHoveringEmblem: false,
  });

  useEffect(() => {
    liveRef.current.playMode = playMode;
  }, [playMode]);

  useEffect(() => {
    liveRef.current.colorwayId = colorwayId;
    liveRef.current.isPlayingAudio = isPlayingAudio;
    liveRef.current.volume = volume;
    liveRef.current.tipSize = tipSize;
    liveRef.current.includeLanyard = includeLanyard;
    liveRef.current.engraving = engraving;
  }, [colorwayId, isPlayingAudio, volume, tipSize, includeLanyard, engraving]);

  useEffect(() => {
    const container = canvasWrapRef.current;
    if (!container) return;

    let cwPx = container.clientWidth || window.innerWidth;
    let chPx = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, cwPx / chPx, 0.1, 100);
    camera.position.set(0, 0, 10.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(computeOptimalStudioPixelRatio(cwPx, chPx));
    renderer.setSize(cwPx, chPx);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Local GPU Studio Reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.05;
    roomEnv.dispose();
    pmrem.dispose();

    // Studio & Rim Lighting (Smoothly interpolates to match EarbudsScene3D during morph!)
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xfff8f0, 2.5);
    keyLight.position.set(5, 8, 9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2.5;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -5.2;
    keyLight.shadow.camera.right = 5.6;
    keyLight.shadow.camera.top = 5.2;
    keyLight.shadow.camera.bottom = -4.6;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.018;
    keyLight.shadow.radius = 2.6;
    keyLight.shadow.camera.updateProjectionMatrix();
    scene.add(keyLight);

    const accentPoint = new THREE.PointLight(0xff1736, 4.8, 22);
    accentPoint.position.set(-4, -3, 6);
    scene.add(accentPoint);

    const cyanRim = new THREE.DirectionalLight(0x00f0ff, 2.5);
    cyanRim.position.set(-6, 5, -6);
    scene.add(cyanRim);

    // Raking metallic edge kicker to rake across normal-mapped scratches & 45° chamfers
    const grazeRim = new THREE.DirectionalLight(0xd8e6ff, 1.45);
    grazeRim.position.set(6.5, -4.5, 3.5);
    scene.add(grazeRim);

    // =========================================================================
    // PRE-WARMED 3D BUDS & CAPSULE HARDWARE RIG (For Zero-Hitch Morph Assembly!)
    // =========================================================================
    const initialCw = COLORWAYS[liveRef.current.colorwayId];
    const hardware = buildCmfHardware(initialCw);
    hardware.lanyardGroup.visible = liveRef.current.includeLanyard;
    hardware.updateTipSize(liveRef.current.tipSize);
    hardware.updateBranding(initialCw, liveRef.current.engraving);
    hardware.root.visible = false;
    scene.add(hardware.root);

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: createStudioContactShadowTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(10.8, 6.6),
      contactShadowMat
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0.05, -1.265, 0.02);
    contactShadow.visible = false;
    scene.add(contactShadow);

    const shadowCatcherMat = new THREE.ShadowMaterial({ opacity: 0 });
    const shadowCatcher = new THREE.Mesh(
      new THREE.CircleGeometry(8.5, 96),
      shadowCatcherMat
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -1.28;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.visible = false;
    scene.add(shadowCatcher);

    const ringGrid = new THREE.Group();
    ringGrid.position.y = -1.27;
    const outerGridMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const outerGridRing = new THREE.Mesh(
      new THREE.RingGeometry(4.15, 4.18, 160),
      outerGridMat
    );
    outerGridRing.rotation.x = -Math.PI / 2;
    const innerGridMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const innerGridRing = new THREE.Mesh(
      new THREE.RingGeometry(2.95, 2.975, 160),
      innerGridMat
    );
    innerGridRing.rotation.x = -Math.PI / 2;
    ringGrid.add(outerGridRing, innerGridRing);
    ringGrid.visible = false;
    scene.add(ringGrid);

    // =========================================================================
    // BUILD THE PLAYFUL POP-CYBERPUNK 3D "FORMA" DESIGNER-TECH EMBLEM
    // =========================================================================
    const logoRoot = new THREE.Group();
    logoRoot.position.y = 0.52;
    logoRoot.scale.setScalar(0.01);
    scene.add(logoRoot);

    const initTheme = LOGO_THEMES[liveRef.current.colorwayId];
    const softDimpleTex = createCyberSoftTouchDimpleTextures(1, 1);
    const synthRibTex = createCyberSynthRibTextures(1.2, 1.2);
    const pixelMatrixTex = createCyberPixelMatrixTextures(1, 1);

    // 1. Vibrant Soft-Touch Cyber-Polymer with Embedded Dot-Matrix LED Micro-Lenses!
    const primaryMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initTheme.primary),
      map: pixelMatrixTex.albedoMap,
      normalMap: pixelMatrixTex.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: pixelMatrixTex.roughnessMap,
      roughness: 0.44,
      metalness: 0.08,
      clearcoat: 0.68,
      clearcoatRoughness: 0.14,
      iridescence: 0.42,
      iridescenceIOR: 1.32,
      emissive: new THREE.Color(initTheme.primary),
      emissiveMap: pixelMatrixTex.emissiveMap,
      emissiveIntensity: 0.92,
    });

    // 2. Silky Molded Soft-Touch Ceramic-Polymer with Tactile Micro-Dimples & Holographic Sheen!
    const metalMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initTheme.metal),
      map: softDimpleTex.albedoMap,
      normalMap: softDimpleTex.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: softDimpleTex.roughnessMap,
      metalness: 0.12,
      roughness: 0.46,
      iridescence: 0.58,
      iridescenceIOR: 1.36,
      clearcoat: 0.58,
      clearcoatRoughness: 0.16,
    });

    // 3. Sleek Velvet Cyber-Midnight Polymer with Rhythmic Synthesizer Micro-Fluting!
    const darkAnodizedMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initTheme.darkTrim),
      map: synthRibTex.albedoMap,
      normalMap: synthRibTex.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: synthRibTex.roughnessMap,
      metalness: 0.14,
      roughness: 0.52,
      iridescence: 0.46,
      iridescenceIOR: 1.34,
      clearcoat: 0.45,
      clearcoatRoughness: 0.2,
    });

    // 4. Translucent Holographic Jelly-Acrylic Cyber-Shell (Matches clear polycarbonate capsule!)
    const jellyHoloMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initTheme.secondary),
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.9,
      iridescenceIOR: 1.4,
      depthWrite: false,
    });

    const neonTraceMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initTheme.primary),
      emissive: new THREE.Color(initTheme.primary),
      emissiveIntensity: 2.2,
      roughness: 0.18,
      metalness: 0.05,
    });

    const secondaryNeonMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initTheme.secondary),
      emissive: new THREE.Color(initTheme.secondary),
      emissiveIntensity: 2.1,
      roughness: 0.18,
      metalness: 0.05,
    });

    // 1. OUTER SILKY DIMPLED HALO RING + TRANSLUCENT HOLO BUMPERS & SYNTH-EQ PADDLES
    const outerHaloGroup = new THREE.Group();
    logoRoot.add(outerHaloGroup);

    const outerTorus = new THREE.Mesh(
      createSmoothCyberRingGeo(2.42, 2.14, 0.22, 0.055, 0.85),
      metalMat
    );
    outerHaloGroup.add(outerTorus);

    // Sleek ribbed cyber-midnight inner liner ring
    const outerRibLiner = new THREE.Mesh(
      createSmoothCyberRingGeo(2.15, 2.04, 0.14, 0.032, 0.95),
      darkAnodizedMat
    );
    outerTorus.add(outerRibLiner);

    // 4 Playful Snap-On Translucent Holo-Acrylic Cyber-Bumpers + Neon Pill LEDs
    for (let q = 0; q < 4; q++) {
      const midA = Math.PI / 4 + q * (Math.PI / 2);
      const holoBumper = new THREE.Mesh(
        createSmoothArcBumperGeo(2.48, 2.09, midA - 0.24, midA + 0.24, 0.3, 0.045),
        jellyHoloMat
      );
      outerTorus.add(holoBumper);

      const ledPill = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.028, 0.18, 8, 16),
        q % 2 === 0 ? secondaryNeonMat : neonTraceMat
      );
      ledPill.position.set(Math.cos(midA) * 2.28, Math.sin(midA) * 2.28, 0);
      ledPill.rotation.z = midA;
      outerTorus.add(ledPill);
    }

    // Smooth glowing neon light-pipe ring nestled cleanly along the outer rim
    for (const zSide of [-0.135, 0.135]) {
      const lightPipe = new THREE.Mesh(
        new THREE.TorusGeometry(2.28, 0.016, 12, 96),
        secondaryNeonMat
      );
      lightPipe.position.z = zSide;
      outerTorus.add(lightPipe);
    }

    // 36 Tactile Micro-Beveled Synthesizer EQ Key-Paddles (Playful 360° Beat Equalizer!)
    const paddleShape = createRoundedPolygonShape(
      [
        [-0.048, -0.15],
        [0.048, -0.15],
        [0.048, 0.12],
        [-0.008, 0.18],
        [-0.048, 0.15],
      ],
      0.022
    );
    const notchGeo = new THREE.ExtrudeGeometry(paddleShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.022,
      bevelSegments: 3,
      curveSegments: 16,
    });
    notchGeo.center();
    scaleSmoothUVs(notchGeo, 1.4);

    const NOTCH_COUNT = 36;
    const knurlMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < NOTCH_COUNT; i++) {
      const a = (i / NOTCH_COUNT) * Math.PI * 2;
      const isCardinal = i % 9 === 0;
      const isAccentTick = i % 3 === 0;
      const notch = new THREE.Mesh(
        notchGeo,
        isCardinal ? primaryMat : isAccentTick ? metalMat : darkAnodizedMat
      );
      notch.position.set(Math.cos(a) * 2.55, Math.sin(a) * 2.55, 0);
      notch.rotation.z = a - Math.PI / 2;
      if (isCardinal) {
        const neonDot = new THREE.Mesh(
          new THREE.SphereGeometry(0.036, 14, 14),
          secondaryNeonMat
        );
        neonDot.position.set(0, 0.06, 0.2);
        notch.add(neonDot);
      }
      notch.userData.basePos = notch.position.clone();
      notch.userData.baseRotZ = notch.rotation.z;
      notch.userData.blastVel = new THREE.Vector3(
        Math.cos(a) * (3.6 + (i % 4) * 0.65),
        Math.sin(a) * (3.6 + (i % 3) * 0.65),
        ((i % 5) - 2) * 1.35
      );
      notch.userData.blastSpin = new THREE.Vector3(
        ((i % 3) - 1) * 9,
        ((i % 4) - 1.5) * 8,
        (i % 2 === 0 ? 1 : -1) * 11
      );
      outerHaloGroup.add(notch);
      knurlMeshes.push(notch);
    }

    // 2. INNER DOT-MATRIX NEON GYRO RING & FLUTED SYNTH PIVOT CAPSULES
    const innerGimbalGroup = new THREE.Group();
    logoRoot.add(innerGimbalGroup);

    const innerRing = new THREE.Mesh(
      createSmoothCyberRingGeo(1.78, 1.58, 0.16, 0.042, 0.95),
      primaryMat
    );
    innerGimbalGroup.add(innerRing);

    for (const baseA of [Math.PI / 2, -Math.PI / 2]) {
      const reticleDot = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.026, 0.1, 8, 16),
        secondaryNeonMat
      );
      reticleDot.rotation.z = Math.PI / 2;
      reticleDot.position.set(0, Math.sin(baseA) * 1.68, 0.125);
      innerGimbalGroup.add(reticleDot);
    }

    for (const sign of [-1, 1]) {
      const pin = new THREE.Mesh(
        scaleSmoothUVs(new THREE.CylinderGeometry(0.105, 0.105, 0.42, 28), 2, 1),
        darkAnodizedMat
      );
      pin.rotation.z = Math.PI / 2;
      pin.position.set(sign * 1.96, 0, 0);
      innerGimbalGroup.add(pin);

      const pinCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.068, 18, 18),
        secondaryNeonMat
      );
      pinCap.position.set(sign * 2.15, 0, 0);
      innerGimbalGroup.add(pinCap);
    }

    // 3. CENTER PLAYFUL POP-CYBERPUNK "FORMA" MONOGRAM ('F' Keycap Blocks + Holo-Woofer Core!)
    const coreMonogramGroup = new THREE.Group();
    logoRoot.add(coreMonogramGroup);

    const keycapExtrudeOpts = {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.068,
      bevelSize: 0.052,
      bevelSegments: 4, // Luscious, silky tactile designer keycap bevels!
      curveSegments: 24,
    };

    const trimExtrudeOpts = {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 3,
      curveSegments: 20,
    };

    // A) Left Vertical Neo-Cyber Block (45° cyber-kick foot + smooth filleted corners + soft-touch dimples)
    const leftPillarGeo = new THREE.ExtrudeGeometry(
      createRoundedPolygonShape(
        [
          [-0.21, -0.78],
          [-0.03, -0.96],
          [0.21, -0.96],
          [0.21, 0.96],
          [-0.05, 0.96],
          [-0.21, 0.8],
        ],
        0.065
      ),
      keycapExtrudeOpts
    );
    leftPillarGeo.center();
    scaleSmoothUVs(leftPillarGeo, 0.95);
    const leftPillar = new THREE.Mesh(leftPillarGeo, metalMat);
    leftPillar.position.set(-0.56, 0, 0);
    leftPillar.userData.explodeDir = new THREE.Vector3(-1.1, 0.15, 0.35);
    leftPillar.userData.targetBud = 'L';

    const leftRibTrimGeo = new THREE.ExtrudeGeometry(
      createRoundedPolygonShape(
        [
          [-0.24, -0.81],
          [-0.04, -1.0],
          [0.24, -1.0],
          [0.24, 1.0],
          [-0.06, 1.0],
          [-0.24, 0.82],
        ],
        0.07
      ),
      trimExtrudeOpts
    );
    leftRibTrimGeo.center();
    scaleSmoothUVs(leftRibTrimGeo, 1.1);
    const leftRibTrim = new THREE.Mesh(leftRibTrimGeo, darkAnodizedMat);
    leftRibTrim.position.z = -0.09;
    leftPillar.add(leftRibTrim);

    // Cute glowing neon light-pill inlaid cleanly on the front face
    const leftGlyphBar = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.028, 1.15, 10, 20),
      secondaryNeonMat
    );
    leftGlyphBar.position.set(-0.02, 0.02, 0.235);
    leftPillar.add(leftGlyphBar);

    // B) Top Swept Cyber-Pop Bar (Snappy 45° wing slant with smooth rounded keycap edges + dot-matrix LEDs!)
    const topBarGeo = new THREE.ExtrudeGeometry(
      createRoundedPolygonShape(
        [
          [-0.59, -0.2],
          [0.39, -0.2],
          [0.61, 0.2],
          [-0.47, 0.2],
          [-0.59, 0.08],
        ],
        0.065
      ),
      keycapExtrudeOpts
    );
    topBarGeo.center();
    scaleSmoothUVs(topBarGeo, 0.95);
    const topBar = new THREE.Mesh(topBarGeo, primaryMat);
    topBar.position.set(0.26, 0.69, 0.06);
    topBar.userData.explodeDir = new THREE.Vector3(0.85, 1.05, 0.5);
    topBar.userData.targetBud = 'R';

    const topHoloCapGeo = new THREE.ExtrudeGeometry(
      createRoundedPolygonShape(
        [
          [-0.62, -0.23],
          [0.41, -0.23],
          [0.64, 0.23],
          [-0.49, 0.23],
          [-0.62, 0.1],
        ],
        0.075
      ),
      trimExtrudeOpts
    );
    topHoloCapGeo.center();
    const topHoloCap = new THREE.Mesh(topHoloCapGeo, darkAnodizedMat);
    topHoloCap.position.z = -0.09;
    topBar.add(topHoloCap);

    // C) Mid Tactile Keycap Block (45° angled cyber-chevron end + soft-touch dimples + twin neon LED dots)
    const midBarGeo = new THREE.ExtrudeGeometry(
      createRoundedPolygonShape(
        [
          [-0.4, -0.18],
          [0.26, -0.18],
          [0.41, 0.0],
          [0.26, 0.18],
          [-0.4, 0.18],
        ],
        0.06
      ),
      keycapExtrudeOpts
    );
    midBarGeo.center();
    scaleSmoothUVs(midBarGeo, 0.98);
    const midBar = new THREE.Mesh(midBarGeo, metalMat);
    midBar.position.set(0.06, 0.02, 0.04);
    midBar.userData.explodeDir = new THREE.Vector3(-0.45, 0.45, 0.75);
    midBar.userData.targetBud = 'L';

    for (const dx of [-0.14, 0.04]) {
      const pipDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.042, 16, 16),
        dx < 0 ? neonTraceMat : secondaryNeonMat
      );
      pipDot.position.set(dx, 0, 0.235);
      midBar.add(pipDot);
    }

    // D) Playful Holo-Capsule Bass Woofer Orb (Dot-Matrix Core + Translucent Jelly Dome + Orbiting Neon Hoops!)
    const bassOrb = new THREE.Mesh(
      scaleSmoothUVs(new THREE.SphereGeometry(0.28, 36, 36), 1.6, 1.6),
      primaryMat
    );
    bassOrb.position.set(0.52, -0.63, 0.08);
    bassOrb.userData.explodeDir = new THREE.Vector3(1.05, -0.85, 0.65);
    bassOrb.userData.targetBud = 'R';

    const bassJellyShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 36, 36),
      jellyHoloMat
    );
    bassOrb.add(bassJellyShell);

    const reactorCageA = new THREE.Mesh(
      new THREE.TorusGeometry(0.41, 0.024, 16, 64),
      secondaryNeonMat
    );
    reactorCageA.rotation.set(0.65, 0.35, 0);
    bassOrb.add(reactorCageA);

    const reactorCageB = new THREE.Mesh(
      scaleSmoothUVs(new THREE.TorusGeometry(0.45, 0.028, 16, 64), 3, 1),
      darkAnodizedMat
    );
    reactorCageB.rotation.set(-0.55, 0.4, Math.PI / 3);
    bassOrb.add(reactorCageB);

    const monogramParts = [leftPillar, topBar, midBar, bassOrb];
    for (const part of monogramParts) {
      part.userData.basePos = part.position.clone();
      coreMonogramGroup.add(part);
    }

    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(2.85, 24, 24),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    logoRoot.add(hitSphere);

    // 4. ORBITING PLAYFUL CYBER-CHARMS (Mini Neon Donuts, Rounded Keycap Cubes & Holo-Pills!)
    interface Satellite {
      mesh: THREE.Mesh;
      baseScale: number;
      orbitRadius: number;
      orbitSpeed: number;
      phase: number;
      tiltX: number;
      tiltZ: number;
      tumbleSpeed: THREE.Vector3;
      scatterOffset: THREE.Vector3;
      scatterVel: THREE.Vector3;
      launchStartWorld: THREE.Vector3;
    }
    const satellites: Satellite[] = [];
    const satGroup = new THREE.Group();
    satGroup.position.y = 0.52;
    scene.add(satGroup);

    const charmDonutGeo = scaleSmoothUVs(
      new THREE.TorusGeometry(0.105, 0.044, 18, 36),
      1.8,
      1.8
    );
    const charmKeycapGeo = new THREE.ExtrudeGeometry(
      createRoundedPolygonShape(
        [
          [-0.095, -0.095],
          [0.095, -0.095],
          [0.095, 0.095],
          [-0.095, 0.095],
        ],
        0.036
      ),
      {
        depth: 0.11,
        bevelEnabled: true,
        bevelThickness: 0.035,
        bevelSize: 0.03,
        bevelSegments: 3,
        curveSegments: 16,
      }
    );
    charmKeycapGeo.center();
    scaleSmoothUVs(charmKeycapGeo, 2.2);

    const charmPillGeo = scaleSmoothUVs(
      new THREE.CapsuleGeometry(0.064, 0.11, 12, 24),
      1.6,
      1.6
    );
    const charmGeos = [charmDonutGeo, charmKeycapGeo, charmPillGeo];

    for (let i = 0; i < 14; i++) {
      const matChoice =
        i % 4 === 0
          ? primaryMat
          : i % 4 === 1
          ? metalMat
          : i % 4 === 2
          ? secondaryNeonMat
          : darkAnodizedMat;
      const m = new THREE.Mesh(charmGeos[i % charmGeos.length], matChoice);
      satGroup.add(m);
      satellites.push({
        mesh: m,
        baseScale: 0.92 + (i % 3) * 0.15,
        orbitRadius: 3.15 + (i % 4) * 0.38,
        orbitSpeed: (0.45 + (i % 5) * 0.14) * (i % 2 === 0 ? 1 : -1),
        phase: (i / 14) * Math.PI * 2,
        tiltX: (i - 7) * 0.22,
        tiltZ: Math.sin(i * 1.7) * 0.65,
        tumbleSpeed: new THREE.Vector3(
          (i % 2 === 0 ? 1 : -1) * (0.9 + (i % 3) * 0.4),
          1.1 + (i % 4) * 0.35,
          (i % 3 === 0 ? -1 : 1) * 0.75
        ),
        scatterOffset: new THREE.Vector3(),
        scatterVel: new THREE.Vector3(),
        launchStartWorld: new THREE.Vector3(),
      });
    }

    // 5. EXPANDING SMOOTH NEON BOOP SHOCKWAVE RINGS + PLAYFUL CONFETTI CHARMS
    interface Shockwave {
      mesh: THREE.Mesh;
      age: number;
    }
    const shockwaves: Shockwave[] = [];

    interface BurstParticle {
      mesh: THREE.Mesh;
      vel: THREE.Vector3;
      rotVel: THREE.Vector3;
      life: number;
    }
    const burstParticles: BurstParticle[] = [];
    const burstGeos = [
      new THREE.TorusGeometry(0.11, 0.04, 14, 28),
      new THREE.CapsuleGeometry(0.055, 0.09, 10, 18),
      charmKeycapGeo,
    ];

    const spawnBoopEffects = () => {
      const ringMat = new THREE.MeshBasicMaterial({
        color: primaryMat.color.clone(),
        transparent: true,
        opacity: 0.9,
      });
      const ringMesh = new THREE.Mesh(
        new THREE.TorusGeometry(1.12, 0.04, 16, 72),
        ringMat
      );
      ringMesh.position.y = logoRoot.position.y;
      ringMesh.rotation.copy(logoRoot.rotation);
      scene.add(ringMesh);
      shockwaves.push({ mesh: ringMesh, age: 0 });

      for (let i = 0; i < 18; i++) {
        const geo = burstGeos[i % burstGeos.length];
        const mat =
          i % 3 === 0
            ? secondaryNeonMat
            : i % 3 === 1
            ? metalMat
            : primaryMat;
        const p = new THREE.Mesh(geo, mat);
        p.position.set(
          (Math.random() - 0.5) * 0.6,
          logoRoot.position.y + (Math.random() - 0.5) * 0.6,
          0.3
        );
        const theta = Math.random() * Math.PI * 2;
        const phi = (Math.random() - 0.5) * Math.PI * 0.85;
        const speed = 4.5 + Math.random() * 5.5;
        const vel = new THREE.Vector3(
          Math.cos(theta) * Math.cos(phi) * speed,
          Math.sin(theta) * Math.cos(phi) * speed,
          Math.sin(phi) * speed
        );
        const rotVel = new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10
        );
        scene.add(p);
        burstParticles.push({ mesh: p, vel, rotVel, life: 1.0 });
      }

      for (const sat of satellites) {
        const dir = sat.mesh.position.clone().normalize();
        sat.scatterVel.addScaledVector(dir, 3.6 + Math.random() * 2.2);
      }
    };

    // =========================================================================
    // POINTER DRAG-TO-SPIN, FLICK MOMENTUM & CLICK-TO-BOOP INTERACTIONS
    // =========================================================================
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let isDragging = false;
    let dragStart = { x: 0, y: 0 };
    let lastDrag = { x: 0, y: 0 };

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      liveRef.current.pointerNdcX = pointer.x;
      liveRef.current.pointerNdcY = pointer.y;
    };

    const checkHitLogo = (clientX: number, clientY: number) => {
      if (liveRef.current.isLaunching) return false;
      updatePointerNdc(clientX, clientY);
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObject(hitSphere, false).length > 0;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (liveRef.current.isLaunching) return;
      dragStart = { x: e.clientX, y: e.clientY };
      lastDrag = { x: e.clientX, y: e.clientY };
      if (checkHitLogo(e.clientX, e.clientY)) {
        isDragging = true;
        renderer.domElement.setPointerCapture(e.pointerId);
        renderer.domElement.style.cursor = 'grabbing';
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (liveRef.current.isLaunching) return;
      const hit = checkHitLogo(e.clientX, e.clientY);
      liveRef.current.isHoveringEmblem = hit;

      if (isDragging) {
        const dx = e.clientX - lastDrag.x;
        const dy = e.clientY - lastDrag.y;
        lastDrag = { x: e.clientX, y: e.clientY };
        liveRef.current.spinVelY = dx * 0.16;
        liveRef.current.spinVelX = dy * 0.16;
        logoRoot.rotation.y += dx * 0.011;
        logoRoot.rotation.x += dy * 0.011;
      } else {
        renderer.domElement.style.cursor = hit ? 'grab' : 'default';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (liveRef.current.isLaunching) return;
      const moved = Math.hypot(
        e.clientX - dragStart.x,
        e.clientY - dragStart.y
      );
      if (isDragging) {
        isDragging = false;
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
        renderer.domElement.style.cursor = 'grab';
      }

      if (moved < 8 && checkHitLogo(e.clientX, e.clientY)) {
        const nextCombo = liveRef.current.boopCombo + 1;
        liveRef.current.boopCombo = nextCombo;
        setBoopCombo(nextCombo);

        liveRef.current.jellyScale = 0.72;
        liveRef.current.jellyVel = 9.5;
        liveRef.current.spinVelY += (Math.random() > 0.5 ? 1 : -1) * 4.2;
        liveRef.current.spinVelX += (Math.random() - 0.5) * 2.5;

        if (liveRef.current.playMode === 'party') {
          const curIdx = COLORWAY_ORDER.indexOf(liveRef.current.colorwayId);
          const nextCw = COLORWAY_ORDER[(curIdx + 1) % COLORWAY_ORDER.length];
          liveRef.current.colorwayId = nextCw;
          callbacksRef.current.onSelectColorway(nextCw);
        }

        soundEngine.playLogoBoop(nextCombo - 1);
        spawnBoopEffects();
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);

    // =========================================================================
    // LEGO STAR WARS "FORCE-BUILD" BRICK DECOMPOSITION & GPU SHADER PRE-WARM
    // =========================================================================
    interface ForceBrick {
      obj: THREE.Object3D;
      basePos: THREE.Vector3;
      baseQuat: THREE.Quaternion;
      baseScale: THREE.Vector3;
      originPos: THREE.Vector3;
      scatterPos: THREE.Vector3;
      scatterQuat: THREE.Quaternion;
      rotAxis: THREE.Vector3;
      rotSpeed: number;
      rank: number; // 0..1 construction order
      arcHeight: number;
      phase: number;
      isLidPivot?: boolean;
      isPinionGear?: boolean;
      internalOnly?: boolean;
    }

    // Deterministic pseudo-random helper so every Force-shatter trajectory is balanced & sculptural
    const hash01 = (seed: number) => {
      const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return s - Math.floor(s);
    };

    const caseBricks: ForceBrick[] = [];
    const caseChildren = [...hardware.caseGroup.children];
    caseChildren.forEach((child, idx) => {
      if (child === hardware.lanyardGroup) return; // synced separately via includeLanyard

      const basePos = child.position.clone();
      const baseQuat = child.quaternion.clone();
      const baseScale = child.scale.clone();

      // Classify structural inside-out LEGO construction wave rank (0.00 -> 0.72)
      let rank = 0.28 + (idx / Math.max(1, caseChildren.length)) * 0.22;
      const lbl = (child.userData?.label as string | undefined) || '';
      if (lbl.includes('Pebble Capsule')) {
        rank = 0.0; // 1st: Translucent Ruby Lower Bowl snaps onto pedestal!
      } else if (child === hardware.lidPivot) {
        rank = 0.71; // Hinged Clamshell Dome Lid snaps onto rear hinge!
      } else if (lbl.includes('Rotor Dome')) {
        rank = 0.67; // Left Optical Rotor Dome snaps over spinning glide-wheel!
      } else if (child === hardware.smartDialGroup) {
        rank = 0.62; // Sleek Convex Titanium & Ruby Glide-Scroller whips into left slot!
      } else if (
        child === hardware.encoderPinionGear ||
        child === hardware.detentArmGroup ||
        child === hardware.tactSwitchPlunger
      ) {
        rank = 0.43; // Mechanical gear train & ruby detent spring
      } else if (basePos.y < -0.75) {
        rank = 0.07; // Deep foil 460mAh battery pack
      } else if (basePos.y < -0.64) {
        rank = 0.13; // Main gold-trace rigid-flex motherboard
      } else if (child.type === 'Group' && basePos.x > 0) {
        rank = 0.54; // Left & Right molded pogo socket cups & USB-C assembly
      } else if (basePos.y > -0.05) {
        rank = 0.57; // Inner ruby cradle deck & pairing bridge
      }

      const theta = hash01(idx * 3 + 1) * Math.PI * 2;
      const elev = (hash01(idx * 3 + 2) - 0.28) * Math.PI * 0.72;
      const dist = 2.4 + hash01(idx * 3 + 3) * 2.9;
      const scatterPos = new THREE.Vector3(
        Math.cos(theta) * Math.cos(elev) * dist * 1.15,
        1.15 + Math.sin(elev) * dist * 0.82 + Math.abs(Math.sin(theta)) * 0.55,
        Math.sin(theta) * Math.cos(elev) * dist * 0.9
      );
      const scatterEuler = new THREE.Euler(
        (hash01(idx * 5 + 1) - 0.5) * Math.PI * 2.2,
        (hash01(idx * 5 + 2) - 0.5) * Math.PI * 2.2,
        (hash01(idx * 5 + 3) - 0.5) * Math.PI * 2.2
      );
      const rotAxis = new THREE.Vector3(
        hash01(idx * 7 + 1) - 0.5,
        hash01(idx * 7 + 2) - 0.5,
        hash01(idx * 7 + 3) - 0.5
      ).normalize();

      caseBricks.push({
        obj: child,
        basePos,
        baseQuat,
        baseScale,
        originPos: new THREE.Vector3(
          (hash01(idx + 11) - 0.5) * 0.6,
          0.62 + (hash01(idx + 17) - 0.5) * 0.6,
          (hash01(idx + 23) - 0.5) * 0.4
        ),
        scatterPos,
        scatterQuat: new THREE.Quaternion().setFromEuler(scatterEuler),
        rotAxis,
        rotSpeed: (hash01(idx + 31) > 0.5 ? 1 : -1) * (1.4 + hash01(idx + 37) * 2.2),
        rank,
        arcHeight: 0.45 + hash01(idx + 41) * 0.95,
        phase: hash01(idx + 47) * Math.PI * 2,
        isLidPivot: child === hardware.lidPivot,
        isPinionGear: child === hardware.encoderPinionGear,
      });
    });

    // Lock Left & Right Earbud roots to their Hero Floating Poses and decompose all 14 internal/external layers!
    hardware.leftBud.root.position.copy(hardware.leftBud.floatPos);
    hardware.leftBud.root.rotation.copy(hardware.leftBud.floatRot);
    hardware.rightBud.root.position.copy(hardware.rightBud.floatPos);
    hardware.rightBud.root.rotation.copy(hardware.rightBud.floatRot);
    hardware.root.updateMatrixWorld(true);

    const budBricks: ForceBrick[] = [];
    const invBudMat = new THREE.Matrix4();
    [hardware.leftBud, hardware.rightBud].forEach((bud, bIdx) => {
      invBudMat.copy(bud.root.matrixWorld).invert();
      const logoCenterLocal = new THREE.Vector3(0, 0.52, 0).applyMatrix4(invBudMat);

      bud.explodedLayers.forEach((layer, lIdx) => {
        const seed = 200 + bIdx * 37 + lIdx * 13;
        const basePos = (layer.group.userData.basePos as THREE.Vector3).clone();
        const baseQuat = layer.group.quaternion.clone();
        const baseScale = layer.group.scale.clone();

        // Build from outer shell (lIdx=0) -> battery -> PCB -> woofer -> tweeter -> nozzle -> ear tip (lIdx=6)!
        const rank = 0.46 + lIdx * 0.056 + bIdx * 0.024;

        // Wide 3D radial + axial explosion cloud around the floating earbuds
        const angle = (lIdx / 7) * Math.PI * 2 + (bIdx === 0 ? -0.6 : 0.85);
        const radial = 1.65 + hash01(seed + 1) * 1.95;
        const scatterWorld = new THREE.Vector3(
          (bIdx === 0 ? -1.4 : 2.5) + Math.cos(angle) * radial,
          1.55 + Math.sin(angle) * radial * 0.65 + (lIdx - 3) * 0.28,
          0.65 + Math.sin(angle * 1.7) * 1.55
        );
        const scatterLocal = scatterWorld.applyMatrix4(invBudMat);

        const scatterEuler = new THREE.Euler(
          (hash01(seed + 2) - 0.5) * Math.PI * 2.4,
          (hash01(seed + 3) - 0.5) * Math.PI * 2.4,
          (hash01(seed + 4) - 0.5) * Math.PI * 2.4
        );
        const rotAxis = new THREE.Vector3(
          hash01(seed + 5) - 0.5,
          hash01(seed + 6) - 0.5,
          hash01(seed + 7) - 0.5
        ).normalize();

        budBricks.push({
          obj: layer.group,
          basePos,
          baseQuat,
          baseScale,
          originPos: logoCenterLocal.clone(),
          scatterPos: scatterLocal,
          scatterQuat: new THREE.Quaternion().setFromEuler(scatterEuler),
          rotAxis,
          rotSpeed: (bIdx === 0 ? 1 : -1) * (1.8 + hash01(seed + 8) * 2.4),
          rank,
          arcHeight: 0.65 + hash01(seed + 9) * 0.85,
          phase: hash01(seed + 10) * Math.PI * 2,
          internalOnly: layer.internalOnly,
        });
      });
    });

    // 42 Telekinetic Force Energy Motes (Swirl around levitating bricks during Force-Build!)
    const forceMoteGroup = new THREE.Group();
    forceMoteGroup.visible = false;
    scene.add(forceMoteGroup);
    const forceMoteGeo = new THREE.OctahedronGeometry(0.065, 0);
    const forceMoteAccentMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(initTheme.primary),
      transparent: true,
      opacity: 0.9,
    });
    const forceMoteWhiteMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
    });
    interface ForceMote {
      mesh: THREE.Mesh;
      radius: number;
      speed: number;
      angle0: number;
      yBase: number;
    }
    const forceMotes: ForceMote[] = [];
    for (let i = 0; i < 42; i++) {
      const m = new THREE.Mesh(
        forceMoteGeo,
        i % 3 === 0 ? forceMoteWhiteMat : forceMoteAccentMat
      );
      forceMoteGroup.add(m);
      forceMotes.push({
        mesh: m,
        radius: 1.4 + hash01(i * 11 + 1) * 3.4,
        speed: (hash01(i * 11 + 2) > 0.5 ? 1 : -1) * (2.4 + hash01(i * 11 + 3) * 3.2),
        angle0: hash01(i * 11 + 4) * Math.PI * 2,
        yBase: -0.4 + hash01(i * 11 + 5) * 3.4,
      });
    }

    // PRE-WARM GPU SHADERS & PHYSICAL TRANSMISSION RENDER TARGET AT BOOT!
    // (Renders hardware once at microscopic 0.0002 scale behind the opaque logo core so Three.js compiles
    // the transmission FBO & shadow shaders right now instead of hitching when ENTER STUDIO is clicked!)
    hardware.root.visible = true;
    hardware.root.scale.setScalar(0.0002);
    for (const bb of budBricks) {
      bb.obj.visible = true;
    }
    renderer.compile(scene, camera);
    renderer.render(scene, camera);
    hardware.root.visible = false;
    hardware.root.scale.setScalar(1);
    for (const bb of budBricks) {
      if (bb.internalOnly) bb.obj.visible = false;
    }

    // =========================================================================
    // 60FPS ANIMATION & 3D LOGO -> BUDS TRANSFORMATION LOOP
    // =========================================================================
    const clock = new THREE.Clock();
    const targetPrimary = new THREE.Color();
    const targetSecondary = new THREE.Color();
    const targetMetal = new THREE.Color();
    const targetDarkTrim = new THREE.Color();
    const studioRimColor = new THREE.Color(0x88b4ff);
    const targetShellColor = new THREE.Color();
    const targetCaseSurface = new THREE.Color();
    const targetCaseAttenuation = new THREE.Color();
    const targetDarkColor = new THREE.Color();
    const targetTrayColor = new THREE.Color();
    const targetDialMetal = new THREE.Color();
    const targetTipColor = new THREE.Color();
    const targetAccentColor = new THREE.Color();

    const startCamPos = new THREE.Vector3(0, 0, 10.5);
    const endCamPos = new THREE.Vector3(...CAMERA_TARGETS.hero.pos);
    const startLookAt = new THREE.Vector3(0, 0.52, 0);
    const endLookAt = new THREE.Vector3(...CAMERA_TARGETS.hero.lookAt);
    const curCamPos = new THREE.Vector3();
    const curLookAt = new THREE.Vector3();

    const startKeyPos = new THREE.Vector3(5, 8, 9);
    const endKeyPos = new THREE.Vector3(6, 11, 7);
    const startRimPos = new THREE.Vector3(-6, 5, -6);
    const endRimPos = new THREE.Vector3(-7, 5, -6);
    const startAccentPos = new THREE.Vector3(-4, -3, 6);
    const endAccentPos = new THREE.Vector3(-3.5, -1.5, 4.5);

    const qIdentity = new THREE.Quaternion();
    const qTempA = new THREE.Quaternion();
    const qTempB = new THREE.Quaternion();
    const qSpin = new THREE.Quaternion();
    const qOpenLid = new THREE.Quaternion();
    const eOpenLid = new THREE.Euler(0, 0, 0);
    const oneVec = new THREE.Vector3(1, 1, 1);
    const tempV = new THREE.Vector3();
    const tempV2 = new THREE.Vector3();
    const yUpAxis = new THREE.Vector3(0, 1, 0);

    let syncedCwId: ColorwayId = liveRef.current.colorwayId;
    let syncedTip: EarTipSize = liveRef.current.tipSize;
    let syncedEngraving = liveRef.current.engraving;

    let entranceProgress = 0;
    let morphProgress = 0;
    let launchCaptured = false;
    let morphCompleted = false;

    const launchSnap = {
      logoY: 0.52,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      scale: new THREE.Vector3(1, 1, 1),
      outerRotZ: 0,
      innerRotX: 0,
      innerRotY: 0,
    };

    const NODE_STAGES = [0, 1, 2, 3, 4, 4, 4, 4];
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (document.hidden && !liveRef.current.isLaunching) {
        clock.getDelta();
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();
      const st = liveRef.current;

      // Sync hardware decals / tip size if changed
      if (st.colorwayId !== syncedCwId || st.engraving !== syncedEngraving) {
        syncedCwId = st.colorwayId;
        syncedEngraving = st.engraving;
        hardware.updateBranding(COLORWAYS[syncedCwId], syncedEngraving);
      }
      if (st.tipSize !== syncedTip) {
        syncedTip = st.tipSize;
        hardware.updateTipSize(syncedTip);
      }
      hardware.lanyardGroup.visible = st.includeLanyard;

      // Smoothly interpolate Logo & Hardware Colorway PBR Materials
      const theme = LOGO_THEMES[st.colorwayId];
      const cw = COLORWAYS[st.colorwayId];
      targetPrimary.set(theme.primary);
      targetSecondary.set(theme.secondary);
      targetMetal.set(theme.metal);
      targetDarkTrim.set(theme.darkTrim);
      const cLerp = 1 - Math.exp(-8 * dt);
      primaryMat.color.lerp(targetPrimary, cLerp);
      primaryMat.emissive.lerp(targetPrimary, cLerp);
      neonTraceMat.color.lerp(targetPrimary, cLerp);
      neonTraceMat.emissive.lerp(targetPrimary, cLerp);
      secondaryNeonMat.color.lerp(targetSecondary, cLerp);
      secondaryNeonMat.emissive.lerp(targetSecondary, cLerp);
      jellyHoloMat.color.lerp(targetSecondary, cLerp);
      metalMat.color.lerp(targetMetal, cLerp);
      darkAnodizedMat.color.lerp(targetDarkTrim, cLerp);
      forceMoteAccentMat.color.copy(primaryMat.color);
      if (!st.isLaunching) {
        cyanRim.color.lerp(targetSecondary, cLerp);
      }

      targetShellColor.set(cw.shellHex);
      targetCaseSurface.copy(computeOpticalSurfaceTint(cw.caseClearHex));
      targetCaseAttenuation.set(cw.caseClearHex).multiplyScalar(0.68);
      targetDarkColor.set(cw.shellDarkHex);
      targetTrayColor.set(cw.innerTrayHex);
      targetDialMetal.set(cw.dialMetalHex);
      targetTipColor.set(cw.tipHex);
      targetAccentColor.set(cw.accentHex);

      hardware.materials.shellMat.color.lerp(targetShellColor, cLerp);
      hardware.materials.caseClearMat.color.lerp(targetCaseSurface, cLerp);
      hardware.materials.caseClearMat.attenuationColor.lerp(
        targetCaseAttenuation,
        cLerp
      );
      hardware.materials.shellDarkMat.color.lerp(targetDarkColor, cLerp);
      hardware.materials.innerTrayMat.color.lerp(targetTrayColor, cLerp);
      hardware.materials.dialMetalMat.color.lerp(targetDialMetal, cLerp);
      hardware.materials.earTipMat.color.lerp(targetTipColor, cLerp);
      hardware.materials.accentMat.color.lerp(targetAccentColor, cLerp);
      hardware.materials.accentMat.emissive.lerp(targetAccentColor, cLerp);
      accentPoint.color.lerp(
        st.isLaunching ? targetAccentColor : targetPrimary,
        cLerp
      );

      // Live Web Audio Beat Telemetry
      const telemetry = soundEngine.getAudioTelemetry();
      const musicLive = soundEngine.getIsPlaying();
      const beatKick = musicLive ? telemetry.kickPulse : 0;
      const beatSnare = musicLive ? telemetry.snarePulse : 0;

      // =======================================================================
      // MODE A: INTERACTIVE 3D LOGO SCULPTURE + LIVE MUSIC BEAT BOUNCE
      // =======================================================================
      if (!st.isLaunching) {
        if (entranceProgress < 1) {
          entranceProgress = Math.min(1, entranceProgress + dt * 1.15);
        }
        const entranceEase = 1 - Math.pow(1 - entranceProgress, 3);

        // Elastic Jello Squash-and-Stretch Spring
        const springK = 190;
        const damping = 11;
        const accel = -springK * (st.jellyScale - 1) - damping * st.jellyVel;
        st.jellyVel += accel * dt;
        st.jellyScale += st.jellyVel * dt;

        // Beat-Synced Vertical Bounce & Scale Punch when Music Plays!
        const modeAmp = st.playMode === 'bounce' ? 1.32 : 1.0;
        const targetBounceY = musicLive
          ? (beatKick * 0.29 +
              Math.sin(telemetry.beatPhase * Math.PI * 2) * 0.045 -
              beatSnare * 0.055) *
            modeAmp
          : st.playMode === 'bounce'
          ? Math.pow(Math.max(0, Math.sin(t * 6.5)), 4) * 0.16
          : 0;
        st.beatBounceY = THREE.MathUtils.lerp(
          st.beatBounceY,
          targetBounceY,
          1 - Math.exp(-18 * dt)
        );
        logoRoot.position.y = 0.52 + st.beatBounceY;
        satGroup.position.y = 0.52 + st.beatBounceY * 0.6;

        const targetMusicPulse = musicLive
          ? 1 + (beatKick * 0.165 + telemetry.bassEnergy * 0.075) * modeAmp
          : st.playMode === 'bounce'
          ? 1 + Math.pow(Math.max(0, Math.sin(t * 6.5)), 4) * 0.19
          : 1 + Math.sin(t * 2.2) * 0.025;
        st.beatScaleSmooth = THREE.MathUtils.lerp(
          st.beatScaleSmooth,
          targetMusicPulse,
          1 - Math.exp(-20 * dt)
        );

        const finalScale = Math.max(
          0.05,
          entranceEase * st.jellyScale * st.beatScaleSmooth
        );
        const kickAniso = musicLive ? beatKick * 0.06 * modeAmp : 0;
        const stretchXY = finalScale * (1 + kickAniso);
        const squashZ =
          entranceEase *
          (2 - st.jellyScale) *
          st.beatScaleSmooth *
          (1 - kickAniso * 0.9);
        logoRoot.scale.set(stretchXY, stretchXY, Math.max(0.2, squashZ));

        // Spin Momentum + Magnetic Cursor Tilt + Beat Groove Roll
        if (!isDragging) {
          const beatSpinBoost = musicLive ? 1 + telemetry.bassEnergy * 0.85 : 1;
          logoRoot.rotation.y += st.spinVelY * beatSpinBoost * dt;
          logoRoot.rotation.x += st.spinVelX * dt;

          st.spinVelY = THREE.MathUtils.lerp(st.spinVelY, 0.45, dt * 2.4);
          st.spinVelX = THREE.MathUtils.lerp(st.spinVelX, 0, dt * 3.0);

          if (st.playMode === 'gyro') {
            const targetTiltX =
              -st.pointerNdcY * 0.42 + (musicLive ? beatKick * -0.09 : 0);
            logoRoot.rotation.x = THREE.MathUtils.lerp(
              logoRoot.rotation.x,
              targetTiltX,
              dt * (musicLive ? 8 : 3.5)
            );
          }

          const grooveZ = musicLive
            ? Math.sin(telemetry.beatPhase * Math.PI * 2) * beatSnare * 0.12
            : 0;
          logoRoot.rotation.z = THREE.MathUtils.lerp(
            logoRoot.rotation.z,
            grooveZ,
            dt * 10
          );
        }

        // Counter-Rotating Gimbal Rings (Accelerate subtly on high hats & bass)
        const gimbalBeat = musicLive ? 1 + telemetry.highEnergy * 1.1 : 1;
        outerHaloGroup.rotation.z += dt * 0.28 * gimbalBeat;
        innerGimbalGroup.rotation.x =
          Math.sin(t * 1.3) * 0.62 + (musicLive ? beatSnare * 0.18 : 0);
        innerGimbalGroup.rotation.y -= dt * 0.85 * gimbalBeat;

        // Zero-G Explode Mode + Subtle Beat Breathing on Monogram Bars
        const wantExplode =
          st.playMode === 'explode'
            ? st.isHoveringEmblem
              ? 1.0
              : 0.55 + Math.sin(t * 2.4) * 0.25 + (musicLive ? beatKick * 0.28 : 0)
            : (1 - entranceEase) * 1.8 + (musicLive ? beatKick * 0.11 : 0);
        st.hoverExplode = THREE.MathUtils.lerp(
          st.hoverExplode,
          wantExplode,
          dt * (musicLive ? 12 : 7)
        );

        for (const part of monogramParts) {
          const base = part.userData.basePos as THREE.Vector3;
          const dir = part.userData.explodeDir as THREE.Vector3;
          part.position.copy(base).addScaledVector(dir, st.hoverExplode * 0.75);
        }

        // Signature Faceted Cyber-Reactor Core Heartbeat + Exoskeleton Spin + Plasma Flash
        const orbScale =
          1 +
          (musicLive
            ? beatKick * 0.36 + telemetry.bassEnergy * 0.18
            : Math.sin(t * 5.2) * 0.1) +
          st.hoverExplode * 0.15;
        bassOrb.scale.setScalar(orbScale);
        reactorCageA.rotation.z += dt * (1.5 + (musicLive ? telemetry.bassEnergy * 3.2 : 0));
        reactorCageB.rotation.x -= dt * (1.9 + (musicLive ? telemetry.highEnergy * 2.8 : 0));
        primaryMat.emissiveIntensity =
          0.95 + (musicLive ? beatKick * 1.15 + telemetry.bassEnergy * 0.65 : Math.sin(t * 3.4) * 0.14);
        neonTraceMat.emissiveIntensity =
          2.25 + (musicLive ? beatKick * 1.6 + telemetry.bassEnergy * 0.8 : Math.sin(t * 4.1) * 0.25);
        secondaryNeonMat.emissiveIntensity =
          2.0 + (musicLive ? beatSnare * 1.5 + telemetry.highEnergy * 0.9 : Math.cos(t * 3.7) * 0.25);
        accentPoint.intensity =
          4.8 + (musicLive ? beatKick * 3.2 + telemetry.bassEnergy * 1.8 : 0);

        // 36 Outer CNC Knurl Notches -> Live 360-Degree 3D Spectrum Analyzer when Music Plays!
        for (let i = 0; i < knurlMeshes.length; i++) {
          const km = knurlMeshes[i];
          const base = km.userData.basePos as THREE.Vector3;
          const binEnergy = musicLive
            ? (telemetry.freqBins[(i % 18) + 1] || 0) / 255
            : 0;
          const radialWave = musicLive
            ? binEnergy * 0.2 + beatKick * 0.075
            : st.playMode === 'bounce'
            ? Math.sin(t * 8 + i * 0.5) * 0.12
            : st.hoverExplode * 0.28;
          km.position.copy(base).multiplyScalar(1 + radialWave);
          km.scale.set(1, 1 + binEnergy * 0.9, 1);
        }

        // Orbiting Magnetic Sound Satellites (Pulse radially on kick!)
        const satBeatPush = musicLive
          ? 1 + beatKick * 0.14 + telemetry.highEnergy * 0.1
          : 1;
        for (const sat of satellites) {
          const angle = sat.phase + t * sat.orbitSpeed;
          const r = sat.orbitRadius * satBeatPush;
          const ox = Math.cos(angle) * r;
          const oy = Math.sin(angle) * r * 0.68;
          const oz = Math.sin(angle + sat.tiltZ) * 1.45;

          sat.scatterVel.addScaledVector(sat.scatterOffset, -38 * dt);
          sat.scatterVel.multiplyScalar(Math.exp(-5.5 * dt));
          sat.scatterOffset.addScaledVector(sat.scatterVel, dt);

          const worldCursorX = st.pointerNdcX * 4.8;
          const worldCursorY = st.pointerNdcY * 3.4;
          const dx = ox - worldCursorX;
          const dy = oy - worldCursorY;
          const distSq = dx * dx + dy * dy;
          if (distSq < 2.2 && distSq > 0.001) {
            const push = (1 - Math.sqrt(distSq) / 1.48) * 12 * dt;
            sat.scatterVel.x += (dx / Math.sqrt(distSq)) * push;
            sat.scatterVel.y += (dy / Math.sqrt(distSq)) * push;
          }

          sat.mesh.position.set(
            (ox + sat.scatterOffset.x) * entranceEase,
            (oy + sat.scatterOffset.y) * entranceEase,
            oz + sat.scatterOffset.z
          );
          sat.mesh.rotation.x += sat.tumbleSpeed.x * dt;
          sat.mesh.rotation.y += sat.tumbleSpeed.y * dt;
          sat.mesh.rotation.z += sat.tumbleSpeed.z * dt;
          sat.mesh.scale.setScalar(
            sat.baseScale * (1 + (musicLive ? beatKick * 0.28 : 0))
          );
        }
      } else {
        // =====================================================================
        // MODE B: LEGO STAR WARS "THE FORCE" SHATTER & BRICK-BY-BRICK REASSEMBLY
        // =====================================================================
        if (!launchCaptured) {
          launchCaptured = true;
          launchSnap.logoY = logoRoot.position.y;
          launchSnap.rotX = wrapAngle(logoRoot.rotation.x);
          launchSnap.rotY = wrapAngle(logoRoot.rotation.y);
          launchSnap.rotZ = wrapAngle(logoRoot.rotation.z);
          launchSnap.scale.copy(logoRoot.scale);
          launchSnap.outerRotZ = wrapAngle(outerHaloGroup.rotation.z);
          launchSnap.innerRotX = wrapAngle(innerGimbalGroup.rotation.x);
          launchSnap.innerRotY = wrapAngle(innerGimbalGroup.rotation.y);
          for (const sat of satellites) {
            sat.mesh.getWorldPosition(sat.launchStartWorld);
          }
          satGroup.position.set(0, 0, 0);
          spawnBoopEffects();
        }

        morphProgress = Math.min(1, morphProgress + dt / MORPH_DURATION);
        const p = morphProgress;

        // 1. Smooth Cinematic Camera Glide from Center Logo -> Full-Bleed Right-Stage Hero View
        const camT = rangeEase(p, 0.06, 0.96);
        camera.fov = THREE.MathUtils.lerp(38, 36, camT);
        curCamPos.lerpVectors(startCamPos, endCamPos, camT);
        // Pull back slightly during mid-explosion so the entire 60-brick Force cloud frames dramatically!
        const explosionPullback = Math.sin(camT * Math.PI);
        curCamPos.y += explosionPullback * 0.75;
        curCamPos.z += explosionPullback * 1.45;
        curLookAt.lerpVectors(startLookAt, endLookAt, camT);

        camera.position.copy(curCamPos);
        camera.lookAt(curLookAt);
        applyStageCameraOffset(camera, cwPx, chPx, camT);

        // 2. Studio Lighting interpolates smoothly to exact EarbudsScene3D balance
        const lightT = rangeEase(p, 0.12, 0.94);
        ambientLight.intensity = THREE.MathUtils.lerp(0.4, 0.35, lightT);
        keyLight.intensity = THREE.MathUtils.lerp(2.5, 2.2, lightT);
        keyLight.position.lerpVectors(startKeyPos, endKeyPos, lightT);
        cyanRim.intensity = THREE.MathUtils.lerp(2.5, 1.35, lightT);
        cyanRim.color.lerpColors(targetSecondary, studioRimColor, lightT);
        cyanRim.position.lerpVectors(startRimPos, endRimPos, lightT);
        grazeRim.intensity = THREE.MathUtils.lerp(1.45, 0, lightT);
        // Telekinetic Force flash spike during initial explosion!
        const forceFlash = Math.sin(rangeEase(p, 0.0, 0.28) * Math.PI) * 3.5;
        accentPoint.intensity =
          THREE.MathUtils.lerp(4.8, 1.4, lightT) + forceFlash;
        accentPoint.position.lerpVectors(startAccentPos, endAccentPos, lightT);
        renderer.toneMappingExposure = THREE.MathUtils.lerp(1.2, 1.12, lightT);
        scene.environmentIntensity = THREE.MathUtils.lerp(1.05, 1.15, lightT);

        // 3. VIOLENT 3D LOGO SHATTER: Every tooth, ring & bar blows apart and transmutes into Force energy!
        const shatterT = 1 - Math.pow(1 - THREE.MathUtils.clamp(p / 0.32, 0, 1), 2.4);
        const shardVanish = rangeEase(p, 0.24, 0.56);
        logoRoot.visible = p < 0.57;

        if (logoRoot.visible) {
          // Freeze/unwind parent slightly while individual pieces blast outward
          logoRoot.position.set(0, launchSnap.logoY, 0);
          logoRoot.rotation.set(
            launchSnap.rotX * (1 - shatterT * 0.5),
            launchSnap.rotY + shatterT * 0.6,
            launchSnap.rotZ * (1 - shatterT * 0.5)
          );
          logoRoot.scale.copy(launchSnap.scale);

          // All 36 CNC Knurl Teeth detach and blast outward in 3D with wild spin!
          for (let i = 0; i < knurlMeshes.length; i++) {
            const km = knurlMeshes[i];
            const base = km.userData.basePos as THREE.Vector3;
            const bVel = km.userData.blastVel as THREE.Vector3;
            const bSpin = km.userData.blastSpin as THREE.Vector3;
            km.position.copy(base).addScaledVector(bVel, shatterT * 0.95);
            km.rotation.set(
              bSpin.x * shatterT * 0.45,
              bSpin.y * shatterT * 0.45,
              (km.userData.baseRotZ as number) + bSpin.z * shatterT * 0.35
            );
            km.scale.setScalar(Math.max(0.001, 1 - shardVanish));
          }

          // Outer Halo Torus & Inner Wave Ring blow apart on opposing gyroscopic axes
          outerTorus.position.set(-1.6 * shatterT, 0.9 * shatterT, -1.2 * shatterT);
          outerTorus.rotation.set(shatterT * 1.9, shatterT * -1.4, 0);
          outerTorus.scale.setScalar(Math.max(0.001, (1 + shatterT * 0.25) * (1 - shardVanish)));

          innerGimbalGroup.position.set(1.4 * shatterT, -0.8 * shatterT, 1.1 * shatterT);
          innerGimbalGroup.rotation.set(
            launchSnap.innerRotX + shatterT * 2.6,
            launchSnap.innerRotY - shatterT * 2.2,
            shatterT * 1.5
          );
          innerGimbalGroup.scale.setScalar(Math.max(0.001, 1 - shardVanish));

          // 4 Monogram Bars & Bass Orb blast outward, tremble in Force suspension, then zip toward the Buds!
          const barToBudT = rangeEase(p, 0.22, 0.56);
          for (let mIdx = 0; mIdx < monogramParts.length; mIdx++) {
            const part = monogramParts[mIdx];
            const base = part.userData.basePos as THREE.Vector3;
            const dir = part.userData.explodeDir as THREE.Vector3;
            const isLeft = part.userData.targetBud === 'L';
            const dest = isLeft
              ? hardware.leftBud.floatPos
              : hardware.rightBud.floatPos;

            tempV.copy(base).addScaledVector(dir, shatterT * 2.65);
            // Telekinetic Force tremor while suspended!
            const barTremor = (1 - barToBudT) * shatterT * 0.06;
            tempV.x += Math.sin(t * 58 + mIdx * 2.1) * barTremor;
            tempV.y += Math.cos(t * 62 + mIdx * 1.7) * barTremor;

            tempV2.copy(dest).y -= launchSnap.logoY;
            part.position.lerpVectors(tempV, tempV2, barToBudT);
            part.rotation.set(
              shatterT * (mIdx % 2 === 0 ? 2.4 : -2.1) * (1 - barToBudT),
              shatterT * 2.8 * (1 - barToBudT),
              shatterT * -1.8 * (1 - barToBudT)
            );
            part.scale.setScalar(Math.max(0.001, 1 - shardVanish));
          }
        }

        // 14 Satellites blast outward then swirl in a helical Force vortex into the assembling buds!
        const satVortexT = rangeEase(p, 0.14, 0.82);
        const satFade = rangeEase(p, 0.68, 0.86);
        satGroup.visible = p < 0.87;
        if (satGroup.visible) {
          for (let i = 0; i < satellites.length; i++) {
            const sat = satellites[i];
            const dest =
              i % 2 === 0
                ? hardware.leftBud.floatPos
                : hardware.rightBud.floatPos;
            const blastOut = Math.sin(rangeEase(p, 0.0, 0.36) * Math.PI) * 1.85;
            tempV
              .copy(sat.launchStartWorld)
              .multiplyScalar(1 + blastOut * 0.45);
            sat.mesh.position.lerpVectors(tempV, dest, satVortexT);
            const helixR = (1 - satVortexT) * 1.15;
            const helixA = t * 7.5 + i * 0.9;
            sat.mesh.position.x += Math.cos(helixA) * helixR * 0.45;
            sat.mesh.position.y += Math.sin(satVortexT * Math.PI) * 0.85;
            sat.mesh.position.z += Math.sin(helixA) * helixR * 0.45;
            sat.mesh.scale.setScalar(Math.max(0.001, 1 - satFade));
          }
        }

        // 4. TELEKINETIC FORCE ENERGY MOTES (42 Swirling Crimson/White Force Sparks!)
        forceMoteGroup.visible = p > 0.01 && p < 0.94;
        if (forceMoteGroup.visible) {
          const moteEnv =
            Math.sin(THREE.MathUtils.clamp(p / 0.94, 0, 1) * Math.PI);
          const converge = rangeEase(p, 0.45, 0.92);
          forceMoteAccentMat.opacity = 0.92 * moteEnv;
          forceMoteWhiteMat.opacity = 0.85 * moteEnv;
          for (let i = 0; i < forceMotes.length; i++) {
            const fm = forceMotes[i];
            const ang = fm.angle0 + t * fm.speed;
            const rad = fm.radius * (1 - converge * 0.82);
            const centerTargetX = i % 3 === 0 ? 0.9 : i % 3 === 1 ? -0.35 : 2.15;
            const centerTargetY = i % 3 === 0 ? 0.2 : 2.25;
            fm.mesh.position.set(
              THREE.MathUtils.lerp(0, centerTargetX, converge) + Math.cos(ang) * rad,
              THREE.MathUtils.lerp(fm.yBase, centerTargetY, converge) +
                Math.sin(t * 9 + i) * 0.14,
              Math.sin(ang) * rad * 0.75
            );
            fm.mesh.rotation.set(t * 5 + i, t * 4, 0);
            fm.mesh.scale.setScalar(Math.max(0.01, moteEnv * (1.25 - converge * 0.6)));
          }
        }

        // 5. 60-PART LEGO STAR WARS "FORCE-BUILD": Shatter Burst -> Zero-G Force Tremor -> Whip & Click Snap!
        hardware.root.visible = p >= 0.015;
        if (hardware.root.visible) {
          const blastOutT =
            1 - Math.pow(1 - THREE.MathUtils.clamp((p - 0.015) / 0.17, 0, 1), 3);
          const emergeScale = THREE.MathUtils.clamp((p - 0.015) / 0.11, 0.01, 1);

          const targetDialAngle = (st.volume / 100) * Math.PI * 3.5;
          const dialSpinFlourish =
            targetDialAngle + (1 - rangeEase(p, 0.55, 0.92)) * Math.PI * 3.0;
          hardware.smartDialWheel.rotation.y = -dialSpinFlourish;

          const updateForceBrick = (brick: ForceBrick, targetQuatOverride?: THREE.Quaternion) => {
            const snapStart = 0.21 + brick.rank * 0.54; // 0.21 .. 0.68
            const snapDur = 0.175;
            const u = THREE.MathUtils.clamp((p - snapStart) / snapDur, 0, 1);

            if (u >= 1) {
              // 100.000% locked home!
              brick.obj.position.copy(brick.basePos);
              brick.obj.quaternion.copy(targetQuatOverride || brick.baseQuat);
              brick.obj.scale.copy(brick.baseScale);
              return;
            }

            // Hover coordinate = burst from logo epicenter out to zero-G scatter cloud
            tempV.lerpVectors(brick.originPos, brick.scatterPos, blastOutT);

            // Signature LEGO Star Wars Force telekinesis tremor while levitating!
            const tremorAmp = (1 - u) * blastOutT * 0.052;
            tempV.x += Math.sin(t * 58 + brick.phase) * tremorAmp;
            tempV.y +=
              Math.cos(t * 64 + brick.phase * 1.3) * tremorAmp +
              Math.sin(t * 3.2 + brick.phase) * 0.08 * (1 - u);
            tempV.z += Math.sin(t * 53 + brick.phase * 0.7) * tremorAmp;

            // Fast Whip-Arc + Crisp +5% LEGO Brick-Snap Overshoot!
            const sEase = forceSnapEase(u);
            brick.obj.position.lerpVectors(tempV, brick.basePos, sEase);
            // Parabolic overhead Force-throw arc (zero at u=0 and u=1)
            brick.obj.position.y +=
              Math.sin(u * Math.PI) * brick.arcHeight * (1 - u * 0.3);

            // Tumble spin in zero-G -> rapid axial snap lock!
            qSpin.setFromAxisAngle(brick.rotAxis, t * brick.rotSpeed * (1 - u));
            qTempA.multiplyQuaternions(qSpin, brick.scatterQuat);
            const rotLock = 1 - Math.pow(1 - u, 3.2);
            qTempB.slerpQuaternions(
              qTempA,
              targetQuatOverride || brick.baseQuat,
              rotLock
            );
            brick.obj.quaternion.copy(qTempB);

            // Crisp tactile scale pop right at the moment of brick click (u ~ 0.82)!
            const clickPop =
              u > 0.72 ? Math.sin(((u - 0.72) / 0.28) * Math.PI) * 0.08 : 0;
            brick.obj.scale
              .copy(brick.baseScale)
              .multiplyScalar(emergeScale * (1 + clickPop));
          };

          // A) Assemble all ~45 Capsule, Motherboard, Coil, Gear, Scroller & Dome Lid Bricks!
          const lidOpenAngle = -1.78 * rangeEase(p, 0.74, 0.94);
          eOpenLid.set(lidOpenAngle, 0, 0);
          qOpenLid.setFromEuler(eOpenLid);

          for (let i = 0; i < caseBricks.length; i++) {
            const cb = caseBricks[i];
            if (cb.isLidPivot) {
              updateForceBrick(cb, qOpenLid);
            } else {
              updateForceBrick(cb);
              if (cb.isPinionGear) {
                cb.obj.rotateY(dialSpinFlourish * 2);
              }
            }
          }

          // Lanyard fades/scales in if enabled
          if (st.includeLanyard) {
            hardware.lanyardGroup.scale.setScalar(rangeEase(p, 0.65, 0.88));
          }

          // B) Assemble all 14 Internal & External Layers of Left & Right Earbuds in Mid-Air!
          const hideInternals = p >= 0.93;
          for (let i = 0; i < budBricks.length; i++) {
            const bb = budBricks[i];
            if (bb.internalOnly) {
              bb.obj.visible = !hideInternals;
            } else {
              bb.obj.visible = true;
            }
            updateForceBrick(bb);
          }

          const wooferExcursion = telemetry.bassEnergy * 0.085;
          hardware.leftBud.wooferConeGroup.position.y = wooferExcursion;
          hardware.rightBud.wooferConeGroup.position.y = wooferExcursion;

          // Luminous Force-Lock Touch-Plate Ripple right when the final Ear Tips snap home!
          for (const bud of [hardware.leftBud, hardware.rightBud]) {
            (bud.guideLine.material as THREE.LineBasicMaterial).opacity =
              Math.sin(rangeEase(p, 0.35, 0.90) * Math.PI) * 0.45;
            const rMat = bud.touchRipple.material as THREE.MeshBasicMaterial;
            if (p >= 0.84 && p <= 0.99) {
              const ru = (p - 0.84) / 0.15;
              bud.touchRipple.scale.setScalar(1 + ru * 0.55);
              rMat.opacity = (1 - ru) * 0.95;
            } else {
              rMat.opacity = 0;
              bud.touchRipple.scale.setScalar(1);
            }
          }

          // Status LED & Sequential Internal Signal Bus Ignition Pulse
          if (musicLive) {
            hardware.statusLedMat.emissive.copy(targetAccentColor);
            hardware.statusLedMat.emissiveIntensity =
              1.4 + Math.sin(t * 5.5) * 0.6;
          } else {
            hardware.statusLedMat.emissive.set('#FFFFFF');
            hardware.statusLedMat.emissiveIntensity = 1.6;
          }

          const pulseStagePos = rangeEase(p, 0.58, 0.96) * 5.5;
          const audioGlow = musicLive ? 0.25 + telemetry.bassEnergy * 1.6 : 0;
          hardware.signalPulseNodes.forEach((node, nIdx) => {
            const stage = NODE_STAGES[nIdx];
            const d = pulseStagePos - stage;
            const pulse = Math.exp(-d * d * 2.0) * 3.0;
            const nMat = node.material as THREE.MeshStandardMaterial;
            nMat.color.copy(targetAccentColor);
            nMat.emissive.copy(targetAccentColor);
            nMat.emissiveIntensity =
              0.22 + pulse + (stage >= 3 ? audioGlow : audioGlow * 0.35);
          });

          // Pedestal Contact AO Shadow, Directional Shadow & Technical Turntable Ring Grid fade in smoothly
          const floorT = rangeEase(p, 0.48, 0.94);
          contactShadow.visible = floorT > 0.01;
          shadowCatcher.visible = floorT > 0.01;
          ringGrid.visible = floorT > 0.01;
          contactShadowMat.opacity = 0.88 * floorT;
          shadowCatcherMat.opacity = 0.38 * floorT;
          outerGridMat.opacity = 0.055 * floorT;
          innerGridMat.opacity = 0.04 * floorT;
        }

        if (morphProgress >= 1 && !morphCompleted) {
          morphCompleted = true;
          callbacksRef.current.onCompleteMorph();
        }
      }

      // 8. Update Shockwave Rings
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.age += dt * 2.2;
        if (sw.age >= 1) {
          scene.remove(sw.mesh);
          sw.mesh.geometry.dispose();
          (sw.mesh.material as THREE.Material).dispose();
          shockwaves.splice(i, 1);
        } else {
          const s = 1 + sw.age * 2.8;
          sw.mesh.scale.setScalar(s);
          (sw.mesh.material as THREE.MeshBasicMaterial).opacity =
            (1 - sw.age) * 0.85;
        }
      }

      // 9. Update 3D Confetti Burst Shards
      for (let i = burstParticles.length - 1; i >= 0; i--) {
        const bp = burstParticles[i];
        bp.life -= dt * 1.25;
        if (bp.life <= 0) {
          scene.remove(bp.mesh);
          burstParticles.splice(i, 1);
        } else {
          bp.vel.y -= 6.5 * dt;
          bp.mesh.position.addScaledVector(bp.vel, dt);
          bp.mesh.rotation.x += bp.rotVel.x * dt;
          bp.mesh.rotation.y += bp.rotVel.y * dt;
          bp.mesh.scale.setScalar(Math.max(0.01, bp.life));
        }
      }

      renderer.render(scene, camera);
    };

    animate();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const nw = container.clientWidth;
      const nh = container.clientHeight;
      if (nw === 0 || nh === 0) return;
      cwPx = nw;
      chPx = nh;
      const camBlend = liveRef.current.isLaunching
        ? rangeEase(morphProgress, 0.03, 0.97)
        : 0;
      applyStageCameraOffset(camera, nw, nh, camBlend);
      renderer.setPixelRatio(computeOptimalStudioPixelRatio(nw, nh));
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry?.dispose();
        }
      });
      contactShadowMat.map?.dispose();
      contactShadowMat.dispose();
      for (const texSet of [softDimpleTex, synthRibTex, pixelMatrixTex]) {
        texSet.albedoMap.dispose();
        texSet.normalMap.dispose();
        texSet.roughnessMap.dispose();
        texSet.emissiveMap?.dispose();
      }
      primaryMat.dispose();
      metalMat.dispose();
      darkAnodizedMat.dispose();
      jellyHoloMat.dispose();
      neonTraceMat.dispose();
      secondaryNeonMat.dispose();
      forceMoteGeo.dispose();
      forceMoteAccentMat.dispose();
      forceMoteWhiteMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (domEl.parentElement === container) {
        container.removeChild(domEl);
      }
    };
  }, []);

  const currentTheme = LOGO_THEMES[colorwayId];

  const handleLaunchClick = () => {
    if (isLaunching) return;
    setIsLaunching(true);
    liveRef.current.isLaunching = true;
    soundEngine.playLaunchTransition();
    onStartMorph();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden select-none ${
        isLaunching ? 'pointer-events-none' : ''
      }`}
    >
      {/* Opaque Intro Backdrop — Dissolves smoothly during final Force-Build assembly so studio reveals underneath! */}
      <motion.div
        initial={{ opacity: 1 }}
        animate={{ opacity: isLaunching ? 0 : 1 }}
        transition={{
          delay: isLaunching ? 1.35 : 0,
          duration: isLaunching ? 0.85 : 0.35,
          ease: [0.22, 1, 0.36, 1],
        }}
        className="pointer-events-none absolute inset-0 z-0 bg-[#0A0B0E] bg-dot-matrix"
      >
        {/* Dynamic Ambient Radial Backdrop Glow */}
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[540px] h-[540px] rounded-full blur-[160px] opacity-25 transition-colors duration-500"
          style={{ backgroundColor: currentTheme.primary }}
        />

        {/* Center Background Giant Kinetic Watermark Typography */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <motion.span
            initial={{ opacity: 0, letterSpacing: '0.55em', scale: 0.94 }}
            animate={{
              opacity: isLaunching ? 0 : 0.13,
              letterSpacing: isLaunching ? '0.62em' : '0.36em',
              scale: isLaunching ? 1.06 : 1,
            }}
            transition={{ duration: isLaunching ? 0.55 : 1.4, ease: 'easeOut' }}
            className="text-[17vw] font-bold font-mono text-white leading-none tracking-[0.36em] pl-[0.36em]"
            style={{
              WebkitTextStroke: '1px rgba(255, 255, 255, 0.28)',
              textShadow: `0 0 64px ${currentTheme.primary}40`,
            }}
          >
            FORMA
          </motion.span>
        </div>
      </motion.div>

      {/* Full-Screen Interactive 3D Logo -> Buds Transformation WebGL Canvas */}
      <div ref={canvasWrapRef} className="absolute inset-0 z-10" />

      {/* Top Atmospheric Editorial Coordinates */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: isLaunching ? 0 : 1, y: isLaunching ? -12 : 0 }}
        transition={{ delay: isLaunching ? 0 : 0.2, duration: isLaunching ? 0.38 : 0.9 }}
        className="relative z-20 pointer-events-none w-full px-8 sm:px-14 pt-8 sm:pt-10 flex items-start justify-between"
      >
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-[0.42em] uppercase text-white/65">
            FORMA // ACOUSTIC OBJECTS
          </span>
          <span className="font-mono text-[10px] tracking-[0.28em] text-white/20">
            51.5072° N · 35.6762° N
          </span>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          {/* Subtle Architectural Colorway Micro-Dots (Synced live with Studio Finish!) */}
          <div className="pointer-events-auto flex items-center gap-3 py-1">
            {COLORWAY_ORDER.map((id, idx) => {
              const th = LOGO_THEMES[id];
              const active = id === colorwayId;
              return (
                <button
                  key={id}
                  onClick={() => {
                    onSelectColorway(id);
                    soundEngine.playLogoBoop(idx);
                  }}
                  aria-label={th.name}
                  title={th.name}
                  className="group relative p-1.5 flex items-center justify-center"
                >
                  <span
                    className={`block rounded-full transition-all duration-500 ${
                      active
                        ? 'w-2 h-2 opacity-95 scale-110'
                        : 'w-1.5 h-1.5 opacity-25 group-hover:opacity-70'
                    }`}
                    style={{
                      backgroundColor: active ? th.dotColor : '#ffffff',
                      boxShadow: active ? `0 0 12px ${th.primary}` : 'none',
                    }}
                  />
                </button>
              );
            })}
          </div>

          {boopCombo > 0 ? (
            <motion.span
              key={boopCombo}
              initial={{ opacity: 0.2, y: -3 }}
              animate={{ opacity: 0.55, y: 0 }}
              className="font-mono text-[10px] tracking-[0.34em] uppercase text-white"
            >
              RESONANCE // {String(boopCombo).padStart(2, '0')}
            </motion.span>
          ) : (
            <span className="font-mono text-[10px] tracking-[0.3em] uppercase text-white/20 hidden sm:inline">
              {isPlayingAudio ? 'BEAT SYNC // LIVE' : 'INTERACTIVE SCULPTURE'}
            </span>
          )}
        </div>
      </motion.div>

      {/* Bottom Artistic Editorial Horizon — Seamless Mode + Beat Playback Strip */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: isLaunching ? 0 : 1, y: isLaunching ? 16 : 0 }}
        transition={{
          delay: isLaunching ? 0 : 0.35,
          duration: isLaunching ? 0.36 : 0.9,
          ease: [0.22, 1, 0.36, 1],
        }}
        className="relative z-20 pointer-events-none w-full px-6 sm:px-14 pb-9 sm:pb-12 flex flex-col items-center"
      >
        {/* Whisper-thin Kinetic State Typography (Dead-center over Enter Studio) */}
        <div className="pointer-events-auto flex flex-col items-center gap-3 mb-6">
          <nav
            aria-label="Sculpture Physics Mode"
            className="flex flex-wrap items-center justify-center gap-x-6 sm:gap-x-10 gap-y-2"
          >
            {(
              [
                { id: 'gyro' as LogoPlayMode, index: 'I', label: 'Gyro' },
                { id: 'bounce' as LogoPlayMode, index: 'II', label: 'Pulse' },
                { id: 'explode' as LogoPlayMode, index: 'III', label: 'Split' },
                { id: 'party' as LogoPlayMode, index: 'IV', label: 'Spectrum' },
              ] as const
            ).map((m) => {
              const active = playMode === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => {
                    setPlayMode(m.id);
                    soundEngine.playTouchDimple();
                  }}
                  className="group relative py-2 flex items-baseline gap-2 transition-opacity duration-300"
                >
                  <span
                    className="font-mono text-[9px] tracking-[0.2em] transition-colors duration-300"
                    style={{
                      color: active
                        ? currentTheme.primary
                        : 'rgba(255,255,255,0.22)',
                    }}
                  >
                    {m.index}
                  </span>
                  <span
                    className={`font-mono text-[11px] uppercase tracking-[0.28em] transition-colors duration-300 ${
                      active
                        ? 'text-white/90'
                        : 'text-white/28 group-hover:text-white/65'
                    }`}
                  >
                    {m.label}
                  </span>

                  {active && (
                    <motion.span
                      layoutId="editorialModeUnderline"
                      transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                      className="absolute bottom-0 inset-x-0 h-[1px]"
                      style={{
                        background: `linear-gradient(90deg, transparent, ${currentTheme.primary}, transparent)`,
                      }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Centered Beat Audio Toggle */}
          <button
            onClick={onToggleAudio}
            aria-pressed={isPlayingAudio}
            className="group relative py-1.5 flex items-center justify-center gap-2 transition-opacity duration-300"
          >
            <span
              className="font-mono text-[9px] tracking-[0.2em] transition-colors duration-300"
              style={{
                color: isPlayingAudio
                  ? currentTheme.primary
                  : 'rgba(255,255,255,0.22)',
              }}
            >
              V
            </span>

            <span
              aria-hidden="true"
              className="inline-flex items-end gap-[2px] h-2.5"
            >
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`w-[1.5px] transition-colors duration-300 ${
                    isPlayingAudio ? 'animate-eq-bar' : ''
                  }`}
                  style={{
                    height: isPlayingAudio ? [8, 10, 7, 9][i] : 3,
                    backgroundColor: isPlayingAudio
                      ? currentTheme.primary
                      : 'rgba(255,255,255,0.28)',
                    animationDelay: `${i * 115}ms`,
                  }}
                />
              ))}
            </span>

            <span
              className={`font-mono text-[10px] uppercase tracking-[0.28em] transition-colors duration-300 ${
                isPlayingAudio
                  ? 'text-white/90'
                  : 'text-white/35 group-hover:text-white/75'
              }`}
            >
              {isPlayingAudio ? 'Audio Live' : 'Play Audio'}
            </span>

            {isPlayingAudio && (
              <motion.span
                initial={{ opacity: 0, scaleX: 0.4 }}
                animate={{ opacity: 1, scaleX: 1 }}
                exit={{ opacity: 0 }}
                className="absolute bottom-0 inset-x-0 h-[1px]"
                style={{
                  background: `linear-gradient(90deg, transparent, ${currentTheme.primary}, transparent)`,
                }}
              />
            )}
          </button>
        </div>

        {/* Architectural Hairline Horizon + Editorial Aperture Trigger */}
        <div className="w-full max-w-2xl flex items-center gap-5 sm:gap-8">
          <div className="flex-1 h-[1px] bg-gradient-to-r from-transparent via-white/12 to-white/25" />

          <button
            onClick={handleLaunchClick}
            className="pointer-events-auto group relative px-7 py-3 flex items-center gap-4 transition-all duration-500"
          >
            <span
              className="pointer-events-none absolute inset-0 rounded-full opacity-0 group-hover:opacity-25 blur-xl transition-opacity duration-500"
              style={{ backgroundColor: currentTheme.primary }}
            />

            <span className="pointer-events-none absolute top-0 left-0 w-2 h-2 border-t border-l border-white/25 group-hover:border-white/75 group-hover:w-3 group-hover:h-3 transition-all duration-300" />
            <span className="pointer-events-none absolute top-0 right-0 w-2 h-2 border-t border-r border-white/25 group-hover:border-white/75 group-hover:w-3 group-hover:h-3 transition-all duration-300" />
            <span className="pointer-events-none absolute bottom-0 left-0 w-2 h-2 border-b border-l border-white/25 group-hover:border-white/75 group-hover:w-3 group-hover:h-3 transition-all duration-300" />
            <span className="pointer-events-none absolute bottom-0 right-0 w-2 h-2 border-b border-r border-white/25 group-hover:border-white/75 group-hover:w-3 group-hover:h-3 transition-all duration-300" />

            <span
              className="w-1.5 h-1.5 rounded-full transition-transform duration-300 group-hover:scale-150"
              style={{ backgroundColor: currentTheme.primary }}
            />

            <span className="font-mono text-[11px] sm:text-xs uppercase tracking-[0.38em] text-white/70 group-hover:text-white transition-colors duration-300">
              Enter Studio
            </span>

            <span className="font-mono text-xs text-white/35 group-hover:text-white/90 group-hover:translate-x-1.5 transition-all duration-300">
              &rarr;
            </span>
          </button>

          <div className="flex-1 h-[1px] bg-gradient-to-l from-transparent via-white/12 to-white/25" />
        </div>
      </motion.div>
    </motion.div>
  );
};
