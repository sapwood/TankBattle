import { describe, expect, it } from 'vitest';
import {
  COMBO_WINDOW,
  CORNER_SPEED_FACTOR,
  MINE_FUSE,
  PLAYER_ACCEL,
  PLAYER_COAST,
  PLAYER_SPEED,
  POWER_INFO,
  RAPID_FIRE_CD,
  START_HEARTS,
  WAVE_INTERMISSION,
} from '../src/game/constants';
import { campaignEnemyTotal } from '../src/game/levels';
import { dailySeed, seededRng } from '../src/game/save';
import { GameSim } from '../src/game/simulation';
import type { Dir, SimInput } from '../src/game/types';

const IDLE: SimInput = { dir: -1, fire: false };
const steadyRng = () => 0.99;
const dropRng = () => 0.2;

function step(sim: GameSim, seconds: number, input: SimInput = IDLE, dt = 1 / 60): void {
  const frames = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < frames; i++) {
    sim.update(dt, input);
    if (sim.phase !== 'playing') break;
  }
}

function protect(sim: GameSim): void {
  sim.player.invuln = 1e9;
}

function enemyBullet(x: number, y: number) {
  return {
    id: 9001,
    x,
    y,
    vx: 0,
    vy: 0,
    team: 'enemy' as const,
    radius: 5.5,
    color: '#ff5ca8',
    boss: false,
    alive: true,
  };
}

