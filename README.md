# Autopilot Continue · Edge extension

Press **Start** to send `continue` in a selected ChatGPT conversation or Codex web task, then automatically continue after observed responses finish. The popup and full status page show a live countdown, confirmed sends, compatibility checks, and the last 40 status changes. No API key or server required.

![Autopilot status dashboard](dist/dashboard.png)

## Install or update

1. [Download the extension ZIP](https://github.com/Sam4d/Autopilot/raw/refs/heads/main/dist/autopilot-continue.zip) and extract it.
2. Open `edge://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the extracted folder containing `manifest.json` (or this repository's `extension` folder).
4. For an update, replace the existing extension files and click **Reload** on its card. Remove the old copy if installing into a new folder, to avoid two copies running.
5. Reload your ChatGPT/Codex web tab, then pin and open **Autopilot Continue**.

## Start and check a session

1. Open the conversation you want to continue. On a new conversation, write your initial task manually first: this extension always sends the fixed message `continue`.
2. Open the extension popup or its **Open full status page** button. Select your conversation tab. Click **Refresh** if you opened a new tab.
3. Choose the delay and send limit. For your first live check, use **3 seconds** and **1 send**.
4. Press **Start**. If a response is already generating, it waits. Otherwise, it schedules the first `continue` immediately after your chosen delay.
5. Watch the status: **Continuing soon → Entering message → Confirming send → Response in progress**. “Confirmed sends” increments when the composer clears or a stop control appears. This confirms submission behavior, not that the server successfully completed a task.
6. After subsequent responses finish, it schedules another `continue`, up to the limit. If no response cycle is detected, it waits instead of repeatedly sending.

**Stop** cancels future sends in the selected tab. It does not stop a response or action already running on the website, and may leave an inserted but unsent `continue` draft. Use the site's Stop control for an active response. Closing the popup/dashboard does not stop a session. Reloading, closing, or navigating the conversation ends that session. Press Start again to begin a fresh counter. Sessions never resume automatically after reload or browser restart.

Starting another tab does not stop the first: each tab has its own session and limit. Check the selected tab before pressing Stop. Keep one session active if you want a predictable overall cap.

## Codex website in Edge

Open an **existing task** at `chatgpt.com/codex`, then open the extension and select that tab. The badge should say **Codex web**. Built-in detection supports task follow-up composers with a single editor and a local Send control, plus recognized task Stop labels. Press Start to continue the task after the current run finishes.

If its controls are not detected, expand **Configure Codex / custom controls** and select the actual message box, Send, and Stop controls on your page. The picker handles Codex layouts without relying on ChatGPT-specific element IDs. Selecting a control does not activate it. All three custom selections must be complete before Start. See [Codex setup instructions](docs/CODEX.md).

Codex's task list/new-task overview is excluded from automation. Select the follow-up area of an existing task; this extension does not create new tasks for you.

## Use other tabs and windows

After Start, you can work in any other tab or Edge window, and close the popup/status page. The session stays on the original **tab ID**, even if that tab moves to another window. The extension never activates that tab or focuses its window; its editing is confined to that page. Typing elsewhere does not pause it. The tab picker shows window/tab IDs, remembers your last started target, and reopening the popup from another window keeps that target selected if it still exists.

For background reliability, version 1.2 adds:

- Page-change observation alongside the normal page timer, so response-control changes can be detected without waiting for a throttled interval.
- A browser service-worker heartbeat every 30 seconds while sessions are registered. It checks the original tab IDs and provides a fallback wake-up; alarms can still be delayed.
- Temporary `autoDiscardable: false` on each running tab. The prior setting is restored on Stop, session completion, navigation, or loss of the content script, with retry metadata retained if restoration fails.
- A **Background protection active** compatibility check. If protection is unavailable, reload the extension and conversation tab before relying on background operation.

**Edge setup:** open `edge://settings/system` and find the sleeping-tabs / “Never put these sites to sleep” settings (wording varies by Edge version). Add `chatgpt.com`, and `chat.openai.com` if you use it, as exceptions. Discard protection reduces automatic memory eviction; it is not a guarantee against Edge sleeping/freezing or administrator policies. The extension does not silently change global power settings.

Keep Edge running, the target tab open, your computer awake, and your account connected. This does not run while the browser is closed or the computer sleeps. Background countdowns are estimates. After updating, reload the extension and conversation tab; if Edge requests the new alarms permission, allow it to enable the heartbeat.

## Composer detection fixes in 1.3.1

Codex editors no longer need an HTML form or a `role="textbox"` attribute. Detection supports div-based rich editors, empty/plaintext-only contenteditable attributes, and prompt wrappers with a nested editor.

If you previously saved controls and still get an editor warning, use **Reset selected controls**, then try detection again or reselect the current controls. A stale mapping intentionally does not redirect automation to another editor. The **Diagnostics** section shows the loaded extension version and explains whether the editor is absent, read-only, ambiguous, or no longer matches a saved selection. **Copy diagnostics** copies technical flags only, without task URLs or conversation text.

## Status and troubleshooting

| Status | Meaning / next step |
| --- | --- |
| Stopped | Press Start; read the reason if it stopped automatically. |
| Continuing soon | Countdown before the next message. |
| Response in progress | A supported visible stop control is present. |
| Waiting for response | Submission was observed, but no complete response cycle has been detected yet. |
| Confirming send | Send was clicked; waiting up to 5 seconds for the page to react. |
| Needs attention | Supported editable composer is missing. Open the conversation, not a task overview. Stop if this view is unsupported. |
| Not connected | Reload the conversation after installing/updating and click Refresh. Check extension site access permissions. |

Typing in the target tab pauses its session. Typing in another tab or window does not. Existing drafts and visible dialogs stop it without overwriting drafts or clicking approval controls. Unavailable Send controls and unconfirmed sends stop the session with a specific reason. If text remains, review it before restarting. The activity history contains only status messages, never your conversation text.

The dashboard identifies background operation and reports protection status. Sleeping/discarded tabs cannot run normally; follow the Edge exceptions above. No timing guarantee applies while a page is throttled, frozen, or disconnected.

## Compatibility and boundaries

Runs on `https://chatgpt.com/*` and legacy `https://chat.openai.com/*`. Codex web has a task-form adapter and user-selected control mappings; it requires a follow-up editor, Send, and a detectable running/Stop control. Codex CLI, IDE extension, desktop app, other domains, and arbitrary task overview pages are unsupported. Localized labels or page markup changes may require an adapter update.

The extension cannot judge whether an answer needs continuation or whether an agent task is complete. More messages may consume your usage allowance and continue agent actions. It never handles approval prompts for you. Keep normal approval settings enabled and supervise consequential work.

## Verification and research

See [the research and verification report](docs/RESEARCH.md) for sources, design decisions, verified test scenarios, and limits. Automated tests use real Chromium with controlled DOM fixtures and simulated extension APIs. A signed-in ChatGPT/Codex session and a real Edge installation have **not** been verified in this environment. Follow the one-send live check above before longer sessions.

## Development

Requires Node.js 20+, npm, Python 3, and Chromium.

```sh
npm ci --cache /tmp/autopilot-npm-cache
npm test
npm run package
```

Set `CHROMIUM_PATH` if Chromium is not `/usr/bin/chromium`. No bundling step: reload the extension and conversation after source changes. `npm test` also generates `dist/dashboard.png`; `npm run package` creates `dist/autopilot-continue.zip` with the UI, source, and documentation. When shipping a change, regenerate both artifacts.

[Privacy policy](docs/PRIVACY.md). Not affiliated with OpenAI or Microsoft. Edge Add-ons store publication/signing is separate; this is an unpacked extension.
