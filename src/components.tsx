import { ConsoleArt, ConsoleIcon, themeStyle } from "./Console";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { imageUrl, type Emulator, type Game, type GameState } from "./api";
import { Controls } from "./Controls";
import { clock, emulatorName, emulators, hue, playTime } from "./format";

export interface Actions {
  open: (game: Game) => void;
  findInfo: (game: Game) => void;
  edit: (game: Game) => void;
  changeBanner: (game: Game) => void;
  changePanel: (platform: string) => void;
  /** Imagen elegida para el panel de una plataforma. */
  panel: (platform: string) => string | undefined;
  play: (game: Game, option?: number) => void;
  stop: (game: Game) => void;
  toggleFavorite: (game: Game) => void;
  showFolder: (game: Game) => void;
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
}) {
  const { src, className, alt = "", onMissing } = props;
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
      onLoad={() => setLoaded(src)}
      onError={() => {
        setFailed(src);
        onMissing?.();
      }}
    />
  );
}

/** Lo que hace falta para dibujar un juego, esté o no en la biblioteca. */
type Art = Pick<Game, "title" | "cover" | "hero">;

/** Portada entera, con ella misma difuminada detrás: las cajas no miden todas igual. */
export function Cover({ game, onMissing }: { game: Art; onMissing?: () => void }) {
  return (
    <>
      <Img className="cover-blur" src={game.cover} />
      <Img className="cover-image" src={game.cover} onMissing={onMissing} />
    </>
  );
}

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

const tint = (game: Game) => ({ "--hue": hue(game.title) }) as CSSProperties;

function PlayButton({ game, actions }: { game: Game; actions: Actions }) {
  if (actions.isRunning(game)) return <StopButton game={game} actions={actions} />;
  return (
    <button className="btn primary" onClick={() => actions.play(game)}>
      ▶ Jugar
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
        title="Útil si se ha quedado congelado"
        onClick={() => setSure(true)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3v9M6.3 6.8a8 8 0 1 0 11.4 0" />
        </svg>
        Forzar cierre
      </button>
    );
  }
  return (
    <div
      className="stop-ask"
      role="group"
      aria-label={`Cerrar ${game.title}`}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setSure(false)}
    >
      <span>Perderás lo que no hayas guardado</span>
      <button
        className="btn danger"
        onClick={() => {
          setSure(false);
          actions.stop(game);
        }}
      >
        Cerrar juego
      </button>
      <button className="btn" autoFocus onClick={() => setSure(false)}>
        Seguir jugando
      </button>
    </div>
  );
}

function FavoriteButton({ game, actions }: { game: Game; actions: Actions }) {
  const { favorite } = actions.stateOf(game);
  return (
    <button
      className="btn round"
      aria-pressed={favorite}
      aria-label={favorite ? "Quitar de favoritos" : "Añadir a favoritos"}
      title={favorite ? "Quitar de favoritos" : "Añadir a favoritos"}
      onClick={() => actions.toggleFavorite(game)}
    >
      {favorite ? "♥" : "♡"}
    </button>
  );
}

