(() => {
  const defaults = { delay: 5, limit: 10 };
  let options = { ...defaults }, running = false, phase = 'stopped', detail = 'Press Start in the extension.';
  let observedBusy = false, due = 0, sends = 0, route = location.href, epoch = 0, inserting = false;
  let submission = null, lastSend = null;
  let protection = { state: 'inactive', detail: 'Background protection activates with Start.' };
  const events = [];
  const visible = el => Boolean(el && el.getClientRects().length);
  const find = selector => [...document.querySelectorAll(selector)].find(visible);
  const busy = () => Boolean(find('[data-testid="stop-button"], button[aria-label="Stop generating"], button[aria-label="Stop streaming"], button[aria-label="Stop response"]'));
  const editor = () => find('#prompt-textarea, textarea[data-testid="prompt-textarea"], [contenteditable="true"][data-testid="prompt-textarea"]');
  const sendButton = () => find('button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label="Send message"]');
  const text = el => el instanceof HTMLTextAreaElement ? el.value : el.textContent;
  const editable = el => el && !el.disabled && !el.readOnly && el.getAttribute('aria-disabled') !== 'true' && (el instanceof HTMLTextAreaElement || el.isContentEditable);
  const dialog = () => find('[role="dialog"], [role="alertdialog"]');
  function state(next, message) {
    if (phase !== next || detail !== message) {
      events.unshift({ time: Date.now(), state: next, message });
      events.splice(40);
    }
    phase = next; detail = message;
  }
  function updateProtection(enable) {
    const token = epoch;
    protection = { state: enable ? 'requesting' : 'releasing', detail: enable ? 'Requesting background protection.' : 'Restoring tab setting.' };
    Promise.resolve().then(() => chrome.runtime.sendMessage({ type: enable ? 'AUTOPILOT_PROTECT' : 'AUTOPILOT_RELEASE' })).then(result => {
      if (token !== epoch) return;
      protection = result?.error || !result ? { state: 'error', detail: result?.error || 'No background worker response.' } : { state: enable ? 'active' : 'inactive', detail: enable ? 'Automatic discarding disabled for this session. Browser heartbeat enabled.' : 'Original tab discard setting restored.' };
    }).catch(() => { if (token === epoch) protection = { state: 'error', detail: 'Background protection unavailable. Reload the extension and tab.' }; });
  }
  function stop(message = 'Stopped by you.') {
    running = false; observedBusy = false; due = 0; submission = null; epoch++;
    state('stopped', message);
    updateProtection(false);
  }
  function snapshot() {
    const el = editor(), send = sendButton();
    return { running, phase, detail, sends, limit: options.limit, delay: options.delay, due, lastSend,
      protection, hidden: document.hidden, updatedAt: Date.now(), controls: { editor: Boolean(el), editable: Boolean(editable(el)), send: Boolean(send), sendEnabled: Boolean(send && !send.disabled && send.getAttribute('aria-disabled') !== 'true'), busy: busy(), draft: Boolean(el && text(el).trim()), dialog: Boolean(dialog()) }, events };
  }
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message?.type === 'AUTOPILOT_WAKE') { runTick().then(() => reply(snapshot())); return true; }
    if (message?.type === 'AUTOPILOT_STATUS') reply(snapshot());
    if (message?.type === 'AUTOPILOT_STOP') { stop(); reply(snapshot()); }
    if (message?.type === 'AUTOPILOT_START') {
      const delay = Number(message.options?.delay), limit = Number(message.options?.limit);
      if (!Number.isInteger(delay) || delay < 3 || delay > 300 || !Number.isInteger(limit) || limit < 1 || limit > 100) { reply({ error: 'Invalid settings.' }); return; }
      if (running) { reply(snapshot()); return; }
      options = { delay, limit }; epoch++; sends = 0; lastSend = null; submission = null;
      route = location.href; running = true; updateProtection(true); observedBusy = busy(); due = observedBusy ? 0 : Date.now() + delay * 1000;
      state(observedBusy ? 'generating' : 'countdown', observedBusy ? 'Response in progress. Waiting for it to finish.' : 'Start requested. First continue is scheduled.');
      reply(snapshot());
    }
  });
  function input(event) {
    if (event.isTrusted && !inserting && running) stop('Paused because you typed. Press Start to resume.');
  }
  document.addEventListener('input', input, true);
  document.addEventListener('keydown', input, true);
  async function tick() {
    if (location.href !== route) { route = location.href; stop('Conversation changed. Press Start in the new conversation.'); }
    if (!running) return;
    if (sends >= options.limit && !submission) { stop('Send limit reached. Press Start for a new session.'); return; }
    const el = editor();
    if (dialog()) { stop('A dialog needs your attention. Resolve it and press Start.'); return; }
    if (submission) {
      if (busy() || (el === submission.editor && !text(el).trim())) {
        sends++; lastSend = Date.now(); submission = null; due = 0;
        observedBusy = busy();
        state(observedBusy ? 'generating' : 'waiting', 'Submission observed. Waiting for a response to finish.');
        if (sends >= options.limit) stop('Send limit reached. Press Start for a new session.');
      } else if (Date.now() - submission.at >= 5000) stop('Send was not confirmed. Review the page and any unsent continue draft before restarting.');
      return;
    }
    if (busy()) { observedBusy = true; due = 0; state('generating', 'Response in progress. Waiting for it to finish.'); return; }
    if (observedBusy) { observedBusy = false; due = Date.now() + options.delay * 1000; state('countdown', 'Response finished. Next continue is scheduled.'); }
    if (!due) { state('waiting', 'Waiting to observe a response. No repeat send without a response cycle.'); return; }
    if (!editable(el)) { state('blocked', 'No supported editable composer found. Open the conversation; Codex task views may be unsupported.'); return; }
    if (text(el).trim()) { stop('An existing draft needs your attention. Nothing was overwritten.'); return; }
    state('countdown', 'Next continue is scheduled.');
    if (Date.now() < due) return;
    const token = epoch;
    due = 0;
    state('sending', 'Entering continue and checking the Send control.');
    inserting = true;
    try {
      if (el instanceof HTMLTextAreaElement) {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'continue');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        // DOM focus stays within this document; never activate a tab/window.
        el.focus({ preventScroll: true });
        if (!document.execCommand('insertText', false, 'continue')) { stop('Composer rejected text insertion. Manual input is required.'); return; }
      }
    } finally { inserting = false; }
    // Wait for the site's editor framework, then recheck all cancellation conditions.
    await new Promise(resolve => setTimeout(resolve, 250));
    if (!running || token !== epoch) return;
    const send = sendButton();
    if (location.href !== route || busy() || dialog() || editor() !== el || text(el).trim() !== 'continue' || !send || send.disabled || send.getAttribute('aria-disabled') === 'true') {
      stop('Send is unavailable or the page changed. Review the unsent draft before restarting.'); return;
    }
    submission = { at: Date.now(), editor: el };
    state('confirming', 'Send clicked. Checking that the page accepted the submission.');
    send.click();
  }
  let ticking = false;
  async function runTick() {
    if (ticking) return;
    ticking = true;
    try { await tick(); } catch { stop('Automation encountered a page error. Reload the tab and try again.'); }
    finally { ticking = false; }
  }
  setInterval(runTick, 500);
  // DOM changes continue to arrive in background tabs even when interval
  // callbacks are delayed. Do not use animation-frame scheduling here.
  new MutationObserver(() => {
    if (!running) return;
    if (!submission && busy()) observedBusy = true;
    runTick();
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'aria-label', 'data-testid', 'hidden', 'style', 'class'] });
})();
