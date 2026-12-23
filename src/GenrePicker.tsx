import { useLayoutEffect, useRef } from "react";

export function GenrePicker(props: {
  genres: { name: string; count: number }[];
  total: number;
  value: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  onChange: (genre: string) => void;
}) {
  const { genres, total, value, open, setOpen, onChange } = props;
  const panel = useRef<HTMLDialogElement>(null);

  // Un diálogo modal ya trae Escape, foco atrapado y navegación con mando.
  useLayoutEffect(() => {
    const element = panel.current;
    if (!open || !element) return;
    element.showModal();
    element.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    return () => element.close();
  }, [open]);

  const option = (label: string, count: number, genre: string) => (
    <button
      key={genre}
      aria-pressed={genre === value}
      onClick={() => {
        setOpen(false);
        onChange(genre);
      }}
    >
      {label} <small>{count}</small>
    </button>
  );

  return (
    <div className="genre">
      <button
        className="genre-open"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-active={value !== ""}
        onClick={() => setOpen(true)}
      >
        <span>{value || "Géneros"}</span>
        <svg viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      {value && (
        <button className="genre-clear" aria-label="Quitar género" onClick={() => onChange("")}>
          ✕
        </button>
      )}
      {/* Siempre montado: si se quitara al cerrar, no devolvería el foco al botón. */}
      <dialog
        ref={panel}
        className="genre-panel"
        aria-label="Géneros"
        onCancel={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      >
        <div className="genre-options">
          {option("Todos", total, "")}
          {genres.map((g) => option(g.name, g.count, g.name))}
        </div>
      </dialog>
    </div>
  );
}
