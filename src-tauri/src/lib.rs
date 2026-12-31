mod art;
mod lang;
mod launch;
mod library;
mod scan;
mod state;
mod uninstall;
mod wish;

use art::{Candidate, Download, Images, Meta, Metas, Source};
use futures_util::StreamExt;
use lang::tr;
use library::{Edits, EmulatorView, GameView, Library};
use serde::Serialize;
use state::{State, Store};
use std::cell::RefCell;
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_updater::{Update, UpdaterExt};
use wish::{Price, Wish};

/// Se copia en la carpeta de datos para que Claude sepa gestionar la biblioteca.
const LIBRARY_GUIDE: &str = include_str!("../library-guide.md");
const EMPTY_LIBRARY: &str = "{\n  \"platforms\": {},\n  \"emulators\": {},\n  \"games\": []\n}\n";

struct App {
    data: PathBuf,
    steam: Option<PathBuf>,
    http: reqwest::Client,
    /// Hay una sincronización de carátulas en marcha / hay que repetirla al acabar.
    syncing: AtomicBool,
    sync_again: AtomicBool,
    /// Última búsqueda de juegos: de ahí salen los que se añaden.
    scan: Mutex<scan::Scan>,
    inner: Mutex<Inner>,
}

/// Una partida en marcha.
struct Session {
    /// Al activarse, se fuerza el cierre.
    stop: Arc<AtomicBool>,
    since: u64,
}

struct Inner {
    library: Library,
    /// Error de `library.json`. Mientras exista se muestra la última versión válida.
    error: Option<String>,
    store: Store,
    metas: Metas,
    images: Images,
    /// Banners elegidos a mano, por juego o por `platform:<id>`. Son archivos de `images`.
    banners: BTreeMap<String, PathBuf>,
    /// Datos y carátulas cambiados a mano, por juego.
    edits: BTreeMap<String, Edits>,
    wishlist: Vec<Wish>,
    /// Juegos abiertos y su señal para forzar el cierre.
    running: BTreeMap<String, Session>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    library_path: PathBuf,
    platforms: BTreeMap<String, String>,
    games: Vec<GameView>,
    emulators: Vec<EmulatorView>,
    state: State,
    banners: BTreeMap<String, PathBuf>,
    wishlist: Vec<Wish>,
    /// Juegos abiertos y cuándo empezaron.
    running: BTreeMap<String, u64>,
    warnings: Vec<String>,
    error: Option<String>,
}

impl App {
    fn library_path(&self) -> PathBuf {
        self.data.join("library.json")
    }

    fn backup_path(&self) -> PathBuf {
        self.data.join("library.last-good.json")
    }

    fn metadata_path(&self) -> PathBuf {
        self.data.join("metadata.json")
    }

    fn banners_path(&self) -> PathBuf {
        self.data.join("banners.json")
    }

    /// Cambia un banner o, con `None`, lo quita. El archivo anterior sobra.
    fn set_banner(&self, key: &str, path: Option<PathBuf>) -> Result<(), String> {
        let mut inner = self.inner.lock().unwrap();
        let mut banners = inner.banners.clone();
        let old = match &path {
            Some(path) => banners.insert(key.to_owned(), path.clone()),
            None => banners.remove(key),
        };
        let text = serde_json::to_string_pretty(&banners).map_err(|e| e.to_string())?;
        state::write_atomic(&self.banners_path(), &text)
            .map_err(|e| tr!("No se pudo guardar banners.json: {e}", "Could not save banners.json: {e}"))?;
        inner.banners = banners;
        if let Some(old) = old
            && Some(&old) != path.as_ref()
            && old.starts_with(inner.images.dir())
        {
            let _ = std::fs::remove_file(old);
        }
        Ok(())
    }

    /// Juegos que el usuario ha eliminado.
    fn removed_path(&self) -> PathBuf {
        self.data.join("removed.json")
    }

    /// Carpetas en las que el usuario guarda sus juegos.
    fn folders_path(&self) -> PathBuf {
        self.data.join("folders.json")
    }

    fn folders(&self) -> Vec<PathBuf> {
        std::fs::read_to_string(self.folders_path())
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default()
    }

    fn save_folders(&self, folders: &[PathBuf]) -> Result<(), String> {
        let text = serde_json::to_string_pretty(folders).map_err(|e| e.to_string())?;
        state::write_atomic(&self.folders_path(), &text)
            .map_err(|e| tr!("No se pudo guardar folders.json: {e}", "Could not save folders.json: {e}"))
    }

    /// Cambia la lista de deseos y la guarda.
    fn change_wishlist(
        &self,
        change: impl FnOnce(&mut Vec<Wish>) -> Result<(), String>,
    ) -> Result<(), String> {
        let mut inner = self.inner.lock().unwrap();
        let mut list = inner.wishlist.clone();
        change(&mut list)?;
        let text = serde_json::to_string_pretty(&list).map_err(|e| e.to_string())?;
        state::write_atomic(&self.data.join("wishlist.json"), &text)
            .map_err(|e| tr!("No se pudo guardar wishlist.json: {e}", "Could not save wishlist.json: {e}"))?;
        inner.wishlist = list;
        Ok(())
    }

    fn edits_path(&self) -> PathBuf {
        self.data.join("edits.json")
    }

