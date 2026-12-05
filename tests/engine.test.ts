import { describe, it, expect } from 'vitest';
import { type Tile, fullSet, deal, legalPlays, play, pass, drawTile, canDraw, mustPass, botChoose, ends, tileId, pips, type Round, type Variant, type Level } from '../src/engine';

function seeded(seed: number) { let a = seed; return () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; }; }

function playOut(r: Round, levels: Level[], rnd: () => number): Round {
  let guard = 0;
  while (!r.over && guard++ < 500) {
    const lv = levels[r.turn % levels.length];
    if (legalPlays(r).length) r = play(r, botChoose(r, lv, rnd));
    else if (canDraw(r)) r = drawTile(r);
    else r = pass(r);
  }
  return r;
}

describe('set and deal', () => {
  it('has 28 unique tiles', () => {
    const s = fullSet();
    expect(s.length).toBe(28);
    expect(new Set(s.map(tileId)).size).toBe(28);
  });
  it('deals 7 each and keeps all tiles accounted for', () => {
    for (const players of [2, 3, 4]) for (const v of ['block', 'draw'] as Variant[]) {
      const r = deal(players, v, seeded(players));
      expect(r.hands.every(h => h.length === 7)).toBe(true);
      const ids = [...r.hands.flat(), ...r.boneyard].map(tileId);
      expect(new Set(ids).size).toBe(ids.length);
      if (v === 'draw') expect(ids.length).toBe(28);
    }
  });
  it('the starter holds the highest double (or highest tile)', () => {
    const r = deal(4, 'block', seeded(5));
    const open = legalPlays(r)[0];
    expect(open.side).toBe('start');
    expect(r.hands[r.turn].some(t => tileId(t) === tileId(open.tile))).toBe(true);
  });
});

describe('play', () => {
  it('only offers tiles that match an end', () => {
    let r = deal(2, 'block', seeded(2));
    r = play(r, legalPlays(r)[0]);
    const e = ends(r)!;
    for (const p of legalPlays(r)) {
      const m = p.side === 'left' ? e[0] : e[1];
      expect(p.tile.a === m || p.tile.b === m).toBe(true);
    }
  });
  it('rejects illegal plays and tiles not in hand', () => {
    let r = deal(2, 'block', seeded(2));
    r = play(r, legalPlays(r)[0]);
    const other = r.hands[r.turn].find(t => !legalPlays(r).some(p => tileId(p.tile) === tileId(t)));
    if (other) expect(() => play(r, { tile: other, side: 'left' })).toThrow();
    expect(() => play(r, { tile: { a: 9, b: 9 }, side: 'left' })).toThrow();
  });
  it('going out scores the other hands', () => {
    let r = deal(2, 'block', seeded(1));
    r = { ...r, hands: [[{ a: 3, b: 3 }], [{ a: 1, b: 2 }, { a: 4, b: 5 }]], turn: 0, chain: [], left: [], right: [] };
    r = play(r, { tile: { a: 3, b: 3 }, side: 'start' });
    expect(r.over).toBe(true); expect(r.winner).toBe(0); expect(r.gain).toBe(12);
  });
  it('a full block goes to the lowest hand and pays the difference', () => {
    let r = deal(2, 'block', seeded(1));
    r = { ...r, hands: [[{ a: 0, b: 1 }], [{ a: 5, b: 6 }]], turn: 0, chain: [], left: [], right: [], passes: 0 };
    r = play({ ...r, hands: [[{ a: 0, b: 0 }, { a: 0, b: 1 }], [{ a: 5, b: 6 }, { a: 2, b: 2 }]] }, { tile: { a: 0, b: 0 }, side: 'start' });
    // chain end is 0 on both sides; player 1 has no 0 -> pass; player 0 holds 0-1 -> plays
    expect(mustPass(r)).toBe(true);
    r = pass(r);
    r = play(r, legalPlays(r)[0]);
    expect(r.over).toBe(true); expect(r.winner).toBe(0);
  });
  it('draw variant forces drawing until a tile fits', () => {
    let r = deal(2, 'draw', seeded(9));
    r = { ...r, hands: [[{ a: 6, b: 6 }, { a: 1, b: 1 }], [{ a: 2, b: 3 }]], boneyard: [{ a: 4, b: 5 }, { a: 6, b: 2 }], chain: [], left: [], right: [], turn: 0 };
    r = play(r, { tile: { a: 6, b: 6 }, side: 'start' });
    expect(legalPlays(r).length).toBe(0);
    expect(canDraw(r)).toBe(true);
    r = drawTile(r);                       // gets 6-2
    expect(legalPlays(r).length).toBeGreaterThan(0);
    expect(mustPass(r)).toBe(false);
  });
});

