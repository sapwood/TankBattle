import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

/**
 * Captures the documentation screenshots for Tank Battle: Neon Arena 3D.
 * Start the production preview first: `npm run build && npm run preview -- --port 4173 --strictPort`.
 */
const BASE_URL = 'http://127.0.0.1:4173';
const OUT = 'docs/screenshots';
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const logs = [];

// ------------------------------------------------------------------ desktop
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await context.newPage();
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));

const skip = () => page.evaluate(() => window.__TANK_DEBUG__?.skipCountdown());
const calls = (fn, ...args) => page.evaluate(({ f, a }) => window.__TANK_DEBUG__[f](...a), { f: fn, a: args });
const start = async (index, wait = 2050) => {
  await calls('startLevel', index);
  await skip();
  await page.waitForTimeout(wait);
};
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });

await page.goto(`${BASE_URL}/?debug=1`);
await page.waitForTimeout(1400);
await shot('desktop-menu');

await page.locator('#btn-howto').click();
await page.waitForTimeout(450);
await shot('desktop-howto');
await page.keyboard.press('Escape');

await page.locator('#btn-settings-menu').click();
await page.waitForTimeout(300);
await shot('desktop-settings');
await page.locator('#btn-settings-back').click();

await page.locator('#btn-levels').click();
await page.waitForTimeout(300);
await shot('desktop-levels');
await page.locator('#btn-levels-back').click();

// Mission 1: Ridge Runner — idle overview, then climb the ridge while aiming/firing.
await page.locator('#btn-play').click();
await skip();
await page.waitForTimeout(2050);
await shot('desktop-gameplay');

const canvas = await page.locator('#game-canvas').boundingBox();
await page.mouse.move(canvas.x + canvas.width * 0.42, canvas.y + canvas.height * 0.38);
await page.keyboard.down('KeyW');
await page.waitForTimeout(1150);
await page.keyboard.down('Space');
await page.waitForTimeout(450);
await shot('desktop-action');
await page.keyboard.up('Space');
await page.keyboard.up('KeyW');

// Pause screen.
await page.keyboard.press('Escape');
await page.waitForTimeout(350);
await shot('desktop-pause');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// Mission 2: Skybridge.
await start(1);
await shot('desktop-skybridge');
await page.keyboard.down('KeyW');
await page.waitForTimeout(1300);
await page.keyboard.up('KeyW');
await page.waitForTimeout(150);
await shot('desktop-bridge-crossing');

// Mission 4: Crucible — lava pit and crossing bridges.
await start(3);
await shot('desktop-crucible');
await calls('teleportPlayer', 0, 14, 0);
await page.waitForTimeout(450);
await page.keyboard.down('KeyW');
await page.waitForTimeout(900);
await page.keyboard.up('KeyW');
await page.waitForTimeout(250);
await shot('desktop-crucible-bridge');

// Mission 6: Magma Warden (boss wave 3).
await calls('startLevel', 2);
await skip();
await page.waitForTimeout(300);
await calls('clearWave');
await page.waitForTimeout(250);
await calls('skipIntermission');
await page.waitForTimeout(250);
await calls('clearWave');
await page.waitForTimeout(250);
await calls('skipIntermission');
await page.waitForTimeout(2250);
await shot('desktop-boss');
await page.waitForTimeout(1750);
await shot('desktop-boss-fire');

// Mission 7: Skyline Steps (Magenta Foundry).
await start(6);
await shot('desktop-world-magenta');

// Mission 9: Nova Overlord (Nova Citadel).
await start(8);
await shot('desktop-world-nova');

// Win result.
await calls('startLevel', 0);
await skip();
await page.waitForTimeout(300);
await calls('winLevel');
await page.locator('.screen[data-screen="result"]').waitFor({ state: 'visible', timeout: 6000 });
await page.waitForTimeout(500);
await shot('desktop-result-win');

// Loss result.
await calls('startLevel', 0);
await skip();
await page.waitForTimeout(300);
await calls('hurtPlayer', 3);
await page.locator('.screen[data-screen="result"]').waitFor({ state: 'visible', timeout: 6000 });
await page.waitForTimeout(500);
await shot('desktop-result-loss');

await context.close();

// ------------------------------------------------------------------- mobile
const mobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const mp = await mobile.newPage();
mp.on('pageerror', (e) => logs.push(`mobile pageerror: ${e.message}`));
await mp.goto(`${BASE_URL}/?debug=1`);
await mp.waitForTimeout(1100);
await mp.screenshot({ path: `${OUT}/mobile-menu.png` });
await mp.locator('#btn-play').tap();
await mp.evaluate(() => window.__TANK_DEBUG__?.skipCountdown());
await mp.waitForTimeout(2050);
await mp.screenshot({ path: `${OUT}/mobile-gameplay.png` });
await mp.locator('#pause-btn').tap();
await mp.waitForTimeout(350);
await mp.screenshot({ path: `${OUT}/mobile-pause.png` });
await mp.locator('#btn-quit').tap();
await mp.waitForTimeout(350);
await mp.locator('#btn-levels').tap();
await mp.waitForTimeout(350);
await mp.screenshot({ path: `${OUT}/mobile-levels.png` });
await mobile.close();

const landscape = await browser.newContext({
  viewport: { width: 844, height: 390 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const lp = await landscape.newPage();
lp.on('pageerror', (e) => logs.push(`landscape pageerror: ${e.message}`));
await lp.goto(`${BASE_URL}/?debug=1`);
await lp.locator('#btn-play').tap();
await lp.evaluate(() => window.__TANK_DEBUG__?.skipCountdown());
await lp.waitForTimeout(2050);
await lp.screenshot({ path: `${OUT}/mobile-landscape-gameplay.png` });
await landscape.close();

await browser.close();
if (logs.length > 0) {
  console.error('Browser issues during capture:\n' + logs.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Captured 3D screenshots into docs/screenshots');
}