    /// Cambia lo editado de un juego. `change` recibe lo que hay y la ficha sin editar.
    fn edit(&self, id: &str, change: impl FnOnce(&mut Edits, &GameView)) -> Result<(), String> {
        let mut inner = self.inner.lock().unwrap();
        let games = self.original_view(&inner);
        let original = games.iter().find(|g| g.id == id).ok_or_else(|| tr!("Ese juego ya no está", "That game is gone"))?;
        let mut all = inner.edits.clone();
        let mut edits = all.remove(id).unwrap_or_default();
        let old = edits.cover.clone();
        change(&mut edits, original);
        let cover = edits.cover.clone();
        if edits != Edits::default() {
            all.insert(id.to_owned(), edits);
        }
        let text = serde_json::to_string_pretty(&all).map_err(|e| e.to_string())?;
        state::write_atomic(&self.edits_path(), &text)
            .map_err(|e| tr!("No se pudo guardar edits.json: {e}", "Could not save edits.json: {e}"))?;
        inner.edits = all;
        if let Some(old) = old
            && Some(&old) != cover.as_ref()
            && old.starts_with(inner.images.dir())
        {
            let _ = std::fs::remove_file(old);
        }
        Ok(())
    }

    fn view(&self, inner: &Inner) -> Vec<GameView> {
        let mut games = self.original_view(inner);
        for game in &mut games {
            if let Some(edits) = inner.edits.get(&game.id) {
                edits.apply(game);
            }
        }
        games
    }

    /// Los juegos sin lo que el usuario ha cambiado a mano.
    fn original_view(&self, inner: &Inner) -> Vec<GameView> {
        library::view(
            &inner.library,
            &self.data,
            self.steam.as_deref(),
            &inner.metas,
            &|id, slot, url| inner.images.resolve(id, slot, url),
        )
    }

    fn lost(&self) -> Vec<library::Lost> {
        // Se mira el disco sin bloquear la app: uno dormido tarda en responder.
        let lib = self.inner.lock().unwrap().library.clone();
        library::lost(&lib, &self.data, &|app| scan::steam_gone(self.steam.as_deref(), app))
    }

    fn relocate(&self, id: &str, to: &Path) -> Result<(), String> {
        let gone = || tr!("Ese juego ya no falta", "That game is no longer missing");
        let from = self.lost().into_iter().find(|l| l.id == id).and_then(|l| l.from).ok_or_else(gone)?;
        if !to.exists() {
            return Err(tr!("No se encuentra {}", "Could not find {}", to.display()));
        }
        let text = std::fs::read_to_string(self.library_path()).map_err(|e| e.to_string())?;
        let text = library::relocate(&text, &self.data, id, &from, to)
            .map_err(|e| tr!("No se pudo cambiar library.json: {e}", "Could not change library.json: {e}"))?;
        state::write_atomic(&self.library_path(), &text)
            .map_err(|e| tr!("No se pudo guardar library.json: {e}", "Could not save library.json: {e}"))?;
        self.reload();
        Ok(())
    }

    fn set_meta(&self, id: &str, meta: Option<Meta>) -> Result<(), String> {
        let mut inner = self.inner.lock().unwrap();
        match meta {
            Some(meta) => inner.metas.insert(id.to_owned(), meta),
            None => inner.metas.remove(id),
        };
        art::save(&self.metadata_path(), &inner.metas)
    }

    fn reload(&self) {
        let result = std::fs::read_to_string(self.library_path())
            .map_err(|e| e.to_string())
            .and_then(|text| library::parse(&text).map(|lib| (text, lib)));
        let mut inner = self.inner.lock().unwrap();
        match result {
            Ok((text, lib)) => {
                inner.library = lib;
                inner.error = state::write_atomic(&self.backup_path(), &text)
                    .err()
                    .map(|e| tr!("No se pudo guardar la copia de seguridad: {e}", "Could not save the backup: {e}"));
                let Inner { library, store, error, .. } = &mut *inner;
                if let Err(e) = store.note_added(library.games.iter().map(|g| g.id.as_str())) {
                    error.get_or_insert(e);
                }
            }
            Err(e) => inner.error = Some(tr!("library.json tiene un error: {e}", "library.json has an error: {e}")),
        }
    }
}

/// `GAMEFLIX_DATA` o `Documentos\Gameflix`: fuera de la carpeta de instalación,
/// para que actualizar o desinstalar no toque la biblioteca.
fn data_dir(handle: &AppHandle) -> tauri::Result<PathBuf> {
    match std::env::var_os("GAMEFLIX_DATA") {
        Some(dir) => Ok(dir.into()),
        None => Ok(handle.path().document_dir()?.join("Gameflix")),
    }
}

const API: &str = "https://api.github.com/repos/rickypcyt/gameflix";

#[derive(Serialize)]
struct NewVersion {
    version: Option<String>,
    /// Se está compilando otra: ofrecer ya la de ahora obligaría a actualizar dos veces.
    preparing: bool,
}

/// Versión nueva disponible, si la hay.
#[tauri::command]
async fn check_update(handle: AppHandle) -> Result<NewVersion, String> {
    let version = find_update(&handle).await?.map(|u| u.version);
    let runs = github(&handle, "actions/workflows/release.yml/runs?branch=main&per_page=1").await;
    Ok(NewVersion { version, preparing: runs.is_some_and(|r| is_building(&r)) })
}

