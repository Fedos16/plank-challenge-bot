import type { Challenge } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { challengeDayNumber, dateToDay, dayToDate, dayjs, todayDay, type DayStr } from '../lib/time';

export type FinishError = 'bad_end_date' | 'bad_weigh_in_date' | 'end_before_start';

function isValidDay(v: unknown): v is DayStr {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && dayjs.utc(v).isValid();
}

export interface FinishPlankResult {
  challenge: Challenge;
  endDate: DayStr;
  durationDays: number;
  cleaned: {
    submissions: number;
    sickDays: number;
    freezes: number;
    fines: number;
    reports: number;
  };
}

/**
 * Официально завершить челлендж по планке на указанную дату: проставляет durationDays и
 * finishedAt, закрывает набор, удаляет пропуски/сдачи/отчёты строго после даты финиша
 * и открывает участникам экран итогов.
 */
export async function finishPlankChallenge(
  ch: Challenge,
  rawEndDate?: unknown,
): Promise<FinishPlankResult | FinishError> {
  const startDay = dateToDay(ch.startDate);
  const endDate: DayStr =
    rawEndDate === undefined || rawEndDate === null || rawEndDate === ''
      ? todayDay(ch.timezone)
      : isValidDay(rawEndDate)
        ? rawEndDate
        : '';
  if (!endDate) return 'bad_end_date';

  const durationDays = challengeDayNumber(startDay, endDate);
  if (durationDays < 1) return 'end_before_start';

  const endDateObj = dayToDate(endDate);

  const [subs, sick, freezes, fines, reports, updated] = await prisma.$transaction([
    prisma.submission.deleteMany({ where: { challengeId: ch.id, day: { gt: endDateObj } } }),
    prisma.sickDay.deleteMany({ where: { challengeId: ch.id, day: { gt: endDateObj } } }),
    prisma.streakFreeze.deleteMany({ where: { challengeId: ch.id, day: { gt: endDateObj } } }),
    prisma.ledgerEntry.deleteMany({
      where: { challengeId: ch.id, type: { in: ['miss', 'fake'] }, day: { gt: endDateObj } },
    }),
    prisma.dailyReport.deleteMany({ where: { challengeId: ch.id, day: { gt: endDateObj } } }),
    prisma.challenge.update({
      where: { id: ch.id },
      data: {
        durationDays,
        joinOpen: false,
        finishedAt: new Date(),
      },
    }),
  ]);

  return {
    challenge: updated,
    endDate,
    durationDays,
    cleaned: {
      submissions: subs.count,
      sickDays: sick.count,
      freezes: freezes.count,
      fines: fines.count,
      reports: reports.count,
    },
  };
}

export interface FinishFitnessResult {
  challenge: Challenge;
  endDate: DayStr;
  weighInEndDate: DayStr;
  durationDays: number;
  removedWeeks: number;
}

/**
 * Официально завершить фитнес-челлендж: фиксирует последний день тренировок (durationDays),
 * крайний день финальных замеров (weighInEndDate), удаляет лишние закрытые недели после
 * даты финиша (тем самым возвращая списанные за них жизни), ставит finishedAt и открывает
 * участникам экран итогов.
 */
export async function finishFitnessChallenge(
  ch: Challenge,
  params: { endDate?: unknown; weighInEndDate?: unknown },
): Promise<FinishFitnessResult | FinishError> {
  const startDay = dateToDay(ch.startDate);
  const today = todayDay(ch.timezone);

  const endDate: DayStr =
    params.endDate === undefined || params.endDate === null || params.endDate === ''
      ? today
      : isValidDay(params.endDate)
        ? params.endDate
        : '';
  if (!endDate) return 'bad_end_date';

  const weighInEndDate: DayStr =
    params.weighInEndDate === undefined || params.weighInEndDate === null || params.weighInEndDate === ''
      ? endDate > today
        ? endDate
        : today
      : isValidDay(params.weighInEndDate)
        ? params.weighInEndDate
        : '';
  if (!weighInEndDate) return 'bad_weigh_in_date';
  if (weighInEndDate < endDate) return 'bad_weigh_in_date';

  const durationDays = challengeDayNumber(startDay, endDate);
  if (durationDays < 1) return 'end_before_start';

  const endDateObj = dayToDate(endDate);

  const [removed, updated] = await prisma.$transaction([
    prisma.weekResult.deleteMany({
      where: { challengeId: ch.id, weekStart: { gt: endDateObj } },
    }),
    prisma.challenge.update({
      where: { id: ch.id },
      data: {
        durationDays,
        weighInEndDate: dayToDate(weighInEndDate),
        joinOpen: false,
        finishedAt: new Date(),
      },
    }),
  ]);

  return {
    challenge: updated,
    endDate,
    weighInEndDate,
    durationDays,
    removedWeeks: removed.count,
  };
}

/** Снять отметку завершения: скрывает экран итогов, оставляя все данные на месте. */
export async function reopenChallenge(ch: Challenge): Promise<Challenge> {
  return prisma.challenge.update({
    where: { id: ch.id },
    data: { finishedAt: null },
  });
}
