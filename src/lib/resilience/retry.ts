export async function fetchWithRetry(
  input: RequestInfo | URL,
  init: RequestInit & { maxRetries?: number; baseDelayMs?: number } = {}
): Promise<Response> {
  const { maxRetries = 2, baseDelayMs = 600, ...fetchInit } = init;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(input, fetchInit);
      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) {
        return response;
      }
      if (attempt === maxRetries) return response;
    } catch (err) {
      if ((err as Error)?.name === "AbortError") throw err;
      lastError = err;
      if (attempt === maxRetries) throw err;
    }

    const jitter = Math.random() * 250;
    const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  throw lastError ?? new Error("Request failed after retries");
}
