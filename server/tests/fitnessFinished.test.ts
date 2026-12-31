import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Challenge, ParticipantGoal, WeightEntry } from '@prisma/client';
import { finalMetric, finalWeighInEndDay, progressForChallenge } from '../src/services/fitness/goals';

function fakeFitness(overrides: Partial<Challenge> = {}): Challenge {
  return {
    id: 3,
    key: 'fitness-test',
    kind: 'fitness',
    title: 'Storm Fat fight 3.0',
    description: '',
    rulesText: '',
    isActive: true,
    timezone: 'Europe/Moscow',
    startDate: new Date('2026-09-28T00:00:00.000Z'),
    dailyDeadline: '23:59',
    sickDeadline: '14:00',
    minDurationSec: 60,
    fineAmount: 500,
    fakeFineMultiplier: 2,
    chatId: null,
    chatThreadId: null,
    summaryChatId: null,
    summaryMessageId: null,
    freezeStreakOnSick: true,
    freezeEveryDays: 30,
    maxFreezes: 3,
    reportTime: '10:00',
    reminderTime: '21:00',
    dmReminders: true,
    lastChanceTime: '23:30',
    durationDays: 91,
    weighInEndDate: new Date('2026-12-31T00:00:00.000Z'),
    finishedAt: new Date('2026-12-31T15:00:00.000Z'),
    joinOpen: false,
    weeklyWorkouts: 3,
    lives: 2,
    minWorkoutMin: 60,
    maxWorkoutsPerDay: 1,
    weekCloseTime: '12:00',
    createdAt: new Date('2026-09-21T00:00:00.000Z'),
    ...overrides,
  };
}

function entry(iso: string, weightKg: number, bodyFat: number | null, muscle: number | null = null): WeightEntry {
  const dt = new Date(iso);
  return {
    id: 1,
    userId: 1,
    measuredAt: dt,
    day: new Date(`${iso.slice(0, 10)}T00:00:00.000Z`),
    weightKg,
    bodyFat,
    water: null,
    muscle,
    sourceOwnerId: null,
    createdAt: dt,
    updatedAt: dt,
  };
}

test('finalMetric: среднее по 3 последним замерам до отсечки, будущие замеры отбрасываются', () => {
  const entries = [
    entry('2027-01-05T08:00:00Z', 80, 23.0), // после финиша — не должен учитываться
    entry('2026-12-31T08:00:00Z', 78, 21.9),
    entry('2026-12-30T08:00:00Z', 78.7, 22.2),
    entry('2026-12-29T08:00:00Z', 76.85, 21.2),
    entry('2026-12-26T08:00:00Z', 77.3, 21.3), // 4-й — не должен попасть в среднее 3 последних
  ];
  const cutoff = new Date('2026-12-31T21:00:00.000Z'); // 2027-01-01 00:00 MSK
  const res = finalMetric(entries, 'bodyFat', 'percent', cutoff, 3);
  assert.equal(res.used, 3);
  assert.equal(res.value, 21.8); // (21.9 + 22.2 + 21.2) / 3 = 21.766... -> 21.8
});

test('progressForChallenge: завершённый фитнес считает по 3 последним замерам до weighInEndDate', () => {
  const ch = fakeFitness();
  assert.equal(finalWeighInEndDay(ch), '2026-12-31');

  const goal: ParticipantGoal = {
    id: 1,
    participationId: 14,
    goalType: 'lose_fat',
    targetValue: 24.7,
    startWeightKg: 94.4,
    startBodyFat: 29.1,
    startMuscle: 66.9,
    muscleUnit: 'kg',
    startDay: new Date('2026-09-28T00:00:00.000Z'),
    dailyKcalTarget: null,
    note: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const entries = [
    entry('2027-01-03T08:00:00Z', 90, 28.0), // 2027 год — игнорируем
    entry('2026-12-30T08:00:00Z', 86.95, 25.9),
    entry('2026-12-24T08:00:00Z', 83.85, 24.5),
    entry('2026-12-23T08:00:00Z', 84.3, 24.7),
    entry('2026-12-22T08:00:00Z', 84.23, 24.7),
  ];

  const p = progressForChallenge(ch, goal, entries);
  assert.equal(p.weighInsUsed, 3);
  assert.equal(p.current, 25.0); // (25.9 + 24.5 + 24.7) / 3 = 25.03 -> 25.0
  assert.equal(p.percent, 93); // (29.1 - 25.0) / (29.1 - 24.7) = 93.18% -> 93%

  // Пока админ не нажал «Завершить» (finishedAt = null), показывается живой последний замер
  const live = progressForChallenge({ ...ch, finishedAt: null }, goal, entries);
  assert.equal(live.current, 28.0);
});
