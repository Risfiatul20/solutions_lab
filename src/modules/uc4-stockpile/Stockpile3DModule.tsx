import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  RotateCcw,
  Save,
  Scan,
} from 'lucide-react';

import { ModuleHeader } from '@/components/layout/ModuleHeader';
import { ToneBadge } from '@/components/layout/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn, formatNumber, formatTime } from '@/lib/utils';
import {
  INITIAL_STOCKPILE_VOLUME,
  useDemoStore,
  type StockpileMode,
} from '@/store/useDemoStore';

/* ------------------------------------------------------------------ */
/*  Procedural stockpile model (pure functions, shared by 3D + math)   */
/* ------------------------------------------------------------------ */

const PLANE_W = 16;
const PLANE_D = 10;
const SEG_X = 64;
const SEG_Y = 44;
const MAX_HEIGHT = 3.5;

type DisplayMode = 'points' | 'heatmap';

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Base gaussian pile (before any excavation), in scene units. */
function baseHeight(x: number, z: number): number {
  const main = 3.1 * Math.exp(-(Math.pow((x + 0.3) / 3.3, 2) + Math.pow(z / 2.35, 2)));
  const ridge = 0.7 * Math.exp(-(Math.pow((x - 2.4) / 1.6, 2) + Math.pow((z + 0.7) / 1.3, 2)));
  const shoulder = 0.5 * Math.exp(-(Math.pow((x + 2.1) / 1.5, 2) + Math.pow((z - 1.0) / 1.2, 2)));
  const micro =
    0.055 *
    (Math.sin(x * 1.9 + 0.4) * Math.cos(z * 1.6) + Math.sin(x * 0.8 - z * 1.2) * 0.6) *
    Math.min(1, (main + ridge) * 2);
  // Taper to zero near the plate edges so the pile rests naturally on the ground.
  const edge =
    smoothstep(0, 1.6, PLANE_W / 2 - Math.abs(x)) * smoothstep(0, 1.4, PLANE_D / 2 - Math.abs(z));
  return Math.max(0, (main + ridge + shoulder + micro) * edge);
}

/** Height after `cut` (0..1) of excavation on the right-hand side of the pile. */
function cutHeight(x: number, z: number, cut: number): number {
  const base = baseHeight(x, z);
  const zone = smoothstep(-1.4, 1.6, x);
  const depth = 0.92 * zone * (0.75 + 0.25 * Math.exp(-Math.pow(z / 2.8, 2)));
  return base * (1 - cut * depth);
}

interface VolumeReadout {
  initial: number;
  excavated: number;
  remaining: number;
  excavatedPct: number;
}

/** Integrates vertex heights and calibrates to the 18.450 m³ shift baseline. */
export function computeVolumes(cut: number): VolumeReadout {
  const dx = PLANE_W / SEG_X;
  const dz = PLANE_D / SEG_Y;
  let sumBase = 0;
  let sumCut = 0;
  for (let iy = 0; iy <= SEG_Y; iy++) {
    const z = -PLANE_D / 2 + iy * dz;
    for (let ix = 0; ix <= SEG_X; ix++) {
      const x = -PLANE_W / 2 + ix * dx;
      sumBase += baseHeight(x, z);
      sumCut += cutHeight(x, z, cut);
    }
  }
  const ratio = sumBase > 0 ? sumCut / sumBase : 1;
  const remaining = Math.min(INITIAL_STOCKPILE_VOLUME, Math.round(INITIAL_STOCKPILE_VOLUME * ratio));
  const excavated = INITIAL_STOCKPILE_VOLUME - remaining;
  return {
    initial: INITIAL_STOCKPILE_VOLUME,
    excavated,
    remaining,
    excavatedPct: (excavated / INITIAL_STOCKPILE_VOLUME) * 100,
  };
}

/* ---------------- Elevation heatmap palette (sRGB stops) ---------------- */

