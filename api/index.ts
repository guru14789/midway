import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createMapsRouter } from '../server/mapsRouter.js';

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    hasMapsKey: Boolean(process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY),
  });
});

const mapsRouter = createMapsRouter();
app.use('/api/maps', mapsRouter);
app.use('/maps', mapsRouter);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'Internal server error while processing Maps request.' });
});

export default app;