describe('GameSim — waves', () => {
  it('builds the arena from level data and starts wave 1 with portal telegraphs', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    const expectedWalls = sim.level.map.reduce(
      (sum, row) => sum + [...row].filter((c) => c === 'b' || c === '#').length,
      0,
    );
    expect(sim.walls).toHaveLength(expectedWalls);
    expect(sim.player.x).toBe(450);
    expect(sim.player.y).toBe(510);
    expect(sim.player.hp).toBe(START_HEARTS);
    expect(sim.player.invuln).toBe(2);
    expect(sim.mode).toBe('campaign');
    expect(sim.wave).toBe(1);
    expect(sim.totalWaves).toBe(3);
    expect(sim.wavesCleared).toBe(0);
    expect(sim.totalEnemies).toBe(campaignEnemyTotal(0));
    expect(sim.totalEnemies).toBe(8);
    expect(sim.spawnQueue).toHaveLength(2);
    expect(sim.enemiesAlive()).toBe(0);
    expect(sim.waveEnemiesRemaining()).toBe(2);
    expect(sim.phase).toBe('playing');
    expect(sim.boss).toBeNull();
    expect(sim.bossName).toBe('BOSS');

    const events = sim.consumeEvents();
    expect(events.some((e) => e.type === 'waveStart' && e.wave === 1 && e.total === 3 && !e.boss)).toBe(true);
    expect(events.filter((e) => e.type === 'enemySpawn')).toHaveLength(2);

    step(sim, 1.2, IDLE);
    expect(sim.enemiesAlive()).toBe(2);
    expect(sim.spawnQueue).toHaveLength(0);
  });

  it('clears a wave, awards a bonus, drops a supply, then launches the next wave', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    protect(sim);
    step(sim, 1.2, IDLE);
    sim.debugClearWave();

    expect(sim.phase).toBe('playing');
    expect(sim.waveState).toBe('intermission');
    expect(sim.wave).toBe(1);
    expect(sim.wavesCleared).toBe(1);
    expect(sim.kills).toBe(2);
    expect(sim.waveBonus).toBe(100);
    expect(sim.items).toHaveLength(1);
    const clearEvents = sim.consumeEvents();
    expect(clearEvents.some((e) => e.type === 'waveClear' && e.wave === 1 && e.bonus === 100 && !e.final)).toBe(true);
    expect(clearEvents.some((e) => e.type === 'itemSpawned')).toBe(true);

    step(sim, WAVE_INTERMISSION + 0.1, IDLE);
    expect(sim.waveState).toBe('active');
    expect(sim.wave).toBe(2);
    expect(sim.waveEnemiesRemaining()).toBe(3);
    const nextEvents = sim.consumeEvents();
    expect(nextEvents.some((e) => e.type === 'waveStart' && e.wave === 2 && e.total === 3)).toBe(true);
    expect(nextEvents.filter((e) => e.type === 'enemySpawn')).toHaveLength(3);
  });

  it('sweeps enemy bullets and mines between waves so the breather is safe', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    protect(sim);
    step(sim, 1.2, IDLE);
    sim.bullets.push(enemyBullet(sim.player.x + 300, sim.player.y - 200));
    sim.mines.push({ id: 77, x: 300, y: 300, timer: 1 });
    sim.debugClearWave();
    expect(sim.bullets.some((b) => b.team === 'enemy')).toBe(false);
    expect(sim.mines).toHaveLength(0);
  });

  it('calculates combo multipliers, wave bonuses, star ratings and time bonuses', () => {
    const clean = new GameSim(0, { rng: steadyRng });
    clean.debugDefeatEnemies();
    expect(clean.phase).toBe('won');
    expect(clean.wavesCleared).toBe(3);
    expect(clean.kills).toBe(8);
    expect(clean.totalEnemies).toBe(8);
    expect(clean.waveBonus).toBe(300);
    expect(clean.maxCombo).toBe(8);
    expect(clean.comboTimer).toBe(0);
    expect(clean.result).toMatchObject({
      mode: 'campaign',
      won: true,
      stars: 3,
      kills: 8,
      totalEnemies: 8,
      heartsLost: 0,
      maxCombo: 8,
      noDamageBonus: 500,
      timeBonus: 350,
      waveBonus: 300,
      score: 2850,
      wave: 3,
      totalWaves: 3,
      wavesCleared: 3,
    });

    const hurt = new GameSim(0, { rng: steadyRng });
    hurt.debugHurtPlayer(1);
    expect(hurt.phase).toBe('playing');
    hurt.debugDefeatEnemies();
    expect(hurt.result?.stars).toBe(2);
    expect(hurt.result?.heartsLost).toBe(1);
    expect(hurt.result?.noDamageBonus).toBe(0);

    const slow = new GameSim(0, { rng: steadyRng });
    slow.elapsed = slow.level.parTime + 4;
    slow.debugDefeatEnemies();
    expect(slow.result?.stars).toBe(2);
    expect(slow.result?.timeBonus).toBe(0);
    expect(slow.result?.noDamageBonus).toBe(500);
  });

  it('spawns bosses only on the final wave and lets mega bombs chip them in phases', () => {
    const sim = new GameSim(2, { rng: steadyRng });
    protect(sim);
    expect(sim.level.bossName).toBe('BLUEBERRY BANDIT');
    expect(sim.totalWaves).toBe(4);
    expect(sim.totalEnemies).toBe(campaignEnemyTotal(2));
    expect(sim.boss).toBeNull();

    // Clear waves 1-3; the boss must wait for wave 4.
    for (let w = 1; w <= 3; w++) {
      expect(sim.wave).toBe(w);
      sim.debugClearWave();
      expect(sim.phase).toBe('playing');
      expect(sim.waveState).toBe('intermission');
      sim.consumeEvents();
      step(sim, WAVE_INTERMISSION + 0.05, IDLE);
    }

    expect(sim.wave).toBe(4);
    step(sim, 1.7, IDLE);
    const boss = sim.boss!;
    expect(boss).toBeTruthy();
    expect(boss.kind).toBe('boss');
    expect(boss.hp).toBe(8);
    expect(boss.maxHp).toBe(8);
    expect(sim.enemiesAlive()).toBe(3);
    sim.consumeEvents();

    const dropBomb = (id: number) => {
      sim.items.push({ id, kind: 'bomb', x: sim.player.x, y: sim.player.y, life: 5 });
      sim.update(1 / 60, IDLE);
    };

    dropBomb(1);
    expect(sim.phase).toBe('playing');
    expect(boss.hp).toBe(5);
    expect(sim.kills).toBe(10);
    expect(boss.enraged).toBe(false);
    sim.consumeEvents();

    dropBomb(2);
    expect(sim.phase).toBe('playing');
    expect(boss.hp).toBe(2);
    expect(boss.enraged).toBe(true);
    expect(sim.consumeEvents().some((e) => e.type === 'bossEnraged')).toBe(true);

    dropBomb(3);
    expect(sim.phase).toBe('won');
    expect(sim.result?.won).toBe(true);
    expect(sim.result?.stars).toBe(3);
    expect(sim.result?.kills).toBe(sim.totalEnemies);
    expect(sim.enemiesAlive()).toBe(0);
  });

  it('ends the run with a loss when hearts reach zero', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    sim.debugHurtPlayer(3);
    expect(sim.phase).toBe('lost');
    expect(sim.player.alive).toBe(false);
    expect(sim.player.hp).toBe(0);
    expect(sim.result?.won).toBe(false);
    expect(sim.result?.stars).toBe(0);
    expect(sim.result?.heartsLost).toBe(3);
    expect(sim.result?.wave).toBe(1);
    expect(sim.result?.wavesCleared).toBe(0);
    const events = sim.consumeEvents();
    expect(events.some((e) => e.type === 'levelLost')).toBe(true);

    sim.debugHurtPlayer(1);
    sim.update(1 / 60, IDLE);
    expect(sim.consumeEvents()).toEqual([]);
  });
});

