#!/usr/bin/env node
'use strict';

// Install Playwright outside the repository, then set NODE_PATH to its node_modules.
// The runner starts and stops its own local server and writes evidence to the OS temp directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { createStaticServer } = require('../tools/serve.cjs');

const outputDirectory = process.env.QA_OUTPUT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'pokemon-trails-smoke-'));
fs.mkdirSync(outputDirectory, { recursive: true });
const browserPath = process.env.BROWSER_PATH || [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe'
].find(candidate => fs.existsSync(candidate));
const checks = [];
const errors = [];
const warnings = [];
const mobileOnly = process.argv.includes('--mobile-only');
let browser;
const server = createStaticServer();

function watchPage(page, label) {
    page.on('pageerror', error => errors.push(`${label}: ${error.message}`));
    page.on('console', message => {
        if (message.type() === 'error') errors.push(`${label}: ${message.text()}`);
        if (message.type() === 'warning') warnings.push(`${label}: ${message.text()}`);
    });
    page.on('response', response => {
        if (response.status() >= 400) errors.push(`${label}: HTTP ${response.status()} ${response.url()}`);
    });
}

async function check(name, callback) {
    await callback();
    checks.push(name);
    console.log(`PASS ${name}`);
}

async function main() {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({
        ...(browserPath ? { executablePath: browserPath } : {}),
        headless: true,
        args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    watchPage(page, 'desktop');

    await check('Static server protects private paths and serves JavaScript MIME', async () => {
        assert.equal((await fetch(`${url}/.git/config`)).status, 403);
        assert.equal((await fetch(`${url}/%2e%2e%5cREADME.md`)).status, 403);
        assert.equal((await fetch(`${url}/app.js`)).headers.get('content-type'), 'text/javascript; charset=utf-8');
    });
    if (!mobileOnly) {
    await check('Starter selection and WebGL world initialization', async () => {
        await page.goto(url);
        await page.locator('.starter-card').first().waitFor();
        assert.equal(await page.locator('.starter-card').count(), 3);
        await page.screenshot({ path: path.join(outputDirectory, 'desktop-starter.png') });
        await page.locator('.starter-card').first().click();
        await page.waitForFunction(() => window.__POKEMON_GAME__?.threeReady);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.party[0].speciesId), 1);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.renderingError), '');
    });
    await check('Keyboard movement and menu pause', async () => {
        const before = await page.evaluate(() => window.__POKEMON_GAME__.player.steps);
        await page.keyboard.down('s');
        await page.waitForTimeout(450);
        await page.keyboard.up('s');
        await page.waitForFunction(steps => window.__POKEMON_GAME__.player.steps > steps, before);
        await page.keyboard.press('t');
        await page.waitForFunction(() => window.__POKEMON_GAME__.activeMenu === 'team');
        assert.equal(await page.evaluate(() => window.__POKEMON_WORLD_3D__.active), false);
        assert.equal(await page.evaluate(() => window.__POKEMON_WORLD_3D__.frame), null);
        const paused = await page.evaluate(() => window.__POKEMON_GAME__.player.steps);
        await page.keyboard.press('s');
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.player.steps), paused);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !window.__POKEMON_GAME__.activeMenu);
        assert.equal(await page.evaluate(() => window.__POKEMON_WORLD_3D__.active), true);
        for (const [key, menu] of [['x', 'dex'], ['b', 'bag']]) {
            await page.keyboard.press(key);
            await page.waitForFunction(name => window.__POKEMON_GAME__.activeMenu === name, menu);
            await page.keyboard.press('Escape');
        }
        await page.screenshot({ path: path.join(outputDirectory, 'desktop-world.png') });
    });
    await check('Battle attack, healing, capture, and return to exploration', async () => {
        // Arrange a repeatable encounter through the exposed game API, then use player controls.
        await page.evaluate(() => {
            const game = window.__POKEMON_GAME__;
            const spawn = game.wildSpawns.filter(entry => entry.active).sort((a, b) => a.pokemon.level - b.pokemon.level)[0];
            Math.random = () => 0.1;
            game.startWildEncounter(spawn);
        });
        await page.waitForFunction(() => window.__POKEMON_GAME__.battle?.phase === 'choice');
        await page.waitForFunction(() => window.__POKEMON_GAME__.battle3DReady);
        assert.equal(await page.evaluate(() => window.__POKEMON_WORLD_3D__.active), false);
        assert.ok(await page.locator('.move-effectiveness').count() > 0);
        assert.match(await page.locator('.capture-action').innerText(), /\d+%/);
        const wildHp = await page.evaluate(() => window.__POKEMON_GAME__.battle.wild.currentHp);
        await page.keyboard.press('1');
        await page.waitForFunction(() => ['choice', 'victory', 'lost'].includes(window.__POKEMON_GAME__.battle?.phase));
        assert.ok(await page.evaluate(hp => window.__POKEMON_GAME__.battle.wild.currentHp < hp, wildHp));
        const potions = await page.evaluate(() => window.__POKEMON_GAME__.inventory.potions);
        await page.keyboard.press('p');
        await page.waitForFunction(() => window.__POKEMON_GAME__.battle?.phase === 'choice');
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.inventory.potions), potions - 1);
        await page.screenshot({ path: path.join(outputDirectory, 'desktop-battle.png') });
        const balls = await page.evaluate(() => window.__POKEMON_GAME__.inventory.balls);
        await page.keyboard.press('b');
        await page.waitForFunction(() => window.__POKEMON_GAME__.battle?.phase === 'caught');
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.inventory.balls), balls - 1);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.party.length), 2);
        await page.locator('.battle-result button').click();
        await page.waitForFunction(() => !window.__POKEMON_GAME__.battle);
        assert.equal(await page.evaluate(() => window.__POKEMON_WORLD_3D__.active), true);
    });
    await check('Battle switching spends a turn and fainted partners cannot transfer their old attack', async () => {
        await page.evaluate(() => {
            const game = window.__POKEMON_GAME__;
            game.party.forEach(pokemon => { pokemon.currentHp = pokemon.maxHp; });
            const spawn = game.wildSpawns.filter(entry => entry.active).sort((a, b) => a.pokemon.level - b.pokemon.level)[0];
            game.startWildEncounter(spawn);
        });
        await page.waitForFunction(() => window.__POKEMON_GAME__.battle?.phase === 'choice');
        const replacement = await page.evaluate(() => ({ uid: window.__POKEMON_GAME__.party[1].uid, hp: window.__POKEMON_GAME__.party[1].currentHp }));
        await page.keyboard.press('q');
        await page.locator('.battle-party-list button').first().click();
        await page.waitForFunction(() => window.__POKEMON_GAME__.battle?.phase === 'choice');
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.battle.playerUid), replacement.uid);
        assert.ok(await page.evaluate(hp => window.__POKEMON_GAME__.battlePokemon.currentHp < hp, replacement.hp));
        const enemyHp = await page.evaluate(() => {
            const game = window.__POKEMON_GAME__;
            game.battlePokemon.currentHp = 1;
            game.battle.wild.speed = 9999;
            return game.battle.wild.currentHp;
        });
        await page.keyboard.press('1');
        await page.waitForFunction(() => window.__POKEMON_GAME__.battle?.phase === 'choice');
        assert.notEqual(await page.evaluate(() => window.__POKEMON_GAME__.battle.playerUid), replacement.uid);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.battle.wild.currentHp), enemyHp);
        await page.keyboard.press('r');
        await page.waitForFunction(() => window.__POKEMON_GAME__.battle?.phase === 'fled');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => !window.__POKEMON_GAME__.battle);
    });
    await check('Pokedex search, type/status filters, and typing do not move the player', async () => {
        await page.keyboard.press('x');
        const search = page.locator('.dex-filters input');
        const steps = await page.evaluate(() => window.__POKEMON_GAME__.player.steps);
        await search.fill('Bulbasaur');
        assert.equal(await page.locator('.dex-list button').count(), 1);
        assert.match(await page.locator('.dex-list').innerText(), /妙蛙种子/);
        await search.fill('not-a-pokemon');
        assert.equal(await page.locator('.dex-list button').count(), 0);
        await search.fill('');
        await page.locator('.dex-filters select').nth(0).selectOption('grass');
        await page.locator('.dex-filters select').nth(1).selectOption('caught');
        assert.ok(await page.locator('.dex-list button').count() >= 1);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.player.steps), steps);
        await page.locator('.dex-filters select').nth(0).selectOption('all');
        await page.locator('.dex-filters select').nth(1).selectOption('all');
        await page.locator('.menu-close').click();
    });
    await check('Collection reward is granted once and persisted', async () => {
        await page.evaluate(() => {
            const game = window.__POKEMON_GAME__;
            game.caughtIds = new Set([1, 4, 7, 10, 13]);
            game.seenIds = new Set([...game.seenIds, ...game.caughtIds]);
        });
        const before = await page.evaluate(() => ({ coins: window.__POKEMON_GAME__.coins, reward: window.__POKEMON_GAME__.currentQuest.coins }));
        await page.locator('.quest-claim').click();
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.coins), before.coins + before.reward);
        await page.evaluate(() => window.__POKEMON_GAME__.claimQuestReward());
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.coins), before.coins + before.reward);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.claimedRewards.length), 1);
    });
    await check('Quality, reduced motion, save export, rejected import, and confirmed import', async () => {
        await page.locator('.topbar-nav button').last().click();
        await page.locator('.adventure-settings select').selectOption('low');
        await page.locator('.adventure-settings input[type=checkbox]').check();
        await page.waitForFunction(() => document.documentElement.classList.contains('reduce-motion'));
        assert.equal(await page.evaluate(() => window.__POKEMON_WORLD_3D__.effectiveQuality), 'low');
        assert.equal(await page.evaluate(() => window.__POKEMON_WORLD_3D__.reducedMotion), true);
        const downloadPromise = page.waitForEvent('download');
        await page.locator('.save-actions button').nth(0).click();
        const download = await downloadPromise;
        const savePath = path.join(outputDirectory, 'exported-save.json');
        await download.saveAs(savePath);
        const exported = JSON.parse(fs.readFileSync(savePath, 'utf8'));
        assert.equal(exported.party.length, 2);
        assert.equal(exported.claimedRewards.length, 1);
        const input = page.locator('input[type=file]');
        await input.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{bad json') });
        await page.waitForFunction(() => window.__POKEMON_GAME__.toast.startsWith('无法导入'));
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.pendingImport), null);
        const imported = { ...exported, coins: exported.coins + 9 };
        await input.setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(imported)) });
        await page.locator('.import-dialog').waitFor();
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.coins), exported.coins);
        await page.locator('.import-dialog button').first().click();
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.coins), exported.coins);
        await input.setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(imported)) });
        await page.locator('.confirm-import').click();
        await page.waitForFunction(() => !window.__POKEMON_GAME__.pendingImport);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.coins), imported.coins);
    });
    await check('Automatic save persists movement and caught party across reload', async () => {
        await page.waitForFunction(() => window.__POKEMON_GAME__.saveStatus === '已保存');
        const snapshot = await page.evaluate(() => ({
            steps: window.__POKEMON_GAME__.player.steps,
            party: window.__POKEMON_GAME__.party.map(pokemon => pokemon.speciesId),
            balls: window.__POKEMON_GAME__.inventory.balls
        }));
        await page.reload();
        await page.waitForFunction(() => window.__POKEMON_GAME__?.threeReady);
        assert.deepEqual(await page.evaluate(() => ({
            steps: window.__POKEMON_GAME__.player.steps,
            party: window.__POKEMON_GAME__.party.map(pokemon => pokemon.speciesId),
            balls: window.__POKEMON_GAME__.inventory.balls
        })), snapshot);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.settings.quality), 'low');
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.settings.reducedMotion), true);
        assert.equal(await page.evaluate(() => window.__POKEMON_GAME__.claimedRewards.length), 1);
    });
    }
    await context.close();

    const mobileContext = await browser.newContext({
        viewport: { width: 844, height: 390 }, deviceScaleFactor: 1,
        isMobile: true, hasTouch: true, serviceWorkers: 'block'
    });
    const mobile = await mobileContext.newPage();
    mobile.setDefaultTimeout(45000);
    watchPage(mobile, 'mobile');
    await check('Mobile landscape starter, world, and menu are usable without horizontal overflow', async () => {
        await mobile.goto(url);
        await mobile.locator('.starter-card').first().waitFor();
        await mobile.screenshot({ path: path.join(outputDirectory, 'mobile-starter.png') });
        await mobile.locator('.starter-card').first().click();
        await mobile.waitForFunction(() => window.__POKEMON_GAME__?.threeReady);
        assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await mobile.screenshot({ path: path.join(outputDirectory, 'mobile-world.png') });
        await mobile.locator('.mobile-game-nav button').last().click();
        await mobile.waitForFunction(() => window.__POKEMON_GAME__.activeMenu === 'help');
        await mobile.locator('.adventure-settings select').selectOption('low');
        await mobile.locator('.save-actions button').first().scrollIntoViewIfNeeded();
        const exportBox = await mobile.locator('.save-actions button').first().boundingBox();
        assert.ok(exportBox && exportBox.y >= 0 && exportBox.y + exportBox.height <= 390);
        await mobile.waitForFunction(() => !document.querySelector('.menu-fade-enter-active, .menu-slide-enter-active'));
        await mobile.screenshot({ animations: 'disabled', path: path.join(outputDirectory, 'mobile-help.png') });
        await mobile.locator('.menu-close').click();
        await mobile.evaluate(() => {
            const game = window.__POKEMON_GAME__;
            game.party.push({ ...game.party[0], uid: 'qa-mobile-reserve' });
            game.startWildEncounter(game.wildSpawns.find(spawn => spawn.active));
        });
        await mobile.waitForFunction(() => window.__POKEMON_GAME__.battle?.phase === 'choice');
        for (const button of await mobile.locator('.utility-actions button').all()) {
            const bounds = await button.boundingBox();
            assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 845 && bounds.y + bounds.height <= 391);
        }
        await mobile.screenshot({ path: path.join(outputDirectory, 'mobile-battle.png') });
        await mobile.locator('.utility-actions button').last().click();
        await mobile.locator('.battle-party-list button').first().waitFor();
        await mobile.screenshot({ path: path.join(outputDirectory, 'mobile-switch.png') });
    });
    await mobileContext.close();

    const offlineContext = await browser.newContext({ viewport: { width: 1000, height: 650 }, serviceWorkers: 'allow' });
    const offlinePage = await offlineContext.newPage();
    offlinePage.setDefaultTimeout(45000);
    watchPage(offlinePage, 'offline');
    await check('Installed service worker reloads the saved game and all core assets while offline', async () => {
        await offlinePage.goto(url);
        await offlinePage.evaluate(() => navigator.serviceWorker.ready);
        await offlinePage.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
        await offlinePage.locator('.starter-card').first().click();
        await offlinePage.waitForFunction(() => window.__POKEMON_GAME__?.threeReady);
        await offlinePage.waitForFunction(() => window.__POKEMON_GAME__.saveStatus === '已保存');
        await offlineContext.setOffline(true);
        // Also stop the origin: this verifies real cache availability independently of
        // navigator.onLine, which Edge can report as true after an emulated offline navigation.
        await new Promise(resolve => server.close(resolve));
        const offlineResponse = await offlinePage.reload();
        assert.equal(offlineResponse.fromServiceWorker(), true);
        await offlinePage.waitForFunction(() => window.__POKEMON_GAME__?.threeReady);
        assert.equal(await offlinePage.evaluate(() => window.__POKEMON_GAME__.screen), 'world');
        assert.equal(await offlinePage.evaluate(() => window.__POKEMON_GAME__.party[0].speciesId), 1);
        await offlinePage.screenshot({ path: path.join(outputDirectory, 'offline-world.png') });
    });
    await offlineContext.close();
    await check('No browser runtime errors or failed HTTP assets', async () => assert.deepEqual(errors, []));
}

main().catch(error => {
    errors.push(error.stack || String(error));
    console.error(error);
    process.exitCode = 1;
}).finally(async () => {
    fs.writeFileSync(path.join(outputDirectory, 'report.json'), JSON.stringify({ checks, errors, warnings }, null, 2));
    console.log(`Evidence: ${outputDirectory}`);
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
});
