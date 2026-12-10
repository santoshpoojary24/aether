"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import {
  Camera,
  Grid,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Upload,
} from "lucide-react";

export type BuiltIn3DPreset = "crystal" | "solar" | "dna" | "atom";
export type LightingPreset = "studio" | "sunset" | "aurora" | "daylight";

export const MODEL_3D_PRESETS: Array<{
  id: BuiltIn3DPreset;
  label: string;
  subtitle: string;
}> = [
  { id: "crystal", label: "Crystal Core", subtitle: "Geometric prism & orbital rings" },
  { id: "solar", label: "Solar System", subtitle: "Sun with orbiting planetary rings" },
  { id: "dna", label: "DNA Helix", subtitle: "Double-strand molecular structure" },
  { id: "atom", label: "Atomic Model", subtitle: "Nucleus & electron orbital shells" },
];

interface Model3DViewerProps {
  initialPreset?: BuiltIn3DPreset;
  heightClass?: string;
  compact?: boolean;
  onCaptureSnapshot?: (dataUrl: string, modelLabel: string) => void;
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        m.dispose();
      }
    }
  });
}

function buildPresetModel(preset: BuiltIn3DPreset): THREE.Group {
  const group = new THREE.Group();

  if (preset === "crystal") {
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.15, 1),
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#6366f1"),
        roughness: 0.14,
        metalness: 0.25,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        flatShading: true,
      })
    );
    group.add(core);

    const cage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.42, 0),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color("#22d3ee"),
        wireframe: true,
        transparent: true,
        opacity: 0.4,
      })
    );
    group.add(cage);

    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(2.05, 0.025, 16, 96),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#06b6d4"),
        emissive: new THREE.Color("#06b6d4"),
        emissiveIntensity: 0.35,
        metalness: 0.7,
        roughness: 0.2,
      })
    );
    ring1.rotation.x = Math.PI * 0.38;
    group.add(ring1);

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(2.45, 0.018, 16, 96),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#818cf8"),
        metalness: 0.6,
        roughness: 0.25,
      })
    );
    ring2.rotation.y = Math.PI * 0.32;
    ring2.rotation.x = -Math.PI * 0.22;
    group.add(ring2);
    return group;
  }

  if (preset === "solar") {
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(0.78, 36, 36),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#f59e0b"),
        emissive: new THREE.Color("#f97316"),
        emissiveIntensity: 0.85,
        roughness: 0.35,
      })
    );
    group.add(sun);

    const planets = [
      { r: 1.35, size: 0.16, color: "#38bdf8", speed: 1.3, tilt: 0.12 },
      { r: 1.95, size: 0.24, color: "#6366f1", speed: 0.9, tilt: -0.18, hasRing: true },
      { r: 2.55, size: 0.19, color: "#10b981", speed: 0.6, tilt: 0.22 },
    ];

    planets.forEach((p, idx) => {
      const orbitRing = new THREE.Mesh(
        new THREE.TorusGeometry(p.r, 0.012, 12, 96),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color("#94a3b8"),
          transparent: true,
          opacity: 0.35,
        })
      );
      orbitRing.rotation.x = Math.PI / 2 + p.tilt;
      group.add(orbitRing);

      const pivot = new THREE.Group();
      pivot.rotation.x = p.tilt;
      pivot.userData = { orbitSpeed: p.speed, phase: idx * 2.1 };

      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(p.size, 28, 28),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(p.color),
          roughness: 0.4,
          metalness: 0.15,
        })
      );
      planet.position.set(p.r, 0, 0);
      pivot.add(planet);

      if (p.hasRing) {
        const saturnRing = new THREE.Mesh(
          new THREE.RingGeometry(p.size * 1.4, p.size * 2.1, 48),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color("#a5b4fc"),
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.65,
          })
        );
        saturnRing.rotation.x = Math.PI * 0.42;
        saturnRing.position.set(p.r, 0, 0);
        pivot.add(saturnRing);
      }

      group.add(pivot);
    });
    return group;
  }

  if (preset === "dna") {
    const pairs = 18;
    const heightSpan = 3.8;
    const radius = 0.85;
    const sphereGeo = new THREE.SphereGeometry(0.11, 18, 18);
    const matA = new THREE.MeshStandardMaterial({ color: "#4f46e5", roughness: 0.25, metalness: 0.3 });
    const matB = new THREE.MeshStandardMaterial({ color: "#06b6d4", roughness: 0.25, metalness: 0.3 });
    const rungMat = new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.4, metalness: 0.2 });

    for (let i = 0; i < pairs; i++) {
      const frac = i / (pairs - 1);
      const y = (frac - 0.5) * heightSpan;
      const angle = frac * Math.PI * 3.4;

      const x1 = Math.cos(angle) * radius;
      const z1 = Math.sin(angle) * radius;
      const x2 = -x1;
      const z2 = -z1;

      const n1 = new THREE.Mesh(sphereGeo, matA);
      n1.position.set(x1, y, z1);
      group.add(n1);

      const n2 = new THREE.Mesh(sphereGeo, matB);
      n2.position.set(x2, y, z2);
      group.add(n2);

      const rung = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, radius * 2, 10),
        rungMat
      );
      rung.position.set(0, y, 0);
      rung.rotation.z = Math.PI / 2;
      rung.rotation.y = -angle;
      group.add(rung);
    }
    return group;
  }

  // Atomic Orbital
  const nucleus = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 32, 32),
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#6366f1"),
      emissive: new THREE.Color("#4f46e5"),
      emissiveIntensity: 0.45,
      roughness: 0.2,
      clearcoat: 0.8,
    })
  );
  group.add(nucleus);

  const tilts: Array<[number, number, string, number]> = [
    [0.55, 0.2, "#22d3ee", 1.5],
    [-0.55, 1.1, "#818cf8", -1.2],
    [1.35, -0.5, "#34d399", 1.8],
  ];

  tilts.forEach(([rx, ry, color, speed], idx) => {
    const shell = new THREE.Group();
    shell.rotation.set(rx, ry, 0);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.9, 0.022, 14, 96),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        emissive: new THREE.Color(color),
        emissiveIntensity: 0.35,
      })
    );
    shell.add(ring);

    const electronPivot = new THREE.Group();
    electronPivot.userData = { orbitSpeed: speed, phase: idx * 2.0, axis: "z" };
    const electron = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 20, 20),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        emissive: new THREE.Color(color),
        emissiveIntensity: 0.85,
      })
    );
    electron.position.set(1.9, 0, 0);
    electronPivot.add(electron);
    shell.add(electronPivot);

    group.add(shell);
  });

  return group;
}

