// Ollie's words for a finished check. The picture (src/card.js) and the page (public/note.html) both use them.
const LOOKS = {
  likely_scam: { mood: "caring", tag: "Likely a scam", hello: "Good thing you checked", comfort: "Scammers fool people of every age. Stopping to check was the smart thing to do." },
  be_careful: { mood: "unsure", tag: "Be careful with this one", hello: "Let's take this slowly", comfort: "There's no rush. Anyone honest will be happy to wait while you check." },
  looks_safe: { mood: "happy", tag: "No scam signs found", hello: "Good news", comfort: "Checking first is a great habit. Ask me any time." },
  failed: { mood: "caring", tag: "Not checked yet", hello: "Let's try that again", comfort: "You didn't do anything wrong." },
};

const AI_LINES = {
  likely_ai: "AI check: likely made with AI.",
  some_signs: "AI check: some signs of AI.",
  no_clear_signs: "AI check: no clear signs of AI, but good fakes can still look real.",
};

/** A first name from the shortcut's address, or "" when it isn't one. */
export function cleanName(value) {
  if (typeof value !== "string") return "";
  const name = value.normalize("NFC").trim().replace(/\s+/g, " ");
  return /^[\p{L}\p{M}'’. -]{1,20}$/u.test(name) && /\p{L}/u.test(name) ? name : "";
}

/** Everything Ollie says about a result. `verdict` is "failed" when no check was made. */
export function noteWords(result, { name = "", trusted = "" } = {}) {
  const verdict = result.failed ? "failed" : LOOKS[result.verdict] ? result.verdict : "be_careful";
  const look = LOOKS[verdict];
  return {
    verdict,
    mood: look.mood,
    tag: look.tag,
    hello: `${look.hello}${name ? `, ${name}` : ""}.`,
    comfort: result.comfort || look.comfort,
    nextStep: result.next_step,
    call: trusted && verdict !== "looks_safe" ? `Not sure? Call ${trusted}.` : "",
    headline: result.headline,
    ai: (result.ai && AI_LINES[result.ai.verdict]) || "",
  };
}
