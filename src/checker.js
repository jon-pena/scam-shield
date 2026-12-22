import Anthropic from "@anthropic-ai/sdk";
import { betaJSONSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/beta/json-schema";

export const MODEL = "claude-opus-5-5";

const SYSTEM_PROMPT = `You help older adults who are not comfortable with technology decide whether a message, pop-up or phone call is a scam.

Look for common warning signs: urgency or panic, requests for secrecy, payment by gift card, wire transfer, crypto or payment apps, links or sender addresses that don't match the real company, requests to install software, share a code or give remote access, a "family member" or "grandchild" in trouble asking for money, prizes the person never entered, threats of arrest or account closure, and romance or investment pitches from someone they have never met.

Rules for your answer:
- verdict is "likely_scam", "be_careful" or "looks_safe". Never say "looks_safe" unless you see no warning signs at all; when unsure, use "be_careful".
- headline: one short sentence a grandparent would understand.
- reasons: 1 to 3 short, plain sentences about what you noticed. No jargon: say "link", not "URL"; say "scam", not "phishing".
- next_step: one clear, calm action they can take right now, such as "Don't tap the link. Call the number on the back of your bank card."
- comfort: one short, warm sentence that would settle this person's nerves, tied to what they shared, such as "Fake toll texts like this are very common, so you haven't done anything wrong." Speak to them as "you". Don't repeat the headline or the next step, don't make up numbers, and don't promise that they or their money are safe.
- For phone calls, remind them that voices can be faked with AI: hang up, call the person back on a number they already know, and ask for the family safe word.
- Write in a calm, kind tone. Never blame the person.

AI check (ai_content), only when a picture is shared:
- Look at any photo, video frame, face, voice-message transcript or product image in the picture and judge whether it shows signs of being made or altered with AI.
- Signs include: a visible AI label or watermark (such as "Made with AI", "AI generated", "AI info", an AI app's logo or sparkle mark in a corner), warped or garbled text in the image, odd hands, fingers, teeth, ears or jewelry, skin that looks waxy or too smooth, mismatched lighting or shadows, blurry or melting backgrounds, repeated patterns, and a famous person promoting a miracle product, giveaway or investment.
- ai_content.verdict: "likely_ai" when you see a clear AI label or several strong signs; "some_signs" when one or two signs could be AI; "no_clear_signs" when you looked and saw none; "not_applicable" when there is no photo, video or face to judge (for example a plain text message or email), or when no picture was shared.
- Never say an image is definitely real. A good fake can show no signs at all.
- ai_content.reason: one short, plain sentence about what you saw (or that there is no picture to judge).`;

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["likely_scam", "be_careful", "looks_safe"] },
    headline: { type: "string" },
    reasons: { type: "array", items: { type: "string" } },
    next_step: { type: "string" },
    comfort: { type: "string" },
    ai_content: {
      type: "object",
      properties: {
        verdict: { type: "string", enum: ["likely_ai", "some_signs", "no_clear_signs", "not_applicable"] },
        reason: { type: "string" },
      },
      required: ["verdict", "reason"],
      additionalProperties: false,
    },
  },
  required: ["verdict", "headline", "reasons", "next_step", "comfort", "ai_content"],
  additionalProperties: false,
};

// Shown when the check can't be completed. Leans cautious on purpose.
export const UNSURE_RESULT = {
  failed: true, // not a real answer, so the app leaves it out of the past checks
  verdict: "be_careful",
  headline: "We couldn't check this one.",
  reasons: ["Something went wrong while checking, so we can't say if it's safe."],
  next_step: "Don't tap any links or send money. Ask your trusted person to look at it.",
};

const VERDICTS = new Set(["likely_scam", "be_careful", "looks_safe"]);
const AI_VERDICTS = new Set(["likely_ai", "some_signs", "no_clear_signs", "not_applicable"]);

export function normalizeResult(raw) {
  if (!raw || typeof raw !== "object" || !VERDICTS.has(raw.verdict)) return UNSURE_RESULT;
  const reasons = Array.isArray(raw.reasons)
    ? raw.reasons.filter((r) => typeof r === "string" && r.trim()).slice(0, 3)
    : [];
  if (typeof raw.headline !== "string" || typeof raw.next_step !== "string") return UNSURE_RESULT;
  const result = { verdict: raw.verdict, headline: raw.headline, reasons, next_step: raw.next_step };
  if (typeof raw.comfort === "string" && raw.comfort.trim()) result.comfort = raw.comfort.trim();
  const ai = raw.ai_content;
  if (ai && AI_VERDICTS.has(ai.verdict) && ai.verdict !== "not_applicable" && typeof ai.reason === "string") {
    result.ai = { verdict: ai.verdict, reason: ai.reason };
  }
  return result;
}

/** Builds the user content blocks from what the person shared. */
export function buildContent({ kind, text, image, callAnswers }) {
  const content = [];
  if (image) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: image.mediaType, data: image.data },
    });
  }
  if (kind === "call") {
    const lines = Object.entries(callAnswers || {}).map(([q, a]) => `- ${q} ${a}`);
    content.push({
      type: "text",
      text: `The person got a phone call. Their answers about it:\n${lines.join("\n")}${text ? `\n\nWhat they remember the caller saying:\n${text}` : ""}`,
    });
  } else {
    content.push({
      type: "text",
      text: image && !text
        ? "Here is a screenshot of something the person received. Is it a scam?"
        : `Here is something the person received${image ? " (a screenshot is attached too)" : ""}. Is it a scam?\n\n<message>\n${text}\n</message>`,
    });
  }
  return content;
}

export function createChecker(client = new Anthropic()) {
  return async function checkMessage(input) {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaJSONSchemaOutputFormat(OUTPUT_SCHEMA) },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildContent(input) }],
    });
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
      return UNSURE_RESULT;
    }
    return normalizeResult(response.parsed_output);
  };
}
