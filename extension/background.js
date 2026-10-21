// A browser-owned heartbeat complements throttled page timers. Sessions remain
// bound to tab IDs, never to whichever tab/window happens to be active.
const KEY = 'autopilotBackgroundSessions';
const ALARM = 'autopilot-background-heartbeat';
let queue = Promise.resolve();
const serial = task => { const next = queue.then(task); queue = next.catch(() => {}); return next; };
const supported = url => /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//.test(url || '');
async function sessions() { return (await chrome.storage.session.get(KEY))[KEY] || {}; }
async function save(all) {
  await chrome.storage.session.set({ [KEY]: all });
  if (Object.keys(all).length) {
    if (!await chrome.alarms.get(ALARM)) await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
  } else await chrome.alarms.clear(ALARM);
}
async function release(id, all) {
  const previous = all[id];
  if (!previous) return;
  try { await chrome.tabs.update(Number(id), { autoDiscardable: previous.autoDiscardable }); }
  catch (error) {
    // A closed tab needs no restoration; preserve a live-tab failure for retry.
    try { await chrome.tabs.get(Number(id)); } catch { delete all[id]; return; }
    throw error;
  }
  delete all[id];
}
async function protect(tab) {
  const all = await sessions();
  if (!all[tab.id]) {
    const current = await chrome.tabs.get(tab.id);
    all[tab.id] = { autoDiscardable: current.autoDiscardable !== false };
    // Persist the original setting before changing the tab, so worker restarts
    // and an update failure cannot lose the restoration information.
    await save(all);
  }
  await chrome.tabs.update(tab.id, { autoDiscardable: false });
  return { protected: true };
}
async function unprotect(id) {
  const all = await sessions();
  if (!all[id]) return { protected: false };
  await release(id, all); await save(all);
  return { protected: false };
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || !supported(sender.url || sender.tab.url)) return;
  if (!['AUTOPILOT_PROTECT', 'AUTOPILOT_RELEASE'].includes(message?.type)) return;
  serial(() => message.type === 'AUTOPILOT_PROTECT' ? protect(sender.tab) : unprotect(sender.tab.id))
    .then(reply, error => reply({ error: error.message }));
  return true;
});
async function heartbeat() {
  const all = await sessions();
  for (const id of Object.keys(all)) {
    try {
      const data = await chrome.tabs.sendMessage(Number(id), { type: 'AUTOPILOT_WAKE' });
      if (!data?.running) await release(id, all);
    } catch {
      try { await release(id, all); } catch { /* Retain original setting and retry next heartbeat. */ }
    }
  }
  await save(all);
}
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === ALARM) serial(heartbeat).catch(() => {}); });
chrome.tabs.onRemoved.addListener(id => { serial(async () => { const all = await sessions(); delete all[id]; await save(all); }).catch(() => {}); });
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.status === 'loading' || change.discarded === true) serial(() => unprotect(id)).catch(() => {});
});
// Alarms are not guaranteed to survive a browser restart. Reconcile persisted
// session metadata whenever the worker is loaded; never restart automation.
serial(heartbeat).catch(() => {});
