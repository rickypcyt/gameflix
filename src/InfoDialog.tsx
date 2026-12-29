import { useState, type FormEvent } from "react";
import { chooseCover, chooseInfo, resetInfo, type Game } from "./api";
import { Modal } from "./components";
import { Candidates, useSearch } from "./Search";
import { t } from "./i18n";

export function InfoDialog(props: {
  game: Game;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { game, onClose, onDone } = props;
  const [query, setQuery] = useState(game.title);
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { search, found, status } = useSearch(game.platform, game.title);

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

  return (
    <Modal label={`${t("Buscar información de", "Look up")} ${game.title}`} onClose={onClose}>
      <div className="info">
        <h2>{t("Buscar carátula e información", "Find cover and info")}</h2>
        <form onSubmit={submit}>
          <input
            type="search"
            aria-label={t("Nombre del juego", "Game name")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn primary" disabled={!query.trim()}>
            {t("Buscar", "Search")}
          </button>
        </form>
        {error && <p className="problem">{error}</p>}
        <p className="meta" role="status">
          {status(
            t("Elige el juego correcto. Se guardan su carátula y sus datos.", "Pick the right game. Its cover and info will be saved."),
            t("No hay resultados. Prueba con el título en inglés o usa tu propia imagen.", "No results. Try another title or use your own image."),
          )}
        </p>
        <Candidates
          found={found}
          disabled={() => busy}
          onChoose={(c) => save(chooseInfo(game.id, c), t("Carátula e información guardadas", "Cover and info saved"))}
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(chooseCover(game.id, image), t("Carátula guardada", "Cover saved"));
          }}
        >
          <input
            aria-label={t("Imagen propia", "Your own image")}
            placeholder={t("O pega la dirección o la ruta de una imagen tuya", "Or paste the address or path of your own image")}
            value={image}
            onChange={(e) => setImage(e.target.value)}
          />
          <button className="btn" disabled={busy || !image.trim()}>
            {t("Usar imagen", "Use image")}
          </button>
        </form>
        {game.customInfo && (
          <button
            className="link"
            disabled={busy}
            onClick={() => save(resetInfo(game.id), t("Datos originales restaurados", "Original info restored"))}
          >
            {t("Quitar lo elegido y volver a los datos originales", "Undo my choice and go back to the original info")}
          </button>
        )}
      </div>
    </Modal>
  );
}
