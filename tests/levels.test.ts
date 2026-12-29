import { describe, expect, it } from 'vitest';
import {
  LEVELS,
  TOTAL_STARS,
  WORLD_COUNT,
  WORLDS,
  campaignEnemyTotal,
  getLevel,
  getWorld,
  hazardAt,
  hazardBlocks,
  surfaceHeightAt,
  terrainHeightAt,
} from '../src/game/levels';

describe('3D mission data', () => {
  it('ships 9 missions across 3 themed worlds with 3 bosses', () => {
    expect(LEVELS).toHaveLength(9);
    expect(WORLD_COUNT).toBe(3);
    expect(WORLDS).toHaveLength(3);
    expect(TOTAL_STARS).toBe(27);
    expect(new Set(LEVELS.map((l) => l.name)).size).toBe(9);
    expect(getLevel(0).id).toBe(1);
    expect(getLevel(99).id).toBe(9);
    expect(getWorld(0).name).toBe('Cyan Outpost');
    expect(getWorld(8).name).toBe('Nova Citadel');

    const bosses = LEVELS.filter((l) => l.bossName);
    expect(bosses.map((l) => l.id)).toEqual([3, 6, 9]);
    for (const level of LEVELS) {
      const flat = level.waves.flat();
      const hasBoss = flat.includes('boss');
      expect(hasBoss).toBe(Boolean(level.bossName));
      expect(level.waves.length).toBeGreaterThanOrEqual(2);
      expect(campaignEnemyTotal(level.id - 1)).toBe(flat.length);
      expect(level.parTime).toBeGreaterThan(60);
    }
  });

  it('keeps every arena inside the 56 x 56 bounds with valid player spawns', () => {
    for (const level of LEVELS) {
      expect(level.width).toBe(56);
      expect(level.depth).toBe(56);
      const hw = level.width / 2;
      const hd = level.depth / 2;
      const s = level.playerSpawn;
      expect(Math.abs(s.x)).toBeLessThan(hw - 2);
      expect(Math.abs(s.z)).toBeLessThan(hd - 2);
      expect(hazardBlocks(level, s.x, s.z)).toBe(false);
      expect(terrainHeightAt(level, s.x, s.z)).toBe(0);
      expect(level.spawns.length).toBeGreaterThanOrEqual(6);
      const used = new Set<string>();
      for (const sp of level.spawns) {
        expect(Math.abs(sp.x)).toBeLessThan(hw - 1);
        expect(Math.abs(sp.z)).toBeLessThan(hd - 1);
        const key = `${sp.x},${sp.z}`;
        expect(used.has(key)).toBe(false);
        used.add(key);
        expect(hazardBlocks(level, sp.x, sp.z)).toBe(false);
        const overlap = level.obstacles.find(
          (o) => Math.abs(sp.x - o.x) < o.w / 2 + 1.5 && Math.abs(sp.z - o.z) < o.d / 2 + 1.5,
        );
        expect(overlap, `mission ${level.id} spawn ${key} overlaps obstacle ${overlap?.id}`).toBeUndefined();
      }
    }
  });

  it('defines well-formed raised surfaces, ramps, and hazards', () => {
    for (const level of LEVELS) {
      const hw = level.width / 2;
      const hd = level.depth / 2;
      for (const surf of level.surfaces) {
        expect(surf.x1).toBeGreaterThan(surf.x0);
        expect(surf.z1).toBeGreaterThan(surf.z0);
        expect(surf.height).toBeGreaterThan(0.8);
        expect(Math.abs(surf.x0)).toBeLessThan(hw);
        expect(Math.abs(surf.x1)).toBeLessThan(hw);
        expect(Math.abs(surf.z0)).toBeLessThan(hd);
        expect(Math.abs(surf.z1)).toBeLessThan(hd);
        for (const ramp of surf.ramps) {
          expect(ramp.length).toBeGreaterThanOrEqual(3);
          // Ramp foot must be reachable from the lower terrain level.
          const base = surf.base ?? 0;
          const inset = 0.15;
          let fx = (surf.x0 + surf.x1) / 2;
          let fz = (surf.z0 + surf.z1) / 2;
          if (ramp.side === 'n') fz = surf.z0 + inset;
          else if (ramp.side === 's') fz = surf.z1 - inset;
          else if (ramp.side === 'w') fx = surf.x0 + inset;
          else fx = surf.x1 - inset;
          expect(surfaceHeightAt(surf, fx, fz)).toBeLessThanOrEqual(base + 0.2);
          // Top of the surface is flat at its declared height away from ramps.
          const cx = (surf.x0 + surf.x1) / 2;
          const cz = (surf.z0 + surf.z1) / 2;
          expect(surfaceHeightAt(surf, cx, cz)).toBeCloseTo(surf.height, 4);
        }
      }
      for (const zone of level.hazards) {
        expect(zone.x1).toBeGreaterThan(zone.x0);
        expect(zone.z1).toBeGreaterThan(zone.z0);
        expect(Math.abs(zone.x0)).toBeLessThanOrEqual(hw);
        expect(Math.abs(zone.x1)).toBeLessThanOrEqual(hw);
        expect(Math.abs(zone.z0)).toBeLessThanOrEqual(hd);
        expect(Math.abs(zone.z1)).toBeLessThanOrEqual(hd);
      }
      for (const o of level.obstacles) {
        expect(o.w).toBeGreaterThan(0.5);
        expect(o.d).toBeGreaterThan(0.5);
        expect(o.h).toBeGreaterThan(0.5);
        expect(Math.abs(o.x)).toBeLessThan(hw);
        expect(Math.abs(o.z)).toBeLessThan(hd);
        expect(hazardBlocks(level, o.x, o.z)).toBe(false);
      }
    }
  });

  it('models the Skybridge energy chasm with a raised bridge deck', () => {
    const sky = LEVELS[1];
    expect(terrainHeightAt(sky, 0, 0)).toBeCloseTo(1.8, 3);
    expect(terrainHeightAt(sky, 0, -6)).toBeCloseTo(1.8, 3);
    expect(hazardAt(sky, 14, 0)?.kind).toBe('energy');
    expect(hazardBlocks(sky, 0, 0)).toBe(false);
    expect(hazardBlocks(sky, 14, 0)).toBe(true);
    expect(hazardBlocks(sky, 0, 10)).toBe(false);
    // The ramp is built into the deck ends and meets the ground at the tip.
    const ramp = terrainHeightAt(sky, 0, 10);
    expect(ramp).toBeGreaterThan(0.3);
    expect(ramp).toBeLessThan(1.5);
    expect(terrainHeightAt(sky, 0, 12)).toBeCloseTo(0, 3);
    expect(terrainHeightAt(sky, 0, 14.5)).toBe(0);
  });

  it('models the Crucible lava pit with two crossing bridges', () => {
    const crucible = LEVELS[3];
    expect(crucible.hazards[0]?.kind).toBe('lava');
    expect(terrainHeightAt(crucible, 0, 0)).toBeGreaterThan(1.4);
    expect(hazardBlocks(crucible, 0, 0)).toBe(false);
    expect(hazardBlocks(crucible, 5, 6)).toBe(true);
    expect(hazardBlocks(crucible, 10, 0)).toBe(false);
    // East-west and north-south decks meet at slightly different heights.
    expect(terrainHeightAt(crucible, 10, 0)).not.toBeCloseTo(terrainHeightAt(crucible, 0, 10), 2);
    // Corner pillars sit outside the hazard and are solid.
    expect(crucible.obstacles.filter((o) => o.kind === 'pillar')).toHaveLength(4);
  });

  it('towers the Skyline Steps in stacked levels', () => {
    const steps = LEVELS[6];
    expect(terrainHeightAt(steps, 0, 0)).toBeCloseTo(2.4, 3);
    expect(terrainHeightAt(steps, 5, 5)).toBeCloseTo(1.2, 3);
    // Tier sides are ramped inward over 4 m, so the outer tier slopes down.
    expect(terrainHeightAt(steps, 7, 0)).toBeGreaterThan(0.5);
    expect(terrainHeightAt(steps, 7, 0)).toBeLessThan(1.2);
    expect(terrainHeightAt(steps, 14, 0)).toBe(0);
  });
});