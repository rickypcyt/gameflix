import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { findUninstaller, type Game, type Uninstaller } from "./api";
import { Modal, type Actions } from "./components";
import { t } from "./i18n";

/** Las ROMs no se instalan. */
const canUninstall = (game: Game) => game.launch.some((l) => !l.emulator);

/** Menú del clic derecho sobre un juego. */
export function GameMenu(props: {
  game: Game;
  x: number;
  y: number;
  actions: Actions;
  onClose: () => void;
}) {
  const { game, x, y, actions, onClose } = props;
  const panel = useRef<HTMLDialogElement>(null);

  // Un diálogo modal ya trae Escape, foco atrapado y navegación con mando.
  useLayoutEffect(() => {
    const element = panel.current!;
    element.showModal();
    // Junto al ratón, sin salirse de la ventana.
    const fit = (at: number, size: number, room: number) => Math.max(8, Math.min(at, room - size - 8));
    element.style.left = `${fit(x, element.offsetWidth, document.documentElement.clientWidth)}px`;
    element.style.top = `${fit(y, element.offsetHeight, innerHeight)}px`;
    return () => element.close();
  }, [x, y]);

  const running = actions.isRunning(game);
  const items: [string, (g: Game) => void, string?][] = [
    ...(running ? [] : [[t("Jugar", "Play"), (g) => actions.play(g)] as [string, (g: Game) => void]]),
    [t("Ver ficha", "View details"), actions.open],
    [
      actions.stateOf(game).favorite
        ? t("Quitar de favoritos", "Remove from favorites")
        : t("Añadir a favoritos", "Add to favorites"),
      actions.toggleFavorite,
    ],
    [t("Editar", "Edit"), actions.edit],
    [t("Abrir carpeta", "Open folder"), actions.showFolder],
    ...(running || !canUninstall(game)
      ? []
      : [[t("Desinstalar…", "Uninstall…"), actions.uninstall] as [string, (g: Game) => void]]),
    ...(running ? [] : [[t("Eliminar", "Remove"), actions.remove, "remove"] as [string, (g: Game) => void, string]]),
  ];
  return (
    <dialog
      ref={panel}
      className="game-menu"
      aria-label={game.title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onContextMenu={(e) => {
        e.preventDefault();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div>
        {items.map(([label, action, className]) => (
          <button
            key={label}
            className={className}
            onClick={() => {
              onClose();
              action(game);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </dialog>
  );
}

/** Pide confirmar antes de quitar un juego de la biblioteca. */
export function RemoveDialog(props: {
  game: Game;
  onRemove: () => void;
  onUninstall: () => void;
  onClose: () => void;
}) {
  const { game, onRemove, onUninstall, onClose } = props;
  const title = `${t("Eliminar", "Remove")} ${game.title}`;
  return (
    <Modal
      label={title}
      style={{ width: "min(500px, 92vw)" }}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t("Cancelar", "Cancel")}
          </button>
          <span className="space" />
          {canUninstall(game) && (
            <button className="btn" onClick={onUninstall}>
              {t("Desinstalar del PC…", "Uninstall from PC…")}
            </button>
          )}
          <button className="btn danger" onClick={onRemove}>
            {t("Eliminar", "Remove")}
          </button>
        </>
      }
    >
      <div className="remove-ask">
        <h2>{title}</h2>
        <p>
          {t(
            "Dejará de salir en Gameflix. El juego y tus partidas no se borran del PC.",
            "It will no longer show in Gameflix. The game and your saves stay on your PC.",
          )}
        </p>
      </div>
    </Modal>
  );
}

/** Enseña el desinstalador encontrado y pide confirmar antes de abrirlo. */
export function UninstallDialog(props: {
  game: Game;
  onUninstall: () => void;
  onFolder: () => void;
  onClose: () => void;
}) {
  const { game, onUninstall, onFolder, onClose } = props;
  /** `undefined` mientras se busca. */
  const [found, setFound] = useState<Uninstaller | null | undefined>();
  useEffect(() => {
    let current = true;
    findUninstaller(game.id).then(
      (result) => current && setFound(result),
      () => current && setFound(null),
    );
    return () => void (current = false);
  }, [game.id]);

  const title = `${t("Desinstalar", "Uninstall")} ${game.title}`;
  return (
    <Modal
      label={title}
      style={{ width: "min(560px, 92vw)" }}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t("Cancelar", "Cancel")}
          </button>
          <span className="space" />
          {found === null ? (
            <button className="btn" onClick={onFolder}>
              {t("Abrir carpeta", "Open folder")}
            </button>
          ) : (
            <button className="btn danger" disabled={!found} onClick={onUninstall}>
              {t("Abrir desinstalador", "Open uninstaller")}
            </button>
          )}
        </>
      }
    >
      <div className="remove-ask">
        <h2>{title}</h2>
        {found === undefined ? (
          <p>{t("Buscando su desinstalador…", "Looking for its uninstaller…")}</p>
        ) : found === null ? (
          <p>
            {game.platform === "epic"
              ? t(
                  "No encuentro su desinstalador. Desinstálalo desde la biblioteca de Epic Games.",
                  "I can't find its uninstaller. Uninstall it from the Epic Games library.",
                )
              : t(
                  "No encuentro su desinstalador. Muchos juegos sueltos no traen: se quitan borrando su carpeta.",
                  "I can't find its uninstaller. Many standalone games don't have one: you remove them by deleting their folder.",
                )}
          </p>
        ) : (
          <>
            <p>
              {found.place
                ? t(
                    "Se abrirá este desinstalador. Comprueba que es el del juego:",
                    "This uninstaller will open. Check that it is the game's:",
                  )
                : t("Steam te pedirá que lo confirmes.", "Steam will ask you to confirm.")}
            </p>
            {found.place && (
              <p className="uninstaller">
                {found.name && <strong>{found.name}</strong>}
                {found.place}
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
