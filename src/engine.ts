// Double-six dominoes: Block and Draw. Pure logic, no DOM.
export interface Tile { a: number; b: number }
export type Variant = 'block' | 'draw' | 'fives';
export type Level = 'easy' | 'medium' | 'hard';

export const tileId = (t: Tile) => Math.min(t.a, t.b) * 7 + Math.max(t.a, t.b);
export const pips = (t: Tile) => t.a + t.b;
export const isDouble = (t: Tile) => t.a === t.b;
export const sameTile = (x: Tile, y: Tile) => tileId(x) === tileId(y);

export function fullSet(): Tile[] {
  const out: Tile[] = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) out.push({ a, b });
  return out;
}
export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** A placed tile: `out` is the face that points away from the starting tile, `in` the face that touches the chain. */
export interface Placed { tile: Tile; inner: number; outer: number; arm: 'start' | 'left' | 'right' }
export interface Round {
  variant: Variant;
  players: number;
  hands: Tile[][];
  boneyard: Tile[];
  chain: Placed[];            // chain[0] is the start tile; left/right arms listed in play order
  left: Placed[];             // arms in the order played (index 0 touches the start tile)
  right: Placed[];
  turn: number;
  passes: number;             // consecutive passes
  starter: number;
  over: boolean;
  winner: number | null;      // player who went out or won the block, null when tied
  blocked: boolean;
  gain: number;               // points the winner collects this round
  bank: number[];             // All Fives: points scored by plays during the round
  lastScore: number;          // All Fives: points the most recent play scored
  missing: Set<number>[];     // inference: values each player has been seen unable to play on
  log: string[];
}

/** All Fives: sum of the open ends (a double at an end counts both halves). */
export function endsSum(r: Round): number {
  if (!r.chain.length) return 0;
  if (r.chain.length === 1) { const t = r.chain[0].tile; return t.a + t.b; }
  const start = r.chain[0].tile;
  const side = (arm: Placed[], face: number) => { const last = arm.length ? arm[arm.length - 1] : null; if (!last) return start.a === start.b ? face * 2 : face; return last.tile.a === last.tile.b ? last.outer * 2 : last.outer; };
  return side(r.left, start.a) + side(r.right, start.b);
}
export function ends(r: Round): [number, number] | null {
  if (!r.chain.length) return null;
  const start = r.chain[0];
  const l = r.left.length ? r.left[r.left.length - 1].outer : start.tile.a;
  const rr = r.right.length ? r.right[r.right.length - 1].outer : start.tile.b;
  return [l, rr];
}

export function deal(players: number, variant: Variant, rnd: () => number = Math.random, forcedStarter?: number): Round {
  const set = shuffle(fullSet(), rnd);
  const hands: Tile[][] = [];
  for (let p = 0; p < players; p++) hands.push(set.splice(0, 7));
  const boneyard = variant !== 'block' ? set : [];   // block dominoes keeps the rest face down and unused
  // starter: highest double, otherwise highest tile
  let starter = 0, best = -1, bestTile: Tile | null = null;
  hands.forEach((h, p) => h.forEach(t => {
    const score = (isDouble(t) ? 100 : 0) + pips(t) * 3 + Math.max(t.a, t.b) * 0.1;
    if (score > best) { best = score; starter = p; bestTile = t; }
  }));
  void bestTile;
  return {
    variant, players, hands, boneyard, chain: [], left: [], right: [], turn: forcedStarter ?? starter, passes: 0,
    starter: forcedStarter ?? starter, over: false, winner: null, blocked: false, gain: 0, bank: Array(players).fill(0), lastScore: 0,
    missing: Array.from({ length: players }, () => new Set<number>()), log: [],
  };
}

export interface Play { tile: Tile; side: 'start' | 'left' | 'right' }

/** The first tile of a round is the starter's highest double (or highest tile). */
export function openingTile(hand: Tile[]): Tile {
  let best = hand[0], bs = -1;
  for (const t of hand) { const s = (isDouble(t) ? 100 : 0) + pips(t) * 3 + Math.max(t.a, t.b) * 0.1; if (s > bs) { bs = s; best = t; } }
  return best;
}

export function legalPlays(r: Round, player = r.turn): Play[] {
  if (r.over) return [];
  const hand = r.hands[player];
  if (!r.chain.length) return [{ tile: openingTile(hand), side: 'start' }];
  const e = ends(r)!;
  const out: Play[] = [];
  for (const t of hand) {
    if (t.a === e[0] || t.b === e[0]) out.push({ tile: t, side: 'left' });
    if (e[0] !== e[1] || true) { if (t.a === e[1] || t.b === e[1]) out.push({ tile: t, side: 'right' }); }
  }
  return out;
}
/** If both ends show the same number the two placements are equivalent; collapse them for the UI. */
export function canDraw(r: Round) { return r.variant !== 'block' && r.boneyard.length > 0 && !r.over && legalPlays(r).length === 0; }
export const mustPass = (r: Round) => !r.over && legalPlays(r).length === 0 && !canDraw(r);

function clone(r: Round): Round {
  return { ...r, hands: r.hands.map(h => h.slice()), boneyard: r.boneyard.slice(), chain: r.chain.slice(), left: r.left.slice(), right: r.right.slice(), missing: r.missing.map(s => new Set(s)), log: r.log.slice(), bank: r.bank.slice() };
}

