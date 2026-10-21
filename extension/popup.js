const $ = id => document.getElementById(id);
const defaults = { delay: 5, limit: 10, lastTargetTabId: null };
let savedTarget = Number(new URLSearchParams(location.search).get('tab')) || null;
let selected = null, requesting = false, viewEpoch = 0;
let latestDiagnostics = {};
if (location.pathname.endsWith('/popup.html')) document.body.classList.add('popup');
else $('dashboard').hidden = true;
function notice(text) { $('notice').textContent = text; }
function disconnected(message) {
  $('connection').textContent = 'Disconnected'; $('phase').textContent = 'Not connected'; $('detail').textContent = message;
  $('start').disabled = true; $('stop').disabled = true; $('countdown').textContent = '—';
  $('checks').replaceChildren(); $('history').replaceChildren(); $('delay').disabled = false; $('limit').disabled = false; $('count').textContent = '—';
}
async function command(type, extra = {}) {
  if (selected === null) throw new Error('Choose a ChatGPT conversation tab first.');
  return chrome.tabs.sendMessage(selected, { type, ...extra });
}
function render(data) {
  if (!data || data.error) throw new Error(data?.error || 'No status response.');
  latestDiagnostics = { ...data.diagnostics, site: data.site, phase: data.phase, composerDiagnosis: data.composerDiagnosis, controls: data.controls, configured: data.configured };
  $('diagnostics').textContent = JSON.stringify(latestDiagnostics, null, 2);
  $('build').textContent = `v${data.version || 'unknown'}`;
  $('adapter').textContent = `${data.site || 'ChatGPT'} · Saved controls: ${data.configured?.join(', ') || 'built-in detection'}${data.picking ? ` · Selecting ${data.picking}: click it in the target tab` : ''}`;
  $('connection').textContent = `${data.site || 'ChatGPT'} · ${data.hidden ? 'background' : 'connected'}`;
  if (data.site === 'Codex web' && (!data.controls.editor || (data.configured?.length && data.configured.length < 3))) $('codex-setup').open = true;
  const names = { stopped: 'Stopped', generating: 'Response in progress', countdown: 'Continuing soon', sending: 'Entering message', confirming: 'Confirming send', waiting: 'Waiting for response', blocked: 'Needs attention' };
  $('phase').textContent = names[data.phase] || data.phase; $('detail').textContent = data.detail;
  $('count').textContent = `${data.sends} / ${data.limit}`;
  $('countdown').textContent = data.due ? `${Math.max(0, Math.ceil((data.due - Date.now()) / 1000))}s` : '—';
  $('start').disabled = data.running; $('stop').disabled = !data.running;
  $('delay').disabled = data.running; $('limit').disabled = data.running;
  if (data.running) { $('delay').value = data.delay; $('limit').value = data.limit; }
  const labels = [
    [data.controls.editor, 'Supported composer detected', 'Supported composer not found'],
    [data.controls.editable, 'Composer is editable', 'Composer is not editable'],
    [data.controls.send, 'Send control detected', 'Send control not found (may appear after typing)'],
    [!data.controls.draft, 'No existing draft', 'Draft present; it will not be overwritten'],
    [!data.controls.dialog, 'No visible dialog', 'Dialog requires your attention'],
    [data.protection?.state === 'active', 'Background protection active · no tab/window activation', data.protection?.detail || 'Background protection unavailable'],
    [!data.hidden, 'Conversation tab is visible', 'Running in background · heartbeat supports delayed timers']
  ];
  $('checks').replaceChildren(...labels.map(([ok, yes, no]) => { const li = document.createElement('li'); li.textContent = `${ok ? '✓' : '•'} ${ok ? yes : no}`; return li; }));
  $('history').replaceChildren(...data.events.map(event => { const li = document.createElement('li'); li.textContent = `${new Date(event.time).toLocaleTimeString()} · ${event.message}`; return li; }));
}
async function poll() {
  if (requesting) return;
  requesting = true;
  const target = selected, version = viewEpoch;
  try { const data = await command('AUTOPILOT_STATUS'); if (selected === target && version === viewEpoch) render(data); }
  catch { if (selected === target && version === viewEpoch) disconnected('Open a supported conversation. After installing/updating, reload that tab, then Refresh.'); }
  finally { requesting = false; }
}
async function refresh() {
  const tabs = await chrome.tabs.query({ url: ['https://chatgpt.com/*', 'https://chat.openai.com/*'] });
  const previous = selected;
  const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  $('tab').replaceChildren(...tabs.map(tab => { const option = document.createElement('option'); option.value = tab.id; option.textContent = `${tab.title || "Conversation"} · Window ${tab.windowId ?? "?"} / Tab ${tab.id}`; return option; }));
  selected = tabs.find(tab => tab.id === previous)?.id ?? tabs.find(tab => tab.id === savedTarget)?.id ?? tabs.find(tab => tab.id === active?.id)?.id ?? tabs[0]?.id ?? null;
  if (selected !== null) $('tab').value = String(selected);
  await poll();
}
$('tab').addEventListener('change', () => { selected = Number($('tab').value); viewEpoch++; notice(''); poll(); });
$('refresh').addEventListener('click', () => refresh().catch(error => notice(error.message)));
$('start').addEventListener('click', async () => {
  const options = { delay: Number($('delay').value), limit: Number($('limit').value) };
  if (!Number.isInteger(options.delay) || options.delay < 3 || options.delay > 300 || !Number.isInteger(options.limit) || options.limit < 1 || options.limit > 100) { notice('Use a delay of 3–300 seconds and a limit of 1–100.'); return; }
  const target = selected; viewEpoch++;
  try { await chrome.storage.local.set({ ...options, lastTargetTabId: target }); savedTarget = target; const data = await chrome.tabs.sendMessage(target, { type: 'AUTOPILOT_START', options }); if (selected !== target) return; render(data); notice('Session started. Further messages can consume usage and continue agent actions.'); }
  catch (error) { notice(error.message); }
});
$('stop').addEventListener('click', async () => { const target = selected; viewEpoch++; try { const data = await command('AUTOPILOT_STOP'); if (selected !== target) return; render(data); notice('Stopped. Already submitted messages and running responses are not cancelled.'); } catch (error) { notice(error.message); } });
$('dashboard').addEventListener('click', () => chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard.html${selected === null ? '' : `?tab=${selected}`}`) }));
chrome.storage.local.get(defaults).then(options => { savedTarget ??= options.lastTargetTabId; $('delay').value = options.delay; $('limit').value = options.limit; return refresh(); }).catch(error => notice(error.message));
setInterval(poll, 1000);

for (const kind of ['editor', 'send', 'stop']) $('pick-' + kind).addEventListener('click', async () => {
  try {
    render(await command('AUTOPILOT_PICK', { kind }));
    notice('Click the requested control in your target tab. Escape cancels. Open the full status page if the popup closes.');
  } catch (error) { notice(error.message); }
});
$('reset-controls').addEventListener('click', async () => {
  try { render(await command('AUTOPILOT_RESET_CONTROLS')); notice('Custom controls reset for this site and app.'); }
  catch (error) { notice(error.message); }
});

$('copy-diagnostics').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(latestDiagnostics, null, 2)); notice('Diagnostics copied. No conversation text or task URLs included.'); }
  catch { notice('Select and copy the diagnostic text below manually.'); }
});