fn is_building(runs: &serde_json::Value) -> bool {
    runs["workflow_runs"][0]["status"].as_str().is_some_and(|status| status != "completed")
}

async fn github(handle: &AppHandle, path: &str) -> Option<serde_json::Value> {
    let http = handle.state::<App>().http.clone();
    http.get(format!("{API}/{path}")).send().await.ok()?.error_for_status().ok()?.json().await.ok()
}

/// GitHub tarda varios minutos en apuntar `releases/latest/download` a una
/// versión nueva. Su API responde al momento; si falla, se usa ese enlace.
async fn find_update(handle: &AppHandle) -> Result<Option<Update>, String> {
    let release = github(handle, "releases/latest").await;
    let mut builder = handle.updater_builder();
    if let Some(tag) = release.as_ref().and_then(|r| r["tag_name"].as_str()) {
        let url = format!("https://github.com/rickypcyt/gameflix/releases/download/{tag}/latest.json");
        let url = url.parse().map_err(|_| tr!("Versión no válida", "Invalid version"))?;
        builder = builder.endpoints(vec![url]).map_err(|e| e.to_string())?;
    }
    let updater = builder.build().map_err(|e| e.to_string())?;
    updater.check().await.map_err(|e| e.to_string())
}

/// Descarga, comprueba la firma e instala. El instalador reabre la app.
#[tauri::command]
async fn install_update(handle: AppHandle) -> Result<(), String> {
    let failed = |e| tr!("No se pudo actualizar: {e}", "Could not update: {e}");
    let mut update = find_update(&handle).await?.ok_or_else(|| tr!("Ya tienes la última versión", "You already have the latest version"))?;
    let mut file = update.download(|_, _| {}, || {}).await.map_err(failed)?;
    // Puede haber salido otra durante la descarga. Si no se puede saber, vale la que hay.
    if let Ok(Some(newer)) = find_update(&handle).await
        && newer.version != update.version
        && let Ok(newer_file) = newer.download(|_, _| {}, || {}).await
    {
        (update, file) = (newer, newer_file);
    }
    update.install(file).map_err(failed)?;
    handle.restart()
}

#[tauri::command]
fn language() -> &'static str {
    lang::code()
}

/// La interfaz se recarga después, así que aquí solo se rehacen los avisos.
#[tauri::command]
fn set_language(app: tauri::State<App>, code: String) -> Result<(), String> {
    lang::save(&app.data, &code)
        .map_err(|e| tr!("No se pudo guardar language.txt: {e}", "Could not save language.txt: {e}"))?;
    app.reload();
    Ok(())
}

#[tauri::command]
fn snapshot(handle: AppHandle, app: tauri::State<App>) -> Snapshot {
    let inner = app.inner.lock().unwrap();
    let games = app.view(&inner);
    // La interfaz solo puede leer las imágenes que aparecen en la biblioteca.
    let scope = handle.asset_protocol_scope();
    for g in &games {
        for img in [&g.cover, &g.hero, &g.logo].into_iter().flatten().chain(&g.screenshots) {
            if !img.starts_with("https://") {
                let _ = scope.allow_file(img);
            }
        }
    }
    // Si alguien borró el archivo, vuelve a verse el original.
    let mut banners = inner.banners.clone();
    banners.retain(|_, path| path.is_file());
    for path in banners.values() {
        let _ = scope.allow_file(path);
    }
    Snapshot {
        library_path: app.library_path(),
        platforms: inner.library.platforms.clone(),
        games,
        emulators: library::emulators(&inner.library, &app.data),
        state: inner.store.games.clone(),
        banners,
        wishlist: inner.wishlist.clone(),
        running: inner.running.iter().map(|(id, s)| (id.clone(), s.since)).collect(),
        warnings: inner.library.warnings.clone(),
        error: inner.error.clone(),
    }
}

#[tauri::command]
async fn search_info(
    app: tauri::State<'_, App>,
    source: Source,
    query: String,
    platform: String,
) -> Result<Vec<Candidate>, String> {
    let cache = app.inner.lock().unwrap().images.dir().to_owned();
    art::search(&app.http, &cache, source, &query, &platform).await
}

/// Guarda la ficha elegida en el buscador.
#[tauri::command]
async fn choose_info(
    handle: AppHandle,
    app: tauri::State<'_, App>,
    id: String,
    candidate: Candidate,
) -> Result<(), String> {
    let mut meta = candidate.meta;
    if let Some(steam_app) = candidate.steam_app {
        meta.genres = art::steam_genres(&app.http, steam_app).await;
    }
    meta.manual = true;
    app.set_meta(&id, Some(meta))?;
    // Se acaba de elegir otra carátula: la propia ya no manda.
    app.edit(&id, |edits, _| edits.cover = None)?;
    changed(&handle);
    sync_art(handle);
    Ok(())
}

/// Usa como carátula una imagen propia: una dirección https o un archivo del PC.
#[tauri::command]
async fn choose_cover(
    handle: AppHandle,
    app: tauri::State<'_, App>,
    id: String,
    image: String,
) -> Result<(), String> {
    let cover = own_image(&app, &id, "propia", &image).await?;
    app.edit(&id, |edits, _| edits.cover = Some(cover))?;
    changed(&handle);
    Ok(())
}

