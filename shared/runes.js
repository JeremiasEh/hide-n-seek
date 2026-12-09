// Runes: every player picks one hider rune and one seeker rune. The hider rune works while you hide, the seeker rune
// while you seek (also as a Shade). Each rune gives something and costs something. Runes unlock with player level
// (ranked only, see levels.js): level 1 has one basic rune per side, every level up unlocks the next one
// (even levels: hider, odd levels: seeker).
// type: 'passive' (always on) or 'active' (F, with cooldown in seconds). `n` holds the numbers the simulation uses.

export const RUNES = {
  // ---------------- hider ----------------
  secondwind: {
    side: 'hider', level: 1, icon: '🌬️', name: 'Second Wind', type: 'passive',
    effect: 'Once per round, when your stamina runs out it refills to 60.',
    cost: 'Max stamina 85 instead of 100.',
    n: { refill: 60, maxStamina: 85 },
  },
  coldblood: {
    side: 'hider', level: 2, icon: '🫥', name: 'Cold Blood', type: 'passive',
    effect: 'Your heartbeat starts after 35 s of standing still instead of 20 s.',
    cost: 'Stamina refills 25 % slower.',
    n: { stillAfter: 35, regen: 0.75 },
  },
  dash: {
    side: 'hider', level: 4, icon: '💨', name: 'Dash', type: 'active', cooldown: 30,
    effect: 'Burst 2.5 tiles in the direction you are moving (or aiming).',
    cost: 'Loud landing: a big ripple where you end up.',
    n: { distance: 2.5, noise: 5 },
  },
  carpenter: {
    side: 'hider', level: 6, icon: '🔨', name: 'Carpenter', type: 'passive',
    effect: 'Barricades cost 15 stamina, last 60 s and take 3 s to break.',
    cost: 'Building is twice as loud.',
    n: { cost: 15, lifetime: 60, breakTime: 3, buildNoise: 8 },
  },
  sixthsense: {
    side: 'hider', level: 8, icon: '👁️', name: 'Sixth Sense', type: 'passive',
    effect: 'A warning shows where it comes from whenever a seeker\'s flashlight is on you, even if you can\'t see them.',
    cost: 'You see 3.5 tiles around you instead of 4.5.',
    n: { vision: 3.5 },
  },
  mirror: {
    side: 'hider', level: 10, icon: '🪞', name: 'Mirror Image', type: 'active', cooldown: 45,
    effect: 'Leave a still copy of yourself for 8 s. Seekers see it like a real hider until one touches it.',
    cost: 'It stays where you stood, so a seeker checking it is close to your trail.',
    n: { duration: 8 },
  },
  lightfeet: {
    side: 'hider', level: 12, icon: '🍃', name: 'Light Feet', type: 'passive',
    effect: 'Your walking steps are 40 % quieter.',
    cost: 'Sprinting is 10 % slower.',
    n: { walkNoise: 0.6, sprint: 0.9 },
  },
  trapsense: {
    side: 'hider', level: 14, icon: '🪤', name: 'Trap Sense', type: 'passive',
    effect: 'You see seekers\' noise traps within 4 tiles.',
    cost: 'Sneaking is 15 % slower.',
    n: { range: 4, sneak: 0.85 },
  },
  chameleon: {
    side: 'hider', level: 16, icon: '🦎', name: 'Chameleon', type: 'passive',
    effect: 'After standing still for 3 s outside lamp light, flashlights only reveal you within 3 tiles.',
    cost: 'Your heartbeat starts after 15 s of standing still instead of 20 s.',
    n: { after: 3, range: 3, stillAfter: 15 },
  },
  laststand: {
    side: 'hider', level: 18, icon: '⏳', name: 'Last Stand', type: 'passive',
    effect: 'In the Final Hush you are 20 % faster and your heartbeat pulses every 15 s instead of 10 s.',
    cost: 'Max stamina 90 instead of 100.',
    n: { speed: 1.2, finalInterval: 15, maxStamina: 90 },
  },
  slippery: {
    side: 'hider', level: 20, icon: '🐍', name: 'Slippery', type: 'passive',
    effect: 'The first time a seeker catches you, you slip away with a short speed boost.',
    cost: 'You can\'t pick up items.',
    n: { boost: 1.5, grace: 1, noise: 6 },
  },
  blackout: {
    side: 'hider', level: 22, icon: '🌑', name: 'Blackout', type: 'active', cooldown: 60,
    effect: 'Lamps within 8 tiles go dark for 10 s.',
    cost: 'The lamps pop: a ripple where you are.',
    n: { range: 8, duration: 10, noise: 4 },
  },
  chill: {
    side: 'hider', level: 24, icon: '🧊', name: 'Chill', type: 'active', cooldown: 60,
    effect: 'The closest seeker within 6 tiles (in line of sight) is slowed for 2 s.',
    cost: 'A loud ripple where you are.',
    n: { range: 6, slow: 2, noise: 5 },
  },

  // ---------------- seeker ----------------
  bloodhound: {
    side: 'seeker', level: 1, icon: '🐾', name: 'Bloodhound', type: 'passive',
    effect: 'Hider ripples stay visible for you twice as long.',
    cost: 'Flashlight 60° wide instead of 70°.',
    n: { ttl: 2, half: 30 },
  },
  pounce: {
    side: 'seeker', level: 3, icon: '🐆', name: 'Pounce', type: 'active', cooldown: 30,
    effect: 'After a 0.4 s wind-up, lunge at double speed for 0.6 s.',
    cost: 'Hiders nearby see the wind-up ripple.',
    n: { windup: 0.4, duration: 0.6, speed: 2, noise: 6 },
  },
  lantern: {
    side: 'seeker', level: 5, icon: '🏮', name: 'Lantern', type: 'passive',
    effect: 'You see hiders all around you within 2.2 tiles, even behind you.',
    cost: 'Hiders see you from 12 tiles instead of 8.',
    n: { radius: 2.2, glow: 12 },
  },
  wrecker: {
    side: 'seeker', level: 7, icon: '🪓', name: 'Wrecker', type: 'passive',
    effect: 'You break barricades 4× faster and quietly.',
    cost: 'Sprinting drains stamina 20 % faster.',
    n: { breakSpeed: 4, drain: 1.2 },
  },
  feast: {
    side: 'seeker', level: 9, icon: '🍖', name: 'Feast', type: 'passive',
    effect: 'The catch boost lasts 7 s and makes you 30 % faster (instead of 3 s and 25 %).',
    cost: '5 % slower until your first catch.',
    n: { boost: 7, speedMul: 1.3, hungry: 0.95 },
  },
  startle: {
    side: 'seeker', level: 11, icon: '📢', name: 'Startle', type: 'active', cooldown: 50,
    effect: 'Every moving hider within 7 tiles makes a noise ripple.',
    cost: 'Hiders see your shout.',
    n: { range: 7, noise: 7, hiderNoise: 4 },
  },
  longbeam: {
    side: 'seeker', level: 13, icon: '🔭', name: 'Long Beam', type: 'passive',
    effect: 'Your flashlight reaches 12 tiles instead of 9.',
    cost: 'Flashlight 50° wide instead of 70°.',
    n: { range: 12, half: 25 },
  },
  tracker: {
    side: 'seeker', level: 15, icon: '🧭', name: 'Tracker', type: 'passive',
    effect: 'Hider footprints from the last 5 s show up in your flashlight, even from sneaking.',
    cost: 'Flashlight reaches 8 tiles instead of 9.',
    n: { ttl: 5, every: 0.8, range: 8 },
  },
  marksman: {
    side: 'seeker', level: 17, icon: '🎯', name: 'Marksman', type: 'passive',
    effect: 'You catch from 1.15 tiles away instead of 0.85.',
    cost: '7 % slower.',
    n: { reach: 1.15, speed: 0.93 },
  },
  strobe: {
    side: 'seeker', level: 19, icon: '💥', name: 'Strobe', type: 'active', cooldown: 45,
    effect: 'For 1 s your flashlight is 140° wide and 12 tiles long. Hiders caught in it are slowed for 1.5 s.',
    cost: 'Hiders nearby see the flash.',
    n: { duration: 1, half: 70, range: 12, slow: 1.5, noise: 6 },
  },
  packleader: {
    side: 'seeker', level: 21, icon: '🐺', name: 'Pack Leader', type: 'passive',
    effect: 'You and every seeker within 6 tiles of you are 8 % faster.',
    cost: 'Flashlight 60° wide instead of 70°.',
    n: { range: 6, speed: 1.08, half: 30 },
  },
  keenears: {
    side: 'seeker', level: 23, icon: '👂', name: 'Keen Ears', type: 'passive',
    effect: 'Sneaking hiders make tiny ripples that only you can see.',
    cost: 'Flashlight reaches 7.5 tiles instead of 9.',
    n: { noise: 1.5, range: 7.5 },
  },
};

