(() => {
  const defaults = { delay: 5, limit: 10 };
  let options = { ...defaults }, running = false, phase = 'stopped', detail = 'Press Start in the extension.';
  let observedBusy = false, due = 0, sends = 0, route = location.href, epoch = 0, inserting = false;
  let submission = null, lastSend = null;
  let protection = { state: 'inactive', detail: 'Background protection activates with Start.' };
  const events = [];
  const visible = el => Boolean(el && el.getClientRects().length);
  const find = selector => [...document.querySelectorAll(selector)].find(visible);
  const isCodex = () => /^\/codex(?:\/|$)/.test(location.pathname);
  const bindingKey = () => `${location.origin}/${isCodex() ? 'codex' : 'chatgpt'}`;
  let bindings = {}, picking = null, pickerCleanup = null;
  Promise.resolve(chrome.storage?.local?.get({ controlBindings: {} })).then(data => { bindings = data?.controlBindings || {}; }).catch(() => {});
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || !changes.controlBindings) return;
    const before = JSON.stringify(binding());
    bindings = changes.controlBindings.newValue || {};
    if (running && before !== JSON.stringify(binding())) stop('Control mapping changed in another tab. Review controls and press Start again.');
  });
  const codexOverview = () => isCodex() && /^\/codex(?:\/tasks?)?\/?$/.test(location.pathname);
  const binding = () => bindings[bindingKey()] || {};
  function resolve(kind) {
    const saved = binding()[kind];
    if (!saved) return null;
    try {
      const matches = [...document.querySelectorAll(saved.selector)].filter(visible);
      if (matches.length !== 1) return null;
      const el = matches[0];
      if (el.tagName !== saved.tag) return null;
      // Do not mistake a toggled Send control for the previously selected Stop.
      if (kind === 'stop' && el.textContent.trim() !== saved.label) return null;
      return el;
    } catch { return null; }
  }
  const editorSelector = 'textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';
  const isEditor = el => Boolean(el && (el instanceof HTMLTextAreaElement || el.isContentEditable));
  function normalizeEditor(el) {
    if (!el) return null;
    if (isEditor(el)) return el;
    const nested = [...el.querySelectorAll(editorSelector)].filter(item => visible(item) && isEditor(item));
    return nested.length === 1 ? nested[0] : null;
  }
  function editorCandidates() {
    return [...document.querySelectorAll(editorSelector)].filter(el => visible(el) && isEditor(el) && !el.closest('[role="dialog"], [role="alertdialog"]') && !el.parentElement?.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]'));
  }
  const codexTask = () => /^\/codex\/tasks?\/[^/]+/.test(location.pathname);
  function codexEditor() {
    if (!codexTask()) return null;
    const candidates = editorCandidates().filter(el => !el.disabled && !el.readOnly && el.getAttribute('aria-disabled') !== 'true');
    return candidates.length === 1 ? candidates[0] : null;
  }
  function codexSend() {
    const el = editor();
    if (!el) return null;
    const form = el.closest('form');
    // Codex rich editors can live in a div-based composer, without a form.
    // Search the smallest local composer first, never the page-wide toolbar.
    for (let scope = el.parentElement, depth = 0; scope && depth < 5; scope = scope.parentElement, depth++) {
      if (scope === document.body || scope === document.documentElement || scope.tagName === 'MAIN') break;
      if (editorCandidates().filter(candidate => scope.contains(candidate)).length !== 1) break;
      const candidates = [...scope.querySelectorAll('button, [role="button"]')].filter(button => {
        if (!visible(button)) return false;
        const label = button.getAttribute('aria-label') || button.getAttribute('title') || button.textContent.trim();
        return /^(?:send(?: (?:message|prompt|follow[ -]?up))?|submit(?: message)?)$/i.test(label) || button.getAttribute('data-testid') === 'send-button' || (scope === form && button.getAttribute('type') === 'submit');
      });
      if (candidates.length === 1) return candidates[0];
      if (candidates.length > 1 || scope === form) return null;
    }
    return null;
  }
  const busy = () => Boolean(binding().stop ? resolve('stop') : find('[data-testid="stop-button"], button[aria-label="Stop generating"], button[aria-label="Stop streaming"], button[aria-label="Stop response"]') || (codexTask() && find('button[aria-label="Stop task"], button[aria-label="Stop"], button[aria-label="Stop execution"], button[aria-label="Interrupt"]')));
  const editor = () => codexOverview() ? null : binding().editor ? normalizeEditor(resolve('editor')) : (normalizeEditor(find('#prompt-textarea, [data-testid="prompt-textarea"]')) || codexEditor());
  const sendButton = () => codexOverview() ? null : binding().send ? resolve('send') : (find('button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label="Send message"]') || (codexTask() ? codexSend() : null));
  function selectorFor(el) {
    for (const attr of ['id', 'data-testid', 'aria-label', 'title', 'name']) {
      const value = el.getAttribute(attr);
      if (!value) continue;
      const selector = `${el.tagName.toLowerCase()}[${attr}="${CSS.escape(value)}"]`;
      if (document.querySelectorAll(selector).length === 1) return selector;
    }
    const parts = [];
    for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
      const siblings = [...node.parentElement.children].filter(item => item.tagName === node.tagName);
      parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${siblings.indexOf(node) + 1})`);
    }
    return `html > ${parts.join(' > ')}`;
  }
  function cancelPicker() { pickerCleanup?.(); pickerCleanup = null; picking = null; }
  function pick(kind) {
    stop('Control setup started. Press Start after selecting your controls.');
    cancelPicker(); picking = kind;
    const banner = document.createElement('div');
    banner.setAttribute('data-autopilot-picker', 'true');
    banner.textContent = `Autopilot: click the ${kind === 'editor' ? 'Codex follow-up message box' : kind === 'send' ? 'follow-up Send button (not Create task)' : 'Stop/Cancel response button while Codex is running'}. Escape cancels.`;
    Object.assign(banner.style, { position: 'fixed', top: '12px', left: '12px', right: '12px', zIndex: '2147483647', background: '#123323', color: '#b5f5cc', border: '2px solid #b5f5cc', borderRadius: '10px', padding: '18px', font: '15px system-ui', pointerEvents: 'none' });
    document.documentElement.append(banner);
    const suppress = event => { event.preventDefault(); event.stopImmediatePropagation(); };
    const escape = event => { if (event.key === 'Escape') { suppress(event); cancelPicker(); state('stopped', 'Control selection cancelled.'); } };
    let picked = false;
    const choose = async event => {
      suppress(event);
      if (picked) return;
      const el = kind === 'editor' ? normalizeEditor(event.target.closest(editorSelector)) || normalizeEditor(event.target) : event.target.closest('button, [role="button"]');
      if (!el || !visible(el)) { banner.textContent = 'That is not a supported control. Try again, or press Escape.'; return; }
      picked = true;
      const saved = { selector: selectorFor(el), tag: el.tagName };
      if (kind === 'stop') saved.label = el.textContent.trim();
      const key = bindingKey();
      const next = { ...bindings, [key]: { ...binding(), [kind]: saved } };
      banner.remove(); picking = null;
      try {
        if (!chrome.storage?.local) throw Error('Storage unavailable');
        await chrome.storage.local.set({ controlBindings: next });
        bindings = next;
        state('stopped', `${kind} control saved for ${isCodex() ? 'Codex' : 'ChatGPT'}. Select remaining controls, then Start.`);
      } catch { state('stopped', 'Could not save control. Reload the extension and tab.'); }
    };
    // Select on pointerdown so disabled Send buttons can also be configured.
    // Swallow the entire gesture; never let selecting a control activate it.
    const down = event => { choose(event); };
    const up = event => { suppress(event); if (picked) setTimeout(() => { if (pickerCleanup === cleanup) cancelPicker(); }, 0); };
    const click = event => { suppress(event); if (picked) cancelPicker(); else { choose(event); setTimeout(() => { if (picked && pickerCleanup === cleanup) cancelPicker(); }, 0); } };
    const cleanup = () => {
      banner.remove();
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('click', click, true);
      window.removeEventListener('keydown', escape, true);
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('click', click, true);
    window.addEventListener('keydown', escape, true);
    pickerCleanup = cleanup;
  }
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
  function composerDiagnosis() {
    if (codexOverview()) return 'This is the Codex overview. Open an existing task, not the new-task composer.';
    const el = editor();
    if (el) return editable(el) ? 'Editor detected.' : 'The editor is present but disabled or read-only. Wait for the task to become editable.';
    if (binding().editor) return 'The saved message-box selection no longer matches. Reset selected controls and pick the editor again.';
    const candidates = editorCandidates();
    if (candidates.length > 1) return `Found ${candidates.length} possible editors. Use Pick message box to select the task follow-up editor.`;
    if (candidates.length && candidates.every(item => item.disabled || item.readOnly || item.getAttribute('aria-disabled') === 'true')) return 'The editor is present but disabled or read-only. Wait for the task to become editable.';
    if (candidates.length && isCodex() && !codexTask()) return 'An editor is visible on an unrecognized Codex route. Use Configure controls to select the task follow-up controls.';
    return 'No visible editable message box detected. Open the task conversation, then use Pick message box. Embedded or closed-shadow editors require additional support.';
  }
  function snapshot() {
    const el = editor(), send = sendButton();
    return { version: '1.3.1', composerDiagnosis: composerDiagnosis(), diagnostics: { version: '1.3.1', codex: isCodex(), taskRoute: codexTask(), overview: codexOverview(), visibleEditors: editorCandidates().length, customEditor: Boolean(binding().editor), frames: document.querySelectorAll('iframe').length }, site: isCodex() ? 'Codex web' : 'ChatGPT', picking, configured: Object.keys(binding()), running, phase, detail, sends, limit: options.limit, delay: options.delay, due, lastSend,
      protection, hidden: document.hidden, updatedAt: Date.now(), controls: { editor: Boolean(el), editable: Boolean(editable(el)), send: Boolean(send), sendEnabled: Boolean(send && !send.disabled && send.getAttribute('aria-disabled') !== 'true'), busy: busy(), draft: Boolean(el && text(el).trim()), dialog: Boolean(dialog()) }, events };
  }
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message?.type === 'AUTOPILOT_PICK' && ['editor', 'send', 'stop'].includes(message.kind)) { pick(message.kind); reply(snapshot()); return; }
    if (message?.type === 'AUTOPILOT_RESET_CONTROLS') {
      stop('Custom controls cleared. Built-in detection restored.'); cancelPicker(); delete bindings[bindingKey()];
      Promise.resolve(chrome.storage?.local?.set({ controlBindings: bindings })).then(() => reply(snapshot()), () => reply({ error: 'Could not save reset. Reload and try again.' })); return true;
    }
    if (message?.type === 'AUTOPILOT_WAKE') { runTick().then(() => reply(snapshot())); return true; }
    if (message?.type === 'AUTOPILOT_STATUS') reply(snapshot());
    if (message?.type === 'AUTOPILOT_STOP') { cancelPicker(); stop(); reply(snapshot()); }
    if (message?.type === 'AUTOPILOT_START') {
      const delay = Number(message.options?.delay), limit = Number(message.options?.limit);
      if (!Number.isInteger(delay) || delay < 3 || delay > 300 || !Number.isInteger(limit) || limit < 1 || limit > 100) { reply({ error: 'Invalid settings.' }); return; }
      if (running) { reply(snapshot()); return; }
      if (Object.keys(binding()).length && !['editor', 'send', 'stop'].every(kind => binding()[kind])) { reply({ error: 'Finish selecting message box, Send, and Stop, or reset custom controls first.' }); return; }
      cancelPicker();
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
    if (location.href !== route) { route = location.href; cancelPicker(); stop('Conversation changed. Press Start in the new conversation.'); }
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
    if (!editable(el)) { state('blocked', composerDiagnosis()); return; }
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
