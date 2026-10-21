const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { mkdir, readFile } = require('node:fs/promises');
const path = require('node:path');
test('dashboard and popup integrate with content script via simulated extension messaging', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const conversation = await context.newPage();
  await conversation.route('https://chatgpt.com/**', route => route.fulfill({ contentType: 'text/html', body: '<html><title>Test conversation</title><body><textarea id="prompt-textarea"></textarea><button data-testid="send-button">Send</button><script>window.sent=[];document.querySelector("button").onclick=()=>{sent.push(document.querySelector("textarea").value);document.querySelector("textarea").value="";};</script></body></html>' }));
  await conversation.goto('https://chatgpt.com/c/integration');
  await conversation.evaluate(() => { window.chrome = { runtime: { id: 'test', sendMessage: async message => ({ protected: message.type === 'AUTOPILOT_PROTECT' }), onMessage: { addListener: fn => window.receive = fn } } }; });
  await conversation.addScriptTag({ path: path.resolve('extension/content.js') });
  const errors = [], created = [], destinations = [];
  let preferences = {}, activeId = 1;
  const otherTab = await context.newPage(); await otherTab.setContent('<textarea>other conversation draft</textarea>');
  async function ui(name) {
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    await page.exposeFunction('sendToConversation', (id, message) => { destinations.push(id); assert.equal(id, 1); return conversation.evaluate(message => new Promise(resolve => receive(message, { id: 'test' }, resolve)), message); });
    await page.exposeFunction('getPreferences', defaults => ({ ...defaults, ...preferences }));
    await page.exposeFunction('setPreferences', data => { Object.assign(preferences, data); });
    await page.exposeFunction('listTabs', query => { const tabs = [{ id: 1, windowId: 10, title: 'Test conversation' }, { id: 2, windowId: 20, title: 'Other conversation' }]; return query.active ? tabs.filter(tab => tab.id === activeId) : tabs; });
    await page.exposeFunction('createTab', data => created.push(data));
    await page.addInitScript(() => {
      window.chrome = { storage: { local: { get: defaults => getPreferences(defaults), set: data => setPreferences(data) } },
        runtime: { getURL: file => `chrome-extension://test/${file}` },
        tabs: { query: query => listTabs(query), sendMessage: (id, message) => sendToConversation(id, message), create: data => createTab(data) } };
    });
    await page.route('https://autopilot.test/**', async route => {
      const file = new URL(route.request().url()).pathname.slice(1);
      const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
      await route.fulfill({ body: await readFile(path.resolve('extension', file)), contentType: types[file.split('.').pop()] });
    });
    await page.goto(`https://autopilot.test/${name}`); return page;
  }
  const dashboard = await ui('dashboard.html');
  await dashboard.getByRole('heading', { name: 'Stopped', exact: true }).waitFor();
  assert.match(await dashboard.locator('#checks').innerText(), /Supported composer detected/);
  await dashboard.locator('#delay').fill('3'); await dashboard.locator('#limit').fill('2');
  await dashboard.getByRole('button', { name: '▶ Start', exact: true }).click();
  await dashboard.waitForFunction(() => document.querySelector('#count').textContent === '1 / 2', { timeout: 15000 });
  assert.deepEqual(await conversation.evaluate(() => sent), ['continue']);
  await dashboard.getByRole('button', { name: '■ Stop', exact: true }).click();
  await dashboard.waitForFunction(() => document.querySelector('#detail').textContent.includes('Stopped by you'));
  assert.match(await dashboard.locator('#detail').innerText(), /Stopped by you/);
  activeId = 2;
  const popup = await ui('popup.html');
  await popup.getByRole('heading', { name: 'Stopped', exact: true }).waitFor();
  assert.equal(await popup.locator('#tab').inputValue(), '1');
  assert.ok(destinations.every(id => id === 1));
  assert.equal(await otherTab.locator('textarea').inputValue(), 'other conversation draft');
  await popup.getByRole('button', { name: 'Open full status page' }).click();
  await popup.waitForTimeout(100); assert.match(created[0].url, /dashboard.html/);
  await dashboard.setViewportSize({ width: 1100, height: 1100 });
  await mkdir('dist', { recursive: true });
  await dashboard.screenshot({ path: 'dist/dashboard.png', fullPage: true });
  assert.deepEqual(errors, []);
});
