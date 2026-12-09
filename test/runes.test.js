import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameMap } from '../shared/map.js';
import { Game } from '../server/game.js';
import { canSee, observe } from '../server/observe.js';
import { STAMINA, HEARTBEAT, CATCH_REWARD, SPEED } from '../shared/constants.js';
import { RUNES, RUNE_KEYS, BASIC_RUNES, validRunes, runeForLevel, runesFor } from '../shared/runes.js';
import { levelInfo, xpForNext, matchXp, MAX_LEVEL } from '../shared/levels.js';
import { retroXp } from '../server/data/index.js';

function arena() {
  const rows = [
    '##########',
    '#........#',
    '#....#...#',
    '#....#...#',
    '#.*......#',
    '#........#',
    '##########',
  ];
  return new GameMap({
    id: 'arena', name: 'Arena', rows,
    lamps: [{ x: 8, y: 1.5, r: 1 }],
    pads: [{ id: 'p1', x: 1.5, y: 1.5, item: 'decoy' }],
    spawns: { seekers: [{ x: 1.5, y: 5.5 }], hiders: [{ x: 3.5, y: 5.5 }, { x: 7.5, y: 3.5 }] },
  });
}
const place = (g, id, x, y, aim) => {
  const p = g.state.players[id];
  Object.assign(p, { x, y, anchorX: x, anchorY: y });
  if (aim !== undefined) p.aim = aim;
};
const game = (runes = {}, opts = {}) => {
  const g = new Game(arena(), { id: 't', playerIds: ['s', 'h1', 'h2'], seekerIds: ['s'], roundSeconds: 120, headstart: 1, runes, ...opts });
  run(g, 1.1);
  return g;
};
const run = (g, seconds) => { for (let i = 0; i < Math.round(seconds * 20); i++) g.step(); };
const P = (g, id) => g.state.players[id];

// ---------------- levels ----------------

test('levels: curve, max level, XP per match', () => {
  assert.equal(xpForNext(1), 150);
  assert.equal(levelInfo(0).level, 1);
  assert.equal(levelInfo(149).level, 1);
  assert.equal(levelInfo(150).level, 2);
  let total = 0;
  for (let l = 1; l < MAX_LEVEL; l++) total += xpForNext(l);
  assert.equal(levelInfo(total - 1).level, MAX_LEVEL - 1);
  assert.deepEqual(levelInfo(total), { level: MAX_LEVEL, into: 0, need: 0, total });
  assert.equal(levelInfo(total * 3).level, MAX_LEVEL);
  for (let l = 2; l < MAX_LEVEL; l++) assert.ok(xpForNext(l) > xpForNext(l - 1), 'each level takes longer');
  assert.equal(matchXp({ score: 1, win: true, left: true }), 0, 'leavers get nothing');
  assert.equal(matchXp({ score: 0, win: false }), 55);
  assert.equal(matchXp({ score: 1, win: true }), 125);
  const games = total / matchXp({ score: 0.45, win: Math.random() < 0 });
  assert.ok(games > 600 && games < 1300, `max level takes many games (${Math.round(games)})`);
});

test('runes: one basic rune per side, one unlock per level, alternating sides', () => {
  assert.equal(runesFor('hider').length, 13);
  assert.equal(runesFor('seeker').length, 12);
  assert.equal(RUNES[BASIC_RUNES.hider].level, 1);
  assert.equal(RUNES[BASIC_RUNES.seeker].level, 1);
  for (let l = 2; l <= MAX_LEVEL; l++) {
    const k = runeForLevel(l);
    assert.ok(k, `level ${l} unlocks a rune`);
    assert.equal(RUNES[k].side, l % 2 === 0 ? 'hider' : 'seeker');
    assert.equal(RUNE_KEYS.filter((x) => RUNES[x].level === l).length, 1);
  }
  for (const k of RUNE_KEYS) {
    const r = RUNES[k];
    assert.ok(r.effect && r.cost && r.icon && r.name, k);
    if (r.type === 'active') assert.ok(r.cooldown > 0, k);
  }
  assert.deepEqual(validRunes(null, 1), BASIC_RUNES);
  assert.deepEqual(validRunes({ hider: 'dash', seeker: 'pounce' }, 3), { hider: 'secondwind', seeker: 'pounce' }, 'locked runes fall back to the basic one');
  assert.deepEqual(validRunes({ hider: 'pounce', seeker: 'nope' }, 24), BASIC_RUNES, 'wrong side / unknown');
});

