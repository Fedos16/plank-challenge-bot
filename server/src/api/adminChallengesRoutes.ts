import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Challenge } from '@prisma/client';
import { adminPreHandler, authPreHandler } from './auth';
import { parseId } from './resolve';
import { prisma } from '../lib/prisma';
import { dateToDay, dayToDate, dayjs, todayDay } from '../lib/time';
import { can, challengeTimeline, getChallengeById } from '../services/challenge';
import { displayName } from '../services/users';
import { config } from '../lib/config';
import { progressForChallenge, recentEntriesForChallenge, type GoalType } from '../services/fitness/goals';
import { fitnessSettings } from '../services/fitness/overview';
import {
  evaluateClosedWeeks,
  forgiveWeek,
  getGameState,
  recalcWeek,
  reinstate,
  setOutOfCompetition,
  unforgiveWeek,
} from '../services/fitness/evaluation';
import { announceWeekResults, sendWeekSummaryNow } from '../services/fitness/fitnessReport';
import { earliestStartDay, startFitnessChallenge } from '../services/fitness/start';
import { finishFitnessChallenge, reopenChallenge } from '../services/finish';
import { listWorkouts, setWorkoutExcluded, setWorkoutForceCounted } from '../services/fitness/workouts';
import { listIngests } from '../services/ingestLog';

/**
 * Админка челленджей по :id. Планка по-прежнему живёт в /api/admin/challenge (она одна и
 * берётся из контекста запроса); здесь — всё, чего может быть несколько: фитнес-челленджи.
 */