describe('GameSim — smooth arcade tank driving', () => {
  it('responds on the first frame and reaches top speed almost immediately', () => {
    const sim = new GameSim(0, { rng: steadyRng });

    step(sim, 0.05, { dir: 0, fire: false });
    expect(sim.player.dir).toBe(0);
    expect(sim.player.moveDir).toBe(0);
    expect(sim.player.pendingDir).toBe(-1);
    expect(sim.player.vel).toBeGreaterThan(PLAYER_ACCEL * 0.035);
    expect(sim.player.vel).toBeLessThan(PLAYER_SPEED);
    expect(sim.player.y).toBeLessThan(511);
    expect(sim.player.y).toBeGreaterThan(505);

    const full = new GameSim(0, { rng: steadyRng });
    step(full, 0.2, { dir: 0, fire: false });
    expect(full.player.vel).toBeCloseTo(PLAYER_SPEED, 1);
    expect(full.player.vel).toBeLessThanOrEqual(PLAYER_SPEED + 0.01);
    expect(full.player.y).toBeLessThan(496);
    expect(full.player.y).toBeGreaterThan(470);
  });

  it('glides smoothly to a stop when the controls are released', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    step(sim, 0.5, { dir: 0, fire: false });
    const before = { y: sim.player.y, vel: sim.player.vel };
    expect(before.vel).toBeCloseTo(PLAYER_SPEED, 1);

    step(sim, 0.08, IDLE);
    expect(sim.player.vel).toBeGreaterThan(before.vel - PLAYER_COAST * 0.12);
    expect(sim.player.vel).toBeLessThan(before.vel);
    expect(sim.player.y).toBeLessThan(before.y - 2);

    step(sim, 0.3, IDLE);
    expect(sim.player.vel).toBe(0);
  });

  it('switches direction on the same frame with a soft speed carry', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    step(sim, 0.5, { dir: 0, fire: false });
    const xBefore = sim.player.x;

    // 90-degree turn: new heading is live immediately, with only a tiny soft dip.
    step(sim, 1 / 60, { dir: 1, fire: false });
    expect(sim.player.dir).toBe(1);
    expect(sim.player.moveDir).toBe(1);
    expect(sim.player.pendingDir).toBe(-1);
    expect(sim.player.x).toBeGreaterThan(xBefore + 0.5);
    expect(sim.player.vel).toBeGreaterThan(PLAYER_SPEED * CORNER_SPEED_FACTOR);
    expect(sim.player.vel).toBeLessThanOrEqual(PLAYER_SPEED + 0.01);

    step(sim, 0.2, { dir: 1, fire: false });
    expect(sim.player.vel).toBeCloseTo(PLAYER_SPEED, 1);
    expect(sim.player.x).toBeGreaterThan(xBefore + 20);

    // 180-degree reversal: turns around right away and accelerates back up to speed.
    const reverse = new GameSim(0, { rng: steadyRng });
    step(reverse, 0.5, { dir: 0, fire: false });
    const yAtTurn = reverse.player.y;
    step(reverse, 0.06, { dir: 2, fire: false });
    expect(reverse.player.moveDir).toBe(2);
    expect(reverse.player.dir).toBe(2);
    expect(reverse.player.pendingDir).toBe(-1);
    expect(reverse.player.vel).toBeGreaterThan(0);
    step(reverse, 0.15, { dir: 2, fire: false });
    expect(reverse.player.vel).toBeCloseTo(PLAYER_SPEED, 1);
    expect(reverse.player.y).toBeGreaterThan(yAtTurn + 8);
  });

  it('turns into a side corridor and glides onto the lane centre', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    protect(sim);
    sim.player.x = 450;
    sim.player.y = 270;
    step(sim, 0.3, { dir: 0, fire: false });
    expect(sim.player.y).toBeGreaterThan(215);
    expect(sim.player.y).toBeLessThan(235);
    step(sim, 0.5, { dir: 1, fire: false });
    expect(sim.player.moveDir).toBe(1);
    expect(sim.player.x).toBeGreaterThan(495);
    // Soft lane alignment settles the hull on row 3's centre line (y = 210).
    expect(sim.player.y).toBeCloseTo(210, 0);
  });

  it('stops at arena edges without tunnelling and accepts all four directions', () => {
    const bottom = new GameSim(0, { rng: steadyRng });
    step(bottom, 0.9, { dir: 2, fire: false });
    expect(bottom.player.y).toBeGreaterThan(511.5);
    expect(bottom.player.y).toBeLessThanOrEqual(512.01);
    expect(bottom.player.vel).toBe(0);

    const edge = new GameSim(0, { rng: steadyRng });
    step(edge, 3.6, { dir: 3, fire: false });
    expect(edge.player.x).toBeGreaterThanOrEqual(28);
    expect(edge.player.x).toBeLessThan(29.5);
    expect(edge.player.vel).toBe(0);

    const dirs: Dir[] = [0, 1, 2, 3];
    for (const dir of dirs) {
      const sim = new GameSim(0, { rng: steadyRng });
      sim.player.x = 450;
      sim.player.y = 300;
      step(sim, 0.35, { dir, fire: false });
      expect(sim.player.dir).toBe(dir);
      expect(sim.player.moveDir).toBe(dir);
    }

    const done = new GameSim(0, { rng: steadyRng });
    done.debugDefeatEnemies();
    const before = { ...done.player };
    step(done, 0.5, { dir: 3, fire: true });
    expect(done.player.x).toBe(before.x);
    expect(done.player.y).toBe(before.y);
  });
});

