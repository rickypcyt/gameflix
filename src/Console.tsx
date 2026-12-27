import type { CSSProperties, ReactNode } from "react";
import { imageUrl } from "./api";
import { hue } from "./format";
import { LOGOS } from "./logos";

/** Dibujos propios y esquemáticos de cada máquina, para el fondo de su panel. */
const pad = (
  <>
    <path d="M17 14h30c8 0 12 9 13 20 1 9-7 12-12 5l-4-6H20l-4 6c-5 7-13 4-12-5 1-11 5-20 13-20Z" />
    <path d="M19 19v10M14 24h10" />
    <circle className="fill" cx="46" cy="19" r="2.2" />
    <circle className="fill" cx="46" cy="29" r="2.2" />
    <circle className="fill" cx="41" cy="24" r="2.2" />
    <circle className="fill" cx="51" cy="24" r="2.2" />
  </>
);
const clamshell = (
  <>
    <rect x="13" y="3" width="38" height="20" rx="3" />
    <rect className="fill" x="20" y="7" width="24" height="12" rx="1" />
    <rect x="13" y="25" width="38" height="20" rx="3" />
    <rect className="fill" x="23" y="29" width="18" height="12" rx="1" />
    <path d="M18 32v6M15 35h6" />
    <circle className="fill" cx="46" cy="35" r="2.4" />
  </>
);
const handheld = (
  <>
    <rect x="18" y="2" width="28" height="44" rx="4" />
    <rect className="fill" x="23" y="7" width="18" height="15" rx="1" />
    <path d="M26 28v8M22 32h8" />
    <circle className="fill" cx="40" cy="29" r="2.4" />
    <circle className="fill" cx="35" cy="34" r="2.4" />
  </>
);
const brick = (
  <>
    <rect x="4" y="13" width="56" height="23" rx="3" />
    <path d="M15 19v11M9.5 24.5h11M27 28h4M35 28h4" />
    <circle className="fill" cx="45" cy="26" r="3" />
    <circle className="fill" cx="53" cy="26" r="3" />
  </>
);
const wide = (
  <>
    <rect x="4" y="9" width="56" height="30" rx="8" />
    <rect className="fill" x="17" y="13" width="30" height="22" rx="2" />
    <path d="M10.500 20v8M7 24h7" />
    <circle className="fill" cx="53" cy="24" r="2.8" />
  </>
);
const DRAWINGS: Record<string, ReactNode> = {
  pad,
  clamshell,
  handheld,
  brick,
  wide,
  cube: (
    <>
      <path d="M32 3 52 13v22L32 45 12 35V13Z" />
      <path className="fill" d="M32 3 52 13 32 23 12 13Z" />
      <path d="M32 23v22" />
    </>
  ),
  remote: (
    <>
      <rect x="18" y="2" width="15" height="44" rx="4" />
      <path d="M25.500 7v8M21.500 11h8" />
      <circle className="fill" cx="25.500" cy="21" r="3" />
      <path d="M23 29h5M23 34h5M37 25c6 0 9 3 9 8v6" />
      <rect className="fill" x="41" y="30" width="10" height="15" rx="5" />
    </>
  ),
  joycons: (
    <>
      <path d="M16 8h32v32H16Z" />
      <path className="fill" d="M16 8h-3a9 9 0 0 0-9 9v14a9 9 0 0 0 9 9h3ZM48 8h3a9 9 0 0 1 9 9v14a9 9 0 0 1-9 9h-3Z" />
      <circle className="hole" cx="10" cy="18" r="2.500" />
      <circle className="hole" cx="54" cy="29" r="2.500" />
    </>
  ),
  monitor: (
    <>
      <rect x="8" y="4" width="48" height="29" rx="3" />
      <path className="fill" d="m27 12 12 6.500L27 25Z" />
      <path d="M32 33v7M20 43h24" />
    </>
  ),
  steam: (
    <>
      <path d="M10 26h36v10a8 8 0 0 1-8 8H18a8 8 0 0 1-8-8ZM46 29h4a5 5 0 0 1 0 11h-5" />
      <path d="M19 20c-4-5 4-7 0-14M28 20c-4-5 4-7 0-14M37 20c-4-5 4-7 0-14" />
    </>
  ),
  phone: (
    <>
      <rect x="20" y="2" width="24" height="44" rx="5" />
      <path className="fill" d="m28 16 11 7-11 7Z" />
      <path d="M29 41h6" />
    </>
  ),
  arcade: (
    <>
      <circle className="fill" cx="26" cy="9" r="7" />
      <path d="M26 16v16M8 32h48v12H8Z" />
      <circle className="fill" cx="46" cy="27" r="4" />
    </>
  ),
};

