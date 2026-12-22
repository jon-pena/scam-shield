// Ollie's note as one HTML file that needs nothing else, for the iPhone's Quick Look.
// Quick Look doesn't run scripts, so the size of the words is worked out here.
import { readFileSync } from "node:fs";
import { owlSvg, wrap, xml } from "./card.js";

const FONT = readFileSync(new URL("../public/fonts/lexend.woff2", import.meta.url)).toString("base64");

// Sizes are in em, where 1em is the note's base size. The screen is WIDE em across at the largest size.
const WIDE = 19;
const SIDE = 1.1;
const LINE = 1.4;
const TEXT = { comfort: 1.05, next: 1.15, call: 1, small: 0.9 };
const TAGS = { likely_scam: "background:#c81e2b;color:#fff", looks_safe: "background:#0b7a45;color:#fff" };
const CAUTION = "background:#ffc42e;color:#0d1540";

// How tall the note is, in em, so the page can pick a size that fits the screen.
function height(words) {
  const inner = WIDE - SIDE * 2;
  const lines = (text, size, width, weight = 500) => (text ? wrap(text, size, weight, width).length * size * LINE : 0);
  const top = 8.2 + wrap(words.hello, 1.6, 700, inner).length * 1.6 * 1.2 + 3.2;
  const box = 2.9 + lines(words.nextStep, TEXT.next, inner - 2.2, 700) + lines(words.call, TEXT.call, inner - 2.2);
  const small = [words.headline, words.ai].reduce((sum, text) => sum + (text ? lines(text, TEXT.small, inner) + 0.5 : 0), 0);
  return top + lines(words.comfort, TEXT.comfort, inner) + 1 + box + 1 + small + 1;
}

export function noteFile(words) {
  // Quick Look counts the space behind its title and buttons as part of the page, about a fifth of the
  // height. A note taller than the rest could be scrolled, hiding Ollie, so it stays within 79%.
  const tall = height(words);
  const size = `max(3.6vw, min(${(100 / WIDE).toFixed(2)}vw, ${(83 / tall).toFixed(3)}vh))`;
  // Everything stays put, except that a very long note can scroll so no words are lost on a small screen.
  const scroll = tall > 38 ? "\nhtml { height: auto; overflow-y: auto; }\nbody { height: auto; overflow: visible; }" : "";
  const p = (text, css) => (text ? `<p style="${css}">${xml(text)}</p>` : "");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no">
<title>A note from Ollie</title>
<style>
@font-face { font-family: Lexend; src: url(data:font/woff2;base64,${FONT}) format("woff2"); font-weight: 100 900; }
:root { color-scheme: light; }
* { box-sizing: border-box; }
html, body { width: 100%; margin: 0; overflow: hidden; overscroll-behavior: none; }
html { height: 79%; background: #fff; -webkit-text-size-adjust: 100%; }
body { display: flex; flex-direction: column; height: 100%; font: 500 ${size}/${LINE} Lexend, -apple-system, sans-serif; color: #0d1540; background: #2036e0; touch-action: pan-y; -webkit-user-select: none; user-select: none; }
p, h1, h2 { margin: 0; overflow-wrap: anywhere; }
.band { flex: none; padding: 0.9em ${SIDE}em 1.9em; text-align: center; color: #fff; }
.band svg { display: block; height: 6.8em; margin: 0 auto 0.5em; overflow: visible; }
h1 { font-size: 1.6em; line-height: 1.2; text-wrap: balance; }
.sheet { flex: 1; padding: 0 ${SIDE}em 1em; background: #fff; border-radius: 1.6em 1.6em 0 0; }
.tag { width: fit-content; margin: -1.2em auto 1em; padding: 0.4em 1.1em; font-weight: 700; border-radius: 99em; }
.now { margin: 1em 0; padding: 0.8em 1.1em; background: #eceffe; border-radius: 1.1em; }
h2 { margin-bottom: 0.25em; font-size: 0.95em; color: #2036e0; }
.wing { transform-origin: 40px 124px; animation: flap 1.8s ease-in-out infinite; }
@keyframes flap { 50% { transform: rotate(8deg); } }
@media (prefers-reduced-motion: reduce) { .wing { animation: none; } }${scroll}
</style></head>
<body>
<div class="band">${owlSvg(words.mood)}<h1>${xml(words.hello)}</h1></div>
<div class="sheet">
<p class="tag" style="${TAGS[words.verdict] || CAUTION}">${xml(words.tag)}</p>
${p(words.comfort, `font-size:${TEXT.comfort}em`)}
<div class="now"><h2>What to do now</h2>${p(words.nextStep, `font-size:${TEXT.next}em;font-weight:700`)}${p(words.call, "margin-top:0.3em")}</div>
${[words.headline, words.ai].map((text) => p(text, `margin-bottom:0.5em;font-size:${TEXT.small}em;color:#4a5072`)).join("")}
</div>
</body></html>`;
}
