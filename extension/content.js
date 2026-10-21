(() => {
  const defaults = { enabled: false, delay: 5, limit: 10 };
  let settings = { ...defaults };
  let observedBusy = false;
  let idleSince = 0;
  let sends = 0;
  let route = location.href;
  let activity = 0;
  let pending = false;
  let inserting = false;
  const visible = element => Boolean(element && element.getClientRects().length);
  const find = selector => [...document.querySelectorAll(selector)].find(visible);
  const busy = () => Boolean(find('[data-testid="stop-button"], button[aria-label="Stop generating"], button[aria-label="Stop streaming"], button[aria-label="Stop response"]'));
  const editor = () => find('#prompt-textarea, textarea[data-testid="prompt-textarea"], [contenteditable="true"][data-testid="prompt-textarea"]');
  const sendButton = () => find('button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label="Send message"]');
  const text = el => el instanceof HTMLTextAreaElement ? el.value : el.textContent;
  function reset() { observedBusy = false; idleSince = 0; pending = false; }
  chrome.storage.local.get(defaults).then(value => { settings = value; });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of Object.keys(defaults)) if (changes[key]) settings[key] = changes[key].newValue ?? defaults[key];
    reset();
  });
  // Any user input cancels this response's scheduled continuation.
  document.addEventListener('input', event => { if (event.isTrusted && !inserting) { activity++; reset(); } }, true);
  document.addEventListener('keydown', event => { if (event.isTrusted && !inserting) { activity++; reset(); } }, true);
  async function tick() {
    if (location.href !== route) { route = location.href; reset(); }
    if (!settings.enabled || sends >= settings.limit) { reset(); return; }
    if (busy()) { observedBusy = true; idleSince = 0; return; }
    if (!observedBusy || pending) return;
    if (!idleSince) idleSince = Date.now();
    if (Date.now() - idleSince < Math.max(3, settings.delay) * 1000) return;
    const el = editor();
    // Never overwrite a draft or interact with approval dialogs.
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true' || text(el).trim() || find('[role="dialog"], [role="alertdialog"]')) { reset(); return; }
    pending = true;
    const before = activity;
    const url = location.href;
    if (el instanceof HTMLTextAreaElement) {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'continue');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      el.focus();
      inserting = true;
      try { document.execCommand('insertText', false, 'continue'); } finally { inserting = false; }
    }
    // Allow the site's editor framework to update the submit button.
    await new Promise(resolve => setTimeout(resolve, 250));
    const send = sendButton();
    if (settings.enabled && before === activity && location.href === url && !busy() && text(el).trim() === 'continue' && send && !send.disabled && send.getAttribute('aria-disabled') !== 'true' && !find('[role="dialog"], [role="alertdialog"]')) {
      sends++;
      send.click();
    }
    reset();
  }
  setInterval(() => { tick().catch(() => reset()); }, 500);
})();