/// Usa como carátula un archivo elegido en la ventana.
#[tauri::command]
fn choose_cover_file(
    handle: AppHandle,
    app: tauri::State<App>,
    request: tauri::ipc::Request,
) -> Result<(), String> {
    let (id, bytes) = sent_image(&request)?;
    let dir = app.inner.lock().unwrap().images.game_dir(&id);
    let cover = art::store(&dir, "propia", bytes)?;
    app.edit(&id, |edits, _| edits.cover = Some(cover))?;
    changed(&handle);
    Ok(())
}

/// Guarda los textos cambiados en la ficha. Lo que no viene se queda como estaba.
#[tauri::command]
fn edit_info(
    handle: AppHandle,
    app: tauri::State<App>,
    id: String,
    changes: Edits,
) -> Result<(), String> {
    app.edit(&id, |edits, original| edits.update(changes, original))?;
    changed(&handle);
    Ok(())
}

/// Quita un juego de `library.json`. No toca sus archivos ni su tiempo jugado, y guarda su
/// ficha en `removed.json` para que la búsqueda no lo vuelva a proponer marcado. Con `gone`
/// ya no está en el PC: no se guarda, porque si reaparece es que se ha vuelto a instalar.
#[tauri::command]
fn remove_game(handle: AppHandle, app: tauri::State<App>, id: String, gone: bool) -> Result<(), String> {
    if app.inner.lock().unwrap().running.contains_key(&id) {
        return Err(tr!("Cierra el juego antes de eliminarlo", "Close the game before removing it"));
    }
    let failed = |e| tr!("No se pudo cambiar library.json: {e}", "Could not change library.json: {e}");
    let text = std::fs::read_to_string(app.library_path()).map_err(|e| failed(e.to_string()))?;
    let (text, entries) = library::remove(&text, &id).map_err(failed)?;
    let mut removed: library::Removed = art::load(&app.removed_path()).map_err(|e| e.to_string())?;
    removed.games.retain(|g| g["id"] != id.as_str());
    if !gone {
        removed.games.extend(entries);
    }
    let list = serde_json::to_string_pretty(&removed).map_err(|e| e.to_string())?;
    state::write_atomic(&app.removed_path(), &list)
        .map_err(|e| tr!("No se pudo guardar removed.json: {e}", "Could not save removed.json: {e}"))?;
    state::write_atomic(&app.library_path(), &text)
        .map_err(|e| tr!("No se pudo guardar library.json: {e}", "Could not save library.json: {e}"))?;
    app.reload();
    changed(&handle);
    Ok(())
}

/// Desinstalador de un juego, si tiene.
#[tauri::command]
async fn find_uninstaller(handle: AppHandle, id: String) -> Result<Option<uninstall::Uninstaller>, String> {
    let search = move || {
        let app = handle.state::<App>();
        let lib = app.inner.lock().unwrap().library.clone();
        uninstall::find(&lib, &app.data, &id)
    };
    tauri::async_runtime::spawn_blocking(search).await.map_err(|e| e.to_string())
}

/// Abre el desinstalador. Si se completa, el juego falta y la interfaz pregunta por él.
#[tauri::command]
async fn uninstall_game(handle: AppHandle, id: String) -> Result<(), String> {
    if handle.state::<App>().inner.lock().unwrap().running.contains_key(&id) {
        return Err(tr!("Cierra el juego antes de desinstalarlo", "Close the game before uninstalling it"));
    }
    let found = find_uninstaller(handle, id).await?;
    found.ok_or_else(|| tr!("No se encuentra su desinstalador", "Could not find its uninstaller"))?.open()
}

/// Olvida los textos escritos a mano. La carátula propia se queda.
#[tauri::command]
fn reset_edits(handle: AppHandle, app: tauri::State<App>, id: String) -> Result<(), String> {
    app.edit(&id, |edits, _| *edits = Edits { cover: edits.cover.take(), ..Default::default() })?;
    changed(&handle);
    Ok(())
}

/// Copia en la carpeta del juego una imagen de internet o del PC, para no
/// perderla si luego cambia, se mueve o se borra la original.
async fn own_image(app: &App, key: &str, slot: &str, image: &str) -> Result<PathBuf, String> {
    let image = image.trim().trim_matches('"');
    if image.starts_with("https://") {
        let path = app.inner.lock().unwrap().images.path(key, slot, image);
        match art::download(&app.http, image, &path).await {
            Download::Saved => Ok(path),
            Download::Missing => Err(tr!("Esa dirección no lleva a una imagen", "That address does not lead to an image")),
            Download::Failed => Err(tr!("No se pudo descargar la imagen", "Could not download the image")),
        }
    } else {
        let bytes = std::fs::read(image).map_err(|_| tr!("No se encuentra esa imagen", "Could not find that image"))?;
        let dir = app.inner.lock().unwrap().images.game_dir(key);
        art::store(&dir, slot, &bytes)
    }
}

/// De un archivo elegido en la ventana llegan sus bytes, no su ruta.
fn sent_image<'a>(request: &'a tauri::ipc::Request) -> Result<(String, &'a [u8]), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(tr!("No se recibió la imagen", "The image was not received"));
    };
    let key = request.headers().get("key").and_then(|k| k.to_str().ok()).unwrap_or_default();
    let key = percent_decode(key).ok_or_else(|| tr!("Falta saber de quién es la imagen", "The image does not say which game it is for"))?;
    Ok((key, bytes))
}

