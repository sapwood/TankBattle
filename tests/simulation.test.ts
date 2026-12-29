import { describe, expect, it } from 'vitest';
import {
  PLAYER_ACCEL,
  PLAYER_BRAKE,
  PLAYER_COAST,
  PLAYER_FIRE_CD,
  PLAYER_MAX_SPEED,
  PLAYER_REVERSE_SPEED,
  POWER_INFO,
  RAPID_FIRE_CD,
  WAVE_INTERMISSION,
} from '../src/game/constants';
import { LEVELS, hazardBlocks, terrainHeightAt } from '../src/game/levels';
import { GameSim, angleDiff, forwardOf, yawToDirection } from '../src/game/simulation';
import type { SimEvent, SimInput } from '../src/game/types';

const DT = 1 / 60;
const IDLE: SimInput = { throttle: 0, steer: 0, fire: false };
const RNG = (): number => 0.5;

function makeSim(levelIndex = 0): GameSim {
  return new GameSim(levelIndex, { rng: RNG });
}

/** Steps the simulation and returns every event emitted during the window. */
function advance(sim: GameSim, seconds: number, input: SimInput = IDLE, onStep?: (elapsed: number) => void): SimEvent[] {
  const events: SimEvent[] = [];
  const steps = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < steps; i++) {
    sim.update(DT, input);
    const frameEvents = sim.consumeEvents();
    events.push(...frameEvents);
    if (onStep) onStep((i + 1) * DT);
    if (sim.phase !== 'playing') break;
  }
  return events;
}

function clearToIntermission(sim: GameSim): void {
  sim.consumeEvents();
  sim.debugClearWave();
  sim.consumeEvents();
}

