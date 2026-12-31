import { useCallback, useEffect, useState } from "react";
import { addFolder, addGames, removeFolder, scanGames, type Found, type Scan } from "./api";
import { Modal } from "./components";
import { emulatorName, platformName } from "./format";
import { forgetSeen, foundId as id, markSeen } from "./NewGames";
import { sortPlatforms } from "./order";
import { t } from "./i18n";

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function ScanDialog(props: {
  names: Record<string, string>;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { names, onClose, onDone } = props;
  const [scan, setScan] = useState<Scan | null>(null);
  // Por ruta y no por fila: así se conserva al volver a buscar.
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [choice, setChoice] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const search = useCallback(() => {
    setBusy(true);
    setError(null);
    scanGames()
      .then(
        (found) => {
          setScan(found);
          markSeen(found.games);
        },
        (e) => setError(String(e)),
      )
      .finally(() => setBusy(false));
  }, []);
  useEffect(search, [search]);

  const fail = (e: unknown) => {
    setError(String(e));
    setBusy(false);
  };
  const pickFolder = () => {
    setBusy(true);
    addFolder().then((added) => (added ? search() : setBusy(false)), fail);
  };

  const isOff = (g: Found) => off[id(g)] ?? g.broken;
  const program = (g: Found) => choice[id(g)] ?? 0;

  const games = scan?.games ?? [];
  const chosen = games.filter((g) => !isOff(g));
  const platforms = sortPlatforms([...new Set(games.map((g) => g.platform))]);
  const count = (n: number) => `${n} ${n === 1 ? t("juego", "game") : t("juegos", "games")}`;

  const add = () => {
    setBusy(true);
    addGames(chosen.map((g) => [g.key, program(g)])).then(
      () => {
        forgetSeen(chosen);
        onDone(`${count(chosen.length)} ${t("en tu biblioteca. Buscando carátulas…", "in your library. Finding covers…")}`);
      },
      fail,
    );
  };

  return (
    <Modal label={t("Buscar mis juegos", "Find my games")} onClose={onClose}>
      <div className="scan" aria-busy={busy}>
        <h2>{t("Buscar mis juegos", "Find my games")}</h2>
        <p className="meta">
          {t("Se mira en Steam, Epic, GOG y en estas carpetas. No se mueve ni se borra nada.", "Looks in Steam, Epic, GOG and these folders. Nothing is moved or deleted.")}
        </p>
        <div className="scan-folders">
          {scan?.usual.map((folder) => (
            <span key={folder} className="scan-folder">
              {folder}
            </span>
          ))}
          {scan?.folders.map((folder) => (
            <span key={folder} className="scan-folder">
              {folder}
              <button
                title={t("No buscar aquí", "Don't search here")}
                aria-label={`${t("No buscar en", "Don't search in")} ${folder}`}
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  removeFolder(folder).then(search, fail);
                }}
              >
                ✕
              </button>
            </span>
          ))}
          <button className="btn" disabled={busy} onClick={pickFolder}>
            {t("Añadir carpeta", "Add folder")}
          </button>
        </div>

        {!scan ? (
          !error && <p>{t("Buscando…", "Searching…")}</p>
        ) : games.length === 0 ? (
          <p>
            {t(
              "No hay juegos nuevos. Si los guardas en otro sitio, añade esa carpeta.",
              "No new games. If you keep them somewhere else, add that folder.",
            )}
          </p>
        ) : (
          platforms.map((platform) => (
            <section key={platform}>
              <h3>{platformName(platform, names)}</h3>
              {games
                .filter((g) => g.platform === platform)
                .map((g) => (
                  <div key={g.key} className="scan-game">
                    <label>
                      <input
                        type="checkbox"
                        checked={!isOff(g)}
                        onChange={(e) => setOff((old) => ({ ...old, [id(g)]: !e.target.checked }))}
                      />
                      {g.title}
                      <small>{g.place}</small>
                      {g.doubt && <small className="doubt">{g.doubt}</small>}
                    </label>
                    {g.choices.length > 1 && (
                      <button
                        className="btn"
                        title={t("Cambiar el programa que lo abre", "Change the program that opens it")}
                        onClick={() =>
                          setChoice((old) => ({
                            ...old,
                            [id(g)]: (program(g) + 1) % g.choices.length,
                          }))
                        }
                      >
                        {fileName(g.choices[program(g)])} ⟳
                      </button>
                    )}
                  </div>
                ))}
            </section>
          ))
        )}

        {scan && (scan.lonely.length > 0 || scan.unknown > 0) && (
          <ul className="scan-notes">
            {scan.lonely.map((l) => (
              <li key={l.platform}>
                {count(l.count)} {t("de", "for")} {platformName(l.platform, names)}{" "}
                {t("sin emulador. Instala", "without an emulator. Install")}{" "}
                {l.emulators.map(emulatorName).join(t(" o ", " or "))} {t("y vuelve a buscar.", "and search again.")}
              </li>
            ))}
            {scan.unknown > 0 && (
              <li>
                {count(scan.unknown)}{" "}
                {t(
                  "en .chd de consola desconocida. Ponlos en una carpeta con su nombre, como «PS2».",
                  "in .chd from an unknown console. Put them in a folder with its name, like “PS2”.",
                )}
              </li>
            )}
          </ul>
        )}

        <div className="buttons edit-save">
          <button
            className="btn primary"
            disabled={busy || chosen.length === 0}
            onClick={add}
          >
            {busy && scan ? t("Un momento…", "One moment…") : `${t("Añadir", "Add")} ${count(chosen.length)}`}
          </button>
          {games.length > 1 && (
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                setOff(Object.fromEntries(games.map((g) => [id(g), chosen.length > 0])))
              }
            >
              {chosen.length > 0 ? t("Desmarcar todos", "Unselect all") : t("Marcar todos", "Select all")}
            </button>
          )}
          {error && <p className="problem">{error}</p>}
        </div>
      </div>
    </Modal>
  );
}
