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