describe('GameSim — combat, pickups and AI', () => {
  it('fires immediately, respects the cooldown, and rapid fire shortens it', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    sim.update(1 / 60, { dir: -1, fire: true });
    expect(sim.bullets.filter((b) => b.team === 'player')).toHaveLength(1);
    expect(sim.consumeEvents().filter((e) => e.type === 'shoot' && e.team === 'player')).toHaveLength(1);

    sim.update(1 / 60, { dir: -1, fire: true });
    expect(sim.bullets.filter((b) => b.team === 'player')).toHaveLength(1);

    step(sim, 0.4, { dir: -1, fire: true });
    expect(sim.bullets.filter((b) => b.team === 'player').length).toBeGreaterThanOrEqual(2);
  });

  it('applies triple shot, rapid fire, shield, life, and bomb pickups', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    protect(sim);
    sim.items.push({ id: 1, kind: 'triple', x: sim.player.x, y: sim.player.y, life: 5 });
    sim.update(1 / 60, IDLE);
    expect(sim.player.triple).toBe(POWER_INFO.triple.duration);

    sim.items.push({ id: 2, kind: 'rapid', x: sim.player.x, y: sim.player.y, life: 5 });
    sim.update(1 / 60, IDLE);
    expect(sim.player.rapid).toBe(POWER_INFO.rapid.duration);

    sim.items.push({ id: 3, kind: 'shield', x: sim.player.x, y: sim.player.y, life: 5 });
    sim.update(1 / 60, IDLE);
    expect(sim.player.shield).toBe(POWER_INFO.shield.duration);

    sim.items.push({ id: 4, kind: 'life', x: sim.player.x, y: sim.player.y, life: 5 });
    sim.update(1 / 60, IDLE);
    expect(sim.player.hp).toBe(START_HEARTS + 1);

    sim.player.cooldown = 0;
    sim.update(1 / 60, { dir: -1, fire: true });
    expect(sim.bullets.filter((b) => b.team === 'player')).toHaveLength(3);
    expect(sim.player.cooldown).toBeCloseTo(RAPID_FIRE_CD, 5);

    // Let wave 1 spawn so the bomb has targets; clearing it opens intermission rather than ending the level.
    const bomb = new GameSim(0, { rng: steadyRng });
    protect(bomb);
    step(bomb, 1.2, IDLE);
    expect(bomb.enemiesAlive()).toBe(2);
    bomb.consumeEvents();
    bomb.items.push({ id: 5, kind: 'bomb', x: bomb.player.x, y: bomb.player.y, life: 5 });
    bomb.update(1 / 60, IDLE);
    expect(bomb.phase).toBe('playing');
    expect(bomb.waveState).toBe('intermission');
    expect(bomb.kills).toBe(2);
    expect(bomb.enemiesAlive()).toBe(0);
    const events = bomb.consumeEvents();
    expect(events.some((e) => e.type === 'pickup' && e.kind === 'bomb')).toBe(true);
    expect(events.some((e) => e.type === 'bomb')).toBe(true);
    expect(events.some((e) => e.type === 'waveClear' && e.wave === 1 && !e.final)).toBe(true);
  });

  it('destroys breakable walls, scores, and drops power-ups', () => {
    const sim = new GameSim(0, { rng: dropRng });
    protect(sim);
    sim.player.x = 150;
    sim.player.y = 510;
    const before = sim.walls.length;

    sim.update(1 / 60, { dir: -1, fire: true });
    step(sim, 0.32, { dir: -1, fire: true });
    const events = sim.consumeEvents();

    expect(
      events.some(
        (e) => e.type === 'brickDestroyed' && e.byPlayer && e.x === 150 && e.y === 330,
      ),
    ).toBe(true);
    expect(sim.walls).toHaveLength(before - 1);
    expect(sim.walls.some((w) => w.col === 2 && w.row === 5)).toBe(false);
    expect(sim.score).toBeGreaterThanOrEqual(10);
    expect(sim.items).toHaveLength(1);
    expect(sim.items[0].kind).toBe('triple');
    expect(events.some((e) => e.type === 'itemSpawned')).toBe(true);
  });

  it('lets shields block hits and grants mercy invulnerability after damage', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    const p = sim.player;
    p.invuln = 0;
    p.shield = 5;

    sim.bullets.push(enemyBullet(p.x, p.y));
    sim.update(1 / 60, IDLE);
    expect(p.hp).toBe(3);
    expect(sim.heartsLost).toBe(0);
    expect(p.shield).toBeGreaterThan(4.9);
    let events = sim.consumeEvents();
    expect(events.some((e) => e.type === 'tankHit' && e.shielded)).toBe(true);
    expect(events.some((e) => e.type === 'playerHurt')).toBe(false);

    p.shield = 0;
    p.invuln = 0;
    sim.bullets.push(enemyBullet(p.x, p.y));
    sim.update(1 / 60, IDLE);
    expect(p.hp).toBe(2);
    expect(sim.heartsLost).toBe(1);
    expect(p.invuln).toBeGreaterThan(1.7);
    events = sim.consumeEvents();
    expect(events.some((e) => e.type === 'playerHurt')).toBe(true);
    expect(events.some((e) => e.type === 'tankHit' && !e.shielded && e.hp === 2)).toBe(true);

    sim.bullets.push(enemyBullet(p.x, p.y));
    sim.update(1 / 60, IDLE);
    expect(p.hp).toBe(2);
  });

  it('telegraphs enemy shots with an aim phase before firing', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    protect(sim);
    step(sim, 1.2, IDLE);
    const enemy = sim.tanks.find((t) => t.team === 'enemy')!;
    expect(enemy).toBeTruthy();
    enemy.x = 450;
    enemy.y = 150;
    enemy.dir = 2;
    enemy.moveDir = 2;
    enemy.vel = 0;
    enemy.pendingDir = -1;
    enemy.aiming = false;
    enemy.fireTimer = 0;
    enemy.aiTimer = 0;
    sim.consumeEvents();

    sim.update(1 / 60, IDLE);
    expect(enemy.aiming).toBe(true);
    expect(enemy.aimDir).toBe(2);
    let events = sim.consumeEvents();
    expect(events.some((e) => e.type === 'enemyAim' && e.kind === 'scout' && e.dir === 2)).toBe(true);
    expect(sim.bullets.filter((b) => b.team === 'enemy')).toHaveLength(0);

    step(sim, 0.35, IDLE);
    events = sim.consumeEvents();
    expect(events.some((e) => e.type === 'shoot' && e.team === 'enemy' && e.kind === 'scout')).toBe(true);
    expect(sim.bullets.filter((b) => b.team === 'enemy').length).toBeGreaterThanOrEqual(1);
  });

  it('has bombers drop armed mines with a visible fuse', () => {
    const sim = new GameSim(6, { rng: steadyRng });
    protect(sim);
    step(sim, 1.7, IDLE);
    const bomber = sim.tanks.find((t) => t.kind === 'bomber')!;
    expect(bomber).toBeTruthy();
    bomber.mineTimer = 0.01;

    sim.update(1 / 60, IDLE);
    expect(sim.mines.length).toBeGreaterThanOrEqual(1);
    const mine = sim.mines[0];
    expect(mine.timer).toBeGreaterThan(MINE_FUSE - 0.05);
    expect(mine.timer).toBeLessThanOrEqual(MINE_FUSE);

    // The player is far away at spawn, so the mine explodes harmlessly.
    step(sim, MINE_FUSE + 0.1, IDLE);
    expect(sim.mines.some((m) => m.id === mine.id)).toBe(false);
    expect(sim.consumeEvents().some((e) => e.type === 'mineExploded')).toBe(true);
  });

  it('resets combo after the combo window expires', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    sim.debugDefeatEnemies();
    expect(sim.maxCombo).toBe(8);
    expect(sim.result?.stars).toBe(3);
    const fresh = new GameSim(0, { rng: steadyRng });
    (fresh as unknown as { combo: number; comboTimer: number }).combo = 3;
    (fresh as unknown as { comboTimer: number }).comboTimer = 0.1;
    step(fresh, 0.2, IDLE);
    expect(fresh.combo).toBe(0);
    expect(COMBO_WINDOW).toBeGreaterThan(0);
  });

  it('keeps heavy armor values and scales armored foes in later worlds', () => {
    const sim = new GameSim(1, { rng: steadyRng });
    protect(sim);
    step(sim, 1.8, IDLE);
    const heavy = sim.tanks.find((t) => t.kind === 'heavy')!;
    expect(heavy.maxHp).toBe(3);
    expect(heavy.hp).toBe(3);
    expect(sim.tanks.some((t) => t.kind === 'scout')).toBe(true);

    // Mint Sprinkles (world 2) brutes carry one extra armor pip.
    const later = new GameSim(9, { rng: steadyRng });
    protect(later);
    step(later, 2.0, IDLE);
    const armored = later.tanks.find((t) => t.kind === 'heavy');
    expect(armored).toBeTruthy();
    expect(armored!.maxHp).toBe(4);
  });
});

