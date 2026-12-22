import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import { createChecker, UNSURE_RESULT } from "./src/checker.js";
import { demoCheck, demoScan } from "./src/demo.js";
import { createScanner, SCAN_FAILED } from "./src/scanner.js";
import { cardPng } from "./src/card.js";
import { noteFile } from "./src/note-file.js";
import { createNotes } from "./src/notes.js";
import { cleanName, noteWords } from "./src/words.js";
import { createLimiter } from "./src/limits.js";

const MAX_TEXT = 20_000;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

export function validateInput(body) {
  const { kind, text = "", image, callAnswers } = body || {};
  if (!["message", "call"].includes(kind)) return { error: "Unknown check type." };
  if (typeof text !== "string" || text.length > MAX_TEXT) return { error: "That message is too long." };
  if (image && (!IMAGE_TYPES.has(image.mediaType) || typeof image.data !== "string")) {
    return { error: "That picture type isn't supported." };
  }
  if (kind === "message" && !text.trim() && !image) return { error: "Please paste a message or add a screenshot." };
  if (kind === "call" && (typeof callAnswers !== "object" || callAnswers === null)) {
    return { error: "Please answer the questions about the call." };
  }
  return { value: { kind, text: text.trim(), image, callAnswers } };
}

export function validateScan(body) {
  const image = body?.image;
  if (!image || image.mediaType !== "image/jpeg" || typeof image.data !== "string") return { error: "Please take a picture to scan." };
  const { width, height } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 50 || height < 50 || Math.max(width, height) > 2000) {
    return { error: "That picture size isn't supported." };
  }
  return { value: { image: { mediaType: image.mediaType, data: image.data, width, height } } };
}

function logError(err) {
  if (err instanceof Anthropic.RateLimitError) console.error("Rate limited:", err.message);
  else if (err instanceof Anthropic.AuthenticationError) console.error("Check ANTHROPIC_API_KEY:", err.message);
  else if (err instanceof Anthropic.APIError) console.error("Claude API error:", err.status, err.message);
  else console.error(err);
}

const QUICK_LABELS = { likely_scam: "🚨 LIKELY SCAM", be_careful: "⚠️ BE CAREFUL", looks_safe: "✅ No scam signs found" };

const AI_LABELS = {
  likely_ai: "🤖 AI check: Likely made with AI.",
  some_signs: "🤖 AI check: Some signs of AI.",
  no_clear_signs: "🤖 AI check: No clear signs of AI (fakes can still look real).",
};

export function quickText(r) {
  const lines = [`${QUICK_LABELS[r.verdict] || QUICK_LABELS.be_careful}: ${r.headline}`, r.next_step];
  if (r.ai && AI_LABELS[r.ai.verdict]) lines.push("", `${AI_LABELS[r.ai.verdict]} ${r.ai.reason}`);
  return lines.join("\n");
}

const TOO_MANY = { error: "Too many checks right now. Please wait a little and try again, or call your trusted person." };

// The iPhone shows the file's name as the title above a picture or file.
const NOTE_TITLE = "A note from Ollie";

// Picture answers for when no check was made.
const UNREADABLE = { ...UNSURE_RESULT, headline: "I couldn't read that picture.", next_step: "Take a new screenshot and try again. Until then, don't tap any links or send money." };
const BUSY = { ...UNSURE_RESULT, headline: "I've had a lot of checks to do.", next_step: "Wait a little and try again. Until then, don't tap any links or send money." };

