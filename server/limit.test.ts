import { describe, expect, it } from 'vitest';
import { createLimiter } from './limit';

describe('createLimiter', () => {
  it('caps concurrent tasks and releases the slot even when a task throws', async () => {
    const limit = createLimiter(2);
    let active = 0;
    let peak = 0;
    const run = (shouldFail = false) => limit(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 15));
      active--;
      if (shouldFail) throw new Error('boom');
      return 'ok';
    });

    const results = await Promise.allSettled([run(), run(true), run(), run()]);
    expect(peak).toBe(2);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
  });
});
