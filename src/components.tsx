import { ConsoleIcon } from "./Console";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { imageUrl, type Emulator, type Game, type GameState } from "./api";
import { Controls } from "./Controls";
import { clock, emulatorName, emulators, hue, playTime } from "./format";
import { lang, t } from "./i18n";

export interface Actions {
  open: (game: Game) => void;
  findInfo: (game: Game) => void;
  edit: (game: Game) => void;
  changeBanner: (game: Game) => void;
  play: (game: Game, option?: number) => void;
  stop: (game: Game) => void;
  toggleFavorite: (game: Game) => void;
  showFolder: (game: Game) => void;
  /** Pregunta antes de quitarlo. */
  remove: (game: Game) => void;
  /** Busca su desinstalador y pregunta antes de abrirlo. */
  uninstall: (game: Game) => void;
  stateOf: (game: Game) => GameState;
  isRunning: (game: Game) => boolean;
  platform: (id: string) => string;
}

/** Imagen que desaparece sin dejar hueco roto si no carga. */
export function Img(props: {
  src: string | null;
  className: string;
  alt?: string;
  onMissing?: () => void;
  /** Avisa de su ancho dividido entre su alto al cargar. */
  onRatio?: (ratio: number) => void;
}) {
  const { src, className, alt = "", onMissing, onRatio } = props;
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  if (!src || failed === src) return null;
  return (
    <img
      className={loaded === src ? className : `${className} loading`}
      src={imageUrl(src)}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={(e) => {
        setLoaded(src);
        onRatio?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight);
      }}
      onError={() => {
        setFailed(src);
        onMissing?.();
      }}
    />
  );
}

/** Lo que hace falta para dibujar un juego, esté o no en la biblioteca. */
type Art = Pick<Game, "title" | "cover" | "hero">;

/** Banner del juego. Sin él, se compone uno con la portada. */
export function Banner({ game }: { game: Art }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (game.hero && failed !== game.hero) {
    return <Img className="hero-image" src={game.hero} onMissing={() => setFailed(game.hero)} />;
  }
  return (
    <div className="made-banner">
      <Img className="cover-blur" src={game.cover} />
      <Img className="made-cover" src={game.cover} />
    </div>
  );
}

/** Ancho entre alto de las cajas que no tienen la forma de una portada de Steam. */
const BOXES: Record<string, number> = {
  nds: 1.129,
  "3ds": 1.129,
  gamecube: 0.705,
  switch: 0.618,
  wii: 0.71,
  wiiu: 0.71,
  ps2: 0.705,
  xbox: 0.705,
  xbox360: 0.705,
  ps1: 1,
  dreamcast: 1,
  gb: 1,
  gbc: 1,
  gba: 1,
  snes: 1.37,
  n64: 1.37,
};

/** Forma de la portada: la de las cajas de su consola o, si la imagen es otra cosa, la suya. */
function useBoxRatio(game: { cover: string | null; platform?: string }) {
  const [image, setImage] = useState<{ cover: string | null; ratio: number } | null>(null);
  const box = BOXES[game.platform ?? ""] ?? 2 / 3;
  const own = image?.cover === game.cover ? image.ratio : box;
  const ratio = Math.abs(own / box - 1) < 0.06 ? box : Math.min(1.6, Math.max(0.55, own));
  return [ratio, (r: number) => setImage({ cover: game.cover, ratio: r })] as const;
}

const tint = (game: Game) => ({ "--hue": hue(game.title) }) as CSSProperties;

function PlayButton({ game, actions }: { game: Game; actions: Actions }) {
  if (actions.isRunning(game)) return <StopButton game={game} actions={actions} />;
  return (
    <button className="btn primary" onClick={() => actions.play(game)}>
      {t("▶ Jugar", "▶ Play")}
    </button>
  );
}

/** Pide confirmar: forzar el cierre pierde lo que no se haya guardado. */
function StopButton({ game, actions }: { game: Game; actions: Actions }) {
  const [sure, setSure] = useState(false);
  if (!sure) {
    return (
      <button
        className="btn stop"
        title={t("Útil si se ha quedado congelado", "Useful if it has frozen")}
        onClick={() => setSure(true)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3v9M6.3 6.8a8 8 0 1 0 11.4 0" />
        </svg>
        {t("Forzar cierre", "Force quit")}
      </button>
    );
  }
  return (
    <div
      className="stop-ask"
      role="group"
      aria-label={`${t("Cerrar", "Close")} ${game.title}`}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setSure(false)}
    >
      <span>{t("Perderás lo que no hayas guardado", "You will lose anything not saved")}</span>
      <button
        className="btn danger"
        onClick={() => {
          setSure(false);
          actions.stop(game);
        }}
      >
        {t("Cerrar juego", "Close game")}
      </button>
      <button className="btn" autoFocus onClick={() => setSure(false)}>
        {t("Seguir jugando", "Keep playing")}
      </button>
    </div>
  );
}

