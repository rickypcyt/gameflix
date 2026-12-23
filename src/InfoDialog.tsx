import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  chooseCover,
  chooseInfo,
  resetInfo,
  searchInfo,
  type Candidate,
  type Game,
  type Source,
} from "./api";
import { Modal } from "./components";

const SOURCES: { id: Source; name: string }[] = [
  { id: "steam", name: "Steam" },
  { id: "microsoft", name: "Microsoft Store" },
  { id: "nintendo", name: "Nintendo" },
  { id: "libretro", name: "Libretro" },
  { id: "wikipedia", name: "Wikipedia" },
];

type Results = Partial<Record<Source, Candidate[] | string>>;

export function InfoDialog(props: {
  game: Game;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { game, onClose, onDone } = props;
  const [query, setQuery] = useState(game.title);
  const [results, setResults] = useState<Results>({});
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const search = useCallback(
    (text: string) => {
      const turn = ++latest.current;
      setResults({});
      // Cada fuente aparece en cuanto responde, sin esperar a las demás.
      for (const { id } of SOURCES) {
        searchInfo(id, text, game.platform)
          .catch(String)
          .then((found) => {
            if (turn === latest.current) setResults((r) => ({ ...r, [id]: found }));
          });
      }
    },
    [game.platform],
  );

  useEffect(() => search(game.title), [search, game.title]);

  const save = (action: Promise<void>, message: string) => {
    setBusy(true);
    setError(null);
    action.then(
      () => onDone(message),
      (e) => {
        setBusy(false);
        setError(String(e));
      },
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    search(query);
  };

  const pending = SOURCES.filter((s) => results[s.id] === undefined);
  const found = SOURCES.flatMap((s) => {
    const list = results[s.id];
    return Array.isArray(list) ? list.filter((c) => c.meta.cover) : [];
  });
  const failed = SOURCES.filter((s) => typeof results[s.id] === "string");

  return (
    <Modal label={`Buscar información de ${game.title}`} onClose={onClose}>
      <div className="info">
        <h2>Buscar carátula e información</h2>
        <form onSubmit={submit}>
          <input
            type="search"
            aria-label="Nombre del juego"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn primary" disabled={!query.trim()}>
            Buscar
          </button>
        </form>
        {error && <p className="problem">{error}</p>}
        <p className="meta" role="status">
          {pending.length > 0
            ? `Buscando en ${pending.map((s) => s.name).join(", ")}…`
            : found.length > 0
              ? "Elige el juego correcto. Se guardan su carátula y sus datos."
              : "No hay resultados. Prueba con el título en inglés o usa tu propia imagen."}
          {failed.map((s) => ` ${s.name}: ${results[s.id]}.`)}
        </p>
        <div className="candidates">
          {found.map((c, i) => (
            <button
              key={c.source + i}
              className="candidate"
              disabled={busy}
              onClick={() => save(chooseInfo(game.id, c), "Carátula e información guardadas")}
            >
              <img src={c.meta.cover} alt="" loading="lazy" />
              <strong>{c.title}</strong>
              <small>
                {[SOURCES.find((s) => s.id === c.source)?.name, c.meta.year]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(chooseCover(game.id, image), "Carátula guardada");
          }}
        >
          <input
            aria-label="Imagen propia"
            placeholder="O pega la dirección o la ruta de una imagen tuya"
            value={image}
            onChange={(e) => setImage(e.target.value)}
          />
          <button className="btn" disabled={busy || !image.trim()}>
            Usar imagen
          </button>
        </form>
        {game.customInfo && (
          <button
            className="link"
            disabled={busy}
            onClick={() => save(resetInfo(game.id), "Datos originales restaurados")}
          >
            Quitar lo elegido y volver a los datos originales
          </button>
        )}
      </div>
    </Modal>
  );
}
