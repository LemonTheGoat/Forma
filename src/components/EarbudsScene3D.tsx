import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { soundEngine } from '../audio/SoundEngine';
import {
  buildCmfHardware,
  CmfHardwareRig,
  computeOpticalSurfaceTint,
} from '../three/buildCmfHardware';
import { createStudioContactShadowTexture } from '../three/proceduralTextures';
import {
  AncMode,
  CameraPreset,
  COLORWAYS,
  ColorwayId,
  EarTipSize,
  EXPLODED_PARTS,
} from '../types/product';

export interface EarbudsScene3DProps {
  colorwayId: ColorwayId;
  cameraPreset: CameraPreset;
  caseOpen: boolean;
  budsFloating: boolean;
  explodeAmount: number; // 0..1
  tipSize: EarTipSize;
  includeLanyard: boolean;
  engraving: string;
  volume: number; // 0..100
  ancMode: AncMode;
  isPlayingAudio: boolean;
  selectedPartId: string;
  showHotspots: boolean;
  isRevealed?: boolean;
  onToggleCaseOpen: () => void;
  onToggleBudsFloating: () => void;
  onDialRotate: (deltaSteps: number) => void;
  onDialPress: (pressKind: 'single' | 'double') => void;
  onTapTouchDimple: (side: 'L' | 'R') => void;
  onSelectExplodedPart: (partId: string) => void;
}

export const HERO_VIEW_OFFSET_RATIO = 0.165;

/**
 * Computes an adaptive supersampled pixel ratio:
 * - Boosts 1x/1.25x desktop monitors up to ~1.6x so curved edges and thin metallic bevels stay silky-smooth
 * - Caps total physical framebuffer pixels (~4.8M px) so the 4x-MSAA HalfFloat transmission FBO stays locked at 60-120fps on 4K displays
 */
export function computeOptimalStudioPixelRatio(w: number, h: number): number {
  const rawDpr = window.devicePixelRatio || 1;
  const desiredDpr = Math.min(Math.max(rawDpr * 1.25, 1.6), 2.0);
  const maxPhysicalPixels = 4_800_000;
  const budgetDpr = Math.sqrt(maxPhysicalPixels / Math.max(1, w * h));
  return Math.max(Math.min(rawDpr, 1.5), Math.min(desiredDpr, budgetDpr));
}

