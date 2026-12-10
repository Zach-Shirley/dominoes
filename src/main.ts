import './style.css';
import { type Round, type Tile, type Variant, type Level, type Placed, deal, legalPlays, play as enginePlay, pass as enginePass, drawTile, canDraw, mustPass, botChoose, ends, tileId, pips, sameTile } from './engine';
import { play, unlock, getPrefs, setMusic, setSfx } from './audio-game';

interface Settings { variant: Variant; players: number; level: Level; target: number; hot: boolean }
const SKEY = 'dominoes.settings', RKEY = 'dominoes.record';
const settings: Settings = { variant: 'draw', players: 2, level: 'medium', target: 100, hot: false, ...JSON.parse(localStorage.getItem(SKEY) || '{}') };
const record: { w: number; l: number } = { w: 0, l: 0, ...JSON.parse(localStorage.getItem(RKEY) || '{}') };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const BOT_NAMES = ['You', 'Ada', 'Bo', 'Cy'];
let NAMES = BOT_NAMES;
const hot = () => settings.hot && settings.players === 2;
const isHuman = (p: number) => p === 0 || (hot() && p === 1);
/** whose hand is on screen: the player to move in hot-seat, otherwise you */
const viewer = () => (hot() ? round.turn : 0);
let coverKey = '';

let round: Round;
let scores: number[] = [];
let busy = false;
let gen = 0;
let selected: Tile | null = null;      // tile awaiting an end choice
let lastPlacedId = -1;
let matchOver = false;
let started = false;

