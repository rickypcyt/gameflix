import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import {
  checkUpdate,
  getSnapshot,
  installUpdate,
  missingGames,
  newGames,
  onChanged,
  openEmulator,
  openSteamPage,
  play,
  removeGame,
  removeWish,
  setLanguage,
  setFavorite,
  showFolder,
  stop,
  toggleFullscreen,
  uninstallGame,
  wishPrices,
  type Found,
  type Game,
  type Missing,
  type Price,
  type Snapshot,
} from "./api";
import { BannerDialog, type BannerTarget } from "./BannerDialog";
import { Card, Details, EmulatorCard, Hero, NowPlaying, Row, type Actions } from "./components";
import { ConsoleIcon } from "./Console";
import { Picker } from "./Picker";
import { EditDialog } from "./EditDialog";
import { GameMenu, RemoveDialog, UninstallDialog } from "./GameMenu";
import { InfoDialog } from "./InfoDialog";
import { keptMissing, MissingDialog, saveKept } from "./MissingDialog";
import { foundId, NewGames, seenGames } from "./NewGames";
import { ScanDialog } from "./ScanDialog";
import { sameTitle, WishDetails, WishDialog, Wishlist } from "./Wishlist";
import { focusFirst, useGamepad } from "./useGamepad";
import { lang, t } from "./i18n";
import { emulatorName, platformName, searchable } from "./format";
import { platformOrder, sortPlatforms } from "./order";

/** Pestañas que no son una plataforma. */
const EMULATORS = "#emuladores";
const WISHLIST = "#deseos";

const MINUTE = 60_000;
const EMPTY_STATE = { favorite: false, playSeconds: 0, lastPlayed: null, added: null };
const byTitle = (a: Game, b: Game) => a.title.localeCompare(b.title, lang, { numeric: true });

/** Lo que cambia en la página web, que es esta misma interfaz con datos de ejemplo. */
interface Site {
  /** En lugar del juego destacado. */
  intro: ReactNode;
  /** Al final del inicio. */
  about: ReactNode;
  download: string;
}