describe('GameSim — Endless Survival', () => {
  it('streams escalating waves that never end and brings a boss every fifth wave', () => {
    const sim = new GameSim(0, { rng: steadyRng, mode: 'endless' });
    protect(sim);
    expect(sim.mode).toBe('endless');
    expect(sim.wave).toBe(1);
    expect(sim.totalWaves).toBe(0);
    expect(sim.totalEnemies).toBe(0);
    expect(sim.waveEnemiesRemaining()).toBe(2);

    const firstEvents = sim.consumeEvents();
    expect(firstEvents.some((e) => e.type === 'waveStart' && e.wave === 1 && e.total === 0 && !e.boss)).toBe(true);

    step(sim, 1.2, IDLE);
    sim.debugClearWave();
    expect(sim.waveState).toBe('intermission');
    expect(sim.wavesCleared).toBe(1);
    expect(sim.waveBonus).toBe(100);
    expect(sim.score).toBe(350);
    expect(sim.items).toHaveLength(1);

    step(sim, WAVE_INTERMISSION + 0.1, IDLE);
    expect(sim.wave).toBe(2);
    expect(sim.waveState).toBe('active');
    expect(sim.waveEnemiesRemaining()).toBe(2);
    sim.consumeEvents();
    step(sim, 1.2, IDLE);
    const kinds = sim.tanks.filter((t) => t.team === 'enemy' && t.alive).map((t) => t.kind).sort();
    expect(kinds).toEqual(['heavy', 'scout']);

    // Fast-forward to wave 5: it switches arena and spawns the first boss.
    protect(sim);
    sim.debugClearWave();
    for (let guard = 0; guard < 4 && sim.wave < 5; guard++) {
      if (sim.phase !== 'playing') break;
      if (sim.waveState === 'intermission') {
        step(sim, WAVE_INTERMISSION + 0.05, IDLE);
      }
      if (sim.wave < 5 && sim.waveState === 'active') sim.debugClearWave();
    }
    expect(sim.wave).toBe(5);
    expect(sim.levelIndex).toBe(1);
    expect(sim.level.name).toBe('Twin Swirls');
    const arenaEvents = sim.consumeEvents();
    expect(arenaEvents.some((e) => e.type === 'arenaChanged' && e.levelIndex === 1)).toBe(true);

    protect(sim);
    step(sim, 1.7, IDLE);
    const boss = sim.boss;
    expect(boss).toBeTruthy();
    expect(boss!.kind).toBe('boss');
    expect(boss!.hp).toBe(11);
    expect(sim.bossName).toBe('BLUEBERRY WARDEN');
  });

  it('ends an endless run on death and reports waves cleared without stars', () => {
    const sim = new GameSim(0, { rng: steadyRng, mode: 'endless' });
    protect(sim);
    step(sim, 1.2, IDLE);
    sim.debugClearWave();
    expect(sim.wavesCleared).toBe(1);
    sim.player.invuln = 0;
    sim.debugHurtPlayer(3);
    expect(sim.phase).toBe('lost');
    expect(sim.result).toMatchObject({
      mode: 'endless',
      won: false,
      stars: 0,
      wave: 1,
      totalWaves: 0,
      wavesCleared: 1,
      kills: 2,
    });
    expect(sim.consumeEvents().some((e) => e.type === 'levelLost')).toBe(true);
  });
});

