"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

interface Aether3DSceneProps {
  dark: boolean;
}

/**
 * Full-viewport GPU-accelerated Three.js 3D background synchronized continuously
 * to window scroll progress (0 -> 1) and pointer parallax.
 * Includes an automatic 2D-projected fallback if WebGL is unavailable.
 */
export function Aether3DScene({ dark }: Aether3DSceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const darkRef = useRef(dark);
  darkRef.current = dark;

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let rafId = 0;
    let disposed = false;

    const pointer = { targetX: 0, targetY: 0, x: 0, y: 0 };
    const scrollState = { target: 0, current: 0 };

    const updateScrollTarget = () => {
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      scrollState.target = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };

    const onPointerMove = (e: PointerEvent) => {
      pointer.targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointer.targetY = -(e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };

    updateScrollTarget();
    window.addEventListener("scroll", updateScrollTarget, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      renderer = null;
    }

    // Graceful Canvas2D 3D-projected fallback when WebGL is disabled (e.g. software/CI environments)
    if (!renderer) {
      const canvas = document.createElement("canvas");
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.display = "block";
      container.appendChild(canvas);
      const ctx = canvas.getContext("2d");

      const resize2d = () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      };
      resize2d();
      window.addEventListener("resize", resize2d);

      const points = Array.from({ length: 70 }, (_, idx) => ({
        angle: (idx / 70) * Math.PI * 2,
        radius: 120 + (idx % 7) * 34,
        z: ((idx % 10) - 5) * 35,
      }));

      let t = 0;
      const tick2d = () => {
        if (disposed || !ctx) return;
        t += 0.008;
        scrollState.current += (scrollState.target - scrollState.current) * 0.08;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const cx = canvas.width * 0.5;
        const cy = canvas.height * 0.5;

        for (const p of points) {
          const a = p.angle + t + scrollState.current * Math.PI * 2;
          const x = cx + Math.cos(a) * p.radius;
          const y = cy + Math.sin(a * 0.9) * (p.radius * 0.55) + (scrollState.current - 0.5) * 80;
          ctx.fillStyle = darkRef.current
            ? "rgba(99, 102, 241, 0.35)"
            : "rgba(79, 70, 229, 0.22)";
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        rafId = requestAnimationFrame(tick2d);
      };
      tick2d();

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        window.removeEventListener("scroll", updateScrollTarget);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("resize", resize2d);
        canvas.remove();
      };
    }

    // Full WebGL Three.js Scene
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      100
    );
    camera.position.set(0, 0, 8.2);

    // Lighting Rig (Aurora Indigo + Cyan + Crisp White Rim)
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const indigoLight = new THREE.PointLight(0x6366f1, 48, 30);
    indigoLight.position.set(5, 4, 6);
    scene.add(indigoLight);

    const cyanLight = new THREE.PointLight(0x06b6d4, 42, 30);
    cyanLight.position.set(-5, -3, 5);
    scene.add(cyanLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 1.4);
    rimLight.position.set(0, 6, -4);
    scene.add(rimLight);

    // Master Prism Assembly
    const rig = new THREE.Group();
    scene.add(rig);

    // 1. Inner Faceted Crystal Core
    const coreGeo = new THREE.IcosahedronGeometry(1.45, 1);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x4f46e5,
      emissive: 0x1e1b4b,
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.22,
      transmission: 0.45,
      thickness: 1.2,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      flatShading: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    rig.add(coreMesh);

    // 2. Wireframe Energy Cage
    const cageGeo = new THREE.IcosahedronGeometry(1.72, 1);
    const cageMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.32,
    });
    const cageMesh = new THREE.Mesh(cageGeo, cageMat);
    rig.add(cageMesh);

    // 3. Three Counter-Rotating Orbital Rings
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(2.45, 0.028, 16, 120),
      new THREE.MeshStandardMaterial({
        color: 0x6366f1,
        emissive: 0x4f46e5,
        emissiveIntensity: 0.6,
        metalness: 0.85,
        roughness: 0.15,
      })
    );
    ring1.rotation.x = Math.PI * 0.36;
    rig.add(ring1);

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(3.05, 0.022, 16, 120),
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x0891b2,
        emissiveIntensity: 0.55,
        metalness: 0.8,
        roughness: 0.2,
      })
    );
    ring2.rotation.x = -Math.PI * 0.28;
    ring2.rotation.y = Math.PI * 0.22;
    rig.add(ring2);

    const ring3 = new THREE.Mesh(
      new THREE.TorusGeometry(3.75, 0.015, 12, 140),
      new THREE.MeshBasicMaterial({
        color: 0x818cf8,
        transparent: true,
        opacity: 0.38,
      })
    );
    ring3.rotation.y = Math.PI * 0.45;
    rig.add(ring3);

    // 4. Floating Satellite Octahedrons (Representing Gemini, MCP, RAG, Pyodide, Artifacts, Voice)
    const satGroup = new THREE.Group();
    rig.add(satGroup);
    const satGeo = new THREE.OctahedronGeometry(0.16, 0);
    const satellites: Array<{
      mesh: THREE.Mesh;
      baseAngle: number;
      radius: number;
      yOffset: number;
      speed: number;
    }> = [];

    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0x22d3ee : 0x818cf8,
        emissive: i % 2 === 0 ? 0x06b6d4 : 0x4f46e5,
        emissiveIntensity: 0.5,
        metalness: 0.7,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(satGeo, mat);
      const baseAngle = (i / 12) * Math.PI * 2;
      const radius = 2.6 + (i % 3) * 0.65;
      const yOffset = ((i % 4) - 1.5) * 0.75;
      satGroup.add(mesh);
      satellites.push({
        mesh,
        baseAngle,
        radius,
        yOffset,
        speed: 0.25 + (i % 4) * 0.08,
      });
    }

    // 5. 3D Aurora Neural Particle Field (950 stars/nodes)
    const particleCount = 950;
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const cIndigo = new THREE.Color(0x6366f1);
    const cCyan = new THREE.Color(0x22d3ee);
    const cSlate = new THREE.Color(0x94a3b8);

    for (let i = 0; i < particleCount; i++) {
      const radius = 4.5 + Math.random() * 14;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi) - 3;

      const pick = i % 3 === 0 ? cCyan : i % 3 === 1 ? cIndigo : cSlate;
      colors[i * 3] = pick.r;
      colors[i * 3 + 1] = pick.g;
      colors[i * 3 + 2] = pick.b;
    }

    const particlesGeo = new THREE.BufferGeometry();
    particlesGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    particlesGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const particlesMat = new THREE.PointsMaterial({
      size: 0.055,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    const particleField = new THREE.Points(particlesGeo, particlesMat);
    scene.add(particleField);

    const onResize = () => {
      if (!renderer) return;
      camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", onResize);

    const clock = new THREE.Clock();

    const animate = () => {
      if (disposed || !renderer) return;
      const elapsed = clock.getElapsedTime();

      // Smooth damped interpolation for silky 60fps scroll & mouse motion
      scrollState.current += (scrollState.target - scrollState.current) * 0.065;
      pointer.x += (pointer.targetX - pointer.x) * 0.06;
      pointer.y += (pointer.targetY - pointer.y) * 0.06;

      const s = scrollState.current;
      const isDark = darkRef.current;

      // Adapt opacity/emissive gracefully between Light Frost & Midnight Aurora themes
      cageMat.opacity = isDark ? 0.36 : 0.24;
      particlesMat.opacity = isDark ? 0.8 : 0.5;
      coreMat.emissiveIntensity = isDark ? 0.55 : 0.25;

      // Scroll-Driven 3D Choreography across the 5 landing page chapters
      // X-drift: right in Hero -> left in Workspace -> center-right in Bento -> center in Pricing/CTA
      const targetRigX = Math.sin(s * Math.PI * 2.4) * 2.15;
      const targetRigY = Math.cos(s * Math.PI * 2) * 0.45 - s * 0.35;
      const targetRigZ = -Math.sin(s * Math.PI) * 1.6;

      rig.position.x = targetRigX + pointer.x * 0.35;
      rig.position.y = targetRigY + pointer.y * 0.28 + Math.sin(elapsed * 0.9) * 0.14;
      rig.position.z = targetRigZ;

      const expandFactor = 1 + Math.sin(s * Math.PI) * 0.28;
      rig.scale.setScalar(expandFactor);

      // Core & Ring Rotation linked to scroll + continuous ambient spin
      coreMesh.rotation.y = elapsed * 0.28 + s * Math.PI * 3.2;
      coreMesh.rotation.x = elapsed * 0.18 + s * Math.PI * 1.6;

      cageMesh.rotation.y = -elapsed * 0.2 + s * Math.PI * 2.2;
      cageMesh.rotation.z = elapsed * 0.14;

      ring1.rotation.z = elapsed * 0.32 + s * Math.PI * 2.5;
      ring1.rotation.x = Math.PI * 0.36 + s * 0.9;

      ring2.rotation.z = -elapsed * 0.26 - s * Math.PI * 2.0;
      ring2.rotation.y = Math.PI * 0.22 + s * 1.4;

      ring3.rotation.x = elapsed * 0.15 + s * Math.PI * 1.5;

      // Orbit satellites further outward during middle scroll chapters
      const satSpread = 1 + Math.sin(s * Math.PI) * 0.48;
      for (const sat of satellites) {
        const a = sat.baseAngle + elapsed * sat.speed + s * Math.PI * 2.5;
        sat.mesh.position.set(
          Math.cos(a) * sat.radius * satSpread,
          sat.yOffset + Math.sin(a * 1.5) * 0.4,
          Math.sin(a) * sat.radius * satSpread
        );
        sat.mesh.rotation.x = elapsed * 0.9;
        sat.mesh.rotation.y = elapsed * 1.1;
      }

      // Camera flies smoothly through the neural particle field on scroll
      camera.position.x = pointer.x * 0.55;
      camera.position.y = pointer.y * 0.38;
      camera.position.z = 8.2 - Math.sin(s * Math.PI) * 1.4;
      camera.lookAt(rig.position.x * 0.22, rig.position.y * 0.2, 0);

      // Subtle starfield drift
      particleField.rotation.y = elapsed * 0.025 + s * 0.85;
      particleField.rotation.x = s * 0.45 + pointer.y * 0.08;

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", updateScrollTarget);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      coreGeo.dispose();
      coreMat.dispose();
      cageGeo.dispose();
      cageMat.dispose();
      satGeo.dispose();
      particlesGeo.dispose();
      particlesMat.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
    />
  );
}