function normalizeAndCenterModel(obj: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(obj);

  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetSize = 3.2;
  const scale = targetSize / maxDim;

  obj.position.sub(center);
  wrapper.scale.setScalar(scale);
  return wrapper;
}

export function Model3DViewer({
  initialPreset = "crystal",
  heightClass = "h-[360px] sm:h-[440px]",
  compact = false,
  onCaptureSnapshot,
}: Model3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const activeModelRef = useRef<THREE.Object3D | null>(null);
  const lightsRef = useRef<{
    ambient: THREE.AmbientLight;
    key: THREE.DirectionalLight;
    fill: THREE.PointLight;
    rim: THREE.PointLight;
  } | null>(null);

  const [preset, setPreset] = useState<BuiltIn3DPreset>(initialPreset);
  const [customModelName, setCustomModelName] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [lighting, setLighting] = useState<LightingPreset>("studio");
  const [loadingFile, setLoadingFile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  const swapSceneObject = useCallback(
    (nextObj: THREE.Object3D, applyWireframe: boolean) => {
      const scene = sceneRef.current;
      if (!scene) return;
      if (activeModelRef.current) {
        scene.remove(activeModelRef.current);
        disposeObject3D(activeModelRef.current);
      }
      nextObj.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            if ("wireframe" in mat) {
              (mat as THREE.MeshStandardMaterial).wireframe = applyWireframe;
            }
          }
        }
      });
      activeModelRef.current = nextObj;
      scene.add(nextObj);
    },
    []
  );

  // Initialize Three.js Scene + OrbitControls
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    camera.position.set(0, 1.15, 5.6);
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
    } catch {
      setErrorMsg("WebGL is not available in this browser.");
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.minDistance = 1.8;
    controls.maxDistance = 14;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 1.4;
    controlsRef.current = controls;

    // Flexible 3-point lighting rig
    const ambient = new THREE.AmbientLight(0xffffff, 0.9);
    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(4, 6, 5);
    const fill = new THREE.PointLight(0x6366f1, 2.2, 24);
    fill.position.set(-4, -2, 4);
    const rim = new THREE.PointLight(0x22d3ee, 2.0, 24);
    rim.position.set(4, -3, -4);

    scene.add(ambient, key, fill, rim);
    lightsRef.current = { ambient, key, fill, rim };

    // Load initial preset
    swapSceneObject(buildPresetModel(initialPreset), false);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      if (activeModelRef.current) {
        activeModelRef.current.traverse((child) => {
          const speed = child.userData?.orbitSpeed as number | undefined;
          if (typeof speed === "number") {
            const phase = (child.userData?.phase as number) || 0;
            if (child.userData?.axis === "z") {
              child.rotation.z = elapsed * speed + phase;
            } else {
              child.rotation.y = elapsed * speed + phase;
            }
          }
        });
      }

      controls.autoRotate = autoRotateRef.current;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      if (activeModelRef.current) {
        disposeObject3D(activeModelRef.current);
      }
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update lighting preset dynamically
  useEffect(() => {
    const rig = lightsRef.current;
    if (!rig) return;
    if (lighting === "studio") {
      rig.ambient.color.set("#ffffff");
      rig.ambient.intensity = 0.9;
      rig.key.color.set("#ffffff");
      rig.key.intensity = 1.8;
      rig.fill.color.set("#6366f1");
      rig.rim.color.set("#22d3ee");
    } else if (lighting === "sunset") {
      rig.ambient.color.set("#fef3c7");
      rig.ambient.intensity = 0.8;
      rig.key.color.set("#fb923c");
      rig.key.intensity = 2.2;
      rig.fill.color.set("#f43f5e");
      rig.rim.color.set("#a855f7");
    } else if (lighting === "aurora") {
      rig.ambient.color.set("#e0f2fe");
      rig.ambient.intensity = 0.7;
      rig.key.color.set("#38bdf8");
      rig.key.intensity = 1.9;
      rig.fill.color.set("#818cf8");
      rig.rim.color.set("#10b981");
    } else {
      rig.ambient.color.set("#ffffff");
      rig.ambient.intensity = 1.4;
      rig.key.color.set("#fffbeb");
      rig.key.intensity = 2.0;
      rig.fill.color.set("#bae6fd");
      rig.rim.color.set("#e2e8f0");
    }
  }, [lighting]);

  // Apply wireframe toggle to current model
  useEffect(() => {
    if (!activeModelRef.current) return;
    activeModelRef.current.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if ("wireframe" in mat) {
            (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        }
      }
    });
  }, [wireframe]);

  const handleSelectPreset = (next: BuiltIn3DPreset) => {
    setPreset(next);
    setCustomModelName(null);
    setErrorMsg(null);
    swapSceneObject(buildPresetModel(next), wireframe);
  };

  const handleResetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(0, 1.15, 5.6);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  };

  const handleLoadModelFile = async (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["glb", "gltf", "obj", "stl"].includes(ext)) {
      setErrorMsg("Please choose a .glb, .gltf, .obj, or .stl 3D model file.");
      return;
    }

    setLoadingFile(true);
    setErrorMsg(null);

    try {
      const buffer = await file.arrayBuffer();
      let loadedRoot: THREE.Object3D;

      if (ext === "glb" || ext === "gltf") {
        const loader = new GLTFLoader();
        const gltf = await new Promise<GLTF>((resolve, reject) => {
          loader.parse(
            buffer,
            "",
            (parsed) => resolve(parsed),
            (err) => reject(err)
          );
        });
        loadedRoot = gltf.scene;
      } else if (ext === "obj") {
        const text = new TextDecoder().decode(buffer);
        const loader = new OBJLoader();
        const obj = loader.parse(text);
        obj.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color("#818cf8"),
              roughness: 0.35,
              metalness: 0.25,
            });
          }
        });
        loadedRoot = obj;
      } else {
        const loader = new STLLoader();
        const geometry = loader.parse(buffer);
        geometry.computeVertexNormals();
        loadedRoot = new THREE.Mesh(
          geometry,
          new THREE.MeshStandardMaterial({
            color: new THREE.Color("#38bdf8"),
            roughness: 0.3,
            metalness: 0.35,
          })
        );
      }

      const centered = normalizeAndCenterModel(loadedRoot);
      swapSceneObject(centered, wireframe);
      setCustomModelName(file.name);
      handleResetCamera();
    } catch (err) {
      setErrorMsg(
        `Could not parse 3D model: ${(err as Error)?.message || "Unsupported file structure."}`
      );
    } finally {
      setLoadingFile(false);
    }
  };

  const handleSnapshot = () => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current || !onCaptureSnapshot) {
      return;
    }
    rendererRef.current.render(sceneRef.current, cameraRef.current);
    const dataUrl = rendererRef.current.domElement.toDataURL("image/png");
    const label =
      customModelName ||
      MODEL_3D_PRESETS.find((p) => p.id === preset)?.label ||
      "3D Model";
    onCaptureSnapshot(dataUrl, label);
  };

  const cycleLighting = () => {
    const order: LightingPreset[] = ["studio", "aurora", "sunset", "daylight"];
    const next = order[(order.indexOf(lighting) + 1) % order.length];
    setLighting(next);
  };

  return (
    <div className="space-y-3">
      {/* Preset Pills + Upload Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {MODEL_3D_PRESETS.map((item) => {
            const active = !customModelName && preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPreset(item.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                  active
                    ? "bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] text-white shadow-sm"
                    : "glass-panel hover:border-aurora/50 text-[#475569] dark:text-[#CBD5E1]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf,.obj,.stl"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleLoadModelFile(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-panel hover:border-aurora text-xs font-medium transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-aurora" />
            <span>Load .GLB / .OBJ / .STL</span>
          </button>
        </div>
      </div>

      {/* Interactive 3D Viewport with Drag-and-Drop */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const file = e.dataTransfer.files?.[0];
          if (file) handleLoadModelFile(file);
        }}
        className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border transition-all bg-gradient-to-br from-[#0F172A]/[0.04] via-[#4F46E5]/[0.05] to-[#06B6D4]/[0.07] dark:from-[#0B1120] dark:via-[#111932] dark:to-[#0C1629] ${
          dragActive
            ? "border-aurora ring-2 ring-aurora/40"
            : "border-black/10 dark:border-white/10"
        }`}
      >
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Top-left model badge */}
        <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 px-3 py-1 rounded-full bg-white/80 dark:bg-midnight-900/80 backdrop-blur-md border border-black/10 dark:border-white/10 text-[11px] font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="truncate max-w-[180px]">
            {customModelName || MODEL_3D_PRESETS.find((p) => p.id === preset)?.label}
          </span>
        </div>

        {/* Hint badge */}
        {!compact && (
          <div className="pointer-events-none hidden sm:block absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/5 dark:bg-white/10 text-[10px] text-[#475569] dark:text-[#94A3B8]">
            Drag to rotate · Scroll to zoom · Drop .glb/.obj/.stl
          </div>
        )}

        {/* Loading overlay */}
        {loadingFile && (
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center gap-2 text-white text-xs font-medium">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading 3D model...
          </div>
        )}

        {/* Floating Bottom Controls */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-white/85 dark:bg-midnight-900/85 backdrop-blur-md border border-black/10 dark:border-white/15 shadow-lg">
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors ${
              autoRotate ? "bg-aurora/15 text-aurora" : "hover:bg-black/5 dark:hover:bg-white/10"
            }`}
            title="Toggle auto-rotation"
          >
            {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{autoRotate ? "Spin" : "Paused"}</span>
          </button>

          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors ${
              wireframe ? "bg-aurora/15 text-aurora" : "hover:bg-black/5 dark:hover:bg-white/10"
            }`}
            title="Toggle wireframe view"
          >
            <Grid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Wire</span>
          </button>

          <button
            type="button"
            onClick={cycleLighting}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10 capitalize transition-colors"
            title="Switch lighting preset"
          >
            <Sun className="w-3.5 h-3.5 text-amber-500" />
            <span className="hidden sm:inline">{lighting}</span>
          </button>

          <button
            type="button"
            onClick={handleResetCamera}
            className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title="Reset camera angle"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {onCaptureSnapshot && (
            <button
              type="button"
              onClick={handleSnapshot}
              className="inline-flex items-center gap-1.5 ml-1 px-3 py-1 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#06B6D4] hover:opacity-95 text-white text-[11px] font-semibold shadow-sm transition-all"
              title="Send a snapshot of this 3D model to Aether AI Chat"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Ask AI</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs">
          {errorMsg}
        </div>
      )}
    </div>
  );
}
