import type { ReactNode } from "react";
import type { Game } from "./api";
import { t } from "./i18n";

type Family = "gc" | "switch" | "ps" | "3ds" | "xbox" | "plain";

const FAMILIES: Record<string, Family> = {
  gamecube: "gc",
  wii: "gc",
  switch: "switch",
  ps1: "ps",
  ps2: "ps",
  psp: "ps",
  "3ds": "3ds",
};

/** Colores [fondo, letra] de los botones de cada mando. */
const FACES: Partial<Record<Family, Record<string, [string, string]>>> = {
  gc: { A: ["#12a88a", "#fff"], B: ["#dc3545", "#fff"], X: ["#c7cad2", "#23242b"], Y: ["#c7cad2", "#23242b"] },
  switch: { A: ["#33343d", "#fff"], B: ["#33343d", "#fff"], X: ["#33343d", "#fff"], Y: ["#33343d", "#fff"] },
  "3ds": { A: ["#d83a3f", "#fff"], B: ["#eab308", "#231c00"], X: ["#2f7fe0", "#fff"], Y: ["#2f9e57", "#fff"] },
  xbox: { A: ["#24262d", "#7ed957"], B: ["#24262d", "#ff5d5d"], X: ["#24262d", "#58a6ff"], Y: ["#24262d", "#ffd23f"] },
};
const PLAIN: [string, string] = ["#e4e6ec", "#23242b"];

const PS_SHAPES: Record<string, ReactNode> = {
  "✕": <path d="m16 16 16 16M32 16 16 32" stroke="#8ab8f0" />,
  "○": <circle cx="24" cy="24" r="9.5" stroke="#ff6b74" />,
  "□": <rect x="15.5" y="15.5" width="17" height="17" stroke="#ec9ad6" />,
  "△": <path d="M24 13.5 34 31H14Z" stroke="#4fd6b4" />,
};

/** En `library.json` los botones se llaman siempre en español. */
const ENGLISH: Record<string, string> = {
  cruceta: "D-pad",
  stick: "Stick",
  "stick izquierdo": "Left stick",
  "stick derecho": "Right stick",
  "pulsar stick izquierdo": "Press left stick",
  "pulsar stick derecho": "Press right stick",
  "pantalla táctil": "Touch screen",
  agitar: "Shake",
  menú: "Menu",
  vista: "View",
  ratón: "Mouse",
  "clic derecho": "Right click",
};
const inputName = (name: string) => t(name, ENGLISH[name.toLowerCase()] ?? name);

function Svg({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <svg className="pad-button" viewBox={wide ? "0 0 64 48" : "0 0 48 48"} role="img" aria-label={inputName(label)}>
      {children}
    </svg>
  );
}

const Text = (props: { x?: number; y?: number; size: number; fill: string; children: ReactNode }) => (
  <text
    x={props.x ?? 24}
    y={props.y ?? 24}
    fontSize={props.size}
    fill={props.fill}
    fontWeight="800"
    textAnchor="middle"
    dominantBaseline="central"
  >
    {props.children}
  </text>
);

function Round({ label, face, r = 20 }: { label: string; face: [string, string]; r?: number }) {
  return (
    <Svg label={label}>
      <circle cx="24" cy="26" r={r} fill="#0007" />
      <circle cx="24" cy="24" r={r} fill={face[0]} stroke="#fff3" strokeWidth="1.5" />
      <Text size={label.length > 1 ? 15 : 22} fill={face[1]}>
        {label}
      </Text>
    </Svg>
  );
}

function Stick({ label, letter, color, press }: { label: string; letter?: string; color: string; press?: boolean }) {
  return (
    <Svg label={label}>
      <circle cx="24" cy="24" r="21" fill="#101116" stroke="#4b4d59" strokeWidth="2" />
      {!press && (
        <path d="m24 4 3.5 4h-7ZM24 44l3.5-4h-7ZM4 24l4-3.5v7ZM44 24l-4-3.5v7Z" fill="#fff" />
      )}
      <circle cx="24" cy="24" r="12.5" fill={color} stroke="#0005" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="8" fill="none" stroke="#0003" strokeWidth="1.5" />
      {press ? (
        <path d="M24 17v11m-5-4.5 5 5 5-5" fill="none" stroke="#111" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        letter && (
          <Text size={13} fill="#111">
            {letter}
          </Text>
        )
      )}
    </Svg>
  );
}

