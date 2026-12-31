// Hace de Windows: responde a la interfaz lo que respondería la app, sin salir del navegador.
// Nada se guarda: al recargar, el demo empieza de cero.
import type { Candidate, Edits, GameState, Price, Snapshot } from "../src/api";
import { lang, t } from "../src/i18n";
import { FOUND, GAMES, HOURS, steamArt, WISHES } from "./juegos";

const DAY = 86_400_000;
const start = Date.now();
const RECENT = ["elden-ring", "botw", "san-andreas", "balatro", "wind-waker", "hades"];
const FAVORITES = ["hollow-knight", "melee", "botw", "outer-wilds", "mgs"];
const NEWEST = ["cyberpunk", "metroid-prime", "disco-elysium", "okami", "balatro"];

const position = (ids: string[], id: string) => (ids.includes(id) ? ids.indexOf(id) : null);
const state = Object.fromEntries(
  GAMES.map(({ id }): [string, GameState] => {
    const last = position(RECENT, id);
    const added = position(NEWEST, id);
    return [
      id,
      {
        favorite: FAVORITES.includes(id),
        playSeconds: (HOURS[id] ?? 0) * 3600,
        lastPlayed: last === null ? null : start - last * DAY - DAY / 8,
        added: added === null ? 0 : start - added * DAY,
      },
    ];
  }),
);
const originals = new Map([...GAMES, ...FOUND.map((f) => f.game)].map((g) => [g.id, g]));

const data: Snapshot = {
  libraryPath: "",
  platforms: {},
  games: GAMES,
  emulators: ["dolphin", "ryujinx", "duckstation", "pcsx2", "melonds"].map((id) => ({ id, problem: null })),
  state,
  banners: {},
  wishlist: WISHES,
  running: {},
  warnings: [],
  error: null,
};
let folders = [t("D:\\Juegos", "D:\\Games"), "D:\\ROMs"];

const listeners = new Set<number>();
const callbacks = new Map<number, (event: unknown) => void>();
let next = 1;
const changed = () => listeners.forEach((id) => callbacks.get(id)?.({ event: "changed", id, payload: null }));

const edit = (id: string, changes: object) => {
  data.games = data.games.map((g) => (g.id === id ? { ...g, ...changes } : g));
};
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const only = (what: string) => {
  throw `${what} ${t("en tu PC. Esto es el demo", "on your PC. This is the demo")}`;
};
/** En la app, los archivos llegan como bytes y la clave en una cabecera. */
const picture = (bytes: Uint8Array<ArrayBuffer>) => URL.createObjectURL(new Blob([bytes]));

// Precios y buscador de verdad: Steam no deja consultarlo desde otra web, CheapShark sí.
const SHOP = "https://www.cheapshark.com/api/1.0";
const ask = async (path: string) => {
  const answer = await fetch(`${SHOP}/${path}`);
  if (!answer.ok) throw answer.status;
  return answer.json();
};
const dollars = (amount: string) =>
  Number(amount).toLocaleString(lang, { style: "currency", currency: "USD" });

async function price(app: number): Promise<Price | null> {
  const [deal] = await ask(`deals?storeID=1&steamAppID=${app}`);
  if (!deal) return null;
  const discount = Math.round(Number(deal.savings));
  return { now: dollars(deal.salePrice), before: discount > 0 ? dollars(deal.normalPrice) : null, discount };
}

async function searchSteam(title: string): Promise<Candidate[]> {
  const games: { external: string; steamAppID: string | null }[] = await ask(
    `games?limit=20&title=${encodeURIComponent(title)}`,
  );
  const found = games.flatMap(({ external, steamAppID }): Candidate[] => {
    if (!steamAppID) return [];
    const { cover, hero } = steamArt(Number(steamAppID));
    return [{ title: external, source: "steam", steamApp: Number(steamAppID), meta: { cover, hero } }];
  });
  // Los que no tienen portada vertical no quedarían bien.
  const loads = await Promise.all(
    found.map(
      (c) =>
        new Promise<boolean>((done) => {
          const image = new Image();
          image.onload = () => done(true);
          image.onerror = () => done(false);
          image.src = c.meta.cover!;
        }),
    ),
  );
  return found.filter((_, i) => loads[i]);
}

