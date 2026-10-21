# Privacy

Autopilot Continue has no analytics, telemetry, remote server, or network requests of its own. It inspects page controls and the composer locally and sends only the literal message `continue` through the site's normal Send control. OpenAI receives that message under your existing account and policies.

Local extension storage holds only delay and send-limit preferences. Session enablement, counters, and up to 40 status events stay in the conversation tab's memory and disappear on reload. Conversation text, credentials, tab titles, and activity history are not persisted by the extension.

The popup and dashboard query matching ChatGPT tabs to display their titles and send Start/Stop/status messages to the tab you select. Site access is restricted to `https://chatgpt.com/*` and `https://chat.openai.com/*`. The `storage` permission supports saved preferences. No access to unrelated websites, history, clipboard, debugger, or downloads is requested. Removing the extension removes its local settings.
