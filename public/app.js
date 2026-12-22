"use strict";

const TIPS = [
  "Your bank will never ask you to buy gift cards or move money to keep it \"safe\".",
  "If a grandchild calls in trouble, hang up and call them back on the number you know. Ask for the safe word.",
  "A pop-up saying your computer has a virus is almost always a scam. Close it and don't call the number.",
  "Real government offices don't call to demand payment or threaten arrest.",
  "Never share a code that was texted to you, even if the caller says they're from your bank.",
];

const VERDICT_LABELS = {
  likely_scam: "Likely scam",
  be_careful: "Be careful",
  looks_safe: "Looks safe",
};

// The big words on the result screen, and how Ollie reacts.
const VERDICT_TITLES = { ...VERDICT_LABELS, likely_scam: "Stop!\nLikely a scam" };
const VERDICT_MOODS = { likely_scam: "alarm", be_careful: "unsure", looks_safe: "happy" };
const VERDICT_ICONS = { likely_scam: "stop", be_careful: "alert", looks_safe: "check", cant_read: "alert" };
// Each screen's background colour; the result screen takes its colour from the verdict.
const VERDICT_TONES = { likely_scam: "red", be_careful: "amber", looks_safe: "green" };
const TONE_COLORS = { blue: "#2036e0", red: "#c81e2b", amber: "#ffc42e", green: "#0b7a45", dark: "#0a0d1f" };

const $ = (id) => document.getElementById(id);
const history = [];
let currentScreen = "home";
let pendingImage = null;

// ---------- Navigation ----------
function setTone(tone) {
  document.body.dataset.tone = tone;
  document.querySelector('meta[name="theme-color"]').content = TONE_COLORS[tone];
}

function show(id, { push = true } = {}) {
  if (push && id !== currentScreen) history.push(currentScreen);
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id));
  currentScreen = id;
  document.body.dataset.screen = id;
  if (id !== "result") setTone(id === "scanner" ? "dark" : "blue");
  $("back").hidden = id === "home" || id === "waiting";
  $("menu").hidden = id !== "home";
  if (id === "home") { history.length = 0; renderTally(); }
  if (id === "checks") renderChecks();
  if (id === "safeword") renderSafeWord();
  if (id === "trusted") renderTrusted();
  if (id === "screenshots") renderShortcutSetup();
  if (id === "scanner") startScanner(); else stopCamera();
  window.scrollTo(0, 0);
  const heading = $(id).querySelector("h2");
  if (heading) { heading.tabIndex = -1; heading.focus(); }
}

$("back").addEventListener("click", () => {
  const prev = history.pop() || "home";
  show(prev === "waiting" ? "home" : prev, { push: false });
});
document.querySelectorAll("[data-go]").forEach((btn) =>
  btn.addEventListener("click", () => show(btn.dataset.go))
);

// ---------- Storage (stays on this phone) ----------
const store = {
  get: (k) => localStorage.getItem(`scamshield.${k}`) || "",
  set: (k, v) => localStorage.setItem(`scamshield.${k}`, v),
};

// ---------- Trusted person ----------
function renderTrusted() {
  $("trusted-name").value = store.get("trustedName");
  $("trusted-phone").value = store.get("trustedPhone");
  renderTrustedPhotoLabel();
}
$("trusted-photo").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    store.set("trustedPhoto", await squarePhoto(file));
  } catch {
    return showError("trusted", "That photo didn't work. Please try another one.");
  }
  updateTrustedButtons();
  renderTrustedPhotoLabel();
});
function renderTrustedPhotoLabel() {
  $("trusted-photo-label").textContent = store.get("trustedPhoto") ? "Change their photo" : "Add their photo";
}
/** Crops the middle of a photo to a small square, so it fits in the phone's storage. */
function squarePhoto(file, side = 320) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const crop = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = side;
      canvas.getContext("2d").drawImage(img, (img.width - crop) / 2, (img.height - crop) / 2, crop, crop, 0, 0, side, side);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}
