// Pure, deterministic game simulation. No I/O, no timers, no randomness.
// The session layer feeds inputs and calls step(); state is fully serializable for snapshots.
import {
  DT, ROUND_SECONDS, HEADSTART_SECONDS, FINAL_HUSH_SECONDS, CATCH_DISTANCE, NOISE_BASE, NOISE_INTERVAL,
  NOISE_MIN, RIPPLE_TTL, HEARTBEAT, ITEMS, ITEM_PICKUP_RADIUS, PAD_RESPAWN, MARKER_TTL, STAMINA, LATE_CATCH_COUNT, LATE_CATCH_WINDOW,
  PLAYER_RADIUS, BARRICADE, CATCH_REWARD } from '../shared/constants.js';
import { stepMovement } from '../shared/physics.js';
import { pickBarricadeTile, tileDist2 } from '../shared/map.js';
import { RUNES, activeRune, seekerCone } from '../shared/runes.js';

// Per-player fields added with runes (also filled in for snapshots from older versions).
const RUNE_FIELDS = { runeCd: 0, secondWindUsed: false, slipUsed: false, graceLeft: 0, pounceWind: 0, pounceLeft: 0, strobeLeft: 0, idleTime: 0, printCd: 0 };

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

function clampToRange(from, x, y, range) {
  const dx = x - from.x, dy = y - from.y;
  const d = Math.hypot(dx, dy);
  if (!Number.isFinite(d)) return { x: from.x, y: from.y };
  if (d <= range) return { x, y };
  return { x: from.x + (dx / d) * range, y: from.y + (dy / d) * range };
}

export class Game {
  /**
   * @param {import('../shared/map.js').GameMap} map
   * @param {object} opts { id, playerIds, seekerIds, roundSeconds, headstart, runes: { [id]: { hider, seeker } } }
   */
  constructor(map, opts) {
    this.map = map.withOverlay(); // barricades of this game
    this.events = [];
    this.inputs = new Map();
    this.actions = [];
    if (opts.state) {
      this.state = opts.state;
      // snapshots from before barricades existed
      this.state.barricades ??= [];
      for (const k of ['mirrors', 'darkLamps', 'prints']) this.state[k] ??= [];
      for (const p of Object.values(this.state.players)) {
        p.barricadeCd ??= 0;
        p.boostLeft ??= 0;
        p.runes ??= {};
        for (const [k, v] of Object.entries(RUNE_FIELDS)) p[k] ??= v;
      }
      this.map.setBarricades(this.state.barricades);
      return;
    }
    const seekerSet = new Set(opts.seekerIds);
    const players = {};
    let hi = 0, si = 0;
    for (const id of opts.playerIds) {
      const seeker = seekerSet.has(id);
      const sp = seeker
        ? map.spawns.seekers[si++ % map.spawns.seekers.length]
        : map.spawns.hiders[hi++ % map.spawns.hiders.length];
      players[id] = {
        id, role: seeker ? 'seeker' : 'hider', startRole: seeker ? 'seeker' : 'hider',
        x: sp.x, y: sp.y, aim: seeker ? -Math.PI / 2 : 0, stamina: STAMINA.max, mode: 'idle', lastMode: 'idle',
        item: null, caughtAt: null, caughtBy: null, catches: 0,
        slowLeft: 0, softLeft: 0, calmLeft: 0, wideLeft: 0, barricadeCd: 0, boostLeft: 0,
        anchorX: sp.x, anchorY: sp.y, stillTime: 0, heartCd: 0, finalCd: 0, noiseCd: 0,
        tileKey: -1, lastSeq: 0,
        runes: { ...(opts.runes?.[id] || {}) }, ...RUNE_FIELDS,
      };
      players[id].mods = this.modsFor(players[id], players);
      players[id].stamina = players[id].mods.staminaMax;
    }
    this.state = {
      id: opts.id,
      mapId: map.id,
      roundSeconds: opts.roundSeconds ?? ROUND_SECONDS,
      headstart: opts.headstart ?? HEADSTART_SECONDS,
      tick: 0,
      time: 0,
      phase: 'headstart',
      winner: null,
      initialHiders: opts.playerIds.length - seekerSet.size,
      lastHiderBonus: false,
      players,
      pads: map.pads.map((p) => ({ ...p, side: ITEMS[p.item].side, readyIn: 0 })),
      ripples: [],
      pending: [],
      smokes: [],
      flares: [],
      traps: [],
      markers: [],
      echoes: [],
      barricades: [],
      mirrors: [], // Mirror Image copies
      darkLamps: [], // Blackout: { i: lamp index, left }
      prints: [], // Tracker footprints
      nextId: 1,
    };
  }

