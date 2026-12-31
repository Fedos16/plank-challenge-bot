import type { Challenge, Workout } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { dateToDay, todayDay, type DayStr } from '../../lib/time';
import { WEEK_DAYS, weekRange } from '../../lib/weeks';
import { challengeEndDay, challengeTimeline, type ChallengePhase } from '../challenge';
import { displayName } from '../users';
import { countInWindow } from './counting';
import { livesOf } from './evaluation';
import {
  FINAL_WEIGHIN_COUNT,
  finalWeighInEndDay,
  progressForChallenge,
  recentEntriesForChallenge,
  type GoalType,
  type MuscleUnit,
} from './goals';
import { loadWorkouts, rulesOf, windowInstants } from './workouts';

export type FitnessFinisherGroup = 'finisher' | 'out_of_competition' | 'eliminated';

export interface FitnessSummaryWeek {
  weekNumber: number;
  start: DayStr;
  end: DayStr;
  passed: number;
  inGame: number;
  pct: number;
}

export interface FitnessSummaryParticipant {
  participationId: number;
  userId: number;
  name: string;
  username: string | null;
  photoUrl: string | null;
  isMe: boolean;
  group: FitnessFinisherGroup;
  livesLeft: number;
  livesTotal: number;
  eliminated: boolean;
  eliminatedAtWeekNumber: number | null;
  weeksPassed: number;
  weeksTotal: number;
  totalWorkouts: number;
  totalMinutes: number;
  totalKcal: number;
  goalType: GoalType | null;
  progressPercent: number | null;
  weighInsUsed: number;
  /** Цифры видны самому участнику или тем, кто открыл их в анкете. */
  body: {
    unit: MuscleUnit;
    start: number;
    current: number;
    target: number;
    delta: number;
  } | null;
}

export interface FitnessFinalSummaryDTO {
  challenge: {
    id: number;
    title: string;
    startDate: DayStr;
    endDate: DayStr;
    weighInEndDate: DayStr | null;
    daysTotal: number;
    weeksTotal: number;
    phase: ChallengePhase;
  };
  totals: {
    finishers: number;
    inCompetition: number;
    outOfCompetition: number;
    reachedGoal: number;
    avgProgressPct: number | null;
    totalWorkouts: number;
    totalMinutes: number;
    totalKcal: number;
    finalWeighInCount: number;
  };
  participants: FitnessSummaryParticipant[];
  weeks: FitnessSummaryWeek[];
}

function kcalOfSessions(workouts: Workout[], workoutIds: Set<number>): number {
  let sum = 0;
  for (const w of workouts) {
    if (workoutIds.has(w.id) && w.kcal) sum += w.kcal;
  }
  return sum;
}

/**
 * Итоги завершённого фитнес-челленджа: кто дошёл до финиша, прогресс по целям (среднее по
 * 3 последним замерам до конца окна взвешивания), тренировки строго в [startDate..endDate],
 * динамика по неделям и рекорды команды.
 */