function FavoriteButton({ game, actions }: { game: Game; actions: Actions }) {
  const { favorite } = actions.stateOf(game);
  return (
    <button
      className="btn"
      aria-pressed={favorite}
      title={favorite ? t("Quitar de favoritos", "Remove from favorites") : t("Añadir a favoritos", "Add to favorites")}
      onClick={() => actions.toggleFavorite(game)}
    >
      <span aria-hidden="true">{favorite ? "♥" : "♡"}</span> {t("Favorito", "Favorite")}
    </button>
  );
}

export function Card(props: {
  game: Game;
  actions: Actions;
  wide?: boolean;
  /** Con las demás de su consola: toma la forma de sus cajas y no la de una portada normal. */
  grouped?: boolean;
}) {
  const { game, actions, wide = false, grouped = false } = props;
  const [failed, setFailed] = useState<string | null>(null);
  const [ratio, setRatio] = useBoxRatio(game);
  // La forma es la de toda la sección, nunca la de la imagen: así miden todas lo mismo.
  const box = (grouped && BOXES[game.platform]) || 2 / 3;
  // Si casi encaja se recorta un pelo; si no, sale entera sobre el fondo oscuro.
  const fits = Math.abs(ratio / box - 1) < 0.08;
  const noCover = !game.cover || failed === game.cover;
  const running = actions.isRunning(game);
  const broken = game.launch.every((l) => l.problem);
  const details = [playTime(actions.stateOf(game).playSeconds), game.genres[0]].filter(Boolean);
  return (
    <div
      className={wide ? "card wide" : "card"}
      style={wide ? tint(game) : { ...tint(game), aspectRatio: box }}
      data-game={game.id}
    >
      <button className="card-open" onClick={() => actions.open(game)} aria-label={game.title}>
        <span className="card-fallback">{game.title}</span>
        {wide ? (
          <Banner game={game} />
        ) : (
          <Img
            className={fits ? "cover-image fits" : "cover-image"}
            src={game.cover}
            onMissing={() => setFailed(game.cover)}
            onRatio={setRatio}
          />
        )}
        {running && <span className="badge live">{t("Jugando", "Playing")}</span>}
        {!running && broken && <span className="badge">{t("No encontrado", "Not found")}</span>}
        <span className="card-info">
          <strong>{game.title}</strong>
          <small>{details.join(" · ")}</small>
        </span>
      </button>
      {noCover && !wide && (
        <button
          className="card-warning"
          title={t("Sin carátula: buscar información", "No cover: look up info")}
          aria-label={`${t("Buscar carátula de", "Find a cover for")} ${game.title}`}
          onClick={() => actions.findInfo(game)}
        >
          ⚠
        </button>
      )}
    </div>
  );
}

/** Abre el emulador solo, sin juego. Lo decoran las portadas de sus juegos. */
export function EmulatorCard(props: {
  emulator: Emulator;
  games: Game[];
  platform: (id: string) => string;
  onOpen: () => void;
}) {
  const { emulator, games, platform, onOpen } = props;
  const name = emulatorName(emulator.id);
  const covers = games.filter((g) => g.cover).slice(0, 6);
  const platforms = [...new Set(games.map((g) => platform(g.platform)))].join(", ");
  const count = `${games.length} ${games.length === 1 ? t("juego", "game") : t("juegos", "games")}`;
  return (
    <button
      className="emulator"
      disabled={emulator.problem !== null}
      onClick={onOpen}
    >
      <span className="emulator-text">
        <strong>{name}</strong>
        <small>{emulator.problem ?? [platforms, count].filter(Boolean).join(" · ")}</small>
      </span>
      <span className="emulator-covers">
        {covers.map((g) => (
          <Img key={g.id} className="emulator-cover" src={g.cover} />
        ))}
      </span>
      {!emulator.problem && <span className="btn primary">{t("Abrir", "Open")}</span>}
    </button>
  );
}

