import { CELL, VIEW_H, VIEW_W } from '../game/constants';
import type { Dir } from '../game/types';

/** World units per simulation pixel. The 960×540 field becomes a 48×27 arena. */
export const WORLD_SCALE = 0.05;
export const ARENA_W = VIEW_W * WORLD_SCALE;
export const ARENA_D = VIEW_H * WORLD_SCALE;
export const CELL_W = CELL * WORLD_SCALE;
export const FLOOR_Y = 0;

export function toWorldX(simX: number): number {
  return (simX - VIEW_W / 2) * WORLD_SCALE;
}

export function toWorldZ(simY: number): number {
  return (simY - VIEW_H / 2) * WORLD_SCALE;
}

/** Tank models face local -Z. Map simulation directions to Y rotation. */
export const DIR_ROT: Record<Dir, number> = {
  0: 0,
  1: -Math.PI / 2,
  2: Math.PI,
  3: Math.PI / 2,
};

export function lerpAngle(current: number, target: number, t: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * t;
}

/** Length in simulation pixels of a clear shot lane from (startX, startY) along a direction. */
export function clearLaneLength(
  startX: number,
  startY: number,
  dir: Dir,
  walls: ReadonlyArray<{ x: number; y: number }>,
): number {
  const dx = [0, 1, 0, -1][dir];
  const dy = [-1, 0, 1, 0][dir];
  let length = 0;
  for (let d = 8; d < 640; d += 8) {
    const px = startX + dx * d;
    const py = startY + dy * d;
    if (px < 6 || px > VIEW_W - 6 || py < 6 || py > VIEW_H - 6) break;
    let blocked = false;
    for (const w of walls) {
      if (px >= w.x && px < w.x + CELL && py >= w.y && py < w.y + CELL) {
        blocked = true;
        break;
      }
    }
    if (blocked) break;
    length = d;
  }
  return length;
}
