// Draws the picture answer for a quick check: Ollie the owl with a few kind words and what to do next.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { Resvg } from "@resvg/resvg-js";

const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const WIDTHS = JSON.parse(readFileSync(file("assets/fonts/lexend-widths.json"), "utf8"));
const FONT_FILES = [file("assets/fonts/lexend-500.ttf"), file("assets/fonts/lexend-700.ttf")];

// The same drawing the app uses, so Ollie looks identical in both places.
const owl = vm.createContext({});
vm.runInContext(readFileSync(file("public/owl.js"), "utf8"), owl);

const W = 1080;
const H = 1960; // fills an iPhone screen under Quick Look's title bar
const BOTTOM = 180; // Quick Look's round buttons cover the picture's bottom corners
const PAD = 84;
const INNER = W - PAD * 2;
const INK = "#0d1540";
const SOFT = "#4a5072";

const LOOKS = {
  likely_scam: { mood: "caring", tag: "Likely a scam", tagFill: "#c81e2b", tagInk: "#fff", hello: "Good thing you checked", comfort: "Scammers fool people of every age. Stopping to check was the smart thing to do." },
  be_careful: { mood: "unsure", tag: "Be careful with this one", tagFill: "#ffc42e", tagInk: INK, hello: "Let's take this slowly", comfort: "There's no rush. Anyone honest will be happy to wait while you check." },
  looks_safe: { mood: "happy", tag: "No scam signs found", tagFill: "#0b7a45", tagInk: "#fff", hello: "Good news", comfort: "Checking first is a great habit. Ask me any time." },
  failed: { mood: "caring", tag: "Not checked yet", tagFill: "#ffc42e", tagInk: INK, hello: "Let's try that again", comfort: "You didn't do anything wrong." },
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

const xml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Leaves out characters the font can't draw, such as emoji, so they don't show up as empty boxes.
const drawable = (s) => [...s.normalize("NFC").replace(/\s+/g, " ")].filter((c) => c in WIDTHS[500]).join("").replace(/ +/g, " ").trim();

const measure = (s, size, weight) => [...s].reduce((sum, c) => sum + (WIDTHS[weight][c] ?? 0.6), 0) * size;

function wrap(text, size, weight, width) {
  const lines = [];
  let line = "";
  for (let word of drawable(text).split(" ")) {
    if (line && measure(`${line} ${word}`, size, weight) > width) {
      lines.push(line);
      line = "";
    }
    // A long web address has no spaces to break at.
    while (measure(word, size, weight) > width) {
      let end = word.length - 1;
      while (end > 1 && measure(word.slice(0, end), size, weight) > width) end--;
      lines.push(word.slice(0, end));
      word = word.slice(end);
    }
    line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

function paragraph(text, { x = PAD, y, size, weight = 500, fill = INK, width = INNER, middle = false }) {
  const step = size * 1.34;
  const lines = wrap(text, size, weight, width);
  const spans = lines.map((line, i) => `<text x="${middle ? W / 2 : x}" y="${y + size + i * step}"${middle ? ' text-anchor="middle"' : ""} font-size="${size}" font-weight="${weight}" fill="${fill}">${xml(line)}</text>`);
  return { svg: spans.join(""), bottom: y + lines.length * step };
}

// The white sheet's contents. `scale` sizes the words: larger for a short answer, smaller for a long one.
function sheet(r, look, trusted, top, scale) {
  const parts = [];
  let y = top;
  const add = (text, opts) => {
    const p = paragraph(text, { ...opts, y, size: Math.round(opts.size * scale) });
    parts.push(p.svg);
    y = p.bottom;
  };
  add(r.comfort || look.comfort, { size: 52 });
  y += 40;

  const boxTop = y;
  y += 36;
  const inBox = { x: PAD + 44, width: INNER - 88 };
  add("What to do now", { ...inBox, size: 42, weight: 700, fill: "#2036e0" });
  y += 8;
  add(r.next_step, { ...inBox, size: 54, weight: 700 });
  if (trusted && r.verdict !== "looks_safe") {
    y += 14;
    add(`Not sure? Call ${trusted}.`, { ...inBox, size: 48 });
  }
  y += 40;
  parts.unshift(`<rect x="${PAD}" y="${boxTop}" width="${INNER}" height="${y - boxTop}" rx="44" fill="#eceffe"/>`);

  y += 36;
  add(r.headline, { size: 42, fill: SOFT });
  if (r.ai && AI_LINES[r.ai.verdict]) {
    y += 18;
    add(AI_LINES[r.ai.verdict], { size: 42, fill: SOFT });
  }
  return { svg: parts.join(""), bottom: y };
}

export function cardSvg(result, { name = "", trusted = "" } = {}) {
  const look = result.failed ? LOOKS.failed : LOOKS[result.verdict] || LOOKS.be_careful;
  const helloText = `${look.hello}${name ? `, ${name}` : ""}.`;
  const hello = paragraph(helloText, { y: 486, size: 78, weight: 700, fill: "#fff", middle: true });
  const tagTop = hello.bottom + 26;
  const tagWidth = measure(look.tag, 50, 700) + 100;
  const sheetTop = tagTop + 48;

  let body;
  for (let scale = 1.2; scale >= 0.5; scale -= 0.05) {
    body = sheet(result, look, trusted, sheetTop + 96, scale);
    if (body.bottom <= H - BOTTOM) break;
  }
  const height = Math.max(H, Math.ceil(body.bottom + BOTTOM));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" font-family="Lexend">
    <rect width="${W}" height="${height}" fill="#2036e0"/>
    <circle cx="540" cy="290" r="300" fill="#3148ef"/>
    ${owl.owlSvg(look.mood).replace("<svg ", '<svg x="265" y="54" width="550" height="424" overflow="visible" ')}
    ${hello.svg}
    <path d="M0 ${sheetTop + 60}a60 60 0 0 1 60-60h960a60 60 0 0 1 60 60V${height}H0Z" fill="#fff"/>
    <rect x="${(W - tagWidth) / 2}" y="${tagTop}" width="${tagWidth}" height="96" rx="48" fill="${look.tagFill}"/>
    <text x="540" y="${tagTop + 66}" text-anchor="middle" font-size="50" font-weight="700" fill="${look.tagInk}">${xml(look.tag)}</text>
    ${body.svg}
  </svg>`;
}

export function cardPng(result, people) {
  const font = { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: "Lexend" };
  return new Resvg(cardSvg(result, people), { font }).render().asPng();
}
