# Scam Shield (prototype)

A phone-friendly web app that helps older adults check whether a text, email, pop-up or phone call is a scam. It installs on the phone's home screen like an app.

Features: **Live scam scanner** (point the camera at a message, pop-up or letter and the dangerous parts light up with labeled boxes), **Is this a scam?** checker (paste text, add a screenshot, or answer questions about a call), **Family safe word**, and **Call my trusted person**. The safe word and trusted contact are stored only on the phone.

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

Open http://localhost:3000. The camera works on `localhost` and on HTTPS links (such as the Render one below), not on plain `http://` addresses. To try it on a phone, the server has to be reachable from the phone (same Wi-Fi with your computer's address, or a hosting service).

## How it works

- `public/` is the app the user sees (plain HTML, CSS and JavaScript).
- `server.js` serves the app and the `/api/check` endpoint, so the API key never reaches the phone.
- `src/scanner.js` asks Claude to mark warning signs on a camera picture with pixel boxes, then turns them into fractions of the picture so the phone can draw them at any size. Pictures are sent at 1280 pixels or less on the long side so Claude reads them without resizing, which keeps the boxes lined up.
- `src/checker.js` asks Claude (`claude-opus-5-5`) for a verdict in a fixed JSON shape. If the model declines, the server-side fallback answers instead; if anything fails, the app shows a cautious "Be careful" answer, never "Looks safe".

## Put it online (Render, free)

1. Get a Claude API key: sign in at https://platform.claude.com, buy a small amount of credits under Billing (leave auto-reload off so spending can't grow past what you bought), then create a key under API keys.
2. Sign in at https://render.com with GitHub and choose **New > Blueprint**. Pick this repo; Render reads `render.yaml`.
3. Paste the API key when Render asks for `ANTHROPIC_API_KEY`, then deploy.
4. Open the `onrender.com` link it gives you on the phone and use **Add to Home Screen**.

The free plan sleeps after 15 minutes without visitors, so the first visit after a break takes about a minute to load.

Built-in limits: 30 checks per hour per person and 300 per day in total. Change them with the `CHECKS_PER_HOUR` and `CHECKS_PER_DAY` settings.
