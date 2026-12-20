// Simple in-memory limits so a public link can't run up the Claude bill.
// Resets when the server restarts, which is fine for a prototype.
export function createLimiter({ perIpPerHour = 30, perDay = 300, now = () => Date.now() } = {}) {
  const ipHits = new Map();
  let day = { start: now(), count: 0 };
  return function allow(ip) {
    const t = now();
    if (t - day.start >= 24 * 3600_000) day = { start: t, count: 0 };
    const recent = (ipHits.get(ip) || []).filter((ts) => t - ts < 3600_000);
    if (recent.length >= perIpPerHour || day.count >= perDay) {
      ipHits.set(ip, recent);
      return false;
    }
    recent.push(t);
    ipHits.set(ip, recent);
    day.count += 1;
    return true;
  };
}
