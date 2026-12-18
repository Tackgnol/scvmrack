export function isObrCardView(
  search = window.location.search,
  pathname = window.location.pathname,
): boolean {
  return (
    new URLSearchParams(search).get("view") === "card" ||
    pathname.endsWith("/obr-card") ||
    pathname.endsWith("/obr-card.html")
  );
}

export function isObrEnemyView(
  search = window.location.search,
  pathname = window.location.pathname,
): boolean {
  return (
    new URLSearchParams(search).get("view") === "enemy" ||
    pathname.endsWith("/obr-enemy") ||
    pathname.endsWith("/obr-enemy.html")
  );
}
