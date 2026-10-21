# Autopilot Continue for Microsoft Edge

An unpacked Manifest V3 extension that types and submits `continue` after it observes ChatGPT or Codex web finish a response. Disabled by default. No API key, server, or paid extension service is required. Your normal ChatGPT/Codex usage limits still apply.

## Install in Edge

1. [Download the extension ZIP](https://github.com/Sam4d/Autopilot/raw/refs/heads/main/dist/autopilot-continue.zip) and extract it, or clone this repository.
2. Open `edge://extensions` and enable **Developer mode**.
3. Click **Load unpacked**. Select the extracted folder containing `manifest.json` (or the repository's `extension` folder).
4. Reload any existing ChatGPT/Codex web tabs.
5. Pin **Autopilot Continue**, open its popup, enable it, choose a delay and send limit, and click **Save**.
6. Send your first prompt manually. Keep the tab open. After an observed response finishes, the extension waits, enters `continue`, and clicks Send.

To stop, disable it in the popup and save, or disable/remove it in Edge. Reloading a tab resets its send count. Enabling it on an already idle page does not send anything; start a response first. Settings apply to all matching tabs, but each tab has its own counter. Use one active conversation if you want a predictable overall limit.

## Behavior and limits

- Default: disabled, 5-second delay, maximum 10 automatic sends per tab page session. Limits can be set from 1–100; delay from 3–300 seconds.
- Observes visible stop controls, then waits for them to disappear. Does not decide whether the response actually needs continuation: it can keep asking after a complete answer until the limit.
- Never overwrites a nonempty composer. Typing while waiting cancels that scheduled send. Visible dialogs block submission; the extension does not click approval controls.
- If the editor accepts the text but no usable Send button appears, `continue` may remain as an unsent draft. Review it manually.
- Supports `chatgpt.com` (including `/codex` when its controls match) and legacy `chat.openai.com`. Does not support the Codex CLI, IDE extension, desktop app, other domains, or all Codex task views.
- ChatGPT/Codex can change their page markup or localize labels. Unknown controls cause the extension to do nothing. Background-tab throttling can delay detection; a response completed before detection is intentionally ignored.
- Automatically sending `continue` may consume credits or let an agent take further actions. Keep normal product approval settings enabled and supervise consequential tasks.

## Development and tests

Requires Node.js 20+, npm, Python 3 (ZIP packaging), and Chromium for browser tests.

```sh
npm ci --cache /tmp/autopilot-npm-cache
npm test
npm run package
```

Tests use `/usr/bin/chromium`; set `CHROMIUM_PATH` for another Chromium installation. They exercise completion detection, textarea and contenteditable submission, idle behavior, opt-out, draft preservation, dialogs, and the repeat limit against a simulated page in a real browser. They do not validate a signed-in live ChatGPT/Codex session. After installing in Edge, manually verify one response with a limit of 1 before longer use.

`dist/autopilot-continue.zip` contains the extension plus documentation. No bundling step is needed. After editing source, click **Reload** on the extension card and reload the target tab.

See [privacy](docs/PRIVACY.md). This project is not affiliated with OpenAI or Microsoft. Edge Add-ons store publication and signing are separate steps; this repository provides an unpacked extension.