$("trusted-form").addEventListener("submit", (e) => {
  e.preventDefault();
  store.set("trustedName", $("trusted-name").value.trim());
  store.set("trustedPhone", $("trusted-phone").value.trim());
  updateTrustedButtons();
  show("home");
});
function updateTrustedButtons() {
  const ready = !!store.get("trustedPhone");
  const label = ready ? `Call ${store.get("trustedName") || "my trusted person"}` : "Add someone you trust";
  document.querySelectorAll(".call-label").forEach((el) => (el.textContent = label));
  document.querySelectorAll(".call-note").forEach((el) => (el.textContent = ready ? "Tap to call" : "For quick help"));
  document.querySelectorAll(".dial").forEach((el) => (el.hidden = !ready));
  const photo = store.get("trustedPhoto");
  document.querySelectorAll(".face").forEach((el) => {
    el.style.backgroundImage = photo ? `url(${photo})` : "";
    el.classList.toggle("has-photo", !!photo);
  });
}
function callTrusted() {
  const phone = store.get("trustedPhone").replace(/[^\d+]/g, "");
  if (!phone) return show("trusted");
  window.location.href = `tel:${phone}`;
}
$("call-trusted-home").addEventListener("click", callTrusted);
$("call-trusted-result").addEventListener("click", callTrusted);
$("call-trusted-scan").addEventListener("click", callTrusted);

// ---------- Past checks ----------
// Only the answers are kept, never the message or picture that was checked.
const MAX_CHECKS = 50;
function readChecks() {
  try {
    const saved = JSON.parse(store.get("checks"));
    if (Array.isArray(saved?.list)) return saved;
  } catch { /* nothing saved yet */ }
  return { total: 0, scams: 0, list: [] };
}
function saveCheck(kind, result) {
  if (result.failed || !VERDICT_LABELS[result.verdict]) return;
  const checks = readChecks();
  checks.total += 1;
  if (result.verdict === "likely_scam") checks.scams += 1;
  const { verdict, headline, next_step, ai } = result;
  const reasons = result.reasons || result.findings.map((f) => `${f.label}: ${f.explanation}`);
  checks.list.unshift({ kind, at: Date.now(), result: { verdict, headline, reasons, next_step, ai } });
  checks.list.length = Math.min(checks.list.length, MAX_CHECKS);
  try { store.set("checks", JSON.stringify(checks)); } catch { /* storage is full; the answer still shows */ }
}
const scamsCaught = (n) => `${n} scam${n === 1 ? "" : "s"} caught`;
function renderTally() {
  const { total, scams } = readChecks();
  if (!total) return void ($("tally").textContent = "Your checks will show here");
  const caught = document.createElement("b");
  caught.textContent = scamsCaught(scams);
  caught.className = scams ? "caught" : "";
  $("tally").replaceChildren(`${total} checked, `, caught);
}
function dayLabel(time) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const days = Math.round((midnight - new Date(time).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return new Date(time).toLocaleDateString("en-US", days < 7 ? { weekday: "long" } : { month: "long", day: "numeric" });
}
function renderChecks() {
  const { total, scams, list } = readChecks();
  $("checks-title").textContent = total ? scamsCaught(scams) : "Nothing checked yet";
  $("checks-lead").textContent = total ? `${total} thing${total === 1 ? "" : "s"} checked` : "Your answers will be kept here.";
  $("checks-start").hidden = !!total;
  $("checks-hint").hidden = $("checks-clear").hidden = !total;
  $("checks-clear").textContent = "Clear this list";
  $("checks-list").replaceChildren(...list.map(({ kind, at, result }) => {
    const row = document.createElement("button");
    row.className = "row check";
    row.innerHTML = `<i class="dot ${VERDICT_TONES[result.verdict]}"><svg class="icon" aria-hidden="true"><use href="#i-${VERDICT_ICONS[result.verdict]}"/></svg></i>
      <span><b></b><small></small></span><svg class="icon chev" aria-hidden="true"><use href="#i-next"/></svg>`;
    row.querySelector("b").textContent = kind;
    row.querySelector("small").textContent = `${VERDICT_LABELS[result.verdict]}, ${dayLabel(at)}`;
    row.addEventListener("click", () => renderResult(result, "checks"));
    return row;
  }));
}
$("checks-clear").addEventListener("click", (e) => {
  if (e.target.textContent !== "Tap again to clear") return void (e.target.textContent = "Tap again to clear");
  store.set("checks", "");
  renderChecks();
});

// ---------- Safe word ----------
function renderSafeWord() {
  const word = store.get("safeWord");
  $("safeword-show").hidden = !word;
  $("safeword-form").hidden = !!word;
  $("safeword-value").textContent = word;
  $("safeword-input").value = "";
}
$("safeword-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const word = $("safeword-input").value.trim();
  if (!word) return;
  store.set("safeWord", word);
  renderSafeWord();
});
$("safeword-change").addEventListener("click", () => {
  $("safeword-show").hidden = true;
  $("safeword-form").hidden = false;
  $("safeword-input").focus();
});

// ---------- Screenshot ----------
$("message-image").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  pendingImage = file ? await shrinkImage(file) : null;
  $("image-name").textContent = file ? "Screenshot added" : "Add a screenshot";
  $("image-name").parentElement.classList.toggle("added", !!file);
});

