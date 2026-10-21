const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const path = require('node:path');
async function fixture(t, custom = false) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('https://chatgpt.com/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' }));
  await page.goto('https://chatgpt.com/codex/tasks/task_fixture'); await page.clock.install();
  await page.setContent(custom
    ? '<div><div contenteditable="true" role="textbox" id="custom-editor"></div><button id="custom-send">Continue task</button><button id="custom-stop">Pause run</button></div>'
    : '<form><textarea placeholder="Follow up on this task"></textarea><button type="submit">Send follow-up</button></form><button aria-label="Stop task">Stop</button>');
  await page.evaluate(custom => {
    window.sent = []; window.stopClicks = 0; window.saved = {};
    window.chrome = { storage: { local: { get: async defaults => ({ ...defaults, ...saved }), set: async values => Object.assign(saved, values) } }, runtime: { id: 'test', sendMessage: async message => ({ protected: message.type === 'AUTOPILOT_PROTECT' }), onMessage: { addListener: fn => window.receive = fn } } };
    window.command = (type, extra = {}) => new Promise(resolve => receive({ type: `AUTOPILOT_${type}`, options: { delay: 3, limit: 2 }, ...extra }, { id: 'test' }, resolve));
    const editor = document.querySelector('textarea, [contenteditable]');
    const submit = () => { sent.push(editor.value ?? editor.textContent); if (editor.tagName === 'TEXTAREA') editor.value = ''; else editor.textContent = ''; };
    if (custom) document.querySelector('#custom-send').onclick = submit;
    else document.querySelector('form').onsubmit = event => { event.preventDefault(); submit(); };
    document.querySelector(custom ? '#custom-stop' : '[aria-label="Stop task"]').onclick = () => stopClicks++;
  }, custom);
  await page.addScriptTag({ path: path.resolve('extension/content.js') });
  return page;
}
const status = page => page.evaluate(() => command('STATUS'));
test('Codex task form waits for task completion and submits follow-up, then repeats', async t => {
  const page = await fixture(t); const initial = await status(page);
  assert.equal(initial.site, 'Codex web'); assert.equal(initial.controls.editor, true); assert.equal(initial.controls.send, true);
  await page.evaluate(() => command('START')); await page.clock.runFor(4000); assert.deepEqual(await page.evaluate(() => sent), []);
  await page.locator('[aria-label="Stop task"]').evaluate(el => el.remove()); await page.clock.runFor(4500);
  assert.deepEqual(await page.evaluate(() => sent), ['continue']);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button aria-label="Stop task">Stop</button>')); await page.clock.runFor(1000);
  await page.locator('[aria-label="Stop task"]').evaluate(el => el.remove()); await page.clock.runFor(4500);
  assert.deepEqual(await page.evaluate(() => sent), ['continue', 'continue']); assert.equal((await status(page)).running, false);
});
test('Codex overview never sends to a new-task form', async t => {
  const page = await fixture(t); await page.locator('[aria-label="Stop task"]').evaluate(el => el.remove());
  await page.evaluate(() => history.pushState({}, '', '/codex')); await page.clock.runFor(500);
  await page.evaluate(() => command('START')); await page.clock.runFor(5000);
  assert.deepEqual(await page.evaluate(() => sent), []); assert.equal((await status(page)).controls.editor, false);
});
test('Codex custom picker saves actual controls without clicking them and supports completion', async t => {
  const page = await fixture(t, true);
  for (const [kind, selector] of [['editor', '#custom-editor'], ['send', '#custom-send'], ['stop', '#custom-stop']]) {
    await page.evaluate(kind => command('PICK', { kind }), kind);
    await page.locator(selector).click();
    await page.waitForFunction(kind => saved.controlBindings?.['https://chatgpt.com/codex']?.[kind], kind);
  }
  assert.deepEqual(await page.evaluate(() => sent), []); assert.equal(await page.evaluate(() => stopClicks), 0);
  assert.deepEqual((await status(page)).configured.sort(), ['editor', 'send', 'stop']);
  await page.evaluate(() => command('START')); await page.clock.runFor(4000); assert.deepEqual(await page.evaluate(() => sent), []);
  await page.locator('#custom-stop').evaluate(el => el.remove()); await page.clock.runFor(4500);
  assert.deepEqual(await page.evaluate(() => sent), ['continue']);
  await page.evaluate(() => command('RESET_CONTROLS')); assert.deepEqual((await status(page)).configured, []);
});
test('picker cancels on Escape and custom bindings fail closed when editor changes', async t => {
  const page = await fixture(t, true); await page.evaluate(() => command('PICK', { kind: 'editor' }));
  await page.keyboard.press('Escape'); assert.equal((await status(page)).picking, null);
  await page.evaluate(() => command('PICK', { kind: 'editor' })); await page.locator('#custom-editor').click();
  await page.waitForFunction(() => saved.controlBindings?.['https://chatgpt.com/codex']?.editor);
  await page.locator('#custom-editor').evaluate(el => el.id = 'changed-editor');
  await page.evaluate(() => command('START')); await page.clock.runFor(4500);
  assert.equal((await status(page)).controls.editor, false); assert.deepEqual(await page.evaluate(() => sent), []);
});
test('disabled Codex Send can be selected and partial setup cannot start', async t => {
  const page = await fixture(t, true);
  await page.locator('#custom-send').evaluate(el => el.disabled = true);
  await page.evaluate(() => command('PICK', { kind: 'send' }));
  const box = await page.locator('#custom-send').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction(() => saved.controlBindings?.['https://chatgpt.com/codex']?.send);
  const result = await page.evaluate(() => command('START'));
  assert.match(result.error, /Finish selecting/); assert.deepEqual(await page.evaluate(() => sent), []);
});
for (const mode of ['rich-without-form', 'plaintext-only', 'empty-contenteditable', 'prompt-wrapper']) {
  test(`Codex detects ${mode} composer and submits locally scoped Send`, async t => {
    const page = await fixture(t, true);
    await page.evaluate(mode => {
      const el = document.querySelector('#custom-editor'); el.removeAttribute('id'); el.removeAttribute('role');
      if (mode === 'plaintext-only') el.setAttribute('contenteditable', 'plaintext-only');
      if (mode === 'empty-contenteditable') el.setAttribute('contenteditable', '');
      if (mode === 'prompt-wrapper') { const wrapper = document.createElement('div'); wrapper.id = 'prompt-textarea'; el.replaceWith(wrapper); wrapper.append(el); }
      document.querySelector('#custom-send').textContent = 'Send follow-up';
      document.querySelector('#custom-stop').remove();
    }, mode);
    assert.equal((await status(page)).controls.editable, true);
    await page.evaluate(() => command('START')); await page.clock.runFor(4500);
    assert.deepEqual(await page.evaluate(() => sent), ['continue']);
  });
}
test('Codex reports ambiguity rather than guessing between multiple editors', async t => {
  const page = await fixture(t, true); await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<textarea></textarea>'));
  await page.evaluate(() => command('START')); await page.clock.runFor(4500);
  assert.equal((await status(page)).controls.editor, false);
  assert.match((await status(page)).detail, /2 possible editors/);
  assert.deepEqual(await page.evaluate(() => sent), []);
});