export const RUNE_KEYS = Object.keys(RUNES);
export const BASIC_RUNES = { hider: 'secondwind', seeker: 'bloodhound' };

export function runesFor(side) {
  return RUNE_KEYS.filter((k) => RUNES[k].side === side).sort((a, b) => RUNES[a].level - RUNES[b].level);
}

export function runeUnlocked(key, level) {
  return !!RUNES[key] && RUNES[key].level <= level;
}

// A player's rune choice, repaired: unknown/locked/missing → the basic rune of that side.
export function validRunes(choice, level) {
  const out = {};
  for (const side of ['hider', 'seeker']) {
    const k = choice?.[side];
    out[side] = k && RUNES[k]?.side === side && runeUnlocked(k, level) ? k : BASIC_RUNES[side];
  }
  return out;
}

// The rune unlocked when reaching `level` (or null).
export function runeForLevel(level) {
  return RUNE_KEYS.find((k) => RUNES[k].level === level && level > 1) || null;
}

// Flashlight of a seeker with this rune: { range, half } (half angle in radians). Wide beam and Strobe widen it.
export function seekerCone(rune, { wideLeft = 0, strobeLeft = 0 } = {}) {
  const deg = Math.PI / 180;
  let range = 9, half = 35 * deg;
  if (rune === 'bloodhound' || rune === 'packleader') half = RUNES[rune].n.half * deg;
  else if (rune === 'longbeam') { range = RUNES.longbeam.n.range; half = RUNES.longbeam.n.half * deg; }
  else if (rune === 'tracker') range = RUNES.tracker.n.range;
  else if (rune === 'keenears') range = RUNES.keenears.n.range;
  if (wideLeft > 0) half = 70 * deg;
  if (strobeLeft > 0) { half = RUNES.strobe.n.half * deg; range = Math.max(range, RUNES.strobe.n.range); }
  return { range, half };
}

// The rune a player uses right now (their hider rune while hiding, seeker rune while seeking).
export const activeRune = (p) => p?.runes?.[p.role] || null;
