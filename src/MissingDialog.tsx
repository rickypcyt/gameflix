import { useEffect, useState } from "react";
import { findMoved, pickMoved, relocateGame, removeGame, type Game, type Missing } from "./api";
import { Banner, Img, Modal } from "./components";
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

  const one = missing.length === 1 ? missing[0].game : null;
  const title = one
    ? `${t("No encuentro", "Can't find")} ${one.title}`
    : `${t("No encuentro", "Can't find")} ${missing.length} ${t("juegos", "games")}`;
  const found = missing.flatMap(({ id }) => (moved?.[id] ? [[id, moved[id]]] : []));
  const useAll = async () => {
    for (const [id, path] of found) await relocateGame(id, path);
  };
  return (
    <Modal
      label={title}
      style={{ width: "min(760px, 92vw)" }}
      onClose={onClose}
      footer={
        <>
          <button className="btn" disabled={busy} onClick={onClose}>
            {t("Ahora no", "Not now")}
          </button>
          <span className="space" />
          {found.length > 1 && (
            <button className="btn primary" disabled={busy} onClick={() => run(useAll)}>
              {t(`Usar las ${found.length} ubicaciones nuevas`, `Use the ${found.length} new locations`)}
            </button>
          )}
        </>
      }
    >
      {one && (one.hero || one.cover) && (
        <div className="sheet-banner missing-banner">
          <Banner game={one} />
        </div>
      )}
      <div className="missing" aria-busy={busy}>
        <header>
          <h2>{title}</h2>
          <p>
            {t(
              "¿Lo has borrado o lo has cambiado de sitio?",
              "Did you delete it or move it somewhere else?",
            )}
          </p>
        </header>
        {error && <p className="problem">{error}</p>}
        {missing.map((m) => (
          <Lost
            key={m.id}
            {...m}
            alone={one !== null}
            searching={!moved}
            found={moved?.[m.id]}
            busy={busy}
            run={run}
          />
        ))}
      </div>
    </Modal>
  );
}

function Lost(props: Missing & {
  game: Game;
  /** Es el único que falta: su nombre ya está en el título. */
  alone: boolean;
  searching: boolean;
  found: string | undefined;
  busy: boolean;
  run: (action: () => unknown) => void;
}) {
  const { id, place, game, alone, searching, found, busy, run } = props;
  return (
    <section className="lost">
      <div className="lost-cover">
        <span>{game.title}</span>
        <Img className="lost-image" src={game.cover} />
      </div>
      <div className="lost-body">
        {!alone && <h3>{game.title}</h3>}
        {place ? (
          <dl>
            <dt>{t("Antes", "Before")}</dt>
            <dd className="gone">{place}</dd>
            <dt>{t("Ahora", "Now")}</dt>
            {found ? (
              <dd className="found">{found}</dd>
            ) : (
              <dd className={searching ? "searching" : undefined}>
                {searching
                  ? t("Buscándolo en tus carpetas…", "Looking in your folders…")
                  : t("No está en tus carpetas de juegos", "Not in your game folders")}
              </dd>
            )}
          </dl>
        ) : (
          <p>{t("Ya no está instalado en Steam.", "It is no longer installed on Steam.")}</p>
        )}
        <div className="buttons">
          {found && (
            <button key="use" className="btn primary" disabled={busy} onClick={() => run(() => relocateGame(id, found))}>
              {t("Usar la nueva", "Use the new one")}
            </button>
          )}
          {place && (
            <button
              key="pick"
              className={found ? "btn" : "btn primary"}
              disabled={busy}
              onClick={() => run(() => pickMoved(id))}
            >
              {found ? t("Está en otro sitio…", "It's somewhere else…") : t("Lo he movido…", "I moved it…")}
            </button>
          )}
          <button
            key="gone"
            className="btn"
            disabled={busy}
            title={t("Lo quita de Gameflix. Tu tiempo jugado se conserva", "Removes it from Gameflix. Your play time is kept")}
            onClick={() => run(() => removeGame(id, true))}
          >
            {t("Lo he borrado", "I deleted it")}
          </button>
          <button
            key="keep"
            className="link"
            disabled={busy}
            title={t("Se queda en Gameflix tal como está", "It stays in Gameflix as it is")}
            onClick={() => run(() => saveKept([...keptMissing(), id]))}
          >
            {t("No volver a preguntar", "Don't ask again")}
          </button>
        </div>
      </div>
    </section>
  );
}
