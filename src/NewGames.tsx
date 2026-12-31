import type { Found } from "./api";
import { t } from "./i18n";

/** Identifica un juego encontrado entre una búsqueda y otra. */
export const foundId = (g: Found) => `${g.platform}:${g.title}:${g.place}`;

const SEEN = "juegos-vistos";
/** Juegos que ya han salido en la búsqueda: el usuario los conoce y no son noticia. */
export const seenGames = (): string[] => JSON.parse(localStorage.getItem(SEEN) ?? "[]");
const save = (ids: Iterable<string>) => localStorage.setItem(SEEN, JSON.stringify([...ids]));
export const markSeen = (games: Found[]) => save(new Set([...seenGames(), ...games.map(foundId)]));
/** Los añadidos se olvidan: si un día se borran y se reinstalan, vuelven a ser nuevos. */
export const forgetSeen = (games: Found[]) => {
  const added = new Set(games.map(foundId));
  save(seenGames().filter((id) => !added.has(id)));
};

/** Globo que sale del botón + cuando aparecen juegos nuevos en el PC. */
export function NewGames(props: { games: Found[]; onOpen: () => void; onClose: () => void }) {
  const { games, onOpen, onClose } = props;
  const names = games.slice(0, 3).map((g) => g.title);
  const rest = games.length - names.length;
  return (
    <div className="new-games" role="status">
      <button className="new-games-close" aria-label={t("Cerrar", "Close")} onClick={onClose}>
        ✕
      </button>
      <strong>
        {games.length === 1
          ? t("He encontrado un juego nuevo", "I found a new game")
          : t(`He encontrado ${games.length} juegos nuevos`, `I found ${games.length} new games`)}
      </strong>
      <ul>
        {names.map((name, i) => (
          <li key={i}>{name}</li>
        ))}
        {rest > 0 && <li className="more">{t(`y ${rest} más`, `and ${rest} more`)}</li>}
      </ul>
      <button className="btn primary" onClick={onOpen}>
        {games.length === 1 ? t("Verlo y añadirlo", "View and add it") : t("Verlos y añadirlos", "View and add them")}
      </button>
    </div>
  );
}
