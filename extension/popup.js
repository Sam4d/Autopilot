const defaults = { enabled: false, delay: 5, limit: 10 };
chrome.storage.local.get(defaults).then(settings => {
  document.querySelector('#enabled').checked = settings.enabled;
  document.querySelector('#delay').value = settings.delay;
  document.querySelector('#limit').value = settings.limit;
});
document.querySelector('#save').addEventListener('click', async () => {
  const delay = Number(document.querySelector('#delay').value);
  const limit = Number(document.querySelector('#limit').value);
  if (!Number.isInteger(delay) || delay < 3 || delay > 300 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    document.querySelector('#status').textContent = 'Enter a delay of 3–300 and a limit of 1–100.';
    return;
  }
  await chrome.storage.local.set({ enabled: document.querySelector('#enabled').checked, delay, limit });
  document.querySelector('#status').textContent = 'Saved. Reloading a tab resets its send count.';
});
