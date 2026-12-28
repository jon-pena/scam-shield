# Scam Shield

**A phone app that tells older adults whether a text, email, screenshot or phone call is a scam, and what to do next.**

[Try it live](https://scam-shield-ck0m.onrender.com) (the free server sleeps, so the first load can take a minute) · Built with JavaScript, Node.js and the Claude API

| Home | Pick what to check | The answer |
|---|---|---|
| ![Home screen](docs/home.png) | ![Choices: camera, message or phone call](docs/choose.png) | ![A scam warning with reasons and a next step](docs/result.png) |

_Screenshots use the built-in demo mode._

## What it does

- **Live scam scanner:** point the camera at a message, pop-up or letter and the dangerous parts light up with labeled boxes.
- **Is this a scam?** Paste a message, add a screenshot, or answer a few questions about a phone call.
- **Family safe word** and **Call my trusted person**, one tap away.
- **iPhone shortcut** that checks a screenshot without opening the app.

## Decisions worth a look

- **It fails safe.** If the AI declines or something breaks, the app says "Be careful". It never falls back to "Looks safe".
- **Private by design.** The safe word, trusted person and past answers stay on the phone. Checked messages and pictures aren't kept.
- **Spending is capped.** The server limits checks per person and per day, and the API key never reaches the phone.
- **It's tested.** Automated tests cover the checker, the scanner and the answer cards (`npm test`).

It started from a written spec, and I built it with Claude Code.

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

## Automatic screenshot check on iPhone (Shortcuts)

`POST /api/quick-check` takes a screenshot as the request body (`Content-Type: image/jpeg` or `image/png`) and answers with one short line of text for a notification, such as `🚨 LIKELY SCAM: ...`.

On iOS 27 and later, a Shortcuts automation can run it every time a screenshot is saved:

1. Shortcuts app > Automation > New Automation > **Screenshot**. Choose **Run Immediately** and turn off **Notify When Run**.
2. Add **Get Latest Screenshots** (1 screenshot).
3. Add **Convert Image** to JPEG.
4. Add **Get Contents of URL**: `https://<your-site>/api/quick-check`, Method POST, Request Body **File**, file = Converted Image.
5. Add **Show Notification** with Contents of URL.

On older iOS, make the same actions a normal shortcut and start it with Back Tap (Settings > Accessibility > Touch > Back Tap).

### The shared "Check for scams" shortcut (one tap for grandparents)

Build this once on an iPhone, share its iCloud link, and set that link as `SHORTCUT_URL` on the server. The app's **Check my screenshots** screen then shows an **Add "Check for scams"** button that installs it in one tap.

1. Shortcuts app > **+** > name it **Check for scams**.
2. Tap the **(i)** details button: turn on **Show in Share Sheet**, set it to receive **Images**, and if there's no input, **Continue**.
3. Actions:
   - **If** Shortcut Input **has any value**: **Set Variable** `Picture` to Shortcut Input.
   - **Otherwise**: **Take Screenshot**, then **Set Variable** `Picture` to Screenshot.
   - **End If**
   - **Convert Image** `Picture` to JPEG.
   - **Get Contents of URL** `https://<your-site>/api/quick-check`, Method POST, Request Body **File** = Converted Image.
   - **Show Alert** with Contents of URL (turn off Show Cancel Button).
4. Share > **Copy iCloud Link**, and put that link in `SHORTCUT_URL`.

### A picture of Ollie instead of an alert

With `?picture=1`, `/api/quick-check` answers with a picture (PNG): Ollie the owl, a few kind words, the answer and what to do next. Without it the answer is still plain text, so shortcuts made earlier keep working.

In the shortcut, make two changes:

1. **Get Contents of URL**: `https://<your-site>/api/quick-check?picture=1&name=Rose&trusted=Sarah`. `name` is who the phone belongs to and `trusted` is who they should call. Both are optional; use first names, and write a space as `%20`.
2. Swap **Show Alert** for **Quick Look** with Contents of URL. Alerts can only show words.

#### Or a page that stays still

The iPhone lets people drag and zoom a picture. To show the same note as a fixed page, use `?page=1` in place of `?picture=1`, and end the shortcut with **Get URLs from Input** (Contents of URL) and then **Show Web Page** (URLs) in place of **Quick Look**. Without the first, the phone shows the address as plain words. The answer is then the address of a page. The server keeps the note's words (never the screenshot) in memory for 15 minutes so the page can show them; after that, or if the server restarts, the page asks the person to check again.

#### Or a file, with no web address on the screen

**Show Web Page** always shows the site's address at the top. With `?file=1` the answer is the same note as one HTML file, and **Quick Look** with Contents of URL shows it under the title "A note from Ollie". It has no "Read this out loud" button, because Quick Look doesn't run scripts.

The names are part of the web address, so the hosting service may keep them in its logs. They are not sent to Claude.

The picture is drawn in `src/card.js`. Its fonts in `assets/fonts` are fixed-weight copies of `public/fonts/lexend.woff2`.

### Automatic check of incoming texts (Shortcuts automation)

`/api/quick-check` also takes the words of a text message (`Content-Type: text/plain`). With `?quiet=1` it answers with nothing when there are no scam signs, so the phone only speaks up when something is wrong.

Apple doesn't let other apps read Messages, and automations can't be shared by link, so this is set up once on each phone (a family member can do it):

1. Shortcuts > Automation > **+** > **Message**. Sender: **Any Sender**. Message Contains: a single space. Choose **Run Immediately**.
2. **Get Contents of URL** `https://<your-site>/api/quick-check?quiet=1`, Method POST, Request Body **JSON** with one Text field named `text` = Shortcut Input's **Content**.
3. **If** Contents of URL **has any value**: **Show Notification** with Contents of URL. **End If**.

Every incoming text is sent to the server and to Claude, and each check uses a little of the Claude credits.