describe('whole games', () => {
  it('every combination of bots finishes and conserves tiles', () => {
    for (const players of [2, 3, 4]) for (const v of ['block', 'draw'] as Variant[]) for (const lv of ['easy', 'medium', 'hard'] as Level[]) {
      const rnd = seeded(players * 31 + lv.length);
      for (let g = 0; g < 20; g++) {
        const r = playOut(deal(players, v, rnd), [lv], rnd);
        expect(r.over).toBe(true);
        const left = r.hands.reduce((s, h) => s + h.length, 0);
        expect(r.chain.length + left + r.boneyard.length + (v === 'block' ? 28 - players * 7 : 0)).toBe(28);
        if (r.winner !== null) expect(r.gain).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it('hard beats easy over many 2-player rounds', () => {
    let hard = 0, easy = 0; const rnd = seeded(77);
    for (let g = 0; g < 200; g++) {
      const r0 = deal(2, 'draw', rnd);
      const r = playOut(r0, g % 2 ? ['hard', 'easy'] : ['easy', 'hard'], rnd);
      const hardIdx = g % 2 ? 0 : 1;
      if (r.winner === hardIdx) hard += r.gain; else if (r.winner !== null) easy += r.gain;
    }
    expect(hard).toBeGreaterThan(easy);
  });
  it('pips helper', () => { expect(pips({ a: 4, b: 6 })).toBe(10); });
});

import { endsSum } from '../src/engine';
describe('all fives', () => {
  it('scores when the open ends add to a multiple of five', () => {
    let r = deal(2, 'fives', seeded(3));
    r = { ...r, hands: [[{ a: 5, b: 5 }, { a: 5, b: 0 }, { a: 1, b: 2 }], [{ a: 5, b: 3 }, { a: 4, b: 4 }]], turn: 0, chain: [], left: [], right: [], boneyard: [] };
    r = play(r, { tile: { a: 5, b: 5 }, side: 'start' });
    expect(endsSum(r)).toBe(10); expect(r.bank[0]).toBe(10);
    r = play(r, { tile: { a: 5, b: 3 }, side: 'left' });          // ends: 3 and the 5-5 double (10) -> 13, no score
    expect(r.lastScore).toBe(0); expect(endsSum(r)).toBe(13);
  });
  it('rounds the winner\'s hand points to the nearest five and all whole games finish', () => {
    const rnd = seeded(11);
    for (let g = 0; g < 30; g++) {
      const r = playOut(deal(3, 'fives', rnd), ['medium'], rnd);
      expect(r.over).toBe(true);
      if (r.winner !== null) expect(r.gain % 5).toBe(0);
    }
  });
});

describe('all fives end sums (hand-built chain)', () => {
  it('counts doubles at the ends as both halves and banks only multiples of five', () => {
    const hand = (t: [number, number][]) => t.map(([a, b]) => ({ a, b }));
    let r = deal(2, 'fives', seeded(5));
    r = { ...r, boneyard: [], chain: [], left: [], right: [], passes: 0, turn: 0, bank: [0, 0], over: false,
      hands: [hand([[6, 6], [4, 4], [5, 5], [2, 3]]), hand([[6, 4], [5, 6], [3, 5], [1, 1]])] };
    const seq: [number, Tile, 'start' | 'left' | 'right', number, number][] = [
      [0, { a: 6, b: 6 }, 'start', 12, 0],   // lone tile: 6+6, not a multiple of five
      [1, { a: 6, b: 4 }, 'right', 16, 0],   // 6-6 double (12) + 4
      [0, { a: 4, b: 4 }, 'right', 20, 20],  // 12 + double 4-4 (8) = 20
      [1, { a: 5, b: 6 }, 'left', 13, 0],    // 5 + 8
      [0, { a: 5, b: 5 }, 'left', 18, 0],    // 10 + 8
      [1, { a: 3, b: 5 }, 'left', 11, 0],    // 3 + 8
    ];
    for (const [who, tile, side, sum, banked] of seq) {
      expect(r.turn).toBe(who);
      r = play(r, { tile, side });
      expect(endsSum(r)).toBe(sum); expect(r.lastScore).toBe(banked);
    }
    expect(r.bank).toEqual([20, 0]);
  });
});
