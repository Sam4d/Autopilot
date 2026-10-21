const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const path = require('node:path');

async function fixture(t, { enabled = true, draft = '', contenteditable = false } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('https://chatgpt.com/**', route => route.fulfill({ body: '<html><body></body></html>', contentType: 'text/html' }));
  await page.goto('https://chatgpt.com/c/test');
  await page.clock.install();
  await page.setContent(`${contenteditable ? '<div id="prompt-textarea" contenteditable="true"></div>' : '<textarea id="prompt-textarea"></textarea>'}<button data-testid="send-button">Send</button>`);
  await page.evaluate(({ enabled, draft }) => {
    window.sent = [];
    window.settings = { enabled, delay: 3, limit: 1 };
    window.chrome = { storage: { local: { get: async () => window.settings }, onChanged: { addListener: fn => window.updateSettings = fn } } };
    const el = document.querySelector('#prompt-textarea');
    if (el.tagName === 'TEXTAREA') el.value = draft; else el.textContent = draft;
    document.querySelector('button').onclick = () => {
      window.sent.push(el.value ?? el.textContent);
      if (el.tagName === 'TEXTAREA') el.value = ''; else el.textContent = '';
    };
  }, { enabled, draft });
  await page.addScriptTag({ path: path.resolve('extension/content.js') });
  return page;
}
async function finish(page) {
  await page.evaluate(() => {
    const stop = document.createElement('button'); stop.dataset.testid = 'stop-button'; stop.textContent = 'Stop'; document.body.append(stop);
  });
  await page.clock.runFor(1000);
  await page.evaluate(() => document.querySelector('[data-testid="stop-button"]').remove());
  await page.clock.runFor(4500);
}
test('idle pages never send; one observed completion sends once and respects limit', async t => {
  const page = await fixture(t);
  await page.clock.runFor(10000);
  assert.deepEqual(await page.evaluate(() => sent), []);
  await finish(page);
  assert.deepEqual(await page.evaluate(() => sent), ['continue']);
  await finish(page);
  assert.deepEqual(await page.evaluate(() => sent), ['continue']);
});
test('contenteditable composer sends continue', async t => {
  const page = await fixture(t, { contenteditable: true }); await finish(page);
  assert.deepEqual(await page.evaluate(() => sent), ['continue']);
});
for (const [name, options] of [['disabled', { enabled: false }], ['existing draft', { draft: 'my work' }]]) {
  test(`${name} prevents submission`, async t => {
    const page = await fixture(t, options); await finish(page);
    assert.deepEqual(await page.evaluate(() => sent), []);
    if (options.draft) assert.equal(await page.locator('textarea').inputValue(), options.draft);
  });
}
test('approval dialog blocks continuation', async t => {
  const page = await fixture(t); await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div role="dialog">Approve action</div>'));
  await finish(page); assert.deepEqual(await page.evaluate(() => sent), []);
});
test('turning off during delay cancels continuation', async t => {
  const page = await fixture(t);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button data-testid="stop-button">Stop</button>'));
  await page.clock.runFor(1000);
  await page.evaluate(() => document.querySelector('[data-testid="stop-button"]').remove());
  await page.clock.runFor(1000);
  await page.evaluate(() => updateSettings({ enabled: { newValue: false } }, 'local'));
  await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sent), []);
});
test('user typing during delay cancels and preserves their draft', async t => {
  const page = await fixture(t);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button data-testid="stop-button">Stop</button>'));
  await page.clock.runFor(1000);
  await page.evaluate(() => document.querySelector('[data-testid="stop-button"]').remove());
  await page.clock.runFor(1000);
  await page.locator('textarea').fill('my next question');
  await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sent), []);
  assert.equal(await page.locator('textarea').inputValue(), 'my next question');
});
test('conversation navigation cancels an observed completion', async t => {
  const page = await fixture(t);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button data-testid="stop-button">Stop</button>'));
  await page.clock.runFor(1000);
  await page.evaluate(() => { document.querySelector('[data-testid="stop-button"]').remove(); history.pushState({}, '', '/c/other'); });
  await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sent), []);
});