export function applyStageCameraOffset(
  camera: THREE.PerspectiveCamera,
  w: number,
  h: number,
  blend = 1
) {
  camera.aspect = w / h;
  if (w >= 1024 && blend > 0.001) {
    const offsetX = -Math.round(w * HERO_VIEW_OFFSET_RATIO * blend);
    camera.setViewOffset(w, h, offsetX, 0, w, h);
  } else {
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
}

export const CAMERA_TARGETS: Record<
  CameraPreset,
  { pos: [number, number, number]; lookAt: [number, number, number] }
> = {
  hero: {
    pos: [6.8, 4.9, 8.9],
    lookAt: [0.05, 0.85, -0.05],
  },
  'case-open': {
    pos: [0.95, 7.1, 5.9],
    lookAt: [0.95, 0.15, -0.05],
  },
  'smart-dial': {
    pos: [-5.6, 2.35, 4.6],
    lookAt: [-2.25, 0.12, 0.0],
  },
  'buds-float': {
    pos: [0.9, 2.55, 6.4],
    lookAt: [0.9, 2.15, 0.55],
  },
  exploded: {
    pos: [0.25, 2.75, 8.4],
    lookAt: [0.25, 2.2, 0.45],
  },
};

export const EarbudsScene3D: React.FC<EarbudsScene3DProps> = ({
  colorwayId,
  cameraPreset,
  caseOpen,
  budsFloating,
  explodeAmount,
  tipSize,
  includeLanyard,
  engraving,
  volume,
  ancMode,
  isPlayingAudio,
  selectedPartId,
  showHotspots,
  isRevealed = true,
  onToggleCaseOpen,
  onToggleBudsFloating,
  onDialRotate,
  onDialPress,
  onTapTouchDimple,
  onSelectExplodedPart,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<CmfHardwareRig | null>(null);
  const hotspotRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const wakeLoopRef = useRef<(() => void) | null>(null);

  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [isDraggingDial, setIsDraggingDial] = useState(false);

  // Live mutable state mirrored into refs so the 60fps rAF loop never recreates the WebGL context
  const stateRef = useRef({
    colorwayId,
    caseOpen,
    budsFloating,
    explodeAmount,
    volume,
    ancMode,
    isPlayingAudio,
    selectedPartId,
    showHotspots,
    isRevealed,
    // Smoothed physics variables
    lidOpenProgress: caseOpen ? 1 : 0,
    budsFloatProgress: budsFloating ? 1 : 0,
    explodeSmooth: explodeAmount,
    dialAngle: (volume / 100) * Math.PI * 3.5,
    dialTargetAngle: (volume / 100) * Math.PI * 3.5,
    dialPressOffset: 0,
    dialPressVelocity: 0,
    leftRippleProgress: 0,
    rightRippleProgress: 0,
    cameraTransitionT: 1,
    signalPulseT: 99,
    targetCamPos: new THREE.Vector3(...CAMERA_TARGETS[cameraPreset].pos),
    targetLookAt: new THREE.Vector3(...CAMERA_TARGETS[cameraPreset].lookAt),
  });

  // Callback refs so pointer handlers always call latest React callbacks
  const callbacksRef = useRef({
    onToggleCaseOpen,
    onToggleBudsFloating,
    onDialRotate,
    onDialPress,
    onTapTouchDimple,
    onSelectExplodedPart,
  });
  callbacksRef.current = {
    onToggleCaseOpen,
    onToggleBudsFloating,
    onDialRotate,
    onDialPress,
    onTapTouchDimple,
    onSelectExplodedPart,
  };

  // Sync props to live animation ref
  useEffect(() => {
    stateRef.current.colorwayId = colorwayId;
    stateRef.current.caseOpen = caseOpen;
    stateRef.current.budsFloating = budsFloating;
    stateRef.current.explodeAmount = explodeAmount;
    stateRef.current.ancMode = ancMode;
    stateRef.current.isPlayingAudio = isPlayingAudio;
    stateRef.current.selectedPartId = selectedPartId;
    stateRef.current.showHotspots = showHotspots;
    const wasRevealed = stateRef.current.isRevealed;
    stateRef.current.isRevealed = isRevealed;
    if (isRevealed && !wasRevealed && wakeLoopRef.current) {
      wakeLoopRef.current();
    }
  }, [
    colorwayId,
    caseOpen,
    budsFloating,
    explodeAmount,
    ancMode,
    isPlayingAudio,
    selectedPartId,
    showHotspots,
    isRevealed,
  ]);

  // Sync volume -> dial target angle
  useEffect(() => {
    stateRef.current.volume = volume;
    stateRef.current.dialTargetAngle = (volume / 100) * Math.PI * 3.5;
    // Fire a telemetry pulse down the internal bus: dial -> DSP -> both buds
    stateRef.current.signalPulseT = 0;
  }, [volume]);

  // Sync camera preset changes
  useEffect(() => {
    const preset = CAMERA_TARGETS[cameraPreset];
    stateRef.current.targetCamPos.set(...preset.pos);
    stateRef.current.targetLookAt.set(...preset.lookAt);
    stateRef.current.cameraTransitionT = 0;
  }, [cameraPreset]);

  // Sync branding / engraving / colorway decals
  useEffect(() => {
    if (!rigRef.current) return;
    rigRef.current.updateBranding(COLORWAYS[colorwayId], engraving);
  }, [colorwayId, engraving]);

  // Sync ear tip size
  useEffect(() => {
    if (!rigRef.current) return;
    rigRef.current.updateTipSize(tipSize);
  }, [tipSize]);

  // Sync lanyard accessory visibility
  useEffect(() => {
    if (!rigRef.current) return;
    rigRef.current.lanyardGroup.visible = includeLanyard;
  }, [includeLanyard]);

  // Initialize Three.js WebGL Studio Scene Once (Deferred slightly when hidden so intro boots at 120fps,
  // pre-compiles & pre-warms transmission FBO at idle, then sleeps at 0% GPU until revealed!)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let cleanupScene: (() => void) | null = null;

    const initScene = () => {
      if (disposed || !container) return;

      const width = container.clientWidth || window.innerWidth || 800;
      const height = container.clientHeight || window.innerHeight || 600;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(...CAMERA_TARGETS[cameraPreset].pos);
    applyStageCameraOffset(camera, width, height, 1);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(computeOptimalStudioPixelRatio(width, height));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Local GPU Studio HDRI Reflection Environment (zero external network fetches!)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.15;
    roomEnv.dispose();
    pmrem.dispose();

    // Precision Studio 3-Point Lighting + High-Density Tight-Frustum Soft Shadows
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.35);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xfff8f0, 2.2);
    keyLight.position.set(6, 11, 7);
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

    const rimLight = new THREE.DirectionalLight(0x88b4ff, 1.35);
    rimLight.position.set(-7, 5, -6);
    scene.add(rimLight);

    const accentBounce = new THREE.PointLight(0xe11d2e, 1.4, 16);
    accentBounce.position.set(-3.5, -1.5, 4.5);
    scene.add(accentBounce);

    // Layer 1: Zero-Cost Studio Contact Ambient-Occlusion Grounding Shadow right beneath the curved pebble belly
    const contactShadowGeo = new THREE.PlaneGeometry(10.8, 6.6);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: createStudioContactShadowTexture(),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0.05, -1.265, 0.02);
    scene.add(contactShadow);

    // Layer 2: Live Directional Studio Shadow Pedestal Disc (catches floating buds & open lid shadows)
    const shadowCatcherGeo = new THREE.CircleGeometry(8.5, 96);
    const shadowCatcherMat = new THREE.ShadowMaterial({
      opacity: 0.38,
    });
    const shadowCatcher = new THREE.Mesh(shadowCatcherGeo, shadowCatcherMat);
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -1.28;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    // Technical Radial Turntable Ring Grid under the hardware (160-seg smooth arcs)
    const ringGrid = new THREE.Group();
    ringGrid.position.y = -1.27;
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(4.15, 4.18, 160),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.055,
        side: THREE.DoubleSide,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.95, 2.975, 160),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.04,
        side: THREE.DoubleSide,
      })
    );
    innerRing.rotation.x = -Math.PI / 2;
    ringGrid.add(outerRing, innerRing);
    scene.add(ringGrid);

    // Build CMF Hardware Rig
    const hardware = buildCmfHardware(COLORWAYS[colorwayId]);
    hardware.lanyardGroup.visible = includeLanyard;
    hardware.updateTipSize(tipSize);
    hardware.updateBranding(COLORWAYS[colorwayId], engraving);
    rigRef.current = hardware;
    scene.add(hardware.root);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 18.0;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.target.set(...CAMERA_TARGETS[cameraPreset].lookAt);

    // Cancel automatic camera preset transition immediately if user manually orbits
    const handleControlStart = () => {
      stateRef.current.cameraTransitionT = 1;
    };
    controls.addEventListener('start', handleControlStart);

    // --- Pre-indexed Raycasting & rAF-Coalesced Pointer Interaction (Zero 250Hz CPU Spikes!) ---
    const interactiveTargets: THREE.Object3D[] = [];
    hardware.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (cur.userData && cur.userData.interactiveType) {
            interactiveTargets.push(obj);
            break;
          }
          cur = cur.parent;
        }
      }
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let activeDialDrag = false;
    let dialDragLastX = 0;
    let dialDragLastY = 0;
    let dialDragAccum = 0;
    let lastDialClickTime = 0;
    let singleClickTimer: number | null = null;
    let hoverRafPending = false;
    let pendingHoverX = 0;
    let pendingHoverY = 0;
    let currentHoverLabel: string | null = null;

    const getInteractiveHit = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(interactiveTargets, false);
      for (const hit of hits) {
        if (!hit.object.visible) continue;
        let obj: THREE.Object3D | null = hit.object;
        let visibleChain = true;
        let found: {
          type: string;
          partId?: string;
          label?: string;
        } | null = null;
        while (obj) {
          if (!obj.visible) {
            visibleChain = false;
            break;
          }
          if (!found && obj.userData && obj.userData.interactiveType) {
            found = {
              type: obj.userData.interactiveType as string,
              partId: obj.userData.partId as string | undefined,
              label: obj.userData.label as string | undefined,
            };
          }
          obj = obj.parent;
        }
        if (visibleChain && found) return found;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      const hit = getInteractiveHit(e.clientX, e.clientY);
      if (hit && hit.type === 'smart-dial') {
        activeDialDrag = true;
        setIsDraggingDial(true);
        dialDragLastX = e.clientX;
        dialDragLastY = e.clientY;
        dialDragAccum = 0;
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activeDialDrag) {
        const dx = e.clientX - dialDragLastX;
        const dy = dialDragLastY - e.clientY;
        dialDragLastX = e.clientX;
        dialDragLastY = e.clientY;
        const deltaPx = dx + dy * 0.65;
        dialDragAccum += deltaPx;

        // Every 14px of drag = 1 physical rotary encoder detent step (2% volume)
        const stepThreshold = 14;
        if (Math.abs(dialDragAccum) >= stepThreshold) {
          const steps = Math.trunc(dialDragAccum / stepThreshold);
          dialDragAccum -= steps * stepThreshold;
          callbacksRef.current.onDialRotate(steps);
        }
        return;
      }

      pendingHoverX = e.clientX;
      pendingHoverY = e.clientY;
      if (!hoverRafPending) {
        hoverRafPending = true;
        requestAnimationFrame(() => {
          hoverRafPending = false;
          if (disposed || activeDialDrag) return;
          const hit = getInteractiveHit(pendingHoverX, pendingHoverY);
          const nextLabel = hit ? hit.label || null : null;
          if (nextLabel !== currentHoverLabel) {
            currentHoverLabel = nextLabel;
            setHoveredLabel(nextLabel);
          }
          renderer.domElement.style.cursor = hit
            ? hit.type === 'smart-dial'
              ? 'ew-resize'
              : 'pointer'
            : 'grab';
        });
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );

      if (activeDialDrag) {
        activeDialDrag = false;
        setIsDraggingDial(false);
        controls.enabled = true;
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }

        // If user clicked the Smart Dial cleanly (< 6px drag), trigger mechanical press!
        if (dist < 6) {
          stateRef.current.dialPressVelocity = -0.048;
          stateRef.current.signalPulseT = 0;
          const now = performance.now();
          if (now - lastDialClickTime < 290) {
            // Double Press!
            if (singleClickTimer) {
              window.clearTimeout(singleClickTimer);
              singleClickTimer = null;
            }
            lastDialClickTime = 0;
            callbacksRef.current.onDialPress('double');
          } else {
            lastDialClickTime = now;
            singleClickTimer = window.setTimeout(() => {
              callbacksRef.current.onDialPress('single');
              singleClickTimer = null;
            }, 250);
          }
        }
        return;
      }

      // Standard click on 3D components (< 6px movement)
      if (dist < 6) {
        const hit = getInteractiveHit(e.clientX, e.clientY);
        if (!hit) return;

        if (hit.type === 'case-lid' || hit.type === 'case-body') {
          callbacksRef.current.onToggleCaseOpen();
        } else if (hit.type === 'touch-dimple-left') {
          stateRef.current.leftRippleProgress = 0.01;
          callbacksRef.current.onTapTouchDimple('L');
        } else if (hit.type === 'touch-dimple-right') {
          stateRef.current.rightRippleProgress = 0.01;
          callbacksRef.current.onTapTouchDimple('R');
        } else if (hit.type === 'exploded-part' && hit.partId) {
          soundEngine.playTouchDimple();
          callbacksRef.current.onSelectExplodedPart(hit.partId);
        } else if (hit.type === 'bud-left' || hit.type === 'bud-right') {
          if (stateRef.current.explodeAmount > 0.25 && hit.partId) {
            soundEngine.playTouchDimple();
            callbacksRef.current.onSelectExplodedPart(hit.partId);
          } else {
            callbacksRef.current.onToggleBudsFloating();
          }
        }
      }
    };

    // Allow mouse wheel directly on the Smart Dial to spin volume!
    const onWheel = (e: WheelEvent) => {
      const hit = getInteractiveHit(e.clientX, e.clientY);
      if (hit && hit.type === 'smart-dial') {
        e.preventDefault();
        e.stopPropagation();
        const dir = e.deltaY < 0 ? 1 : -1;
        callbacksRef.current.onDialRotate(dir * 2);
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });

    // --- 60FPS Animation Loop ---
    const clock = new THREE.Clock();
    const targetShellColor = new THREE.Color();
    const targetCaseClearColor = new THREE.Color();
    const targetDarkColor = new THREE.Color();
    const targetTrayColor = new THREE.Color();
    const targetMetalColor = new THREE.Color();
    const targetTipColor = new THREE.Color();
    const targetAccentColor = new THREE.Color();
    const targetCaseSurface = new THREE.Color();
    const targetCaseAttenuation = new THREE.Color();
    const opticalTintCache = new Map<string, THREE.Color>();
    const attenuationCache = new Map<string, THREE.Color>();
    const getOpticalTint = (hex: string) => {
      let c = opticalTintCache.get(hex);
      if (!c) {
        c = computeOpticalSurfaceTint(hex);
        opticalTintCache.set(hex, c);
      }
      return c;
    };
    const getAttenuationTint = (hex: string) => {
      let c = attenuationCache.get(hex);
      if (!c) {
        c = new THREE.Color(hex).multiplyScalar(0.68);
        attenuationCache.set(hex, c);
      }
      return c;
    };
    // Bus stage per telemetry node: 0 encoder exit, 1 pre-bulkhead, 2 spine, 3 DSP, 4 bud pogo pins
    const NODE_STAGES = [0, 1, 2, 3, 4, 4, 4, 4];
    const tempVec = new THREE.Vector3();
    const tempPos = new THREE.Vector3();
    const qStart = new THREE.Quaternion();
    const qEnd = new THREE.Quaternion();
    const qCur = new THREE.Quaternion();

    let animFrameId = 0;
    let loopRunning = false;
    let idleRamp = stateRef.current.isRevealed ? 1 : 0;
    let idleClock = 0;
    let pinsWereVisible = false;

    const renderSingleStep = (dt: number, elapsed: number) => {
      const st = stateRef.current;

      if (st.isRevealed) {
        idleRamp = Math.min(1, idleRamp + dt * 0.85);
        idleClock += dt;
      } else {
        idleRamp = 0;
        idleClock = 0;
      }

      // 1. Smoothly Lerp Colorway PBR & Transparent Polycarbonate Materials
      const cw = COLORWAYS[st.colorwayId];
      targetShellColor.set(cw.shellHex);
      targetCaseClearColor.set(cw.caseClearHex);
      targetCaseSurface.copy(getOpticalTint(cw.caseClearHex));
      targetCaseAttenuation.copy(getAttenuationTint(cw.caseClearHex));
      targetDarkColor.set(cw.shellDarkHex);
      targetTrayColor.set(cw.innerTrayHex);
      targetMetalColor.set(cw.dialMetalHex);
      targetTipColor.set(cw.tipHex);
      targetAccentColor.set(cw.accentHex);

      const matLerp = 1 - Math.exp(-8 * dt);
      hardware.materials.shellMat.color.lerp(targetShellColor, matLerp);
      hardware.materials.caseClearMat.color.lerp(targetCaseSurface, matLerp);
      hardware.materials.caseClearMat.attenuationColor.lerp(
        targetCaseAttenuation,
        matLerp
      );
      hardware.materials.shellDarkMat.color.lerp(targetDarkColor, matLerp);
      hardware.materials.innerTrayMat.color.lerp(targetTrayColor, matLerp);
      hardware.materials.dialMetalMat.color.lerp(targetMetalColor, matLerp);
      hardware.materials.earTipMat.color.lerp(targetTipColor, matLerp);
      hardware.materials.accentMat.color.lerp(targetAccentColor, matLerp);
      hardware.materials.accentMat.emissive.lerp(targetAccentColor, matLerp);
      accentBounce.color.lerp(targetAccentColor, matLerp);

      // 2. Anti-Clipping Lid & Earbud Docking Choreography!
      // If earbuds are floating or exploding, lid MUST open first before buds rise,
      // and when docking + closing, buds MUST dock down into cradle before lid shuts!
      const wantsBudsOut = st.budsFloating || st.explodeAmount > 0.02;
      const effectiveLidOpen =
        st.caseOpen || wantsBudsOut || st.budsFloatProgress > 0.06;

      const lidTarget = effectiveLidOpen ? 1 : 0;
      st.lidOpenProgress += (lidTarget - st.lidOpenProgress) * (1 - Math.exp(-9 * dt));

      // Only let earbuds undock once lid has cleared > 45% open!
      const canUndock = !wantsBudsOut || st.lidOpenProgress > 0.45;
      const floatTarget = wantsBudsOut && canUndock ? 1 : wantsBudsOut ? st.budsFloatProgress : 0;
      st.budsFloatProgress +=
        (floatTarget - st.budsFloatProgress) * (1 - Math.exp(-7.5 * dt));

      // Apply hinged lid rotation (0 rad closed -> -1.78 rad [102 deg] open)
      hardware.lidPivot.rotation.x = -st.lidOpenProgress * 1.78;

      // 3. Explode Progress Smoothing
      const effectiveExplodeTarget =
        st.budsFloatProgress > 0.65 ? st.explodeAmount : 0;
      st.explodeSmooth +=
        (effectiveExplodeTarget - st.explodeSmooth) * (1 - Math.exp(-8 * dt));

      // 4. Smart Dial Rotation & Tactile Spring Depression Physics
      st.dialAngle += (st.dialTargetAngle - st.dialAngle) * (1 - Math.exp(-16 * dt));
      hardware.smartDialWheel.rotation.y = -st.dialAngle;

      // Damped harmonic spring on horizontal side-scroller inward click (+X into side slot!)
      const springForce = -240 * st.dialPressOffset - 22 * st.dialPressVelocity;
      st.dialPressVelocity += springForce * dt;
      st.dialPressOffset += st.dialPressVelocity;
      st.dialPressOffset = Math.max(-0.09, Math.min(0.03, st.dialPressOffset));
      hardware.smartDialWheel.position.x = -st.dialPressOffset;
      hardware.smartDialWheel.position.y = 0;

      // 4b. Functional drivetrain: 36T wheel gear drives the 18T optical pinion (2:1, counter-rotating)
      hardware.encoderPinionGear.rotation.y = st.dialAngle * 2;
      // Detent leaf spring rides over each of the 36 teeth
      const detentPitch = (Math.PI * 2) / 36;
      const detentPhase = (((st.dialAngle / detentPitch) % 1) + 1) % 1;
      hardware.detentArmGroup.rotation.y = -Math.sin(detentPhase * Math.PI) * 0.08;
      // Inward click pushes the tactile microswitch plunger
      const pressDepth = Math.max(0, -st.dialPressOffset);
      hardware.tactSwitchPlunger.position.x = -0.775 + pressDepth * 0.55;

      // 5. Status LED Dynamic Telemetry Glow
      if (st.isPlayingAudio) {
        hardware.statusLedMat.emissive.copy(targetAccentColor);
        hardware.statusLedMat.emissiveIntensity =
          1.4 + Math.sin(elapsed * 5.5) * 0.6;
      } else if (st.lidOpenProgress > 0.2) {
        hardware.statusLedMat.emissive.set('#FFFFFF');
        hardware.statusLedMat.emissiveIntensity = 1.6;
      } else {
        hardware.statusLedMat.emissive.copy(targetAccentColor);
        hardware.statusLedMat.emissiveIntensity =
          0.6 + (Math.sin(elapsed * 2.2) * 0.5 + 0.5) * 0.9;
      }

      // 6. Live Audio Bass Telemetry -> Drives 11mm Titanium Woofer Piston Stroke!
      const telemetry = soundEngine.getAudioTelemetry();
      const wooferExcursion = telemetry.bassEnergy * 0.085;

      // 6b. Telemetry pulse travels dial -> spine -> DSP -> L/R pogo pins; audio keeps the bud end alive
      st.signalPulseT += dt * 7.5;
      const audioGlow = st.isPlayingAudio ? 0.25 + telemetry.bassEnergy * 1.6 : 0;
      hardware.signalPulseNodes.forEach((node, nIdx) => {
        const stage = NODE_STAGES[nIdx];
        const d = st.signalPulseT - stage;
        const pulse = Math.exp(-d * d * 2.2) * 3.2;
        const nMat = node.material as THREE.MeshStandardMaterial;
        nMat.color.copy(targetAccentColor);
        nMat.emissive.copy(targetAccentColor);
        nMat.emissiveIntensity =
          0.22 + pulse + (stage >= 3 ? audioGlow : audioGlow * 0.35);
      });

      // 7. Two-Stage Vertical Socket Slide-In / Slide-Out Kinematics (Zero Wall Phasing!)
      const SOCKET_CLEARANCE_Y = 1.42;
      const buds = [hardware.leftBud, hardware.rightBud] as const;
      buds.forEach((bud, idx) => {
        // During deep Exploded View, Right bud (idx === 1) docks smoothly back into its molded socket hole!
        const effectiveFloat =
          idx === 1
            ? st.budsFloatProgress * (1 - st.explodeSmooth)
            : st.budsFloatProgress;
        const tExp = idx === 0 ? st.explodeSmooth : 0;

        // Choose target floating pose (hero float vs exploded showcase framing)
        const targetFloatPos = tempPos.lerpVectors(
          bud.floatPos,
          bud.explodedPos,
          tExp
        );

        qStart.setFromEuler(bud.dockRot);
        qEnd.setFromEuler(tExp > 0.35 ? bud.explodedRot : bud.floatRot);

        if (effectiveFloat <= 0.44) {
          // STAGE 1: Pure Vertical Slide Straight Out Of / Straight Down Into Molded Socket Hole!
          // X, Z, and Rotation stay 100% locked with the molded stadium cavity walls!
          const u1 = effectiveFloat / 0.44;
          const ease1 = u1 * u1 * (3 - 2 * u1);
          bud.root.position.set(
            bud.dockPos.x,
            THREE.MathUtils.lerp(bud.dockPos.y, SOCKET_CLEARANCE_Y, ease1),
            bud.dockPos.z
          );
          bud.root.quaternion.copy(qStart);
        } else {
          // STAGE 2: Once Clear Above the Socket Rim (y >= 1.42), Glide & Rotate Smoothly to Hero Pose!
          const u2 = (effectiveFloat - 0.44) / 0.56;
          const ease2 = u2 * u2 * (3 - 2 * u2);
          const hoverBobY =
            effectiveFloat > 0.85
              ? Math.sin(idleClock * 2.1 + idx * 1.4) *
                0.07 *
                (1 - tExp * 0.6) *
                idleRamp
              : 0;
          const arcLiftY = Math.sin(ease2 * Math.PI) * 0.38;

          bud.root.position.set(
            THREE.MathUtils.lerp(bud.dockPos.x, targetFloatPos.x, ease2),
            THREE.MathUtils.lerp(SOCKET_CLEARANCE_Y, targetFloatPos.y, ease2) +
              arcLiftY +
              hoverBobY,
            THREE.MathUtils.lerp(bud.dockPos.z, targetFloatPos.z, ease2)
          );
          qCur.slerpQuaternions(qStart, qEnd, ease2);
          bud.root.quaternion.copy(qCur);
        }

        // Explode the 7 internal layers cleanly along the acoustic nozzle axis!
        const budExplode = idx === 0 ? tExp : 0;
        const showInternal = budExplode > 0.015;
        (bud.guideLine.material as THREE.LineBasicMaterial).opacity =
          budExplode * 0.45;

        for (const layer of bud.explodedLayers) {
          if (layer.internalOnly) {
            layer.group.visible = showInternal;
          }
          const base = layer.group.userData.basePos as THREE.Vector3;
          layer.group.position
            .copy(base)
            .addScaledVector(bud.nozzleAxis, layer.offsetScalar * budExplode * 1.15);
        }

        // Live 11mm Woofer Cone Excursion!
        bud.wooferConeGroup.position.y = wooferExcursion;
      });

      // Lower the case subtly when in deep Exploded View so the 7-layer earbud takes center stage
      const caseDropY = -st.explodeSmooth * 1.15;
      hardware.caseGroup.position.y = caseDropY;
      contactShadow.position.y = -1.265 + caseDropY;
      contactShadowMat.opacity = 0.88 * (1 - st.explodeSmooth * 0.25);
      shadowCatcher.position.y = -1.28 + caseDropY;
      ringGrid.position.y = -1.27 + caseDropY;
      ringGrid.rotation.y = elapsed * 0.06;

      // Subtle breathing idle float on whole hardware root (ramps gently from 0 on reveal for seamless morph lock)
      hardware.root.rotation.y = Math.sin(idleClock * 0.45) * 0.035 * idleRamp;

      // 8. Touch Dimple Capacitive Ripple Animation
      if (st.leftRippleProgress > 0) {
        st.leftRippleProgress += dt * 2.4;
        const rMesh = hardware.leftBud.touchRipple;
        const rMat = rMesh.material as THREE.MeshBasicMaterial;
        if (st.leftRippleProgress >= 1) {
          st.leftRippleProgress = 0;
          rMat.opacity = 0;
        } else {
          const s = 1 + st.leftRippleProgress * 0.45;
          rMesh.scale.setScalar(s);
          rMat.opacity = (1 - st.leftRippleProgress) * 0.95;
        }
      }

      if (st.rightRippleProgress > 0) {
        st.rightRippleProgress += dt * 2.4;
        const rMesh = hardware.rightBud.touchRipple;
        const rMat = rMesh.material as THREE.MeshBasicMaterial;
        if (st.rightRippleProgress >= 1) {
          st.rightRippleProgress = 0;
          rMat.opacity = 0;
        } else {
          const s = 1 + st.rightRippleProgress * 0.45;
          rMesh.scale.setScalar(s);
          rMat.opacity = (1 - st.rightRippleProgress) * 0.95;
        }
      }

      // 9. Smooth Non-Fighting Camera Preset Transition
      if (st.cameraTransitionT < 1) {
        st.cameraTransitionT = Math.min(1, st.cameraTransitionT + dt * 1.6);
        const ease = 1 - Math.pow(1 - st.cameraTransitionT, 3);
        camera.position.lerp(st.targetCamPos, ease * 0.14);
        controls.target.lerp(st.targetLookAt, ease * 0.16);
      }

      controls.update();

      // 10. Project 3D Exploded Layer Hotspots to 2D Overlay Pins (Zero DOM writes when hidden!)
      const pinsVisible = st.explodeSmooth > 0.38 && st.showHotspots;
      if (pinsVisible || pinsWereVisible) {
        pinsWereVisible = pinsVisible;
        const cwPx = container.clientWidth;
        const chPx = container.clientHeight;

        for (let lIdx = 0; lIdx < hardware.leftBud.explodedLayers.length; lIdx++) {
          const layer = hardware.leftBud.explodedLayers[lIdx];
          const btn = hotspotRefs.current[layer.id];
          if (!btn) continue;
          if (!pinsVisible) {
            btn.style.opacity = '0';
            btn.style.pointerEvents = 'none';
            continue;
          }
          layer.group.getWorldPosition(tempVec);
          tempVec.y += lIdx % 2 === 0 ? 0.54 : -0.52;
          tempVec.project(camera);

          if (tempVec.z > 1) {
            btn.style.opacity = '0';
            btn.style.pointerEvents = 'none';
          } else {
            const sx = (tempVec.x * 0.5 + 0.5) * cwPx;
            const sy = (-tempVec.y * 0.5 + 0.5) * chPx;
            btn.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
            btn.style.opacity = '1';
            btn.style.pointerEvents = 'auto';
          }
        }
      }

      renderer.render(scene, camera);
    };

    const animate = () => {
      if (!stateRef.current.isRevealed) {
        loopRunning = false;
        animFrameId = 0;
        return;
      }
      animFrameId = requestAnimationFrame(animate);
      if (document.hidden) {
        clock.getDelta();
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      renderSingleStep(dt, elapsed);
    };

    // Pre-compile all PBR/shadow/transmission shaders & render 1 warm-up frame right now during idle!
    renderer.compile(scene, camera);
    renderSingleStep(0.016, 0);

    const wakeLoop = () => {
      if (disposed) return;
      const cwNow = COLORWAYS[stateRef.current.colorwayId];
      hardware.materials.shellMat.color.set(cwNow.shellHex);
      hardware.materials.caseClearMat.color.copy(getOpticalTint(cwNow.caseClearHex));
      hardware.materials.caseClearMat.attenuationColor.copy(
        getAttenuationTint(cwNow.caseClearHex)
      );
      hardware.materials.shellDarkMat.color.set(cwNow.shellDarkHex);
      hardware.materials.innerTrayMat.color.set(cwNow.innerTrayHex);
      hardware.materials.dialMetalMat.color.set(cwNow.dialMetalHex);
      hardware.materials.earTipMat.color.set(cwNow.tipHex);
      hardware.materials.accentMat.color.set(cwNow.accentHex);
      hardware.materials.accentMat.emissive.set(cwNow.accentHex);
      accentBounce.color.set(cwNow.accentHex);
      stateRef.current.lidOpenProgress = stateRef.current.caseOpen ? 1 : 0;
      stateRef.current.budsFloatProgress = stateRef.current.budsFloating ? 1 : 0;
      stateRef.current.dialAngle = stateRef.current.dialTargetAngle;
      clock.getDelta();
      renderSingleStep(0.001, clock.getElapsedTime());
      if (!loopRunning && stateRef.current.isRevealed) {
        loopRunning = true;
        animFrameId = requestAnimationFrame(animate);
      }
    };
    wakeLoopRef.current = wakeLoop;

    if (stateRef.current.isRevealed) {
      loopRunning = true;
      animFrameId = requestAnimationFrame(animate);
    }

    // Responsive ResizeObserver with adaptive supersampled pixel ratio
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      applyStageCameraOffset(camera, w, h, 1);
      renderer.setPixelRatio(computeOptimalStudioPixelRatio(w, h));
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    cleanupScene = () => {
      wakeLoopRef.current = null;
      if (animFrameId) cancelAnimationFrame(animFrameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      controls.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
        }
      });
      contactShadowMat.map?.dispose();
      contactShadowMat.dispose();
      envRT.dispose();
      renderer.dispose();
      if (domEl.parentElement === container) {
        container.removeChild(domEl);
      }
    };
    }; // end initScene

    const bootDelay = stateRef.current.isRevealed ? 0 : 260;
    const bootTimer = window.setTimeout(initScene, bootDelay);

    return () => {
      disposed = true;
      window.clearTimeout(bootTimer);
      if (cleanupScene) cleanupScene();
    };
  }, []);

  const colorway = COLORWAYS[colorwayId];

  return (
    <div className="relative w-full h-full select-none">
      {/* WebGL Studio Viewport */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Projected 3D Exploded Layer Hotspot Pins */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {EXPLODED_PARTS.map((part) => {
          const isSelected = selectedPartId === part.id;
          return (
            <button
              key={part.id}
              ref={(el) => {
                hotspotRefs.current[part.id] = el;
              }}
              onClick={() => {
                soundEngine.playTouchDimple();
                onSelectExplodedPart(part.id);
              }}
              style={{
                opacity: 0,
                borderColor: isSelected ? colorway.accentHex : 'rgba(255,255,255,0.25)',
                backgroundColor: isSelected
                  ? colorway.accentHex
                  : 'rgba(13, 14, 16, 0.85)',
              }}
              className="absolute top-0 left-0 chamfer-sm flex items-center gap-2 px-2.5 py-1 border text-[10px] font-mono tracking-[0.18em] uppercase text-white backdrop-blur-md transition-colors duration-150"
            >
              <span>{part.index}</span>
              <span className="hidden sm:inline max-w-[115px] truncate font-normal opacity-90">
                {part.name.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Live Raycasted 3D Part Hover Telemetry Pill */}
      {(hoveredLabel || isDraggingDial) && (
        <div className="pointer-events-none absolute top-7 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 whitespace-nowrap">
          <span className="h-px w-8 bg-gradient-to-r from-transparent to-white/30" />
          <span
            className="w-1.5 h-1.5 rotate-45"
            style={{ backgroundColor: colorway.accentHex }}
          />
          <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/80">
            {isDraggingDial
              ? `Rotary Crown // Vol ${volume}%`
              : hoveredLabel}
          </span>
          <span className="h-px w-8 bg-gradient-to-l from-transparent to-white/30" />
        </div>
      )}
    </div>
  );
};
