// Simple concurrency limiter so heavy background work (such as FFmpeg) runs at most N jobs at a time.

/** Returns a wrapper that runs at most `maxAtOnce` async tasks concurrently, queueing the rest in order. */
export function createLimiter(maxAtOnce: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function limited<T>(fn: () => Promise<T>): Promise<T> {
    if (running >= maxAtOnce) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      return await fn();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
}
