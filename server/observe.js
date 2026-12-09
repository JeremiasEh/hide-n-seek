// Builds the per-player filtered view of the game. Used for network snapshots AND bot observations,
// so bots never see more than a human would.
import { VISION, BARRICADE } from '../shared/constants.js';
import { RUNES, activeRune } from '../shared/runes.js';

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

// Does the segment a→b pass through any smoke cloud?
function smokeBlocks(smokes, ax, ay, bx, by) {
  for (const s of smokes) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-9;
    let t = ((s.x - ax) * dx + (s.y - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t, py = ay + dy * t;
    if ((px - s.x) ** 2 + (py - s.y) ** 2 <= s.r * s.r) return true;
  }
  return false;
}

export function canSee(game, viewer, target) {
  if (viewer.id === target.id) return true;
  const map = game.map;
  const s = game.state;
  const d2 = (viewer.x - target.x) ** 2 + (viewer.y - target.y) ** 2;
  if (viewer.role === 'seeker') {
    if (target.role === 'seeker') return true; // team awareness
    if (s.phase === 'headstart') return false; // blindfolded
    if (d2 <= VISION.ambient ** 2 && map.los(viewer.x, viewer.y, target.x, target.y)) return true;
    const vr = activeRune(viewer);
    if (vr === 'lantern' && d2 <= RUNES.lantern.n.radius ** 2 && map.los(viewer.x, viewer.y, target.x, target.y)) return true;
    // Chameleon: still for a while outside lamp light → only visible up close
    const ch = RUNES.chameleon.n;
    if (activeRune(target) === 'chameleon' && target.idleTime >= ch.after && d2 > ch.range ** 2 && !game.isLit(target.x, target.y)) return false;
    const losFull = () =>
      map.los(viewer.x, viewer.y, target.x, target.y, { bushes: true }) &&
      !smokeBlocks(s.smokes, viewer.x, viewer.y, target.x, target.y);
    const cone = game.coneOf(viewer);
    if (d2 <= cone.range ** 2) {
      const a = Math.atan2(target.y - viewer.y, target.x - viewer.x);
      if (angleDiff(a, viewer.aim) <= cone.half && losFull()) return true;
    }
    if (d2 <= VISION.lightRange ** 2 && game.isLit(target.x, target.y) && !map.tileAtPos(target.x, target.y).bush) {
      if (losFull()) return true;
    }
    return false;
  }
  // viewer is a hider
  if (target.role === 'seeker') {
    const glow = activeRune(target) === 'lantern' ? RUNES.lantern.n.glow : VISION.seekerGlow;
    if (d2 <= glow ** 2 && map.los(viewer.x, viewer.y, target.x, target.y)) return true;
    return false;
  }
  return d2 <= hiderVision(viewer) ** 2 && map.los(viewer.x, viewer.y, target.x, target.y, { bushes: !map.tileAtPos(viewer.x, viewer.y).bush });
}

export function hiderVision(p) {
  return activeRune(p) === 'sixthsense' ? RUNES.sixthsense.n.vision : VISION.hiderRadius;
}

// Heartbeat intensity for hiders: 0 (calm) .. 1 (seeker right next to you). Gives a warning, not a position.
export function heartLevel(game, p) {
  let best = Infinity;
  for (const k of game.seekers()) best = Math.min(best, Math.hypot(k.x - p.x, k.y - p.y));
  if (!Number.isFinite(best)) return 0;
  return Math.max(0, Math.min(1, 1 - (best - 2) / 14));
}

export function rippleVisibleTo(r, viewer) {
  const rune = activeRune(viewer);
  // ripples are kept a while longer than they are shown, for Bloodhound
  if (r.age >= r.ttl && !(rune === 'bloodhound' && viewer.role === 'seeker' && r.src === 'hider')) return false;
  if (r.by === viewer.id) return true;
  if (r.kind === 'sneak') return viewer.role === 'seeker' && rune === 'keenears';
  if (viewer.role === 'seeker') return r.src === 'hider' || r.kind === 'echo';
  return r.src === 'seeker' && (r.r >= 4 || r.kind === 'door' || r.kind === 'echo');
}

export function observe(game, id) {
  const s = game.state;
  const me = s.players[id];
  if (!me) return null;
  const players = [];
  for (const p of Object.values(s.players)) {
    if (p.id === id) continue;
    if (!canSee(game, me, p)) continue;
    players.push(playerEntry(game, p));
  }
  const seeker = me.role === 'seeker';
  const rune = activeRune(me);
  // Mirror Image copies look exactly like their owner to seekers (unless the owner is in view as well)
  if (seeker) {
    for (const m of s.mirrors) {
      if (m.owner === id || players.some((q) => q.id === m.owner)) continue;
      if (!canSee(game, me, { id: 'mirror', x: m.x, y: m.y, role: 'hider', idleTime: 0 })) continue;
      players.push({ id: m.owner, x: round(m.x), y: round(m.y), aim: round(m.aim), role: 'hider', mode: 'idle', wide: false });
    }
  }
  // Sixth Sense: direction of a seeker whose light is on you
  let watched = null;
  if (!seeker && rune === 'sixthsense' && s.phase === 'play') {
    let best = Infinity;
    for (const k of game.seekers()) {
      const d = (k.x - me.x) ** 2 + (k.y - me.y) ** 2;
      if (d < best && canSee(game, k, me)) {
        best = d;
        watched = round(Math.atan2(k.y - me.y, k.x - me.x));
      }
    }
  }
  const myMirror = s.mirrors.find((m) => m.owner === id);
  let traps = [];
  if (seeker) traps = s.traps;
  else if (rune === 'trapsense') traps = s.traps.filter((t) => (t.x - me.x) ** 2 + (t.y - me.y) ** 2 <= RUNES.trapsense.n.range ** 2);
  // Tracker: footprints in your flashlight
  let prints = [];
  if (seeker && rune === 'tracker' && s.prints.length) {
    const cone = game.coneOf(me);
    prints = s.prints.filter((f) => {
      const d2 = (f.x - me.x) ** 2 + (f.y - me.y) ** 2;
      if (d2 > cone.range ** 2) return false;
      if (d2 > VISION.ambient ** 2 && angleDiff(Math.atan2(f.y - me.y, f.x - me.x), me.aim) > cone.half) return false;
      return game.map.los(me.x, me.y, f.x, f.y, { bushes: true });
    }).map((f) => ({ x: round(f.x), y: round(f.y), aim: round(f.aim), age: round(f.age), ttl: f.ttl }));
  }
  const cone = seeker ? game.coneOf(me) : null;
  return {
    tick: s.tick,
    phase: s.phase,
    timeLeft: round(game.timeLeft),
    headstartLeft: round(game.headstartLeft),
    finalHush: game.finalHush,
    you: {
      id: me.id, role: me.role, x: round(me.x), y: round(me.y), aim: round(me.aim), stamina: Math.round(me.stamina),
      item: me.item, mode: me.mode, frozen: !!me.frozen, seq: me.lastSeq,
      barricadeCd: round(me.barricadeCd || 0), boostLeft: round(me.boostLeft || 0),
      rune, runeCd: round(me.runeCd || 0), mods: me.mods, pounceLeft: round(me.pounceLeft || 0), pounceWind: round(me.pounceWind || 0),
      vision: seeker ? null : hiderVision(me), cone: cone && { range: cone.range, half: round(cone.half) }, lantern: rune === 'lantern',
      watched, mirror: myMirror ? { x: round(myMirror.x), y: round(myMirror.y), left: round(myMirror.left) } : null,
      secondWindUsed: !!me.secondWindUsed, slipUsed: !!me.slipUsed,
      barricadeUp: s.barricades.some((b) => b.owner === me.id),
      slowLeft: round(me.slowLeft), softLeft: round(me.softLeft), calmLeft: round(me.calmLeft), wideLeft: round(me.wideLeft),
      still: me.role === 'hider' ? round(me.stillTime) : 0,
      heartbeatIn: me.role === 'hider' && me.calmLeft <= 0 ? round(Math.max(0, game.heartbeatAfter(me) - me.stillTime)) : null,
      heart: me.role === 'hider' ? round(heartLevel(game, me)) : 0,
      catches: me.catches,
    },
    players,
    ripples: s.ripples.filter((r) => rippleVisibleTo(r, me)).map((r) => ({ id: r.id, x: round(r.x), y: round(r.y), r: r.r, age: round(r.age), ttl: r.age >= r.ttl || (rune === 'bloodhound' && seeker && r.src === 'hider') ? r.keep : r.ttl, kind: r.kind })),
    pads: s.pads.map((p) => ({ id: p.id, x: p.x, y: p.y, item: p.item, side: p.side, readyIn: Math.ceil(p.readyIn) })),
    smokes: s.smokes.map((o) => ({ id: o.id, x: round(o.x), y: round(o.y), r: o.r, left: round(o.left) })),
    flares: s.flares.map((o) => ({ id: o.id, x: round(o.x), y: round(o.y), r: o.r, left: round(o.left) })),
    traps: traps.map((t) => ({ id: t.id, x: round(t.x), y: round(t.y) })),
    prints,
    darkLamps: s.darkLamps.map((d) => d.i),
    markers: seeker ? s.markers.map((m) => ({ by: m.by, x: round(m.x), y: round(m.y), left: round(m.left) })) : [],
    echoes: seeker ? s.echoes.map((e) => ({ x: round(e.x), y: round(e.y), left: round(e.left) })) : [],
    // Barricades are physical and loud to build, so everyone knows where they are (needed for collision prediction too).
    barricades: s.barricades.map((b) => ({ id: b.id, tx: b.tx, ty: b.ty, left: round(b.left), progress: round(b.progress / (b.breakTime ?? BARRICADE.breakTime)), mine: b.owner === me.id })),
    counts: { hiders: game.hiders().length, seekers: game.seekers().length },
  };
}

function round(v) {
  return Math.round(v * 100) / 100;
}

// What others see of a player: position, aim, and how their flashlight looks (seekers).
function playerEntry(game, p) {
  const e = { id: p.id, x: round(p.x), y: round(p.y), aim: round(p.aim), role: p.role, mode: p.mode, wide: p.wideLeft > 0 };
  if (p.role === 'seeker') {
    const c = game.coneOf(p);
    e.cr = c.range;
    e.ch = round(c.half);
    if (activeRune(p) === 'lantern') e.lantern = true;
  }
  return e;
}
