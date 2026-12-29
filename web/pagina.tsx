import "./idioma";
import "./motor";
import "../src/styles.css";
import "./pagina.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App";
import { t } from "../src/i18n";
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
        <h1>{t("Todos tus juegos en una pantalla", "All your games on one screen")}</h1>
        <p>
            {t(
              "Gameflix junta Steam, Epic, GOG, juegos sueltos y ROMs con sus emuladores. Eliges una carátula y juegas.",
              "Gameflix brings together Steam, Epic, GOG, standalone games and ROMs with their emulators. Pick a cover and play.",
            )}
          </p>
        <div className="buttons">
          <a className="btn primary" href={DOWNLOAD}>{t("Descargar para Windows", "Download for Windows")}</a>
          <a className="btn" href={REPO}>{t("Ver en GitHub", "View on GitHub")}</a>
        </div>
        <p className="meta">
            {t(
              "Gratis. Esta página es la app funcionando: abre un juego y dale a Jugar.",
              "Free. This page is the app running: open a game and press Play.",
            )}
          </p>
      </div>
    </section>
  );
}

function About() {
  return (
    <section className="about" id="info">
      <div className="about-features">
        <div>
          <h2>{t("Encuentra lo que ya tienes", "Finds what you already have")}</h2>
          <p>
            {t(
              "Busca en Steam, Epic, GOG y las carpetas que elijas, une cada ROM con su emulador y te enseña la lista antes de añadir nada. Pruébalo con el botón + de arriba.",
              "It looks in Steam, Epic, GOG and the folders you choose, matches each ROM with its emulator and shows you the list before adding anything. Try it with the + button above.",
            )}
          </p>
        </div>
        <div>
          <h2>{t("Pone las carátulas él solo", "Adds the covers by itself")}</h2>
          <p>
            {t(
              "Portadas, banners y datos salen de Steam, Nintendo, Microsoft y otras fuentes. Si algo no te gusta, lo cambias desde la ficha del juego.",
              "Covers, banners and info come from Steam, Nintendo, Microsoft and other sources. If you don't like something, change it from the game's page.",
            )}
          </p>
        </div>
        <div>
          <h2>{t("Se maneja desde el sofá", "Works from the couch")}</h2>
          <p>
            {t(
              "Con mando de Xbox o PlayStation, con las flechas o con el ratón. Si tienes un mando conectado, esta página también responde.",
              "With an Xbox or PlayStation controller, the arrow keys or the mouse. If you have a controller connected, this page responds too.",
            )}
          </p>
        </div>
      </div>
      <div className="about-faq">
        <h2>{t("Antes de descargarlo", "Before you download it")}</h2>
        <details>
          <summary>{t("¿Trae juegos o ROMs?", "Does it come with games or ROMs?")}</summary>
          <p>
            {t(
              "No. Abre lo que ya tienes en tu PC. No incluye ni descarga juegos, ROMs, BIOS ni emuladores. Los de este demo son solo un ejemplo.",
              "No. It opens what you already have on your PC. It does not include or download games, ROMs, BIOS files or emulators. The ones in this demo are only an example.",
            )}
          </p>
        </details>
        <details>
          <summary>{t("Windows avisa al instalarlo, ¿es normal?", "Windows shows a warning when installing it. Is that normal?")}</summary>
          <p>
            {t(
              "Sí. El instalador no tiene firma de Microsoft. Pulsa «Más información» y «Ejecutar de todas formas». Si prefieres mirarlo antes, el código está en GitHub.",
              "Yes. The installer is not signed by Microsoft. Click “More info” and “Run anyway”. If you would rather check it first, the code is on GitHub.",
            )}
          </p>
        </details>
        <details>
          <summary>{t("¿Qué emuladores reconoce?", "Which emulators does it recognize?")}</summary>
          <p>
            {t(
              "Dolphin, PCSX2, DuckStation, PPSSPP, Eden, Citron, yuzu, Ryujinx, Azahar, Lime3DS, Citra, melonDS, DeSmuME, Cemu, mGBA, VisualBoyAdvance-M, Snes9x, Mesen, Project64, Flycast, xemu y Xenia. RetroArch y los juegos de PS3 no se detectan solos.",
              "Dolphin, PCSX2, DuckStation, PPSSPP, Eden, Citron, yuzu, Ryujinx, Azahar, Lime3DS, Citra, melonDS, DeSmuME, Cemu, mGBA, VisualBoyAdvance-M, Snes9x, Mesen, Project64, Flycast, xemu and Xenia. RetroArch and PS3 games are not detected automatically.",
            )}
          </p>
        </details>
        <details>
          <summary>{t("¿Dónde se guarda mi biblioteca?", "Where is my library stored?")}</summary>
          <p>
            {t(
              "En tu equipo, sin cuentas. Es un archivo de texto en Documentos que puedes editar tú o pedirle a un asistente como Claude que lo haga.",
              "On your computer, with no accounts. It is a text file in Documents that you can edit yourself or ask an assistant like Claude to edit.",
            )}
          </p>
        </details>
      </div>
      <div className="about-end">
        <a className="btn primary" href={DOWNLOAD}>{t("Descargar para Windows", "Download for Windows")}</a>
        <p className="meta">
            {t(
              "Proyecto personal, sin relación con Netflix ni con las marcas que aparecen. Las carátulas pertenecen a sus dueños y se cargan desde Steam, Nintendo y libretro-thumbnails. Precios de CheapShark.",
              "Personal project, not affiliated with Netflix or the brands shown. Covers belong to their owners and are loaded from Steam, Nintendo and libretro-thumbnails. Prices from CheapShark.",
            )}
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
