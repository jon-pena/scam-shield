"use strict";

// Ollie the owl. Every <div class="owl" data-mood="..."> on the page shows him;
// setOwl(element, mood) changes how he feels: calm, look, happy, unsure, caring or alarm.
// The server also runs this file to draw him on picture answers (src/card.js).
const OWL_BODY = "M34 26C60 40 88 48 120 48S180 40 206 26C214 66 216 100 211 134C204 192 168 232 120 252C72 232 36 192 29 134C24 100 26 66 34 26Z";
const OWL_WING = "M38 112C6 126-6 168 6 212C20 206 24 200 28 192C32 200 38 202 44 200C54 180 56 146 38 112Z";
const INK = "#0d1540";

// wings: how far each wing is raised, in degrees (left, right)
const OWL_MOODS = {
  calm: { wings: [8, 8], eyes: owlEye(85, 106, 21) + owlEye(155, 106, 21) },
  look: { wings: [18, 18], eyes: owlEye(86, 117, 18) + owlEye(154, 117, 18) },
  happy: { wings: [14, 128], eyes: owlLine("M64 110Q82 86 100 110M140 110Q158 86 176 110") },
  unsure: { wings: [6, 62], eyes: owlEye(90, 106, 17) + owlEye(166, 106, 17) + owlLine("M58 62Q80 46 104 60M136 78L180 74") },
  caring: { wings: [58, 58], eyes: owlEye(88, 108, 21) + owlEye(152, 108, 21) + owlLine("M58 66Q74 52 94 54M182 66Q166 52 146 54", 8) },
  alarm: { wings: [118, 118], eyes: owlEye(82, 107, 13) + owlEye(158, 107, 13) + owlLine("M50 54L104 76M190 54L136 76", 11) },
};

function owlEye(x, y, r) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.38}" r="${r * 0.3}" fill="#fff"/>`;
}
function owlLine(d, width = 9) {
  return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width}" stroke-linecap="round"/>`;
}

let owlCount = 0;
function owlSvg(mood) {
  const { wings, eyes } = OWL_MOODS[mood];
  const clip = `owl-${++owlCount}`; // clip ids must be unique on the page
  const alarm = mood === "alarm";
  const wing = (angle, fill, flip = "") => `<g transform="${flip}rotate(${angle} 40 124)"><path class="wing" d="${OWL_WING}" fill="${fill}"/></g>`;
  return `<svg viewBox="-50 0 340 262" aria-hidden="true">
    <clipPath id="${clip}"><path d="${OWL_BODY}"/></clipPath>
    ${wing(wings[0], "#7d94ff")}${wing(wings[1], "#5f78f5", "translate(240 0) scale(-1 1) ")}
    <path d="${OWL_BODY}" fill="#8fa3ff"/>
    <g clip-path="url(#${clip})">
      <path d="M120 0h120v262H120z" fill="#7388f8"/>
      <ellipse cx="120" cy="206" rx="54" ry="58" fill="#dfe5ff"/>
      <path d="M90 184q9 11 18 0m3 0q9 11 18 0m3 0q9 11 18 0M100 204q9 11 18 0m4 0q9 11 18 0" fill="none" stroke="#8fa3ff" stroke-width="6" stroke-linecap="round"/>
    </g>
    <circle cx="82" cy="104" r="${alarm ? 42 : 39}" fill="#fff"/><circle cx="158" cy="104" r="${alarm ? 42 : 39}" fill="#fff"/>
    <g class="eyes">${eyes}</g>
    <path d="M104 134L120 126L136 134L120 ${alarm ? 168 : 158}Z" fill="#ffd23f" stroke="#ffd23f" stroke-width="5" stroke-linejoin="round"/>
    ${alarm ? '<path d="M110 144h20l-10 16z" fill="#c81e2b"/>' : ""}
  </svg>`;
}

function setOwl(el, mood) {
  el.dataset.mood = mood;
  el.innerHTML = owlSvg(mood);
}

if (typeof document !== "undefined") {
  document.querySelectorAll(".owl").forEach((el) => setOwl(el, el.dataset.mood));
}
