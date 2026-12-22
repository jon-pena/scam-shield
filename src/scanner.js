import Anthropic from "@anthropic-ai/sdk";
import { betaJSONSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { MODEL } from "./checker.js";

const SYSTEM_PROMPT = `You power a live camera scanner that helps older adults spot scams. The person points their phone camera at a text message, email, computer pop-up, letter, ad, website or product, and you mark the dangerous parts directly on the picture.

Find each specific part of the picture that is a scam warning sign, such as: a link or sender address that doesn't match the real company, a phone number to call about a "virus" or "problem", pressure or deadlines ("within 24 hours", "account suspended"), threats, requests for gift cards, wire transfers, crypto, codes or passwords, prizes they never entered, prices that are far too good to be true, fake-looking logos, and "family member" requests for money.

For each finding:
- label: 2 to 4 plain words shown on the box, such as "Fake link", "Pressure tactic", "Gift card demand".
- explanation: one short, plain sentence a grandparent would understand.
- box: the pixel coordinates of that part of the picture, as x0, y0 (top left) and x1, y1 (bottom right), measured on the image exactly as given. Draw the box tightly around the words or object.

Return at most 5 findings, most important first.

verdict:
- "likely_scam" when there are clear warning signs.
- "be_careful" when something is off or you are unsure.
- "looks_safe" only when you can read it clearly and see no warning signs at all.
- "cant_read" when the picture is too blurry, dark or far away to judge, or shows nothing to check.

headline: one short, calm sentence. next_step: one clear action they can take right now. No jargon: say "link", not "URL"; say "scam", not "phishing". Never blame the person.`;

const BOX = {
  type: "object",
  properties: { x0: { type: "integer" }, y0: { type: "integer" }, x1: { type: "integer" }, y1: { type: "integer" } },
  required: ["x0", "y0", "x1", "y1"],
  additionalProperties: false,
};

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["likely_scam", "be_careful", "looks_safe", "cant_read"] },
    headline: { type: "string" },
    next_step: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: { label: { type: "string" }, explanation: { type: "string" }, box: BOX },
        required: ["label", "explanation", "box"],
        additionalProperties: false,
      },
    },
  },
  required: ["verdict", "headline", "next_step", "findings"],
  additionalProperties: false,
};

export const SCAN_FAILED = {
  failed: true, // not a real answer, so the app leaves it out of the past checks
  verdict: "be_careful",
  headline: "We couldn't scan this one.",
  next_step: "Don't tap any links or send money. Ask your trusted person to look at it.",
  findings: [],
};

const VERDICTS = new Set(["likely_scam", "be_careful", "looks_safe", "cant_read"]);
const clamp01 = (n) => Math.min(1, Math.max(0, n));

/** Converts pixel boxes into fractions of the image (0 to 1) so the phone can draw them at any size. */
export function normalizeScan(raw, width, height) {
  if (!raw || !VERDICTS.has(raw.verdict) || typeof raw.headline !== "string" || typeof raw.next_step !== "string") {
    return SCAN_FAILED;
  }
  const findings = (Array.isArray(raw.findings) ? raw.findings : [])
    .filter((f) => f && typeof f.label === "string" && typeof f.explanation === "string" && f.box)
    .map((f) => {
      const x0 = clamp01(Math.min(f.box.x0, f.box.x1) / width);
      const x1 = clamp01(Math.max(f.box.x0, f.box.x1) / width);
      const y0 = clamp01(Math.min(f.box.y0, f.box.y1) / height);
      const y1 = clamp01(Math.max(f.box.y0, f.box.y1) / height);
      const r = (n) => Math.round(n * 10000) / 10000;
      return { label: f.label, explanation: f.explanation, box: { x: r(x0), y: r(y0), w: r(x1 - x0), h: r(y1 - y0) } };
    })
    .filter((f) => f.box.w > 0.005 && f.box.h > 0.005)
    .slice(0, 5);
  // A "looks safe" answer with warning boxes on it is contradictory; lean cautious.
  const verdict = raw.verdict === "looks_safe" && findings.length ? "be_careful" : raw.verdict;
  return { verdict, headline: raw.headline, next_step: raw.next_step, findings };
}

export function createScanner(client = new Anthropic()) {
  return async function scanImage({ image }) {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaJSONSchemaOutputFormat(OUTPUT_SCHEMA) },
      system: SYSTEM_PROMPT,
      messages: [{
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: image.mediaType, data: image.data },
            transformations: { oversized_image: "error" },
          },
          {
            type: "text",
            text: `This camera picture is ${image.width} x ${image.height} pixels. Mark the scam warning signs with pixel coordinates on this picture.`,
          },
        ],
      }],
    });
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return SCAN_FAILED;
    return normalizeScan(response.parsed_output, image.width, image.height);
  };
}
