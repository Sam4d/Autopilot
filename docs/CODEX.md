# Codex website in Microsoft Edge

This extension targets the **web task interface** at `https://chatgpt.com/codex`. It does not control the Codex CLI, VS Code extension, or desktop app.

## Use built-in detection first

1. Update/reload the extension, then reload your Codex tab.
2. Open an existing task and its follow-up conversation. Do not stay on the task list or new-task page.
3. Select that tab in Autopilot. The badge should show **Codex web**.
4. Look at Compatibility checks. When a supported editor is found, try a delay of 3 seconds and a limit of 1.
5. Press Start. If a recognized task Stop control is present, it waits for the run to finish; otherwise it schedules the first `continue`.

Built-in detection recognizes task routes with a single visible editable textarea or contenteditable root and a unique local Send control (a form is optional), plus selected English Stop labels. Different Codex layouts can need the picker below. These heuristics have fixture tests, but have not been verified against a signed-in live Codex account here.

## Configure your actual Codex controls

Use **Open full status page** for easier setup while interacting with the Codex tab. The status page keeps the selected target; it does not switch windows for you.

1. Expand **Configure Codex / custom controls**.
2. Click **Pick message box**, go to your selected Codex tab, then click its **follow-up message editor**. A green banner tells you what is being selected. Do not choose the new-task editor.
3. Click **Pick Send**, return to Codex, and click the follow-up submit button. Selecting it records the control without submitting. A disabled Send button can also be selected.
4. While a Codex run is in progress, click **Pick Stop**, return to Codex, and click that run's Stop/Cancel response button. Selecting it records the control without stopping the run. If Codex is idle and has no Stop control, start one manual follow-up and select Stop while it runs.
5. Confirm the setup lists **editor, send, stop**. Autopilot refuses Start with a partial custom setup. No need to press actual Stop just to enable automation.
6. Choose a limit of 1 and press **Start**. Let Codex finish. Check that exactly one `continue` is submitted to that task and the counter reaches 1/1.
7. For longer runs, increase the limit and Start again. You may use other tabs/windows; keep Edge open, the target tab loaded, the computer awake, and Codex excluded from sleeping tabs.

Escape cancels selection. Selecting any control stops that tab's existing automation session. **Reset selected controls** clears the mapping for Codex on this site and restores built-in detection. The ChatGPT mapping is separate. A mapping change from another tab pauses any running session using that mapping.

## If it waits or stops

- **Missing composer on an older build:** install 1.3.1 or newer, reload both the extension and the Codex tab, and check the version under Diagnostics. The older adapter missed editors outside forms.
- **Saved message-box selection no longer matches:** Reset selected controls, then let automatic detection run or select the new editor. Saved selectors are intentionally not redirected to a different element.
- **Multiple possible editors:** use Pick message box to choose the follow-up editor explicitly.
- **No visible message box:** open the actual task follow-up view. Embedded/closed-shadow editors may need additional support. Copy Diagnostics if it persists; that report excludes conversation text and task URLs.
- **Incomplete setup:** select all three controls or reset custom mode.
- **Waiting for response:** no complete running-to-idle cycle has been observed. It will not repeatedly submit blind follow-ups.
- **Send unavailable / draft present:** review any unsent text before restarting. It does not overwrite your draft.
- **Control changed:** Codex may have rerendered with different identifiers or structure. Reset and reselect controls. The picker uses unique attributes where available and structural selectors otherwise.
- **Approval or login prompt:** handle it yourself. The extension does not approve tool actions, sign in, or bypass rate limits.

The extension never infers that the original task is complete. It only sends the fixed message `continue`, according to your delay and limit. Server errors, changed UI, browser suspension, and unavailable controls can still interrupt it.
