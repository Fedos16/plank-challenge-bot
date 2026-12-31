import type { Challenge, Participation, User } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { dateToDay } from '../lib/time';
import { challengeTimeline, plankEffectiveDay, type ChallengePhase } from './challenge';
import { getParticipationStreaks } from './streaks';
import { getParticipantDayState } from './dayStatus';
import { getParticipantFines } from './bank';
import { getFreezeState } from './freezes';
import { displayName } from './users';

export interface ProfileDTO {
  user: {
    name: string;
    username: string | null;
    photoUrl: string | null;
  };
  isAdmin: boolean;
  challenge: {
    id: number;
    title: string;
    dayNumber: number;
    daysTotal: number | null;
    startDate: string;
    endDate: string | null;
    phase: ChallengePhase;
    finalized: boolean;
  };
  todayState: string;
  streak: { current: number; max: number };
  totals: {
    done: number;
    late: number;
    missed: number; // дней со штрафом (miss + fake)
    sick: number;
    finesTotal: number;
  };
  freezes: {
    enabled: boolean;
    available: number; // доступно сейчас
    used: number; // использовано за всё время
    earned: number; // заработано за всё время
    max: number; // лимит на руках
    everyDays: number; // за сколько дней подряд даётся заморозка
    daysToNext: number | null; // сколько дней подряд до следующей
    canUse: boolean; // есть что потратить и есть на какой день
  };
}

export async function getProfile(
  challenge: Challenge,
  participation: Participation,
  user: User,
): Promise<ProfileDTO> {
  const timeline = challengeTimeline(challenge);
  const effectiveDay = plankEffectiveDay(challenge);
  const [streaks, todayState, doneCount, lateCount, sickCount, finesTotal, fineDays, freezes] =
    await Promise.all([
      getParticipationStreaks(challenge, participation),
      getParticipantDayState(challenge, participation.id, effectiveDay),
      prisma.submission.count({ where: { participationId: participation.id, status: 'counted' } }),
      prisma.submission.count({ where: { participationId: participation.id, status: 'late' } }),
      prisma.sickDay.count({ where: { participationId: participation.id, status: 'valid' } }),
      getParticipantFines(participation.id),
      prisma.ledgerEntry.count({
        where: { participationId: participation.id, type: { in: ['miss', 'fake'] } },
      }),
      getFreezeState(challenge, participation),
    ]);

  return {
    user: {
      name: displayName(user),
      username: user.username,
      photoUrl: user.photoUrl,
    },
    isAdmin: user.isAdmin,
    challenge: {
      id: challenge.id,
      title: challenge.title,
      dayNumber: timeline.dayNumber,
      daysTotal: timeline.daysTotal,
      startDate: dateToDay(challenge.startDate),
      endDate: timeline.endDate,
      phase: timeline.phase,
      finalized: timeline.finalized,
    },
    todayState,
    streak: streaks,
    totals: {
      done: doneCount,
      late: lateCount,
      missed: fineDays,
      sick: sickCount,
      finesTotal,
    },
    freezes: {
      enabled: freezes.enabled,
      available: freezes.available,
      used: freezes.used,
      earned: freezes.earned,
      max: freezes.max,
      everyDays: freezes.everyDays,
      daysToNext: freezes.daysToNext,
      canUse: timeline.phase !== 'finished' && freezes.available > 0,
    },
  };
}
