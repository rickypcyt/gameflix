import type { Game, GameState } from "./api";

/** Consolas de la misma casa, siempre juntas. Es el orden de partida, antes de saber qué se usa. */
const FAMILIES = [
  ["steam", "pc", "epic", "gog"],
  ["ps1", "ps2", "ps3", "psp", "psvita"],
  ["switch2", "switch", "wiiu", "wii", "gamecube", "n64", "snes", "nes", "3ds", "nds", "gba", "gbc", "gb"],
  ["xbox", "xbox360"],
  ["megadrive", "dreamcast"],
  ["arcade"],
  ["android"],
];
const DAY = 86_400_000;
const KEY = "orden";

/** Horas de juego; las viejas pesan menos: la mitad cada dos meses sin tocarlo. */
const usage = (state: GameState | undefined, now: number) =>
  state?.lastPlayed
    ? (state.playSeconds / 3600) * 0.5 ** (Math.max(0, now - state.lastPlayed) / (60 * DAY))
    : 0;

/** Solo adelanta lo que se usa claramente más: el doble y una hora. Así nada baila por poco. */
function settle<T>(items: T[], score: (item: T) => number) {
  const list = [...items];
  for (let i = 1; i < list.length; i++) {
    for (let j = i; j > 0 && score(list[j]) > 2 * score(list[j - 1]) + 1; j--) {
      [list[j - 1], list[j]] = [list[j], list[j - 1]];
    }
  }
  return list;
}

/** Orden nuevo de las plataformas, partiendo del anterior. */
export function rank(
  previous: string[],
  games: Pick<Game, "id" | "platform">[],
  state: Record<string, GameState>,
  now: number,
) {
  const hours: Record<string, number> = {};
  for (const g of games) hours[g.platform] = (hours[g.platform] ?? 0) + usage(state[g.id], now);
  const known = FAMILIES.flat();
  const others = Object.keys(hours).filter((id) => !known.includes(id)).sort();
  const place = (id: string) => (previous.includes(id) ? previous.indexOf(id) : previous.length);
  const families = [...FAMILIES.slice(0, -1), ...others.map((id) => [id]), ...FAMILIES.slice(-1)]
    .map((family) => [...family].sort((a, b) => place(a) - place(b)))
    .sort((a, b) => place(a[0]) - place(b[0]));
  const score = (id: string) => hours[id] ?? 0;
  return settle(families, (family) => family.reduce((sum, id) => sum + score(id), 0)).flatMap(
    (family) => settle(family, score),
  );
}

/** El orden guardado. Se revisa como mucho una vez por semana, para no mover las cosas de sitio. */
export function platformOrder(games: Game[], state: Record<string, GameState>): string[] {
  const now = Date.now();
  let saved: { at: number; ids: string[] } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    // Dañado: se empieza de nuevo.
  }
  if (saved && now - saved.at < 7 * DAY) return saved.ids;
  const ids = rank(saved?.ids ?? [], games, state, now);
  localStorage.setItem(KEY, JSON.stringify({ at: now, ids }));
  return ids;
}

/** Las que no están en el orden van al final. */
export function sortPlatforms(ids: string[], order = FAMILIES.flat()) {
  const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...ids].sort((a, b) => place(a) - place(b) || a.localeCompare(b));
}