// Resize big phone screenshots so they upload quickly.
function shrinkImage(file, maxSide = 1600) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      resolve({ mediaType: "image/jpeg", data: dataUrl.split(",")[1] });
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// ---------- Checking ----------
async function runCheck(payload) {
  $("waiting-note").textContent = payload.text || "";
  show("waiting");
  let result;
  try {
    const res = await fetch("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    result = await res.json();
    if (!res.ok) {
      alertInline(result.error || "Something went wrong.");
      return;
    }
  } catch {
    result = {
      failed: true,
      verdict: "be_careful",
      headline: "We couldn't check this one.",
      reasons: ["Your phone may not be connected to the internet."],
      next_step: "Don't tap any links or send money. Ask your trusted person to look at it.",
    };
  }
  saveCheck(payload.kind === "call" ? "Phone call" : payload.image ? "Screenshot" : "Message", result);
  renderResult(result);
  if (result.verdict === "likely_scam" && navigator.vibrate) navigator.vibrate([120, 80, 120]);
}

function alertInline(message) {
  const prev = history.pop() || "home";
  show(prev, { push: false });
  showError(prev, message);
}

function showError(screen, message) {
  let note = $(screen).querySelector(".error");
  if (!note) {
    note = document.createElement("p");
    note.className = "error";
    note.setAttribute("role", "alert");
    $(screen).querySelector(".sheet").prepend(note);
  }
  note.textContent = message;
}

function renderResult(r, backTo = "home") {
  const verdict = VERDICT_LABELS[r.verdict] ? r.verdict : "be_careful";
  setTone(VERDICT_TONES[verdict]);
  $("verdict").textContent = VERDICT_TITLES[verdict];
  setOwl($("result-owl"), VERDICT_MOODS[verdict]);
  $("result-headline").textContent = r.headline;
  const list = $("result-reasons");
  list.replaceChildren(...r.reasons.map((reason) => {
    const li = document.createElement("li");
    li.textContent = reason;
    return li;
  }));
  $("result-next").textContent = r.next_step;
  $("result-comfort").hidden = !r.comfort;
  $("result-comfort").textContent = r.comfort || "";
  const AI_TITLES = { likely_ai: "AI check: likely made with AI", some_signs: "AI check: some signs of AI", no_clear_signs: "AI check: no clear signs of AI" };
  $("result-ai").hidden = !(r.ai && AI_TITLES[r.ai.verdict]);
  if (r.ai && AI_TITLES[r.ai.verdict]) {
    $("result-ai").className = `ai-check ${r.ai.verdict}`;
    $("result-ai-title").textContent = AI_TITLES[r.ai.verdict];
    $("result-ai-reason").textContent = r.ai.verdict === "no_clear_signs" ? `${r.ai.reason} Good fakes can still look real.` : r.ai.reason;
  }
  show("result");
  history.length = 0;
  history.push(backTo);
}

$("check-message").addEventListener("click", () => {
  const text = $("message-text").value.trim();
  if (!text && !pendingImage) return alertInlineHere("message", "Please paste a message or add a screenshot.");
  runCheck({ kind: "message", text, image: pendingImage || undefined });
});

$("check-call").addEventListener("click", () => {
  const callAnswers = {};
  document.querySelectorAll("#call-form fieldset").forEach((fs) => {
    const picked = fs.querySelector("input:checked");
    callAnswers[fs.dataset.q] = picked ? picked.value : "Not sure";
  });
  runCheck({ kind: "call", text: $("call-notes").value.trim(), callAnswers });
});

function alertInlineHere(screen, message) {
  history.push(screen);
  alertInline(message);
}

// ---------- Read aloud ----------
$("read-aloud").addEventListener("click", () => {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const parts = [
    $("verdict").textContent,
    $("result-headline").textContent,
    ...[...$("result-reasons").children].map((li) => li.textContent),
    "What to do. " + $("result-next").textContent,
    $("result-comfort").textContent,
  ];
  const utterance = new SpeechSynthesisUtterance(parts.join(". "));
  utterance.rate = 0.9;
  speechSynthesis.speak(utterance);
});

// ---------- Live scam scanner ----------
const SCAN_LABELS = { ...VERDICT_LABELS, cant_read: "Can't read it" };
const SCAN_MAX_SIDE = 1280; // keeps the picture within what Claude reads without resizing
let camStream = null;

async function startScanner() {
  resetScanner();
  if (!navigator.mediaDevices?.getUserMedia) return cameraUnavailable();
  try {
    camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
    if (currentScreen !== "scanner") return stopCamera();
    $("cam").srcObject = camStream;
    $("cam").onloadedmetadata = () => fitStage($("cam").videoWidth, $("cam").videoHeight);
    $("cam").hidden = false;
    $("cam-message").hidden = true;
  } catch {
    cameraUnavailable();
  }
}

function cameraUnavailable() {
  $("cam").hidden = true;
  $("cam-message").hidden = false;
  $("cam-message").textContent = "The camera isn't available. You can use a photo instead.";
  $("scan-btn").hidden = true;
}

// Sizes the picture area to the picture's shape so boxes line up, while leaving room for the buttons.
let stageSize = null;
function fitStage(w, h) {
  if (!w || !h) return;
  stageSize = [w, h];
  const maxW = $("viewport").clientWidth;
  const maxH = window.innerHeight * 0.6;
  const scale = Math.min(maxW / w, maxH / h);
  $("stage").style.width = `${Math.round(w * scale)}px`;
  $("stage").style.height = `${Math.round(h * scale)}px`;
}
window.addEventListener("resize", () => {
  if (stageSize) fitStage(...stageSize);
  if (currentScreen === "scanner") placeTags();
});

function stopCamera() {
  if (camStream) camStream.getTracks().forEach((t) => t.stop());
  camStream = null;
}

function resetScanner() {
  $("scanner").classList.remove("scanning");
  $("frozen").hidden = true;
  $("cam").hidden = false;
  $("boxes").replaceChildren();
  $("badge").hidden = true;
  $("scan-result").hidden = true;
  $("scan-controls").hidden = false;
  $("scan-btn").hidden = false;
  $("scan-status").textContent = "Point your camera at the message, then tap Scan.";
}

/** Draws a picture source onto a canvas no bigger than SCAN_MAX_SIDE and returns a JPEG. */
function capture(source, width, height) {
  const scale = Math.min(1, SCAN_MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { dataUrl, image: { mediaType: "image/jpeg", data: dataUrl.split(",")[1], width: canvas.width, height: canvas.height } };
}

$("scan-btn").addEventListener("click", () => {
  const video = $("cam");
  if (!video.videoWidth) return;
  const shot = capture(video, video.videoWidth, video.videoHeight);
  stopCamera();
  runScan(shot);
});

$("scan-photo").addEventListener("change", (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    const shot = capture(img, img.naturalWidth, img.naturalHeight);
    URL.revokeObjectURL(img.src);
    stopCamera();
    runScan(shot);
  };
  img.src = URL.createObjectURL(file);
});

async function runScan({ dataUrl, image }) {
  fitStage(image.width, image.height);
  $("frozen").src = dataUrl;
  $("frozen").hidden = false;
  $("cam").hidden = true;
  $("cam-message").hidden = true;
  $("scan-controls").hidden = true;
  $("scanner").classList.add("scanning");
  $("scan-status").textContent = "Scanning for scam warning signs…";

  let result;
  try {
    const res = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image }),
    });
    result = await res.json();
    if (!res.ok) {
      result = { verdict: "cant_read", headline: result.error || "Something went wrong.", next_step: "Try again in a little while.", findings: [] };
    }
  } catch {
    result = {
      failed: true,
      verdict: "be_careful",
      headline: "We couldn't scan this one.",
      next_step: "Your phone may not be connected to the internet. Don't tap links or send money; ask your trusted person.",
      findings: [],
    };
  }
  $("scanner").classList.remove("scanning");
  saveCheck("Camera scan", result);
  showScan(result);
}

