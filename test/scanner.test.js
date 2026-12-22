import { test } from "node:test";
import assert from "node:assert/strict";
import { createScanner, normalizeScan, SCAN_FAILED } from "../src/scanner.js";
import { validateScan } from "../server.js";

test("pixel boxes become fractions of the picture", () => {
  const out = normalizeScan({
    verdict: "likely_scam", headline: "h", next_step: "n",
    findings: [{ label: "Fake link", explanation: "e", box: { x0: 100, y0: 50, x1: 300, y1: 150 } }],
  }, 1000, 500);
  assert.deepEqual(out.findings[0].box, { x: 0.1, y: 0.1, w: 0.2, h: 0.2 });
});

test("boxes are clamped, flipped corners fixed, tiny boxes dropped", () => {
  const out = normalizeScan({
    verdict: "be_careful", headline: "h", next_step: "n",
    findings: [
      { label: "a", explanation: "e", box: { x0: 1200, y0: 400, x1: 900, y1: 600 } },
      { label: "b", explanation: "e", box: { x0: 10, y0: 10, x1: 11, y1: 11 } },
    ],
  }, 1000, 500);
  assert.equal(out.findings.length, 1);
  assert.deepEqual(out.findings[0].box, { x: 0.9, y: 0.8, w: 0.1, h: 0.2 });
});

test("'looks safe' with warning boxes becomes 'be careful'", () => {
  const out = normalizeScan({
    verdict: "looks_safe", headline: "h", next_step: "n",
    findings: [{ label: "a", explanation: "e", box: { x0: 0, y0: 0, x1: 500, y1: 250 } }],
  }, 1000, 500);
  assert.equal(out.verdict, "be_careful");
});

test("bad output falls back to a cautious answer", () => {
  assert.deepEqual(normalizeScan({ verdict: "safe!!" }, 100, 100), SCAN_FAILED);
});

test("sends the picture with its size and refuses silent resizing", async () => {
  const calls = [];
  const client = { beta: { messages: { parse: async (p) => { calls.push(p); return { stop_reason: "end_turn", parsed_output: { verdict: "cant_read", headline: "h", next_step: "n", findings: [] } }; } } } };
  const out = await createScanner(client)({ image: { mediaType: "image/jpeg", data: "abc", width: 1280, height: 720 } });
  assert.equal(out.verdict, "cant_read");
  const [img, txt] = calls[0].messages[0].content;
  assert.deepEqual(img.transformations, { oversized_image: "error" });
  assert.match(txt.text, /1280 x 720/);
});

test("validates scan pictures", () => {
  assert.ok(validateScan({ image: { mediaType: "image/jpeg", data: "x", width: 1280, height: 720 } }).value);
  assert.ok(validateScan({ image: { mediaType: "image/png", data: "x", width: 1280, height: 720 } }).error);
  assert.ok(validateScan({ image: { mediaType: "image/jpeg", data: "x", width: 5000, height: 720 } }).error);
  assert.ok(validateScan({}).error);
});
