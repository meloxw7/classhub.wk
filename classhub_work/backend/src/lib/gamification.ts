import { pool } from './db';
import { logger } from './logger';

export interface Badge {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  rarity: string;
  xp_reward: number;
  condition_json: object;
}

export interface BadgeCondition {
  type: string;
  value: number;
}

export interface BadgeContext {
  eventType?: string;
  score?: number;
  level?: number;
  firstAttempt?: boolean;
}

export async function calculateLevel(xp: number): Promise<number> {
  let level = 1;
  while (true) {
    const xpNeeded = Math.floor(1000 * Math.pow(level, 1.5));
    if (xp < xpNeeded) break;
    level++;
  }
  return level;
}

export async function xpToNextLevel(level: number): Promise<number> {
  return Math.floor(1000 * Math.pow(level, 1.5));
}

export async function awardXP(
  userId: string,
  eventType: string,
  referenceId?: string,
  metadata?: object
): Promise<{ leveledUp: boolean; newBadges: Badge[]; xpGained: number; newLevel: number }> {
  const xpRules: Record<string, { baseXP: number; bonus?: (meta: any) => number }> = {
    DAILY_LOGIN: { baseXP: 10 },
    SUBMIT_ASSIGNMENT: { baseXP: 50, bonus: (meta) => (meta?.score >= 90 ? 20 : 0) },
    SUBMIT_ASSIGNMENT_LATE: { baseXP: 20 },
    COMPLETE_MATERIAL: { baseXP: 15 },
    QUIZ_PASS: { baseXP: 100, bonus: (meta) => (meta?.score === 100 ? 50 : 0) + (meta?.firstAttempt ? 20 : 0) },
    QUIZ_ATTEMPT: { baseXP: 10 },
    FORUM_POST: { baseXP: 15 },
    FORUM_OFFICIAL_REPLY: { baseXP: 25 },
    SOCIAL_POST: { baseXP: 20 },
    SOCIAL_HELPFUL: { baseXP: 30 },
    STREAK_BONUS: { baseXP: 0 },
  };

  const rule = xpRules[eventType] || { baseXP: 10 };
  let xpAmount = rule.baseXP;
  if (rule.bonus && metadata) {
    xpAmount += rule.bonus(metadata);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO xp_log(user_id, event_type, xp_amount, reference_id, metadata)
       VALUES($1, $2, $3, $4, $5)`,
      [userId, eventType, xpAmount, referenceId || null, JSON.stringify(metadata || {})]
    );

    const gamificationResult = await client.query(
      `SELECT * FROM user_gamification WHERE user_id = $1 FOR UPDATE`,
      [userId]
    );

    let gamification = gamificationResult.rows[0];
    if (!gamification) {
      const newGamification = await client.query(
        `INSERT INTO user_gamification(user_id, total_xp, current_level, xp_to_next_level)
         VALUES($1, $2, 1, 1000) RETURNING *`,
        [userId, xpAmount]
      );
      gamification = newGamification.rows[0];
    } else {
      const newTotalXP = gamification.total_xp + xpAmount;
      const oldLevel = gamification.current_level;
      const newLevel = await calculateLevel(newTotalXP);
      const xpToNext = await xpToNextLevel(newLevel);

      await client.query(
        `UPDATE user_gamification SET total_xp = $1, current_level = $2, xp_to_next_level = $3, updated_at = NOW()
         WHERE user_id = $4`,
        [newTotalXP, newLevel, xpToNext, userId]
      );
      gamification = { ...gamification, total_xp: newTotalXP, current_level: newLevel, xp_to_next_level: xpToNext };

      if (newLevel > oldLevel) {
        await checkAndAwardBadges(client, userId, { level: newLevel, eventType });
      }
    }

    if (eventType === 'DAILY_LOGIN') {
      await updateStreak(client, userId);
    }

    const newBadges = await checkAndAwardBadges(client, userId, { eventType, ...metadata });

    await client.query('COMMIT');

    return {
      leveledUp: gamification.current_level > (gamificationResult.rows[0]?.current_level || 1),
      newBadges,
      xpGained: xpAmount,
      newLevel: gamification.current_level,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error({ err: error, userId, eventType }, 'Erro ao conceder XP');
    throw error;
  } finally {
    client.release();
  }
}

async function updateStreak(client: any, userId: string): Promise<void> {
  const today = new Date().toISOString().split('T')[0];
  const gamificationResult = await client.query(
    `SELECT current_streak, longest_streak, last_activity_date FROM user_gamification WHERE user_id = $1`,
    [userId]
  );

  if (!gamificationResult.rowCount) return;

  const { current_streak, longest_streak, last_activity_date } = gamificationResult.rows[0];
  const lastDate = last_activity_date ? new Date(last_activity_date).toISOString().split('T')[0] : null;
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

  let newStreak = current_streak;
  if (lastDate === yesterday) {
    newStreak = current_streak + 1;
  } else if (lastDate !== today) {
    newStreak = 1;
  }

  const newLongest = Math.max(longest_streak, newStreak);

  await client.query(
    `UPDATE user_gamification SET current_streak = $1, longest_streak = $2, last_activity_date = $3 WHERE user_id = $4`,
    [newStreak, newLongest, today, userId]
  );

  if (newStreak >= 3) {
    const bonusXP = Math.min(newStreak * 10, 200);
    await client.query(
      `INSERT INTO xp_log(user_id, event_type, xp_amount, metadata)
       VALUES($1, 'STREAK_BONUS', $2, $3)`,
    [userId, bonusXP, JSON.stringify({ streak: newStreak })]
    );
    await client.query(
      `UPDATE user_gamification SET total_xp = total_xp + $1 WHERE user_id = $2`,
      [bonusXP, userId]
    );
  }
}

async function checkAndAwardBadges(client: any, userId: string, context: BadgeContext): Promise<Badge[]> {
  const badgesResult = await client.query(
    `SELECT b.* FROM badges b WHERE b.is_active = true`
  );

  const userBadgesResult = await client.query(
    `SELECT badge_id FROM user_badges WHERE user_id = $1`,
    [userId]
  );
  const earnedBadgeIds = new Set(userBadgesResult.rows.map((r: any) => r.badge_id));

  const newBadges: Badge[] = [];

  for (const badge of badgesResult.rows) {
    if (earnedBadgeIds.has(badge.id)) continue;

    const condition = badge.condition_json as BadgeCondition;
    let earned = false;

    switch (condition.type) {
      case 'first_login': {
        earned = context.eventType === 'DAILY_LOGIN';
        break;
      }
      case 'streak_days': {
        const streakResult = await client.query(
          `SELECT current_streak FROM user_gamification WHERE user_id = $1`,
          [userId]
        );
        if (streakResult.rowCount && streakResult.rows[0].current_streak >= condition.value) {
          earned = true;
        }
        break;
      }
      case 'first_assignment': {
        earned = context.eventType === 'SUBMIT_ASSIGNMENT';
        break;
      }
      case 'quiz_score': {
        if (context.eventType === 'QUIZ_PASS' && context.score !== undefined) {
          earned = context.score >= condition.value;
        }
        break;
      }
      case 'quiz_count': {
        const quizCountResult = await client.query(
          `SELECT COUNT(*)::int as count FROM quiz_attempts WHERE student_id = $1 AND passed = true`,
          [userId]
        );
        if (quizCountResult.rowCount && quizCountResult.rows[0].count >= condition.value) {
          earned = true;
        }
        break;
      }
      case 'early_submissions': {
        const earlyResult = await client.query(
          `SELECT COUNT(*)::int as count FROM submissions s
           JOIN assignments a ON a.id = s.assignment_id
           WHERE s.student_id = $1 AND s.submitted_at < a.due_date`,
          [userId]
        );
        if (earlyResult.rowCount && earlyResult.rows[0].count >= condition.value) {
          earned = true;
        }
        break;
      }
      case 'helpful_answers': {
        const helpfulResult = await client.query(
          `SELECT COUNT(*)::int as count FROM social_comments WHERE author_id = $1 AND official = true`,
          [userId]
        );
        if (helpfulResult.rowCount && helpfulResult.rows[0].count >= condition.value) {
          earned = true;
        }
        break;
      }
      case 'social_posts': {
        const socialResult = await client.query(
          `SELECT COUNT(*)::int as count FROM social_posts WHERE author_id = $1`,
          [userId]
        );
        if (socialResult.rowCount && socialResult.rows[0].count >= condition.value) {
          earned = true;
        }
        break;
      }
      case 'level': {
        if (context.eventType === 'LEVEL_UP' && context.level !== undefined && context.level >= condition.value) {
          earned = true;
        }
        break;
      }
    }

    if (earned) {
      await client.query(
        `INSERT INTO user_badges(user_id, badge_id, context_json) VALUES($1, $2, $3)`,
        [userId, badge.id, JSON.stringify(context)]
      );
      await client.query(
        `UPDATE user_gamification SET total_xp = total_xp + $1 WHERE user_id = $2`,
        [badge.xp_reward, userId]
      );
      newBadges.push({
        id: badge.id,
        code: badge.code,
        name: badge.name,
        description: badge.description,
        icon: badge.icon,
        category: badge.category,
        rarity: badge.rarity,
        xp_reward: badge.xp_reward,
        condition_json: badge.condition_json,
      });
    }
  }

  return newBadges;
}

export async function getUserGamification(userId: string): Promise<{
  totalXP: number;
  level: number;
  xpToNext: number;
  currentStreak: number;
  longestStreak: number;
  badges: Badge[];
  recentXPLog: Array<{ event_type: string; xp_amount: number; created_at: string; metadata: object }>;
}> {
  const [gamificationResult, badgesResult, xpLogResult] = await Promise.all([
    pool.query(`SELECT * FROM user_gamification WHERE user_id = $1`, [userId]),
    pool.query(
      `SELECT b.*, ub.earned_at FROM badges b
       JOIN user_badges ub ON ub.badge_id = b.id
       WHERE ub.user_id = $1 ORDER BY ub.earned_at DESC`,
      [userId]
    ),
    pool.query(
      `SELECT event_type, xp_amount, created_at, metadata FROM xp_log
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [userId]
    ),
  ]);

  const gamification = gamificationResult.rows[0] || {
    total_xp: 0,
    current_level: 1,
    xp_to_next_level: 1000,
    current_streak: 0,
    longest_streak: 0,
  };

  return {
    totalXP: gamification.total_xp,
    level: gamification.current_level,
    xpToNext: gamification.xp_to_next_level,
    currentStreak: gamification.current_streak,
    longestStreak: gamification.longest_streak,
    badges: badgesResult.rows,
    recentXPLog: xpLogResult.rows,
  };
}

