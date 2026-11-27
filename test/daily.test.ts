import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CALENDAR,
  COACH_CAP_HOURS,
  COACH_PER_HOUR,
  QUESTS_PER_DAY,
  STREAK_LEN,
  canClaimBonus,
  claimCalendar,
  claimQuest,
  coachCoins,
  dayKey,
  progressQuest,
  questsFor,
  rollDaily,
  streakWin,
} from '../client/assets/scripts/meta/daily';

test('quests are stable per day, distinct, always include play', () => {
  const a = questsFor('2026-11-27');
  assert.deepEqual(a, questsFor('2026-11-27'));
  assert.equal(a.length, QUESTS_PER_DAY);
  assert.equal(new Set(a.map((q) => q.id)).size, a.length);
  assert.equal(a[0].id, 'play');
});

test('a new day resets the daily state', () => {
  const d = rollDaily(undefined, '2026-11-27');
  streakWin(d);
  progressQuest(d, 'play', 2);
  assert.equal(rollDaily(d, '2026-11-27'), d);
  const next = rollDaily(d, '2026-11-28');
  assert.equal(next.streakWins, 0);
  assert.ok(next.quests.every((q) => q.prog === 0));
});

test('quests: progress caps at goal, claim once, bonus after all claimed', () => {
  const d = rollDaily(undefined, '2026-11-27');
  assert.equal(claimQuest(d, 0), null);
  progressQuest(d, 'play', 99);
  assert.equal(d.quests[0].prog, d.quests[0].goal);
  assert.ok(claimQuest(d, 0));
  assert.equal(claimQuest(d, 0), null);
  assert.ok(!canClaimBonus(d));
  for (let i = 1; i < d.quests.length; i++) {
    progressQuest(d, d.quests[i].id, 99);
    assert.ok(claimQuest(d, i));
  }
  assert.ok(canClaimBonus(d));
});

test('streak pays at most five wins a day', () => {
  const d = rollDaily(undefined, '2026-11-27');
  for (let i = 0; i < STREAK_LEN; i++) assert.ok(streakWin(d));
  assert.equal(streakWin(d), null);
});

test('calendar: once a day, walks the 14 slots and wraps', () => {
  const l = { lastDay: '', next: 0 };
  assert.deepEqual(claimCalendar(l, 'd1'), CALENDAR[0]);
  assert.equal(claimCalendar(l, 'd1'), null);
  for (let i = 1; i < CALENDAR.length; i++) assert.deepEqual(claimCalendar(l, 'd' + (i + 1)), CALENDAR[i]);
  assert.equal(l.next, 0);
});

test('coach fills per hour and caps', () => {
  assert.equal(coachCoins(0, 3_600_000), COACH_PER_HOUR);
  assert.equal(coachCoins(0, 100 * 3_600_000), COACH_PER_HOUR * COACH_CAP_HOURS);
  assert.equal(coachCoins(10, 0), 0);
});

test('dayKey is a local calendar date', () => {
  assert.match(dayKey(Date.now()), /^\d{4}-\d{2}-\d{2}$/);
});