/// Usa como banner una dirección https o una imagen que ya está en el PC.
#[tauri::command]
async fn choose_banner(
    handle: AppHandle,
    app: tauri::State<'_, App>,
    key: String,
    image: String,
) -> Result<(), String> {
    let path = own_image(&app, &key, "banner", &image).await?;
    app.set_banner(&key, Some(path))?;
    changed(&handle);
    Ok(())
}

/// Usa como banner un archivo elegido en la ventana.
#[tauri::command]
fn choose_banner_file(
    handle: AppHandle,
    app: tauri::State<App>,
    request: tauri::ipc::Request,
) -> Result<(), String> {
    let (key, bytes) = sent_image(&request)?;
    let dir = app.inner.lock().unwrap().images.game_dir(&key);
    let path = art::store(&dir, "banner", bytes)?;
    app.set_banner(&key, Some(path))?;
    changed(&handle);
    Ok(())
}

/// Deshace `encodeURIComponent`: las cabeceras no admiten acentos.
fn percent_decode(text: &str) -> Option<String> {
    let mut parts = text.split('%');
    let mut bytes = parts.next()?.as_bytes().to_vec();
    for part in parts {
        bytes.push(u8::from_str_radix(part.get(..2)?, 16).ok()?);
        bytes.extend_from_slice(part[2..].as_bytes());
    }
    String::from_utf8(bytes).ok().filter(|key| !key.is_empty())
}

#[tauri::command]
fn reset_banner(handle: AppHandle, app: tauri::State<App>, key: String) -> Result<(), String> {
    app.set_banner(&key, None)?;
    changed(&handle);
    Ok(())
}

/// Olvida lo elegido y vuelve a los datos de `library.json` o a la búsqueda automática.
#[tauri::command]
fn reset_info(handle: AppHandle, app: tauri::State<App>, id: String) -> Result<(), String> {
    app.set_meta(&id, None)?;
    app.edit(&id, |edits, _| edits.cover = None)?;
    changed(&handle);
    sync_art(handle);
    Ok(())
}

/// Apunta en la lista de deseos un resultado del buscador.
#[tauri::command]
async fn add_wish(
    handle: AppHandle,
    app: tauri::State<'_, App>,
    mut candidate: Candidate,
) -> Result<(), String> {
    if let Some(steam_app) = candidate.steam_app {
        candidate.meta.genres = art::steam_genres(&app.http, steam_app).await;
    }
    app.change_wishlist(|list| wish::add(list, candidate, state::now_ms()))?;
    changed(&handle);
    Ok(())
}

#[tauri::command]
fn remove_wish(handle: AppHandle, app: tauri::State<App>, id: String) -> Result<(), String> {
    app.change_wishlist(|list| {
        list.retain(|w| w.id != id);
        Ok(())
    })?;
    changed(&handle);
    Ok(())
}

/// Precios de hoy de los juegos de la lista que están en Steam.
#[tauri::command]
async fn wish_prices(app: tauri::State<'_, App>) -> Result<BTreeMap<u32, Price>, String> {
    let apps: Vec<u32> =
        app.inner.lock().unwrap().wishlist.iter().filter_map(|w| w.game.steam_app).collect();
    wish::prices(&app.http, &apps).await
}

#[tauri::command]
fn open_steam_page(steam_app: u32) -> Result<(), String> {
    launch::open_steam_page(steam_app)
}

#[tauri::command]
fn toggle_fullscreen(window: tauri::Window) -> tauri::Result<()> {
    window.set_fullscreen(!window.is_fullscreen()?)
}

#[tauri::command]
fn set_favorite(
    handle: AppHandle,
    app: tauri::State<App>,
    id: String,
    favorite: bool,
) -> Result<(), String> {
    let result = app
        .inner
        .lock()
        .unwrap()
        .store
        .update(&id, |g| g.favorite = favorite);
    changed(&handle);
    result
}

#[tauri::command]
fn play(
    handle: AppHandle,
    app: tauri::State<App>,
    id: String,
    option: usize,
) -> Result<(), String> {
    let stop = Arc::new(AtomicBool::new(false));
    let (lib, launch) = {
        let mut inner = app.inner.lock().unwrap();
        let launch = inner
            .library
            .games
            .iter()
            .find(|g| g.id == id)
            .and_then(|g| g.launch.get(option))
            .cloned()
            .ok_or_else(|| tr!("Ese juego ya no está en la biblioteca", "That game is no longer in the library"))?;
        if inner.running.contains_key(&id) {
            return Err(tr!("Ese juego ya está abierto", "That game is already open"));
        }
        inner.running.insert(id.clone(), Session { stop: stop.clone(), since: state::now_ms() });
        (inner.library.clone(), launch)
    };

    let mut tracker = match launch::start(&lib, &app.data, &launch) {
        Ok(t) => t,
        Err(e) => {
            app.inner.lock().unwrap().running.remove(&id);
            return Err(e);
        }
    };
    let saved = app
        .inner
        .lock()
        .unwrap()
        .store
        .update(&id, |g| g.last_played = Some(state::now_ms()));
    changed(&handle);

    std::thread::spawn(move || {
        let app = handle.state::<App>();
        tracker.wait(&stop, |secs| {
            let result = app.inner.lock().unwrap().store.update(&id, |g| {
                g.play_seconds += secs;
                g.last_played = Some(state::now_ms());
            });
            if let Err(e) = result {
                eprintln!("{e}");
            }
            changed(&handle);
        });
        app.inner.lock().unwrap().running.remove(&id);
        changed(&handle);
        tracker.clean_up();
    });
    saved
}

