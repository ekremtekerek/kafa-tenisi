import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ACHIEVEMENTS,
  CAREER,
  LEAGUES,
  POINTS_PER_TIER,
  SEASON_TIERS,
  claimSeason,
  freshSeason,
  leagueOf,
  rollSeason,
  seasonEndsAt,
  seasonOf,
  seasonPoints,
} from '../client/assets/scripts/meta/progress';

test('leagues: ascending floors, lookup by trophies', () => {
  for (let i = 1; i < LEAGUES.length; i++) assert.ok(LEAGUES[i].min > LEAGUES[i - 1].min);
  assert.equal(leagueOf(0), 0);
  assert.equal(leagueOf(LEAGUES[3].min), 3);
  assert.equal(leagueOf(LEAGUES[3].min - 1), 2);
  assert.equal(leagueOf(1e9), LEAGUES.length - 1);
});

test('season: ids advance every 28 days, end is in the future', () => {
  const now = Date.UTC(2026, 10, 27);
  assert.ok(seasonEndsAt(now) > now);
  assert.equal(seasonOf(seasonEndsAt(now)), seasonOf(now) + 1);
  const s = rollSeason(undefined, now);
  s.points = 50;
  assert.equal(rollSeason(s, now), s);
  assert.equal(rollSeason(s, seasonEndsAt(now)).points, 0);
});

test('season: claims follow reached tiers; premium needs the pass', () => {
  const s = freshSeason(1);
  assert.equal(claimSeason(s, false), null);
  s.points = POINTS_PER_TIER * 3;
  for (let i = 0; i < 3; i++) assert.ok(claimSeason(s, false));
  assert.equal(claimSeason(s, false), null);
  assert.equal(claimSeason(s, true), null);
  s.hasPremium = true;
  assert.ok(claimSeason(s, true));
  s.points = 1e6;
  while (claimSeason(s, false));
  assert.equal(s.free, SEASON_TIERS);
});

test('season points: online and wins count more', () => {
  assert.ok(seasonPoints('online', true) > seasonPoints('bot', true));
  assert.ok(seasonPoints('bot', true) > seasonPoints('bot', false));
});

test('achievement steps and career thresholds ascend', () => {
  for (const a of ACHIEVEMENTS) for (let i = 1; i < a.steps.length; i++) assert.ok(a.steps[i] > a.steps[i - 1], a.id);
  for (let i = 1; i < CAREER.length; i++) assert.ok(CAREER[i].power > CAREER[i - 1].power);
});
