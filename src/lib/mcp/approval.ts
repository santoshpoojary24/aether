import "server-only";
import { Redis } from "@upstash/redis";

export type ApprovalDecision = "allow_once" | "allow_chat" | "deny";

interface PendingApproval {
  userId: string;
  toolName: string;
  resolve: (decision: ApprovalDecision) => void;
  timer: ReturnType<typeof setTimeout>;
  pollTimer?: ReturnType<typeof setInterval>;
}

// Store on globalThis so single-instance / Vercel Fluid Compute shares approvals instantly
const globalForApprovals = globalThis as unknown as {
  __aetherMcpApprovals?: Map<string, PendingApproval>;
};

const pendingApprovals =
  globalForApprovals.__aetherMcpApprovals ?? new Map<string, PendingApproval>();
globalForApprovals.__aetherMcpApprovals = pendingApprovals;

const APPROVAL_TIMEOUT_MS = 55_000; // Fits safely inside Vercel 60s Hobby maxDuration

let redisClient: Redis | null = null;
if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
  redisClient = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });
}

function redisKey(approvalId: string): string {
  return `aether:mcp:approval:${approvalId}`;
}

export function createToolApprovalGate(
  userId: string,
  toolName: string,
  signal?: AbortSignal
): { approvalId: string; decisionPromise: Promise<ApprovalDecision> } {
  const approvalId = crypto.randomUUID();

  // Register approval metadata in Redis if configured (enables multi-container Vercel approvals)
  if (redisClient) {
    redisClient
      .set(redisKey(approvalId), JSON.stringify({ userId, toolName, decision: null }), {
        ex: 90,
      })
      .catch(() => {});
  }

  const decisionPromise = new Promise<ApprovalDecision>((resolve) => {
    const cleanupAndResolve = (decision: ApprovalDecision) => {
      const entry = pendingApprovals.get(approvalId);
      if (entry) {
        clearTimeout(entry.timer);
        if (entry.pollTimer) clearInterval(entry.pollTimer);
        pendingApprovals.delete(approvalId);
      }
      resolve(decision);
    };

    const timer = setTimeout(() => cleanupAndResolve("deny"), APPROVAL_TIMEOUT_MS);

    let pollTimer: ReturnType<typeof setInterval> | undefined;
    if (redisClient) {
      pollTimer = setInterval(async () => {
        try {
          const raw = await redisClient?.get<string | { userId: string; decision?: ApprovalDecision | null }>(
            redisKey(approvalId)
          );
          if (!raw) return;
          const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (parsed?.decision) {
            await redisClient?.del(redisKey(approvalId)).catch(() => {});
            cleanupAndResolve(parsed.decision as ApprovalDecision);
          }
        } catch {
          // Ignore transient poll errors
        }
      }, 600);
    }

    if (signal) {
      signal.addEventListener("abort", () => cleanupAndResolve("deny"), { once: true });
    }

    pendingApprovals.set(approvalId, {
      userId,
      toolName,
      resolve: cleanupAndResolve,
      timer,
      pollTimer,
    });
  });

  return { approvalId, decisionPromise };
}

export async function resolveToolApproval(
  approvalId: string,
  userId: string,
  decision: ApprovalDecision
): Promise<boolean> {
  const entry = pendingApprovals.get(approvalId);
  if (entry) {
    if (entry.userId !== userId) return false;
    entry.resolve(decision);
    return true;
  }

  // Cross-instance serverless fallback via Upstash Redis
  if (redisClient) {
    try {
      const raw = await redisClient.get<string | { userId: string; toolName: string; decision?: string | null }>(
        redisKey(approvalId)
      );
      if (!raw) return false;
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (parsed.userId !== userId) return false;
      await redisClient.set(
        redisKey(approvalId),
        JSON.stringify({ ...parsed, decision }),
        { ex: 30 }
      );
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