export function Card(props: { game: Game; actions: Actions; wide?: boolean }) {
  const { game, actions, wide = false } = props;
  const [failed, setFailed] = useState<string | null>(null);
  const noCover = !game.cover || failed === game.cover;
  const running = actions.isRunning(game);
  const broken = game.launch.every((l) => l.problem);
  const details = [playTime(actions.stateOf(game).playSeconds), game.genres[0]].filter(Boolean);
  return (
    <div className={wide ? "card wide" : "card"} style={tint(game)} data-game={game.id}>
      <button className="card-open" onClick={() => actions.open(game)} aria-label={game.title}>
        <span className="card-fallback">{game.title}</span>
        {wide ? (
          <Banner game={game} />
        ) : (
          <Cover game={game} onMissing={() => setFailed(game.cover)} />
        )}
        {running && <span className="badge live">Jugando</span>}
        {!running && broken && <span className="badge">No encontrado</span>}
        <span className="card-info">
          <strong>{game.title}</strong>
          <small>{details.join(" · ")}</small>
        </span>
      </button>
      {noCover && !wide && (
        <button
          className="card-warning"
          title="Sin carátula: buscar información"
          aria-label={`Buscar carátula de ${game.title}`}
          onClick={() => actions.findInfo(game)}
        >
          ⚠
        </button>
      )}
      <button
        className="card-play"
        tabIndex={-1}
        aria-label={`Jugar a ${game.title}`}
        disabled={running}
        onClick={() => actions.play(game)}
      >
        ▶
      </button>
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
  const covers = games.filter((g) => g.cover).slice(0, 3);
  const platforms = [...new Set(games.map((g) => platform(g.platform)))].join(", ");
  const count = games.length === 1 ? "1 juego" : `${games.length} juegos`;
  return (
    <button
      className="emulator"
      style={{ "--hue": hue(name) } as CSSProperties}
      disabled={emulator.problem !== null}
      onClick={onOpen}
    >
      {covers[0] && <Img className="cover-blur" src={covers[0].cover} />}
      <span className="emulator-covers">
        {covers.map((g) => (
          <Img key={g.id} className="emulator-cover" src={g.cover} />
        ))}
      </span>
      <span className="emulator-text">
        <strong>{name}</strong>
        <small>{emulator.problem ?? [platforms, count].filter(Boolean).join(" · ")}</small>
        {!emulator.problem && <span className="btn primary">Abrir</span>}
      </span>
    </button>
  );
}

export function PanelButton({ platform, actions }: { platform: string; actions: Actions }) {
  const label = `Cambiar el fondo de ${actions.platform(platform)}`;
  return (
    <button
      className="panel-edit"
      title={label}
      aria-label={label}
      onClick={() => actions.changePanel(platform)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 5h16v14H4ZM4 16l5-5 4 4 3-3 4 4" />
        <circle cx="15.5" cy="9" r="1.5" />
      </svg>
    </button>
  );
}

export function Row(props: {
  title: string;
  games: Game[];
  actions: Actions;
  /** Tarjetas apaisadas con el banner. */
  wide?: boolean;
  /** Plataforma cuyo panel lleva la sección. */
  platform?: string;
  onSeeAll?: () => void;
}) {
  const { platform, actions } = props;
  const track = useRef<HTMLDivElement>(null);
  const scroll = (direction: number) =>
    track.current?.scrollBy({
      left: direction * track.current.clientWidth * 0.8,
      behavior: "smooth",
    });
  return (
    <section
      className={["row", platform && "themed", platform && props.games.length < 3 && "few"]
        .filter(Boolean)
        .join(" ")}
      style={platform ? themeStyle(platform) : undefined}
    >
      {platform && <ConsoleArt platform={platform} banner={actions.panel(platform)} />}
      <header>
        {platform && <ConsoleIcon platform={platform} />}
        <h2>{props.title}</h2>
        <span className="count">{props.games.length}</span>
        {props.onSeeAll && (
          <button className="link" onClick={props.onSeeAll}>
            Ver todo ›
          </button>
        )}
        {platform && <PanelButton platform={platform} actions={actions} />}
      </header>
      <div className="row-body">
        <button className="arrow left" aria-label="Anterior" onClick={() => scroll(-1)}>
          ‹
        </button>
        <div className="track" ref={track}>
          {props.games.map((g) => (
            <Card key={g.id} game={g} actions={props.actions} wide={props.wide} />
          ))}
        </div>
        <button className="arrow right" aria-label="Siguiente" onClick={() => scroll(1)}>
          ›
        </button>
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
            Más información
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
  return (
    <section className="now" style={tint(game)} data-game={game.id}>
      <div className="now-stage">
        <Banner key={game.id} game={game} />
        <button
          className="now-cover"
          aria-label={`Ficha de ${game.title}`}
          onClick={() => actions.open(game)}
        >
          <Cover game={game} />
        </button>
        <div className="now-head">
          <p className="now-live">Jugando ahora</p>
          <Heading game={game} />
          <dl className="now-stats">
            <div>
              <dt>Esta partida</dt>
              <dd>
                <Clock since={since} />
              </dd>
            </div>
            <div>
              <dt>En total</dt>
              <dd>{playSeconds < 60 ? "Primera vez" : playTime(playSeconds)}</dd>
            </div>
            <div>
              <dt>Plataforma</dt>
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
          <h2>Controles</h2>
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
  children: ReactNode;
}) {
  const { label, onClose, style, children } = props;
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
      <div className="details-body">
        <button className="btn round close" aria-label="Cerrar" onClick={onClose}>
          ✕
        </button>
        {children}
      </div>
    </dialog>
  );
}

export function Details(props: { game: Game; actions: Actions; onClose: () => void }) {
  const { game, actions, onClose } = props;
  const lastPlayed = actions.stateOf(game).lastPlayed;
  return (
    <Modal label={game.title} style={tint(game)} onClose={onClose}>
        <div className="details-hero">
          <Banner game={game} />
          <Heading game={game} />
        </div>
        <div className="details-text">
          <div className="buttons">
            {game.launch.length === 1 || actions.isRunning(game) ? (
              <PlayButton game={game} actions={actions} />
            ) : (
              game.launch.map((l, i) => (
                <button
                  key={i}
                  className={i === 0 ? "btn primary" : "btn"}
                  onClick={() => actions.play(game, i)}
                >
                  ▶ {l.label}
                </button>
              ))
            )}
            <FavoriteButton game={game} actions={actions} />
          </div>
          {!game.cover && (
            <button className="btn warn" onClick={() => actions.findInfo(game)}>
              ⚠ Sin carátula: buscar información
            </button>
          )}
          <div className="links">
            <button className="link" onClick={() => actions.edit(game)}>
              Editar datos, carátula y banner
            </button>
            <button className="link" onClick={() => actions.showFolder(game)}>
              Mostrar directorio
            </button>
          </div>
          {game.launch.map((l, i) => l.problem && <p key={i} className="problem">{l.problem}</p>)}
          <Meta game={game} actions={actions} />
          {emulators(game.launch) && (
            <p className="meta">Se abre con {emulators(game.launch)}</p>
          )}
          {lastPlayed && (
            <p className="meta">
              Última vez: {new Date(lastPlayed).toLocaleDateString("es", { dateStyle: "long" })}
            </p>
          )}
          {game.description && <p>{game.description}</p>}
          {game.controls.length > 0 && (
            <details className="controls">
              <summary>Controles</summary>
              <Controls game={game} />
            </details>
          )}
          <div className="chips">
            {[...game.genres, ...game.tags].map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          {game.screenshots.length > 0 && (
            <div className="screenshots">
              {game.screenshots.map((s) => (
                <Img key={s} className="screenshot" src={s} alt={`Captura de ${game.title}`} />
              ))}
            </div>
          )}
        </div>
    </Modal>
  );
}
