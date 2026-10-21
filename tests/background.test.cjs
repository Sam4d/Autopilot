const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('extension/background.js', 'utf8');
const flush = async () => { for (let n = 0; n < 12; n++) await new Promise(resolve => setImmediate(resolve)); };
async function fixture() {
  const stored = {}, updates = [], messages = [], alarms = new Map();
  const tabs = new Map([[11, { id: 11, windowId: 1, autoDiscardable: true }], [22, { id: 22, windowId: 2, autoDiscardable: false }]]);
  const listeners = {};
  let running = true, connected = true, failUpdate = false;
  const chrome = {
    storage: { session: { get: async key => ({ [key]: structuredClone(stored[key]) }), set: async data => Object.assign(stored, structuredClone(data)) } },
    runtime: { id: 'test', onMessage: { addListener: fn => listeners.message = fn } },
    alarms: { get: async name => alarms.get(name), create: async (name, info) => alarms.set(name, info), clear: async name => alarms.delete(name), onAlarm: { addListener: fn => listeners.alarm = fn } },
    tabs: {
      get: async id => { if (!tabs.has(id)) throw Error('Tab closed'); return { ...tabs.get(id) }; },
      update: async (id, data) => {
        if (failUpdate || !tabs.has(id)) throw Error('Update rejected');
        assert.deepEqual(Object.keys(data), ['autoDiscardable']);
        updates.push({ id, ...data }); Object.assign(tabs.get(id), data);
      },
      sendMessage: async (id, data) => { messages.push({ id, ...data }); if (!connected) throw Error('No receiver'); return { running }; },
      onRemoved: { addListener: fn => listeners.removed = fn }, onUpdated: { addListener: fn => listeners.updated = fn }
    }
  };
  const reload = () => vm.runInNewContext(source, { chrome }); reload(); await flush();
  const command = (type, id = 11) => new Promise(resolve => listeners.message({ type: `AUTOPILOT_${type}` }, { id: 'test', url: 'https://chatgpt.com/c/test', tab: { id } }, resolve));
  return { command, tabs, stored, updates, messages, alarms, listeners, reload, setRunning: value => running = value, setConnected: value => connected = value, setFailure: value => failUpdate = value };
}
test('background protection and heartbeat target original tabs across windows without activation', async () => {
  const f = await fixture(); await f.command('PROTECT'); await f.command('PROTECT', 22);
  assert.equal(f.tabs.get(11).autoDiscardable, false); assert.equal(f.alarms.size, 1);
  const scheduled = f.alarms.get('autopilot-background-heartbeat');
  f.listeners.updated(999, { status: 'loading' }); await flush();
  assert.equal(f.alarms.get('autopilot-background-heartbeat'), scheduled, 'Browsing elsewhere must not reset the heartbeat');
  f.listeners.alarm({ name: 'autopilot-background-heartbeat' }); await flush();
  assert.deepEqual(f.messages.map(item => item.id), [11, 22]);
  assert.ok(f.messages.every(item => item.type === 'AUTOPILOT_WAKE'));
  await f.command('RELEASE'); await f.command('RELEASE', 22);
  assert.equal(f.tabs.get(11).autoDiscardable, true); assert.equal(f.tabs.get(22).autoDiscardable, false);
  assert.equal(f.alarms.size, 0);
});
test('worker restart retains original setting and restores it on disconnected page', async () => {
  const f = await fixture(); await f.command('PROTECT'); f.reload(); await flush();
  assert.equal(f.tabs.get(11).autoDiscardable, false);
  f.setConnected(false); f.listeners.alarm({ name: 'autopilot-background-heartbeat' }); await flush();
  assert.equal(f.tabs.get(11).autoDiscardable, true); assert.equal(f.alarms.size, 0);
});
test('navigation and closed tabs release protection and metadata', async () => {
  const f = await fixture(); await f.command('PROTECT');
  f.listeners.updated(11, { status: 'loading' }); await flush(); assert.equal(f.tabs.get(11).autoDiscardable, true);
  await f.command('PROTECT'); f.tabs.delete(11); f.listeners.removed(11); await flush();
  assert.equal(f.alarms.size, 0); assert.deepEqual(f.stored.autopilotBackgroundSessions, {});
});
test('stopped sessions are reconciled and restoration failures retain retry metadata', async () => {
  const f = await fixture(); await f.command('PROTECT'); f.setRunning(false); f.setFailure(true);
  f.listeners.alarm({ name: 'autopilot-background-heartbeat' }); await flush();
  assert.ok(f.stored.autopilotBackgroundSessions[11]);
  f.setFailure(false); f.listeners.alarm({ name: 'autopilot-background-heartbeat' }); await flush();
  assert.equal(f.tabs.get(11).autoDiscardable, true); assert.equal(f.alarms.size, 0);
});
test('messages from pages outside supported sites cannot change tab protection', async () => {
  const f = await fixture();
  const accepted = f.listeners.message({ type: 'AUTOPILOT_PROTECT' }, { id: 'test', url: 'https://example.com/', tab: { id: 11 } }, () => {});
  assert.equal(accepted, undefined); assert.deepEqual(f.updates, []);
});
