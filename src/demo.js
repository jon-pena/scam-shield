// A stand-in checker for trying the app without a Claude API key (DEMO=1).
// It only spots a few keywords and is NOT a real scam check.
const SIGNS = [
  [/gift card|wire|bitcoin|crypto|zelle|venmo/i, "They want payment in a way that's hard to get back."],
  [/urgent|immediately|within \d+ hours?|right now|suspended|arrest/i, "They're rushing you or making threats."],
  [/grandma|grandpa|grandson|granddaughter|jail|bail|accident/i, "A family member in trouble asking for help is a common voice-clone scam."],
  [/click|link|http|verify your|log ?in/i, "It asks you to tap a link or sign in."],
  [/virus|microsoft|apple support|tech support|remote/i, "Real tech companies don't contact you about viruses."],
  [/secret|don'?t tell/i, "They asked you to keep it secret."],
];

export async function demoCheck({ text = "", callAnswers = {} }) {
  const all = `${text} ${Object.entries(callAnswers).filter(([, a]) => a === "Yes").map(([q]) => q).join(" ")}`;
  const reasons = SIGNS.filter(([re]) => re.test(all)).map(([, why]) => why).slice(0, 3);
  if (reasons.length >= 2) {
    return { verdict: "likely_scam", headline: "This looks like a scam.", reasons, next_step: "Don't reply, tap links or send money. Call your trusted person." };
  }
  return {
    verdict: "be_careful",
    headline: reasons.length ? "Something here looks off." : "We can't be sure about this one.",
    reasons: reasons.length ? reasons : ["(Demo mode: this is not a real check.)"],
    next_step: "Don't send money or share codes. Ask your trusted person if you're unsure.",
  };
}

// Demo scan: fixed example boxes so the scanner screen can be tried without a key.
export async function demoScan() {
  return {
    verdict: "likely_scam",
    headline: "Demo: this is what a scam warning looks like.",
    next_step: "Don't tap any links or call the number. Ask your trusted person.",
    findings: [
      { label: "Fake link (demo)", explanation: "Demo mode: in the real app this marks a link that doesn't go to the real company.", box: { x: 0.12, y: 0.42, w: 0.6, h: 0.08 } },
      { label: "Pressure tactic (demo)", explanation: "Demo mode: in the real app this marks words that rush you.", box: { x: 0.1, y: 0.25, w: 0.75, h: 0.1 } },
    ],
  };
}
