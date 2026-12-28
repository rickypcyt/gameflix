# Gameflix

Launcher personal de juegos para Windows, con interfaz tipo Netflix. Reúne en un solo sitio juegos de Steam, ejecutables sueltos y ROMs con sus emuladores.

- Busca solo tus juegos de Steam, Epic, GOG y carpetas, y une cada ROM con su emulador
- Una fila por plataforma, buscador, géneros y favoritos
- Varias formas de abrir un mismo juego
- Tiempo jugado automático
- Carátulas y datos automáticos, guardados en local, con buscador para los que falten y editor para cambiarlos a mano
- Lista de deseos con el precio y las ofertas de Steam
- Se maneja entero con mando, teclado o ratón
- Biblioteca en un JSON que se recarga al guardarlo

## Instalar

Descarga `Gameflix_x.y.z_x64-setup.exe` de la [última versión](https://github.com/rickypcyt/gameflix/releases/latest). El instalador no tiene firma de Microsoft, así que Windows puede mostrar un aviso de SmartScreen.

Las versiones nuevas se instalan desde la propia app.

## Tu biblioteca

Al abrirla por primera vez, pulsa **Buscar mis juegos**. Después está en el botón **+** de arriba. Encuentra lo instalado con Steam, Epic y GOG, y los juegos sueltos, ROMs y emuladores de las carpetas que elijas. Antes de añadir nada te enseña la lista. Los emuladores tienes que instalarlos y configurarlos tú; RetroArch y las ROMs de PS3 no se detectan.

Está en `Documentos\Gameflix\library.json`. En esa carpeta hay también una guía con el formato, pensada para que un asistente como Claude pueda buscar tus juegos y añadirlos.

Gameflix no incluye ni descarga juegos, ROMs, BIOS ni emuladores. Las carátulas y los datos se buscan por el título en Steam, Microsoft Store, Nintendo, libretro-thumbnails y Wikipedia, y pertenecen a sus dueños.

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

## Desarrollo

Requiere Node, Rust y las Build Tools de Visual Studio con C++.

```
npm install
npm run tauri dev
```