// ---------- tile drawing ----------
const PIPS: Record<number, [number, number][]> = {
  0: [], 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
function pipGroup(n: number, ox: number, oy: number, size: number): string {
  const pad = size * 0.2, step = (size - 2 * pad) / 2, r = size * 0.075;
  return PIPS[n].map(([c, rr]) => `<circle cx="${(ox + pad + c * step).toFixed(3)}" cy="${(oy + pad + rr * step).toFixed(3)}" r="${r.toFixed(3)}"/>`).join('');
}
/** Tile as SVG markup. Horizontal tiles are 2x1 (first value left), vertical tiles 1x2 (first value top). */
function tileSvg(a: number, b: number, horizontal: boolean, cls = ''): string {
  const w = horizontal ? 2 : 1, h = horizontal ? 1 : 2;
  const vb = `0 0 ${w} ${h}`;
  const divider = horizontal ? `<line x1="1" y1="0.14" x2="1" y2="0.86" class="div"/>` : `<line x1="0.14" y1="1" x2="0.86" y2="1" class="div"/>`;
  const p1 = pipGroup(a, 0, 0, 1), p2 = horizontal ? pipGroup(b, 1, 0, 1) : pipGroup(b, 0, 1, 1);
  return `<svg viewBox="${vb}" class="tile ${cls}" aria-hidden="true">
    <defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf5"/><stop offset="1" stop-color="#d9d3bf"/></linearGradient></defs>
    <rect x="0.03" y="0.03" width="${w - 0.06}" height="${h - 0.06}" rx="0.16" fill="url(#tg)" stroke="#8a826a" stroke-width="0.03"/>
    <g stroke="#6d6652" stroke-width="0.03">${divider}</g>
    <g fill="#1a1d22">${p1}${p2}</g></svg>`;
}

// ---------- chain layout ----------
let N = 7, HALF = 3;   // slots per full row and slots either side of the start tile on the first row
interface Pos { slot: number; row: number; dir: 1 | -1 }
function armPos(arm: 'left' | 'right', k: number): Pos {
  // k is 1-based index along the arm
  let rho: number, slot: number;
  if (k <= HALF) { rho = 0; slot = k; }
  else { const m = k - HALF - 1; rho = 1 + Math.floor(m / N); const idx = m % N; slot = rho % 2 === 1 ? HALF - idx : -HALF + idx; }
  const dir = (arm === 'right' ? (rho % 2 === 0 ? 1 : -1) : (rho % 2 === 0 ? -1 : 1)) as 1 | -1;
  if (arm === 'left') { return { slot: rho === 0 ? -slot : slot, row: -rho, dir }; }
  return { slot, row: rho, dir };
}

function renderChain(showSlots: boolean) {
  const svg = $('chain') as unknown as SVGSVGElement;
  const box = (svg.parentElement as HTMLElement).getBoundingClientRect();
  HALF = box.width < box.height * 0.9 ? 2 : 3; N = HALF * 2 + 1;   // tall table (phone): shorter rows, bigger tiles
  const parts: string[] = [];
  let minRow = 0, maxRow = 0, reach = 0;
  const place = (p: Placed, pos: Pos, isNew: boolean) => {
    const double = p.tile.a === p.tile.b;
    const cx = pos.slot * 2, cy = pos.row * 2;
    const left = pos.dir > 0 ? p.inner : p.outer, right = pos.dir > 0 ? p.outer : p.inner;
    const cls = isNew ? 'new-tile' : '';
    if (p.arm === 'start') {
      parts.push(`<g transform="translate(${cx - (double ? 0.5 : 1)} ${cy - (double ? 1 : 0.5)})" class="${cls}">${tileInner(p.tile.a, p.tile.b, !double)}</g>`);
    } else if (double) {
      parts.push(`<g transform="translate(${cx - 0.5} ${cy - 1})" class="${cls}">${tileInner(p.tile.a, p.tile.b, false)}</g>`);
    } else {
      parts.push(`<g transform="translate(${cx - 1} ${cy - 0.5})" class="${cls}">${tileInner(left, right, true)}</g>`);
    }
    minRow = Math.min(minRow, pos.row); maxRow = Math.max(maxRow, pos.row); reach = Math.max(reach, Math.abs(pos.slot));
  };
  if (round.chain.length) {
    place(round.chain[0], { slot: 0, row: 0, dir: 1 }, round.chain.length === 1);
    round.right.forEach((p, i) => place(p, armPos('right', i + 1), tileId(p.tile) === lastPlacedId));
    round.left.forEach((p, i) => place(p, armPos('left', i + 1), tileId(p.tile) === lastPlacedId));
    if (showSlots && selected) {
      const e = ends(round)!;
      const plays = legalPlays(round).filter(p => sameTile(p.tile, selected!));
      for (const side of ['left', 'right'] as const) {
        if (!plays.some(p => p.side === side)) continue;
        const arm = side === 'left' ? round.left : round.right;
        const pos = armPos(side, arm.length + 1);
        const val = side === 'left' ? e[0] : e[1];
        parts.push(`<g class="slot" data-side="${side}" transform="translate(${pos.slot * 2 - 1} ${pos.row * 2 - 0.5})"><rect width="2" height="1" rx="0.16"/><text x="1" y="0.5">${val}</text></g>`);
        minRow = Math.min(minRow, pos.row); maxRow = Math.max(maxRow, pos.row); reach = Math.max(reach, Math.abs(pos.slot));
      }
    }
  }
  const halfW = Math.max(4.4, reach * 2 + 1.4);
  const x0 = -halfW, w = halfW * 2;
  const y0 = minRow * 2 - 1.4, h = Math.max(4.4, (maxRow - minRow) * 2 + 2.8);
  svg.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`);
  svg.innerHTML = `<defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf5"/><stop offset="1" stop-color="#d9d3bf"/></linearGradient></defs>` + parts.join('') || `<text x="0" y="0" fill="rgba(255,255,255,0.3)" font-size="0.9" text-anchor="middle">Dealing…</text>`;
}
function tileInner(a: number, b: number, horizontal: boolean) {
  return tileSvg(a, b, horizontal).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').replace(/<defs>.*?<\/defs>/s, '');
}

// ---------- flow ----------
function startMatch() {
  gen++; NAMES = hot() ? ['Player 1', 'Player 2'] : BOT_NAMES; scores = Array(settings.players).fill(0); matchOver = false; started = true;
  newRound();
}
function newRound(forceStarter?: number) {
  gen++; busy = false; selected = null; lastPlacedId = -1;
  round = deal(settings.players, settings.variant, Math.random, forceStarter);
  $('result').hidden = true;
  play('deal');
  render();
  banner(`${NAMES[round.turn] === 'You' ? 'You open' : NAMES[round.turn] + ' opens'}`);
  void step();
}

function banner(text: string, color = '#fff') { const b = $('banner'); b.textContent = text; b.style.color = color; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

async function step() {
  const myGen = gen;
  while (!round.over) {
    while (!$('menu').hidden && myGen === gen) await sleep(250);
    if (myGen !== gen) return;
    const p = round.turn;
    const human = isHuman(p);
    // opening tile is automatic
    if (!round.chain.length) {
      busy = true; render(); await sleep(human ? 650 : 750); if (myGen !== gen) return;
      commit(legalPlays(round)[0]); continue;
    }
    if (human) {
      if (hot()) {
        const key = `${round.turn}:${round.chain.length}:${round.passes}`;
        if (coverKey !== key) { busy = true; render(); $('cover-name').textContent = NAMES[p]; $('cover').hidden = false; return; }
      }
      if (legalPlays(round).length) { busy = false; render(); return; }       // wait for the player
      if (canDraw(round)) { busy = false; render(); return; }                  // player presses Draw
      busy = true; render(); banner('No tiles: pass'); play('pass'); await sleep(1000); if (myGen !== gen) return;
      round = enginePass(round); continue;
    }
    // bot
    busy = true; render();
    await sleep(650 + Math.random() * 350); if (myGen !== gen) return;
    if (!$('menu').hidden) continue;
    if (legalPlays(round).length) { commit(botChoose(round, settings.level)); }
    else if (canDraw(round)) { round = drawTile(round); play('draw'); render(); await sleep(300); }
    else { banner(`${NAMES[p]} passes`); play('pass'); round = enginePass(round); render(); await sleep(450); }
  }
  busy = false; render(); endRound();
}
function commit(p: { tile: Tile; side: 'start' | 'left' | 'right' }) {
  lastPlacedId = tileId(p.tile); selected = null;
  const who = round.turn;
  round = enginePlay(round, p);
  play('clack'); render();
  if (round.lastScore > 0) { banner(`${hot() || who !== 0 ? NAMES[who] : 'You'} scored ${round.lastScore}!`, '#ffd84d'); play('win'); }
}

function endRound() {
  const w = round.winner;
  round.bank.forEach((b, i) => { scores[i] += b; });
  if (w !== null) scores[w] += round.gain;
  $('scores').textContent = scores.map((s, i) => `${i === 0 && !hot() ? 'You' : NAMES[i]} ${s}`).join(' · ') + ` / ${settings.target}`;
  const target = settings.target;
  const top = Math.max(...scores);
  matchOver = top >= target;
  const winners = scores.flatMap((s, i) => (s === top ? [i] : []));
  const title = w === null ? 'Round tied' : w === 0 && !hot() ? (round.blocked ? 'Blocked, and you win it' : 'You went out!') : round.blocked ? `Blocked: ${NAMES[w]} wins it` : `${NAMES[w]} went out`;
  $('res-title').textContent = matchOver ? (winners.length === 1 && winners[0] === 0 && !hot() ? 'You win the match!' : winners.length === 1 ? `${NAMES[winners[0]]} wins the match` : 'Match tied: play on') : title;
  if (matchOver && winners.length > 1) matchOver = false;
  $('res-sub').textContent = w === null ? 'No points this round.' : `${w === 0 && !hot() ? 'You collect' : NAMES[w] + ' collects'} ${round.gain} point${round.gain === 1 ? '' : 's'}${round.variant === 'fives' ? ' for the hands, plus any fives scored during play' : ''}.`;
  $('res-hands').innerHTML = round.hands.map((h, i) => `<div class="r${i === w ? ' win' : ''}"><span class="n">${NAMES[i]} · ${h.reduce((s, t) => s + pips(t), 0)}</span>${h.map(t => tileSvg(t.a, t.b, true)).join('') || '<span>out!</span>'}</div>`).join('');
  $('res-scores').textContent = scores.map((s, i) => `${NAMES[i]} ${s}`).join(' · ') + ` · to ${target}`;
  $('next').textContent = matchOver ? 'New match' : 'Next round';
  if (matchOver) {
    if (winners[0] === 0) { record.w++; play('win'); } else { record.l++; play('lose'); }
    localStorage.setItem(RKEY, JSON.stringify(record));
  } else play(w === 0 ? 'win' : 'pass');
  setTimeout(() => { $('result').hidden = false; ($('next') as HTMLElement).focus(); }, 900);
}
$('next').addEventListener('click', () => {
  unlock(); play('click');
  if (matchOver) { startMatch(); return; }
  newRound(round.winner ?? undefined);
});
$('res-menu').addEventListener('click', () => { $('result').hidden = true; openMenu(); });

// ---------- rendering ----------
function render() {
  const turn = round.turn;
  const human = isHuman(turn) && !round.over && !busy;
  // opponents
  $('opps').innerHTML = round.hands.map((h, p) => ({ h, p })).filter(x => x.p !== viewer()).map(({ h, p }) => {
    return `<div class="opp${turn === p && !round.over ? ' turn' : ''}"><b>${NAMES[p]}</b><div class="backs">${h.slice(0, 9).map(() => '<span class="back"></span>').join('')}</div><small>${h.length} tile${h.length === 1 ? '' : 's'}</small></div>`;
  }).join('');
  // status
  const st = $('status');
  const covered = hot() && !$('cover').hidden;
  st.textContent = covered ? `Pass the device to ${NAMES[turn]}` : round.over ? 'Round over' : isHuman(turn) ? (!round.chain.length ? `${hot() ? NAMES[turn] : 'You'} open…` : legalPlays(round).length ? (selected ? 'Choose an end' : 'Your turn') : canDraw(round) ? 'Nothing fits: draw a tile' : 'Nothing fits: passing') : `${NAMES[turn]} is thinking…`;
  $('yard').textContent = settings.variant === 'block' ? 'Block game' : `${settings.variant === 'fives' ? 'All Fives · ' : ''}Boneyard ${round.boneyard.length}`;
  $('scores').textContent = scores.map((s, i) => `${i === 0 && !hot() ? 'You' : NAMES[i]} ${s + (round.bank?.[i] ?? 0)}`).join(' · ') + ` / ${settings.target}`;
  // hand
  const playable = new Set(human ? legalPlays(round).map(p => tileId(p.tile)) : []);
  const hand = round.hands[viewer()].slice().sort((a, b) => pips(a) - pips(b) || a.a - b.a);
  $('hand').innerHTML = hand.map(t => {
    const id = tileId(t), can = playable.has(id) && round.chain.length > 0;
    const sel = selected && sameTile(selected, t);
    return `<button class="t${can ? ' can' : ' dim'}${sel ? ' sel' : ''}" data-id="${id}" aria-label="Tile ${t.a}-${t.b}${can ? ', playable' : ''}">${tileSvg(t.a, t.b, false)}</button>`;
  }).join('');
  $('draw').hidden = !(human && canDraw(round));
  $('pass').hidden = true;
  renderChain(true);
  save();
}

// ---------- resume after reload ----------
const GKEY = 'dominoes.game';
let restored = false;
function save() {
  if (!started || !round) return;
  if (round.over) { localStorage.removeItem(GKEY); return; }
  try {
    const r = { ...round, missing: round.missing.map(m => [...m]) };
    localStorage.setItem(GKEY, JSON.stringify({ r, scores, snap: { variant: settings.variant, players: settings.players, level: settings.level, target: settings.target, hot: settings.hot } }));
  } catch { /* storage full or blocked */ }
}
function restore() {
  try {
    const raw = localStorage.getItem(GKEY); if (!raw) return;
    const g = JSON.parse(raw);
    Object.assign(settings, g.snap);
    round = { ...g.r, bank: g.r.bank ?? Array(g.r.players).fill(0), lastScore: 0, missing: g.r.missing.map((m: number[]) => new Set(m)) };
    scores = g.scores; NAMES = hot() ? ['Player 1', 'Player 2'] : BOT_NAMES;
    started = true; restored = true; busy = true; coverKey = '';
    $('app').hidden = false; render();
  } catch { localStorage.removeItem(GKEY); }
}

$('hand').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.t'); if (!b) return;
  unlock(); tryTile(Number(b.dataset.id));
});
function tryTile(id: number) {
  if (busy || round.over || !isHuman(round.turn) || !round.chain.length) return;
  const t = round.hands[viewer()].find(x => tileId(x) === id); if (!t) return;
  const plays = legalPlays(round).filter(p => sameTile(p.tile, t));
  if (!plays.length) { play('illegal'); banner('That tile does not fit'); return; }
  const e = ends(round)!;
  const sides = new Set(plays.map(p => p.side));
  if (sides.size === 1 || e[0] === e[1]) { commit(plays.find(p => p.side === 'right') ?? plays[0]); void step(); return; }
  selected = selected && sameTile(selected, t) ? null : t; play('select'); render();
}
$('chain').addEventListener('click', e => {
  const slot = (e.target as Element).closest<SVGGElement>('.slot'); if (!slot || !selected) return;
  unlock();
  const side = slot.getAttribute('data-side') as 'left' | 'right';
  commit({ tile: selected, side }); void step();
});
$('draw').addEventListener('click', () => {
  if (busy || !canDraw(round) || !isHuman(round.turn)) return;
  unlock(); round = drawTile(round); play('draw'); render();
  if (legalPlays(round).length === 0 && !canDraw(round)) void step();
});
window.addEventListener('keydown', e => {
  if (!$('menu').hidden || !$('how').hidden) { if (e.key === 'Escape') { if (!$('how').hidden) $('how').hidden = true; else if (started) closeMenu(); } return; }
  if (!$('result').hidden) return;
  if (e.key === 'd' || e.key === 'D') { $('draw').click(); return; }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const btns = [...document.querySelectorAll<HTMLButtonElement>('#hand .t')]; if (!btns.length) return;
    const cur = btns.indexOf(document.activeElement as HTMLButtonElement);
    const next = cur < 0 ? 0 : (cur + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length;
    btns[next].focus(); e.preventDefault();
  }
  if (selected && (e.key === 'l' || e.key === 'L' || e.key === 'r' || e.key === 'R')) {
    const side = e.key.toLowerCase() === 'l' ? 'left' : 'right';
    if (legalPlays(round).some(p => sameTile(p.tile, selected!) && p.side === side)) { commit({ tile: selected, side }); void step(); }
  }
});

