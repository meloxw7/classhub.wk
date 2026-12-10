import { Router } from 'express';
import { auth, AuthRequest } from '../middleware/auth';
import { getUserGamification, getLeaderboard, awardXP } from '../lib/gamification';

const router = Router();
router.use(auth);

function getSingleQueryParam(param: string | string[] | Record<string, any> | Record<string, any>[] | undefined): string | undefined {
  if (!param) return undefined;
  if (Array.isArray(param)) return param[0];
  if (typeof param === 'object') return param[Object.keys(param)[0]] as string;
  return param;
}

router.get('/profile', async (req: AuthRequest, res) => {
  const profile = await getUserGamification(req.user!.id);
  res.json(profile);
});

router.get('/leaderboard', async (req: AuthRequest, res) => {
  const { type = 'global', subjectId, limit = '50' } = req.query;
  const leaderboard = await getLeaderboard(
    type as 'global' | 'weekly' | 'subject',
    getSingleQueryParam(subjectId),
    Number(limit)
  );
  res.json(leaderboard);
});

router.get('/leaderboard/:subjectId', async (req: AuthRequest, res) => {
  const leaderboard = await getLeaderboard('subject', getSingleQueryParam(req.params.subjectId));
  res.json(leaderboard);
});

router.post('/award-xp', async (req: AuthRequest, res) => {
  const { eventType, referenceId, metadata } = req.body;
  if (!eventType) return res.status(400).json({ message: 'eventType obrigatório' });
  
  const result = await awardXP(req.user!.id, eventType, getSingleQueryParam(referenceId), metadata);
  res.json(result);
});

export default router;