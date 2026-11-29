/**
 * Gameplay audit: looks for shots that fail and states that look broken.
 *   node --import ./tools/ts-resolve.mjs tools/gameplay-audit.ts
 * A. Reach: where must the ball be for a shot press to connect?
 * B. Shot outcomes: from every spot on your half, does each shot cross the net
 *    and land in the other court?
 * C. Many bot matches (1v1, 2v2, powers): stuck balls, balls in the ground,
 *    endless rallies, odd point reasons.
 */
import { applyShot, Shot } from '../client/assets/scripts/sim/shots';
import { confineBall, stepBall } from '../client/assets/scripts/sim/ball';
import { Bot, BotLevels } from '../client/assets/scripts/sim/bot';
import { BALL_R, FP, HEAD_R, NET_H } from '../client/assets/scripts/sim/constants';
import { In } from '../client/assets/scripts/sim/input';
import { resetMatch, step } from '../client/assets/scripts/sim/match';
import {
  B_VX,
  B_VY,
  B_X,
  B_Y,
  Ev,
  P_X,
  P_Y as _P_Y,
  Phase,
  Reason,
  S_BALL,
  S_EVENTS,
  S_LAST_TOUCHER,
  S_PHASE,
  S_POINT_REASON,
  S_POINT_WINNER,
  S_WINNER,
  createState,
  fieldW,
  netX,
  playerBase,
} from '../client/assets/scripts/sim/state';

const px = (v: number) => Math.round(v / FP);

// ------------------------------------------------------------------ A. reach

function reach(): void {
  console.log('\n== A. Shot reach (player 0 standing, ball dropped from above at dx, released when at height h) ==');
  console.log('   rows: height of ball centre when the shot is pressed; cols: dx in front of the feet (px)');
  const dxs = [-40, -20, 0, 20, 40, 60, 80, 100, 120];
  const hs = [20, 40, 60, 80, 100, 120, 140, 160, 180];
  console.log('   h\\dx ' + dxs.map((d) => String(d).padStart(4)).join(''));
  for (const h of hs) {
    let row = '';
    for (const dx of dxs) {
      // Best of several press timings around the moment the ball is at h.
      let got = '.';
      for (const pressLead of [0, 3, 6, 9]) {
        const s = createState();
        resetMatch(s);
        s[S_PHASE] = Phase.PLAY;
        const o = playerBase(0);
        const fx = s[o + P_X];
        // Ball falls straight down from 300 px; find the tick it passes h.
        s[S_BALL + B_X] = fx + dx * FP;
        s[S_BALL + B_Y] = 300 * FP;
        s[S_BALL + B_VX] = 0;
        s[S_BALL + B_VY] = 0;
        let pressed = false;
        let hit = '';
        for (let t = 0; t < 120 && !hit; t++) {
          const atH = s[S_BALL + B_Y] <= (h + pressLead * 4) * FP;
          const inp = !pressed && atH ? In.KICK : 0;
          if (inp) pressed = true;
          step(s, inp, 0);
          const ev = s[S_EVENTS];
          if (ev & Ev.KICK_HIT) hit = 'K';
          else if (ev & Ev.HEAD && pressed) hit = 'h';
          if (ev & Ev.POINT) break;
        }
        if (hit === 'K') {
          got = 'K';
          break;
        }
        if (hit === 'h' && got === '.') got = 'h';
      }
      row += got.padStart(4);
    }
    console.log(`   ${String(h).padStart(4)} ${row}`);
  }
  console.log('   K = shot connects, h = only a header, . = nothing');
}

// ------------------------------------------------------------------ A2. timing windows

/**
 * Realistic incoming balls (the opponent's drives and lobs from several spots).
 * For each, the player stands where the ball comes down and tries every press
 * tick: how many ticks give a real shot (KICK_HIT)? 0 = impossible there.
 */
