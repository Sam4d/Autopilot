const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const path = require('node:path');
async function fixture(t, { draft = '', contenteditable = false } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route('https://chatgpt.com/**', route => route.fulfill({ body: '<html><body></body></html>', contentType: 'text/html' }));
  await page.goto('https://chatgpt.com/c/test'); await page.clock.install();
  await page.setContent(`${contenteditable ? '<div id="prompt-textarea" contenteditable="true"></div>' : '<textarea id="prompt-textarea"></textarea>'}<button data-testid="send-button">Send</button>`);
  await page.evaluate(draft => {
    window.sent = [];
    window.chrome = { runtime: { id: 'test', onMessage: { addListener: fn => window.receive = fn } } };
    window.command = (type, options = { delay: 3, limit: 2 }) => new Promise(resolve => receive({ type: `AUTOPILOT_${type}`, options }, { id: 'test' }, resolve));
    const el = document.querySelector('#prompt-textarea');
    if (el.tagName === 'TEXTAREA') el.value = draft; else el.textContent = draft;
    document.querySelector('button').onclick = () => {
      sent.push(el.value ?? el.textContent);
      if (el.tagName === 'TEXTAREA') el.value = ''; else el.textContent = '';
    };
  }, draft);
  await page.addScriptTag({ path: path.resolve('extension/content.js') }); return page;
}
const status = page => page.evaluate(() => command('STATUS'));
const start = (page, limit = 2) => page.evaluate(limit => command('START', { delay: 3, limit }), limit);
async function busy(page) {
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button data-testid="stop-button">Stop</button>'));
  await page.clock.runFor(1000);
}
async function finish(page) {
  await page.evaluate(() => document.querySelector('[data-testid="stop-button"]').remove());
  await page.clock.runFor(4500);
}
test('idle is off; Start sends first continue; no duplicate without response; cap stops', async t => {
  const page = await fixture(t); await page.clock.runFor(10000);
  assert.deepEqual(await page.evaluate(() => sent), []);
  await start(page); await page.clock.runFor(4500);
  assert.deepEqual(await page.evaluate(() => sent), ['continue']);
  assert.equal((await status(page)).sends, 1);
  await page.clock.runFor(10000); assert.equal((await status(page)).sends, 1);
  await busy(page); await finish(page);
  assert.equal((await status(page)).sends, 2); assert.equal((await status(page)).running, false);
});
test('Start during response waits and contenteditable submission works', async t => {
  const page = await fixture(t, { contenteditable: true }); await busy(page); await start(page);
  await page.clock.runFor(5000); assert.deepEqual(await page.evaluate(() => sent), []);
  await finish(page); assert.deepEqual(await page.evaluate(() => sent), ['continue']);
});
test('existing draft is preserved and reports reason', async t => {
  const page = await fixture(t, { draft: 'my work' }); await start(page); await page.clock.runFor(4500);
  assert.deepEqual(await page.evaluate(() => sent), []); assert.equal(await page.locator('textarea').inputValue(), 'my work');
  assert.match((await status(page)).detail, /existing draft/);
});
test('dialog prevents continuation', async t => {
  const page = await fixture(t); await start(page);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div role="dialog">Approve action</div>'));
  await page.clock.runFor(4500); assert.deepEqual(await page.evaluate(() => sent), []);
  assert.match((await status(page)).detail, /dialog/);
});
test('Stop during countdown cancels continuation; restart resets count', async t => {
  const page = await fixture(t); await start(page); await page.clock.runFor(1000);
  await page.evaluate(() => command('STOP')); await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sent), []);
  await start(page, 1); await page.clock.runFor(4500); assert.equal((await status(page)).sends, 1);
  await start(page); assert.equal((await status(page)).sends, 0);
});
test('user typing pauses and preserves the draft', async t => {
  const page = await fixture(t); await start(page); await page.clock.runFor(1000);
  await page.locator('textarea').fill('my next question'); await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sent), []); assert.equal(await page.locator('textarea').inputValue(), 'my next question');
  assert.match((await status(page)).detail, /typed/);
});
test('conversation navigation stops the session', async t => {
  const page = await fixture(t); await start(page); await page.clock.runFor(1000);
  await page.evaluate(() => history.pushState({}, '', '/c/other')); await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sent), []); assert.match((await status(page)).detail, /Conversation changed/);
});
test('unsupported composer reports blocked status and does not send', async t => {
  const page = await fixture(t); await page.locator('textarea').evaluate(el => el.remove());
  await start(page); await page.clock.runFor(5000);
  assert.equal((await status(page)).phase, 'blocked'); assert.deepEqual(await page.evaluate(() => sent), []);
});
test('disabled Send is not clicked and unsent text is reported', async t => {
  const page = await fixture(t); await page.locator('button').evaluate(el => el.disabled = true);
  await start(page); await page.clock.runFor(4500);
  assert.equal((await status(page)).sends, 0); assert.match((await status(page)).detail, /Send is unavailable/);
  assert.equal(await page.locator('textarea').inputValue(), 'continue');
});
test('unconfirmed clicks stop without being counted or retried', async t => {
  const page = await fixture(t); await page.evaluate(() => document.querySelector('button').onclick = () => {});
  await start(page); await page.clock.runFor(10000);
  assert.equal((await status(page)).sends, 0); assert.match((await status(page)).detail, /not confirmed/);
});
test('invalid options rejected and repeated Start does not reset running count', async t => {
  const page = await fixture(t);
  const invalid = await page.evaluate(() => command('START', { delay: 0, limit: -1 })); assert.match(invalid.error, /Invalid/);
  await start(page); await page.clock.runFor(4500); await start(page);
  assert.equal((await status(page)).sends, 1);
});
test('Stop between insertion and click prevents sending', async t => {
  const page = await fixture(t); await start(page); await page.clock.runFor(3100);
  await page.evaluate(() => command('STOP')); await page.clock.runFor(1500);
  assert.deepEqual(await page.evaluate(() => sent), []);
});
test('background target continues while another tab receives typing without focus theft', async t => {
  const page = await fixture(t, { contenteditable: true });
  await page.evaluate(() => { chrome.runtime.sendMessage = async message => ({ protected: message.type === 'AUTOPILOT_PROTECT' }); });
  const other = await page.context().newPage();
  await other.goto('about:blank'); await other.setContent('<textarea id="other"></textarea>');
  await other.bringToFront(); await other.locator('textarea').fill('unrelated work');
  await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }));
  await start(page); await page.clock.runFor(4500);
  assert.deepEqual(await page.evaluate(() => sent), ['continue']);
  assert.equal(await other.locator('textarea').inputValue(), 'unrelated work');
  assert.equal(await other.evaluate(() => document.activeElement.id), 'other');
  const data = await status(page); assert.equal(data.hidden, true); assert.equal(data.protection.state, 'active');
  await busy(page); await finish(page);
  assert.deepEqual(await page.evaluate(() => sent), ['continue', 'continue']);
  await other.locator('textarea').press('End'); await other.locator('textarea').pressSequentially(' still typing');
  assert.equal(await other.locator('textarea').inputValue(), 'unrelated work still typing');
});
test('browser heartbeat runs a due continuation even without page interval callbacks', async t => {
  const page = await fixture(t); await start(page);
  // Move wall clock without firing setInterval: simulates a delayed background timer.
  await page.clock.setSystemTime(Date.now() + 60000);
  const wake = page.evaluate(() => command('WAKE'));
  await page.clock.runFor(300); await wake;
  assert.deepEqual(await page.evaluate(() => sent), ['continue']);
});
