"use client";

import { useEffect } from "react";
import { captureExceptionSafe } from "@/lib/observability/sentry";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Aether UI Error:", error);
    captureExceptionSafe(error, { boundary: "app/error" });
  }, [error]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-[#F4F7FB] dark:bg-[#090D16]">
      <h2 className="font-display font-semibold tracking-tight text-3xl mb-2">Something went sideways</h2>
      <p className="text-sm text-[#475569] mb-5 max-w-md">{error.message}</p>
      <button
        onClick={reset}
        className="px-5 py-2.5 rounded-xl bg-aurora text-white text-sm font-medium"
      >
        Try again
      </button>
    </div>
  );
}
