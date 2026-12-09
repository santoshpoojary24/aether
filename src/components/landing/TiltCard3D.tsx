"use client";

import { useRef, useState } from "react";

interface TiltCard3DProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
}

export function TiltCard3D({
  children,
  className = "",
  maxTilt = 9,
}: TiltCard3DProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState("rotateX(0deg) rotateY(0deg) scale3d(1,1,1)");
  const [spot, setSpot] = useState({ x: 50, y: 50, opacity: 0 });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    const rotateY = (px - 0.5) * maxTilt * 2;
    const rotateX = (0.5 - py) * maxTilt * 2;
    setTransform(
      `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale3d(1.015,1.015,1.015)`
    );
    setSpot({ x: px * 100, y: py * 100, opacity: 1 });
  };

  const handleLeave = () => {
    setTransform("rotateX(0deg) rotateY(0deg) scale3d(1,1,1)");
    setSpot((s) => ({ ...s, opacity: 0 }));
  };

  return (
    <div className="perspective-1200">
      <div
        ref={cardRef}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={{
          transform,
          transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className={`relative preserve-3d overflow-hidden rounded-3xl glass-elevated ${className}`}
      >
        <div
          aria-hidden="true"
          style={{
            opacity: spot.opacity,
            background: `radial-gradient(420px circle at ${spot.x}% ${spot.y}%, rgba(79, 70, 229, 0.18), rgba(6, 182, 212, 0.08) 45%, transparent 72%)`,
          }}
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        />
        <div className="relative z-10 h-full">{children}</div>
      </div>
    </div>
  );
}
