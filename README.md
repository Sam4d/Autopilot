# Autopilot Continue

A Microsoft Edge extension that sends the word `continue` to a selected ChatGPT or Codex web conversation. You choose the tab, delay and maximum number of sends. The status page shows what happened during the session.

![Select → Observe → Continue](docs/workflow.svg)

## Run locally

Use Node.js with npm and Microsoft Edge. Python 3 is required only for packaging.

```bash
git clone https://github.com/Sam4d/Autopilot.git
cd Autopilot
npm ci
npm test
```

Open `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the [extension directory](extension/). Reload the conversation tab. Open the popup and confirm it recognizes the tab before starting.

## Check one send

Use a disposable test conversation. Enter the initial prompt yourself, set a limit of one send and choose a three-second delay. Press **Start** and check the [dashboard](dist/dashboard.png). This sends a real message and can resume work in the selected conversation.

The [content script](extension/content.js) reads page state. The [background worker](extension/background.js) manages the session. Changes to the website can break detection. Review the [permissions](extension/manifest.json) and [privacy notes](docs/PRIVACY.md) before enabling it.

Run `npm run package` to create the extension ZIP.

[Usage and troubleshooting](GUIDE.md) · [Codex compatibility](docs/CODEX.md) · [Tests](tests/)
