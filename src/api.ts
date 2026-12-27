import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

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

export interface Snapshot {
  libraryPath: string;
  platforms: Record<string, string>;
  games: Game[];
  emulators: Emulator[];
  state: Record<string, GameState>;
  /** Banners elegidos a mano, por juego o por `platform:<id>`. */
  banners: Record<string, string>;
  running: string[];
  warnings: string[];
  error: string | null;
}

export const getSnapshot = () => invoke<Snapshot>("snapshot");
export const play = (id: string, option: number) => invoke<void>("play", { id, option });
export const stop = (id: string) => invoke<void>("stop", { id });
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
export const chooseBannerFile = async (key: string, file: File) =>
  invoke<void>("choose_banner_file", new Uint8Array(await file.arrayBuffer()), {
    headers: { key: encodeURIComponent(key) },
  });
export const resetBanner = (key: string) => invoke<void>("reset_banner", { key });
export const resetInfo = (id: string) => invoke<void>("reset_info", { id });
export const toggleFullscreen = () => invoke<void>("toggle_fullscreen");
export const checkUpdate = () => invoke<string | null>("check_update");
export const installUpdate = () => invoke<void>("install_update");
export const onChanged = (callback: () => void) => listen("changed", callback);

export const imageUrl = (path: string) =>
  path.startsWith("https://") ? path : convertFileSrc(path);
