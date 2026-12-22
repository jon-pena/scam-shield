"use strict";

// Shows one of Ollie's notes. The id after the # was made by the server when the check finished.
const $ = (id) => document.getElementById(id);

const GONE = {
  verdict: "failed", mood: "caring", tag: "Nothing to show", hello: "This note is gone.",
  comfort: "I only keep notes for a few minutes. You didn't do anything wrong.",
  nextStep: "Check it again to get a new note. Until then, don't tap any links or send money.",
  call: "", headline: "", ai: "",
};

async function loadNote() {
  try {
    const res = await fetch("/api/note", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: location.hash.slice(1) }) });
    return res.ok ? await res.json() : GONE;
  } catch {
    return GONE;
  }
}

function showNote(note) {
  setOwl($("owl"), note.mood);
  $("hello").textContent = note.hello;
  $("tag").textContent = note.tag;
  $("tag").dataset.verdict = note.verdict;
  $("comfort").textContent = note.comfort;
  $("next").textContent = note.nextStep;
  for (const key of ["call", "headline", "ai"]) {
    $(key).textContent = note[key];
    $(key).hidden = !note[key];
  }
  if (!("speechSynthesis" in window)) $("read").remove();
  $("sheet").hidden = false;
  fit();
}

// Makes the words a little smaller until everything fits without scrolling.
// Only a very long note is left to scroll, inside the white part.
function fit() {
  const root = document.documentElement;
  $("note").classList.remove("long");
  for (let size = 21; size >= 15; size -= 0.5) {
    root.style.fontSize = `${size}px`;
    const room = parseFloat(getComputedStyle($("sheet")).paddingBottom);
    if ($("sheet").lastElementChild.getBoundingClientRect().bottom + room <= innerHeight) return;
  }
  root.style.fontSize = "17px";
  $("note").classList.add("long");
}

$("read").addEventListener("click", () => {
  speechSynthesis.cancel();
  const words = ["hello", "tag", "comfort", "next", "call", "headline", "ai"].map((id) => $(id).textContent).filter(Boolean);
  const speech = new SpeechSynthesisUtterance(words.join(" ... "));
  speech.rate = 0.9;
  speechSynthesis.speak(speech);
});

addEventListener("resize", () => $("sheet").hidden || fit());
Promise.all([loadNote(), document.fonts.ready]).then(([note]) => showNote(note));
