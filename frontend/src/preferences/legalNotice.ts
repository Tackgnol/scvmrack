export function wasDismissed(key: string) {
  try {
    return localStorage.getItem(key) === 'dismissed';
  } catch {
    return false;
  }
}

export function recordDismissal(key: string) {
  try {
    localStorage.setItem(key, 'dismissed');
  } catch {
    // When storage is unavailable, the hook still remembers this visit.
  }
}
