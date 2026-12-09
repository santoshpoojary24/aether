import * as Sentry from "@sentry/nextjs";

export function captureExceptionSafe(error: unknown, context?: Record<string, unknown>) {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  try {
    Sentry.captureException(error, context ? { extra: context } : undefined);
  } catch {
    // Never let telemetry crash request handling
  }
}
