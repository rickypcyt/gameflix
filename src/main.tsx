import "./styles.css";
import React from "react";
import ReactDOM from "react-dom/client";
import { getLanguage } from "./api";
import { setLang } from "./i18n";

async function start() {
  setLang(await getLanguage());
  // Después de fijar el idioma: hay textos que se eligen al cargar los módulos.
  const { default: App } = await import("./App");
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
void start();
