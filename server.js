import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import { createChecker, UNSURE_RESULT } from "./src/checker.js";
import { demoCheck } from "./src/demo.js";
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

export function createApp(checkMessage, allow = createLimiter({
  perIpPerHour: Number(process.env.CHECKS_PER_HOUR) || 30,
  perDay: Number(process.env.CHECKS_PER_DAY) || 300,
})) {
  const app = express();
  app.set("trust proxy", 1); // hosting services put the app behind one proxy
  app.use(express.json({ limit: "8mb" }));
  app.use(express.static("public"));

  app.post("/api/check", async (req, res) => {
    const { value, error } = validateInput(req.body);
    if (error) return res.status(400).json({ error });
    if (!allow(req.ip)) {
      return res.status(429).json({ error: "Too many checks right now. Please wait a little and try again, or call your trusted person." });
    }
    try {
      res.json(await checkMessage(value));
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError) console.error("Rate limited:", err.message);
      else if (err instanceof Anthropic.AuthenticationError) console.error("Check ANTHROPIC_API_KEY:", err.message);
      else if (err instanceof Anthropic.APIError) console.error("Claude API error:", err.status, err.message);
      else console.error(err);
      res.json(UNSURE_RESULT);
    }
  });
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT) || 3000;
  const demo = process.env.DEMO === "1";
  if (demo) console.warn("DEMO mode: using a simple keyword check, not Claude.");
  createApp(demo ? demoCheck : createChecker()).listen(port, () =>
    console.log(`Scam Shield running on http://localhost:${port}`)
  );
}