export function play(r0: Round, p: Play): Round {
  const r = clone(r0);
  const hand = r.hands[r.turn];
  const idx = hand.findIndex(t => sameTile(t, p.tile));
  if (idx < 0) throw new Error('tile not in hand');
  if (!legalPlays(r0).some(x => x.side === p.side && sameTile(x.tile, p.tile))) throw new Error('illegal play');
  const t = hand.splice(idx, 1)[0];
  if (p.side === 'start') {
    const placed: Placed = { tile: t, inner: t.a, outer: t.b, arm: 'start' };
    r.chain.push(placed);
  } else {
    const e = ends(r)!;
    const match = p.side === 'left' ? e[0] : e[1];
    const outer = t.a === match ? t.b : t.a;
    const placed: Placed = { tile: t, inner: match, outer, arm: p.side };
    (p.side === 'left' ? r.left : r.right).push(placed);
    r.chain.push(placed);
  }
  r.passes = 0;
  r.lastScore = 0;
  if (r.variant === 'fives') { const sum = endsSum(r); if (sum > 0 && sum % 5 === 0) { r.bank[r.turn] += sum; r.lastScore = sum; } }
  r.log.push(`P${r.turn}:${tileId(t)}`);
  if (hand.length === 0) return finish(r, r.turn, false);
  r.turn = (r.turn + 1) % r.players;
  return r;
}

export function drawTile(r0: Round): Round {
  if (!canDraw(r0)) throw new Error('cannot draw');
  const r = clone(r0);
  const e = ends(r)!;
  r.missing[r.turn].add(e[0]); r.missing[r.turn].add(e[1]);
  r.hands[r.turn].push(r.boneyard.pop()!);
  r.log.push(`P${r.turn}:draw`);
  return r;
}

export function pass(r0: Round): Round {
  if (!mustPass(r0)) throw new Error('cannot pass');
  const r = clone(r0);
  const e = ends(r);
  if (e) { r.missing[r.turn].add(e[0]); r.missing[r.turn].add(e[1]); }
  r.passes++;
  r.log.push(`P${r.turn}:pass`);
  if (r.passes >= r.players) {
    // blocked: lowest pip total wins; ties are shared (no points)
    const totals = r.hands.map(h => h.reduce((s, t) => s + pips(t), 0));
    const min = Math.min(...totals);
    const winners = totals.flatMap((t, i) => (t === min ? [i] : []));
    if (winners.length === 1) return finish(r, winners[0], true);
    r.over = true; r.blocked = true; r.winner = null; r.gain = 0;
    return r;
  }
  r.turn = (r.turn + 1) % r.players;
  return r;
}

function finish(r: Round, winner: number, blocked: boolean): Round {
  r.over = true; r.blocked = blocked; r.winner = winner;
  const others = r.hands.reduce((s, h, i) => (i === winner ? s : s + h.reduce((a, t) => a + pips(t), 0)), 0);
  // when blocked, the winner also gives up their own remaining pips
  r.gain = blocked ? Math.max(0, others - r.hands[winner].reduce((a, t) => a + pips(t), 0)) : others;
  if (r.variant === 'fives') r.gain = Math.round(r.gain / 5) * 5;
  return r;
}

// ---------- bots ----------
export function botChoose(r: Round, level: Level, rnd: () => number = Math.random): Play {
  const plays = legalPlays(r);
  if (plays.length === 1) return plays[0];
  if (level === 'easy' && r.variant !== 'fives') return plays[Math.floor(rnd() * plays.length)];
  if (level === 'easy' && rnd() < 0.5) return plays[Math.floor(rnd() * plays.length)];
  const hand = r.hands[r.turn];
  const e = ends(r)!;
  const suitCount = Array(7).fill(0);
  for (const t of hand) { suitCount[t.a]++; if (t.b !== t.a) suitCount[t.b]++; }
  let best = plays[0], bestScore = -Infinity;
  for (const p of plays) {
    const t = p.tile;
    const matchEnd = p.side === 'left' ? e[0] : e[1];
    const outer = t.a === matchEnd ? t.b : t.a;
    let fivesBonus = 0;
    if (r.variant === 'fives') { const sim = play(r, p); fivesBonus = sim.lastScore * (level === 'easy' ? 0 : 1.2); }
    let s = fivesBonus + pips(t) * 1.0 + (isDouble(t) ? 4 : 0) + rnd() * (level === 'medium' ? 3 : 0.2);
    if (level === 'hard') {
      // keep a suit we hold plenty of; expose numbers opponents cannot play on
      s += suitCount[outer] * 1.2;
      const otherEnd = p.side === 'left' ? e[1] : e[0];
      for (let o = 0; o < r.players; o++) {
        if (o === r.turn) continue;
        if (r.missing[o].has(outer)) s += 5;
        if (r.missing[o].has(otherEnd)) s += 2;
      }
      // avoid exposing a number we cannot follow up on
      if (suitCount[outer] === (outer === t.a || outer === t.b ? 1 : 0) && !isDouble(t)) s -= 1.5;
      // play the heavy tiles out early when we are far from going out
      s += hand.length > 4 ? pips(t) * 0.5 : 0;
    }
    if (s > bestScore) { bestScore = s; best = p; }
  }
  return best;
}
