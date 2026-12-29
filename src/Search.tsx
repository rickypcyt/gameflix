import { useCallback, useEffect, useRef, useState } from "react";
import { searchInfo, type Candidate, type Source } from "./api";
import { t } from "./i18n";

const SOURCES: { id: Source; name: string }[] = [
  { id: "steam", name: "Steam" },
  { id: "microsoft", name: "Microsoft Store" },
  { id: "nintendo", name: "Nintendo" },
  { id: "libretro", name: "Libretro" },
  { id: "wikipedia", name: "Wikipedia" },
];

type Results = Partial<Record<Source, Candidate[] | string>>;

/** Busca un juego en todas las fuentes a la vez. Sin texto inicial, espera a `search`. */
export function useSearch(platform: string, initial = "") {
  const [results, setResults] = useState<Results | null>(null);
  const latest = useRef(0);

  const search = useCallback(
    (text: string) => {
      const turn = ++latest.current;
      setResults({});
      // Cada fuente aparece en cuanto responde, sin esperar a las demás.
      for (const { id } of SOURCES) {
        searchInfo(id, text, platform)
          .catch(String)
          .then((found) => {
            if (turn === latest.current) setResults((r) => ({ ...r, [id]: found }));
          });
      }
    },
    [platform],
  );

  useEffect(() => {
    if (initial) search(initial);
  }, [search, initial]);

  const pending = SOURCES.filter((s) => results?.[s.id] === undefined);
  const found = SOURCES.flatMap((s) => {
    const list = results?.[s.id];
    return Array.isArray(list) ? list.filter((c) => c.meta.cover) : [];
  });
  const failed = SOURCES.filter((s) => typeof results?.[s.id] === "string");
  /** Qué está pasando. Recibe lo que se dice cuando hay resultados y cuando no. */
  const status = (some: string, none: string) =>
    results &&
    [
      pending.length > 0
        ? `${t("Buscando en", "Searching")} ${pending.map((s) => s.name).join(", ")}…`
        : found.length > 0
          ? some
          : none,
      ...failed.map((s) => `${s.name}: ${results[s.id]}.`),
    ].join(" ");

  return { search, found, status };
}

export function Candidates(props: {
  found: Candidate[];
  disabled: (candidate: Candidate) => boolean;
  /** Se muestra en lugar de la fuente y el año. */
  note?: (candidate: Candidate) => string | null;
  onChoose: (candidate: Candidate) => void;
}) {
  const { found, disabled, note, onChoose } = props;
  return (
    <div className="candidates">
      {found.map((c, i) => (
        <button
          key={c.source + i}
          className="candidate"
          disabled={disabled(c)}
          onClick={() => onChoose(c)}
        >
          <img src={c.meta.cover} alt="" loading="lazy" />
          <strong>{c.title}</strong>
          <small>
            {note?.(c) ??
              [SOURCES.find((s) => s.id === c.source)?.name, c.meta.year].filter(Boolean).join(" · ")}
          </small>
        </button>
      ))}
    </div>
  );
}
