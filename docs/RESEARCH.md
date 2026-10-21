# Research and verification report

Research date: 21 October 2026. Version: 1.3.1.

## Finding

A Manifest V3 Edge extension can provide explicit per-tab Start/Stop and useful local telemetry without a backend. It can observe supported page controls and submit a fixed message. It cannot promise reliable unattended operation across every ChatGPT/Codex interface: private page markup, background throttling, page lifecycle, and server-side failures remain outside its control. A live status page makes those limits visible; it does not remove them.

## Sources actually consulted

The public documentation hostnames returned proxy `403 Forbidden` in this cloud environment. The official source repositories below were successfully retrieved and read instead. Google's repository is an archived documentation snapshot (the cited files include older update dates); it supports the established extension architecture, not a claim that current ChatGPT markup is stable. MDN and Microsoft sources were fetched from their current main branches.

1. [Microsoft Edge: sideload an extension](https://github.com/MicrosoftDocs/edge-developer/blob/main/microsoft-edge/extensions/getting-started/extension-sideloading.md). Documents Developer mode, Load unpacked, and reloading during development. We package an unpacked extension; we do not claim Edge Add-ons publication.
2. [Google Chrome: content scripts](https://github.com/GoogleChrome/developer.chrome.com/blob/main/site/en/docs/extensions/mv3/content_scripts/index.md). Describes isolated script worlds sharing the page DOM. We use DOM controls rather than reading application-internal JavaScript state or extracting session credentials.
3. [Google Chrome: message passing](https://github.com/GoogleChrome/developer.chrome.com/blob/main/site/en/docs/extensions/mv3/messaging/index.md). Documents `tabs.sendMessage`, `runtime.onMessage`, and synchronous replies. The dashboard directly requests snapshots and sends commands to the selected tab. A Manifest V3 event-driven background worker now adds tab protection and heartbeat messages; it is not an always-running process.
4. [Google Chrome: activeTab](https://github.com/GoogleChrome/developer.chrome.com/blob/main/site/en/docs/extensions/mv3/manifest/activeTab/index.md). Describes temporary, gesture-scoped host access. A full dashboard needs to discover matching conversation tabs, so this extension uses narrowly scoped host permissions for the two supported sites instead. It requests neither `<all_urls>` nor the broad `tabs` permission.
5. [MDN: Page Visibility API](https://github.com/mdn/content/blob/main/files/en-us/web/api/page_visibility_api/index.md). Documents background timer throttling. We show a background warning and treat countdowns as estimates; we do not claim exact timing or promise recovery after a tab is discarded. Version 1.2 temporarily disables automatic discarding for running tabs, without changing global sleep settings.
6. [MDN: Document.execCommand](https://github.com/mdn/content/blob/main/files/en-us/web/api/document/execcommand/index.md). Marks the method deprecated and explains that editing events can fire synchronously or vary by browser. The contenteditable adapter uses `insertText` with a synchronous insertion guard and checks for rejection. The textarea adapter uses its native value setter and an input event. Both are tested; future editor changes may still need a different adapter.
7. [OpenAI Codex: configuration pointer](https://github.com/openai/codex/blob/main/docs/config.md). Points to the Codex configuration documentation; it does not provide a supported browser-DOM completion/submission interface. The CLI repository is not evidence that our Codex web selectors work. We make no universal Codex compatibility claim.

We did not access a signed-in user account, scrape private conversations, or verify every current Codex view. No public supported ChatGPT DOM contract was established by this research. A generic “done” keyword detector would be unreliable, so this implementation observes visible stop controls disappearing instead. A response that starts and ends between observations can be missed; waiting is safer than blind retries.

## How the implementation works

Start schedules the first message after the chosen delay on an idle supported page, or waits for an already-running response. After submission, the counter increases only when the same composer clears or a supported stop control appears. This is **submission evidence**, not proof of a successful server response. A click without either signal stops after five seconds and is not retried. Future sends require an observed busy-to-idle cycle. A fresh Start resets the per-tab limit; repeated Start during a running session does not reset it.

The dashboard polls status once a second. The content script checks the DOM every 500 ms, on relevant DOM mutations, and on browser-heartbeat messages, with a single in-flight tick. It tracks an operation generation so Stop invalidates an insertion awaiting Send. Navigation, manual typing, visible dialogs, nonempty drafts, and failed controls produce explicit reasons. The last 40 state transitions live only in memory. The status page is an observer; the conversation tab owns execution, so closing the dashboard does not end the session.

The ChatGPT selector adapter recognizes `#prompt-textarea`, the prompt-textarea test ID, send-button/stop-button test IDs, and selected English accessibility labels. Unknown controls yield a blocked/disconnected/waiting state. The extension cannot identify every inline approval, rate-limit, network, or task error; it never deliberately approves actions, and it may stop or wait when the UI cannot be interpreted. DOM observations are heuristics, not a product API.

## Background operation findings (version 1.2)

Two additional current Chromium sources were retrieved and read:

8. [Chromium tabs API schema](https://github.com/chromium/chromium/blob/main/chrome/common/extensions/api/tabs.json). Defines tab IDs, window IDs, `autoDiscardable`, and `tabs.update`. This supports per-tab protection against **automatic low-resource discarding**, not a universal keep-awake guarantee. The only `tabs.update` property used by the worker is `autoDiscardable`; it never sets `active` or invokes window focus APIs. The original boolean is saved before changing it and restored later.
9. [Chromium alarms API schema](https://github.com/chromium/chromium/blob/main/extensions/common/api/alarms.webidl). Defines repeating browser alarms and explicitly notes that firing can be delayed. A 0.5-minute alarm complements the 500-ms content timer and DOM observer. The manifest requires Chromium 120+ for the 30-second interval. This is a fallback, not exact scheduling or an OS wake mechanism.

The background worker stores registered tab IDs and original discard settings in `storage.session`. Its operations are serialized so Start/Stop/restoration cannot overwrite each other's metadata. It reconciles registrations when it loads, retains restoration failures for retry, and cleans up stopped, reloaded, closed, or disconnected pages. It does not target the currently active tab. The popup persists the last started tab ID and carries the selected ID into a newly opened dashboard, rather than changing target when you work in another window.

The contenteditable adapter focuses the editor **within its own document**, with scrolling suppressed. It does not focus the browser window or activate the target tab. The native textarea adapter does not require focus. Input listeners belong only to the target document; typing in another tab cannot cancel it.

A `MutationObserver` requests checks when relevant DOM controls change, independently of interval timing. Browser heartbeat messages request the same single-flight check. No audio, debugger attachment, broad host permissions, or artificial global power changes are used to evade lifecycle controls. Edge sleeping-tabs exceptions are an explicit user setting; automatic-discard protection alone is insufficient to guarantee the tab never sleeps. Browser closure, OS sleep, manual discard, site/UI changes, network failure, and policy-enforced suspension remain limitations.

## Codex web adapter (version 1.3)

The user confirmed the target is **Codex's website in Edge**, not the CLI or VS Code. The prior ChatGPT-only selector set was insufficient evidence of Codex support. Version 1.3 adds a task-specific adapter: on `/codex/task/<id>` and `/codex/tasks/<id>` it can use a unique textarea/contenteditable, with or without a form, and a uniquely identified local Send control, plus recognized task Stop labels. These are conservative DOM heuristics validated with fixtures, not independently verified current Codex markup.

A control picker addresses other task layouts without guessing task-creation or approval buttons. The user selects the real follow-up editor, Send, and Stop on the signed-in page. Pointer gestures are intercepted so choosing Send/Stop does not activate them; disabled Send buttons are selectable. Mappings are local, separated by site and app, and custom mode requires all three controls. Ambiguous/missing selected controls fail closed. Stop mappings also check the selected button label to avoid treating a changed button as the original Stop. Changes made in another tab pause an active session before switching mappings.

The Codex task overview is deliberately excluded from submission. User-selected mappings may require re-selection after a Codex UI change, especially structural selectors where stable attributes are unavailable. Selecting controls is configuration, not a substitute for observing a real completion cycle; the one-send live test remains necessary.

## Composer detection correction (version 1.3.1)

A user reported the generic “No supported editable composer” state on Codex. Inspection established a concrete implementation limitation: automatic detection required a form and a role-bearing contenteditable, which excluded div-based rich editors. This does not prove the exact DOM of the user's page, which was not available.

The correction accepts visible unique editable roots without requiring a form or textbox role, handles `contenteditable=""` and `plaintext-only`, and resolves a prompt container to its actual nested editor. Send discovery starts at the editor's local container and stops before page-wide toolbar scopes; ambiguous editors/buttons are not selected automatically. Stale custom mappings still fail closed and explicitly request reset/reselection rather than silently targeting a different editor.

The UI now includes the extension build version and copyable diagnostic data: route category booleans, editor/frame counts, selected control kinds, control availability, and the composer diagnosis. It includes no task URLs, selectors, conversation text, or credentials. Additional regression fixtures cover no-form rich editors, plaintext-only and empty contenteditable attributes, prompt wrappers, and ambiguity. A signed-in live-page check remains outstanding.

## Automated validation

`npm test` runs 30 tests: 25 browser tests in headless Chromium and 5 service-worker tests with simulated Chrome APIs:

- Ten Codex-focused browser tests (including the five composer regressions above): task-form completion/follow-up repetition, overview exclusion, custom control selection without button activation, Escape/missing-control handling, and disabled Send selection/partial-setup rejection.
- Disabled/idle behavior, first Start, no duplicate sends without a response cycle, and limit enforcement.
- Start during generation and contenteditable submission.
- Existing-draft preservation, manual typing, visible dialogs, and conversation navigation.
- Stop during countdown and between insertion and click; restart counter behavior.
- Missing composers, disabled Send controls, unconfirmed submission timeout, and invalid settings.
- Popup/dashboard rendering and integration with the real content script through simulated extension messaging: connect, Start, confirmed count, Stop, opening the status page, remembered-target selection after the active window changes, and preservation of another tab's draft.
- Contenteditable continuation while a second tab has an active editor, with an explicitly simulated hidden document; verifies the other tab's text and active editor remain intact. Headless Chromium reports both pages visible, so this is not proof of native Edge background scheduling.
- Heartbeat-triggered continuation after wall-clock advancement without page-interval execution.
- Worker targeting across simulated window IDs, restoration of both true/false original settings, worker reload, disconnection, navigation/close cleanup, retry after restoration failure, and rejection of messages from unsupported pages.

The UI integration test captures `dist/dashboard.png`. These are controlled fixtures, not live ChatGPT. The cloud Chromium has an administrator `ExtensionInstallBlocklist: ["*"]`, which prevented loading this unpacked extension. We left that policy intact. Therefore native installed-extension messaging and Edge-specific rendering still require the manual check below; simulated API integration does not establish them.

## Live acceptance checklist

1. Install or reload the unpacked extension in Edge; reload one real conversation tab.
2. Confirm the popup discovers that tab and the full dashboard shows composer checks.
3. Choose a 3-second delay and limit 1; press Start. Verify exactly one `continue` appears in the conversation and the counter becomes 1/1.
4. Restart during a response with a limit of 2. Verify it waits until the response finishes, then submits; stop before the next scheduled send.
5. Type a draft while waiting and confirm automation pauses without replacing it.
6. Reload/navigate and confirm the session is stopped. Test your actual Codex task separately, using the control picker if built-in checks fail; see [Codex setup](CODEX.md).
7. Add the target sites to Edge's sleeping-tabs exceptions. Start with a limit of 2, switch to a different tab/window, type some unrelated text, and let a full response finish. Confirm only the original conversation received `continue`, and the other window kept its focus and text. Reopen the popup in that window and confirm the same target tab remains selected.
8. Verify “Background protection active” during the session. Stop or reach the limit, then confirm the tab's original discard behavior is restored (Edge's internal `edge://discards` page may expose this, depending on version). Repeat with the dashboard closed. Expect delayed countdowns under throttling; do not use OS sleep as a background-operation test.

If checks fail, record the status reason and which controls are missing (without sharing private conversation text). Do not increase the send limit to troubleshoot. Automatic continuation cannot determine when the original task is complete or authorize consequential agent actions on your behalf.