  static fromSnapshot(map, state) {
    return new Game(map, { state: structuredClone(state) });
  }

  serialize() {
    return structuredClone(this.state);
  }

  get endTime() {
    return this.state.headstart + this.state.roundSeconds;
  }
  get timeLeft() {
    return Math.max(0, this.endTime - this.state.time);
  }
  get headstartLeft() {
    return Math.max(0, this.state.headstart - this.state.time);
  }
  get finalHush() {
    return this.state.phase === 'play' && this.timeLeft <= FINAL_HUSH_SECONDS;
  }

  hiders() {
    return Object.values(this.state.players).filter((p) => p.role === 'hider');
  }
  seekers() {
    return Object.values(this.state.players).filter((p) => p.role === 'seeker');
  }

  rune(p) {
    return activeRune(p);
  }

  // Movement/stamina modifiers from the player's current rune (see shared/physics.js).
  modsFor(p, players = this.state.players) {
    const m = { speed: 1, sprint: 1, sneak: 1, regen: 1, drain: 1, staminaMax: STAMINA.max, boost: CATCH_REWARD.speedMul };
    const r = activeRune(p);
    const n = RUNES[r]?.n;
    switch (r) {
      case 'secondwind': m.staminaMax = n.maxStamina; break;
      case 'coldblood': m.regen = n.regen; break;
      case 'lightfeet': m.sprint = n.sprint; break;
      case 'trapsense': m.sneak = n.sneak; break;
      case 'laststand':
        m.staminaMax = n.maxStamina;
        if (this.state && this.finalHush) m.speed = n.speed;
        break;
      case 'wrecker': m.drain = n.drain; break;
      case 'feast':
        m.boost = n.speedMul;
        if (!p.catches) m.speed = n.hungry;
        break;
      case 'marksman': m.speed = n.speed; break;
    }
    if (p.role === 'seeker') {
      const pl = RUNES.packleader.n;
      for (const q of Object.values(players)) {
        if (q.role === 'seeker' && activeRune(q) === 'packleader' && dist2(p, q) <= pl.range ** 2) {
          m.speed *= pl.speed;
          break;
        }
      }
    }
    return m;
  }

