import type { Request, Response } from 'express';

/** Runs a route handler and turns any error into a readable JSON message. */
export function handle(fn: (req: Request, res: Response) => unknown) {
  return (req: Request, res: Response) => {
    try {
      Promise.resolve(fn(req, res)).catch((e) => {
        if (!res.headersSent) res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
      });
    } catch (e) {
      if (!res.headersSent) res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
    }
  };
}