type Args = any;
const commands: Record<string, (args: Args, options?: Args) => unknown> = {
  language: () => lang,
  set_language: ({ code }) => localStorage.setItem("idioma", code),
  snapshot: () => structuredClone(data),
  play: ({ id }) => {
    data.running = { [id]: Date.now() };
    state[id] = { ...state[id], lastPlayed: Date.now() };
  },
  stop: ({ id }) => {
    state[id].playSeconds += (Date.now() - data.running[id]) / 1000;
    data.running = {};
  },
  show_folder: () => only(t("La carpeta se abre", "The folder opens")),
  open_emulator: () => only(t("El emulador se abre", "The emulator opens")),
  set_favorite: ({ id, favorite }) => void (state[id].favorite = favorite),
  scan_games: async () => {
    await wait(1100);
    const games = FOUND.flatMap(({ game, place }, key) =>
      data.games.some((g) => g.id === game.id)
        ? []
        : [{ key, title: game.title, platform: game.platform, place, choices: [], doubt: null, broken: false }],
    );
    return { games, lonely: [], unknown: 0, folders, usual: [] };
  },
  new_games: () => [],
  missing_games: () => [],
  find_moved: () => ({}),
  relocate_game: () => only(t("Los juegos se buscan", "Games are looked up")),
  pick_moved: () => only(t("Los juegos se buscan", "Games are looked up")),
  add_folder: () => only(t("Las carpetas se eligen", "Folders are chosen")),
  remove_folder: ({ folder }) => void (folders = folders.filter((f) => f !== folder)),
  add_games: async ({ picks }) => {
    await wait(500);
    for (const [key] of picks as [number, number][]) {
      const { game } = FOUND[key];
      data.games = [...data.games, game];
      state[game.id] = { favorite: false, playSeconds: 0, lastPlayed: null, added: Date.now() };
    }
  },
  search_info: async ({ source, query }) => {
    await wait(300);
    if (source !== "steam") return [];
    const words = plain(query).split(" ").filter(Boolean);
    const known = KNOWN.filter((c) => words.every((w) => plain(c.title).includes(w)));
    const rest = await searchSteam(query).catch(() => []);
    return [...known, ...rest.filter((c) => !known.some((k) => plain(k.title) === plain(c.title)))];
  },
  choose_info: ({ id, candidate }) => edit(id, { ...(candidate as Candidate).meta, customInfo: true }),
  choose_cover: ({ id, image }) => edit(id, { cover: image }),
  choose_banner: ({ key, image }) => void (data.banners = { ...data.banners, [key]: image }),
  choose_cover_file: (bytes, { headers }) => edit(decodeURIComponent(headers.key), { cover: picture(bytes) }),
  choose_banner_file: (bytes, { headers }) =>
    void (data.banners = { ...data.banners, [decodeURIComponent(headers.key)]: picture(bytes) }),
  remove_game: ({ id }) => void (data.games = data.games.filter((g) => g.id !== id)),
  find_uninstaller: () => null,
  uninstall_game: () => only(t("Los juegos se desinstalan", "Games are uninstalled")),
  edit_info: ({ id, changes }: { id: string; changes: Edits }) =>
    edit(id, { ...changes, ...(changes.year === 0 && { year: null }), edited: true }),
  reset_edits: ({ id }) => edit(id, originals.get(id)!),
  reset_info: ({ id }) => edit(id, originals.get(id)!),
  reset_banner: ({ key }) => {
    const { [key]: _, ...rest } = data.banners;
    data.banners = rest;
  },
  add_wish: ({ candidate }) => {
    data.wishlist = [{ ...candidate, id: crypto.randomUUID(), added: Date.now() }, ...data.wishlist];
  },
  remove_wish: ({ id }) => void (data.wishlist = data.wishlist.filter((w) => w.id !== id)),
  wish_prices: async () => {
    const apps = data.wishlist.flatMap((w) => w.steamApp ?? []);
    const found = await Promise.all(apps.map((app) => price(app).catch(() => null)));
    return Object.fromEntries(apps.flatMap((app, i) => (found[i] ? [[app, found[i]]] : [])));
  },
  open_steam_page: ({ steamApp }) => void open(`https://store.steampowered.com/app/${steamApp}`, "_blank", "noopener"),
  toggle_fullscreen: () =>
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
  check_update: () => ({ version: null, preparing: false }),
  "plugin:event|listen": ({ handler }) => (listeners.add(handler), handler),
  "plugin:event|unlisten": ({ eventId }) => void listeners.delete(eventId),
};
const SILENT = /^(language|set_language|snapshot|scan_games|new_games|missing_games|find_moved|find_uninstaller|search_info|wish_prices|check_update|plugin:)/;

const plain = (text: string) =>
  text.normalize("NFD").replace(/[^\p{L}\p{N} ]/gu, "").toLowerCase();
/** Todo lo que conoce el demo, para que sus buscadores encuentren algo de verdad. */
const KNOWN: Candidate[] = [
  ...WISHES,
  ...[...originals.values()].map((g): Candidate => ({
    title: g.title,
    source: "steam",
    steamApp: null,
    meta: {
      year: g.year ?? undefined, developer: g.developer ?? undefined, description: g.description ?? undefined,
      genres: g.genres, cover: g.cover ?? undefined, hero: g.hero ?? undefined,
    },
  })),
].map(({ title, source, steamApp, meta }) => ({ title, source, steamApp, meta }));

Object.assign(window, {
  __TAURI_INTERNALS__: {
    invoke: async (command: string, args: Args = {}, options?: Args) => {
      const run = commands[command];
      if (!run) throw t("Esto solo funciona en la app", "This only works in the app");
      const result = await run(args, options);
      if (!SILENT.test(command)) changed();
      return result;
    },
    transformCallback: (callback: (event: unknown) => void) => {
      callbacks.set(next, callback);
      return next++;
    },
    convertFileSrc: (path: string) => path,
  },
  __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
});
