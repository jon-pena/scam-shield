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

const $ = (id) => document.getElementById(id);
const history = [];
let currentScreen = "home";
let pendingImage = null;

// ---------- Navigation ----------
function show(id, { push = true } = {}) {
  if (push && id !== currentScreen) history.push(currentScreen);
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id));
  currentScreen = id;
  $("back").hidden = id === "home" || id === "waiting";
  if (id === "home") history.length = 0;
  if (id === "safeword") renderSafeWord();
  if (id === "trusted") renderTrusted();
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
}
$("trusted-form").addEventListener("submit", (e) => {
  e.preventDefault();
  store.set("trustedName", $("trusted-name").value.trim());
  store.set("trustedPhone", $("trusted-phone").value.trim());
  updateTrustedButtons();
  show("home");
});
function updateTrustedButtons() {
  const name = store.get("trustedName");
  const label = name ? `Call ${name}` : "Call my trusted person";
  $("call-trusted-home").textContent = label;
  $("call-trusted-result").textContent = label;
}
function callTrusted() {
  const phone = store.get("trustedPhone").replace(/[^\d+]/g, "");
  if (!phone) return show("trusted");
  window.location.href = `tel:${phone}`;
}
$("call-trusted-home").addEventListener("click", callTrusted);
$("call-trusted-result").addEventListener("click", callTrusted);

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
  $("image-name").hidden = !file;
  $("image-name").textContent = file ? "Screenshot added." : "";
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
      verdict: "be_careful",
      headline: "We couldn't check this one.",
      reasons: ["Your phone may not be connected to the internet."],
      next_step: "Don't tap any links or send money. Ask your trusted person to look at it.",
    };
  }
  renderResult(result);
}

function alertInline(message) {
  const prev = history.pop() || "home";
  show(prev, { push: false });
  let note = $(prev).querySelector(".error");
  if (!note) {
    note = document.createElement("p");
    note.className = "error hint";
    note.setAttribute("role", "alert");
    note.style.color = "var(--red)";
    note.style.fontWeight = "700";
    $(prev).querySelector("h2").after(note);
  }
  note.textContent = message;
}

function renderResult(r) {
  const v = $("verdict");
  v.className = `verdict ${r.verdict}`;
  v.textContent = VERDICT_LABELS[r.verdict] || "Be careful";
  $("result-headline").textContent = r.headline;
  const list = $("result-reasons");
  list.replaceChildren(...r.reasons.map((reason) => {
    const li = document.createElement("li");
    li.textContent = reason;
    return li;
  }));
  $("result-next").textContent = r.next_step;
  show("result");
  history.length = 0;
  history.push("home");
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
  ];
  const utterance = new SpeechSynthesisUtterance(parts.join(". "));
  utterance.rate = 0.9;
  speechSynthesis.speak(utterance);
});

// ---------- Start ----------
$("tip-text").textContent = TIPS[Math.floor(Date.now() / (7 * 24 * 3600 * 1000)) % TIPS.length];
updateTrustedButtons();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
