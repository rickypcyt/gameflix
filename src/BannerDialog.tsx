import { useCallback, useEffect, useRef, useState } from "react";
import { chooseBanner, chooseBannerFile, imageUrl, resetBanner, searchInfo, type Source } from "./api";
import { Modal } from "./components";
import { t } from "./i18n";

/** Las fuentes que ofrecen imágenes apaisadas. */
const SOURCES: Source[] = ["steam", "microsoft", "nintendo"];

export interface BannerTarget {
  /** Id del juego. */
  key: string;
  title: string;
  /** Imágenes que ya se conocen. */
  known: string[];
  /** Texto con el que buscar al abrir. */
  query: string;
  platform: string;
}

function Option(props: { src: string; disabled: boolean; onChoose: () => void }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return (
    <button className="banner-option" disabled={props.disabled} onClick={props.onChoose}>
      <img src={imageUrl(props.src)} alt={t("Usar esta imagen", "Use this image")} loading="lazy" onError={() => setOk(false)} />
    </button>
  );
}

export function BannerDialog(props: {
  target: BannerTarget;
  custom: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { target, custom, onClose, onDone } = props;
  const [query, setQuery] = useState(target.query);
  const [found, setFound] = useState<string[]>([]);
  const [pending, setPending] = useState(0);
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const file = useRef<HTMLInputElement>(null);

  const search = useCallback(
    (text: string) => {
      const turn = ++latest.current;
      setFound([]);
      setPending(text.trim() ? SOURCES.length : 0);
      if (!text.trim()) return;
      for (const source of SOURCES) {
        searchInfo(source, text, target.platform)
          .catch(() => [])
          .then((list) => {
            if (turn !== latest.current) return;
            const images = list.flatMap((c) => [c.meta.hero ?? [], c.meta.screenshots ?? []].flat());
            setFound((old) => [...new Set([...old, ...images])]);
            setPending((n) => n - 1);
          });
      }
    },
    [target.platform],
  );
  useEffect(() => search(target.query), [search, target.query]);

  const save = (action: Promise<void>, message = t("Banner guardado", "Banner saved")) => {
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

  const options = [...new Set([...target.known, ...found])];
  return (
    <Modal label={`${t("Cambiar el banner de", "Change the banner of")} ${target.title}`} onClose={onClose}>
      <div className="info">
        <h2>{t("Banner de", "Banner for")} {target.title}</h2>
        <div className="buttons">
          <button className="btn primary" disabled={busy} onClick={() => file.current?.click()}>
            {t("Elegir una imagen de mi PC", "Choose an image from my PC")}
          </button>
          {custom && (
            <button
              className="btn"
              disabled={busy}
              onClick={() => save(resetBanner(target.key), t("Banner original restaurado", "Original banner restored"))}
            >
              {t("Volver al original", "Back to the original")}
            </button>
          )}
        </div>
        <input
          ref={file}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (chosen) save(chooseBannerFile(target.key, chosen));
          }}
        />
        {error && <p className="problem">{error}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            search(query);
          }}
        >
          <input
            type="search"
            aria-label={t("Juego del que buscar imágenes", "Game to find images of")}
            placeholder={t("Busca imágenes de un juego", "Search images of a game")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn" disabled={!query.trim()}>
            {t("Buscar", "Search")}
          </button>
        </form>
        <p className="meta" role="status">
          {pending > 0
            ? t("Buscando imágenes…", "Searching images…")
            : options.length > 0
              ? t("Pulsa la que quieras usar.", "Pick the one you want to use.")
              : t("No hay imágenes. Prueba con el título en inglés o usa una tuya.", "No images. Try another title or use your own.")}
        </p>
        <div className="banner-options">
          {options.map((src) => (
            <Option
              key={src}
              src={src}
              disabled={busy}
              onChoose={() => save(chooseBanner(target.key, src))}
            />
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(chooseBanner(target.key, image));
          }}
        >
          <input
            aria-label={t("Dirección de una imagen", "Image address")}
            placeholder={t("O pega la dirección de una imagen de internet", "Or paste the address of an image from the internet")}
            value={image}
            onChange={(e) => setImage(e.target.value)}
          />
          <button className="btn" disabled={busy || !image.trim()}>
            {t("Usar imagen", "Use image")}
          </button>
        </form>
      </div>
    </Modal>
  );
}