const DPad = ({ label }: { label: string }) => (
  <Svg label={label}>
    <path
      d="M17.5 5h13a2 2 0 0 1 2 2v8.500h8.500a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-8.500V41a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-8.500H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h8.500V7a2 2 0 0 1 2-2Z"
      fill="#33343d"
      stroke="#fff4"
      strokeWidth="1.5"
    />
    <path d="m24 8.500 3.500 4.500h-7ZM24 39.500l3.500-4.500h-7ZM8.500 24l4.500-3.500v7ZM39.500 24 35 20.500v7Z" fill="#fff" />
  </Svg>
);

function Shoulder({ label, face }: { label: string; face: [string, string] }) {
  const right = /^(R|ZR)/.test(label);
  return (
    <Svg label={label} wide>
      <g transform={right ? "matrix(-1 0 0 1 64 0)" : undefined}>
        <path d="M6 38V25C6 14 15 9 27 9h27a4 4 0 0 1 4 4v25a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4Z" fill="#0007" />
        <path d="M6 36V23C6 12 15 7 27 7h27a4 4 0 0 1 4 4v25a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4Z" fill={face[0]} stroke="#fff3" strokeWidth="1.5" />
      </g>
      <Text x={32} size={19} fill={face[1]}>
        {label}
      </Text>
    </Svg>
  );
}

const Pill = ({ label, text }: { label: string; text: string }) => (
  <Svg label={label} wide>
    <rect x="3" y="14" width="58" height="22" rx="11" fill="#33343d" stroke="#fff4" strokeWidth="1.500" />
    <Text x={32} y={25} size={12} fill="#fff">
      {text}
    </Text>
  </Svg>
);

const Touch = ({ label }: { label: string }) => (
  <Svg label={label} wide>
    <rect x="6" y="6" width="52" height="36" rx="5" fill="#33343d" stroke="#fff4" strokeWidth="1.500" />
    <rect x="11" y="11" width="42" height="26" rx="2" fill="#8fd3ff" />
    <circle cx="30" cy="23" r="8" fill="none" stroke="#fff" strokeWidth="2" />
    <path d="m30 23 12 5-5 2-2 5Z" fill="#16161c" stroke="#fff" strokeWidth="1.200" />
  </Svg>
);

const Shake = ({ label }: { label: string }) => (
  <Svg label={label}>
    <rect x="17" y="7" width="14" height="34" rx="4" fill="#f1f2f6" stroke="#9a9cab" strokeWidth="1.500" />
    <circle cx="24" cy="21" r="3.200" fill="#c9ccd6" />
    <path d="M24 10.500v5m-2.500-2.500h5" stroke="#8a8d9b" strokeWidth="2" />
    <path d="M11 16q-4 8 0 16M37 16q4 8 0 16M6 13q-5 11 0 22M42 13q5 11 0 22" fill="none" stroke="#ffb703" strokeWidth="2.200" strokeLinecap="round" />
  </Svg>
);

/** Dibujo del botón, o `null` si no es un botón conocido. */
function buttonIcon(name: string, family: Family): ReactNode {
  const face = FACES[family]?.[name] ?? PLAIN;
  const shoulder: [string, string] =
    family === "gc" ? ["#a9acb8", "#1b1c22"] : family === "plain" ? PLAIN : ["#33343d", "#fff"];
  if (PS_SHAPES[name]) {
    return (
      <Svg label={name}>
        <circle cx="24" cy="26" r="20" fill="#0007" />
        <circle cx="24" cy="24" r="20" fill="#24262d" stroke="#fff3" strokeWidth="1.500" />
        <g fill="none" strokeWidth="3.200" strokeLinecap="round" strokeLinejoin="round">
          {PS_SHAPES[name]}
        </g>
      </Svg>
    );
  }
  if (/^[ABXY]$/.test(name)) return <Round label={name} face={face} r={family === "gc" && name === "B" ? 16 : 20} />;
  if (/^[12]$/.test(name)) return <Round label={name} face={["#f1f2f6", "#3a6ea8"]} />;
  if (name === "+" || name === "−") return <Round label={name} face={["#33343d", "#fff"]} r={17} />;
  if (family === "gc" && name === "Z") return <Shoulder label="Z" face={["#5b54d6", "#fff"]} />;
  if (/^(L|R|ZL|ZR|L1|L2|R1|R2|LB|RB|LT|RT)$/.test(name)) return <Shoulder label={name} face={shoulder} />;
  if (/^cruceta$/i.test(name)) return <DPad label={name} />;
  if (/^Stick( izquierdo)?$/.test(name)) return <Stick label={name} color="#c7cad2" letter={family === "switch" ? "L" : undefined} />;
  if (name === "Stick C") return <Stick label={name} color="#f6c915" letter="C" />;
  if (name === "Stick derecho") return <Stick label={name} color="#c7cad2" letter="R" />;
  if (/^Pulsar stick/.test(name)) return <Stick label={name} color="#c7cad2" press />;
  if (/^(Start|Select)$/.test(name)) return <Pill label={name} text={name.toUpperCase()} />;
  if (name === "Menú") return <Pill label={name} text="☰" />;
  if (name === "Vista") return <Pill label={name} text="⧉" />;
  if (name === "Pantalla táctil") return <Touch label={name} />;
  if (name === "Agitar") return <Shake label={name} />;
  return null;
}

