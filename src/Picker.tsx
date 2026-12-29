import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { t } from "./i18n";

/** Menú de la barra de arriba: muestra lo elegido y deja quitarlo. */
export function Picker(props: {
  label: string;
  options: { id: string; name: string; count?: number; icon?: ReactNode }[];
  /** Vacío si no hay nada elegido. */
  value: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  onChange: (id: string) => void;
}) {
  const { label, options, value, open, setOpen, onChange } = props;
  const panel = useRef<HTMLDialogElement>(null);

  // Un diálogo modal ya trae Escape, foco atrapado y navegación con mando.
  useLayoutEffect(() => {
    const element = panel.current;
    if (!open || !element) return;
    element.showModal();
    element.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    return () => element.close();
  }, [open]);

  return (
    <div className="picker" style={{ "--anchor": `--menu-${label.toLowerCase()}` } as CSSProperties}>
      <button
        className="tab"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-current={value !== ""}
        onClick={() => setOpen(true)}
      >
        <span>{options.find((o) => o.id === value)?.name ?? label}</span>
        <svg viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
      {value && (
        <button className="picker-clear" aria-label={`${t("Quitar", "Clear")} ${label}`} onClick={() => onChange("")}>
          ✕
        </button>
      )}
      {/* Siempre montado: si se quitara al cerrar, no devolvería el foco al botón. */}
      <dialog
        ref={panel}
        className="picker-panel"
        aria-label={label}
        onCancel={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      >
        <div className="picker-options">
          {options.map((o) => (
            <button
              key={o.id}
              aria-pressed={o.id === value}
              onClick={() => {
                setOpen(false);
                onChange(o.id);
              }}
            >
              {o.icon}
              <span>{o.name}</span>
              {o.count !== undefined && <small>{o.count}</small>}
            </button>
          ))}
        </div>
      </dialog>
    </div>
  );
}
