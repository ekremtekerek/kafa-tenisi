import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Ranking } from './ranking';

/**
 * The owner's player list, outside the game: GET /admin (page) and
 * GET /admin/players (JSON, needs "Authorization: Bearer <ADMIN_TOKEN>").
 * Reported nicknames come with it; POST /admin/reports {name, action: 'reset' |
 * 'dismiss'} renames the players holding a reported name or closes its reports.
 * Off (404) when no ADMIN_TOKEN is set. Resident bots are left out.
 */

const sha = (s: string) => createHash('sha256').update(s).digest();
const NO_STORE = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' };

export function createAdmin(token: string | undefined, ranking: Ranking | null, live: () => Record<string, number>, clock: () => number = Date.now) {
  const want = token && token.length >= 24 ? sha(token) : null;
  // Wrong passwords: a few per minute server-wide, so guessing is hopeless.
  let windowStart = 0;
  let fails = 0;

  const authorized = (req: IncomingMessage): boolean | 'locked' => {
    const now = clock();
    if (now - windowStart > 60_000) {
      windowStart = now;
      fails = 0;
    }
    if (fails >= 10) return 'locked';
    const h = req.headers.authorization ?? '';
    const ok = !!want && h.startsWith('Bearer ') && timingSafeEqual(sha(h.slice(7)), want);
    if (!ok) fails++;
    return ok;
  };

  /** True when the request was an admin one (handled). */
  return function handle(req: IncomingMessage, res: ServerResponse): boolean {
    const url = req.url ?? '';
    const isPage = req.method === 'GET' && (url === '/admin' || url === '/admin/' || url === '/admin/players');
    const isAction = req.method === 'POST' && url === '/admin/reports';
    if (!isPage && !isAction) return false;
    if (!want || !ranking) {
      res.writeHead(404).end();
      return true;
    }
    if (isPage && url !== '/admin/players') {
      res.writeHead(200, {
        ...NO_STORE,
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
      }).end(PAGE);
      return true;
    }
    const a = authorized(req);
    if (a !== true) {
      res.writeHead(a === 'locked' ? 429 : 401, NO_STORE).end();
      return true;
    }
    if (isAction) {
      let body = '';
      req.on('data', (c: Buffer) => {
        if (body.length < 2000) body += c.toString('utf8');
      });
      req.on('end', () => {
        try {
          const m = JSON.parse(body) as { name?: unknown; action?: unknown };
          if (typeof m.name !== 'string' || !m.name) throw new Error('name');
          const renamed = m.action === 'reset' ? ranking.resetName(m.name) : (ranking.dismissReports(m.name), 0);
          res.writeHead(200, { ...NO_STORE, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, renamed }));
        } catch {
          res.writeHead(400, NO_STORE).end();
        }
      });
      return true;
    }
    res.writeHead(200, { ...NO_STORE, 'content-type': 'application/json' }).end(JSON.stringify({ now: clock(), live: live(), ...ranking.adminPlayers(), reports: ranking.openReports() }));
    return true;
  };
}

