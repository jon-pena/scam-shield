# Scam Shield (prototype)

A phone-friendly web app that helps older adults check whether a text, email, pop-up or phone call is a scam. It installs on the phone's home screen like an app.

Features: **Is this a scam?** checker (paste text, add a screenshot, or answer questions about a call), **Family safe word**, and **Call my trusted person**. The safe word and trusted contact are stored only on the phone.

## Run it

Needs Node.js 20 or newer.

```bash
npm install
npm test

# Try it without a Claude key (simple keyword demo, not a real check):
DEMO=1 npm start

# Real checks with Claude:
cp .env.example .env   # then put your API key in .env
node --env-file=.env server.js
```

Open http://localhost:3000. To try it on a phone, the server has to be reachable from the phone (same Wi-Fi with your computer's address, or a hosting service).

## How it works

- `public/` is the app the user sees (plain HTML, CSS and JavaScript).
- `server.js` serves the app and the `/api/check` endpoint, so the API key never reaches the phone.
- `src/checker.js` asks Claude (`claude-opus-5-5`) for a verdict in a fixed JSON shape. If the model declines, the server-side fallback answers instead; if anything fails, the app shows a cautious "Be careful" answer, never "Looks safe".