export async function adminChallengesRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authPreHandler);
  app.addHook('preHandler', adminPreHandler);

  /** Челлендж по :id, который настраивается отсюда (сейчас — только фитнес). */
  async function requireFitness(rawId: unknown, reply: FastifyReply): Promise<Challenge | null> {
    const id = parseId(rawId, reply);
    if (id === null) return null;
    const ch = await getChallengeById(id);
    if (!ch) {
      reply.code(404).send({ error: 'challenge_not_found' });
      return null;
    }
    if (!can(ch, 'weeklyWorkouts')) {
      reply.code(400).send({ error: 'not_applicable' });
      return null;
    }
    return ch;
  }

  app.get('/', async () => {
    const challenges = await prisma.challenge.findMany({
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { participations: { where: { status: 'active' } } } } },
    });
    return {
      rows: challenges.map((ch) => ({
        id: ch.id,
        kind: ch.kind,
        title: ch.title,
        isActive: ch.isActive,
        participants: ch._count.participations,
        ...challengeTimeline(ch),
      })),
    };
  });

  app.post('/', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const data = parseSettings(body);
    if (typeof data === 'string') return reply.code(400).send({ error: data });
    const { title, startDate } = data;
    if (!title) return reply.code(400).send({ error: 'bad_title' });
    if (!startDate) return reply.code(400).send({ error: 'bad_start_date' });

    const stamp = dateToDay(startDate).replace(/-/g, '');
    const created = await prisma.challenge.create({
      data: {
        ...data,
        title,
        startDate,
        kind: 'fitness',
        key: `fitness-${stamp}-${randomBytes(2).toString('hex')}`,
      },
    });
    return serialize(created);
  });

  app.get('/:id', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    return serialize(ch);
  });

  app.patch('/:id', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    const data = parseSettings((req.body ?? {}) as Record<string, unknown>);
    if (typeof data === 'string') return reply.code(400).send({ error: data });
    return serialize(await prisma.challenge.update({ where: { id: ch.id }, data }));
  });

  // Официально завершить челлендж: фиксирует последний день тренировок и замеров, убирает
  // лишние недели после финиша (возвращая списанные жизни) и открывает участникам экран итогов
  app.post('/:id/finish', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    const body = (req.body ?? {}) as { endDate?: unknown; weighInEndDate?: unknown };
    const result = await finishFitnessChallenge(ch, body);
    if (typeof result === 'string') return reply.code(400).send({ error: result });
    return {
      ok: true,
      endDate: result.endDate,
      weighInEndDate: result.weighInEndDate,
      durationDays: result.durationDays,
      removedWeeks: result.removedWeeks,
      challenge: await serialize(result.challenge),
    };
  });

  // Снять отметку завершения: скрывает экран итогов, не трогая историю
  app.post('/:id/reopen', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    const updated = await reopenChallenge(ch);
    return { ok: true, challenge: await serialize(updated) };
  });

  app.get('/:id/participants', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    const participations = await prisma.participation.findMany({
      where: { challengeId: ch.id },
      include: { user: true, goal: true },
      orderBy: { joinedAt: 'asc' },
    });

    const rows = [];
    for (const p of participations) {
      const entries = p.goal ? await recentEntriesForChallenge(ch, p.userId) : [];
      const progress = p.goal ? progressForChallenge(ch, p.goal, entries) : null;
      const game = await getGameState(ch, p);
      rows.push({
        participationId: p.id,
        userId: p.userId,
        name: displayName(p.user),
        username: p.user.username,
        status: p.status,
        outOfCompetition: p.outOfCompetition,
        joinedAt: p.joinedAt.toISOString(),
        goalType: (p.goal?.goalType as GoalType | undefined) ?? null,
        // админ видит цифры: он ведёт челлендж и сверяет стартовые замеры
        progress,
        lives: game.lives,
        week: game.currentWeek ? { done: game.currentWeek.done, required: game.currentWeek.required } : null,
        totalCounted: game.totalCounted,
      });
    }
    return { rows };
  });

  // ---- Недели и жизни ----
  // Итоги по неделям, от свежих к старым; внутри — все участники с их состоянием жизней
  app.get('/:id/weeks', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    const participations = await prisma.participation.findMany({
      where: { challengeId: ch.id },
      include: { user: true },
    });

    const byWeek = new Map<number, unknown[]>();
    for (const p of participations) {
      const game = await getGameState(ch, p);
      for (const w of game.history) {
        const rows = byWeek.get(w.weekNumber) ?? [];
        rows.push({ ...w, participationId: p.id, name: displayName(p.user) });
        byWeek.set(w.weekNumber, rows);
      }
    }
    return {
      weeks: [...byWeek.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([weekNumber, rows]) => ({ weekNumber, rows })),
    };
  });

  for (const action of ['forgive', 'unforgive', 'recalc'] as const) {
    app.post(`/:id/weeks/:weekId/${action}`, async (req, reply) => {
      const params = req.params as { id: string; weekId: string };
      const ch = await requireFitness(params.id, reply);
      if (!ch) return;
      const weekId = parseId(params.weekId, reply, 'bad_week_id');
      if (weekId === null) return;

      const note = ((req.body ?? {}) as { note?: unknown }).note;
      const result =
        action === 'forgive'
          ? await forgiveWeek(ch, weekId, typeof note === 'string' && note.trim() ? note.trim().slice(0, 200) : null)
          : action === 'unforgive'
            ? await unforgiveWeek(ch, weekId)
            : await recalcWeek(ch, weekId);
      if (typeof result === 'string') return reply.code(404).send({ error: result });
      return { ok: true, passed: result.passed, done: result.done, required: result.required };
    });
  }

  // Вернуть выбывшего: прощает неделю выбывания и все провалы после неё
  app.post('/:id/participants/:pid/reinstate', async (req, reply) => {
    const params = req.params as { id: string; pid: string };
    const ch = await requireFitness(params.id, reply);
    if (!ch) return;
    const pid = parseId(params.pid, reply, 'bad_participation_id');
    if (pid === null) return;
    const result = await reinstate(ch, pid);
    if (typeof result === 'string') return reply.code(404).send({ error: result });
    return { ok: true, ...result };
  });

  // Вне зачёта: всё видно, но итогов недель и жизней нет (см. setOutOfCompetition)
  app.post('/:id/participants/:pid/competition', async (req, reply) => {
    const params = req.params as { id: string; pid: string };
    const ch = await requireFitness(params.id, reply);
    if (!ch) return;
    const pid = parseId(params.pid, reply, 'bad_participation_id');
    if (pid === null) return;
    const value = ((req.body ?? {}) as { outOfCompetition?: unknown }).outOfCompetition;
    if (typeof value !== 'boolean') return reply.code(400).send({ error: 'bad_out_of_competition' });
    const result = await setOutOfCompetition(ch, pid, value);
    if (result === 'competition_locked') return reply.code(400).send({ error: result });
    if (typeof result === 'string') return reply.code(404).send({ error: result });
    return { ok: true };
  });

  // Тренировки участника для модерации
  app.get('/:id/participants/:pid/workouts', async (req, reply) => {
    const params = req.params as { id: string; pid: string };
    const ch = await requireFitness(params.id, reply);
    if (!ch) return;
    const pid = parseId(params.pid, reply, 'bad_participation_id');
    if (pid === null) return;
    const p = await prisma.participation.findFirst({ where: { id: pid, challengeId: ch.id } });
    if (!p) return reply.code(404).send({ error: 'participant_not_found' });
    return { workouts: await listWorkouts(ch, p.userId) };
  });

  // Последние выгрузки с телефона участника: что приёмник получил и что из этого сохранил
  app.get('/:id/participants/:pid/syncs', async (req, reply) => {
    const params = req.params as { id: string; pid: string };
    const ch = await requireFitness(params.id, reply);
    if (!ch) return;
    const pid = parseId(params.pid, reply, 'bad_participation_id');
    if (pid === null) return;
    const p = await prisma.participation.findFirst({ where: { id: pid, challengeId: ch.id } });
    if (!p) return reply.code(404).send({ error: 'participant_not_found' });
    return { syncs: await listIngests(p.userId) };
  });

  // Снять тренировку с зачёта, вернуть её или засчитать вручную. Закрытую неделю это само
  // не меняет — нужен «пересчитать»
  app.patch('/:id/workouts/:wid', async (req, reply) => {
    const params = req.params as { id: string; wid: string };
    const ch = await requireFitness(params.id, reply);
    if (!ch) return;
    const wid = parseId(params.wid, reply, 'bad_workout_id');
    if (wid === null) return;
    const body = (req.body ?? {}) as { excluded?: unknown; forceCounted?: unknown; note?: unknown };
    // ровно одно действие за запрос: снять с зачёта либо засчитать вручную
    const hasExcluded = typeof body.excluded === 'boolean';
    const hasForced = typeof body.forceCounted === 'boolean';
    if (hasExcluded === hasForced) return reply.code(400).send({ error: 'bad_request' });

    // чужую тренировку трогать нельзя: только тех, кто состоит в этом челлендже
    const workout = await prisma.workout.findUnique({ where: { id: wid } });
    const member = workout
      ? await prisma.participation.findFirst({ where: { challengeId: ch.id, userId: workout.userId } })
      : null;
    if (!workout || !member) return reply.code(404).send({ error: 'workout_not_found' });

    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 200) : null;
    if (hasExcluded) await setWorkoutExcluded(wid, workout.userId, body.excluded as boolean, note);
    else await setWorkoutForceCounted(wid, workout.userId, body.forceCounted as boolean, note);
    return { ok: true };
  });

  // «Старт»: челлендж начинается в выбранный день (по умолчанию сегодня), всё до него — пробный
  // период (см. startFitnessChallenge)
  app.post('/:id/start', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    const day = ((req.body ?? {}) as { startDate?: unknown }).startDate;
    if (day !== undefined && (typeof day !== 'string' || !isDay(day))) {
      return reply.code(400).send({ error: 'bad_start_date' });
    }
    const res = await startFitnessChallenge(ch, day);
    if (typeof res === 'string') return reply.code(400).send({ error: res });
    const updated = await prisma.challenge.findUniqueOrThrow({ where: { id: ch.id } });
    return { ...res, challenge: await serialize(updated) };
  });

  // Подвести итоги сейчас, не дожидаясь планировщика. asOf — только вне прода: «как будто сейчас
  // такая-то дата», чтобы проверить закрытие недели, не ожидая её конца.
  app.post('/:id/evaluate', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    const asOf = ((req.body ?? {}) as { asOf?: unknown }).asOf;
    let now = new Date();
    if (typeof asOf === 'string' && config.nodeEnv !== 'production') {
      now = new Date(asOf);
      if (Number.isNaN(now.getTime())) return reply.code(400).send({ error: 'bad_as_of' });
    }
    const created = await evaluateClosedWeeks(ch, { now });
    const told = await announceWeekResults(ch, created, now);
    return { ok: true, created: created.length, ...told };
  });

  // Сводка в чат прямо сейчас: как идёт текущая неделя (после конца челленджа — последний итог)
  app.post('/:id/week-summary', async (req, reply) => {
    const ch = await requireFitness((req.params as { id: string }).id, reply);
    if (!ch) return;
    try {
      const res = await sendWeekSummaryNow(ch);
      if ('error' in res) return reply.code(400).send(res);
      return { ok: true };
    } catch (err) {
      req.log.warn({ err }, 'сводка недели не отправлена');
      return reply.code(502).send({ error: 'send_failed' });
    }
  });
}