#[tauri::command]
fn open_emulator(app: tauri::State<App>, id: String) -> Result<(), String> {
    let lib = app.inner.lock().unwrap().library.clone();
    launch::open_emulator(&lib, &app.data, &id)
}

#[tauri::command]
fn show_folder(app: tauri::State<App>, id: String, option: usize) -> Result<(), String> {
    let launch = {
        let inner = app.inner.lock().unwrap();
        let game = inner.library.games.iter().find(|g| g.id == id);
        game.and_then(|g| g.launch.get(option)).cloned().ok_or_else(|| tr!("Ese juego ya no está en la biblioteca", "That game is no longer in the library"))?
    };
    launch::show_folder(&app.data, app.steam.as_deref(), &launch)
}

/// Fuerza el cierre de un juego, por ejemplo si se ha quedado congelado.
#[tauri::command]
async fn stop(app: tauri::State<'_, App>, id: String) -> Result<(), String> {
    let signal = app.inner.lock().unwrap().running.get(&id).map(|s| s.stop.clone());
    let Some(signal) = signal else { return Ok(()) };
    signal.store(true, SeqCst);
    // Los juegos que se abren desde un launcher tardan unos segundos en darse por cerrados.
    for _ in 0..60 {
        tokio::time::sleep(Duration::from_millis(250)).await;
        if !app.inner.lock().unwrap().running.contains_key(&id) {
            return Ok(());
        }
    }
    signal.store(false, SeqCst);
    Err(tr!("No se pudo cerrar. Prueba desde el Administrador de tareas", "Could not close it. Try from Task Manager"))
}

/// Busca juegos que aún no estén en la biblioteca. No añade nada.
#[tauri::command]
async fn scan_games(handle: AppHandle) -> Result<scan::Scan, String> {
    let found = search_games(handle.clone()).await?;
    *handle.state::<App>().scan.lock().unwrap() = found.clone();
    Ok(found)
}

/// Los que se encuentran sin que nadie lo pida, para avisar. No toca la última búsqueda:
/// la ventana puede estar abierta, y lo que se añade se elige por su número de fila.
#[tauri::command]
async fn new_games(handle: AppHandle) -> Result<Vec<scan::Found>, String> {
    let mut games = search_games(handle).await?.games;
    games.retain(|g| !g.broken);
    Ok(games)
}

async fn search_games(handle: AppHandle) -> Result<scan::Scan, String> {
    let home = handle.path().home_dir().map_err(|e| e.to_string())?;
    let search = move || {
        let app = handle.state::<App>();
        let lib = app.inner.lock().unwrap().library.clone();
        let mut found = scan::scan(&lib, &app.data, app.steam.as_deref(), &home, &app.folders());
        if let Ok(text) = std::fs::read_to_string(app.removed_path())
            && let Ok(removed) = library::parse(&text)
        {
            scan::mark_removed(&mut found, &removed, &app.data);
        }
        found
    };
    tauri::async_runtime::spawn_blocking(search).await.map_err(|e| e.to_string())
}

/// Juego que ya no está en su sitio.
#[derive(Serialize)]
struct Missing {
    id: String,
    /// Dónde estaba; nada si es de Steam.
    place: Option<String>,
}

/// Juegos borrados o movidos desde la última vez.
#[tauri::command]
async fn missing_games(handle: AppHandle) -> Result<Vec<Missing>, String> {
    let look = move || {
        let place = |p: PathBuf| p.to_string_lossy().replace('\\', "/");
        let lost = handle.state::<App>().lost().into_iter();
        lost.map(|l| Missing { id: l.id, place: l.from.map(place) }).collect()
    };
    tauri::async_runtime::spawn_blocking(look).await.map_err(|e| e.to_string())
}

/// Busca en las carpetas de juegos dónde están ahora los que faltan. No cambia nada.
#[tauri::command]
async fn find_moved(handle: AppHandle) -> Result<BTreeMap<String, String>, String> {
    let home = handle.path().home_dir().map_err(|e| e.to_string())?;
    let search = move || {
        let app = handle.state::<App>();
        let lib = app.inner.lock().unwrap().library.clone();
        scan::find_moved(&lib, &app.data, &app.lost(), &home, &app.folders())
    };
    tauri::async_runtime::spawn_blocking(search).await.map_err(|e| e.to_string())
}

/// Apunta la ubicación nueva de un juego que se ha movido.
#[tauri::command]
fn relocate_game(handle: AppHandle, app: tauri::State<App>, id: String, path: PathBuf) -> Result<(), String> {
    app.relocate(&id, &path)?;
    changed(&handle);
    Ok(())
}