// keep keyboard focus on the same hand tile after re-render
const handEl = $('hand');
new MutationObserver(() => {}).observe(handEl, { childList: true });

// ---------- menu ----------
function seg(id: string, key: keyof Settings, parse: (v: string) => unknown = v => v) {
  const el = $(id);
  const sync = () => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(String(settings[key]) === b.dataset.v)));
  el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; (settings as unknown as Record<string, unknown>)[key] = parse(b.dataset.v!); play('click'); refreshMenu(); });
  return sync;
}
const num = (v: string) => Number(v);
const syncs = [seg('seg-variant', 'variant'), seg('seg-players', 'players', num), seg('seg-hot', 'hot', v => v === 'true'), seg('seg-level', 'level'), seg('seg-target', 'target', num)];
function refreshMenu() {
  syncs.forEach(f => f());
  $('hot-wrap').hidden = settings.players !== 2;
  $('level-wrap').hidden = hot();
  $('play').textContent = started ? 'New match with these settings' : 'Deal';
  $('records').textContent = record.w + record.l ? `Matches: ${record.w} won · ${record.l} lost` : (settings.variant !== 'block' && settings.players === 4 ? 'With 4 players all 28 tiles are dealt, so there is nothing to draw.' : '');
  const pr = getPrefs();
  $('music').setAttribute('aria-pressed', String(pr.music)); $('sfx').setAttribute('aria-pressed', String(pr.sfx));
  $('snd').setAttribute('aria-pressed', String(pr.music || pr.sfx));
  localStorage.setItem(SKEY, JSON.stringify(settings));
}
let snapshot: Settings | null = null;
function closeMenu() {
  if (snapshot) Object.assign(settings, snapshot);
  snapshot = null; $('menu').hidden = true; localStorage.setItem(SKEY, JSON.stringify(settings));
  if (restored) { restored = false; busy = false; void step(); }
}
function openMenu() { if (started) snapshot = { ...settings }; refreshMenu(); $('resume').hidden = !started; $('menu').hidden = false; ($('play') as HTMLElement).focus(); }
$('menu-btn').addEventListener('click', openMenu);
$('resume').addEventListener('click', closeMenu);
$('play').addEventListener('click', () => { snapshot = null; restored = false; unlock(); play('click'); $('menu').hidden = true; $('app').hidden = false; startMatch(); localStorage.setItem('dominoes.seenHow', '1'); });
$('how-btn').addEventListener('click', () => { $('how').hidden = false; });
$('how-close').addEventListener('click', () => { $('how').hidden = true; });
$('music').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); refreshMenu(); });
$('sfx').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); play('click'); refreshMenu(); });
$('snd').addEventListener('click', () => { unlock(); const on = getPrefs().music || getPrefs().sfx; setMusic(!on); setSfx(!on); refreshMenu(); });

restore();
openMenu();
window.addEventListener('resize', () => { if (started && !round.over) renderChain(true); });
if (!localStorage.getItem('dominoes.seenHow')) $('how').hidden = false;
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
$('cover-go').addEventListener('click', () => { coverKey = `${round.turn}:${round.chain.length}:${round.passes}`; $('cover').hidden = true; busy = false; void step(); });
(window as unknown as Record<string, unknown>).__dom = { get round() { return round; }, get scores() { return scores; }, get busy() { return busy; }, tryTile, settings };
