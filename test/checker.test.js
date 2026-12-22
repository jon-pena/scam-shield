import { test } from "node:test";
import assert from "node:assert/strict";
import { buildContent, createChecker, normalizeResult, UNSURE_RESULT, MODEL } from "../src/checker.js";
import { validateInput } from "../server.js";

const fakeClient = (response) => {
  const calls = [];
  return {
    calls,
    beta: { messages: { parse: async (params) => { calls.push(params); return response; } } },
  };
};

test("returns Claude's verdict", async () => {
  const result = { verdict: "likely_scam", headline: "This is a scam.", reasons: ["Gift cards."], next_step: "Hang up." };
  const client = fakeClient({ stop_reason: "end_turn", parsed_output: result });
  assert.deepEqual(await createChecker(client)({ kind: "message", text: "Buy gift cards now" }), result);
  assert.equal(client.calls[0].model, MODEL);
  assert.equal(client.calls[0].fallbacks, "default");
});

test("refusal falls back to a cautious answer", async () => {
  const client = fakeClient({ stop_reason: "refusal", parsed_output: null });
  assert.deepEqual(await createChecker(client)({ kind: "message", text: "hi" }), UNSURE_RESULT);
});

test("bad output is never shown as safe", () => {
  assert.deepEqual(normalizeResult({ verdict: "definitely_fine" }), UNSURE_RESULT);
  assert.deepEqual(normalizeResult(null), UNSURE_RESULT);
  const trimmed = normalizeResult({ verdict: "be_careful", headline: "h", next_step: "n", reasons: ["a", "b", "c", "d"] });
  assert.equal(trimmed.reasons.length, 3);
});

test("builds image and call content", () => {
  const img = buildContent({ kind: "message", text: "", image: { mediaType: "image/jpeg", data: "abc" } });
  assert.equal(img[0].type, "image");
  const call = buildContent({ kind: "call", text: "", callAnswers: { "Asked for money?": "Yes" } });
  assert.match(call[0].text, /Asked for money\? Yes/);
});

test("validates input", () => {
  assert.ok(validateInput({ kind: "message", text: "hello" }).value);
  assert.ok(validateInput({ kind: "message", text: "  " }).error);
  assert.ok(validateInput({ kind: "nope" }).error);
  assert.ok(validateInput({ kind: "message", image: { mediaType: "application/pdf", data: "x" } }).error);
  assert.ok(validateInput({ kind: "call", callAnswers: {} }).value);
});

test("limits checks per person and per day", async () => {
  const { createLimiter } = await import("../src/limits.js");
  let t = 0;
  const allow = createLimiter({ perIpPerHour: 2, perDay: 3, now: () => t });
  assert.ok(allow("a")); assert.ok(allow("a")); assert.ok(!allow("a"));
  assert.ok(allow("b")); assert.ok(!allow("c"));
  t = 25 * 3600_000;
  assert.ok(allow("a"));
});

test("quick check takes a raw screenshot and answers in plain text", async () => {
  const { createApp } = await import("../server.js");
  const seen = [];
  const app = createApp({
    checkMessage: async (input) => { seen.push(input); return { verdict: "likely_scam", headline: "Fake delivery text.", reasons: [], next_step: "Don't tap the link." }; },
    scanImage: async () => ({}),
  });
  const server = app.listen(0);
  const port = server.address().port;
  try {
    const res = await fetch(`http://localhost:${port}/api/quick-check`, { method: "POST", headers: { "Content-Type": "image/png" }, body: Buffer.from("png-bytes") });
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "🚨 LIKELY SCAM: Fake delivery text.\nDon't tap the link.");
    assert.equal(seen[0].image.mediaType, "image/png");
    assert.equal(seen[0].image.data, Buffer.from("png-bytes").toString("base64"));
    const bad = await fetch(`http://localhost:${port}/api/quick-check`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: "hi" });
    assert.equal(bad.status, 400);
  } finally {
    server.close();
  }
});

test("config only passes on iCloud shortcut links", async () => {
  const { createApp } = await import("../server.js");
  const server = createApp({ checkMessage: async () => ({}), scanImage: async () => ({}) }).listen(0);
  const url = `http://localhost:${server.address().port}/api/config`;
  try {
    process.env.SHORTCUT_URL = "https://www.icloud.com/shortcuts/abc123";
    assert.equal((await (await fetch(url)).json()).shortcutUrl, "https://www.icloud.com/shortcuts/abc123");
    process.env.SHORTCUT_URL = "https://evil.example/shortcuts/abc";
    assert.equal((await (await fetch(url)).json()).shortcutUrl, "");
  } finally {
    delete process.env.SHORTCUT_URL;
    server.close();
  }
});

test("quick check reads text messages and stays quiet when safe", async () => {
  const { createApp } = await import("../server.js");
  let verdict = "looks_safe";
  const seen = [];
  const server = createApp({
    checkMessage: async (input) => { seen.push(input); return { verdict, headline: "H.", reasons: [], next_step: "N." }; },
    scanImage: async () => ({}),
  }).listen(0);
  const url = `http://localhost:${server.address().port}/api/quick-check`;
  const post = (q) => fetch(url + q, { method: "POST", headers: { "Content-Type": "text/plain; charset=utf-8" }, body: "Grandma it's me, send gift cards" });
  try {
    assert.equal(await (await post("?quiet=1")).text(), "");
    assert.equal(seen[0].text, "Grandma it's me, send gift cards");
    assert.equal(await (await post("")).text(), "✅ No scam signs found: H.\nN.");
    verdict = "likely_scam";
    assert.equal(await (await post("?quiet=1")).text(), "🚨 LIKELY SCAM: H.\nN.");
  } finally {
    server.close();
  }
});

test("quick check also takes JSON {text}", async () => {
  const { createApp } = await import("../server.js");
  const seen = [];
  const server = createApp({ checkMessage: async (i) => { seen.push(i); return { verdict: "be_careful", headline: "H.", reasons: [], next_step: "N." }; }, scanImage: async () => ({}) }).listen(0);
  try {
    const res = await fetch(`http://localhost:${server.address().port}/api/quick-check?quiet=1`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Your account is locked" }) });
    assert.equal(await res.text(), "⚠️ BE CAREFUL: H.\nN.");
    assert.equal(seen[0].text, "Your account is locked");
  } finally { server.close(); }
});

test("AI check is passed through and shown in quick answers", async () => {
  const { quickText } = await import("../server.js");
  const r = normalizeResult({ verdict: "likely_scam", headline: "H.", reasons: [], next_step: "N.", ai_content: { verdict: "likely_ai", reason: "It has an AI label." } });
  assert.deepEqual(r.ai, { verdict: "likely_ai", reason: "It has an AI label." });
  assert.equal(quickText(r), "🚨 LIKELY SCAM: H.\nN.\n\n🤖 AI check: Likely made with AI. It has an AI label.");
  const plain = normalizeResult({ verdict: "looks_safe", headline: "H.", reasons: [], next_step: "N.", ai_content: { verdict: "not_applicable", reason: "No picture." } });
  assert.equal(plain.ai, undefined);
  assert.equal(quickText(plain), "✅ No scam signs found: H.\nN.");
});