test('retroactive XP: earlier ranked matches count, custom games and leaving do not', () => {
  const user = { _id: 'u1', kind: 'human' };
  const matches = [
    { ranked: true, players: [{ userId: 'u1', score: 1, win: true }] },
    { ranked: true, players: [{ userId: 'u1', score: 0.5, win: false, left: true }] },
    { ranked: false, players: [{ userId: 'u1', score: 1, win: true }] },
    { ranked: true, players: [{ userId: 'u1', score: 0, win: false }] },
  ];
  assert.equal(retroXp(user, matches), 125 + 55);
  assert.ok(retroXp({ kind: 'persona', games: 100, wins: 50 }, []) > 7000);
});

// ---------------- hider runes ----------------

test('Second Wind: lower max stamina, one refill per round', () => {
  const g = game({ h1: { hider: 'secondwind' } });
  const h = P(g, 'h1');
  assert.equal(h.mods.staminaMax, 85);
  run(g, 2);
  assert.ok(h.stamina <= 85);
  h.stamina = 0.1;
  h.lastMode = 'sprint';
  g.setInput('h1', { dx: 1, dy: 0, mode: 'sprint' });
  g.step();
  assert.equal(h.secondWindUsed, true);
  assert.ok(h.stamina > 55);
  h.stamina = 0.1;
  h.lastMode = 'sprint';
  g.step();
  assert.ok(h.stamina < 1, 'only once');
});

test('Cold Blood / Chameleon change when the heartbeat starts', () => {
  const g = game({ h1: { hider: 'coldblood' }, h2: { hider: 'chameleon' } });
  place(g, 's', 1.5, 1.5);
  run(g, 16);
  assert.ok(g.state.ripples.some((r) => r.kind === 'heart' && r.by === 'h2'), 'Chameleon pulses after 15 s');
  run(g, 10);
  assert.ok(!g.state.ripples.some((r) => r.kind === 'heart' && r.by === 'h1'), 'Cold Blood: still quiet after 25 s');
  run(g, 11);
  assert.ok(g.state.ripples.some((r) => r.kind === 'heart' && r.by === 'h1'));
  assert.ok(observe(g, 'h1').you.heartbeatIn !== null);
});

test('Dash: bursts away, loud, cooldown', () => {
  const g = game({ h1: { hider: 'dash' } });
  place(g, 'h1', 1.5, 4.5);
  g.queueAction('h1', { type: 'rune', x: 9, y: 4.5 });
  g.step();
  assert.ok(P(g, 'h1').x > 3.8);
  assert.ok(g.state.ripples.some((r) => r.kind === 'dash'));
  const x = P(g, 'h1').x;
  g.queueAction('h1', { type: 'rune', x: 9, y: 4.5 });
  g.step();
  assert.equal(P(g, 'h1').x, x, 'cooldown');
  assert.ok(P(g, 'h1').runeCd > 29);
});

test('Sixth Sense warns when a flashlight is on you; smaller vision', () => {
  const g = game({ h1: { hider: 'sixthsense' } });
  place(g, 's', 1.5, 5.5, 0);
  place(g, 'h1', 6.5, 5.5);
  place(g, 'h2', 8.5, 1.5);
  g.step();
  const o = observe(g, 'h1');
  assert.equal(o.you.vision, 3.5);
  assert.ok(o.you.watched != null && Math.abs(Math.abs(o.you.watched) - Math.PI) < 0.1, 'points at the seeker');
  place(g, 's', 1.5, 5.5, Math.PI);
  g.step();
  assert.equal(observe(g, 'h1').you.watched, null);
});

