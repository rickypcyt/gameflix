import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { addWish, type Candidate, type Price, type Wish } from "./api";
import { Banner, Cover, Img, Modal } from "./components";
import { hue, searchable } from "./format";
import { Candidates, useSearch } from "./Search";

/** El mismo juego escrito de otra forma: sin símbolos, signos ni acentos. */
export const sameTitle = (a: string, b: string) => key(a) === key(b);
const key = (title: string) => searchable(title).replace(/[^\p{L}\p{N}]/gu, "");

const art = (wish: Wish) => ({
  title: wish.title,
  cover: wish.meta.cover ?? null,
  hero: wish.meta.hero ?? null,
});
const tint = (wish: Wish) => ({ "--hue": hue(wish.title) }) as CSSProperties;

function PriceTag({ price }: { price: Price }) {
  return (
    <span className="price">
      {price.discount > 0 && <b>-{price.discount} %</b>}
      {price.before && <s>{price.before}</s>}
      <span>{price.now}</span>
    </span>
  );
}

export function Wishlist(props: {
  wishes: Wish[];
  prices: Record<number, Price>;
  owned: (title: string) => boolean;
  onOpen: (wish: Wish) => void;
  onAdd: () => void;
}) {
  const { wishes, prices, owned, onOpen, onAdd } = props;
  const add = (
    <button className="btn primary" onClick={onAdd}>
      + Añadir juego
    </button>
  );
  if (wishes.length === 0) {
    return (
      <div className="empty">
        <h1>Tu lista de deseos está vacía</h1>
        <p>Apunta los juegos que quieres. De los que estén en Steam verás el precio y las ofertas.</p>
        {add}
      </div>
    );
  }
  return (
    <>
      <div className="wish-head">
        <h1 className="page-title">
          Lista de deseos
          <span className="count">{wishes.length}</span>
        </h1>
        {add}
      </div>
      <div className="grid wishes">
        {wishes.map((w) => {
          const price = w.steamApp === null ? undefined : prices[w.steamApp];
          return (
            <button key={w.id} className="wish" style={tint(w)} onClick={() => onOpen(w)}>
              <span className="wish-cover">
                <span className="card-fallback">{w.title}</span>
                <Cover game={art(w)} />
                {owned(w.title) && <span className="badge live">Ya lo tienes</span>}
              </span>
              <strong>{w.title}</strong>
              {price ? <PriceTag price={price} /> : <small className="meta">{w.meta.year}</small>}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function WishDetails(props: {
  wish: Wish;
  price: Price | undefined;
  onStore: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { wish, price, onStore, onRemove, onClose } = props;
  const { year, developer, description, genres = [], screenshots = [] } = wish.meta;
  return (
    <Modal label={wish.title} style={tint(wish)} onClose={onClose}>
      <div className="details-hero">
        <Banner game={art(wish)} />
        <h1>{wish.title}</h1>
      </div>
      <div className="details-text">
        {price && <PriceTag price={price} />}
        <div className="buttons">
          {wish.steamApp !== null && (
            <button className="btn primary" onClick={onStore}>
              Ver en Steam
            </button>
          )}
          <button className="btn" onClick={onRemove}>
            Quitar de la lista
          </button>
        </div>
        <p className="meta">{[year, developer].filter(Boolean).join(" · ")}</p>
        {description && <p>{description}</p>}
        <div className="chips">
          {genres.map((g) => (
            <span key={g}>{g}</span>
          ))}
        </div>
        {screenshots.length > 0 && (
          <div className="screenshots">
            {screenshots.map((s) => (
              <Img key={s} className="screenshot" src={s} alt={`Captura de ${wish.title}`} />
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Se queda abierto después de añadir, para apuntar varios seguidos. */
export function WishDialog({ wishes, onClose }: { wishes: Wish[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Con «switch» entran también los resultados de Nintendo.
  const { search, found, status } = useSearch("switch");
  const listed = (c: Candidate) => wishes.some((w) => sameTitle(w.title, c.title));

  useEffect(() => input.current?.focus(), []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    search(query);
  };
  const choose = (c: Candidate) => {
    setBusy(true);
    setError(null);
    addWish(c)
      .catch((e) => setError(String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <Modal label="Añadir a la lista de deseos" onClose={onClose}>
      <div className="info">
        <h2>Añadir a la lista de deseos</h2>
        <form onSubmit={submit}>
          <input
            ref={input}
            type="search"
            aria-label="Nombre del juego"
            placeholder="¿Qué juego quieres?"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn primary" disabled={!query.trim()}>
            Buscar
          </button>
        </form>
        {error && <p className="problem">{error}</p>}
        <p className="meta" role="status">
          {status("Elige los que quieras.", "No hay resultados. Prueba con el título en inglés.")}
        </p>
        <Candidates
          found={found}
          disabled={(c) => busy || listed(c)}
          note={(c) => (listed(c) ? "✓ En tu lista" : null)}
          onChoose={choose}
        />
      </div>
    </Modal>
  );
}