const ELEVATION_STOPS: Array<[number, [number, number, number]]> = [
  [0.0, [0.02, 0.12, 0.25]], // deep navy
  [0.2, [0.03, 0.36, 0.55]], // blue
  [0.4, [0.05, 0.62, 0.7]], // cyan
  [0.6, [0.1, 0.78, 0.55]], // emerald
  [0.8, [0.93, 0.75, 0.2]], // amber
  [1.0, [0.98, 0.35, 0.32]], // coral
];

const LEGEND_GRADIENT =
  'linear-gradient(90deg,#051f40 0%,#085c8c 20%,#0d9eb3 40%,#1ac78c 60%,#edbf33 80%,#fa5952 100%)';

/** Interpolated + quantized into 12 contour bands so the heatmap reads as elevation zones. */
function elevationColor(t: number, out: THREE.Color): THREE.Color {
  const clamped = Math.min(1, Math.max(0, t));
  const bands = 12;
  const q = Math.round(clamped * bands) / bands;
  for (let i = 0; i < ELEVATION_STOPS.length - 1; i++) {
    const [p0, c0] = ELEVATION_STOPS[i];
    const [p1, c1] = ELEVATION_STOPS[i + 1];
    if (q >= p0 && q <= p1) {
      const k = p1 === p0 ? 0 : (q - p0) / (p1 - p0);
      out.setRGB(
        c0[0] + (c1[0] - c0[0]) * k,
        c0[1] + (c1[1] - c0[1]) * k,
        c0[2] + (c1[2] - c0[2]) * k,
        THREE.SRGBColorSpace,
      );
      return out;
    }
  }
  const last = ELEVATION_STOPS[ELEVATION_STOPS.length - 1][1];
  out.setRGB(last[0], last[1], last[2], THREE.SRGBColorSpace);
  return out;
}

/** Rewrites vertex heights, contour colors and normals in-place for a given cut (0..1). */
function applyCut(geometry: THREE.BufferGeometry, cut: number): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const col = geometry.getAttribute('color') as THREE.BufferAttribute;
  const color = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = cutHeight(x, z, cut);
    pos.setY(i, h);
    elevationColor(h / MAX_HEIGHT, color);
    col.setXYZ(i, color.r, color.g, color.b);
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

/** Local canvas texture → round glowing points (zero external sprites). */
function makeDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

interface ThreeRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  geometry: THREE.BufferGeometry;
  mesh: THREE.Mesh;
  points: THREE.Points;
  meshMaterial: THREE.MeshStandardMaterial;
  pointsMaterial: THREE.PointsMaterial;
  dotTexture: THREE.CanvasTexture;
  shadowMaterial: THREE.ShadowMaterial;
  groundGeometry: THREE.PlaneGeometry;
  grid: THREE.GridHelper;
}

interface SavedNote {
  cut: number;
  remaining: number;
  at: string;
}

/* ------------------------------------------------------------------ */
/*  Module                                                             */
/* ------------------------------------------------------------------ */