/// Pide el archivo de un juego que se ha movido, o su carpeta si es lo que se guarda de él.
/// Devuelve si se eligió algo.
#[tauri::command]
async fn pick_moved(handle: AppHandle, window: tauri::Window, id: String) -> Result<bool, String> {
    let app = handle.state::<App>();
    let (folder, exe) = {
        let inner = app.inner.lock().unwrap();
        let game = inner.library.games.iter().find(|g| g.id == id);
        match game.and_then(|g| g.launch.iter().find(|l| library::target(&app.data, l).is_some())) {
            Some(l @ library::Launch::Exe { path, .. }) => {
                (library::target(&app.data, l) != Some(library::resolve(&app.data, path)), true)
            }
            _ => (false, false),
        }
    };
    let mut ask = handle.dialog().file().set_parent(&window).set_title(tr!("¿Dónde está ahora?", "Where is it now?"));
    if exe && !folder {
        ask = ask.add_filter(tr!("Programas", "Programs"), &["exe", "bat", "cmd", "lnk"]);
    }
    let picked = tauri::async_runtime::spawn_blocking(move || {
        if folder { ask.blocking_pick_folder() } else { ask.blocking_pick_file() }
    });
    let Some(path) = picked.await.map_err(|e| e.to_string())? else { return Ok(false) };
    app.relocate(&id, &path.into_path().map_err(|e| e.to_string())?)?;
    changed(&handle);
    Ok(true)
}

/// Pide una carpeta de juegos y la recuerda. Devuelve si se eligió alguna.
#[tauri::command]
async fn add_folder(handle: AppHandle, window: tauri::Window) -> Result<bool, String> {
    let ask = handle.dialog().file().set_parent(&window).set_title(tr!("Carpeta con tus juegos o ROMs", "Folder with your games or ROMs"));
    let picked = tauri::async_runtime::spawn_blocking(move || ask.blocking_pick_folder());
    let Some(folder) = picked.await.map_err(|e| e.to_string())? else { return Ok(false) };
    let folder = folder.into_path().map_err(|e| e.to_string())?;
    let app = handle.state::<App>();
    let mut folders = app.folders();
    if !folders.contains(&folder) {
        folders.push(folder);
        app.save_folders(&folders)?;
    }
    Ok(true)
}

/// Deja de buscar en una carpeta. No la toca, ni quita sus juegos.
#[tauri::command]
fn remove_folder(app: tauri::State<App>, folder: PathBuf) -> Result<(), String> {
    let mut folders = app.folders();
    folders.retain(|f| *f != folder);
    app.save_folders(&folders)
}

/// Añade a `library.json` lo elegido en la última búsqueda: fila y programa.
#[tauri::command]
fn add_games(
    handle: AppHandle,
    app: tauri::State<App>,
    picks: Vec<(usize, usize)>,
) -> Result<(), String> {
    let text = std::fs::read_to_string(app.library_path()).map_err(|e| e.to_string())?;
    let text = scan::add(&text, &app.data, &app.scan.lock().unwrap(), &picks)
        .map_err(|e| tr!("No se pudo cambiar library.json: {e}", "Could not change library.json: {e}"))?;
    state::write_atomic(&app.library_path(), &text)
        .map_err(|e| tr!("No se pudo guardar library.json: {e}", "Could not save library.json: {e}"))?;
    app.reload();
    changed(&handle);
    sync_art(handle);
    Ok(())
}

fn changed(handle: &AppHandle) {
    let _ = handle.emit("changed", ());
}

/// Baja en segundo plano las imágenes que falten y busca carátula para los juegos
/// que no tengan.
fn sync_art(handle: AppHandle) {
    if handle.state::<App>().syncing.swap(true, SeqCst) {
        handle.state::<App>().sync_again.store(true, SeqCst);
        return;
    }
    tauri::async_runtime::spawn(async move {
        let app = handle.state::<App>();
        loop {
            app.sync_again.store(false, SeqCst);
            download_missing(&handle).await;
            if find_missing(&handle).await {
                download_missing(&handle).await;
            }
            if !app.sync_again.load(SeqCst) {
                break;
            }
        }
        app.syncing.store(false, SeqCst);
    });
}

async fn download_missing(handle: &AppHandle) {
    let app = handle.state::<App>();
    let wanted: BTreeMap<PathBuf, String> = {
        let inner = app.inner.lock().unwrap();
        let wanted = RefCell::new(BTreeMap::new());
        // Se apunta cada imagen que la biblioteca pide y aún no está en su carpeta.
        library::view(
            &inner.library,
            &app.data,
            app.steam.as_deref(),
            &inner.metas,
            &|id, slot, url| {
                let path = inner.images.path(id, slot, url);
                if !path.is_file() && !inner.images.missing.contains(url) {
                    wanted.borrow_mut().insert(path, url.to_owned());
                }
                inner.images.resolve(id, slot, url)
            },
        );
        wanted.into_inner()
    };
    let http = &app.http;
    let mut downloads = futures_util::stream::iter(wanted)
        .map(|(path, url)| async move {
            let result = art::download(http, &url, &path).await;
            (url, result)
        })
        .buffer_unordered(6);
    let mut news = 0;
    while let Some((url, result)) = downloads.next().await {
        match result {
            Download::Saved => {
                // Ya está la buena en la carpeta del juego: sobra la copia antigua.
                let old = app.inner.lock().unwrap().images.old_path(&url);
                let _ = std::fs::remove_file(old);
                news += 1;
            }
            Download::Missing => {
                app.inner.lock().unwrap().images.missing.insert(url);
                news += 1;
            }
            Download::Failed => {}
        }
        // Por tandas, para no repintar la interfaz con cada imagen.
        if news >= 12 {
            news = 0;
            changed(handle);
        }
    }
    if news > 0 {
        changed(handle);
    }
}

