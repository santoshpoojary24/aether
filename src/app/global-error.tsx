"use client";

import { useEffect } from "react";
import { captureExceptionSafe } from "@/lib/observability/sentry";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  useEffect(() => {
    captureExceptionSafe(error, { boundary: "app/global-error" });
  }, [error]);

  return (
    <html>
      <body className="min-h-screen flex flex-col items-center justify-center p-6 bg-[#F4F7FB] text-[#0F172A]">
        <h2 className="text-2xl font-display font-semibold tracking-tight mb-2">Application Error</h2>
        <p className="text-sm opacity-70 mb-4">{error.message}</p>
        <button
          onClick={reset}
          className="px-4 py-2 rounded-xl bg-[#4F46E5] text-white text-sm"
        >
          Reload Aether
        </button>
      </body>
    </html>
  );
}