test('Mirror Image: seekers see a copy until they touch it', () => {
  const g = game({ h1: { hider: 'mirror' } });
  place(g, 'h1', 3.5, 1.5);
  g.queueAction('h1', { type: 'rune' });
  g.step();
  place(g, 'h1', 8.5, 5.5); // the real one runs off
  place(g, 's', 1.5, 1.5, 0);
  place(g, 'h2', 8.5, 3.5);
  g.step();
  const seen = observe(g, 's').players.filter((q) => q.id === 'h1');
  assert.equal(seen.length, 1);
  assert.ok(Math.abs(seen[0].x - 3.5) < 0.01, 'the copy, shown as h1');
  assert.ok(observe(g, 'h1').you.mirror);
  place(g, 's', 3.0, 1.5, 0);
  g.step();
  assert.ok(g.events.some((e) => e.type === 'mirrorPopped' && e.owner === 'h1'));
  assert.equal(g.state.mirrors.length, 0);
  assert.equal(P(g, 'h1').role, 'hider');
});

test('Light Feet: quieter walking; Trap Sense: sees nearby traps', () => {
  const g = game({ h1: { hider: 'lightfeet' }, h2: { hider: 'trapsense' } });
  place(g, 'h1', 1.5, 1.5);
  g.setInput('h1', { dx: 1, dy: 0, mode: 'walk' });
  run(g, 1);
  assert.ok(!g.state.ripples.some((r) => r.by === 'h1' && r.kind === 'step'), 'walking on wood makes no ripple');
  g.state.traps.push({ id: 99, x: 7.5, y: 5.5, left: 60, owner: 's' });
  place(g, 'h2', 7.5, 2.5);
  assert.equal(observe(g, 'h2').traps.length, 1);
  assert.equal(observe(g, 'h1').traps.length, 0);
});

test('Chameleon: standing still in the dark hides you from flashlights beyond 3 tiles', () => {
  const g = game({ h1: { hider: 'chameleon' } });
  place(g, 's', 1.5, 5.5, 0);
  place(g, 'h1', 6.5, 5.5);
  place(g, 'h2', 8.5, 1.5);
  g.step();
  assert.equal(canSee(g, P(g, 's'), P(g, 'h1')), true);
  run(g, 3.2);
  assert.equal(canSee(g, P(g, 's'), P(g, 'h1')), false);
  place(g, 's', 4.0, 5.5, 0);
  assert.equal(canSee(g, P(g, 's'), P(g, 'h1')), true, 'up close');
});

test('Slippery: the first catch fails, the second works; no items', () => {
  const g = game({ h1: { hider: 'slippery' } });
  place(g, 'h1', 1.5, 1.5); // on the decoy pad
  g.step();
  assert.equal(P(g, 'h1').item, null);
  place(g, 's', 3.0, 3.5);
  place(g, 'h1', 3.6, 3.5);
  g.step();
  assert.equal(P(g, 'h1').role, 'hider');
  assert.ok(g.events.some((e) => e.type === 'slipped'));
  run(g, 1.1);
  place(g, 's', 3.0, 3.5);
  place(g, 'h1', 3.6, 3.5);
  g.step();
  assert.equal(P(g, 'h1').role, 'seeker');
});

test('Blackout switches nearby lamps off; Chill slows the closest seeker', () => {
  const g = game({ h1: { hider: 'blackout' }, h2: { hider: 'chill' } });
  assert.equal(g.isLit(8, 1.5), true);
  place(g, 'h1', 7.5, 3.5);
  g.queueAction('h1', { type: 'rune' });
  g.step();
  assert.equal(g.isLit(8, 1.5), false);
  assert.deepEqual(observe(g, 's').darkLamps, [0]);
  run(g, 10.1);
  assert.equal(g.isLit(8, 1.5), true, 'back on after 10 s');
  place(g, 's', 2.5, 5.5);
  place(g, 'h2', 5.5, 5.5);
  g.queueAction('h2', { type: 'rune' });
  g.step();
  assert.ok(P(g, 's').slowLeft > 1.8);
});

test('Carpenter: cheaper, longer, sturdier barricades', () => {
  const g = game({ h1: { hider: 'carpenter' } });
  place(g, 'h1', 4.5, 1.5);
  place(g, 'h2', 2.5, 5.5);
  g.queueAction('h1', { type: 'barricade', x: 5.5, y: 1.5 });
  g.step();
  const b = g.state.barricades[0];
  assert.ok(b && b.breakTime === 3 && b.left > 59);
  assert.ok(P(g, 'h1').stamina > 100 - 16);
});

