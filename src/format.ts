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
      rank(a) - rank(b) || platformName(a, custom).localeCompare(platformName(b, custom), "es"),
  );
}

export function playTime(seconds: number) {
  if (seconds < 60) return "Sin jugar";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${(minutes / 60).toLocaleString("es", { maximumFractionDigits: 1 })} h`;
}

/** Sin acentos ni mayúsculas, para que "pokemon" encuentre "Pokémon". */
export const searchable = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function hue(text: string) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
