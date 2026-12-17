export function isInvalidOptionalId(id: number | null): boolean {
  if (id === null) {
    return false;
  }
  return !Number.isSafeInteger(id) || id <= 0;
}
