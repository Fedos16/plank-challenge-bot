import type { Challenge } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { dateToDay, dayRange, dayToDate, type DayStr } from '../lib/time';
import { getBank } from './bank';
import { challengeTimeline, plankEffectiveDay, type ChallengePhase } from './challenge';
import { computeStreaks } from './streaks';
import { displayName } from './users';

export interface PlankSummaryMonth {
  /** YYYY-MM */
  month: string;
  done: number;
  possible: number;
  pct: number;
}

export interface PlankSummaryParticipant {
  participationId: number;
  userId: number;
  name: string;
  username: string | null;
  photoUrl: string | null;
  isMe: boolean;
  doneCount: number;
  daysTotal: number;
  completionPct: number;
  totalMinutes: number;
  maxStreak: number;
  finalStreak: number;
  sickCount: number;
  freezesUsed: number;
  missedCount: number;
  finesTotal: number;
  paidTotal: number;
  debt: number;
}

export interface PlankSummaryDTO {
  challenge: {
    id: number;
    title: string;
    startDate: DayStr;
    endDate: DayStr;
    daysTotal: number;
    phase: ChallengePhase;
  };
  totals: {
    finishers: number;
    totalPlanks: number;
    finishersPlanks: number;
    totalMinutes: number;
    perfectDays: number;
    teamCompletionPct: number;
    bank: number;
    totalFines: number;
    totalPaid: number;
    totalDebt: number;
  };
  participants: PlankSummaryParticipant[];
  months: PlankSummaryMonth[];
}

/**
 * Итоги челленджа по планке: командная сводка, достижения каждого дошедшего до финиша
 * участника и динамика по месяцам. Все показатели считаются в окне [startDate..endDate].
 */