  // Lamps (minus the ones a Blackout switched off) and flares.
  isLit(x, y) {
    const s = this.state;
    const dark = s.darkLamps;
    const lamps = this.map.lamps;
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      if ((x - l.x) ** 2 + (y - l.y) ** 2 <= l.r * l.r && !dark.some((d) => d.i === i)) return true;
    }
    for (const f of s.flares) if ((x - f.x) ** 2 + (y - f.y) ** 2 <= f.r * f.r) return true;
    return false;
  }

  heartbeatAfter(p) {
    const r = activeRune(p);
    return r === 'coldblood' || r === 'chameleon' ? RUNES[r].n.stillAfter : HEARTBEAT.stillAfter;
  }

  coneOf(p) {
    return seekerCone(activeRune(p), p);
  }

  setInput(id, input) {
    if (!this.state.players[id]) return;
    this.inputs.set(id, input);
  }
  queueAction(id, action) {
    if (!this.state.players[id]) return;
    this.actions.push({ id, ...action });
  }

  addRipple(x, y, r, kind, src, by) {
    // hider ripples are kept twice as long for seekers with Bloodhound (others only see them for RIPPLE_TTL)
    this.state.ripples.push({ id: this.state.nextId++, x, y, r, age: 0, ttl: RIPPLE_TTL, keep: src === 'hider' ? RIPPLE_TTL * RUNES.bloodhound.n.ttl : RIPPLE_TTL, kind, src, by });
  }

  step(dt = DT) {
    const s = this.state;
    if (s.phase === 'ended') return;
    this.events = [];
    s.tick++;
    s.time += dt;

    if (s.phase === 'headstart' && s.time >= s.headstart) {
      s.phase = 'play';
      this.events.push({ type: 'phase', phase: 'play' });
    }

    // timers & ephemeral objects
    for (const list of ['ripples', 'smokes', 'flares', 'markers', 'echoes', 'traps', 'mirrors', 'darkLamps', 'prints']) {
      s[list] = s[list].filter((o) => {
        if ('ttl' in o) {
          o.age += dt;
          return o.age < (o.keep ?? o.ttl);
        }
        o.left -= dt;
        return o.left > 0;
      });
    }
    s.pending = s.pending.filter((pe) => {
      pe.at -= dt;
      if (pe.at > 0) return true;
      this.addRipple(pe.x, pe.y, pe.r, pe.kind, pe.src, pe.by);
      return false;
    });
    for (const pad of s.pads) if (pad.readyIn > 0) pad.readyIn = Math.max(0, pad.readyIn - dt);

    // movement + noise
    for (const p of Object.values(s.players)) {
      for (const k of ['slowLeft', 'softLeft', 'calmLeft', 'wideLeft', 'barricadeCd', 'boostLeft', 'runeCd', 'graceLeft', 'pounceLeft', 'strobeLeft']) if (p[k] > 0) p[k] = Math.max(0, p[k] - dt);
      if (p.pounceWind > 0) {
        p.pounceWind -= dt;
        if (p.pounceWind <= 1e-9) {
          p.pounceWind = 0;
          p.pounceLeft = RUNES.pounce.n.duration;
        }
      }
      p.mods = this.modsFor(p);
      if (p.stamina > p.mods.staminaMax) p.stamina = p.mods.staminaMax;
      const input = this.inputs.get(p.id) || { dx: 0, dy: 0, mode: 'walk' };
      if (Number.isFinite(input.aim)) p.aim = input.aim;
      if (input.seq) p.lastSeq = input.seq;
      p.frozen = p.role === 'seeker' && s.phase === 'headstart';
      p.mode = stepMovement(this.map, p, input, dt);
      p.idleTime = p.mode === 'idle' ? p.idleTime + dt : 0;
      if (activeRune(p) === 'secondwind' && !p.secondWindUsed && p.stamina <= 0 && s.phase === 'play') {
        p.secondWindUsed = true;
        p.stamina = RUNES.secondwind.n.refill;
        this.events.push({ type: 'secondWind', id: p.id });
      }
      this.noise(p, dt);
      this.footprints(p, dt);
    }

    // actions (item use, markers)
    const actions = this.actions;
    this.actions = [];
    for (const a of actions) this.applyAction(a);
    this.updateBarricades(dt);

    if (s.phase === 'play') {
      this.pickups();
      this.trapsCheck();
      this.heartbeats(dt);
      this.mirrorsCheck();
      this.catches();
      this.checkEnd();
    } else {
      this.pickups();
    }
  }

  noise(p, dt) {
    const s = this.state;
    p.noiseCd = Math.max(0, p.noiseCd - dt);
    const tx = Math.floor(p.x), ty = Math.floor(p.y);
    const key = ty * this.map.w + tx;
    const tile = this.map.tile(tx, ty);
    if (key !== p.tileKey) {
      if (p.tileKey !== -1 && tile.door && p.mode !== 'idle' && !(p.frozen)) {
        this.addRipple(tx + 0.5, ty + 0.5, 3, 'door', p.role, p.id);
      }
      p.tileKey = key;
    }
    if (p.mode === 'idle' || p.frozen) return;
    if (p.mode === 'sprint' && p.softLeft > 0) return;
    let loud = NOISE_BASE[p.mode] * (tile.noiseMul ?? 1) + (tile.noiseAdd ?? 0) * (p.mode === 'sneak' ? 0.6 : 1);
    if (p.mode === 'walk' && activeRune(p) === 'lightfeet') loud *= RUNES.lightfeet.n.walkNoise;
    if (p.noiseCd > 0) return;
    if (loud >= NOISE_MIN) {
      this.addRipple(p.x, p.y, loud, 'step', p.role, p.id);
      p.noiseCd = NOISE_INTERVAL;
    } else if (p.role === 'hider' && p.mode === 'sneak' && s.phase === 'play' && this.seekers().some((k) => activeRune(k) === 'keenears')) {
      this.addRipple(p.x, p.y, RUNES.keenears.n.noise, 'sneak', 'hider', p.id); // only Keen Ears seekers see these
      p.noiseCd = NOISE_INTERVAL;
    }
  }

  // Tracker: moving hiders leave footprints (only recorded while a seeker with Tracker is in the game).
  footprints(p, dt) {
    const s = this.state;
    if (p.role !== 'hider' || s.phase !== 'play' || p.mode === 'idle') return;
    p.printCd -= dt;
    if (p.printCd > 0) return;
    if (!this.seekers().some((k) => activeRune(k) === 'tracker')) return;
    s.prints.push({ x: p.x, y: p.y, aim: Math.atan2(Math.sin(p.aim), Math.cos(p.aim)), age: 0, ttl: RUNES.tracker.n.ttl, by: p.id });
    p.printCd = RUNES.tracker.n.every;
  }

  applyAction(a) {
    const s = this.state;
    const p = s.players[a.id];
    if (!p) return;
    if (a.type === 'marker') {
      if (p.role !== 'seeker' || !Number.isFinite(a.x) || !Number.isFinite(a.y)) return;
      s.markers = s.markers.filter((m) => m.by !== p.id);
      s.markers.push({ by: p.id, x: a.x, y: a.y, left: MARKER_TTL });
      return;
    }
    if (a.type === 'barricade') {
      this.buildBarricade(p, a);
      return;
    }
    if (a.type === 'rune') {
      this.useRune(p, a);
      return;
    }
    if (a.type !== 'use' || !p.item || p.frozen) return;
    const def = ITEMS[p.item];
    if (def.side !== p.role) return;
    const tx = Number.isFinite(a.x) ? a.x : p.x;
    const ty = Number.isFinite(a.y) ? a.y : p.y;
    const item = p.item;
    p.item = null;
    switch (item) {
      case 'decoy': {
        const t = clampToRange(p, tx, ty, def.range);
        for (let i = 0; i < 3; i++) {
          s.pending.push({ at: i * 0.55, x: t.x + (i - 1) * 0.6, y: t.y + (i % 2) * 0.4, r: 4.5, kind: 'step', src: 'hider', by: null });
        }
        break;
      }
      case 'smoke': {
        const t = clampToRange(p, tx, ty, def.range);
        s.smokes.push({ id: s.nextId++, x: t.x, y: t.y, r: def.radius, left: def.duration });
        break;
      }
      case 'softshoes':
        p.softLeft = def.duration;
        break;
      case 'calm':
        p.calmLeft = def.duration;
        p.stillTime = 0;
        p.heartCd = 0;
        break;
      case 'flare': {
        const t = clampToRange(p, tx, ty, def.range);
        s.flares.push({ id: s.nextId++, x: t.x, y: t.y, r: def.radius, left: def.duration });
        break;
      }
      case 'trap':
        s.traps.push({ id: s.nextId++, x: p.x, y: p.y, left: def.lifetime, owner: p.id });
        break;
      case 'widebeam':
        p.wideLeft = def.duration;
        break;
      case 'echo':
        for (const h of this.hiders()) {
          if (h.calmLeft > 0) continue;
          if (dist2(h, p) <= def.radius ** 2) s.echoes.push({ x: h.x, y: h.y, left: def.duration });
        }
        this.addRipple(p.x, p.y, def.radius, 'echo', 'seeker', p.id);
        break;
    }
    this.events.push({ type: 'use', id: p.id, item });
  }

  // Active runes (F). a: { x, y } aim point (Dash without movement goes that way).
  useRune(p, a) {
    const s = this.state;
    const key = activeRune(p);
    const def = RUNES[key];
    if (!def || def.type !== 'active' || p.runeCd > 0 || s.phase !== 'play' || p.frozen) return;
    const n = def.n;
    switch (key) {
      case 'dash': {
        const inp = this.inputs.get(p.id) || {};
        let dx = +inp.dx || 0, dy = +inp.dy || 0;
        if (Math.hypot(dx, dy) < 0.01) {
          const ax = Number.isFinite(a.x) ? a.x - p.x : Math.cos(p.aim), ay = Number.isFinite(a.y) ? a.y - p.y : Math.sin(p.aim);
          dx = ax;
          dy = ay;
        }
        const len = Math.hypot(dx, dy) || 1;
        const to = this.map.move(p.x, p.y, (dx / len) * n.distance, (dy / len) * n.distance);
        p.x = to.x;
        p.y = to.y;
        this.addRipple(p.x, p.y, n.noise, 'dash', 'hider', p.id);
        break;
      }
      case 'mirror':
        s.mirrors = s.mirrors.filter((m) => m.owner !== p.id);
        s.mirrors.push({ id: s.nextId++, owner: p.id, x: p.x, y: p.y, aim: p.aim, left: n.duration });
        break;
      case 'blackout': {
        const lamps = this.map.lamps;
        let any = false;
        for (let i = 0; i < lamps.length; i++) {
          if ((lamps[i].x - p.x) ** 2 + (lamps[i].y - p.y) ** 2 > n.range ** 2) continue;
          s.darkLamps = s.darkLamps.filter((d) => d.i !== i);
          s.darkLamps.push({ i, left: n.duration });
          any = true;
        }
        if (!any) return; // nothing to switch off: keep the cooldown
        this.addRipple(p.x, p.y, n.noise, 'blackout', 'hider', p.id);
        break;
      }
      case 'chill': {
        let target = null, best = n.range ** 2;
        for (const k of this.seekers()) {
          const d = dist2(k, p);
          if (d <= best && this.map.los(p.x, p.y, k.x, k.y)) {
            best = d;
            target = k;
          }
        }
        if (!target) return;
        target.slowLeft = Math.max(target.slowLeft, n.slow);
        this.addRipple(p.x, p.y, n.noise, 'chill', 'hider', p.id);
        this.events.push({ type: 'chilled', id: target.id, by: p.id });
        break;
      }
      case 'pounce':
        p.pounceWind = n.windup;
        this.addRipple(p.x, p.y, n.noise, 'pounce', 'seeker', p.id);
        break;
      case 'startle':
        this.addRipple(p.x, p.y, n.noise, 'shout', 'seeker', p.id);
        for (const h of this.hiders()) {
          if (h.mode !== 'idle' && dist2(h, p) <= n.range ** 2) this.addRipple(h.x, h.y, n.hiderNoise, 'startle', 'hider', h.id);
        }
        break;
      case 'strobe': {
        p.strobeLeft = n.duration;
        const cone = this.coneOf(p);
        for (const h of this.hiders()) {
          if (dist2(h, p) > cone.range ** 2) continue;
          if (angleDiff(Math.atan2(h.y - p.y, h.x - p.x), p.aim) > cone.half) continue;
          if (!this.map.los(p.x, p.y, h.x, h.y, { bushes: true })) continue;
          h.slowLeft = Math.max(h.slowLeft, n.slow);
        }
        this.addRipple(p.x, p.y, n.noise, 'strobe', 'seeker', p.id);
        break;
      }
      default:
        return;
    }
    p.runeCd = def.cooldown;
    this.events.push({ type: 'rune', id: p.id, rune: key });
  }

  // Mirror Image: a seeker touching a copy pops it (and learns it was fake). Caught owners lose theirs.
  mirrorsCheck() {
    const s = this.state;
    if (!s.mirrors.length) return;
    const seekers = this.seekers();
    s.mirrors = s.mirrors.filter((m) => {
      if (s.players[m.owner]?.role !== 'hider') return false;
      for (const k of seekers) {
        if (dist2(m, k) > this.catchReach(k) ** 2 || !this.map.los(k.x, k.y, m.x, m.y)) continue;
        this.addRipple(m.x, m.y, 3, 'pop', 'hider', null);
        this.events.push({ type: 'mirrorPopped', id: k.id, owner: m.owner });
        return false;
      }
      return true;
    });
  }

  catchReach(k) {
    return activeRune(k) === 'marksman' ? RUNES.marksman.n.reach : CATCH_DISTANCE;
  }

  // a: { x, y } where the hider aims. Uses that tile if possible, otherwise the closest allowed tile within reach.
  buildBarricade(p, a) {
    const s = this.state;
    const carp = activeRune(p) === 'carpenter' ? RUNES.carpenter.n : null;
    const cost = carp ? carp.cost : BARRICADE.cost;
    if (p.role !== 'hider' || s.phase !== 'play' || p.barricadeCd > 0 || p.stamina < cost) return;
    if (s.barricades.some((b) => b.owner === p.id)) return;
    const ax = Number.isFinite(a.x) ? a.x : p.x + Math.cos(p.aim);
    const ay = Number.isFinite(a.y) ? a.y : p.y + Math.sin(p.aim);
    const players = Object.values(s.players);
    const spot = pickBarricadeTile(this.map, p, ax, ay, (tx, ty) =>
      !players.some((q) => tileDist2(q.x, q.y, tx, ty) < (PLAYER_RADIUS + 0.02) ** 2) &&
      !s.pads.some((pad) => Math.floor(pad.x) === tx && Math.floor(pad.y) === ty));
    if (!spot) return;
    const b = {
      id: s.nextId++, tx: spot.tx, ty: spot.ty, x: spot.tx + 0.5, y: spot.ty + 0.5, owner: p.id,
      left: carp ? carp.lifetime : BARRICADE.lifetime, breakTime: carp ? carp.breakTime : BARRICADE.breakTime, progress: 0, noiseCd: 0,
    };
    s.barricades.push(b);
    this.map.setBarricades(s.barricades);
    p.stamina -= cost;
    p.barricadeCd = BARRICADE.cooldown;
    this.addRipple(b.x, b.y, carp ? carp.buildNoise : BARRICADE.buildNoise, 'build', 'hider', p.id);
    this.events.push({ type: 'barricade', id: p.id, tx: b.tx, ty: b.ty });
  }

  // Seekers pushing into a barricade break it (noisy). Unattended ones slowly recover, and they fall apart in time.
  updateBarricades(dt) {
    const s = this.state;
    if (!s.barricades.length) return;
    const before = s.barricades.length;
    const pushers = s.phase === 'play' ? this.seekers().filter((k) => !k.frozen) : [];
    s.barricades = s.barricades.filter((b) => {
      b.left -= dt;
      if (b.left <= 0) return false;
      let pushing = 0, by = null, loud = false;
      for (const k of pushers) {
        const inp = this.inputs.get(k.id);
        if (!inp) continue;
        const ix = +inp.dx || 0, iy = +inp.dy || 0;
        const len = Math.hypot(ix, iy);
        if (len < 0.01 || tileDist2(k.x, k.y, b.tx, b.ty) > (PLAYER_RADIUS + 0.2) ** 2) continue;
        const ox = b.x - k.x, oy = b.y - k.y;
        if (((ix * ox + iy * oy) / len / (Math.hypot(ox, oy) || 1)) < 0.3) continue;
        const wrecker = activeRune(k) === 'wrecker';
        pushing += wrecker ? RUNES.wrecker.n.breakSpeed : 1;
        if (!wrecker) loud = true;
        by = k.id;
      }
      if (!pushing) {
        b.progress = Math.max(0, b.progress - dt * 0.5);
        b.noiseCd = 0;
        return true;
      }
      b.progress += dt * pushing;
      if (b.progress >= (b.breakTime ?? BARRICADE.breakTime)) {
        this.addRipple(b.x, b.y, loud ? BARRICADE.brokenNoise : 3, 'break', 'seeker', by);
        this.events.push({ type: 'barricadeBroken', id: by, owner: b.owner });
        return false;
      }
      b.noiseCd -= dt;
      if (b.noiseCd <= 0 && loud) {
        this.addRipple(b.x, b.y, BARRICADE.breakNoise, 'break', 'seeker', by);
        b.noiseCd = BARRICADE.breakNoiseEvery;
      }
      return true;
    });
    if (s.barricades.length !== before) this.map.setBarricades(s.barricades);
  }

  pickups() {
    const s = this.state;
    for (const pad of s.pads) {
      if (pad.readyIn > 0) continue;
      for (const p of Object.values(s.players)) {
        if (p.item || p.role !== pad.side || p.frozen || activeRune(p) === 'slippery') continue;
        if (dist2(p, pad) <= ITEM_PICKUP_RADIUS ** 2) {
          p.item = pad.item;
          pad.readyIn = PAD_RESPAWN;
          this.events.push({ type: 'pickup', id: p.id, item: pad.item, pad: pad.id });
          break;
        }
      }
    }
  }

  trapsCheck() {
    const s = this.state;
    s.traps = s.traps.filter((t) => {
      for (const h of this.hiders()) {
        if (dist2(h, t) <= ITEMS.trap.radius ** 2) {
          h.slowLeft = 3;
          this.addRipple(h.x, h.y, 8, 'trap', 'hider', h.id);
          this.events.push({ type: 'trap', id: h.id, owner: t.owner });
          return false;
        }
      }
      return true;
    });
  }

  heartbeats(dt) {
    const final = this.finalHush;
    for (const h of this.hiders()) {
      if ((h.x - h.anchorX) ** 2 + (h.y - h.anchorY) ** 2 > HEARTBEAT.anchorRadius ** 2) {
        h.anchorX = h.x;
        h.anchorY = h.y;
        h.stillTime = 0;
      } else {
        h.stillTime += dt;
      }
      if (final) {
        h.finalCd -= dt;
        if (h.finalCd <= 0) {
          this.addRipple(h.x, h.y, HEARTBEAT.finalRadius, 'heart', 'hider', h.id);
          h.finalCd = activeRune(h) === 'laststand' ? RUNES.laststand.n.finalInterval : HEARTBEAT.finalInterval;
        }
        continue;
      }
      if (h.calmLeft > 0) continue;
      if (h.stillTime >= this.heartbeatAfter(h)) {
        h.heartCd -= dt;
        if (h.heartCd <= 0) {
          this.addRipple(h.x, h.y, HEARTBEAT.radius, 'heart', 'hider', h.id);
          h.heartCd = HEARTBEAT.interval;
        }
      } else {
        h.heartCd = 0;
      }
    }
  }

  catches() {
    const s = this.state;
    const seekers = this.seekers();
    for (const h of this.hiders()) {
      if (h.graceLeft > 0) continue;
      for (const k of seekers) {
        if (dist2(h, k) > this.catchReach(k) ** 2) continue;
        if (!this.map.los(k.x, k.y, h.x, h.y)) continue;
        if (activeRune(h) === 'slippery' && !h.slipUsed) {
          const n = RUNES.slippery.n;
          h.slipUsed = true;
          h.graceLeft = n.grace;
          h.boostLeft = Math.max(h.boostLeft, n.boost);
          this.addRipple(h.x, h.y, n.noise, 'slip', 'hider', h.id);
          this.events.push({ type: 'slipped', id: h.id, by: k.id });
          break;
        }
        h.role = 'seeker';
        h.caughtAt = s.time;
        h.caughtBy = k.id;
        h.item = null;
        h.calmLeft = 0;
        h.softLeft = 0;
        h.boostLeft = 0;
        h.mods = this.modsFor(h); // their seeker rune takes over
        h.stamina = Math.min(h.stamina, h.mods.staminaMax);
        k.catches++;
        k.mods = this.modsFor(k);
        k.stamina = k.mods.staminaMax; // the hunter "eats": full stamina and a short burst of speed
        k.boostLeft = activeRune(k) === 'feast' ? RUNES.feast.n.boost : CATCH_REWARD.boost;
        this.events.push({ type: 'caught', id: h.id, by: k.id });
        break;
      }
    }
    const left = this.hiders();
    if (left.length === 1 && s.initialHiders > 1 && !s.lastHiderBonus) {
      s.lastHiderBonus = true;
      left[0].calmLeft = ITEMS.calm.duration;
      left[0].stillTime = 0;
      this.events.push({ type: 'lastHider', id: left[0].id });
    }
  }

  checkEnd() {
    const s = this.state;
    if (this.hiders().length === 0) this.end('seekers');
    else if (s.time >= this.endTime) this.end('hiders');
  }

  end(winner) {
    this.state.phase = 'ended';
    this.state.winner = winner;
    this.events.push({ type: 'end', winner });
  }

  // Match score per player in [0,1] used for ELO and bot fitness.
  scores() {
    const s = this.state;
    const out = {};
    const caught = Object.values(s.players).filter((p) => p.startRole === 'hider' && p.caughtAt !== null).length;
    const frac = s.initialHiders ? caught / s.initialHiders : 0;
    for (const p of Object.values(s.players)) {
      if (p.startRole === 'seeker') out[p.id] = frac;
      else if (p.caughtAt === null) out[p.id] = 1;
      else {
        const survived = Math.max(0, p.caughtAt - s.headstart) / s.roundSeconds;
        out[p.id] = Math.min(0.6, 0.45 * Math.min(1, survived) + 0.1 * p.catches);
      }
    }
    return out;
  }

  // For ranked: the starting hiders that were caught, and for the last LATE_CATCH_COUNT of them (if caught within
  // the last LATE_CATCH_WINDOW seconds) their late rank: 1 = caught last, 2 = second to last, ...
  catchInfo() {
    const s = this.state;
    const end = s.headstart + s.roundSeconds;
    const caught = Object.values(s.players)
      .filter((p) => p.startRole === 'hider' && p.caughtAt !== null)
      .sort((a, b) => b.caughtAt - a.caughtAt);
    const out = {};
    caught.forEach((p, i) => {
      const late = i < LATE_CATCH_COUNT && end - p.caughtAt <= LATE_CATCH_WINDOW;
      out[p.id] = { caught: true, lateRank: late ? i + 1 : 0 };
    });
    return out;
  }

}
