import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Challenge } from '@prisma/client';
import { challengeEndDay, challengeTimeline, plankEffectiveDay } from '../src/services/challenge';
import { computeStreaks } from '../src/services/streaks';

function fakePlank(overrides: Partial<Challenge> = {}): Challenge {
  return {
    id: 1,
    key: 'planka',
    kind: 'plank',
    title: 'Планка каждый день',
    description: '',
    rulesText: '',
    isActive: true,
    timezone: 'Europe/Moscow',
    startDate: new Date('2026-06-02T00:00:00.000Z'),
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
    durationDays: 200,
    weighInEndDate: null,
    finishedAt: new Date('2026-12-31T10:00:00.000Z'),
    joinOpen: true,
    weeklyWorkouts: 3,
    lives: 3,
    minWorkoutMin: 20,
    maxWorkoutsPerDay: 1,
    weekCloseTime: '12:00',
    createdAt: new Date('2026-06-02T00:00:00.000Z'),
    ...overrides,
  };
}

test('challengeEndDay: 200 дней с 02.06.2026 заканчиваются 18.12.2026', () => {
  const ch = fakePlank({ durationDays: 200 });
  assert.equal(challengeEndDay(ch), '2026-12-18');
  const tl = challengeTimeline(ch);
  assert.equal(tl.endDate, '2026-12-18');
  assert.equal(tl.daysTotal, 200);
  assert.equal(tl.dayNumber, 200);
  assert.equal(tl.phase, 'finished');
  assert.equal(plankEffectiveDay(ch), '2026-12-18');
});

test('computeStreaks: после финиша серия фиксируется на дате финиша и не обнуляется', () => {
  const done = new Set(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  const sick = new Set<string>();
  const finished = computeStreaks(done, sick, '2026-12-10', '2026-12-18', true, '');
  assert.equal(finished.current, 4);
  assert.equal(finished.max, 4);

  // если не обрезать по дате финиша (до 2026-12-31), текущая серия обнулилась бы
  const unclamped = computeStreaks(done, sick, '2026-12-10', '2026-12-31', true, '2026-12-31');
  assert.equal(unclamped.current, 0);
  assert.equal(unclamped.max, 4);
});