export function Row(props: {
  title: string;
  games: Game[];
  actions: Actions;
  /** Tarjetas apaisadas con el banner. */
  wide?: boolean;
  /** Plataforma de la sección, con su logotipo. */
  platform?: string;
}) {
  const { platform } = props;
  return (
    <section className="row">
      <header>
        {platform && <ConsoleIcon platform={platform} />}
        <h2>{props.title}</h2>
      </header>
      <div className="track">
        {props.games.map((g) => (
          <Card
            key={g.id}
            game={g}
            actions={props.actions}
            wide={props.wide}
            grouped={platform !== undefined}
          />
        ))}
      </div>
    </section>
  );
}

function Heading({ game }: { game: Game }) {
  return (
    <h1 className={game.logo ? "with-logo" : undefined}>
      <span>{game.title}</span>
      <Img className="logo" src={game.logo} alt="" />
    </h1>
  );
}

function Meta({ game, actions }: { game: Game; actions: Actions }) {
  const parts = [
    actions.platform(game.platform),
    game.year,
    game.developer,
    playTime(actions.stateOf(game).playSeconds),
  ].filter(Boolean);
  return <p className="meta">{parts.join(" · ")}</p>;
}

export function Hero({ game, actions }: { game: Game; actions: Actions }) {
  return (
    <section className="hero" style={tint(game)} data-game={game.id}>
      <Banner key={game.id} game={game} />
      <div className="hero-content">
        <Heading game={game} />
        <Meta game={game} actions={actions} />
        {game.description && <p className="description">{game.description}</p>}
        <div className="buttons">
          <PlayButton game={game} actions={actions} />
          <button className="btn" onClick={() => actions.open(game)}>
            {t("Más información", "More info")}
          </button>
          <FavoriteButton game={game} actions={actions} />
        </div>
      </div>
    </section>
  );
}

/** Tiempo que lleva abierta la partida, al segundo. */
function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>{clock(now - since)}</>;
}

/** Lo que se ve al volver a Gameflix con un juego abierto. */
export function NowPlaying(props: { game: Game; since: number; actions: Actions }) {
  const { game, since, actions } = props;
  const { playSeconds } = actions.stateOf(game);
  const [ratio, setRatio] = useBoxRatio(game);
  return (
    <section className="now" style={tint(game)} data-game={game.id}>
      <div className="now-stage">
        <Banner key={game.id} game={game} />
        <button
          className="now-cover"
          style={{ aspectRatio: ratio }}
          aria-label={`${t("Ficha de", "Details of")} ${game.title}`}
          onClick={() => actions.open(game)}
        >
          <Img className="cover-image" src={game.cover} onRatio={setRatio} />
        </button>
        <div className="now-head">
          <p className="now-live">{t("Jugando ahora", "Now playing")}</p>
          <Heading game={game} />
          <dl className="now-stats">
            <div>
              <dt>{t("Esta partida", "This session")}</dt>
              <dd>
                <Clock since={since} />
              </dd>
            </div>
            <div>
              <dt>{t("En total", "Total")}</dt>
              <dd>{playSeconds < 60 ? t("Primera vez", "First time") : playTime(playSeconds)}</dd>
            </div>
            <div>
              <dt>{t("Plataforma", "Platform")}</dt>
              <dd>{actions.platform(game.platform)}</dd>
            </div>
          </dl>
          <div className="buttons">
            <StopButton game={game} actions={actions} />
          </div>
        </div>
      </div>
      {game.controls.length > 0 && (
        <div className="now-controls">
          <h2>{t("Controles", "Controls")}</h2>
          <Controls game={game} />
        </div>
      )}
    </section>
  );
}