type SettingsError =
  | 'bad_title'
  | 'bad_start_date'
  | 'bad_duration'
  | 'bad_weekly_workouts'
  | 'bad_lives'
  | 'bad_min_workout'
  | 'bad_max_per_day'
  | 'bad_week_close_time'
  | 'bad_chat_id'
  | 'bad_chat_thread_id';

/** Целое в диапазоне; вне диапазона — ошибка, а не молчаливая обрезка: админ должен это увидеть. */
function intIn(v: unknown, min: number, max: number): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Простые значения без Prisma-операций: такой объект годится и для create, и для update. */
interface SettingsPatch {
  title?: string;
  description?: string;
  rulesText?: string;
  timezone?: string;
  isActive?: boolean;
  joinOpen?: boolean;
  startDate?: Date;
  durationDays?: number | null;
  weeklyWorkouts?: number;
  lives?: number;
  minWorkoutMin?: number;
  maxWorkoutsPerDay?: number;
  weekCloseTime?: string;
  chatId?: bigint | null;
  chatThreadId?: number | null;
}

/** Разбирает только присланные поля: годится и для создания, и для частичной правки. */
function parseSettings(body: Record<string, unknown>): SettingsPatch | SettingsError {
  const data: SettingsPatch = {};

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 120) return 'bad_title';
    data.title = body.title.trim();
  }
  for (const f of ['description', 'rulesText', 'timezone'] as const) {
    if (typeof body[f] === 'string') data[f] = body[f] as string;
  }
  if (typeof body.isActive === 'boolean') data.isActive = body.isActive;
  if (typeof body.joinOpen === 'boolean') data.joinOpen = body.joinOpen;

  if (body.startDate !== undefined) {
    const day = body.startDate;
    if (typeof day !== 'string' || !isDay(day)) return 'bad_start_date';
    data.startDate = dayToDate(day);
  }

  // пустая длительность — бессрочный челлендж
  if (body.durationDays !== undefined) {
    if (body.durationDays === null || body.durationDays === '') {
      data.durationDays = null;
    } else {
      const days = intIn(body.durationDays, 1, 3650);
      if (days === null) return 'bad_duration';
      data.durationDays = days;
    }
  }

  const ranges = [
    // норма выше семи недостижима при одной засчитываемой тренировке в день
    ['weeklyWorkouts', 1, 7, 'bad_weekly_workouts'],
    ['lives', 1, 9, 'bad_lives'],
    ['minWorkoutMin', 1, 300, 'bad_min_workout'],
    ['maxWorkoutsPerDay', 1, 3, 'bad_max_per_day'],
  ] as const;
  for (const [field, min, max, error] of ranges) {
    if (body[field] === undefined) continue;
    const n = intIn(body[field], min, max);
    if (n === null) return error;
    data[field] = n;
  }

  if (body.weekCloseTime !== undefined) {
    if (typeof body.weekCloseTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.weekCloseTime)) {
      return 'bad_week_close_time';
    }
    data.weekCloseTime = body.weekCloseTime;
  }

  if (body.chatId === null || body.chatId === '') {
    data.chatId = null;
  } else if (body.chatId !== undefined) {
    try {
      data.chatId = BigInt(String(body.chatId));
    } catch {
      return 'bad_chat_id';
    }
  }

  // топик в группе с темами; пусто — общий чат
  if (body.chatThreadId === null || body.chatThreadId === '') {
    data.chatThreadId = null;
  } else if (body.chatThreadId !== undefined) {
    const topic = intIn(body.chatThreadId, 1, 2 ** 31 - 1);
    if (topic === null) return 'bad_chat_thread_id';
    data.chatThreadId = topic;
  }

  return data;
}

/** Строка YYYY-MM-DD с существующей датой: строгий разбор, иначе 31.09 молча станет 01.10. */
function isDay(s: string): boolean {
  return dayjs.utc(s, 'YYYY-MM-DD', true).isValid();
}

async function serialize(ch: Challenge) {
  // «Старт» доступен, пока не подведено ни одной недели: потом сдвиг старта переписал бы итоги
  const closedWeeks = await prisma.weekResult.count({ where: { challengeId: ch.id } });
  return {
    canStart: closedWeeks === 0 && challengeTimeline(ch).phase !== 'finished',
    earliestStartDate: earliestStartDay(todayDay(ch.timezone)),
    id: ch.id,
    key: ch.key,
    kind: ch.kind,
    title: ch.title,
    description: ch.description,
    rulesText: ch.rulesText,
    isActive: ch.isActive,
    joinOpen: ch.joinOpen,
    timezone: ch.timezone,
    durationDays: ch.durationDays,
    weighInEndDate: ch.weighInEndDate ? dateToDay(ch.weighInEndDate) : null,
    chatId: ch.chatId ? ch.chatId.toString() : null,
    chatThreadId: ch.chatThreadId,
    ...challengeTimeline(ch),
    ...fitnessSettings(ch),
  };
}