test('Last Stand: faster in the Final Hush', () => {
  const g = game({ h1: { hider: 'laststand' } }, { roundSeconds: 61 });
  assert.equal(P(g, 'h1').mods.speed, 1);
  assert.equal(P(g, 'h1').mods.staminaMax, 90);
  run(g, 1);
  assert.equal(P(g, 'h1').mods.speed, 1.2);
});

// ---------------- seeker runes ----------------

test('Bloodhound: hider ripples stay visible twice as long, narrower beam', () => {
  const g = game({ s: { seeker: 'bloodhound' }, h2: { seeker: 'bloodhound' } });
  g.addRipple(3, 3, 5, 'step', 'hider', 'h1');
  run(g, 2);
  assert.equal(observe(g, 's').ripples.length, 1, 'still visible after 2 s');
  assert.equal(observe(g, 's').you.cone.half, Math.round((30 * Math.PI) / 180 * 100) / 100);
  // a normal seeker (h2 once caught) would not see it any more
  P(g, 'h2').role = 'seeker';
  P(g, 'h2').runes = {};
  assert.equal(observe(g, 'h2').ripples.length, 0);
});

test('Pounce: wind-up ripple, then double speed', () => {
  const g = game({ s: { seeker: 'pounce' } });
  place(g, 's', 1.5, 3.5);
  g.queueAction('s', { type: 'rune' });
  g.step();
  assert.ok(g.state.ripples.some((r) => r.kind === 'pounce'));
  assert.ok(observe(g, 'h1').ripples.some((r) => r.kind === 'pounce'), 'hiders see it');
  run(g, 0.4);
  assert.ok(P(g, 's').pounceLeft > 0);
  g.setInput('s', { dx: 1, dy: 0, mode: 'walk' });
  const x = P(g, 's').x;
  g.step();
  assert.ok(Math.abs(P(g, 's').x - x - (SPEED.walk * 2) / 20) < 1e-6);
});

test('Lantern sees behind; hiders see a lantern from further away', () => {
  const g = game({ s: { seeker: 'lantern' } });
  place(g, 's', 4.5, 4.5, 0);
  place(g, 'h1', 2.6, 4.5); // behind, ~1.9 tiles
  assert.equal(canSee(g, P(g, 's'), P(g, 'h1')), true);
  // a long hall: hiders normally notice a seeker up to 8 tiles away
  const hall = new GameMap({ id: 'hall', name: 'Hall', rows: ['################', '#..............#', '################'], spawns: { seekers: [{ x: 1.5, y: 1.5 }], hiders: [{ x: 11.5, y: 1.5 }] } });
  const h = new Game(hall, { id: 'h', playerIds: ['a', 'b', 'c'], seekerIds: ['a', 'c'], roundSeconds: 60, headstart: 0, runes: { a: { seeker: 'lantern' } } });
  h.step();
  Object.assign(h.state.players.c, { x: 1.5 });
  assert.equal(canSee(h, h.state.players.b, h.state.players.a), true, '10 tiles: visible with a lantern');
  assert.equal(canSee(h, h.state.players.b, h.state.players.c), false, 'without one, not');
});

test('Wrecker breaks barricades 4× faster; Marksman catches from further away', () => {
  const g = game({ s: { seeker: 'wrecker' } });
  place(g, 'h1', 4.5, 1.5);
  place(g, 'h2', 2.5, 5.5);
  g.queueAction('h1', { type: 'barricade', x: 5.5, y: 1.5 });
  g.step();
  place(g, 'h1', 1.5, 3.5);
  place(g, 's', 6.5, 1.5);
  g.setInput('s', { dx: -1, dy: 0, mode: 'walk' });
  run(g, 0.6);
  assert.equal(g.state.barricades.length, 0);
  const g2 = game({ s: { seeker: 'marksman' } });
  place(g2, 's', 3.0, 3.5);
  place(g2, 'h1', 4.1, 3.5);
  g2.step();
  assert.equal(P(g2, 'h1').role, 'seeker');
});

