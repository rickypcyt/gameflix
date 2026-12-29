import { useRef, useState, type FormEvent } from "react";
import { chooseCoverFile, editInfo, resetEdits, type Edits, type Game } from "./api";
import { Banner, Img, Modal, type Actions } from "./components";

type Field = "title" | "year" | "developer" | "genres" | "description";

const list = (text: string) => [...new Set(text.split(",").map((g) => g.trim()).filter(Boolean))];

export function EditDialog(props: {
  game: Game;
  actions: Actions;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { game, actions, onClose, onDone } = props;
  // Solo lo que se toca: el resto sigue al juego si cambia mientras se edita.
  const [texts, setTexts] = useState<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const run = (action: Promise<void>, then: () => void) => {
    setBusy(true);
    setError(null);
    action.then(then, (e) => setError(String(e))).finally(() => setBusy(false));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { year, genres, ...rest } = texts;
    const changes: Edits = { ...rest };
    if (year !== undefined) changes.year = Number(year);
    if (genres !== undefined) changes.genres = list(genres);
    run(editInfo(game.id, changes), () => onDone("Cambios guardados"));
  };

  const field = (name: Field, value: string) => ({
    value: texts[name] ?? value,
    onChange: (e: { target: { value: string } }) =>
      setTexts((old) => ({ ...old, [name]: e.target.value })),
  });

  return (
    <Modal label={`Editar ${game.title}`} onClose={onClose}>
      <form className="edit" onSubmit={submit}>
        <h2>Editar {game.title}</h2>
        <div className="edit-images">
          <div className="edit-cover">
            <Img className="cover-image" src={game.cover} />
          </div>
          <div className="edit-banner">
            <Banner game={game} />
          </div>
          <div className="buttons">
            <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}>
              Carátula de mi PC
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => actions.findInfo(game)}>
              Buscar carátula y datos
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => actions.changeBanner(game)}>
              Cambiar banner
            </button>
          </div>
        </div>
        <input
          ref={file}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (chosen) run(chooseCoverFile(game.id, chosen), () => {});
          }}
        />
        <label className="wide">
          Título
          <input required {...field("title", game.title)} />
        </label>
        <label>
          Año
          <input type="number" min={1950} max={2100} {...field("year", String(game.year ?? ""))} />
        </label>
        <label>
          Desarrollador
          <input {...field("developer", game.developer ?? "")} />
        </label>
        <label className="wide">
          Géneros, separados por comas
          <input {...field("genres", game.genres.join(", "))} />
        </label>
        <label className="wide">
          Descripción
          <textarea rows={5} {...field("description", game.description ?? "")} />
        </label>
        <div className="buttons edit-save">
          <button className="btn primary" disabled={busy}>
            Guardar
          </button>
          {game.edited && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => run(resetEdits(game.id), () => onDone("Textos originales restaurados"))}
            >
              Volver a los textos originales
            </button>
          )}
          {error && <p className="problem">{error}</p>}
        </div>
      </form>
    </Modal>
  );
}
