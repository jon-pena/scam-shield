// Holds Ollie's notes for a few minutes, so the page a shortcut opens can show them.
// Kept in memory only: words, never screenshots. A long random id means nobody can guess
// or make up a note, so a scammer can't build a page here that says something is safe.
import { randomBytes } from "node:crypto";

export function createNotes({ ttl = 15 * 60_000, max = 500, now = () => Date.now() } = {}) {
  const notes = new Map(); // oldest first
  const prune = () => {
    for (const [id, note] of notes) {
      if (notes.size <= max && now() - note.at < ttl) break;
      notes.delete(id);
    }
  };
  return {
    add(words) {
      const id = randomBytes(16).toString("base64url");
      notes.set(id, { words, at: now() });
      prune();
      return id;
    },
    get(id) {
      prune();
      return notes.get(id)?.words;
    },
  };
}
