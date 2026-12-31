import { useEffect, useState } from "react";
import { findMoved, pickMoved, relocateGame, removeGame, type Game, type Missing } from "./api";
import { Modal } from "./components";
import { t } from "./i18n";

const KEPT = "sin-preguntar";
/** Juegos que faltan y por los que el usuario no quiere que se le pregunte más. */
export const keptMissing = (): string[] => JSON.parse(localStorage.getItem(KEPT) ?? "[]");
export const saveKept = (ids: string[]) => localStorage.setItem(KEPT, JSON.stringify(ids));

/** Pregunta qué ha pasado con los juegos que ya no están en su sitio. */
export function MissingDialog(props: {
  missing: (Missing & { game: Game })[];
  /** Algo ha cambiado: hay que volver a mirar cuáles faltan. */
  onChange: () => Promise<void>;
  onClose: () => void;
}) {
  const { missing, onChange, onClose } = props;
  const [moved, setMoved] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ids = missing.map((m) => m.id).join();
  useEffect(() => {
    let current = true;
    findMoved().then(
      (found) => current && setMoved(found),
      (e) => {
        if (!current) return;
        setMoved({});
        setError(String(e));
      },
    );
    return () => void (current = false);
  }, [ids]);

  const run = async (action: () => unknown) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChange();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const title =
    missing.length === 1
      ? `${t("No encuentro", "Can't find")} ${missing[0].game.title}`
      : `${t("No encuentro", "Can't find")} ${missing.length} ${t("juegos", "games")}`;
  return (
    <Modal label={title} style={{ width: "min(720px, 92vw)" }} onClose={onClose}>
      <div className="missing" aria-busy={busy}>
        <h2>{title}</h2>
        <p className="meta">
          {t(
            "¿Lo has borrado o lo has cambiado de sitio? Tu tiempo jugado se conserva.",
            "Did you delete it or move it somewhere else? Your play time is kept.",
          )}
        </p>
        {missing.map(({ id, place, game }) => {
          const found = moved?.[id];
          return (
            <section key={id}>
              <h3>{game.title}</h3>
              <small>
                {place ? `${t("Estaba en", "It was in")} ${place}` : t("Ya no está instalado en Steam", "No longer installed on Steam")}
              </small>
              {place && !moved && <small>{t("Buscando si se ha movido…", "Checking whether it moved…")}</small>}
              {found && (
                <small className="found">
                  {t("Lo he encontrado en", "Found it in")} {found}
                </small>
              )}
              <div className="buttons">
                {found && (
                  <button className="btn primary" disabled={busy} onClick={() => run(() => relocateGame(id, found))}>
                    {t("Usar esta ubicación", "Use this location")}
                  </button>
                )}
                {place && (
                  <button className="btn" disabled={busy} onClick={() => run(() => pickMoved(id))}>
                    {t("Lo he movido…", "I moved it…")}
                  </button>
                )}
                <button className="btn" disabled={busy} onClick={() => run(() => removeGame(id))}>
                  {t("Lo he borrado", "I deleted it")}
                </button>
                <button
                  className="btn"
                  disabled={busy}
                  title={t("Se queda en Gameflix y no se vuelve a preguntar", "It stays in Gameflix and you won't be asked again")}
                  onClick={() => run(() => saveKept([...keptMissing(), id]))}
                >
                  {t("Dejarlo así", "Leave it")}
                </button>
              </div>
            </section>
          );
        })}
        {error && <p className="problem">{error}</p>}
      </div>
    </Modal>
  );
}
