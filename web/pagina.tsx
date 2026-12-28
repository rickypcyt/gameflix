import "./motor";
import "../src/styles.css";
import "./pagina.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App";
import { GAMES } from "./juegos";

const REPO = "https://github.com/rickypcyt/gameflix";
const DOWNLOAD = `${REPO}/releases/latest`;
const SHOWN = ["elden-ring", "hades", "red-dead-2", "hollow-knight", "cyberpunk", "outer-wilds"]
  .map((id) => GAMES.find((g) => g.id === id)!);

/** El sitio del juego destacado: aquí se presenta la propia app. */
function Intro() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => document.hidden || setIndex((i) => (i + 1) % SHOWN.length), 7000);
    return () => clearInterval(timer);
  }, []);
  // Solo se cargan el banner actual y el siguiente.
  const near = [index, (index + 1) % SHOWN.length, (index + SHOWN.length - 1) % SHOWN.length];
  return (
    <section className="hero intro">
      {SHOWN.map((g, i) =>
        near.includes(i) ? (
          <img key={g.id} className="hero-image" src={g.hero!} alt="" data-on={i === index} />
        ) : null,
      )}
      <div className="hero-content">
        <h1>Todos tus juegos en una pantalla</h1>
        <p>
          Gameflix junta Steam, Epic, GOG, juegos sueltos y ROMs con sus emuladores. Eliges una
          carátula y juegas.
        </p>
        <div className="buttons">
          <a className="btn primary" href={DOWNLOAD}>
            Descargar para Windows
          </a>
          <a className="btn" href={REPO}>
            Ver en GitHub
          </a>
        </div>
        <p className="meta">Gratis. Esta página es la app funcionando: abre un juego y dale a Jugar.</p>
      </div>
    </section>
  );
}

function About() {
  return (
    <section className="about" id="info">
      <div className="about-features">
        <div>
          <h2>Encuentra lo que ya tienes</h2>
          <p>
            Busca en Steam, Epic, GOG y las carpetas que elijas, une cada ROM con su emulador y te
            enseña la lista antes de añadir nada. Pruébalo con el botón + de arriba.
          </p>
        </div>
        <div>
          <h2>Pone las carátulas él solo</h2>
          <p>
            Portadas, banners y datos salen de Steam, Nintendo, Microsoft y otras fuentes. Si algo no
            te gusta, lo cambias desde la ficha del juego.
          </p>
        </div>
        <div>
          <h2>Se maneja desde el sofá</h2>
          <p>
            Con mando de Xbox o PlayStation, con las flechas o con el ratón. Si tienes un mando
            conectado, esta página también responde.
          </p>
        </div>
      </div>
      <div className="about-faq">
        <h2>Antes de descargarlo</h2>
        <details>
          <summary>¿Trae juegos o ROMs?</summary>
          <p>
            No. Abre lo que ya tienes en tu PC. No incluye ni descarga juegos, ROMs, BIOS ni
            emuladores. Los de este demo son solo un ejemplo.
          </p>
        </details>
        <details>
          <summary>Windows avisa al instalarlo, ¿es normal?</summary>
          <p>
            Sí. El instalador no tiene firma de Microsoft. Pulsa «Más información» y «Ejecutar de todas
            formas». Si prefieres mirarlo antes, el código está en GitHub.
          </p>
        </details>
        <details>
          <summary>¿Qué emuladores reconoce?</summary>
          <p>
            Dolphin, PCSX2, DuckStation, PPSSPP, Eden, Citron, yuzu, Ryujinx, Azahar, Lime3DS, Citra,
            melonDS, DeSmuME, Cemu, mGBA, VisualBoyAdvance-M, Snes9x, Mesen, Project64, Flycast, xemu y
            Xenia. RetroArch y los juegos de PS3 no se detectan solos.
          </p>
        </details>
        <details>
          <summary>¿Dónde se guarda mi biblioteca?</summary>
          <p>
            En tu equipo, sin cuentas. Es un archivo de texto en Documentos que puedes editar tú o
            pedirle a un asistente como Claude que lo haga.
          </p>
        </details>
      </div>
      <div className="about-end">
        <a className="btn primary" href={DOWNLOAD}>
          Descargar para Windows
        </a>
        <p className="meta">
          Proyecto personal, sin relación con Netflix ni con las marcas que aparecen. Las carátulas
          pertenecen a sus dueños y se cargan desde
          Steam, Nintendo y libretro-thumbnails. Precios de CheapShark.
        </p>
      </div>
    </section>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App site={{ intro: <Intro />, about: <About />, download: DOWNLOAD }} />
  </StrictMode>,
);