const KEYS: Record<string, [string, string]> = {
  Espacio: [t("Espacio", "Space"), "space"],
  Enter: ["Enter ↵", "mid"],
  Retroceso: [t("⟵ Borrar", "⟵ Back"), "mid"],
  Shift: ["⇧ Shift", "mid"],
  "Shift izq.": ["⇧ Shift", "mid"],
  Escape: ["Esc", ""],
};

const Key = ({ name }: { name: string }) => {
  const [text, size] = KEYS[name] ?? [name, name.length > 2 ? "mid" : ""];
  return <kbd className={`key ${size}`}>{text}</kbd>;
};

const Mouse = ({ label, right }: { label: string; right?: boolean }) => (
  <Svg label={label}>
    <rect x="12" y="4" width="24" height="40" rx="12" fill="#f4f5f9" stroke="#9a9cab" strokeWidth="2" />
    {right && <path d="M24 5a11 11 0 0 1 11 11v4H24Z" fill="#e5383b" />}
    <path d="M12 20h24M24 5v15" stroke="#9a9cab" strokeWidth="1.600" />
    {!right && <rect x="22" y="9" width="4" height="8" rx="2" fill="#5b5d6a" />}
  </Svg>
);

/** La tecla, el grupo de teclas, el ratón o el botón del mando que se pulsa. */
function Input({ name }: { name: string }) {
  const pad = /^Mando: (.+)$/.exec(name)?.[1];
  if (pad) return buttonIcon(pad, "xbox") ?? <Key name={pad} />;
  if (name === "Ratón") return <Mouse label={name} />;
  if (name === "Clic derecho") return <Mouse label={name} right />;
  const keys = name === "Flechas" ? ["↑", "←", "↓", "→"] : name.split(/ \/ | (?=\S( |$))/).filter((k) => k?.trim());
  const cross = keys.length === 4 && keys.every((k) => k.length === 1 && !/\d/.test(k));
  return (
    <span className={cross ? "keys-cross" : "keys-row"}>
      {keys.map((k) => (
        <Key key={k} name={k} />
      ))}
    </span>
  );
}

/** Cada acción puede ser "botón · qué hace" o solo el botón. */
export function Controls({ game }: { game: Game }) {
  const family = FAMILIES[game.platform] ?? "plain";
  const all = game.controls.map(([key, action]) => {
    const [button, ...does] = action.split(" · ");
    return { key, button, does: does.join(" · "), icon: buttonIcon(button, family) };
  });
  // Si se sabe qué hacen algunos, los demás se apartan para no estorbar.
  const useful = all.filter((c) => c.does || !c.icon);
  const main = useful.length > 0 ? useful : all;
  const rest = all.filter((c) => !main.includes(c));
  const list = (items: typeof all, className: string) => (
    <ul className={className}>
      {items.map((c) => (
        <li key={c.key}>
          <span className="input">
            <Input name={c.key} />
          </span>
          {c.icon && (
            <>
              <span className="arrow-to" aria-hidden="true" />
              <span className="output">{c.icon}</span>
            </>
          )}
          <span className="does">{c.does || (c.button.length > 2 ? inputName(c.button) : t(`Botón ${c.button}`, `${c.button} button`))}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="pad-map">
      {list(main, "binds")}
      {rest.length > 0 && (
        <>
          <h2>{t("Otros botones", "Other buttons")}</h2>
          {list(rest, "binds small")}
        </>
      )}
    </div>
  );
}