export default function App({ site }: { site?: Site }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [platform, setPlatform] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("");
  const [menu, setMenu] = useState<"platforms" | "genres" | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [uninstallId, setUninstallId] = useState<string | null>(null);
  /** Menú del clic derecho: de qué juego y dónde. */
  const [context, setContext] = useState<{ id: string; x: number; y: number } | null>(null);
  const [banner, setBanner] = useState<BannerTarget | null>(null);
  const [scanning, setScanning] = useState(false);
  const [missing, setMissing] = useState<Missing[]>([]);
  /** Juegos que faltan y por los que no se pregunta hasta volver a abrir la app. */
  const [later, setLater] = useState<string[]>([]);
  /** Juegos que han aparecido en el PC y aún no se han visto en la búsqueda. */
  const [fresh, setFresh] = useState<Found[]>([]);
  /** Los del globo que se ha cerrado: queda el número en el botón. */
  const [hushed, setHushed] = useState<string[]>([]);
  const [wishId, setWishId] = useState<string | null>(null);
  const [wishing, setWishing] = useState(false);
  const [prices, setPrices] = useState<Record<number, Price>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [update, setUpdate] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [checking, setChecking] = useState(false);

  const refresh = useCallback(() => {
    getSnapshot().then(setData, (e) => setToast(String(e)));
  }, []);

  useEffect(() => {
    const unlisten = onChanged(refresh);
    // Se pide después de suscribirse para no perder un cambio intermedio.
    unlisten.then(refresh, (e) => setToast(String(e)));
    return () => void unlisten.then((stop) => stop());
  }, [refresh]);

  // Al abrir, cada media hora y al volver a la ventana.
  useEffect(() => {
    let last = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      clearTimeout(timer);
      last = Date.now();
      let wait = 30 * MINUTE;
      try {
        const { version, preparing } = await checkUpdate();
        setUpdate(preparing ? null : version);
        if (preparing) wait = 3 * MINUTE;
      } catch (e) {
        // Sin conexión no hay aviso: no poder comprobarlo no impide jugar.
        console.warn("Actualizaciones:", e);
      }
      clearTimeout(timer);
      timer = setTimeout(look, wait);
    };
    const onFocus = () => {
      if (Date.now() - last > 10 * MINUTE) void look();
    };
    void look();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const lookForMissing = useCallback(async () => {
    const gone = await missingGames();
    // Si uno vuelve a aparecer, la próxima vez que falte se pregunta.
    const kept = keptMissing().filter((id) => gone.some((m) => m.id === id));
    saveKept(kept);
    setMissing(gone.filter((m) => !kept.includes(m.id)));
  }, []);

  // Al abrir y al volver a la ventana, que es cuando se ha podido borrar o mover un juego.
  useEffect(() => {
    const look = () => void lookForMissing().catch((e) => console.warn("Juegos que faltan:", e));
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [lookForMissing]);

  const busyPlaying = useRef(false);
  const lookForNew = useCallback(async () => {
    try {
      const found = await newGames();
      // Se lee al acabar: mientras tanto se han podido ver en la búsqueda.
      const seen = new Set(seenGames());
      setFresh(found.filter((g) => !seen.has(foundId(g))));
    } catch (e) {
      console.warn("Juegos nuevos:", e);
    }
  }, []);

  // Un poco después de abrir, al volver a la ventana y cada media hora. Recorre las
  // carpetas de juegos, así que no se hace a cada momento ni durante una partida.
  useEffect(() => {
    let last = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(timer);
      timer = setTimeout(look, 30 * MINUTE);
      if (busyPlaying.current) return;
      last = Date.now();
      void lookForNew();
    };
    const onFocus = () => {
      if (last && Date.now() - last > 2 * MINUTE) look();
    };
    timer = setTimeout(look, 4000);
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [lookForNew]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const games = useMemo(
    () =>
      (data?.games ?? [])
        .map((g) => ({ ...g, hero: data?.banners[g.id] ?? g.hero }))
        .sort(byTitle),
    [data],
  );

  const playing = games.filter((g) => g.id in (data?.running ?? {}));
  const playingIds = playing.map((g) => g.id).join();
  busyPlaying.current = playing.length > 0;
  // Al empezar un juego se sube al panel de controles, para verlo al volver.
  useEffect(() => {
    if (playingIds) window.scrollTo(0, 0);
  }, [playingIds]);

  const asking = missing.flatMap((m) => {
    const game = games.find((g) => g.id === m.id);
    return game && !later.includes(m.id) ? [{ ...m, game }] : [];
  });
  const askLater = () => setLater((old) => [...old, ...asking.map((m) => m.id)]);

  const names = data?.platforms ?? {};
  // Se decide al abrir: mientras se usa la app, nada cambia de sitio.
  const ready = data !== null;
  const order = useMemo(() => (data ? platformOrder(data.games, data.state) : []), [ready]);
  const platforms = sortPlatforms([...new Set(games.map((g) => g.platform))], order);
  // La plataforma elegida puede desaparecer al editar el JSON.
  const current = platform && platforms.includes(platform) ? platform : null;
  const emulatorList = [...(data?.emulators ?? [])]
    .map((emulator) => ({
      emulator,
      games: games.filter((g) => g.launch.some((l) => l.emulator === emulator.id)),
    }))
    .sort((a, b) => b.games.length - a.games.length);
  const inEmulators = platform === EMULATORS && emulatorList.length > 0;

  const inWishlist = platform === WISHLIST;
  const wishes = data?.wishlist ?? [];
  const wishApps = wishes.flatMap((w) => w.steamApp ?? []).join();
  // Se piden al entrar en la lista y cuando cambia. Sin conexión se ve sin precios.
  useEffect(() => {
    if (!inWishlist || !wishApps) return;
    wishPrices().then(setPrices, (e) => console.warn("Precios:", e));
  }, [inWishlist, wishApps]);

  const goTo = (id: string | null) => {
    setPlatform(id);
    setGenre("");
    setQuery("");
    window.scrollTo(0, 0);
  };

  const actions: Actions = {
    open: (g) => setOpenId(g.id),
    edit: (g) => {
      setOpenId(null);
      setEditId(g.id);
    },
    findInfo: (g) => {
      setOpenId(null);
      setInfoId(g.id);
    },
    changeBanner: (g) => {
      setOpenId(null);
      const original = data?.games.find((other) => other.id === g.id)?.hero;
      setBanner({
        key: g.id,
        title: g.title,
        known: [original ?? [], g.screenshots].flat(),
        query: g.title,
        platform: g.platform,
      });
    },
    play: (g, option) => {
      setOpenId(null);
      // Sin elección explícita, la primera forma de lanzarlo que funcione.
      const usable = g.launch.findIndex((l) => !l.problem);
      play(g.id, option ?? Math.max(usable, 0)).then(
        () => setToast(`${t("Abriendo", "Opening")} ${g.title}…`),
        (e) => setToast(String(e)),
      );
    },
    stop: (g) => {
      setToast(`${t("Cerrando", "Closing")} ${g.title}…`);
      stop(g.id).then(
        () => setToast(`${g.title} ${t("cerrado", "closed")}`),
        (e) => setToast(String(e)),
      );
    },
    showFolder: (g) => {
      const usable = g.launch.findIndex((l) => !l.problem);
      showFolder(g.id, Math.max(usable, 0)).catch((e) => setToast(String(e)));
    },
    remove: (g) => {
      setOpenId(null);
      setRemoveId(g.id);
    },
    uninstall: (g) => {
      setOpenId(null);
      setRemoveId(null);
      setUninstallId(g.id);
    },
    toggleFavorite: (g) =>
      void setFavorite(g.id, !actions.stateOf(g).favorite).catch((e) => setToast(String(e))),
    stateOf: (g) => data?.state[g.id] ?? EMPTY_STATE,
    isRunning: (g) => g.id in (data?.running ?? {}),
    platform: (id) => platformName(id, names),
  };

  const withGame = (action: (g: Game) => void) => (id: string) => {
    const game = games.find((g) => g.id === id);
    if (game) action(game);
  };
  // De una en una: no se pregunta encima de otra ventana.
  const askingNow =
    asking.length > 0 &&
    !(context || menu || removeId || uninstallId || infoId || banner || editId || openId || scanning || wishing || wishId);
  const pad = useGamepad({
    back: () => {
      if (askingNow) askLater();
      else if (context) setContext(null);
      else if (menu) setMenu(null);
      else if (removeId) setRemoveId(null);
      else if (uninstallId) setUninstallId(null);
      else if (infoId) setInfoId(null);
      else if (banner) setBanner(null);
      else if (editId) setEditId(null);
      else if (openId) setOpenId(null);
      else if (scanning) setScanning(false);
      else if (wishing) setWishing(false);
      else if (wishId) setWishId(null);
      else {
        goTo(null);
        requestAnimationFrame(focusFirst);
      }
    },
    play: withGame((g) => actions.isRunning(g) || actions.play(g)),
    favorite: withGame(actions.toggleFavorite),
    section: (step) => {
      const tabs = [null, WISHLIST, ...(emulatorList.length > 0 ? [EMULATORS] : []), ...platforms];
      const here = inWishlist ? WISHLIST : inEmulators ? EMULATORS : current;
      goTo(tabs[(tabs.indexOf(here) + step + tabs.length) % tabs.length]);
      requestAnimationFrame(focusFirst);
    },
    fullscreen: () => void toggleFullscreen().catch((e) => setToast(String(e))),
  });

  if (!data) return <main className="empty">{toast ?? t("Cargando…", "Loading…")}</main>;

  const recent = games
    .filter((g) => actions.stateOf(g).lastPlayed)
    .sort((a, b) => actions.stateOf(b).lastPlayed! - actions.stateOf(a).lastPlayed!);
  // A igual fecha gana el que está más abajo en la biblioteca. `games` puede venir ordenado.
  const position = new Map(data.games.map((g, i) => [g.id, i]));
  const added = (g: Game) => actions.stateOf(g).added ?? 0;
  const newest = [...games]
    .sort((a, b) => added(b) - added(a) || position.get(b.id)! - position.get(a.id)!)
    .slice(0, 5);
  const favorites = games.filter((g) => actions.stateOf(g).favorite);
  const featured =
    recent[0] ?? games.find((g) => g.hero && g.description) ?? games.find((g) => g.hero) ?? games[0];

  const inPlatform = games.filter((g) => !current || g.platform === current);
  const genres = [...new Set(inPlatform.flatMap((g) => g.genres))].sort((a, b) =>
    a.localeCompare(b, lang),
  );
  const activeGenre = genres.includes(genre) ? genre : "";
  const words = searchable(query).split(/\s+/).filter(Boolean);
  const results = inPlatform.filter((g) => {
    if (activeGenre && !g.genres.includes(activeGenre)) return false;
    const text = searchable([g.title, g.developer, ...g.genres, ...g.tags].join(" "));
    return words.every((w) => text.includes(w));
  });
  const browsing = current !== null || words.length > 0 || activeGenre !== "";
  // Al buscar o filtrar desde estas pestañas se muestran los juegos.
  const showEmulators = inEmulators && !browsing;
  const showWishlist = inWishlist && !browsing;
  const atHome = !browsing && !showEmulators && !showWishlist;
  const openWish = wishes.find((w) => w.id === wishId);
  const openGame = games.find((g) => g.id === openId);
  const editGame = games.find((g) => g.id === editId);
  const removing = games.find((g) => g.id === removeId);
  const uninstalling = games.find((g) => g.id === uninstallId);
  const contextGame = games.find((g) => g.id === context?.id);
  const infoGame = games.find((g) => g.id === infoId);

  const lookForUpdate = async () => {
    setChecking(true);
    try {
      const { version, preparing } = await checkUpdate();
      setUpdate(preparing ? null : version);
      setToast(
        preparing
          ? t("Se está preparando una versión nueva: estará en unos minutos", "A new version is being prepared: it will be ready in a few minutes")
          : version
            ? `${t("Hay una versión nueva", "There is a new version")}: ${version}`
            : `${t("Ya tienes la última versión", "You have the latest version")} (${await getVersion()})`,
      );
    } catch (e) {
      setToast(`${t("No se pudo buscar actualizaciones", "Could not check for updates")}: ${e}`);
    } finally {
      setChecking(false);
    }
  };

  // Con la biblioteca vacía ya se invita a buscar. Y si falta un juego, puede ser el mismo
  // en otro sitio: primero se aclara eso.
  const news = games.length > 0 && asking.length === 0 ? fresh : [];
  const openScan = () => {
    setFresh([]);
    setScanning(true);
  };

  const runUpdate = () => {
    setUpdating(true);
    installUpdate().catch((e) => {
      setUpdating(false);
      setToast(String(e));
    });
  };

  return (
    <>
      <nav>
        <button className="brand" onClick={() => goTo(null)}>
          GAMEFLIX
        </button>
        <div className="tabs">
          <button className="tab" aria-current={atHome} onClick={() => goTo(null)}>
            {t("Inicio", "Home")}
          </button>
          <Picker
            label={t("Plataformas", "Platforms")}
            options={platforms.map((p) => ({
              id: p,
              name: platformName(p, names),
              icon: <ConsoleIcon platform={p} />,
            }))}
            value={current ?? ""}
            open={menu === "platforms"}
            setOpen={(open) => setMenu(open ? "platforms" : null)}
            onChange={(p) => goTo(p || null)}
          />
          {genres.length > 0 && (
            <Picker
              label={t("Géneros", "Genres")}
              options={genres.map((name) => ({
                id: name,
                name,
                count: inPlatform.filter((g) => g.genres.includes(name)).length,
              }))}
              value={activeGenre}
              open={menu === "genres"}
              setOpen={(open) => setMenu(open ? "genres" : null)}
              onChange={(name) => {
                setGenre(name);
                window.scrollTo(0, 0);
              }}
            />
          )}
          {emulatorList.length > 0 && (
            <button className="tab" aria-current={showEmulators} onClick={() => goTo(EMULATORS)}>
              {t("Emuladores", "Emulators")}
            </button>
          )}
          <button className="tab" aria-current={showWishlist} onClick={() => goTo(WISHLIST)}>
            {t("Deseos", "Wishlist")}
          </button>
        </div>
        <label className="search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M10.5 4a6.5 6.5 0 1 0 0 13 6.500 6.500 0 0 0 0-13ZM15.500 15.500 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <input
            type="search"
            placeholder={t("Buscar", "Search")}
            aria-label={t("Buscar juegos", "Search games")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="add-games">
          <button
            className="icon-button"
            title={t("Añadir juegos", "Add games")}
            aria-label={
              news.length > 0
                ? `${t("Añadir juegos", "Add games")} (${news.length} ${t("nuevos", "new")})`
                : t("Añadir juegos", "Add games")
            }
            onClick={openScan}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M12 5v14M5 12h14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
            {news.length > 0 && <span className="new-count">{news.length > 99 ? "99+" : news.length}</span>}
          </button>
          {news.some((g) => !hushed.includes(foundId(g))) && (
            <NewGames games={news} onOpen={openScan} onClose={() => setHushed(news.map(foundId))} />
          )}
        </div>
        <button
          className="icon-button language"
          title={t("Switch to English", "Cambiar a español")}
          aria-label={t("Switch to English", "Cambiar a español")}
          onClick={() =>
            setLanguage(lang === "en" ? "es" : "en").then(
              () => location.reload(),
              (e) => setToast(String(e)),
            )
          }
        >
          {lang.toUpperCase()}
        </button>
        {site ? (
          <a className="update" href={site.download}>
            {t("Descargar", "Download")}
          </a>
        ) : update ? (
          <button className="update" disabled={updating} onClick={runUpdate}>
            {updating ? t("Actualizando…", "Updating…") : `${t("Actualizar a", "Update to")} ${update}`}
          </button>
        ) : (
          <button
            className="icon-button"
            title={t("Buscar actualizaciones", "Check for updates")}
            aria-label={t("Buscar actualizaciones", "Check for updates")}
            aria-busy={checking}
            disabled={checking}
            onClick={lookForUpdate}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M20 12a8 8 0 1 1-2.4-5.7M20 3v5h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </nav>

      <main
        className={browsing || showEmulators || showWishlist || !featured ? "browse" : undefined}
        onContextMenu={(e) => {
          const id = (e.target as Element).closest<HTMLElement>("[data-game]")?.dataset.game;
          if (!id) return;
          e.preventDefault();
          setContext({ id, x: e.clientX, y: e.clientY });
        }}
      >
        {data.error && (
          <p className="notice error">{data.error}. {t("Se muestra la última versión válida.", "Showing the last valid version.")}</p>
        )}
        {data.warnings.length > 0 && (
          <details className="notice">
            <summary>{data.warnings.length} {t("aviso(s) en", "warning(s) in")} library.json</summary>
            <ul>
              {data.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </details>
        )}

        {playing.map((g) => (
          <NowPlaying key={g.id} game={g} since={data.running[g.id]} actions={actions} />
        ))}

        {showWishlist ? (
          <Wishlist
            wishes={wishes}
            prices={prices}
            owned={(title) => games.some((g) => sameTitle(g.title, title))}
            onOpen={(w) => setWishId(w.id)}
            onAdd={() => setWishing(true)}
          />
        ) : !featured ? (
          <div className="empty">
            <h1>{t("Tu biblioteca está vacía", "Your library is empty")}</h1>
            <p>
              {t(
                "Gameflix busca en Steam, Epic, GOG y en tus carpetas de juegos y ROMs.",
                "Gameflix looks in Steam, Epic, GOG and your game and ROM folders.",
              )}
            </p>
            <button className="btn primary" onClick={() => setScanning(true)}>
              {t("Buscar mis juegos", "Find my games")}
            </button>
          </div>
        ) : showEmulators ? (
          <>
            <h1 className="page-title">
              {t("Emuladores", "Emulators")}
              <span className="count">{emulatorList.length}</span>
            </h1>
            <div className="emulators">
              {emulatorList.map((e) => (
                <EmulatorCard
                  key={e.emulator.id}
                  {...e}
                  platform={actions.platform}
                  onOpen={() =>
                    openEmulator(e.emulator.id).then(
                      () => setToast(`${t("Abriendo", "Opening")} ${emulatorName(e.emulator.id)}…`),
                      (error) => setToast(String(error)),
                    )
                  }
                />
              ))}
            </div>
          </>
        ) : browsing ? (
          <>
            <h1 className="page-title">
              {current && <ConsoleIcon platform={current} />}
              {[current && platformName(current, names), activeGenre].filter(Boolean).join(" · ") ||
                t("Resultados", "Results")}
              {(words.length > 0 || activeGenre) && <span className="count">{results.length}</span>}
            </h1>
            <div className="track">
              {results.map((g) => (
                <Card key={g.id} game={g} actions={actions} grouped={current !== null} />
              ))}
            </div>
            {results.length === 0 && <p className="meta">{t("Ningún juego coincide.", "No games match.")}</p>}
          </>
        ) : (
          <>
            {playing.length === 0 && (site?.intro ?? <Hero game={featured} actions={actions} />)}
            {recent.length > 0 && (
              <Row title={t("Seguir jugando", "Continue playing")} games={recent.slice(0, 12)} actions={actions} wide />
            )}
            <Row title={t("Añadidos recientemente", "Recently added")} games={newest} actions={actions} />
            {favorites.length > 0 && <Row title={t("Favoritos", "Favorites")} games={favorites} actions={actions} />}
            <div className="platforms">
              {platforms.map((p) => (
                <Row
                  key={p}
                  platform={p}
                  title={platformName(p, names)}
                  games={games.filter((g) => g.platform === p)}
                  actions={actions}
                />
              ))}
            </div>
            {site?.about}
          </>
        )}
      </main>

      {context && contextGame && (
        <GameMenu
          key={`menu:${context.id}`}
          {...context}
          game={contextGame}
          actions={actions}
          onClose={() => setContext(null)}
        />
      )}
      {removing && (
        <RemoveDialog
          key={`remove:${removing.id}`}
          game={removing}
          onRemove={() => {
            setRemoveId(null);
            removeGame(removing.id).then(
              () => setToast(`${removing.title} ${t("eliminado de Gameflix", "removed from Gameflix")}`),
              (e) => setToast(String(e)),
            );
          }}
          onUninstall={() => actions.uninstall(removing)}
          onClose={() => setRemoveId(null)}
        />
      )}
      {uninstalling && (
        <UninstallDialog
          key={`uninstall:${uninstalling.id}`}
          game={uninstalling}
          onUninstall={() => {
            setUninstallId(null);
            uninstallGame(uninstalling.id).then(
              () => setToast(t("Abriendo el desinstalador…", "Opening the uninstaller…")),
              (e) => setToast(String(e)),
            );
          }}
          onFolder={() => {
            setUninstallId(null);
            actions.showFolder(uninstalling);
          }}
          onClose={() => setUninstallId(null)}
        />
      )}
      {openGame && (
        <Details
          key={`details:${openGame.id}`}
          game={openGame}
          actions={actions}
          onClose={() => setOpenId(null)}
        />
      )}
      {/* Antes que los buscadores: se abren encima de este. Cada ventana lleva su prefijo
          en la clave: si dos la comparten, React no quita la de arriba al cerrarla. */}
      {editGame && (
        <EditDialog
          key={`edit:${editGame.id}`}
          game={editGame}
          actions={actions}
          onClose={() => setEditId(null)}
          onDone={(message) => {
            setEditId(null);
            setToast(message);
          }}
        />
      )}
      {infoGame && (
        <InfoDialog
          key={`info:${infoGame.id}`}
          game={infoGame}
          onClose={() => setInfoId(null)}
          onDone={(message) => {
            setInfoId(null);
            setToast(message);
          }}
        />
      )}
      {banner && (
        <BannerDialog
          key={`banner:${banner.key}`}
          target={banner}
          custom={banner.key in data.banners}
          onClose={() => setBanner(null)}
          onDone={(message) => {
            setBanner(null);
            setToast(message);
          }}
        />
      )}
      {scanning && (
        <ScanDialog
          names={names}
          onClose={() => setScanning(false)}
          onDone={(message) => {
            setScanning(false);
            setToast(message);
          }}
        />
      )}
      {askingNow && (
        <MissingDialog
          missing={asking}
          onChange={async () => {
            await lookForMissing();
            void lookForNew();
          }}
          onClose={askLater}
        />
      )}
      {openWish && (
        <WishDetails
          key={`wish:${openWish.id}`}
          wish={openWish}
          price={openWish.steamApp === null ? undefined : prices[openWish.steamApp]}
          onStore={() =>
            void openSteamPage(openWish.steamApp!).catch((e) => setToast(String(e)))
          }
          onRemove={() =>
            removeWish(openWish.id).then(
              () => {
                setWishId(null);
                setToast(`${openWish.title} ${t("ya no está en tu lista", "is no longer on your list")}`);
              },
              (e) => setToast(String(e)),
            )
          }
          onClose={() => setWishId(null)}
        />
      )}
      {wishing && <WishDialog wishes={wishes} onClose={() => setWishing(false)} />}
      {pad && (
        <footer className="hints">
          {(pad === "playstation"
            ? [["✕", t("Elegir", "Select")], ["○", t("Volver", "Back")], ["□", t("Jugar", "Play")], ["△", t("Favorito", "Favorite")], ["L1 R1", t("Sección", "Section")]]
            : [["A", t("Elegir", "Select")], ["B", t("Volver", "Back")], ["X", t("Jugar", "Play")], ["Y", t("Favorito", "Favorite")], ["LB RB", t("Sección", "Section")]]
          ).map(([key, text]) => (
            <span key={key}>
              <b>{key}</b> {text}
            </span>
          ))}
        </footer>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
