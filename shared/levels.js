// Player levels: XP is only earned in ranked matches. Every level up unlocks one rune (see runes.js).
export const MAX_LEVEL = 24;

// XP needed to go from `level` to level + 1.
export function xpForNext(level) {
  return Math.round((150 * level ** 1.25) / 10) * 10;
}

// XP for one finished ranked match: 55 for playing it out, up to 45 for how well you did (score 0..1), 25 for a win.
// Leavers get nothing. Averages around 90–100.
export const XP = { finish: 55, performance: 45, win: 25 };
export function matchXp({ score = 0, win = false, left = false }) {
  if (left) return 0;
  return XP.finish + Math.round(XP.performance * Math.max(0, Math.min(1, score))) + (win ? XP.win : 0);
}

// { level, into: XP into the current level, need: XP for the next level (0 at max), total }
export function levelInfo(xp = 0) {
  let level = 1, rest = Math.max(0, Math.floor(xp || 0));
  while (level < MAX_LEVEL && rest >= xpForNext(level)) {
    rest -= xpForNext(level);
    level++;
  }
  return { level, into: level >= MAX_LEVEL ? 0 : rest, need: level >= MAX_LEVEL ? 0 : xpForNext(level), total: Math.max(0, Math.floor(xp || 0)) };
}

export const levelOf = (xp) => levelInfo(xp).level;
