export type Lang = "es" | "en";

/** Idioma de la interfaz. Se fija antes de cargar la app y, para cambiarlo, se recarga. */
export let lang: Lang = "es";

export function setLang(value: Lang) {
  lang = value;
  document.documentElement.lang = value;
}

/** El texto en el idioma elegido. */
export const t = (es: string, en: string) => (lang === "en" ? en : es);

/** Los datos guardados pueden estar en cualquiera de los dos idiomas. */
const GENRES: [string, string][] = [
  ["Acción", "Action"],
  ["Ajedrez", "Chess"],
  ["Arcade", "Arcade"],
  ["Aventura", "Adventure"],
  ["Carreras", "Racing"],
  ["Cartas", "Card Game"],
  ["Conducción", "Driving"],
  ["Construcción", "Building"],
  ["Deportes", "Sports"],
  ["Disparos", "Shooter"],
  ["Estrategia", "Strategy"],
  ["Exploración", "Exploration"],
  ["Fiesta", "Party"],
  ["Lucha", "Fighting"],
  ["Multijugador masivo", "Massively Multiplayer"],
  ["Mundo abierto", "Open World"],
  ["Música", "Music"],
  ["Plataformas", "Platformer"],
  ["Puzle", "Puzzle"],
  ["Rol", "RPG"],
  ["Sigilo", "Stealth"],
  ["Simuladores", "Simulation"],
  ["Supervivencia", "Survival"],
  ["Terror", "Horror"],
];
const translated = new Map(
  GENRES.flatMap(([es, en]) => [
    [es, { es, en }],
    [en, { es, en }],
  ]),
);

export const genreName = (genre: string) => translated.get(genre)?.[lang] ?? genre;
