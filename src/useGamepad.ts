import { useEffect, useRef, useState } from "react";

type Direction = "up" | "down" | "left" | "right";

export interface PadActions {
  back: () => void;
  play: (gameId: string) => void;
  favorite: (gameId: string) => void;
  /** Pasa a la sección anterior (-1) o siguiente (1). */
  section: (step: number) => void;
  fullscreen: () => void;
}

export type PadKind = "xbox" | "playstation";

const FIRST_REPEAT = 380;
const NEXT_REPEAT = 120;
const STICK = 0.55;

const topDialog = () => [...document.querySelectorAll<HTMLElement>("dialog[open]")].pop();

function targets(root: ParentNode) {
  const selector = "button:not(:disabled):not([tabindex='-1']), input, textarea, summary, a[href]";
  return [...root.querySelectorAll<HTMLElement>(selector)].filter(
    (e) => !e.matches(".card-warning, .row .link") && e.getClientRects().length > 0,
  );
}

const region = (e: Element) => e.closest("dialog, nav, main");

function focus(element: HTMLElement | undefined) {
  if (!element) return;
  element.focus({ preventScroll: true });
  if (!element.closest("nav")) {
    element.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }
}

export function focusFirst() {
  const root = topDialog() ?? document.querySelector("main") ?? document;
  focus(
    root.querySelector<HTMLElement>(".primary:not(:disabled)") ??
      root.querySelector<HTMLElement>(".card-open, .emulator:not(:disabled)") ??
      targets(root)[0],
  );
}

/** Mueve el foco al elemento más cercano en esa dirección. */
export function move(direction: Direction) {
  const dialog = topDialog();
  const current = document.activeElement as HTMLElement | null;
  if (!current || current === document.body || (dialog && !dialog.contains(current))) {
    focusFirst();
    return;
  }
  const from = current.getBoundingClientRect();
  const horizontal = direction === "left" || direction === "right";
  const sign = direction === "right" || direction === "down" ? 1 : -1;

  const nearest = (candidates: HTMLElement[]) => {
    let best: HTMLElement | undefined;
    let bestScore = Infinity;
    for (const element of candidates) {
      if (element === current) continue;
      const to = element.getBoundingClientRect();
      const [ahead, gap, offset] = horizontal
        ? [
            (to.left + to.right - from.left - from.right) / 2,
            Math.max(0, to.top - from.bottom, from.top - to.bottom),
            Math.abs(to.top + to.bottom - from.top - from.bottom) / 2,
          ]
        : [
            (to.top + to.bottom - from.top - from.bottom) / 2,
            Math.max(0, to.left - from.right, from.left - to.right),
            Math.abs(to.left + to.right - from.left - from.right) / 2,
          ];
      // En horizontal no se salta de fila; en vertical, lo de la misma fila no cuenta.
      if (horizontal && gap > 0) continue;
      const beside = !horizontal && to.top < from.bottom - 4 && to.bottom > from.top + 4;
      if (ahead * sign < 4 || beside) continue;
      const score = ahead * sign + gap * 2 + offset * 0.3;
      if (score < bestScore) [best, bestScore] = [element, score];
    }
    return best;
  };

  const all = targets(dialog ?? document);
  // La barra superior está fija: solo se entra en ella cuando no queda nada más arriba.
  const here = nearest(all.filter((e) => region(e) === region(current)));
  if (here) focus(here);
  else if (!dialog && direction === "up") focus(nearest(all));
  else if (!dialog && direction === "down" && current.closest("nav")) focusFirst();
}

function press(element: Element | null) {
  if (element instanceof HTMLElement && element !== document.body) {
    element.click();
  } else {
    focusFirst();
  }
}

/** Navegación con mando y flechas. Devuelve el tipo de mando si se está usando. */
export function useGamepad(actions: PadActions) {
  const [kind, setKind] = useState<PadKind | null>(null);
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  useEffect(() => {
    let frame = 0;
    const held = new Map<string, number>();

    const focusedGame = () =>
      document.activeElement?.closest<HTMLElement>("[data-game]")?.dataset.game;

    const run = (name: string) => {
      const act = latest.current;
      const game = focusedGame();
      switch (name) {
        case "up":
        case "down":
        case "left":
        case "right":
          return move(name);
        case "a":
          return press(document.activeElement);
        case "b":
          return act.back();
        case "x":
          return game && act.play(game);
        case "y":
          return game && act.favorite(game);
        case "lb":
          return topDialog() || act.section(-1);
        case "rb":
          return topDialog() || act.section(1);
        case "view":
          return act.fullscreen();
      }
    };

    // Solo se lee el mando con la ventana delante y un mando conectado: hacerlo
    // siempre gasta casi un núcleo, que le hace falta al juego.
    let resumed = true;
    const poll = (now: number) => {
      const pad = navigator.getGamepads().find((p) => p?.connected);
      if (!pad || !document.hasFocus()) return stop();
      frame = requestAnimationFrame(poll);
      const button = (i: number) => pad.buttons[i]?.pressed ?? false;
      const [x = 0, y = 0, , scroll = 0] = pad.axes;
      const vertical = Math.abs(y) >= Math.abs(x);
      const state: Record<string, boolean> = {
        up: button(12) || (vertical && y < -STICK),
        down: button(13) || (vertical && y > STICK),
        left: button(14) || (!vertical && x < -STICK),
        right: button(15) || (!vertical && x > STICK),
        a: button(0),
        b: button(1),
        x: button(2),
        y: button(3),
        lb: button(4),
        rb: button(5),
        view: button(8),
      };
      // Lo que ya venía pulsado al volver del juego se registra sin actuar.
      const active = !resumed;
      resumed = false;
      for (const [name, down] of Object.entries(state)) {
        if (!down) {
          held.delete(name);
          continue;
        }
        const due = held.get(name);
        const repeats = ["up", "down", "left", "right"].includes(name);
        if (due === undefined) held.set(name, now + FIRST_REPEAT);
        else if (repeats && now >= due) held.set(name, now + NEXT_REPEAT);
        else continue;
        if (!active) continue;
        setKind(/054c|playstation|dualsense|dualshock/i.test(pad.id) ? "playstation" : "xbox");
        run(name);
      }
      if (active && Math.abs(scroll) > 0.2) {
        const dialog = topDialog();
        (dialog?.querySelector(".details-body") ?? dialog ?? window).scrollBy(0, scroll * 18);
      }
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const start = () => {
      if (frame) return;
      held.clear();
      resumed = true;
      frame = requestAnimationFrame(poll);
    };
    start();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        latest.current.fullscreen();
        return;
      }
      const direction = /^Arrow(Up|Down|Left|Right)$/.exec(e.key)?.[1].toLowerCase();
      if (!direction || e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as Element;
      const typing = target.matches("input") && (direction === "left" || direction === "right");
      if (typing) return;
      e.preventDefault();
      move(direction as Direction);
    };
    const onMouse = (e: MouseEvent) => {
      if (e.movementX || e.movementY) setKind(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousemove", onMouse);
    window.addEventListener("focus", start);
    window.addEventListener("blur", stop);
    window.addEventListener("gamepadconnected", start);
    return () => {
      stop();
      window.removeEventListener("focus", start);
      window.removeEventListener("blur", stop);
      window.removeEventListener("gamepadconnected", start);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousemove", onMouse);
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle("pad", kind !== null);
  }, [kind]);

  return kind;
}
