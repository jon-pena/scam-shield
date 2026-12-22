"use strict";

// The "Read this out loud" button. iPhones need some care here: Safari can drop speech that starts
// right after cancel(), and can stop in the middle if nothing on the page still holds the speech.
function setUpReader(button, getParts) {
  if (!("speechSynthesis" in window)) return void button.remove();
  const label = button.lastChild; // the words after the icon
  const idle = label.textContent;
  let speeches = []; // held here until reading ends
  let timer;

  const finish = (text = idle) => {
    clearTimeout(timer);
    speeches = [];
    label.textContent = text;
  };

  button.addEventListener("click", () => {
    if (speeches.length) {
      finish();
      speechSynthesis.cancel();
      return;
    }
    // Asks the iPhone to play this like music, so silent mode is less likely to mute it.
    try { navigator.audioSession.type = "playback"; } catch { /* older phones */ }
    speeches = getParts().filter((part) => part.trim()).map((part) => {
      const speech = new SpeechSynthesisUtterance(part);
      speech.lang = "en-US";
      speech.rate = 0.9;
      return speech;
    });
    if (!speeches.length) return;
    const mine = speeches;
    const isMine = () => speeches === mine;
    mine[0].onstart = () => isMine() && clearTimeout(timer);
    mine.at(-1).onend = () => isMine() && finish();
    for (const speech of mine) speech.onerror = () => isMine() && finish("No sound. Tap to try again");
    label.textContent = "Stop reading";
    timer = setTimeout(() => {
      if (!isMine()) return;
      finish("No sound. Tap to try again");
      speechSynthesis.cancel();
    }, 4000);
    speechSynthesis.resume();
    for (const speech of mine) speechSynthesis.speak(speech);
  });

  addEventListener("pagehide", () => speechSynthesis.cancel());
}
