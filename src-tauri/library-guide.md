# Biblioteca de Gameflix

Esta carpeta contiene la biblioteca del launcher Gameflix.

- `library.json`: juegos, plataformas y emuladores. **Es lo que editas.** La app lo recarga sola en un segundo.
- `covers/`: imágenes propias.
- `state.json`: favoritos, tiempo jugado y cuándo se añadió cada juego. Solo lo escribe la app: **no lo edites**.
- `metadata.json` e `images/`: carátulas y datos que la app encuentra o que el usuario elige en su buscador. Solo los escribe la app: **no los edites**.
- `edits.json`: títulos, datos y carátulas que el usuario ha cambiado a mano; mandan sobre `library.json`. Solo lo escribe la app: **no lo edites**.
- `banners.json`: banners elegidos a mano para los juegos. Solo lo escribe la app: **no lo edites**.
- `wishlist.json`: lista de deseos. Solo lo escribe la app: **no lo edites**.
- `folders.json`: carpetas donde la app busca juegos. Solo lo escribe la app: **no lo edites**.
- `removed.json`: juegos que el usuario ha eliminado. Solo lo escribe la app: **no lo edites**. No los vuelvas a añadir salvo que lo pida.
- `language.txt`: idioma de la app, `es` o `en`. Se cambia con el botón ES/EN de arriba.
- `library.last-good.json`: última versión válida, la escribe la app. Sirve para recuperar una edición fallida.

En la pestaña Emuladores, la app abre cada emulador de `emulators` sin juego (`exe` sin `args`). Si necesita argumentos para eso, ponlos en `openArgs`.

## Formato de `library.json`

```json
{
  "platforms": { "ps2": "PlayStation 2" },
  "emulators": {
    "pcsx2": { "exe": "D:/Emuladores/PCSX2/pcsx2-qt.exe", "args": ["-fullscreen", "{rom}"] }
  },
  "games": [
    {
      "id": "god-of-war",
      "title": "God of War",
      "platform": "ps2",
      "year": 2005,
      "developer": "Santa Monica Studio",
      "description": "…",
      "genres": ["Acción"],
      "tags": [],
      "cover": "covers/god-of-war.jpg",
      "hero": "covers/god-of-war-hero.jpg",
      "logo": null,
      "screenshots": [],
      "launch": { "type": "emulator", "emulator": "pcsx2", "rom": "D:/ROMs/PS2/God of War.iso" }
    }
  ]
}
```

Obligatorios: `id`, `title`, `platform` y `launch`. Omite lo que no sepas.

- `id`: único y estable. El tiempo jugado y los favoritos dependen de él, así que no lo cambies en juegos existentes.
- `platform`: cada valor distinto es una sección. Los ids habituales (`steam`, `pc`, `epic`, `gog`, `ps1`, `ps2`, `psp`, `gba`, `nds`, `switch`…) ya tienen nombre; usa `platforms` para otros o para renombrarlos.
- Rutas: con `/`, absolutas o relativas a esta carpeta. Las imágenes también admiten `https://`.
- Carátulas y datos: si faltan, la app los busca sola por el título exacto (y el nombre de la ROM) y guarda las imágenes en local, en `images/<id>/`, en la mayor calidad que ofrezca la fuente. También busca banner (`hero`). Pon `cover` solo si conoces una imagen segura.
- `controls` (opcional, en un emulador o en un juego): lista de parejas `["tecla", "acción"]` que se muestra en la ficha, p. ej. `[["K", "A"], ["Enter", "Start"]]`. Los del juego sustituyen a los del emulador. La acción puede ser solo el botón o `"botón · qué hace"` (`"A · Saltar"`): pon lo segundo en los juegos cuyos controles conozcas con seguridad. La app los dibuja si usas estos nombres. Teclas: letras, `W A S D`, `Flechas`, `Espacio`, `Enter`, `Retroceso`, `Shift`, `Escape`, `Ratón`, `Clic derecho` o `Mando: A`. Botones: los de la consola (`A`, `✕`, `L1`, `ZR`, `+`, `Start`), `Stick`, `Stick C`, `Stick izquierdo`, `Stick derecho`, `Cruceta`, `Pantalla táctil` o `Agitar`. También salen en el panel que se ve mientras el juego está abierto. Es solo informativo: no configura el emulador.

`launch` es un objeto, o una lista si hay varias formas de abrir el mismo juego (la primera es la predeterminada; ponles `label`):

| type | Campos |
|---|---|
| `steam` | `appId` |
| `exe` | `path`; opcionales `args` (lista), `cwd`, `admin`, `trackDir` |
| `emulator` | `emulator` (clave de `emulators`), `rom` |

`trackDir`: carpeta raíz del juego. Ponla si el exe es un launcher que abre otro exe en una carpeta distinta; si no, no se medirá bien el tiempo. Con `trackDir` solo cuentan los procesos de esa carpeta, no el launcher.

## Cuando pidan "agrega todos los juegos y ROMs"

1. Lee `library.json` y conserva todo lo que ya hay: añade, no reemplaces, y no dupliques juegos ya presentes.
2. Busca, solo leyendo:
   - **Steam**: la ruta está en `HKCU\Software\Valve\Steam` (`SteamPath`); después `steamapps/libraryfolders.vdf` y los `appmanifest_*.acf` de cada biblioteca. Omite Steamworks Common Redistributables, Proton y herramientas.
   - **Epic**: `C:/ProgramData/Epic/EpicGamesLauncher/Data/Manifests/*.item`. **GOG**: `HKLM\SOFTWARE\WOW6432Node\GOG.com\Games`. Los de GOG van como `exe`. Los de Epic y Riot necesitan su launcher: `exe` con `path` del launcher, el enlace `com.epicgames.launcher://…` o `--launch-product=…` en `args`, y `trackDir` con la carpeta del juego.
   - **Otros juegos de PC**: carpetas de juegos en cada disco. Si no son evidentes, pregunta dónde están.
   - **Emuladores y ROMs**: localiza los exe de los emuladores y comprueba los argumentos que acepta cada uno.
3. Elige bien el exe: descarta desinstaladores, `UnityCrashHandler*`, `vcredist*`, `dxsetup`, instaladores y herramientas de configuración. No ejecutes ningún exe para averiguarlo.
4. En ROMs, usa un solo archivo por juego: el `.cue` o `.m3u` antes que los `.bin`. Las extensiones ambiguas (`.iso`, `.bin`, `.chd`) se resuelven por la carpeta; si no queda claro, pregunta.
   En 3DS, Azahar no abre comprimidos ni ROMs cifradas (bit `0x4` del byte `0x18F` de la cabecera NCCH a cero) y espera la extensión `.cci`. melonDS sí abre `.zip` y `.7z`.
5. Limpia los títulos: fuera versiones, regiones, grupos y etiquetas como `[USA]` o `v1.2`.
6. Escribe el JSON completo y comprueba que es válido y que cada ruta existe.
7. Resume cuántos añadiste por plataforma y lista los casos dudosos.

Nunca muevas, renombres ni borres juegos o ROMs.