export async function getLeaderboard(type: 'global' | 'weekly' | 'subject', subjectId?: string, limit = 50): Promise<Array<{
  userId: string;
  name: string;
  avatarPath: string | null;
  totalXP: number;
  level: number;
  rank: number;
}>> {
  const params: any[] = [limit];

  if (type === 'subject' && subjectId) {
    params.unshift(subjectId);
    const query = `
      SELECT u.id as "userId", u.name, u.avatar_path as "avatarPath", ug.total_xp as "totalXP", ug.current_level as "level",
             RANK() OVER (ORDER BY ug.total_xp DESC) as rank
      FROM user_gamification ug
      JOIN users u ON u.id = ug.user_id
      WHERE u.id IN (
        SELECT DISTINCT student_id FROM submissions WHERE assignment_id IN (
          SELECT id FROM assignments WHERE subject_id = $1
        )
        UNION
        SELECT DISTINCT student_id FROM quiz_attempts WHERE quiz_id IN (
          SELECT id FROM quizzes WHERE subject_id = $1
        )
      )
      ORDER BY ug.total_xp DESC LIMIT $2
    `;
    const result = await pool.query(query, params);
    return result.rows;
  }

  if (type === 'weekly') {
    const query = `
      SELECT u.id as "userId", u.name, u.avatar_path as "avatarPath", ug.total_xp as "totalXP", ug.current_level as "level",
             RANK() OVER (ORDER BY weekly_xp DESC) as rank
      FROM (
        SELECT user_id, SUM(xp_amount) as weekly_xp
        FROM xp_log
        WHERE created_at >= NOW() - INTERVAL '7 days'
        GROUP BY user_id
      ) wxp
      JOIN user_gamification ug ON ug.user_id = wxp.user_id
      JOIN users u ON u.id = ug.user_id
      ORDER BY weekly_xp DESC LIMIT $1
    `;
    const result = await pool.query(query, params);
    return result.rows;
  }

  const query = `
    SELECT u.id as "userId", u.name, u.avatar_path as "avatarPath", ug.total_xp as "totalXP", ug.current_level as "level",
           RANK() OVER (ORDER BY ug.total_xp DESC) as rank
    FROM user_gamification ug
    JOIN users u ON u.id = ug.user_id
    WHERE ug.total_xp > 0
    ORDER BY ug.total_xp DESC LIMIT $1
  `;
  const result = await pool.query(query, params);
  return result.rows;
}