export async function getPlankSummary(
  challenge: Challenge,
  viewerUserId: number,
): Promise<PlankSummaryDTO> {
  const timeline = challengeTimeline(challenge);
  const startDate = timeline.startDate;
  const endDate = timeline.endDate ?? plankEffectiveDay(challenge);
  const allDays = dayRange(startDate, endDate);
  const daysTotal = Math.max(allDays.length, 1);
  const endDateObj = dayToDate(endDate);

  const [participations, allSubmissions, sickDays, freezes, ledger, bank] = await Promise.all([
    prisma.participation.findMany({
      where: { challengeId: challenge.id },
      include: { user: true },
      orderBy: { joinedAt: 'asc' },
    }),
    prisma.submission.findMany({
      where: {
        challengeId: challenge.id,
        status: 'counted',
        day: { lte: endDateObj },
      },
      select: { participationId: true, day: true, videoDuration: true },
    }),
    prisma.sickDay.findMany({
      where: {
        challengeId: challenge.id,
        status: 'valid',
        day: { lte: endDateObj },
      },
      select: { participationId: true, day: true },
    }),
    prisma.streakFreeze.findMany({
      where: {
        challengeId: challenge.id,
        day: { lte: endDateObj },
      },
      select: { participationId: true, day: true },
    }),
    prisma.ledgerEntry.findMany({
      where: {
        challengeId: challenge.id,
        OR: [{ day: null }, { day: { lte: endDateObj } }],
      },
      select: { participationId: true, type: true, amount: true },
    }),
    getBank(challenge.id),
  ]);

  const active = participations.filter((p) => p.status === 'active');
  const activeIds = new Set(active.map((p) => p.id));

  const doneByPart = new Map<number, Set<DayStr>>();
  const secByPart = new Map<number, number>();
  const doneCountByDay = new Map<DayStr, number>();
  let totalPlanks = 0;
  let totalSecAll = 0;

  for (const s of allSubmissions) {
    const day = dateToDay(s.day);
    const sec = s.videoDuration && s.videoDuration > 0 ? s.videoDuration : challenge.minDurationSec;
    totalPlanks += 1;
    totalSecAll += sec;

    if (!activeIds.has(s.participationId)) continue;
    let set = doneByPart.get(s.participationId);
    if (!set) {
      set = new Set<DayStr>();
      doneByPart.set(s.participationId, set);
    }
    set.add(day);
    secByPart.set(s.participationId, (secByPart.get(s.participationId) ?? 0) + sec);
    doneCountByDay.set(day, (doneCountByDay.get(day) ?? 0) + 1);
  }

  const sickByPart = new Map<number, Set<DayStr>>();
  for (const sd of sickDays) {
    let set = sickByPart.get(sd.participationId);
    if (!set) {
      set = new Set<DayStr>();
      sickByPart.set(sd.participationId, set);
    }
    set.add(dateToDay(sd.day));
  }

  const frozenByPart = new Map<number, Set<DayStr>>();
  for (const f of freezes) {
    let set = frozenByPart.get(f.participationId);
    if (!set) {
      set = new Set<DayStr>();
      frozenByPart.set(f.participationId, set);
    }
    set.add(dateToDay(f.day));
  }

  const finesByPart = new Map<number, number>();
  const missCountByPart = new Map<number, number>();
  const paidByPart = new Map<number, number>();
  for (const e of ledger) {
    if (e.participationId == null) continue;
    if (e.type === 'miss' || e.type === 'fake') {
      finesByPart.set(e.participationId, (finesByPart.get(e.participationId) ?? 0) + e.amount);
      missCountByPart.set(e.participationId, (missCountByPart.get(e.participationId) ?? 0) + 1);
    } else if (e.type === 'payment') {
      paidByPart.set(e.participationId, (paidByPart.get(e.participationId) ?? 0) + e.amount);
    }
  }

  // При расчёте серий за завершённый период передаём sentinel today = '' чтобы последний день
  // не считался «незакрытым сегодняшним», а оценивался как финальный.
  const streakToday = timeline.phase === 'finished' ? '' : endDate;

  const rows: PlankSummaryParticipant[] = active.map((p) => {
    const doneSet = doneByPart.get(p.id) ?? new Set<DayStr>();
    const sickSet = sickByPart.get(p.id) ?? new Set<DayStr>();
    const frozenSet = frozenByPart.get(p.id) ?? new Set<DayStr>();

    const streaks = computeStreaks(
      doneSet,
      sickSet,
      startDate,
      endDate,
      challenge.freezeStreakOnSick,
      streakToday,
      frozenSet,
    );

    const doneCount = doneSet.size;
    const finesTotal = finesByPart.get(p.id) ?? 0;
    const paidTotal = paidByPart.get(p.id) ?? 0;

    return {
      participationId: p.id,
      userId: p.userId,
      name: displayName(p.user),
      username: p.user.username,
      photoUrl: p.user.photoUrl,
      isMe: p.userId === viewerUserId,
      doneCount,
      daysTotal,
      completionPct: Math.round((doneCount / daysTotal) * 100),
      totalMinutes: Math.round((secByPart.get(p.id) ?? 0) / 60),
      maxStreak: streaks.max,
      finalStreak: streaks.current,
      sickCount: sickSet.size,
      freezesUsed: frozenSet.size,
      missedCount: missCountByPart.get(p.id) ?? 0,
      finesTotal,
      paidTotal,
      debt: finesTotal - paidTotal,
    };
  });

  rows.sort(
    (a, b) =>
      b.doneCount - a.doneCount ||
      b.maxStreak - a.maxStreak ||
      a.missedCount - b.missedCount ||
      a.name.localeCompare(b.name, 'ru'),
  );

  // Идеальные дни — когда планку сделали все дошедшие до финиша участники.
  const finishers = active.length;
  let perfectDays = 0;
  if (finishers > 0) {
    for (const day of allDays) {
      if ((doneCountByDay.get(day) ?? 0) >= finishers) perfectDays += 1;
    }
  }

  // Динамика по месяцам для команды финишёров.
  const monthBuckets = new Map<string, { days: number; done: number }>();
  for (const day of allDays) {
    const m = day.slice(0, 7);
    let b = monthBuckets.get(m);
    if (!b) {
      b = { days: 0, done: 0 };
      monthBuckets.set(m, b);
    }
    b.days += 1;
    b.done += doneCountByDay.get(day) ?? 0;
  }
  const months: PlankSummaryMonth[] = [...monthBuckets.entries()].map(([month, b]) => {
    const possible = b.days * finishers;
    return {
      month,
      done: b.done,
      possible,
      pct: possible > 0 ? Math.round((b.done / possible) * 100) : 0,
    };
  });

  const finishersPlanks = rows.reduce((acc, r) => acc + r.doneCount, 0);
  const possibleTotal = daysTotal * finishers;
  const teamCompletionPct = possibleTotal > 0 ? Math.round((finishersPlanks / possibleTotal) * 100) : 0;

  let totalFines = 0;
  let totalPaid = 0;
  for (const p of participations) {
    totalFines += finesByPart.get(p.id) ?? 0;
    totalPaid += paidByPart.get(p.id) ?? 0;
  }

  return {
    challenge: {
      id: challenge.id,
      title: challenge.title,
      startDate,
      endDate,
      daysTotal,
      phase: timeline.phase,
    },
    totals: {
      finishers,
      totalPlanks,
      finishersPlanks,
      totalMinutes: Math.round(totalSecAll / 60),
      perfectDays,
      teamCompletionPct,
      bank,
      totalFines,
      totalPaid,
      totalDebt: totalFines - totalPaid,
    },
    participants: rows,
    months,
  };
}