/// Devuelve si encontró algo nuevo.
async fn find_missing(handle: &AppHandle) -> bool {
    let app = handle.state::<App>();
    let (games, cache) = {
        let inner = app.inner.lock().unwrap();
        let bare: HashSet<String> = app
            .view(&inner)
            .into_iter()
            .filter(|g| g.cover.is_none() || g.hero.is_none())
            .filter(|g| art::should_look_up(inner.metas.get(&g.id)))
            .map(|g| g.id)
            .collect();
        let games: Vec<_> = inner
            .library
            .games
            .iter()
            .filter(|g| bare.contains(&g.id))
            .cloned()
            .collect();
        (games, inner.images.dir().to_owned())
    };
    let mut found = false;
    for game in games {
        // Un fallo de red no cuenta como intento.
        let Ok(result) = art::look_up(&app.http, &cache, &game).await else {
            continue;
        };
        found |= result.is_some();
        // Se lee ahora: mientras buscaba, el usuario pudo elegir una a mano.
        let current = app.inner.lock().unwrap().metas.get(&game.id).cloned();
        if let Err(e) = app.set_meta(&game.id, Some(art::merge(current, result))) {
            eprintln!("{e}");
        }
    }
    if found {
        changed(handle);
    }
    found
}

/// Recarga `library.json` cuando alguien lo edita desde fuera.
fn watch(handle: AppHandle) {
    std::thread::spawn(move || {
        let app = handle.state::<App>();
        let stamp = || -> Option<(SystemTime, u64)> {
            let m = std::fs::metadata(app.library_path()).ok()?;
            Some((m.modified().ok()?, m.len()))
        };
        // Sin valor inicial: así no se pierde un cambio hecho durante el arranque.
        let mut last = None;
        loop {
            let now = stamp();
            if now != last {
                last = now;
                app.reload();
                changed(&handle);
                sync_art(handle.clone());
            }
            std::thread::sleep(Duration::from_secs(1));
        }
    });
}

pub fn run() {
    let mut builder = tauri::Builder::default();
    // Dos ventanas a la vez se pisarían al guardar state.json. Con otra carpeta de
    // datos (pruebas) no hay conflicto.
    if std::env::var_os("GAMEFLIX_DATA").is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|handle, _, _| {
            if let Some(window) = handle.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|tauri_app| {
            let data = data_dir(tauri_app.handle())?;
            std::fs::create_dir_all(&data)?;
            let store = Store::load(data.join("state.json"))?;
            let metas = art::load(&data.join("metadata.json"))?;
            let images = Images::new(data.join("images"))?;
            let banners = std::fs::read_to_string(data.join("banners.json"))
                .ok()
                .and_then(|text| serde_json::from_str(&text).ok())
                .unwrap_or_default();
            let edits = art::load(&data.join("edits.json"))?;
            let wishlist = art::load(&data.join("wishlist.json"))?;
            let app = App {
                http: art::client(),
                syncing: AtomicBool::new(false),
                sync_again: AtomicBool::new(false),
                scan: Mutex::default(),
                steam: launch::steam_path(),
                inner: Mutex::new(Inner {
                    library: Library::default(),
                    error: None,
                    store,
                    metas,
                    images,
                    banners,
                    edits,
                    wishlist,
                    running: BTreeMap::new(),
                }),
                data,
            };
            // Antes de leer la biblioteca: sus avisos ya salen en ese idioma.
            lang::load(&app.data, app.library_path().exists())?;
            if !app.library_path().exists() {
                std::fs::write(app.library_path(), EMPTY_LIBRARY)?;
            }
            let guide = app.data.join("CLAUDE.md");
            if !guide.exists() {
                std::fs::write(guide, LIBRARY_GUIDE)?;
            }
            // Si el JSON está roto al arrancar, se parte de la última copia válida.
            if let Ok(text) = std::fs::read_to_string(app.backup_path())
                && let Ok(lib) = library::parse(&text)
            {
                app.inner.lock().unwrap().library = lib;
            }
            app.reload();
            tauri_app.manage(app);
            watch(tauri_app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            language,
            set_language,
            snapshot,
            search_info,
            choose_info,
            choose_cover,
            choose_cover_file,
            edit_info,
            reset_edits,
            remove_game,
            find_uninstaller,
            uninstall_game,
            choose_banner,
            choose_banner_file,
            reset_banner,
            reset_info,
            toggle_fullscreen,
            set_favorite,
            play,
            stop,
            open_emulator,
            show_folder,
            scan_games,
            new_games,
            missing_games,
            find_moved,
            relocate_game,
            pick_moved,
            add_folder,
            remove_folder,
            add_games,
            add_wish,
            remove_wish,
            wish_prices,
            open_steam_page,
            check_update,
            install_update
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar Gameflix");
}

#[cfg(test)]
mod tests {
    use super::percent_decode;

    #[test]
    fn decodes_banner_keys() {
        assert_eq!(percent_decode("platform%3Awii").as_deref(), Some("platform:wii"));
        assert_eq!(percent_decode("pok%C3%A9mon").as_deref(), Some("pokémon"));
        assert_eq!(percent_decode("mal%"), None);
        assert_eq!(percent_decode("mal%é"), None);
        assert_eq!(percent_decode(""), None);
    }
}
