// Movement step shared by the authoritative server and the client-side prediction.
import { SPEED, STAMINA, CATCH_REWARD } from './constants.js';

// p: { x, y, stamina, slowLeft, boostLeft, pounceLeft, frozen, mods? }  input: { dx, dy, mode }
// mods (from runes): { speed, sprint, sneak, regen, drain, staminaMax, boost }
const NO_MODS = {};
// Returns the effective movement mode ('idle' | 'sneak' | 'walk' | 'sprint').
export function stepMovement(map, p, input, dt) {
  let dx = +input.dx || 0, dy = +input.dy || 0;
  const len = Math.hypot(dx, dy);
  let mode = input.mode === 'sneak' || input.mode === 'sprint' ? input.mode : 'walk';
  const m = p.mods || NO_MODS;
  const max = m.staminaMax ?? STAMINA.max, regen = m.regen ?? 1;
  if (p.frozen || len < 0.01) {
    p.stamina = Math.min(max, p.stamina + STAMINA.regen * regen * dt);
    return 'idle';
  }
  dx /= len;
  dy /= len;
  if (mode === 'sprint') {
    if (p.stamina <= 0 || (p.stamina < STAMINA.minToSprint && p.lastMode !== 'sprint')) mode = 'walk';
  }
  if (mode === 'sneak') {
    if (p.stamina <= 0 || (p.stamina < STAMINA.minToSneak && p.lastMode !== 'sneak')) mode = 'walk';
  }
  if (mode === 'sprint') p.stamina = Math.max(0, p.stamina - STAMINA.drain * (m.drain ?? 1) * dt);
  else if (mode === 'sneak') p.stamina = Math.max(0, p.stamina - STAMINA.sneakDrain * dt);
  else p.stamina = Math.min(max, p.stamina + STAMINA.walkRegen * regen * dt);
  const floor = map.tileAtPos(p.x, p.y);
  let speed = SPEED[mode] * (floor.speed || 1);
  if (p.slowLeft > 0) speed *= 0.5;
  speed *= (m.speed ?? 1) * (mode === 'sprint' ? m.sprint ?? 1 : mode === 'sneak' ? m.sneak ?? 1 : 1);
  if (p.boostLeft > 0) speed *= m.boost ?? CATCH_REWARD.speedMul;
  if (p.pounceLeft > 0) speed *= 2;
  const next = map.move(p.x, p.y, dx * speed * dt, dy * speed * dt);
  p.x = next.x;
  p.y = next.y;
  p.lastMode = mode;
  return mode;
}
