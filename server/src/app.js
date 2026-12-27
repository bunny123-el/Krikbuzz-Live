import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/authRoutes.js';
import { createMatchRoutes } from './routes/matchRoutes.js';
import { createAskRoutes } from './routes/askRoutes.js';
import { createCricketRoutes } from './routes/cricketRoutes.js';
import { CricketApiError, CricketApiService } from './services/cricketApiService.js';

export function createApp(simulator, broadcast, wsStats = {}, cricketApi = new CricketApiService()) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : ['http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true
  }));
  app.use(express.json({ limit: '100kb' }));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/matches', createMatchRoutes(simulator, broadcast, wsStats));
  app.use('/api/matches', createAskRoutes(simulator));
  app.use('/api/cricket', createCricketRoutes(cricketApi));
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    const body = { error: err.publicMessage || (status === 500 ? 'Internal server error' : err.message) };
    if (err instanceof CricketApiError) {
      body.code = err.code;
      if (err.httpStatus !== null) body.providerHttpStatus = err.httpStatus;
      if (err.providerStatus !== null) body.providerStatus = err.providerStatus;
    }
    res.status(status).json(body);
  });
  return app;
}
