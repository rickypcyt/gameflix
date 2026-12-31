import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { genreName, type Lang } from "./i18n";

export interface LaunchOption {
  label: string;
  emulator: string | null;
  problem: string | null;
}

export interface Game {
  id: string;
  title: string;
  platform: string;
  year: number | null;
  developer: string | null;
  description: string | null;
  genres: string[];
  tags: string[];
  cover: string | null;
  hero: string | null;
  logo: string | null;
  screenshots: string[];
  launch: LaunchOption[];
  /** Parejas de tecla y acción. */
  controls: [string, string][];
  customInfo: boolean;
  /** Tiene textos escritos a mano. */
  edited: boolean;
}

/** Solo lo que cambia. Vacío, o año 0, es «sin dato». */
export interface Edits {
  title?: string;
  year?: number;
  developer?: string;
  description?: string;
  genres?: string[];
}

export interface Emulator {
  id: string;
  problem: string | null;
}

export type Source = "steam" | "microsoft" | "nintendo" | "libretro" | "wikipedia";

export interface Candidate {
  title: string;
  source: Source;
  steamApp: number | null;
  meta: {
    year?: number;
    developer?: string;
    description?: string;
    genres?: string[];
    cover?: string;
    hero?: string;
    screenshots?: string[];
  };
}

export interface GameState {
  favorite: boolean;
  playSeconds: number;
  lastPlayed: number | null;
  /** Cuándo apareció en la biblioteca; 0 si fue antes de que se anotara. */
  added: number | null;
}

/** Juego de la lista de deseos. */
export interface Wish extends Candidate {
  id: string;
  added: number;
}

/** Precio de hoy en Steam. */
export interface Price {
  now: string;
  before: string | null;
  discount: number;
}

export interface Snapshot {
  libraryPath: string;
  platforms: Record<string, string>;
  games: Game[];
  emulators: Emulator[];
  state: Record<string, GameState>;
  /** Banners elegidos a mano, por juego. */
  banners: Record<string, string>;
  wishlist: Wish[];
  /** Juegos abiertos y cuándo empezaron. */
  running: Record<string, number>;
  warnings: string[];
  error: string | null;
}

/** Juego encontrado que aún no está en la biblioteca. */
export interface Found {
  key: number;
  title: string;
  platform: string;
  place: string;
  /** Programas que podrían abrirlo, el más probable primero. */
  choices: string[];
  doubt: string | null;
  broken: boolean;
}

export interface Scan {
  games: Found[];
  /** ROMs sin un emulador que las abra. */
  lonely: { platform: string; count: number; emulators: string[] }[];
  unknown: number;
  folders: string[];
  usual: string[];
}

export const scanGames = () => invoke<Scan>("scan_games");
/** Los que se pueden añadir ya, sin los que el usuario eliminó. */
export const newGames = () => invoke<Found[]>("new_games");
export const addFolder = () => invoke<boolean>("add_folder");
export const removeFolder = (folder: string) => invoke<void>("remove_folder", { folder });
/** Parejas de `key` y posición en `choices`. */
export const addGames = (picks: [number, number][]) => invoke<void>("add_games", { picks });
/** Juego borrado o movido. `place` es dónde estaba; nada si es de Steam. */
export interface Missing {
  id: string;
  place: string | null;
}
export const missingGames = () => invoke<Missing[]>("missing_games");
/** Ubicación nueva, por juego, de los que se han encontrado en otro sitio. */
export const findMoved = () => invoke<Record<string, string>>("find_moved");
export const relocateGame = (id: string, path: string) => invoke<void>("relocate_game", { id, path });
/** Abre el selector de archivos. Devuelve si se eligió algo. */
export const pickMoved = (id: string) => invoke<boolean>("pick_moved", { id });
export const getLanguage = () => invoke<Lang>("language");
export const setLanguage = (code: Lang) => invoke<void>("set_language", { code });
const inLanguage = <T extends { genres?: string[] }>(info: T): T =>
  info.genres ? { ...info, genres: [...new Set(info.genres.map(genreName))] } : info;
export async function getSnapshot(): Promise<Snapshot> {
  const data = await invoke<Snapshot>("snapshot");
  return {
    ...data,
    games: data.games.map(inLanguage),
    wishlist: data.wishlist.map((w) => ({ ...w, meta: inLanguage(w.meta) })),
  };
}
export const play = (id: string, option: number) => invoke<void>("play", { id, option });
export const stop = (id: string) => invoke<void>("stop", { id });
export const showFolder = (id: string, option: number) =>
  invoke<void>("show_folder", { id, option });
export const openEmulator = (id: string) => invoke<void>("open_emulator", { id });
export const setFavorite = (id: string, favorite: boolean) =>
  invoke<void>("set_favorite", { id, favorite });
export const searchInfo = (source: Source, query: string, platform: string) =>
  invoke<Candidate[]>("search_info", { source, query, platform });
export const chooseInfo = (id: string, candidate: Candidate) =>
  invoke<void>("choose_info", { id, candidate });
export const chooseCover = (id: string, image: string) =>
  invoke<void>("choose_cover", { id, image });
export const chooseBanner = (key: string, image: string) =>
  invoke<void>("choose_banner", { key, image });
const sendImage = async (command: string, key: string, file: File) =>
  invoke<void>(command, new Uint8Array(await file.arrayBuffer()), {
    headers: { key: encodeURIComponent(key) },
  });
export const chooseCoverFile = (id: string, file: File) => sendImage("choose_cover_file", id, file);
export const chooseBannerFile = (key: string, file: File) =>
  sendImage("choose_banner_file", key, file);
export const editInfo = (id: string, changes: Edits) => invoke<void>("edit_info", { id, changes });
/** Lo quita de la biblioteca, no del PC. `gone`: ya no está en el PC. */
export const removeGame = (id: string, gone = false) => invoke<void>("remove_game", { id, gone });
/** `place` es el archivo que se abre; nada si lo desinstala Steam. */
export interface Uninstaller {
  name: string | null;
  place: string | null;
}
export const findUninstaller = (id: string) => invoke<Uninstaller | null>("find_uninstaller", { id });
export const uninstallGame = (id: string) => invoke<void>("uninstall_game", { id });
export const resetEdits = (id: string) => invoke<void>("reset_edits", { id });
export const resetBanner = (key: string) => invoke<void>("reset_banner", { key });
export const resetInfo = (id: string) => invoke<void>("reset_info", { id });
export const addWish = (candidate: Candidate) => invoke<void>("add_wish", { candidate });
export const removeWish = (id: string) => invoke<void>("remove_wish", { id });
/** Por número de aplicación de Steam. */
export const wishPrices = () => invoke<Record<number, Price>>("wish_prices");
export const openSteamPage = (steamApp: number) => invoke<void>("open_steam_page", { steamApp });
export const toggleFullscreen = () => invoke<void>("toggle_fullscreen");
/** `preparing`: se está compilando otra, así que conviene esperar a que salga. */
export const checkUpdate = () =>
  invoke<{ version: string | null; preparing: boolean }>("check_update");
export const installUpdate = () => invoke<void>("install_update");
export const onChanged = (callback: () => void) => listen("changed", callback);

export const imageUrl = (path: string) =>
  path.startsWith("https://") ? path : convertFileSrc(path);
