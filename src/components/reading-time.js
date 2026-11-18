export function readingTime(ts, now = Date.now()) {
  if (!Number.isFinite(ts) || Math.abs(ts) > 8.64e15) return null;
  const date = new Date(ts);
  const seconds = Math.max(0, Math.floor((now - ts) / 1000));
  const age = ts > now + 5000 ? 'Time unverified' : seconds < 1 ? 'Just now' :
    seconds < 60 ? `${seconds}s ago` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ago` :
    seconds < 86400 ? `${Math.floor(seconds / 3600)}h ago` : `${Math.floor(seconds / 86400)}d ago`;
  return { age, local: date.toLocaleString(), iso: date.toISOString() };
}

export function publicReadingsUnavailable(hasReadings) {
  return hasReadings ? 'Could not refresh public readings. Showing the last known readings.' :
    'Public readings are temporarily unavailable.';
}
