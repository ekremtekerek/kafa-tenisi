import { Graphics } from 'cc';
import { hex } from './draw';

/**
 * Day-time stadium seen from the court (front view) for the lobby: sky and
 * clouds, floodlights, stands with a crowd, boards, and a perspective court.
 * Drawn on resize only (canvas-centered px); placeholder for AI-made art.
 */

const CROWD = ['#E76F51', '#F4A261', '#E9C46A', '#2A9D8F', '#8AB17D', '#577590', '#F1FAEE', '#B5179E', '#4CC9F0', '#FF8FA3'];

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function paintLobby(g: Graphics, w: number, h: number): void {
  g.clear();
  const L = -w / 2;
  const T = h / 2;
  const B = -h / 2;

  // Sky bands.
  const sky = ['#2F8FE0', '#3FA2EC', '#57B5F2', '#7CC8F6'];
  const skyBottom = 60;
  const bandH = (T - skyBottom) / sky.length;
  sky.forEach((c, i) => {
    g.fillColor = hex(c);
    g.rect(L, T - (i + 1) * bandH, w, bandH + 1);
    g.fill();
  });
  // Clouds.
  g.fillColor = hex('#FFFFFF', 235);
  for (const [cx, cy, s] of [
    [-0.36, 0.30, 1.1],
    [-0.08, 0.40, 0.8],
    [0.22, 0.33, 1.0],
    [0.42, 0.42, 0.7],
  ]) {
    const x = cx * w;
    const y = cy * h;
    const r = 34 * s;
    g.circle(x, y, r);
    g.circle(x + r * 1.1, y + r * 0.35, r * 1.3);
    g.circle(x + r * 2.4, y, r * 1.05);
    g.roundRect(x - r * 0.2, y - r * 0.7, r * 2.8, r * 0.9, r * 0.45);
  }
  g.fill();

  // Roof and floodlight towers.
  g.fillColor = hex('#22346E');
  g.rect(L, 60, w, 30);
  g.fill();
  for (const sx of [-0.43, 0.43]) {
    const x = sx * w;
    g.fillColor = hex('#22346E');
    g.rect(x - 8, 60, 16, 190);
    g.fill();
    g.fillColor = hex('#2E4592');
    g.roundRect(x - 80, 230, 160, 62, 10);
    g.fill();
    g.fillColor = hex('#FFFBE0');
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) g.circle(x - 54 + i * 36, 248 + r * 26, 11);
    g.fill();
  }

  // Stands with a sunny, colourful crowd.
  g.fillColor = hex('#2B3F86');
  g.rect(L, -70, w, 132);
  g.fill();
  g.fillColor = hex('#34499A');
  for (let y = -62; y < 60; y += 16) g.rect(L, y, w, 4);
  g.fill();
  const rand = rng(98765);
  const heads: number[][] = CROWD.map(() => []);
  for (let y = -60; y < 56; y += 16) {
    for (let x = L + 5; x < L + w; x += 12) {
      if (rand() < 0.12) continue;
      heads[Math.floor(rand() * CROWD.length)].push(x + (rand() - 0.5) * 4, y + (rand() < 0.3 ? 3 : 0));
    }
  }
  heads.forEach((list, ci) => {
    g.fillColor = hex(CROWD[ci]);
    for (let i = 0; i < list.length; i += 2) {
      g.rect(list[i] - 4, list[i + 1], 8, 6);
      g.rect(list[i] - 2.5, list[i + 1] + 6, 5, 5);
    }
    g.fill();
  });

  // Boards.
  g.fillColor = hex('#16245A');
  g.rect(L, -92, w, 24);
  g.fill();
  g.fillColor = hex('#2EC4B6');
  for (let x = L + 20; x < L + w; x += 220) g.roundRect(x, -86, 170, 12, 5);
  g.fill();

  // Grass surround and the perspective court.
  g.fillColor = hex('#4FA34A');
  g.rect(L, B, w, -92 - B);
  g.fill();
  g.fillColor = hex('#5DB656');
  for (let i = 0; i < 6; i++) {
    const y0 = -92 - (i * (-92 - B)) / 6;
    const y1 = -92 - ((i + 0.5) * (-92 - B)) / 6;
    g.rect(L, y1, w, y0 - y1);
  }
  g.fill();
  const farY = -96;
  const nearY = B - 40;
  const farW = w * 0.46;
  const nearW = w * 1.25;
  g.fillColor = hex('#2B6CB0');
  g.moveTo(-farW / 2, farY);
  g.lineTo(farW / 2, farY);
  g.lineTo(nearW / 2, nearY);
  g.lineTo(-nearW / 2, nearY);
  g.close();
  g.fill();
  // Court lines (white), converging to the far baseline.
  const lerpX = (xFar: number, xNear: number, t: number) => xFar + (xNear - xFar) * t;
  const yAt = (t: number) => farY + (nearY - farY) * t;
  g.lineWidth = 4;
  g.strokeColor = hex('#FFFFFF', 220);
  const sides = [-0.5, -0.38, 0.38, 0.5];
  for (const s of sides) {
    g.moveTo(farW * s, farY);
    g.lineTo(nearW * s, nearY);
  }
  g.moveTo(-farW / 2, farY);
  g.lineTo(farW / 2, farY);
  const tService = 0.42;
  g.moveTo(lerpX(-farW * 0.38, -nearW * 0.38, tService), yAt(tService));
  g.lineTo(lerpX(farW * 0.38, nearW * 0.38, tService), yAt(tService));
  g.moveTo(0, yAt(tService));
  g.lineTo(0, nearY);
  g.stroke();
}