export function createApp({ checkMessage, scanImage }, allow = createLimiter({
  perIpPerHour: Number(process.env.CHECKS_PER_HOUR) || 30,
  perDay: Number(process.env.CHECKS_PER_DAY) || 300,
})) {
  const app = express();
  const notes = createNotes();
  app.set("trust proxy", 1); // hosting services put the app behind one proxy
  app.use(express.json({ limit: "8mb" }));
  app.use(express.static("public"));

  // Settings the phone needs, such as the iCloud link of the shared "Check for scams" shortcut.
  app.get("/api/config", (req, res) => {
    const url = process.env.SHORTCUT_URL || "";
    res.json({ shortcutUrl: /^https:\/\/(www\.)?icloud\.com\/shortcuts\//.test(url) ? url : "" });
  });

  // The words for note.html. The id is in the body to keep it out of the hosting logs.
  app.post("/api/note", (req, res) => {
    const words = notes.get(req.body?.id);
    res.set("Cache-Control", "no-store");
    if (!words) return res.status(404).json({ error: "That note is gone." });
    res.json(words);
  });

  app.post("/api/check", async (req, res) => {
    const { value, error } = validateInput(req.body);
    if (error) return res.status(400).json({ error });
    if (!allow(req.ip)) return res.status(429).json(TOO_MANY);
    try {
      res.json(await checkMessage(value));
    } catch (err) {
      logError(err);
      res.json(UNSURE_RESULT);
    }
  });

  // For iPhone Shortcuts: the body is a screenshot (image/jpeg or image/png) or the words of a text
  // message (text/plain, or JSON {"text": "..."}). The answer is short plain text that fits in a notification or alert.
  // With ?quiet=1 a message with no scam signs gets an empty answer, so an automation that checks
  // every incoming text only speaks up when something is wrong.
  // With ?picture=1 the answer is a PNG of Ollie the owl instead, for the Quick Look action.
  // With ?page=1 the answer is the address of a page with the same note, for the Show Web Page action,
  // which stays still on the screen. With ?file=1 it is that note as one HTML file, for Quick Look,
  // which shows no web address. They all take
  // &name=Rose to greet the person and &trusted=Sarah to suggest who to call.
  app.post(
    "/api/quick-check",
    express.raw({ type: "image/*", limit: "10mb" }),
    express.text({ type: "text/plain", limit: "100kb" }),
    async (req, res) => {
      const mediaType = (req.get("content-type") || "").split(";")[0].trim();
      const answer = (result, text) => {
        const people = { name: cleanName(req.query.name), trusted: cleanName(req.query.trusted) };
        if (req.query.page === "1") {
          // The id goes after the #, which browsers don't send, so it stays out of the hosting logs.
          return res.type("text").set("Cache-Control", "no-store").send(`${req.protocol}://${req.get("host")}/note.html#${notes.add(noteWords(result, people))}`);
        }
        // The note as a file, for Quick Look, which shows its name instead of a web address.
        if (req.query.file === "1") {
          return res.type("html").set({ "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${NOTE_TITLE}.html"` }).send(noteFile(noteWords(result, people)));
        }
        if (req.query.picture === "1") {
          try {
            return res.type("png").set({ "Cache-Control": "no-store", "Content-Disposition": `inline; filename="${NOTE_TITLE}.png"` }).send(cardPng(result, people));
          } catch (err) {
            logError(err); // the words still get through if the drawing fails
          }
        }
        res.type("text").send(text);
      };
      let input;
      if (Buffer.isBuffer(req.body) && req.body.length && IMAGE_TYPES.has(mediaType)) {
        input = { kind: "message", text: "", image: { mediaType, data: req.body.toString("base64") } };
      } else if (typeof req.body === "string" && req.body.trim() && req.body.length <= MAX_TEXT) {
        input = { kind: "message", text: req.body.trim() };
      } else if (typeof req.body?.text === "string" && req.body.text.trim() && req.body.text.length <= MAX_TEXT) {
        input = { kind: "message", text: req.body.text.trim() }; // JSON {"text": "..."}, the easiest body to build in Shortcuts
      } else {
        res.status(400);
        return answer(UNREADABLE, "Scam Shield couldn't read that. Send a picture (JPEG or PNG) or the text of a message.");
      }
      if (!allow(req.ip)) {
        res.status(429);
        return answer(BUSY, TOO_MANY.error);
      }
      let result;
      try {
        result = await checkMessage(input);
      } catch (err) {
        logError(err);
        result = UNSURE_RESULT;
      }
      if (req.query.quiet === "1" && result.verdict === "looks_safe") return res.status(200).type("text").send("");
      answer(result, quickText(result));
    }
  );

  app.post("/api/scan", async (req, res) => {
    const { value, error } = validateScan(req.body);
    if (error) return res.status(400).json({ error });
    if (!allow(req.ip)) return res.status(429).json(TOO_MANY);
    try {
      res.json(await scanImage(value));
    } catch (err) {
      logError(err);
      res.json(SCAN_FAILED);
    }
  });
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT) || 3000;
  const demo = process.env.DEMO === "1";
  if (demo) console.warn("DEMO mode: using a simple keyword check, not Claude.");
  createApp(demo ? { checkMessage: demoCheck, scanImage: demoScan } : { checkMessage: createChecker(), scanImage: createScanner() }).listen(port, () =>
    console.log(`Scam Shield running on http://localhost:${port}`)
  );
}