function windows(): void {
  console.log('\n== A2. Shot timing window on incoming balls (ticks of 1/60 s in which a press connects) ==');
  const hist = new Map<string, number>();
  let cases = 0;
  for (const kind of [Shot.DRIVE, Shot.LOB]) {
    for (let ox = 700; ox <= 1200; ox += 50) {
      for (const oy of [40, 90, 140]) {
        for (const stand of [-60, -40, -20, 0, 20, 40]) {
          // Where does the incoming ball first come down to 90 px on the left half?
          const probe = createState();
          resetMatch(probe);
          probe[S_PHASE] = Phase.PLAY;
          probe[S_BALL + B_X] = ox * FP;
          probe[S_BALL + B_Y] = oy * FP;
          applyShot(probe, kind, -1, false, 0, 100);
          let landX = -1;
          for (let t = 0; t < 400; t++) {
            stepBall(probe, S_BALL, fieldW(probe));
            if (probe[S_BALL + B_X] < netX(probe) && probe[S_BALL + B_VY] < 0 && probe[S_BALL + B_Y] < 70 * FP) {
              landX = probe[S_BALL + B_X];
              break;
            }
          }
          if (landX < 0) continue;
          cases++;
          let good = 0;
          for (let press = 0; press < 160; press++) {
            const s = createState();
            resetMatch(s);
            s[S_PHASE] = Phase.PLAY;
            s[S_BALL + B_X] = ox * FP;
            s[S_BALL + B_Y] = oy * FP;
            applyShot(s, kind, -1, false, 0, 100);
            const o = playerBase(0);
            s[o + P_X] = Math.max(40 * FP, landX - 40 * FP + stand * FP);
            let hit = false;
            for (let t = 0; t < 200 && !hit; t++) {
              step(s, t === press ? In.KICK : 0, 0);
              if (s[S_EVENTS] & Ev.KICK_HIT && s[S_LAST_TOUCHER] === 0) hit = true;
              if (s[S_EVENTS] & (Ev.POINT | Ev.HEAD | Ev.BODY) && !hit) {
                if (s[S_EVENTS] & Ev.POINT) break;
              }
            }
            if (hit) good++;
          }
          const k = good === 0 ? '0 (miss)' : good <= 2 ? '1-2 (hard)' : good <= 5 ? '3-5 (ok)' : '6+ (easy)';
          hist.set(k, (hist.get(k) ?? 0) + 1);
          const sk = 'stand ' + stand + (good > 2 ? ' ok' : ' miss');
          if (stand === -40 && good <= 2 && process.env.DETAIL) console.log('   miss', kind ? 'lob' : 'drive', 'from', ox, oy, 'comes down at', px(landX));
          hist.set(sk, (hist.get(sk) ?? 0) + 1);
        }
      }
    }
  }
  for (const k of ['0 (miss)', '1-2 (hard)', '3-5 (ok)', '6+ (easy)']) console.log(`   ${k.padEnd(11)} ${String(hist.get(k) ?? 0).padStart(4)} / ${cases}`);
  for (const st of [-60, -40, -20, 0, 20, 40]) console.log('   stand ' + st + ': connects ' + (hist.get('stand ' + st + ' ok') ?? 0) + ', misses ' + (hist.get('stand ' + st + ' miss') ?? 0));
  console.log('   (stand = feet 40 px behind where the ball comes down, shifted -60..+40 px)');
}

// ------------------------------------------------------------------ B. outcomes

function outcomes(): void {
  console.log('\n== B. Shot outcomes from the left half (ball placed, shot applied, flight simulated, nobody else) ==');
  const kinds: [string, number, boolean][] = [
    ['drive', Shot.DRIVE, false],
    ['smash (air)', Shot.DRIVE, true],
    ['lob', Shot.LOB, false],
  ];
  for (const [name, kind, air] of kinds) {
    let n = 0;
    let net = 0;
    let own = 0;
    let deep = 0;
    let ok = 0;
    const fails: string[] = [];
    for (let x = 60; x <= 600; x += 30) {
      for (let y = 30; y <= 330; y += 30) {
        const s = createState();
        resetMatch(s);
        s[S_PHASE] = Phase.PLAY;
        s[S_BALL + B_X] = x * FP;
        s[S_BALL + B_Y] = y * FP;
        applyShot(s, kind, 1, air, 0, 100);
        n++;
        let res = '';
        // Ball only (no players in the way).
        for (let t = 0; t < 600 && !res; t++) {
          const ev = stepBall(s, S_BALL, fieldW(s)) | confineBall(s, S_BALL, fieldW(s));
          s[S_EVENTS] = ev;
          if (s[S_EVENTS] & Ev.NET) res = 'net';
          if (s[S_EVENTS] & Ev.GROUND) res = s[S_BALL + B_X] < netX(s) ? 'own' : s[S_BALL + B_X] > fieldW(s) - 40 * FP ? 'deep' : 'ok';
        }
        if (res === 'net') net++;
        else if (res === 'own') own++;
        else if (res === 'deep') deep++;
        else if (res === 'ok') ok++;
        if (res !== 'ok' && fails.length < 6) fails.push(`(${x},${y})->${res || 'air'}`);
      }
    }
    console.log(`   ${name.padEnd(12)} ${n} spots: lands in court ${ok}, hits net ${net}, falls on own side ${own}, at the far wall ${deep}  ${fails.join(' ')}`);
  }
}