export async function getFitnessFinalSummary(
  ch: Challenge,
  viewerUserId: number,
): Promise<FitnessFinalSummaryDTO> {
  const timeline = challengeTimeline(ch);
  const startDate = timeline.startDate;
  const endDate = challengeEndDay(ch) ?? todayDay(ch.timezone);
  const weighInEndDate = finalWeighInEndDay(ch);
  const daysTotal = timeline.daysTotal ?? Math.max(timeline.dayNumber, 1);
  const weeksTotal = Math.ceil(daysTotal / WEEK_DAYS);

  const [participations, allWeekResults] = await Promise.all([
    prisma.participation.findMany({
      where: { challengeId: ch.id, status: 'active' },
      include: { user: { include: { bodyProfile: true } }, goal: true },
      orderBy: { joinedAt: 'asc' },
    }),
    prisma.weekResult.findMany({
      where: { challengeId: ch.id },
      orderBy: { weekIndex: 'asc' },
    }),
  ]);

  const resultsByPart = new Map<number, typeof allWeekResults>();
  for (const r of allWeekResults) {
    let list = resultsByPart.get(r.participationId);
    if (!list) {
      list = [];
      resultsByPart.set(r.participationId, list);
    }
    list.push(r);
  }

  const period = { start: startDate, end: endDate };
  const { from, to } = windowInstants(period, ch.timezone);
  const rules = rulesOf(ch);

  const rows: FitnessSummaryParticipant[] = [];
  const weekStats = new Map<number, { passed: number; inGame: number }>();

  for (const p of participations) {
    const partResults = resultsByPart.get(p.id) ?? [];
    const lives = livesOf(ch, partResults);

    // Собираем статистику закрытых недель (только для тех, кто в зачёте и ещё в игре).
    if (!p.outOfCompetition) {
      const lifeByWeek = new Map(lives.weeks.map((w) => [w.weekIndex, w]));
      for (const r of partResults) {
        const lw = lifeByWeek.get(r.weekIndex);
        if (lw?.outOfGame) continue;
        const st = weekStats.get(r.weekIndex) ?? { passed: 0, inGame: 0 };
        st.inGame += 1;
        if (r.passed || r.forgiven) st.passed += 1;
        weekStats.set(r.weekIndex, st);
      }
    }

    const workouts = await loadWorkouts(p.userId, from, to);
    const { done, counted } = countInWindow(workouts, rules, period);
    const countedIds = new Set(counted.flatMap((s) => s.workoutIds));
    const totalMinutes = Math.round(counted.reduce((acc, s) => acc + s.durationSec, 0) / 60);
    const totalKcal = kcalOfSessions(workouts, countedIds);

    const entries = p.goal ? await recentEntriesForChallenge(ch, p.userId) : [];
    const progress = p.goal ? progressForChallenge(ch, p.goal, entries) : null;

    const isMe = p.userId === viewerUserId;
    const open = isMe || p.user.bodyProfile?.shareBody === true;
    const body =
      open &&
      progress?.metric &&
      progress.unit &&
      progress.start !== null &&
      progress.current !== null &&
      progress.target !== null
        ? {
            unit: progress.unit,
            start: progress.start,
            current: progress.current,
            target: progress.target,
            delta: Math.round((progress.current - progress.start) * 10) / 10,
          }
        : null;

    const group: FitnessFinisherGroup = p.outOfCompetition
      ? 'out_of_competition'
      : lives.eliminated
        ? 'eliminated'
        : 'finisher';

    const weeksPassed = partResults.filter((r) => r.passed || r.forgiven).length;

    rows.push({
      participationId: p.id,
      userId: p.userId,
      name: displayName(p.user),
      username: p.user.username,
      photoUrl: p.user.photoUrl,
      isMe,
      group,
      livesLeft: lives.left,
      livesTotal: lives.total,
      eliminated: lives.eliminated,
      eliminatedAtWeekNumber: lives.eliminatedAtWeek === null ? null : lives.eliminatedAtWeek + 1,
      weeksPassed,
      weeksTotal,
      totalWorkouts: done,
      totalMinutes,
      totalKcal,
      goalType: (p.goal?.goalType as GoalType | undefined) ?? null,
      progressPercent: progress?.percent ?? null,
      weighInsUsed: progress?.weighInsUsed ?? 0,
      body,
    });
  }

  const groupRank: Record<FitnessFinisherGroup, number> = {
    finisher: 0,
    out_of_competition: 1,
    eliminated: 2,
  };
  rows.sort((a, b) => {
    const gr = groupRank[a.group] - groupRank[b.group];
    if (gr !== 0) return gr;
    if (a.group === 'finisher') {
      return (
        (b.progressPercent ?? -1) - (a.progressPercent ?? -1) ||
        b.livesLeft - a.livesLeft ||
        b.totalWorkouts - a.totalWorkouts ||
        a.name.localeCompare(b.name, 'ru')
      );
    }
    if (a.group === 'eliminated') {
      return (
        (b.eliminatedAtWeekNumber ?? 0) - (a.eliminatedAtWeekNumber ?? 0) ||
        b.totalWorkouts - a.totalWorkouts ||
        a.name.localeCompare(b.name, 'ru')
      );
    }
    return (b.progressPercent ?? -1) - (a.progressPercent ?? -1) || a.name.localeCompare(b.name, 'ru');
  });

  const finishers = rows.filter((r) => r.group === 'finisher');
  const inCompetition = rows.filter((r) => r.group !== 'out_of_competition').length;
  const outOfCompetition = rows.filter((r) => r.group === 'out_of_competition').length;
  const finishersWithPct = finishers.filter((r) => r.progressPercent !== null);
  const avgProgressPct = finishersWithPct.length
    ? Math.round(finishersWithPct.reduce((acc, r) => acc + (r.progressPercent ?? 0), 0) / finishersWithPct.length)
    : null;
  const reachedGoal = finishers.filter((r) => (r.progressPercent ?? 0) >= 100).length;

  const weeks: FitnessSummaryWeek[] = [];
  for (let i = 0; i < weeksTotal; i++) {
    const w = weekRange(startDate, i, endDate);
    if (!w) break;
    const st = weekStats.get(i) ?? { passed: 0, inGame: 0 };
    weeks.push({
      weekNumber: i + 1,
      start: w.start,
      end: w.end,
      passed: st.passed,
      inGame: st.inGame,
      pct: st.inGame > 0 ? Math.round((st.passed / st.inGame) * 100) : 0,
    });
  }

  return {
    challenge: {
      id: ch.id,
      title: ch.title,
      startDate,
      endDate,
      weighInEndDate,
      daysTotal,
      weeksTotal,
      phase: timeline.phase,
    },
    totals: {
      finishers: finishers.length,
      inCompetition,
      outOfCompetition,
      reachedGoal,
      avgProgressPct,
      totalWorkouts: rows.reduce((acc, r) => acc + r.totalWorkouts, 0),
      totalMinutes: rows.reduce((acc, r) => acc + r.totalMinutes, 0),
      totalKcal: rows.reduce((acc, r) => acc + r.totalKcal, 0),
      finalWeighInCount: FINAL_WEIGHIN_COUNT,
    },
    participants: rows,
    weeks,
  };
}
