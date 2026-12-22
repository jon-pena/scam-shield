import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.js";
import { cardPng, cardSvg } from "../src/card.js";
import { createNotes } from "../src/notes.js";
import { cleanName } from "../src/words.js";
import { normalizeResult } from "../src/checker.js";

const scam = { verdict: "likely_scam", headline: "Fake delivery text.", reasons: [], next_step: "Don't tap the link.", comfort: "You haven't done anything wrong." };
const isPng = (buf) => buf.subarray(1, 4).toString() === "PNG";

test("picture answer greets the person and says what to do", () => {
  const svg = cardSvg(scam, { name: "Rose", trusted: "Sarah" });
  for (const words of ["Rose.", "Likely a scam", "Don't tap the link.", "Call Sarah."]) assert.ok(svg.includes(words), words);
  assert.ok(isPng(cardPng(scam)));
});

test("picture answer escapes words and never calls a failed check safe", () => {
  const svg = cardSvg({ ...scam, headline: "Tap <here> & win 🎁" });
  assert.ok(svg.includes("Tap &lt;here&gt; &amp; win"));
  assert.ok(!svg.includes("🎁"));
  assert.ok(cardSvg({ ...scam, verdict: "be_careful", failed: true }).includes("Not checked yet"));
});

test("very long answers still fit on the picture", () => {
  const long = "This is trying very hard to rush you into tapping a link. ".repeat(6);
  const svg = cardSvg({ ...scam, headline: long, next_step: long, comfort: long });
  const height = Number(svg.match(/height="(\d+)"/)[1]);
  const lowest = Math.max(...[...svg.matchAll(/<text [^>]*y="([\d.]+)"/g)].map((m) => Number(m[1])));
  assert.ok(lowest < height);
});

test("only plain names are used", () => {
  assert.equal(cleanName(" Mary  Ann "), "Mary Ann");
  assert.equal(cleanName("José"), "José");
  for (const bad of [undefined, ["a"], "<b>", "call 555-0100", "x".repeat(21), "--"]) assert.equal(cleanName(bad), "");
});

test("comforting words are passed through only when present", () => {
  assert.equal(normalizeResult(scam).comfort, scam.comfort);
  assert.ok(!("comfort" in normalizeResult({ ...scam, comfort: " " })));
});

test("quick check answers with a picture only when asked", async () => {
  let allowed = true;
  const server = createApp({ checkMessage: async () => scam, scanImage: async () => ({}) }, () => allowed).listen(0);
  const post = (q, type = "image/jpeg") => fetch(`http://localhost:${server.address().port}/api/quick-check${q}`, { method: "POST", headers: { "Content-Type": type }, body: "bytes" });
  try {
    const words = await post("");
    assert.match(words.headers.get("content-type"), /text\/plain/);
    const picture = await post("?picture=1&name=Rose&trusted=Sarah");
    assert.equal(picture.headers.get("content-type"), "image/png");
    assert.match(picture.headers.get("content-disposition"), /filename="A note from Ollie\.png"/);
    assert.ok(isPng(Buffer.from(await picture.arrayBuffer())));
    const unreadable = await post("?picture=1", "application/octet-stream");
    assert.equal(unreadable.status, 400);
    assert.equal(unreadable.headers.get("content-type"), "image/png");
    allowed = false;
    const busy = await post("?picture=1");
    assert.equal(busy.status, 429);
    assert.equal(busy.headers.get("content-type"), "image/png");
  } finally {
    server.close();
  }
});

test("quick check answers with a page address, and the page can get its words", async () => {
  const server = createApp({ checkMessage: async () => scam, scanImage: async () => ({}) }).listen(0);
  const base = `http://localhost:${server.address().port}`;
  const getNote = (id) => fetch(`${base}/api/note`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
  try {
    const res = await fetch(`${base}/api/quick-check?page=1&name=Rose&trusted=Sarah`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: "bytes" });
    const [page, id] = (await res.text()).split("#");
    assert.equal(page, `${base}/note.html`);
    const words = await (await getNote(id)).json();
    assert.equal(words.hello, "Good thing you checked, Rose.");
    assert.equal(words.nextStep, scam.next_step);
    assert.equal(words.call, "Not sure? Call Sarah.");
    assert.equal((await getNote("made-up")).status, 404);
    assert.equal((await getNote(undefined)).status, 404);
  } finally {
    server.close();
  }
});

test("notes are forgotten after a while and never pile up", () => {
  let t = 0;
  const notes = createNotes({ ttl: 100, max: 2, now: () => t });
  const first = notes.add({ n: 1 });
  notes.add({ n: 2 });
  const third = notes.add({ n: 3 });
  assert.equal(notes.get(first), undefined);
  assert.equal(notes.get(third).n, 3);
  t = 100;
  assert.equal(notes.get(third), undefined);
});

test("quick check can answer with one self-contained file", async () => {
  const tricky = { ...scam, headline: "Tap <script>alert(1)</script> & win" };
  const server = createApp({ checkMessage: async () => tricky, scanImage: async () => ({}) }).listen(0);
  try {
    const res = await fetch(`http://localhost:${server.address().port}/api/quick-check?file=1&name=Rose`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: "bytes" });
    assert.match(res.headers.get("content-type"), /text\/html/);
    assert.match(res.headers.get("content-disposition"), /^attachment; filename="A note from Ollie\.html"$/);
    const html = await res.text();
    assert.ok(html.includes("Good thing you checked, Rose."));
    assert.ok(!html.includes("<script"));
    assert.ok(!/(src|href)="?http/.test(html));
  } finally {
    server.close();
  }
});