describe('3D tank physics', () => {
  it('accelerates progressively instead of snapping to top speed', () => {
    const sim = makeSim();
    clearToIntermission(sim);
    sim.debugTeleportPlayer(-22, 24, 0);
    advance(sim, 0.1, { throttle: 1, steer: 0, fire: false });
    expect(sim.player.speed).toBeGreaterThan(0.6);
    expect(sim.player.speed).toBeLessThan(1.4);
    expect(sim.player.z).toBeGreaterThan(23.6);

    advance(sim, 0.9, { throttle: 1, steer: 0, fire: false });
    expect(sim.player.speed).toBeGreaterThan(8.4);
    expect(sim.player.speed).toBeLessThanOrEqual(PLAYER_MAX_SPEED + 0.01);
    expect(sim.player.z).toBeLessThan(21);
    expect(sim.player.z).toBeGreaterThan(18.5);
    const early0 = sim.player.speed;
    expect(early0).toBeLessThanOrEqual(PLAYER_MAX_SPEED + 0.01);

    advance(sim, 0.8, { throttle: 1, steer: 0, fire: false });
    expect(sim.player.speed).toBeLessThanOrEqual(PLAYER_MAX_SPEED + 0.01);
    expect(sim.player.speed).toBeGreaterThan(8.8);
    expect(sim.player.z).toBeLessThan(12);
  });

  it('coasts gently, brakes hard, then reverses only after stopping', () => {
    const sim = makeSim();
    clearToIntermission(sim);
    sim.debugTeleportPlayer(-22, 24, 0);
    advance(sim, 0.8, { throttle: 1, steer: 0, fire: false });
    const vFast = sim.player.speed;
    expect(vFast).toBeGreaterThan(6);
    expect(vFast).toBeLessThan(8.2);

    advance(sim, 0.3, IDLE);
    const vCoast = sim.player.speed;
    const coastDrop = vFast - vCoast;
    expect(coastDrop).toBeGreaterThan(0.8);
    expect(coastDrop).toBeLessThan(1.7);
    expect(vCoast).toBeGreaterThan(4.5);

    advance(sim, 0.3, { throttle: -1, steer: 0, fire: false });
    const vBrake = sim.player.speed;
    const brakeDrop = vCoast - vBrake;
    expect(brakeDrop).toBeGreaterThan(coastDrop * 1.8);
    expect(vBrake).toBeLessThan(vCoast);

    // Hold reverse from rest: the tank backs up (+Z when facing -Z).
    sim.debugTeleportPlayer(-22, 20, 0);
    advance(sim, 0.9, { throttle: -1, steer: 0, fire: false });
    expect(sim.player.speed).toBeLessThan(-2);
    expect(sim.player.speed).toBeGreaterThanOrEqual(-PLAYER_REVERSE_SPEED - 0.01);
    expect(sim.player.z).toBeGreaterThan(21.5);
  });

  it('turns much more slowly when stationary than when rolling', () => {
    const sim = makeSim();
    clearToIntermission(sim);
    sim.debugTeleportPlayer(-22, 22, 0);
    advance(sim, 0.4, { throttle: 0, steer: 1, fire: false });
    const stationaryTurn = Math.abs(sim.player.yaw);
    expect(stationaryTurn).toBeGreaterThan(0.1);
    expect(stationaryTurn).toBeLessThan(0.6);

    sim.debugTeleportPlayer(-22, 22, 0);
    advance(sim, 0.4, { throttle: 1, steer: 1, fire: false });
    const movingTurn = Math.abs(sim.player.yaw);
    expect(movingTurn).toBeGreaterThan(stationaryTurn * 1.8);
    expect(sim.player.speed).toBeGreaterThan(3);
  });

  it('climbs the ridge via its south ramp', () => {
    const sim = makeSim(0);
    clearToIntermission(sim);
    sim.debugTeleportPlayer(0, 8.5, 0);
    advance(sim, 1.0, { throttle: 1, steer: 0, fire: false });
    expect(sim.player.y).toBeGreaterThan(0.4);
    expect(sim.player.y).toBeLessThan(1.4);
    expect(sim.player.z).toBeGreaterThan(2);
    advance(sim, 0.45, { throttle: 1, steer: 0, fire: false });
    expect(sim.player.y).toBeGreaterThan(1.6);
    expect(sim.player.y).toBeCloseTo(1.8, 1);
    expect(sim.player.z).toBeLessThan(1.2);
  });

  it('cannot climb the steep side of a raised deck', () => {
    const sim = makeSim(0);
    clearToIntermission(sim);
    sim.debugTeleportPlayer(13, 0, Math.PI / 2);
    advance(sim, 1.4, { throttle: 1, steer: 0, fire: false });
    expect(sim.player.y).toBeLessThan(0.2);
    expect(sim.player.x).toBeGreaterThan(9.55);
    expect(sim.player.x).toBeLessThan(10.6);
    expect(sim.phase).toBe('playing');
  });

  it('cannot drive into the energy chasm but can cross over the bridge', () => {
    const chasmSim = makeSim(1);
    clearToIntermission(chasmSim);
    chasmSim.debugTeleportPlayer(14, 0, Math.PI / 2);
    advance(chasmSim, 1.0, { throttle: 1, steer: 0, fire: false });
    expect(chasmSim.player.y).toBe(0);
    expect(chasmSim.player.x).toBeGreaterThan(13.4);
    expect(chasmSim.phase).toBe('playing');

    const bridgeSim = makeSim(1);
    clearToIntermission(bridgeSim);
    bridgeSim.debugTeleportPlayer(0, 23, 0);
    advance(bridgeSim, 2.2, { throttle: 1, steer: 0, fire: false });
    expect(bridgeSim.player.z).toBeGreaterThan(4.5);
    expect(bridgeSim.player.y).toBeLessThan(1.8);
    expect(bridgeSim.player.y).toBeGreaterThan(0.4);
    advance(bridgeSim, 0.4, { throttle: 1, steer: 0, fire: false });
    expect(bridgeSim.player.z).toBeLessThan(4);
    expect(bridgeSim.player.y).toBeCloseTo(1.8, 1);
    expect(hazardBlocks(LEVELS[1], bridgeSim.player.x, bridgeSim.player.z)).toBe(false);
  });
});