// ------------------------------------------------------------------ C. matches

function matches(): void {
  console.log('\n== C. Bot matches ==');
  const levels = [BotLevels.easy, BotLevels.normal, BotLevels.hard];
  for (const players of [2, 4] as const) {
    const st = { matches: 0, points: 0, reasons: [0, 0, 0, 0], longest: 0, stuck: 0, underground: 0, ceilingHang: 0, kicks: 0, heads: 0, smashes: 0, noEnd: 0, ticks: 0, netHits: 0 };
    const stuckEx: string[] = [];
    for (let seed = 1; seed <= 24; seed++) {
      const s = createState();
      const lv = levels[seed % 3];
      const pw: [number, number] = [1 + (seed % 6), 1 + ((seed + 2) % 6)];
      resetMatch(s, undefined, undefined, pw, [1 + ((seed + 1) % 6), 1 + ((seed + 4) % 6)], undefined, players === 4 ? { stats: [{ spd: 100, jmp: 100, pwr: 100, size: 100 }, { spd: 100, jmp: 100, pwr: 100, size: 100 }], loads: [pw, pw] } : undefined);
      const bots = Array.from({ length: players }, (_, p) => new Bot(p, levels[(seed + p) % 3] ?? lv, seed * 31 + p));
      let still = 0;
      let lastX = 0;
      let lastY = 0;
      let rally = 0;
      let t = 0;
      for (; t < 20000 && s[S_PHASE] !== Phase.END; t++) {
        const i = bots.map((b) => b.think(s));
        step(s, i[0], i[1], i[2] ?? 0, i[3] ?? 0);
        const ev = s[S_EVENTS];
        const bx = s[S_BALL + B_X];
        const by = s[S_BALL + B_Y];
        if (ev & Ev.KICK_HIT) st.kicks++;
        if (ev & Ev.HEAD) st.heads++;
        if (ev & Ev.SMASH) st.smashes++;
        if (ev & Ev.NET) st.netHits++;
        if (by < BALL_R - 2 * FP) st.underground++;
        if (s[S_PHASE] === Phase.PLAY) {
          rally++;
          // Ball barely moving in the air for 3 s = stuck (on a head, the net, a corner).
          if (Math.abs(bx - lastX) < FP && Math.abs(by - lastY) < FP && by > BALL_R + 4 * FP) still++;
          else still = 0;
          if (still === 180) {
            st.stuck++;
            if (stuckEx.length < 4) stuckEx.push(`seed ${seed} t${t} ball(${px(bx)},${px(by)})`);
          }
        }
        if (ev & Ev.POINT) {
          st.points++;
          st.reasons[s[S_POINT_REASON]]++;
          st.longest = Math.max(st.longest, rally);
          rally = 0;
        }
        lastX = bx;
        lastY = by;
      }
      st.ticks += t;
      if (s[S_PHASE] !== Phase.END) st.noEnd++;
      else st.matches++;
      void S_WINNER;
      void S_POINT_WINNER;
      void S_LAST_TOUCHER;
    }
    const r = st.reasons;
    console.log(
      `   ${players === 2 ? '1v1' : '2v2'}: ${st.matches} ended (${st.noEnd} never), ${st.points} points [bounces ${r[Reason.BOUNCES]}, 3 touches ${r[Reason.TOUCHES]}, time ${r[Reason.TIME]}], ` +
        `longest rally ${(st.longest / 60).toFixed(1)} s, avg match ${(st.ticks / 24 / 60).toFixed(0)} s; shots ${st.kicks} (smash ${st.smashes}), headers ${st.heads}, net hits ${st.netHits}; ` +
        `stuck balls ${st.stuck}, ball-in-ground ticks ${st.underground} ${stuckEx.join(' | ')}`,
    );
  }
  void HEAD_R;
  void NET_H;
}

reach();
windows();
outcomes();
matches();
