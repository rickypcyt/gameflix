import { useCallback, useEffect, useRef, useState } from "react";
import { chooseBanner, chooseBannerFile, imageUrl, resetBanner, searchInfo, type Source } from "./api";
import { Modal } from "./components";

/** Las fuentes que ofrecen imágenes apaisadas. */
const SOURCES: Source[] = ["steam", "microsoft", "nintendo"];

export interface BannerTarget {
  /** Id del juego, o `platform:<id>` para el panel de una consola. */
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
      <img src={imageUrl(props.src)} alt="Usar esta imagen" loading="lazy" onError={() => setOk(false)} />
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

  const save = (action: Promise<void>, message = "Banner guardado") => {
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
    <Modal label={`Cambiar el banner de ${target.title}`} onClose={onClose}>
      <div className="info">
        <h2>Banner de {target.title}</h2>
        <div className="buttons">
          <button className="btn primary" disabled={busy} onClick={() => file.current?.click()}>
            Elegir una imagen de mi PC
          </button>
          {custom && (
            <button
              className="btn"
              disabled={busy}
              onClick={() => save(resetBanner(target.key), "Banner original restaurado")}
            >
              Volver al original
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
            aria-label="Juego del que buscar imágenes"
            placeholder="Busca imágenes de un juego"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn" disabled={!query.trim()}>
            Buscar
          </button>
        </form>
        <p className="meta" role="status">
          {pending > 0
            ? "Buscando imágenes…"
            : options.length > 0
              ? "Pulsa la que quieras usar."
              : "No hay imágenes. Prueba con el título en inglés o usa una tuya."}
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
            aria-label="Dirección de una imagen"
            placeholder="O pega la dirección de una imagen de internet"
            value={image}
            onChange={(e) => setImage(e.target.value)}
          />
          <button className="btn" disabled={busy || !image.trim()}>
            Usar imagen
          </button>
        </form>
      </div>
    </Modal>
  );
}
