"use client";

import { useId } from "react";

export function AetherMark({
  size = 24,
  spinning = false,
  className = "",
}: {
  size?: number;
  spinning?: boolean;
  className?: string;
}) {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={`${spinning ? "animate-orbit" : ""} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
      </defs>
      <rect
        x="4"
        y="4"
        width="24"
        height="24"
        rx="8"
        stroke={`url(#${gradId})`}
        strokeWidth="2.2"
        fill="none"
      />
      <path
        d="M16 8.5L22.5 16L16 23.5L9.5 16L16 8.5Z"
        fill={`url(#${gradId})`}
      />
      <circle cx="16" cy="16" r="2.2" fill="#FFFFFF" />
    </svg>
  );
}
