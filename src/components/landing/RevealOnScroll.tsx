"use client";

import { useEffect, useRef, useState } from "react";

export function RevealOnScroll({
  children,
  delayMs = 0,
  className = "",
}: {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            obs.unobserve(el);
          }
        }
      },
      { threshold: 0.12 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{
        transitionDelay: `${delayMs}ms`,
        transform: visible
          ? "translate3d(0, 0, 0) rotateX(0deg)"
          : "translate3d(0, 34px, -20px) rotateX(7deg)",
        opacity: visible ? 1 : 0,
      }}
      className={`transition-all duration-700 ease-smooth will-change-transform ${className}`}
    >
      {children}
    </div>
  );
}
