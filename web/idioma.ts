// Va antes que todo lo demás: los juegos de ejemplo eligen su texto al cargarse.
import { setLang, t } from "../src/i18n";

const saved = localStorage.getItem("idioma");
setLang((saved ?? navigator.language).startsWith("es") ? "es" : "en");
document.title = t("Gameflix: todos tus juegos en una pantalla", "Gameflix: all your games on one screen");