describe('3D aiming and turret', () => {
  it('lets the mouse cursor steer the turret independently of the hull', () => {
    const sim = makeSim();
    const aim: SimInput = { throttle: 0, steer: 0, fire: false, manualAim: true, aimX: -15, aimZ: 10 };
    advance(sim, 0.6, aim);
    const expected = yawToDirection(-15 - sim.player.x, 10 - sim.player.z);
    expect(Math.abs(angleDiff(sim.player.turretYaw, expected))).toBeLessThan(0.04);
    expect(sim.player.manualAim).toBe(true);
    expect(sim.player.autoAim).toBe(false);
    expect(sim.player.yaw).toBe(0);
    expect(sim.player.aimPointX).toBeCloseTo(-15, 3);
    expect(sim.player.aimPointZ).toBeCloseTo(10, 3);
    expect(sim.player.aimPointY).toBeCloseTo(terrainHeightAt(LEVELS[0], -15, 10) + 0.85, 3);
  });

  it('lifts the aim point onto raised terrain', () => {
    const sim = makeSim();
    advance(sim, 0.3, { throttle: 0, steer: 0, fire: false, manualAim: true, aimX: 0, aimZ: 0 });
    expect(terrainHeightAt(LEVELS[0], 0, 0)).toBeCloseTo(1.8, 2);
    expect(sim.player.aimPointY).toBeCloseTo(2.65, 2);
  });

  it('auto-aims at spawned enemies when no cursor is used', () => {
    const sim = makeSim();
    sim.debugTeleportPlayer(-22, 12, 0);
    advance(sim, 1.5, IDLE);
    const enemies = sim.tanks.filter((t) => t.alive && t.team === 'enemy');
    expect(enemies.length).toBeGreaterThan(0);
    expect(sim.player.autoAim).toBe(true);
    expect(sim.player.manualAim).toBe(false);

    const target = enemies.reduce((best, e) => {
      const d = (e.x - sim.player.x) ** 2 + (e.z - sim.player.z) ** 2;
      const bd = (best.x - sim.player.x) ** 2 + (best.z - sim.player.z) ** 2;
      return d < bd ? e : best;
    }, enemies[0]);
    const desired = yawToDirection(target.x - sim.player.x, target.z - sim.player.z);
    expect(Math.abs(angleDiff(sim.player.turretYaw, desired))).toBeLessThan(0.75);
    const nearestAim = Math.min(
      ...enemies.map((e) => Math.hypot(e.x - sim.player.aimPointX, e.z - sim.player.aimPointZ)),
    );
    expect(nearestAim).toBeLessThan(9);
  });

  it('fires a manual shell that breaks a destructible crate in two hits', () => {
    const sim = makeSim();
    const crate = sim.obstacles.find((o) => o.id === 'x-se');
    expect(crate?.alive).toBe(true);
    const events = advance(sim, 1.3, { throttle: 0, steer: 0, fire: true, manualAim: true, aimX: 7, aimZ: 13 });
    expect(events.some((e) => e.type === 'shoot' && e.team === 'player')).toBe(true);
    expect(events.some((e) => e.type === 'obstacleDestroyed' && e.kind === 'crate' && e.byPlayer)).toBe(true);
    expect(crate?.alive).toBe(false);
    expect(sim.score).toBeGreaterThanOrEqual(25);
  });

  it('stops shells on solid cover without destroying it', () => {
    const sim = makeSim();
    clearToIntermission(sim);
    sim.debugTeleportPlayer(15, 20, 0);
    const cover = sim.obstacles.find((o) => o.id === 'c-south-e');
    const events = advance(sim, 0.8, { throttle: 0, steer: 0, fire: true, manualAim: true, aimX: 15, aimZ: 7 });
    expect(events.some((e) => e.type === 'bulletImpact' && e.steel)).toBe(true);
    expect(events.some((e) => e.type === 'obstacleDestroyed')).toBe(false);
    expect(cover?.alive).toBe(true);
  });

  it('applies fire-rate cooldowns and rapid-fire / triple-shot pickups', () => {
    const sim = makeSim();
    clearToIntermission(sim);
    sim.debugTeleportPlayer(-22, 22, 0);
    sim.items.push({ id: 9001, kind: 'triple', x: sim.player.x, z: sim.player.z, y: sim.player.y + 0.6, life: 10 });
    sim.items.push({ id: 9002, kind: 'rapid', x: sim.player.x, z: sim.player.z, y: sim.player.y + 0.6, life: 10 });
    const events = advance(sim, 0.1, IDLE);
    expect(events.filter((e) => e.type === 'pickup')).toHaveLength(2);
    expect(sim.player.triple).toBeGreaterThan(POWER_INFO.triple.duration - 0.2);
    expect(sim.player.triple).toBeLessThanOrEqual(POWER_INFO.triple.duration);
    expect(sim.player.rapid).toBeGreaterThan(POWER_INFO.rapid.duration - 0.2);
    expect(sim.player.rapid).toBeLessThanOrEqual(POWER_INFO.rapid.duration);

    advance(sim, 0.05, { throttle: 0, steer: 0, fire: true, manualAim: true, aimX: -22, aimZ: -10 });
    const playerShells = sim.shells.filter((s) => s.team === 'player');
    expect(playerShells.length).toBeGreaterThanOrEqual(3);
    expect(sim.player.cooldown).toBeCloseTo(RAPID_FIRE_CD, 1);
    expect(RAPID_FIRE_CD).toBeLessThan(PLAYER_FIRE_CD);
    expect(Math.abs(sim.player.speed)).toBeLessThanOrEqual(PLAYER_MAX_SPEED);
    expect(PLAYER_ACCEL).toBeGreaterThan(0);
    expect(PLAYER_COAST).toBeGreaterThan(0);
    expect(PLAYER_BRAKE).toBeGreaterThan(PLAYER_COAST);
  });
});