export function Modal(props: {
  label: string;
  onClose: () => void;
  style?: CSSProperties;
  /** Botones fijos abajo, siempre a la vista. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { label, onClose, style, footer, children } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  // En fase de layout: al cerrar, el diálogo devuelve el foco a donde estaba.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLElement>(".primary:not(:disabled)")?.focus();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="details"
      style={style}
      aria-label={label}
      onCancel={(e) => {
        // También llega desde el selector de archivos al cancelarlo.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <button className="btn round close" aria-label={t("Cerrar", "Close")} onClick={onClose}>
        ✕
      </button>
      <div className="details-body">{children}</div>
      {footer && <footer className="details-footer">{footer}</footer>}
    </dialog>
  );
}

/** Cuerpo de una ficha: banner si lo hay, portada a la izquierda y los datos al lado. */
export function Sheet(props: {
  game: Art & { platform?: string; description: string | null; screenshots: string[] };
  facts: [name: string, value: ReactNode][];
  /** Lo que va entre el título y los datos: avisos o el precio. */
  notice?: ReactNode;
  /** Lo que ocupa el sitio de la portada cuando no hay. */
  noCover?: ReactNode;
  children?: ReactNode;
}) {
  const { game, facts, notice, noCover, children } = props;
  const [ratio, setRatio] = useBoxRatio(game);
  const [missing, setMissing] = useState<string | null>(null);
  const [noHero, setNoHero] = useState<string | null>(null);
  const hero = game.hero !== noHero && game.hero;
  const cover = game.cover !== missing && game.cover;
  return (
    <>
      {hero && (
        <div className="sheet-banner">
          <Img className="hero-image" src={hero} onMissing={() => setNoHero(hero)} />
        </div>
      )}
      <div className="sheet">
        <div className="sheet-cover" style={{ aspectRatio: ratio }}>
          {cover ? (
            <Img
              className="cover-image"
              src={cover}
              onMissing={() => setMissing(cover)}
              onRatio={setRatio}
            />
          ) : (
            (noCover ?? <span className="card-fallback">{game.title}</span>)
          )}
        </div>
        <div className="sheet-main">
          <h1>{game.title}</h1>
          {notice}
          {game.description && <p>{game.description}</p>}
          <dl className="facts">
            {facts
              .filter(([, value]) => value)
              .map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        </div>
      </div>
      {children}
      {game.screenshots.length > 0 && (
        <section className="sheet-section">
          <h2>{t("Capturas", "Screenshots")}</h2>
          <div className="screenshots">
            {game.screenshots.map((s) => (
              <Img key={s} className="screenshot" src={s} alt={`${t("Captura de", "Screenshot of")} ${game.title}`} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export function Details(props: { game: Game; actions: Actions; onClose: () => void }) {
  const { game, actions, onClose } = props;
  const { lastPlayed, playSeconds } = actions.stateOf(game);
  const problems = game.launch.flatMap((l) => l.problem ?? []);
  const footer = (
    <>
      <FavoriteButton game={game} actions={actions} />
      <button className="btn" onClick={() => actions.edit(game)}>
        {t("Editar", "Edit")}
      </button>
      <button className="btn" onClick={() => actions.showFolder(game)}>
        {t("Abrir carpeta", "Open folder")}
      </button>
      {!actions.isRunning(game) && (
        <button className="btn" onClick={() => actions.remove(game)}>
          {t("Eliminar", "Remove")}
        </button>
      )}
      <span className="space" />
      {game.launch.length === 1 || actions.isRunning(game) ? (
        <PlayButton game={game} actions={actions} />
      ) : (
        // La principal, la última: queda en la esquina.
        game.launch
          .map((l, i) => (
            <button
              key={i}
              className={i === 0 ? "btn primary" : "btn"}
              onClick={() => actions.play(game, i)}
            >
              ▶ {l.label}
            </button>
          ))
          .reverse()
      )}
    </>
  );
  return (
    <Modal label={game.title} style={tint(game)} onClose={onClose} footer={footer}>
      <Sheet
        game={game}
        notice={problems.map((p, i) => (
          <p key={i} className="problem">
            {p}
          </p>
        ))}
        noCover={
          <button className="find-cover" onClick={() => actions.findInfo(game)}>
            {t("Sin carátula", "No cover")}
            <strong>{t("Buscar una", "Find one")}</strong>
          </button>
        }
        facts={[
          [t("Plataforma", "Platform"), actions.platform(game.platform)],
          [t("Tiempo jugado", "Time played"), playTime(playSeconds)],
          [
            t("Última vez", "Last played"),
            lastPlayed && new Date(lastPlayed).toLocaleDateString(lang, { dateStyle: "long" }),
          ],
          [t("Año", "Year"), game.year],
          [t("Desarrollador", "Developer"), game.developer],
          [t("Se abre con", "Opens with"), emulators(game.launch)],
          [t("Géneros", "Genres"), [...game.genres, ...game.tags].join(", ")],
        ]}
      >
        {game.controls.length > 0 && (
          <section className="sheet-section">
            <details className="controls">
              <summary>{t("Controles", "Controls")}</summary>
              <Controls game={game} />
            </details>
          </section>
        )}
      </Sheet>
    </Modal>
  );
}
