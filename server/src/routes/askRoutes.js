import { Router } from 'express';
import { z } from 'zod';
import { intentFacts, groundedNaturalAnswer } from '../services/aiService.js';

export function createAskRoutes(simulator) {
  const router = Router();
  router.post('/:id/ask', async (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    const parsed = z.object({ question: z.string().trim().min(1).max(300) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    const s = simulator.snapshot();
    const mapped = intentFacts(parsed.data.question, s);
    if (!mapped.intent) return res.json({ answer: mapped.deterministic });
    const answer = await groundedNaturalAnswer(parsed.data.question, s);
    res.json({ answer });
  });
  return router;
}
