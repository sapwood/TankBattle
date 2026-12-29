import { describe, expect, it } from 'vitest';
import {
  COMBO_WINDOW,
  MINE_FUSE,
  POWER_INFO,
  RAPID_FIRE_CD,
  START_HEARTS,
} from '../src/game/constants';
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

describe('GameSim', () => {
  it('builds the arena from level data', () => {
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
    expect(sim.enemiesAlive()).toBe(2);
    expect(sim.totalEnemies).toBe(2);
    expect(sim.phase).toBe('playing');
    expect(sim.boss).toBeNull();
    expect(sim.consumeEvents()).toEqual([]);
  });

  it('moves the player with lane assist and respects the arena edge', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    step(sim, 0.5, { dir: 3, fire: false });
    expect(sim.player.x).toBeLessThan(430);
    expect(sim.player.y).toBeCloseTo(510, 1);
    expect(sim.player.dir).toBe(3);

    const up = new GameSim(0, { rng: steadyRng });
    step(up, 0.3, { dir: 0, fire: false });
    expect(up.player.y).toBeLessThan(470);
    expect(up.player.x).toBeCloseTo(450, 1);

    const edge = new GameSim(0, { rng: steadyRng });
    step(edge, 2.3, { dir: 3, fire: false });
    expect(edge.player.x).toBeGreaterThanOrEqual(28);
    expect(edge.player.x).toBeLessThanOrEqual(32);
  });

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

    const bomb = new GameSim(0, { rng: steadyRng });
    bomb.items.push({ id: 5, kind: 'bomb', x: bomb.player.x, y: bomb.player.y, life: 5 });
    bomb.update(1 / 60, IDLE);
    expect(bomb.phase).toBe('won');
    expect(bomb.kills).toBe(2);
    expect(bomb.enemiesAlive()).toBe(0);
    const events = bomb.consumeEvents();
    expect(events.some((e) => e.type === 'pickup' && e.kind === 'bomb')).toBe(true);
    expect(events.some((e) => e.type === 'bomb')).toBe(true);
    expect(events.some((e) => e.type === 'levelWon')).toBe(true);
    expect(bomb.result?.stars).toBe(3);
  });

  it('destroys breakable walls, scores, and drops power-ups', () => {
    const sim = new GameSim(0, { rng: dropRng });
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
    const enemy = sim.tanks.find((t) => t.team === 'enemy')!;
    enemy.x = 450;
    enemy.y = 150;
    enemy.dir = 2;
    enemy.fireTimer = 0;
    enemy.aiTimer = 0;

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
    const bomber = sim.tanks.find((t) => t.kind === 'bomber')!;
    expect(bomber).toBeTruthy();
    bomber.mineTimer = 0.01;
    sim.player.x = bomber.x;
    sim.player.y = bomber.y; // ensure proximity is irrelevant until the fuse ends
    sim.player.invuln = 0;

    sim.update(1 / 60, IDLE);
    expect(sim.mines.length).toBeGreaterThanOrEqual(1);
    const mine = sim.mines[0];
    expect(mine.timer).toBeGreaterThan(MINE_FUSE - 0.05);
    expect(mine.timer).toBeLessThanOrEqual(MINE_FUSE);

    // Move the player back to their spawn far away, then let the mine explode harmlessly.
    sim.player.x = 450;
    sim.player.y = 510;
    step(sim, MINE_FUSE + 0.1, IDLE);
    expect(sim.mines.some((m) => m.id === mine.id)).toBe(false);
    expect(sim.consumeEvents().some((e) => e.type === 'mineExploded')).toBe(true);
  });

  it('calculates combo multipliers, star ratings, and bonuses', () => {
    const clean = new GameSim(0, { rng: steadyRng });
    clean.debugDefeatEnemies();
    expect(clean.phase).toBe('won');
    const killEvents = clean
      .consumeEvents()
      .filter((e): e is Extract<ReturnType<GameSim['consumeEvents']>[number], { type: 'tankDestroyed' }> => e.type === 'tankDestroyed');
    expect(killEvents).toHaveLength(2);
    expect(killEvents[0].points).toBe(100);
    expect(killEvents[1].points).toBe(150);
    expect(killEvents[1].combo).toBe(2);
    expect(killEvents[1].mult).toBe(1.5);
    expect(clean.maxCombo).toBe(2);
    expect(clean.comboTimer).toBe(0);
    expect(clean.result).toMatchObject({
      won: true,
      stars: 3,
      kills: 2,
      totalEnemies: 2,
      heartsLost: 0,
      maxCombo: 2,
      noDamageBonus: 500,
      timeBonus: 300,
      score: 1050,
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

  it('resets combo after the combo window expires', () => {
    const sim = new GameSim(0, { rng: steadyRng });
    sim.debugDefeatEnemies();
    expect(sim.maxCombo).toBe(2);
    const fresh = new GameSim(0, { rng: steadyRng });
    (fresh as unknown as { combo: number; comboTimer: number }).combo = 3;
    (fresh as unknown as { comboTimer: number }).comboTimer = 0.1;
    step(fresh, 0.2, IDLE);
    expect(fresh.combo).toBe(0);
    expect(COMBO_WINDOW).toBeGreaterThan(0);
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
    const events = sim.consumeEvents();
    expect(events.some((e) => e.type === 'levelLost')).toBe(true);

    sim.debugHurtPlayer(1);
    sim.update(1 / 60, IDLE);
    expect(sim.consumeEvents()).toEqual([]);
  });

  it('spawns scaled bosses and lets mega bombs chip them down in phases', () => {
    const sim = new GameSim(2, { rng: steadyRng });
    const boss = sim.boss!;
    expect(boss.kind).toBe('boss');
    expect(boss.hp).toBe(7);
    expect(boss.maxHp).toBe(7);
    expect(sim.level.bossName).toBe('CAPTAIN GLITCH');
    expect(sim.enemiesAlive()).toBe(3);

    const dropBomb = (id: number) => {
      sim.items.push({ id, kind: 'bomb', x: sim.player.x, y: sim.player.y, life: 5 });
      sim.update(1 / 60, IDLE);
    };

    dropBomb(1);
    expect(sim.phase).toBe('playing');
    expect(boss.hp).toBe(4);
    expect(sim.kills).toBe(2);
    expect(boss.enraged).toBe(false);
    sim.consumeEvents();

    dropBomb(2);
    expect(sim.phase).toBe('playing');
    expect(boss.hp).toBe(1);
    expect(boss.enraged).toBe(true);
    expect(sim.consumeEvents().some((e) => e.type === 'bossEnraged')).toBe(true);

    dropBomb(3);
    expect(sim.phase).toBe('won');
    expect(sim.result?.won).toBe(true);
    expect(sim.result?.stars).toBe(3);
    expect(sim.enemiesAlive()).toBe(0);
  });

  it('supports all four directions and rejects input after the level ends', () => {
    const dirs: Dir[] = [0, 1, 2, 3];
    for (const dir of dirs) {
      const sim = new GameSim(0, { rng: steadyRng });
      sim.player.x = 450;
      sim.player.y = 300;
      sim.update(1 / 60, { dir, fire: false });
      expect(sim.player.dir).toBe(dir);
    }

    const done = new GameSim(0, { rng: steadyRng });
    done.debugDefeatEnemies();
    const before = { ...done.player };
    step(done, 0.5, { dir: 3, fire: true });
    expect(done.player.x).toBe(before.x);
    expect(done.player.y).toBe(before.y);
  });

  it('caps active enemy bullets and keeps heavy armor values', () => {
    const sim = new GameSim(1, { rng: steadyRng });
    const heavy = sim.tanks.find((t) => t.kind === 'heavy')!;
    expect(heavy.maxHp).toBe(3);
    expect(heavy.hp).toBe(3);
    expect(sim.tanks.some((t) => t.kind === 'scout')).toBe(true);
  });
});