/** Dibujo, colores y motivo de fondo. */
const THEMES: Record<string, [drawing: string, from: string, to: string, pattern?: string]> = {
  steam: ["steam", "#2a7fb8", "#16324f", "rings"],
  pc: ["monitor", "#7a4be0", "#1f2c7a", "grid"],
  epic: ["pad", "#7d828c", "#2b2d33", "lines"],
  gog: ["pad", "#a04be0", "#3b1a5e", "rings"],
  ps1: ["pad", "#8b93a5", "#3a4152", "shapes"],
  ps2: ["pad", "#2f55d4", "#0d1440", "lines"],
  ps3: ["pad", "#5a6172", "#15171d", "waves"],
  psp: ["wide", "#59657a", "#171b24", "waves"],
  psvita: ["wide", "#2f7de0", "#12264d", "waves"],
  nes: ["brick", "#c93a3a", "#4a4a50", "lines"],
  snes: ["brick", "#8067c9", "#3c3a55", "dots"],
  n64: ["pad", "#2f9e5b", "#23408f", "cubes"],
  gamecube: ["cube", "#6b58d6", "#2a2068", "cubes"],
  wii: ["remote", "#4cc3e8", "#5b7384", "waves"],
  wiiu: ["wide", "#1fa3cf", "#14435c", "waves"],
  switch: ["joycons", "#e0313a", "#1297b8", "dots"],
  gb: ["handheld", "#8fa33a", "#35462a", "grid"],
  gbc: ["handheld", "#8a3fc4", "#2b6a8f", "grid"],
  gba: ["wide", "#5a4bd1", "#251c66", "grid"],
  nds: ["clamshell", "#6f9fc4", "#2d4257", "grid"],
  "3ds": ["clamshell", "#d8343f", "#4a1626", "rings"],
  megadrive: ["pad", "#2b5fc0", "#16171c", "lines"],
  dreamcast: ["pad", "#e87a2a", "#5c3a2a", "rings"],
  xbox: ["pad", "#3fa33a", "#143d17", "rings"],
  xbox360: ["pad", "#7dbb3a", "#33512a", "rings"],
  arcade: ["arcade", "#e0338f", "#4b1a80", "grid"],
  android: ["phone", "#35b56a", "#12503a", "dots"],
};

function theme(platform: string) {
  const h = hue(platform);
  return THEMES[platform] ?? (["pad", `hsl(${h} 50% 50%)`, `hsl(${h + 40} 45% 22%)`, "dots"] as const);
}

export function themeStyle(platform: string) {
  const [, from, to] = theme(platform);
  return { "--from": from, "--to": to } as CSSProperties;
}

function Drawing({ platform }: { platform: string }) {
  return (
    <svg className="console" viewBox="0 0 64 48" aria-hidden="true">
      {DRAWINGS[theme(platform)[0]]}
    </svg>
  );
}

/** Logotipo de la plataforma o, si no se tiene, el dibujo. */
export function ConsoleIcon({ platform }: { platform: string }) {
  const logo = LOGOS[platform];
  if (!logo) return <Drawing platform={platform} />;
  return (
    <svg className="console" viewBox={logo.viewBox} aria-hidden="true">
      <path className="fill" d={logo.path} />
    </svg>
  );
}

/** Fondo del panel: la imagen elegida o, sin ella, color, motivo y la máquina en grande. */
export function ConsoleArt({ platform, banner }: { platform: string; banner?: string }) {
  if (banner) {
    return (
      <div className="console-art custom" aria-hidden="true">
        <img src={imageUrl(banner)} alt="" draggable={false} />
      </div>
    );
  }
  return (
    <div className="console-art" data-pattern={theme(platform)[3]} aria-hidden="true">
      <Drawing platform={platform} />
    </div>
  );
}
