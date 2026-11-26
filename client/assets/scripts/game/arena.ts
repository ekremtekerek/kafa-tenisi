import { Graphics } from 'cc';
import { hex } from './draw';

/**
 * Night tennis arena, drawn ONCE in world coordinates (ground line y = 0,
 * court x in [0, worldW]). Stands, crowd, floodlights and boards extend well
 * past the court so wide phones never see an edge. Static geometry: a single
 * Graphics, zero per-frame cost. Placeholder until the AI-made backdrop.
 */

const SKY = ['#0B1438', '#111C4A', '#17245C', '#1D2C6B'];
const STAND = hex('#1A2350');
const STAND_EDGE = hex('#2A3570');
const SEAT_ROW = hex('#222C63');
/** Muted crowd: readable as people, never competing with players and ball. */
const CROWD = ['#5A2E4A', '#6B4A3A', '#6E6440', '#3F5A44', '#2F5B5A', '#36456E', '#6C7290', '#4E2F66', '#2F5D78', '#755A63'];
const BOARD = hex('#0E1A45');
const BOARD_LIT = hex('#2EC4B6');
const COURT = hex('#2B6CB0');
const COURT_DARK = hex('#1F4F86');
const APRON = hex('#2F855A');
const STRIP = hex('#14213D');

/** Small deterministic PRNG so the crowd is identical on every device. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface ArenaSpec {
  worldW: number;
  /** Bottom of the visible world (negative, below the ground line). */
  bottom: number;
  /** Top of the visible world. */
  top: number;
}

export function paintArena(g: Graphics, spec: ArenaSpec): void {
  const { worldW, bottom, top } = spec;
  const L = -1400;
  const R = worldW + 1400;
  const W = R - L;
  g.clear();

  // Sky bands (cheap "gradient").
  const skyTop = top + 400;
  const bandH = (skyTop - 300) / SKY.length;
  SKY.forEach((c, i) => {
    g.fillColor = hex(c);
    g.rect(L, skyTop - (i + 1) * bandH, W, bandH + 1);
    g.fill();
  });

  // Stands: three tiers stepping back.
  const tiers: [number, number][] = [
    [40, 150],
    [150, 250],
    [250, 330],
  ];
  for (const [y0, y1] of tiers) {
    g.fillColor = STAND_EDGE;
    g.rect(L, y1 - 6, W, 8);
    g.fill();
    g.fillColor = STAND;
    g.rect(L, y0, W, y1 - y0 - 6);
    g.fill();
    g.fillColor = SEAT_ROW;
    for (let y = y0 + 8; y < y1 - 12; y += 18) {
      g.rect(L, y, W, 5);
    }
    g.fill();
  }

  // Crowd: tiny heads + shoulders, batched per colour (one fill per colour).
  const rand = rng(1234567);
  const heads: number[][] = CROWD.map(() => []);
  for (let y = 52; y < 322; y += 18) {
    if (y > 140 && y < 160) continue;
    if (y > 240 && y < 260) continue;
    for (let x = L + 6; x < R; x += 13) {
      if (rand() < 0.18) continue; // empty seats
      const c = Math.floor(rand() * CROWD.length);
      heads[c].push(x + (rand() - 0.5) * 5, y + (rand() < 0.3 ? 3 : 0));
    }
  }
  heads.forEach((list, ci) => {
    g.fillColor = hex(CROWD[ci]);
    for (let i = 0; i < list.length; i += 2) {
      g.rect(list[i] - 4, list[i + 1], 8, 6); // shoulders
      g.rect(list[i] - 2.5, list[i + 1] + 6, 5, 5); // head
    }
    g.fill();
  });

  // Floodlight towers with light cones.
  for (const tx of [-260, worldW / 2, worldW + 260]) {
    g.fillColor = hex('#2B3A7A');
    g.rect(tx - 6, 330, 12, 150);
    g.fill();
    g.fillColor = hex('#3D4E99');
    g.roundRect(tx - 70, 470, 140, 46, 8);
    g.fill();
    g.fillColor = hex('#FFFBE0');
    for (let i = 0; i < 4; i++) g.circle(tx - 48 + i * 32, 493, 11);
    g.fill();
    g.fillColor = hex('#FFFBE0', 22);
    g.moveTo(tx - 70, 470);
    g.lineTo(tx + 70, 470);
    g.lineTo(tx + 420, 0);
    g.lineTo(tx - 420, 0);
    g.close();
    g.fill();
  }

  // Board wall with lit panels.
  g.fillColor = BOARD;
  g.rect(L, 0, W, 40);
  g.fill();
  g.fillColor = BOARD_LIT;
  for (let x = L + 30; x < R; x += 260) g.roundRect(x, 10, 200, 20, 6);
  g.fill();
  g.fillColor = hex('#FFFFFF', 50);
  for (let x = L + 40; x < R; x += 260) g.rect(x, 17, 180, 5);
  g.fill();

  // Court: apron, playing surface, lines.
  g.fillColor = APRON;
  g.rect(L, -22, W, 22);
  g.fill();
  g.fillColor = COURT_DARK;
  g.rect(-40, -22, worldW + 80, 22);
  g.fill();
  g.fillColor = COURT;
  g.rect(-30, -16, worldW + 60, 16);
  g.fill();
  g.fillColor = hex('#FFFFFF', 230);
  g.rect(0, -4, worldW, 4);
  g.rect(-4, -16, 4, 16);
  g.rect(worldW, -16, 4, 16);
  g.fill();

  // Bottom strip where the touch controls sit.
  g.fillColor = STRIP;
  g.rect(L, bottom - 400, W, 400 + (-22 - bottom));
  g.fill();
  g.fillColor = hex('#1C2C52');
  g.rect(L, -30, W, 8);
  g.fill();
}
