<div align="center">

<img src="docs/img/icono.png" width="96" alt="">

# Gameflix

**Todos tus juegos en una pantalla.**<br>
Steam, Epic, GOG, juegos sueltos y ROMs con sus emuladores, en un lanzador para Windows que se maneja con mando.

[![Versión](https://img.shields.io/github/v/release/rickypcyt/gameflix?label=versi%C3%B3n&color=e5383b)](https://github.com/rickypcyt/gameflix/releases/latest)
[![Pruebas](https://img.shields.io/github/actions/workflow/status/rickypcyt/gameflix/release.yml?branch=main&label=pruebas)](https://github.com/rickypcyt/gameflix/actions/workflows/release.yml)

[**Descargar para Windows**](https://github.com/rickypcyt/gameflix/releases/latest)

<img src="docs/img/inicio.webp" alt="Inicio del demo web de Gameflix, con la presentación y la fila Seguir jugando">

<sub>Capturas del demo web. Las carátulas pertenecen a sus dueños.</sub>

</div>

## Qué hace

- **Encuentra tus juegos.** Busca en Steam, Epic, GOG y las carpetas que elijas, une cada ROM con su emulador y te enseña la lista antes de añadir nada.
- **Los pone bonitos.** Carátulas, banners y datos automáticos, guardados en tu equipo. Todo se puede cambiar a mano.
- **Los ordena.** Un panel por plataforma, buscador, géneros, favoritos y añadidos recientemente.
- **Te acompaña mientras juegas.** Tiempo jugado, controles del juego y un botón para cerrarlo si se cuelga.
- **Vigila las ofertas.** Lista de deseos con el precio y el descuento de Steam.
- **Se maneja desde el sofá.** Mando de Xbox o PlayStation, teclado o ratón.

<table>
<tr>
<td width="50%"><img src="docs/img/jugando.webp" alt="Panel Jugando ahora, con el tiempo de la partida y los controles"><br><sub>Jugando ahora</sub></td>
<td width="50%"><img src="docs/img/ficha.webp" alt="Ficha de un juego"><br><sub>Ficha de un juego</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/img/consolas.webp" alt="Paneles de cada plataforma con sus colores"><br><sub>Un panel por plataforma</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/img/deseos.webp" alt="Lista de deseos con precios y descuentos"><br><sub>Lista de deseos con las ofertas del momento</sub></td>
</tr>
</table>

## Instalar

1. Descarga `Gameflix_x.y.z_x64-setup.exe` de la [última versión](https://github.com/rickypcyt/gameflix/releases/latest) y ábrelo. El instalador no tiene firma de Microsoft: si SmartScreen avisa, pulsa **Más información** y **Ejecutar de todas formas**.
2. Pulsa **Buscar mis juegos** y elige las carpetas donde los tienes. Después encontrarás esa búsqueda en el botón **+** de arriba.

Las versiones nuevas se instalan desde la propia app.

> [!NOTE]
> Gameflix no incluye ni descarga juegos, ROMs, BIOS ni emuladores. Los emuladores los instalas y configuras tú.

## Emuladores que reconoce

| Consola | Emuladores |
|---|---|
| PlayStation | DuckStation |
| PlayStation 2 | PCSX2 |
| PSP | PPSSPP |
| GameCube, Wii | Dolphin |
| Wii U | Cemu |
| Switch | Eden, Citron, yuzu, Ryujinx |
| Nintendo 64 | Project64 |
| NES | Mesen |
| SNES | Snes9x, Mesen |
| Game Boy, Color, Advance | mGBA, VisualBoyAdvance-M, Mesen |
| Nintendo DS | melonDS, DeSmuME |
| Nintendo 3DS | Azahar, Lime3DS, Citra |
| Dreamcast | Flycast |
| Xbox | xemu |
| Xbox 360 | Xenia |

RetroArch y las ROMs de PS3 no se detectan.

## Mando

| Xbox | PlayStation | Acción |
|---|---|---|
| Cruceta o stick izquierdo | Igual | Moverse |
| A | ✕ | Elegir |
| B | ○ | Volver |
| X | □ | Jugar |
| Y | △ | Favorito |
| LB / RB | L1 / R1 | Cambiar de sección |
| View | Share / Create | Pantalla completa (también F11) |

Mientras un juego está delante, Gameflix ignora el mando.

## Tu biblioteca

Es un archivo de texto en tu equipo, `Documentos\Gameflix\library.json`, y la app se recarga al guardarlo. Al lado hay una guía con el formato, pensada para que un asistente como Claude pueda buscar tus juegos y añadirlos.

Gameflix solo se conecta para buscar carátulas y datos, mirar precios y comprobar si hay versiones nuevas. Las carátulas y los datos se buscan por el título en Steam, Microsoft Store, Nintendo, libretro-thumbnails y Wikipedia, y pertenecen a sus dueños.

## Desarrollo

Hecho con [Tauri 2](https://tauri.app) (Rust), React y TypeScript. Necesitas Node, Rust y las Build Tools de Visual Studio con C++.

```
npm install
npm run tauri dev
```

| Carpeta | Contenido |
|---|---|
| `src/` | Interfaz |
| `src-tauri/src/` | Búsqueda, lanzamiento, carátulas y datos |
| `web/` | Página web: la misma interfaz, con datos de ejemplo |
| `docs/` | Página web compilada |

Para la página web, `npm run web` la abre en `localhost:1533` y `npm run web:build` la compila.

Pruebas: `cd src-tauri` y `cargo test --release --lib --features tauri/custom-protocol`.

---

<sub>Proyecto personal, sin relación con Netflix ni con las marcas mencionadas.</sub>