function showScan(r) {
  const tone = r.verdict === "likely_scam" ? "" : "amber";
  const boxes = r.findings.map((f, i) => {
    const b = document.createElement("button");
    b.className = `finding-box ${tone}`;
    b.style.left = `${f.box.x * 100}%`;
    b.style.top = `${f.box.y * 100}%`;
    b.style.width = `${f.box.w * 100}%`;
    b.style.height = `${f.box.h * 100}%`;
    b.style.animationDelay = `${0.35 + i * 0.25}s, ${0.8 + i * 0.25}s`;
    b.setAttribute("aria-label", `${i + 1}: ${f.label}. ${f.explanation}`);
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = f.label;
    const num = document.createElement("span");
    num.className = "num";
    num.textContent = i + 1;
    b.append(tag, num);
    b.addEventListener("click", () => highlightFinding(i));
    return b;
  });
  $("boxes").replaceChildren(...boxes);

  $("badge").className = `badge ${r.verdict}`;
  $("badge-text").textContent = SCAN_LABELS[r.verdict] || "Be careful";
  $("badge-icon").setAttribute("href", `#i-${VERDICT_ICONS[r.verdict] || "alert"}`);
  $("badge").hidden = false;
  placeTags();

  $("scan-status").textContent = r.findings.length
    ? `Found ${r.findings.length} warning sign${r.findings.length > 1 ? "s" : ""}. Tap a box to learn more.`
    : "";
  $("scan-headline").textContent = r.headline;
  $("scan-findings").replaceChildren(...r.findings.map((f, i) => {
    const li = document.createElement("li");
    const title = document.createElement("b");
    title.textContent = f.label;
    li.append(title, document.createTextNode(f.explanation));
    li.addEventListener("click", () => highlightFinding(i));
    return li;
  }));
  $("scan-next").textContent = r.next_step;
  $("scan-result").hidden = false;

  if (r.verdict === "likely_scam" && navigator.vibrate) navigator.vibrate([120, 80, 120]);
}