const PAGE = `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Kafa Tenisi · Oyuncular</title>
<style>
:root{--bg:#0f1729;--card:#18233d;--line:#26345a;--text:#e8ecf6;--mute:#8d9ab8;--acc:#ffd23f;--ok:#58d68d}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:1200px;margin:0 auto;padding:24px 16px 48px}
h1{margin:0 0 4px;font-size:24px}h1 b{color:var(--acc)}.sub{color:var(--mute);margin:0 0 20px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:20px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.stat .v{font-size:28px;font-weight:700}.stat .k{color:var(--mute);font-size:13px}
.bar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
input{background:var(--card);border:1px solid var(--line);color:var(--text);border-radius:10px;padding:10px 12px;font-size:15px;min-width:240px}
button{background:var(--acc);color:#10213f;border:0;border-radius:10px;padding:10px 16px;font-weight:700;cursor:pointer}
button.ghost{background:transparent;color:var(--mute);border:1px solid var(--line)}
.wrap{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:12px}
table{width:100%;border-collapse:collapse;min-width:820px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line);white-space:nowrap}
th{color:var(--mute);font-weight:600;font-size:13px;cursor:pointer;user-select:none;position:sticky;top:0;background:var(--card)}
th.on{color:var(--acc)}th.n{text-align:right}tr:last-child td{border-bottom:0}td.n{text-align:right;font-variant-numeric:tabular-nums}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:#56607a}.dot.on{background:var(--ok)}
.tag{font-size:12px;color:var(--mute);border:1px solid var(--line);border-radius:6px;padding:1px 6px;margin-left:6px}
.login{max-width:380px;margin:12vh auto;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:24px}
.login input{width:100%;margin:12px 0}.err{color:#ff8a80;min-height:20px}.mute{color:var(--mute)}
</style></head><body><main id="app"></main>
<script>
const app = document.getElementById('app');
const KEY = 'kt.admin';
let rows = [], sort = 'seen', dir = -1, q = '', timer = 0;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const flag = (cc) => cc && cc.length === 2 && cc !== 'xx' ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 127397 + c.charCodeAt(0))) : '🏳️';
const ago = (t, now) => { if (!t) return '—'; const m = Math.round((now - t) / 60000); return m < 1 ? 'şimdi' : m < 60 ? m + ' dk önce' : m < 1440 ? Math.round(m / 60) + ' sa önce' : Math.round(m / 1440) + ' gün önce'; };
const date = (t) => t ? new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

function login(msg) {
  clearInterval(timer);
  app.innerHTML = '<form class="login"><h1>Kafa Tenisi <b>Yönetim</b></h1><p class="mute">Oyuncu listesi için şifreni gir.</p>' +
    '<input type="password" autocomplete="current-password" placeholder="Şifre" required><div class="err">' + esc(msg || '') + '</div><button>Giriş</button></form>';
  const f = app.querySelector('form');
  f.onsubmit = (e) => { e.preventDefault(); localStorage.setItem(KEY, f.querySelector('input').value.trim()); load(); };
}

async function load() {
  const tok = localStorage.getItem(KEY);
  if (!tok) return login();
  let r;
  try { r = await fetch('/admin/players', { headers: { authorization: 'Bearer ' + tok }, cache: 'no-store' }); }
  catch { return login('Sunucuya ulaşılamadı.'); }
  if (r.status === 401) { localStorage.removeItem(KEY); return login('Şifre yanlış.'); }
  if (r.status === 429) return login('Çok fazla deneme, bir dakika bekle.');
  if (!r.ok) return login('Hata: ' + r.status);
  const d = await r.json();
  rows = d.players;
  render(d);
  clearInterval(timer);
  timer = setInterval(load, 60000);
}

function reportsHtml(list, now) {
  if (!list.length) return '<p class="mute">Şikâyet edilen rumuz yok.</p>';
  return '<h2>Şikâyet edilen rumuzlar</h2><div class="wrap" style="margin-bottom:20px"><table><thead><tr><th>Rumuz</th><th class="n">Şikâyet</th><th>Sebep</th><th>Son</th><th></th></tr></thead><tbody>' +
    list.map((r) => '<tr><td>' + esc(r.name) + '</td><td class="n">' + r.count + '</td><td>' + esc(r.reasons) + '</td><td>' + ago(r.last, now) + '</td>' +
      '<td><button data-act="reset" data-name="' + esc(r.name) + '">Adı sıfırla</button> <button class="ghost" data-act="dismiss" data-name="' + esc(r.name) + '">Sorun yok</button></td></tr>').join('') +
    '</tbody></table></div>';
}

async function act(name, action) {
  const tok = localStorage.getItem(KEY);
  await fetch('/admin/reports', { method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify({ name, action }) });
  load();
}

function render(d) {
  const now = d.now, s = d.summary;
  const list = rows.filter((p) => !q || p.name.toLowerCase().includes(q) || p.cc.includes(q))
    .sort((a, b) => { const x = a[sort], y = b[sort]; return (typeof x === 'string' ? x.localeCompare(y, 'tr') : x - y) * dir; });
  const cols = [['name','Rumuz'],['cc','Ülke'],['trophies','Kupa'],['wins','Galibiyet'],['games','Online maç'],['seen','Son görülme'],['created','İlk kayıt']];
  app.innerHTML =
    '<h1>Kafa Tenisi <b>Oyuncular</b></h1><p class="sub">Yalnız gerçek oyuncular (botlar hariç) · ' + date(now) + ' · dakikada bir yenilenir</p>' +
    '<div class="stats">' + [
      [d.live.connected ?? 0, 'Şu an bağlı'], [d.live.matches ?? 0, 'Süren maç'], [s.total, 'Kayıtlı oyuncu'],
      [s.day, 'Son 24 saatte'], [s.week, 'Son 7 günde'], [s.named, 'Rumuz seçmiş'], [s.saves, 'Bulut yedeği olan'],
    ].map(([v, k]) => '<div class="stat"><div class="v">' + v + '</div><div class="k">' + k + '</div></div>').join('') + '</div>' +
    reportsHtml(d.reports || [], now) +
    '<div class="bar"><input id="q" placeholder="Rumuz veya ülke kodu ara" value="' + esc(q) + '"><button class="ghost" id="r">Yenile</button><button class="ghost" id="out">Çıkış</button><span class="mute">' + list.length + ' oyuncu</span></div>' +
    '<div class="wrap"><table><thead><tr>' + cols.map(([k, l]) => '<th data-k="' + k + '" class="' + (['trophies','wins','games'].includes(k) ? 'n' : '') + (k === sort ? ' on' : '') + '">' + l + (k === sort ? (dir < 0 ? ' ↓' : ' ↑') : '') + '</th>').join('') + '</tr></thead><tbody>' +
    (list.length ? list.map((p) => '<tr><td><span class="dot' + (now - p.seen < 600000 ? ' on' : '') + '"></span>' + esc(p.name) + (p.named ? '' : '<span class="tag">otomatik ad</span>') + '</td>' +
      '<td>' + flag(p.cc) + ' ' + esc(p.cc.toUpperCase()) + '</td><td class="n">' + p.trophies + '</td><td class="n">' + p.wins + '</td><td class="n">' + p.games + '</td>' +
      '<td title="' + date(p.seen) + '">' + ago(p.seen, now) + '</td><td>' + date(p.created) + '</td></tr>').join('')
      : '<tr><td colspan="7" class="mute">Oyuncu yok.</td></tr>') + '</tbody></table></div>';
  const qi = app.querySelector('#q');
  qi.oninput = () => { q = qi.value.trim().toLowerCase(); render(d); const n = app.querySelector('#q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  app.querySelector('#r').onclick = load;
  app.querySelectorAll('button[data-act]').forEach((b) => (b.onclick = () => act(b.dataset.name, b.dataset.act)));
  app.querySelector('#out').onclick = () => { localStorage.removeItem(KEY); login(); };
  app.querySelectorAll('th').forEach((th) => (th.onclick = () => { const k = th.dataset.k; dir = k === sort ? -dir : (k === 'name' || k === 'cc' ? 1 : -1); sort = k; render(d); }));
}
load();
</script></body></html>`;
