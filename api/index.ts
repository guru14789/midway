import express from 'express';
import { createMapsRouter } from '../server/mapsRouter';

const app = express();
app.use(express.json({ limit: '1mb' }));

const mapsRouter = createMapsRouter();
app.use('/api/maps', mapsRouter);
app.use('/maps', mapsRouter);

export default app;