describe('waves, supply drops, and scoring', () => {
  it('starts a wave with portals, clears into intermission, and drops a supply pickup', () => {
    const sim = makeSim(0);
    const opening = sim.consumeEvents();
    expect(opening.some((e) => e.type === 'waveStart' && e.wave === 1 && e.total === 2)).toBe(true);
    const spawns = opening.filter((e) => e.type === 'enemySpawn');
    expect(spawns).toHaveLength(3);
    expect(sim.spawnQueue).toHaveLength(3);
    expect(sim.totalWaves).toBe(2);
    expect(sim.totalEnemies).toBe(6);

    advance(sim, 1.4, IDLE);
    expect(sim.enemiesAlive()).toBeGreaterThanOrEqual(2);

    sim.consumeEvents();
    sim.debugClearWave();
    const cleared = sim.consumeEvents();
    const clearEv = cleared.find((e) => e.type === 'waveClear');
    expect(clearEv).toMatchObject({ type: 'waveClear', wave: 1, bonus: 100, final: false });
    expect(sim.wavesCleared).toBe(1);
    expect(sim.waveState).toBe('intermission');
    expect(sim.waveTimer).toBeCloseTo(WAVE_INTERMISSION, 5);
    expect(sim.items).toHaveLength(1);
    expect(cleared.some((e) => e.type === 'itemSpawned')).toBe(true);
    expect(sim.score).toBeGreaterThanOrEqual(550);
  });

  it('opens the next wave after intermission and finishes with 3 stars on a flawless clear', () => {
    const sim = makeSim(0);
    clearToIntermission(sim);
    sim.debugSkipIntermission();
    const wave2Events = sim.consumeEvents();
    expect(sim.wave).toBe(2);
    expect(sim.waveState).toBe('active');
    expect(sim.isFinalWave).toBe(true);
    expect(wave2Events.some((e) => e.type === 'waveStart' && e.wave === 2 && e.total === 2)).toBe(true);
    expect(sim.spawnQueue).toHaveLength(3);

    sim.debugDefeatEnemies();
    const endEvents = sim.consumeEvents();
    expect(sim.phase).toBe('won');
    expect(sim.result?.won).toBe(true);
    expect(sim.result?.stars).toBe(3);
    expect(sim.result?.kills).toBe(6);
    expect(sim.result?.totalEnemies).toBe(6);
    expect(sim.result?.waveBonus).toBe(100);
    expect(sim.result?.noDamageBonus).toBe(500);
    expect(sim.result?.timeBonus).toBeGreaterThan(0);
    expect(sim.result?.wavesCleared).toBe(2);
    expect(endEvents.some((e) => e.type === 'levelWon')).toBe(true);
  });

  it('drops to 2 stars after taking damage and loses after three hits', () => {
    const sim = makeSim(0);
    sim.debugHurtPlayer(1);
    expect(sim.player.hp).toBe(2);
    expect(sim.heartsLost).toBe(1);
    sim.debugDefeatEnemies();
    expect(sim.phase).toBe('won');
    expect(sim.result?.stars).toBe(2);
    expect(sim.result?.noDamageBonus).toBe(0);

    const loseSim = makeSim(0);
    loseSim.debugHurtPlayer(3);
    const events = loseSim.consumeEvents();
    expect(loseSim.phase).toBe('lost');
    expect(loseSim.result?.won).toBe(false);
    expect(loseSim.result?.stars).toBe(0);
    expect(events.some((e) => e.type === 'levelLost')).toBe(true);
  });

  it('runs boss waves with telegraphed shell fans', () => {
    const sim = makeSim(2);
    expect(sim.totalWaves).toBe(3);
    expect(LEVELS[2].bossName).toBe('SENTINEL PRIME');
    sim.debugClearWave();
    sim.debugSkipIntermission();
    sim.debugClearWave();
    sim.debugSkipIntermission();
    expect(sim.wave).toBe(3);
    const startEvents = sim.consumeEvents();
    expect(startEvents.some((e) => e.type === 'waveStart' && e.boss)).toBe(true);
    expect(startEvents.some((e) => e.type === 'enemySpawn' && e.kind === 'boss')).toBe(true);

    const events: SimEvent[] = [];
    let sawBigShell = false;
    for (let i = 0; i < 300 && sim.phase === 'playing'; i++) {
      sim.update(DT, IDLE);
      events.push(...sim.consumeEvents());
      if (sim.shells.some((s) => s.big)) sawBigShell = true;
      if (events.some((e) => e.type === 'shoot' && e.team === 'enemy' && e.kind === 'boss')) break;
    }
    const boss = sim.tanks.find((t) => t.kind === 'boss');
    expect(boss).toBeDefined();
    expect(sim.bossName).toBe('SENTINEL PRIME');
    expect(boss?.maxHp).toBeGreaterThanOrEqual(22);
    expect(events.some((e) => e.type === 'enemyAim' && e.kind === 'boss')).toBe(true);
    expect(events.some((e) => e.type === 'shoot' && e.team === 'enemy' && e.kind === 'boss')).toBe(true);
    expect(sawBigShell).toBe(true);
    expect(sim.phase).toBe('playing');
    expect(sim.boss).not.toBeNull();
  });
});

