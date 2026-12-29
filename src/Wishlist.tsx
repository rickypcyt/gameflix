import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { addWish, type Candidate, type Price, type Wish } from "./api";
import { Img, Modal, Sheet } from "./components";
import { hue, searchable } from "./format";
import { Candidates, useSearch } from "./Search";
import { t } from "./i18n";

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
      {t("+ Añadir juego", "+ Add game")}
    </button>
  );
  if (wishes.length === 0) {
    return (
      <div className="empty">
        <h1>{t("Tu lista de deseos está vacía", "Your wishlist is empty")}</h1>
        <p>
          {t(
            "Apunta los juegos que quieres. De los que estén en Steam verás el precio y las ofertas.",
            "Add the games you want. For the ones on Steam you will see the price and any sales.",
          )}
        </p>
        {add}
      </div>
    );
  }
  return (
    <>
      <div className="wish-head">
        <h1 className="page-title">
          {t("Lista de deseos", "Wishlist")}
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
                <Img className="cover-image" src={art(w).cover} />
                {owned(w.title) && <span className="badge live">{t("Ya lo tienes", "You own it")}</span>}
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
    <Modal
      label={wish.title}
      style={tint(wish)}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onRemove}>
            {t("Quitar de la lista", "Remove from list")}
          </button>
          <span className="space" />
          {wish.steamApp !== null && (
            <button className="btn primary" onClick={onStore}>
              {t("Ver en Steam", "View on Steam")}
            </button>
          )}
        </>
      }
    >
      <Sheet
        game={{ ...art(wish), description: description ?? null, screenshots }}
        notice={price && <PriceTag price={price} />}
        facts={[
          [t("Año", "Year"), year],
          [t("Desarrollador", "Developer"), developer],
          [t("Géneros", "Genres"), genres.join(", ")],
        ]}
      />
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
    <Modal label={t("Añadir a la lista de deseos", "Add to wishlist")} onClose={onClose}>
      <div className="info">
        <h2>{t("Añadir a la lista de deseos", "Add to wishlist")}</h2>
        <form onSubmit={submit}>
          <input
            ref={input}
            type="search"
            aria-label={t("Nombre del juego", "Game name")}
            placeholder={t("¿Qué juego quieres?", "Which game do you want?")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn primary" disabled={!query.trim()}>
            {t("Buscar", "Search")}
          </button>
        </form>
        {error && <p className="problem">{error}</p>}
        <p className="meta" role="status">
          {status(t("Elige los que quieras.", "Pick the ones you want."), t("No hay resultados. Prueba con el título en inglés.", "No results. Try another title."))}
        </p>
        <Candidates
          found={found}
          disabled={(c) => busy || listed(c)}
          note={(c) => (listed(c) ? t("✓ En tu lista", "✓ On your list") : null)}
          onChoose={choose}
        />
      </div>
    </Modal>
  );
}