/** Puts each label above its box, or below it, and hides labels that would cover another one.
    Uses layout sizes (not on-screen rectangles) so the boxes' grow-in animation doesn't matter. */
function placeTags() {
  const stageW = $("stage").clientWidth;
  const stageH = $("stage").clientHeight;
  const boxes = [...$("boxes").children];
  const rectOf = (el) => {
    const l = (parseFloat(el.style.left) / 100) * stageW, t = (parseFloat(el.style.top) / 100) * stageH;
    return { left: l, top: t, right: l + (parseFloat(el.style.width) / 100) * stageW, bottom: t + (parseFloat(el.style.height) / 100) * stageH };
  };
  // The verdict badge sits at the top centre; keep labels out from under it.
  const badge = $("badge");
  const badgeOffset = ($("viewport").clientWidth - stageW) / 2;
  const placed = badge.hidden ? [] : [{
    left: badge.offsetLeft - badge.offsetWidth / 2 - badgeOffset - 6,
    right: badge.offsetLeft + badge.offsetWidth / 2 - badgeOffset + 6,
    top: 0,
    bottom: badge.offsetTop + badge.offsetHeight + 6 - $("stage").offsetTop,
  }];
  let others = [];
  const fits = (r) => r.top >= 0 && r.bottom <= stageH
    && !others.some((p) => !(r.right < p.left || r.left > p.right || r.bottom < p.top || r.top > p.bottom));
  boxes.forEach((box) => {
    box.classList.remove("below", "no-tag");
    others = [...placed, ...boxes.filter((b) => b !== box).map(rectOf)];
    const tag = box.querySelector(".tag");
    const left = (parseFloat(box.style.left) / 100) * stageW - 3;
    const top = (parseFloat(box.style.top) / 100) * stageH;
    const height = (parseFloat(box.style.height) / 100) * stageH;
    const w = tag.offsetWidth, h = tag.offsetHeight;
    const above = { left, right: left + w, top: top - h - 4, bottom: top - 4 };
    const below = { left, right: left + w, top: top + height + 4, bottom: top + height + 4 + h };
    if (fits(above)) placed.push(above);
    else if (fits(below)) { box.classList.add("below"); placed.push(below); }
    else box.classList.add("no-tag");
  });
}

function highlightFinding(i) {
  [...$("boxes").children].forEach((b, j) => b.classList.toggle("active", i === j));
  [...$("scan-findings").children].forEach((li, j) => li.classList.toggle("active", i === j));
  const li = $("scan-findings").children[i];
  if (li) li.scrollIntoView({ behavior: "smooth", block: "center" });
}

$("scan-again").addEventListener("click", startScanner);
$("scan-read").addEventListener("click", () => {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const items = [...$("scan-findings").children].map((li) => li.textContent);
  const text = [$("badge-text").textContent, $("scan-headline").textContent, ...items, "What to do. " + $("scan-next").textContent].join(". ");
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.9;
  speechSynthesis.speak(u);
});

// ---------- Screenshot checking (iPhone shortcut) ----------
let configPromise = null;
async function renderShortcutSetup() {
  configPromise ||= fetch("/api/config").then((r) => r.json()).catch(() => ({}));
  const { shortcutUrl } = await configPromise;
  $("shortcut-link").hidden = !shortcutUrl;
  $("shortcut-then").hidden = !shortcutUrl;
  $("shortcut-missing").hidden = !!shortcutUrl;
  if (shortcutUrl) $("shortcut-link").href = shortcutUrl;
}

// ---------- Start ----------
$("tip-text").textContent = TIPS[Math.floor(Date.now() / (7 * 24 * 3600 * 1000)) % TIPS.length];
updateTrustedButtons();
renderTally();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
