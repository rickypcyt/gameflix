import { lang, t } from "./i18n";

const PLATFORM_NAMES: Record<string, string> = {
  steam: "Steam",
  epic: "Epic Games",
  gog: "GOG",
  pc: "PC",
  ps1: "PlayStation",
  ps2: "PlayStation 2",
  ps3: "PlayStation 3",
  psp: "PSP",
  psvita: "PS Vita",
  nes: "NES",
  snes: "Super Nintendo",
  n64: "Nintendo 64",
  gamecube: "GameCube",
  wii: "Wii",
  wiiu: "Wii U",
  switch: "Nintendo Switch",
  gb: "Game Boy",
  gbc: "Game Boy Color",
  gba: "Game Boy Advance",
  nds: "Nintendo DS",
  "3ds": "Nintendo 3DS",
  megadrive: "Mega Drive",
  dreamcast: "Dreamcast",
  xbox: "Xbox",
  xbox360: "Xbox 360",
  arcade: "Arcade",
};

const EMULATOR_NAMES: Record<string, string> = {
  bluestacks: "BlueStacks",
  desmume: "DeSmuME",
  duckstation: "DuckStation",
  lime3ds: "Lime3DS",
  melonds: "melonDS",
  mgba: "mGBA",
  "visualboyadvance-m": "VisualBoyAdvance-M",
  pcsx2: "PCSX2",
  ppsspp: "PPSSPP",
  retroarch: "RetroArch",
  rpcs3: "RPCS3",
};

/** Emuladores con los que se abre el juego, sin repetir. */
export function emulators(launch: { emulator: string | null }[]) {
  const ids = [...new Set(launch.flatMap((l) => l.emulator ?? []))];
  return ids.map(emulatorName).join(", ");
}

export const emulatorName = (id: string) =>
  EMULATOR_NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);

/** Las plataformas de PC van primero; las demás, por nombre. */
const FIRST = ["steam", "pc", "epic", "gog"];

export function platformName(id: string, custom: Record<string, string>) {
  return custom[id] ?? PLATFORM_NAMES[id] ?? id.toUpperCase();
}

export function sortPlatforms(ids: string[], custom: Record<string, string>) {
  const rank = (id: string) => (FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length);
  return [...ids].sort(
    (a, b) =>
      rank(a) - rank(b) || platformName(a, custom).localeCompare(platformName(b, custom), lang),
  );
}

export function playTime(seconds: number) {
  if (seconds < 60) return t("Sin jugar", "Not played");
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${(minutes / 60).toLocaleString(lang, { maximumFractionDigits: 1 })} h`;
}

/** Cronómetro: 4:07, 1:04:07. */
export function clock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** Sin acentos ni mayúsculas, para que "pokemon" encuentre "Pokémon". */
export const searchable = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function hue(text: string) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