describe('GameSim — Daily Challenge', () => {
  it('is deterministic for a given day and rotates the arena from the seed', () => {
    const seed = dailySeed('2026-12-29');
    const run = () =>
      new GameSim(0, {
        mode: 'daily',
        rng: seededRng(seed),
        arenaOffset: seed % 12,
      });
    const a = run();
    const b = run();
    expect(a.mode).toBe('daily');
    expect(a.levelIndex).toBe(seed % 12);
    expect(b.levelIndex).toBe(a.levelIndex);
    expect(a.spawnQueue.map((s) => s.kind)).toEqual(b.spawnQueue.map((s) => s.kind));

    protect(a);
    protect(b);
    step(a, 1.2, IDLE);
    step(b, 1.2, IDLE);
    a.debugClearWave();
    b.debugClearWave();
    step(a, WAVE_INTERMISSION + 0.1, IDLE);
    step(b, WAVE_INTERMISSION + 0.1, IDLE);
    expect(a.spawnQueue).toEqual(b.spawnQueue);
    expect(a.waveEnemiesRemaining()).toBe(b.waveEnemiesRemaining());
  });

  it('rotates arenas across the seeded offset, names the boss, and reports a daily result on death', () => {
    const sim = new GameSim(0, { mode: 'daily', rng: seededRng(12345), arenaOffset: 3 });
    protect(sim);
    expect(sim.levelIndex).toBe(3);
    const seen = new Set<number>([sim.levelIndex]);
    let guard = 0;
    while (sim.wave < 6 && guard++ < 20) {
      if (sim.waveState === 'active') {
        sim.debugClearWave();
      } else if (sim.waveState === 'intermission') {
        step(sim, WAVE_INTERMISSION + 0.05, IDLE);
        seen.add(sim.levelIndex);
      }
      protect(sim);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
    expect(seen.has(3)).toBe(true);
    expect(seen.has(4)).toBe(true);
    step(sim, 1.7, IDLE);
    expect(sim.bossName).toBe('BLUEBERRY WARDEN');

    sim.player.invuln = 0;
    sim.debugHurtPlayer(3);
    expect(sim.phase).toBe('lost');
    expect(sim.result).toMatchObject({
      mode: 'daily',
      won: false,
      stars: 0,
      totalWaves: 0,
      wavesCleared: 5,
    });
  });
});

describe('GameSim — pickup magnet', () => {
  it('pulls nearby power-ups gently toward the player and collects them softly', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    protect(sim);
    const { x, y } = sim.player;
    sim.items.push({ id: 77, kind: 'rapid', x: x + 75, y: y, life: 12 });
    sim.items.push({ id: 78, kind: 'triple', x: x, y: y - 100, life: 0.2 });

    step(sim, 0.08, IDLE);
    const pulled = sim.items.find((i) => i.id === 77);
    expect(pulled).toBeTruthy();
    expect(Math.hypot(pulled!.x - x, pulled!.y - y)).toBeLessThan(70);
    expect(sim.player.rapid).toBe(0);

    step(sim, 0.2, IDLE);
    expect(sim.items.some((i) => i.id === 77)).toBe(false);
    expect(sim.player.rapid).toBeGreaterThan(0);
    // Items outside the magnet radius stay put (the second one expires untouched).
    expect(sim.player.triple).toBe(0);
  });
});