test('Feast: longer, stronger catch boost; slower before the first catch', () => {
  const g = game({ s: { seeker: 'feast' } });
  assert.equal(P(g, 's').mods.speed, 0.95);
  place(g, 's', 3.0, 3.5);
  place(g, 'h1', 3.6, 3.5);
  g.step();
  assert.ok(P(g, 's').boostLeft > 6.8);
  g.step();
  assert.equal(P(g, 's').mods.speed, 1);
  assert.equal(P(g, 's').mods.boost, 1.3);
  assert.ok(CATCH_REWARD.boost < 7);
});

test('Startle makes moving hiders ripple; Strobe widens the light and slows', () => {
  const g = game({ s: { seeker: 'startle' } });
  place(g, 's', 1.5, 5.5);
  place(g, 'h1', 4.5, 5.5);
  place(g, 'h2', 8.5, 1.5);
  g.setInput('h1', { dx: 0, dy: -1, mode: 'sneak' });
  g.step();
  g.queueAction('s', { type: 'rune' });
  g.step();
  assert.ok(g.state.ripples.some((r) => r.kind === 'startle' && r.by === 'h1'));
  assert.ok(!g.state.ripples.some((r) => r.kind === 'startle' && r.by === 'h2'));
  const g2 = game({ s: { seeker: 'strobe' } });
  place(g2, 's', 1.5, 4.5, 0);
  place(g2, 'h1', 4.5, 1.5); // ~56° off the aim: outside the normal cone
  assert.equal(canSee(g2, P(g2, 's'), P(g2, 'h1')), false);
  g2.queueAction('s', { type: 'rune' });
  g2.step();
  assert.equal(canSee(g2, P(g2, 's'), P(g2, 'h1')), true);
  assert.ok(P(g2, 'h1').slowLeft > 1);
});

test('Long Beam reaches further; Tracker shows footprints; Keen Ears hears sneaking', () => {
  const g = game({ s: { seeker: 'longbeam' } });
  place(g, 's', 1.5, 5.5, 0);
  place(g, 'h1', 8.5, 4.5);
  assert.equal(observe(g, 's').you.cone.range, 12);
  const g2 = game({ s: { seeker: 'tracker' } });
  place(g2, 'h1', 6.5, 5.5);
  g2.setInput('h1', { dx: 1, dy: 0, mode: 'sneak' });
  run(g2, 1);
  g2.setInput('h1', { dx: 0, dy: 0 });
  place(g2, 'h1', 8.5, 1.5);
  place(g2, 's', 2.5, 5.5, 0);
  assert.ok(observe(g2, 's').prints.length >= 1);
  const g3 = game({ s: { seeker: 'keenears' }, h2: { seeker: 'bloodhound' } });
  place(g3, 'h1', 2.5, 1.5);
  g3.setInput('h1', { dx: 1, dy: 0, mode: 'sneak' });
  run(g3, 1);
  assert.ok(observe(g3, 's').ripples.some((r) => r.kind === 'sneak'));
  P(g3, 'h2').role = 'seeker';
  assert.ok(!observe(g3, 'h2').ripples.some((r) => r.kind === 'sneak'), 'only Keen Ears');
});

test('Pack Leader speeds up nearby seekers', () => {
  const g = game({ s: { seeker: 'packleader' } });
  place(g, 's', 3.0, 3.5);
  place(g, 'h1', 3.4, 3.5);
  g.step(); // h1 caught → a Shade next to the pack leader
  assert.equal(P(g, 'h1').role, 'seeker');
  g.step();
  assert.equal(P(g, 'h1').mods.speed, 1.08);
  assert.equal(P(g, 's').mods.speed, 1.08);
});

test('runes survive snapshot/resume; old snapshots get defaults', () => {
  const g = game({ h1: { hider: 'dash' } });
  const g2 = Game.fromSnapshot(arena(), g.serialize());
  assert.equal(P(g2, 'h1').runes.hider, 'dash');
  const old = g.serialize();
  for (const p of Object.values(old.players)) { delete p.runes; delete p.runeCd; delete p.mods; }
  delete old.mirrors;
  const g3 = Game.fromSnapshot(arena(), old);
  run(g3, 1);
  assert.equal(P(g3, 'h1').runeCd, 0);
  assert.equal(P(g3, 'h1').stamina <= STAMINA.max, true);
  assert.equal(HEARTBEAT.stillAfter, 20);
});
