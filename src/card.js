// Draws the picture answer for a quick check: Ollie the owl with a few kind words and what to do next.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { Resvg } from "@resvg/resvg-js";
import { noteWords } from "./words.js";

const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const WIDTHS = JSON.parse(readFileSync(file("assets/fonts/lexend-widths.json"), "utf8"));
const FONT_FILES = [file("assets/fonts/lexend-500.ttf"), file("assets/fonts/lexend-700.ttf")];

// The same drawing the app uses, so Ollie looks identical everywhere.
const owl = vm.createContext({});
vm.runInContext(readFileSync(file("public/owl.js"), "utf8"), owl);
export const owlSvg = (mood) => owl.owlSvg(mood);

const W = 1080;
const H = 1960; // fills an iPhone screen under Quick Look's title bar
const BOTTOM = 180; // Quick Look's round buttons cover the picture's bottom corners
const PAD = 84;
const INNER = W - PAD * 2;
const INK = "#0d1540";
const SOFT = "#4a5072";

const TAGS = {
  likely_scam: { fill: "#c81e2b", ink: "#fff" },
  be_careful: { fill: "#ffc42e", ink: INK },
  looks_safe: { fill: "#0b7a45", ink: "#fff" },
  failed: { fill: "#ffc42e", ink: INK },
};

export const xml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Leaves out characters the font can't draw, such as emoji, so they don't show up as empty boxes.
const drawable = (s) => [...s.normalize("NFC").replace(/\s+/g, " ")].filter((c) => c in WIDTHS[500]).join("").replace(/ +/g, " ").trim();

const measure = (s, size, weight) => [...s].reduce((sum, c) => sum + (WIDTHS[weight][c] ?? 0.6), 0) * size;

export function wrap(text, size, weight, width) {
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
function sheet(words, top, scale) {
  const parts = [];
  let y = top;
  const add = (text, opts) => {
    const p = paragraph(text, { ...opts, y, size: Math.round(opts.size * scale) });
    parts.push(p.svg);
    y = p.bottom;
  };
  add(words.comfort, { size: 52 });
  y += 40;

  const boxTop = y;
  y += 36;
  const inBox = { x: PAD + 44, width: INNER - 88 };
  add("What to do now", { ...inBox, size: 42, weight: 700, fill: "#2036e0" });
  y += 8;
  add(words.nextStep, { ...inBox, size: 54, weight: 700 });
  if (words.call) {
    y += 14;
    add(words.call, { ...inBox, size: 48 });
  }
  y += 40;
  parts.unshift(`<rect x="${PAD}" y="${boxTop}" width="${INNER}" height="${y - boxTop}" rx="44" fill="#eceffe"/>`);

  y += 36;
  add(words.headline, { size: 42, fill: SOFT });
  if (words.ai) {
    y += 18;
    add(words.ai, { size: 42, fill: SOFT });
  }
  return { svg: parts.join(""), bottom: y };
}

export function cardSvg(result, people) {
  const words = noteWords(result, people);
  const tag = TAGS[words.verdict];
  const hello = paragraph(words.hello, { y: 486, size: 78, weight: 700, fill: "#fff", middle: true });
  const tagTop = hello.bottom + 26;
  const tagWidth = measure(words.tag, 50, 700) + 100;
  const sheetTop = tagTop + 48;

  let body;
  for (let scale = 1.2; scale >= 0.5; scale -= 0.05) {
    body = sheet(words, sheetTop + 96, scale);
    if (body.bottom <= H - BOTTOM) break;
  }
  const height = Math.max(H, Math.ceil(body.bottom + BOTTOM));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" font-family="Lexend">
    <rect width="${W}" height="${height}" fill="#2036e0"/>
    <circle cx="540" cy="290" r="300" fill="#3148ef"/>
    ${owlSvg(words.mood).replace("<svg ", '<svg x="265" y="54" width="550" height="424" overflow="visible" ')}
    ${hello.svg}
    <path d="M0 ${sheetTop + 60}a60 60 0 0 1 60-60h960a60 60 0 0 1 60 60V${height}H0Z" fill="#fff"/>
    <rect x="${(W - tagWidth) / 2}" y="${tagTop}" width="${tagWidth}" height="96" rx="48" fill="${tag.fill}"/>
    <text x="540" y="${tagTop + 66}" text-anchor="middle" font-size="50" font-weight="700" fill="${tag.ink}">${xml(words.tag)}</text>
    ${body.svg}
  </svg>`;
}

export function cardPng(result, people) {
  const font = { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: "Lexend" };
  return new Resvg(cardSvg(result, people), { font }).render().asPng();
}