describe('GameSim — two-player co-op', () => {
  function stepBoth(sim: GameSim, seconds: number, inputs: SimInput[], dt = 1 / 60): void {
    const frames = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < frames; i++) {
      sim.update(dt, inputs);
      if (sim.phase !== 'playing') break;
    }
  }

  it('spawns two distinct hero tanks that only exist in co-op mode', () => {
    const solo = new GameSim(0, { rng: steadyRng });
    expect(solo.playerCount).toBe(1);
    expect(solo.players).toHaveLength(1);
    expect(solo.player2).toBeNull();

    const coop = new GameSim(0, { rng: steadyRng, players: 2 });
    expect(coop.playerCount).toBe(2);
    expect(coop.players).toHaveLength(2);
    expect(coop.player.playerIndex).toBe(0);
    expect(coop.player2?.playerIndex).toBe(1);
    expect(coop.player.x).not.toBe(coop.player2?.x);
    expect(Math.abs(coop.player.y - (coop.player2?.y ?? 0))).toBeLessThan(1);
    expect(coop.player2?.hp).toBe(START_HEARTS);
  });

  it('drives Player 1 and Player 2 independently from separate inputs', () => {
    const sim = new GameSim(0, { rng: steadyRng, players: 2 });
    const p1 = sim.player;
    const p2 = sim.player2!;
    p1.invuln = 1e9;
    p2.invuln = 1e9;
    const p1Start = { x: p1.x, y: p1.y };
    const p2Start = { x: p2.x, y: p2.y };
    stepBoth(sim, 0.4, [
      { dir: 0, fire: false },
      { dir: 1, fire: false },
    ]);
    expect(p1.y).toBeLessThan(p1Start.y - 30);
    expect(Math.abs(p1.x - p1Start.x)).toBeLessThan(4);
    expect(p2.x).toBeGreaterThan(p2Start.x + 30);
    expect(Math.abs(p2.y - p2Start.y)).toBeLessThan(4);
    expect(p1.dir).toBe(0);
    expect(p2.dir).toBe(1);
  });

  it('lets both heroes fire their own colored shots at the same time', () => {
    const sim = new GameSim(0, { rng: steadyRng, players: 2 });
    sim.player.invuln = 1e9;
    sim.player2!.invuln = 1e9;
    stepBoth(sim, 1 / 60, [
      { dir: -1, fire: true },
      { dir: -1, fire: true },
    ]);
    const events = sim.consumeEvents().filter((e) => e.type === 'shoot');
    expect(events).toHaveLength(2);
    expect(events.map((e) => (e.type === 'shoot' ? e.playerIndex : -1)).sort()).toEqual([0, 1]);
    const colors = sim.bullets.filter((b) => b.team === 'player').map((b) => b.color);
    expect(colors).toContain('#ffb703');
    expect(colors).toContain('#ff7b93');
  });

  it('shares hearts and power-ups, and ends the run when the shared hearts run out', () => {
    const sim = new GameSim(0, { rng: steadyRng, players: 2 });
    const p1 = sim.player;
    const p2 = sim.player2!;
    p1.invuln = 1e9;
    p2.invuln = 1e9;
    stepBoth(sim, 1.2, [IDLE, IDLE]);

    // A power-up collected by Player 2 benefits both heroes.
    sim.items.push({ id: 501, kind: 'rapid', x: p2.x, y: p2.y, life: 10 });
    stepBoth(sim, 0.05, [IDLE, IDLE]);
    expect(p1.rapid).toBeGreaterThan(0);
    expect(p2.rapid).toBeGreaterThan(0);

    // A hit on Player 2 costs one shared heart from both heroes.
    p1.invuln = 0;
    p2.invuln = 0;
    p1.shield = 0;
    p2.shield = 0;
    sim.bullets.push(enemyBullet(p2.x, p2.y));
    stepBoth(sim, 1 / 60, [IDLE, IDLE]);
    expect(p1.hp).toBe(START_HEARTS - 1);
    expect(p2.hp).toBe(START_HEARTS - 1);
    expect(sim.phase).toBe('playing');

    // Losing all shared hearts ends the run for the team.
    sim.debugHurtPlayer(START_HEARTS - 1);
    expect(sim.phase).toBe('lost');
    expect(p1.alive).toBe(false);
    expect(p2.alive).toBe(false);
    expect(sim.result?.won).toBe(false);
  });
});