describe('items, mines, and helpers', () => {
  it('repairs a heart with a life pickup and restores damage through a mine blast', () => {
    const sim = makeSim(0);
    clearToIntermission(sim);
    sim.player.hp = 2;
    sim.items.push({ id: 9100, kind: 'life', x: sim.player.x, z: sim.player.z, y: sim.player.y + 0.6, life: 10 });
    const pickupEvents = advance(sim, 0.1, IDLE);
    expect(sim.player.hp).toBe(3);
    expect(pickupEvents.some((e) => e.type === 'pickup' && e.kind === 'life')).toBe(true);

    // Let the spawn invulnerability run out before the mine explodes nearby.
    advance(sim, 1.9, IDLE);
    expect(sim.player.invuln).toBeLessThan(1e-6);
    sim.mines.push({ id: 9200, x: sim.player.x + 2, z: sim.player.z, y: sim.player.y, timer: 0.2, fuse: 1.8 });
    const mineEvents = advance(sim, 0.3, IDLE);
    expect(mineEvents.some((e) => e.type === 'mineExploded')).toBe(true);
    expect(mineEvents.some((e) => e.type === 'playerHurt')).toBe(true);
    expect(sim.heartsLost).toBe(1);
    expect(sim.mines).toHaveLength(0);
  });

  it('teleports the player onto terrain heights for QA inspection', () => {
    const sim = makeSim(0);
    sim.debugTeleportPlayer(0, 0, 1.25);
    expect(sim.player.y).toBeCloseTo(1.8, 3);
    expect(sim.player.x).toBe(0);
    expect(sim.player.z).toBe(0);
    expect(sim.player.yaw).toBeCloseTo(1.25, 3);
  });

  it('keeps hull forward and yaw helpers consistent', () => {
    for (const yaw of [0, 0.7, -1.2, Math.PI / 2, Math.PI]) {
      const f = forwardOf(yaw);
      expect(Math.hypot(f.x, f.z)).toBeCloseTo(1, 6);
      const back = yawToDirection(-f.x, -f.z);
      expect(Math.abs(angleDiff(back, yaw + Math.PI))).toBeLessThan(1e-6);
    }
  });
});