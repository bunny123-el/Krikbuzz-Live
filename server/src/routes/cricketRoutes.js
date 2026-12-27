import { Router } from 'express';
import { z } from 'zod';
import { CricketApiError } from '../services/cricketApiService.js';

export function createCricketRoutes(cricketApi) {
  const router = Router();
  const idSchema = z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);

  router.get('/usage', async (_req, res, next) => {
    try {
      res.json(await cricketApi.getUsage());
    } catch (error) {
      next(error);
    }
  });

  router.get('/matches', async (req, res, next) => {
    const parsedOffset = z.coerce.number().int().min(0).safeParse(req.query.offset ?? 0);
    if (!parsedOffset.success) return res.status(400).json({ error: 'offset must be a non-negative integer' });
    try {
      const result = await cricketApi.currentMatches(parsedOffset.data);
      if (!Array.isArray(result.data)) throw new CricketApiError(502, 'Cricket data provider returned an invalid match list.');
      res.json({ matches: result.data, info: result.info });
    } catch (error) {
      next(error);
    }
  });

  const matchRequest = (method, responseKey) => async (req, res, next) => {
    const parsedId = idSchema.safeParse(req.params.matchId);
    if (!parsedId.success) return res.status(400).json({ error: 'A valid provider match ID is required' });
    try {
      const result = await cricketApi[method](parsedId.data);
      res.json({ [responseKey]: result.data, info: result.info });
    } catch (error) {
      next(error);
    }
  };

  router.get('/matches/:matchId', matchRequest('matchInfo', 'match'));
  router.get('/matches/:matchId/scorecard', matchRequest('scorecard', 'scorecard'));
  router.get('/matches/:matchId/balls', async (req, res, next) => {
    const parsedId = idSchema.safeParse(req.params.matchId);
    if (!parsedId.success) return res.status(400).json({ error: 'A valid provider match ID is required' });
    try {
      const result = await cricketApi.ballByBall(parsedId.data);
      res.json({
        balls: result.available === false ? [] : result.data,
        info: result.info,
        available: result.available !== false
      });
    } catch (error) {
      if (error.code === 'BALL_BY_BALL_UNAVAILABLE') {
        return res.json({ balls: [], info: null, available: false });
      }
      next(error);
    }
  });
  return router;
}