export function Stockpile3DModule() {
  const stockpileMode = useDemoStore((s) => s.stockpileMode);
  const setStockpileMode = useDemoStore((s) => s.setStockpileMode);
  const saveStockpileScan = useDemoStore((s) => s.saveStockpileScan);
  const isOffline = useDemoStore((s) => s.isOffline);

  const [cut, setCut] = useState<number>(() => {
    const persisted = useDemoStore.getState().stockpile.cutPercent;
    return typeof persisted === 'number' ? persisted : 0;
  });
  const [mode, setMode] = useState<DisplayMode>('heatmap');
  const [webglError, setWebglError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedNote | null>(null);

  const mountRef = useRef<HTMLDivElement>(null);
  const threeRef = useRef<ThreeRig | null>(null);
  const cutRef = useRef<number>(cut / 100);
  const modeRef = useRef<DisplayMode>(mode);
  cutRef.current = cut / 100;
  modeRef.current = mode;

  const volumes = useMemo(() => computeVolumes(cut / 100), [cut]);
  const targetMarker = volumes.excavatedPct;

  /* ---------------- Three.js scene lifecycle ---------------- */
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(
        'WebGL tidak tersedia pada perangkat ini. Visual 3D tidak dapat ditampilkan, namun kalkulasi volume tetap berjalan normal.',
      );
      return;
    }

    setWebglError(null);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 140);
    camera.position.set(11.6, 8.8, 12.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.95, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 8;
    controls.maxDistance = 30;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.8;
    controls.update();
    controls.saveState();

    // Lights
    scene.add(new THREE.HemisphereLight(0xe4e4e7, 0x09090b, 1.1));
    scene.add(new THREE.AmbientLight(0x3f3f46, 0.5));

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
    keyLight.position.set(9, 14, 7);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 45;
    keyLight.shadow.bias = -0.0008;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd4d4d8, 1.05);
    rimLight.position.set(-10, 7, -8);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xa1a1aa, 0.25);
    fillLight.position.set(4, 4, -10);
    scene.add(fillLight);

    // Shadow-catching floor + technical grid
    const groundGeometry = new THREE.PlaneGeometry(36, 30);
    groundGeometry.rotateX(-Math.PI / 2);
    const shadowMaterial = new THREE.ShadowMaterial({ opacity: 0.42 });
    const ground = new THREE.Mesh(groundGeometry, shadowMaterial);
    ground.position.y = -0.012;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(28, 28, 0xa1a1aa, 0x27272a);
    grid.position.y = 0.002;
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.24;
    scene.add(grid);

    // Procedural stockpile: shared geometry between heatmap mesh + point cloud
    const geometry = new THREE.PlaneGeometry(PLANE_W, PLANE_D, SEG_X, SEG_Y);
    geometry.rotateX(-Math.PI / 2);
    const vertexCount = geometry.getAttribute('position').count;
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3));

    const meshMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, meshMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);

    const dotTexture = makeDotTexture();
    const pointsMaterial = new THREE.PointsMaterial({
      size: 0.1,
      vertexColors: true,
      map: dotTexture,
      transparent: true,
      alphaTest: 0.2,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geometry, pointsMaterial);
    points.frustumCulled = false;
    scene.add(points);

    applyCut(geometry, cutRef.current);
    mesh.visible = modeRef.current === 'heatmap';
    points.visible = modeRef.current === 'points';

    threeRef.current = {
      renderer,
      scene,
      camera,
      controls,
      geometry,
      mesh,
      points,
      meshMaterial,
      pointsMaterial,
      dotTexture,
      shadowMaterial,
      groundGeometry,
      grid,
    };

    const resize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    let rafId = 0;
    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      geometry.dispose();
      meshMaterial.dispose();
      pointsMaterial.dispose();
      dotTexture.dispose();
      shadowMaterial.dispose();
      groundGeometry.dispose();
      gridMaterial.dispose();
      grid.geometry.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      threeRef.current = null;
    };
  }, []);

  /* ---------------- React → Three.js sync ---------------- */
  useEffect(() => {
    const rig = threeRef.current;
    if (!rig) return;
    applyCut(rig.geometry, cut / 100);
  }, [cut]);

  useEffect(() => {
    const rig = threeRef.current;
    if (!rig) return;
    rig.mesh.visible = mode === 'heatmap';
    rig.points.visible = mode === 'points';
  }, [mode]);

  const handleResetCamera = () => {
    threeRef.current?.controls.reset();
  };

  const handleSave = () => {
    saveStockpileScan(volumes.remaining, volumes.excavated, cut);
    setSaved({ cut, remaining: volumes.remaining, at: new Date().toISOString() });
  };

  const savedMatches = saved !== null && saved.cut === cut;
  const pointCount = (SEG_X + 1) * (SEG_Y + 1);

  return (
    <div className="space-y-5">
      <ModuleHeader
        code="UC 4"
        eyebrow="Approved · Inventori Material"
        title="Volume Stockpile 3D"
        description="Pemetaan 3D LiDAR & cut-fill."
        info="Kanvas 3D dihitung ulang dari vertex model prosedural. Drag untuk orbit 360°, scroll untuk zoom. Mode 4A memakai Fixed 3D LiDAR, 4B memakai Mobile LiDAR SLAM; model 3D besar dikirim via HTTPS REST."
      >
        <Tabs value={stockpileMode} onValueChange={(v) => setStockpileMode(v as StockpileMode)}>
          <TabsList className="h-9">
            <TabsTrigger value="4A" className="text-[11px]">
              4A · Fixed 3D LiDAR
            </TabsTrigger>
            <TabsTrigger value="4B" className="text-[11px]">
              4B · Mobile LiDAR SLAM
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </ModuleHeader>

      {/* ==================== 3D HERO VIEWPORT + FLOATING HUD ==================== */}
      <Card className="overflow-hidden">
        <div
          className="theme-dark relative h-[560px] w-full overflow-hidden bg-background sm:h-[610px] xl:h-[640px]"
          style={{
            backgroundImage:
              'radial-gradient(ellipse at 50% 32%, rgba(82,82,91,0.28), rgba(9,9,11,0) 62%), radial-gradient(circle at 1px 1px, rgba(161,161,170,0.13) 1px, transparent 0)',
            backgroundSize: '100% 100%, 24px 24px',
          }}
        >
          {/* Three.js canvas host */}
          <div
            ref={mountRef}
            className="absolute inset-0 z-0 cursor-grab active:cursor-grabbing"
            aria-label="Viewport 3D stockpile LiDAR — drag untuk memutar, scroll untuk zoom"
          />

          {/* WebGL fallback */}
          {webglError ? (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-background/90 px-6 text-center">
              <AlertTriangle className="h-6 w-6 text-warning" />
              <div className="text-sm font-semibold text-foreground">Viewport 3D tidak tersedia</div>
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">{webglError}</p>
            </div>
          ) : null}

          <div className="pointer-events-none absolute inset-0 z-20">
            {/* top-left: display mode toggle */}
            <div className="pointer-events-auto absolute left-4 top-4 flex items-center gap-0.5 rounded-lg border border-input bg-background/70 p-1 shadow-lg shadow-black/40 backdrop-blur-md">
              <button
                type="button"
                aria-pressed={mode === 'points'}
                onClick={() => setMode('points')}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  mode === 'points'
                    ? 'bg-info/20 text-info shadow-[inset_0_0_0_1px_rgba(228,228,231,0.4)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Scan className="h-3.5 w-3.5" />
                Point Cloud
              </button>
              <button
                type="button"
                aria-pressed={mode === 'heatmap'}
                onClick={() => setMode('heatmap')}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  mode === 'heatmap'
                    ? 'bg-info/20 text-info shadow-[inset_0_0_0_1px_rgba(228,228,231,0.4)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Layers className="h-3.5 w-3.5" />
                Heatmap
              </button>
            </div>

            {/* top-right: live tag + reset camera */}
            <div className="pointer-events-auto absolute right-4 top-4 flex items-center gap-2">
              <ToneBadge tone="cyan" pulse className="shadow-lg backdrop-blur-md">
                {stockpileMode === '4A' ? '4A · FIXED LIDAR' : '4B · MOBILE SLAM'}
              </ToneBadge>
              <button
                type="button"
                onClick={handleResetCamera}
                title="Reset Camera"
                className="flex items-center gap-1.5 rounded-lg border border-input bg-background/70 px-2.5 py-2 text-[11px] font-semibold text-foreground shadow-lg shadow-black/40 backdrop-blur-md transition-colors hover:border-info/40 hover:text-info focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Kamera
              </button>
            </div>

            {/* left: elevation legend */}
            <div className="absolute left-4 top-[60px] w-[196px] rounded-lg border border-input bg-background/75 p-2.5 shadow-lg shadow-black/40 backdrop-blur-md">
              <div className="flex items-center justify-between">
                <span className="micro-label text-[10px]">Skala Elevasi</span>
                <span className="tabular text-[10px] text-muted-foreground">
                  {formatNumber(pointCount)} titik
                </span>
              </div>
              <div
                className="mt-2 h-2 w-full rounded-full ring-1 ring-inset ring-border"
                style={{ background: LEGEND_GRADIENT }}
              />
              <div className="mt-1 flex items-center justify-between font-mono text-[9px] text-muted-foreground">
                <span>0.0 m</span>
                <span>1.75 m</span>
                <span>{MAX_HEIGHT.toFixed(1)} m</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between border-t border-border pt-1.5 text-[9px] text-muted-foreground">
                <span>{mode === 'points' ? 'Point Cloud' : 'Heatmap'}</span>
                <span className="tabular font-semibold text-foreground">± 2 cm</span>
              </div>
            </div>

            {/* bottom: floating compact HUD */}
            <div className="pointer-events-auto absolute inset-x-4 bottom-4 rounded-xl border border-input bg-background/85 p-3 shadow-2xl shadow-black/50 backdrop-blur-md">
              <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
                {/* cut simulation */}
                <div className="min-w-0">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <div className="micro-label text-[10px]">Simulasi Pengerukan</div>
                      <div className="mt-0.5 text-[10px] text-muted-foreground">
                        Sisi kanan gundukan tergerus bertahap
                      </div>
                    </div>
                    <div className="font-mono text-2xl font-bold leading-none tabular-nums text-info">
                      {cut}
                      <span className="text-sm text-info/80">%</span>
                    </div>
                  </div>

                  <Slider
                    className="mt-2.5"
                    value={[cut]}
                    min={0}
                    max={100}
                    step={1}
                    onValueChange={(value) => setCut(value[0] ?? 0)}
                    aria-label="Progres pengerukan stockpile"
                  />

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {[25, 50, 75, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCut(preset)}
                        className={cn(
                          'rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          cut === preset
                            ? 'border-info/60 bg-info/15 text-info'
                            : 'border-input bg-background/50 text-muted-foreground hover:border-muted-foreground/50 hover:text-foreground',
                        )}
                      >
                        {preset}%
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setCut(0)}
                      className={cn(
                        'rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        cut === 0
                          ? 'border-info/60 bg-info/15 text-info'
                          : 'border-input bg-background/50 text-muted-foreground hover:border-muted-foreground/50 hover:text-foreground',
                      )}
                    >
                      0%
                    </button>
                    <span className="tabular ml-auto text-[10px] font-semibold text-info">
                      {targetMarker.toFixed(1)}%
                    </span>
                  </div>
                </div>

                {/* volume metrics + save */}
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg border border-border bg-background/60 px-2.5 py-2">
                      <div className="text-[9px] font-medium leading-tight text-muted-foreground">
                        Volume Awal (m³)
                      </div>
                      <div className="mt-1 font-mono text-base font-bold leading-none tabular-nums text-foreground">
                        {formatNumber(volumes.initial)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-info/40 bg-info/[0.08] px-2.5 py-2">
                      <div className="text-[9px] font-medium leading-tight text-info/80">
                        Volume Sisa (m³)
                      </div>
                      <div className="mt-1 font-mono text-base font-bold leading-none tabular-nums text-foreground">
                        {formatNumber(volumes.remaining)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border bg-background/60 px-2.5 py-2">
                      <div className="text-[9px] font-medium leading-tight text-muted-foreground">
                        Pengurangan (m³)
                      </div>
                      <div className="mt-1 font-mono text-base font-bold leading-none tabular-nums text-info">
                        {formatNumber(volumes.excavated)}
                      </div>
                    </div>
                  </div>

                  <Button size="sm" className="h-9 w-full" onClick={handleSave}>
                    <Save className="h-3.5 w-3.5" />
                    Simpan Scan
                  </Button>
                </div>
              </div>

              {savedMatches && saved ? (
                <div
                  data-testid="scan-saved"
                  className={cn(
                    'mt-2.5 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[10px]',
                    isOffline
                      ? 'border-warning/40 bg-warning/10 text-warning'
                      : 'border-success/40 bg-success/10 text-success',
                  )}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Scan tersimpan{' '}
                    <span className="tabular font-semibold">{formatTime(saved.at)}</span> — sisa{' '}
                    <span className="tabular font-semibold">{formatNumber(saved.remaining)} m³</span>{' '}
                    {isOffline ? '· antrean offline' : '· KPI dashboard diperbarui'}.
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
