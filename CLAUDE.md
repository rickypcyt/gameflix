# Gameflix

Launcher personal de juegos para Windows, con interfaz tipo Netflix.
Tauri 2 (Rust) + React + TypeScript. La biblioteca es un JSON; no hay base de datos.

## Estructura

- `src-tauri/src/`: `library.rs` (formato y validación), `scan.rs` (buscar juegos, ROMs y emuladores), `launch.rs` (lanzar y medir tiempo), `uninstall.rs` (encontrar el desinstalador), `state.rs` (favoritos y tiempo), `art.rs` (buscar y guardar carátulas), `wish.rs` (lista de deseos y precios), `lib.rs` (comandos, recarga y actualizaciones).
- `src-tauri/library-guide.md`: formato de `library.json` y cómo buscar juegos. La app la copia como `CLAUDE.md` en la carpeta de datos si no existe. **Léela antes de tocar la biblioteca** y actualízala si cambia el formato.
- `src/`: interfaz. `useGamepad.ts` es la navegación con mando y flechas; `InfoDialog.tsx`, el buscador de carátulas.
- `src/i18n.ts` y `src-tauri/src/lang.rs`: la app va en español e inglés. Todo texto nuevo lleva los dos: `t("…", "…")` en la interfaz y `tr!("…", "…")` en Rust.
- `web/`: página web. Es la interfaz de `src/` con `motor.ts` haciendo de Windows; `juegos.ts` son los juegos de ejemplo, nunca una biblioteca real. Se compila en `docs/`: no edites esa carpeta. Al añadir un comando de Tauri, añádelo también a `motor.ts`. Libretro tiene carátulas equivocadas: míralas antes de usarlas.

Los datos del usuario están en `Documentos\Gameflix`, nunca en el repositorio. Es público: no subas bibliotecas, rutas personales ni claves.

## Comandos

- `npm run tauri dev`: desarrollo.
- `npm run web` y `npm run web:build`: página web, en desarrollo y compilada en `docs/`.
- `npm run tauri build`: instalador local en `src-tauri/target/release/bundle/nsis`.
- `cd src-tauri && cargo test --release --lib --features tauri/custom-protocol`: pruebas, reutilizando lo compilado.
- `GAMEFLIX_DATA`: variable de entorno para usar otra carpeta de datos. Úsala en pruebas.

## Publicar una versión

`npm version patch` (o `minor`) y `git push --follow-tags`. Cada subida a `main` lanza `.github/workflows/release.yml`, que prueba y, si la versión de `package.json` aún no está publicada, la compila, firma y publica. Las apps instaladas ofrecen la actualización al abrirse.

La versión sale solo de `package.json`. La clave de firma es el secreto `TAURI_SIGNING_PRIVATE_KEY`: si se pierde, las apps instaladas no podrán actualizarse solas.
