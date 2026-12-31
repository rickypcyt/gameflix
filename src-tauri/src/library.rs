//! Lectura y validación de `library.json`.

use crate::lang::tr;
use crate::art::Metas;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Deserialize)]
pub struct Emulator {
    pub exe: String,
    #[serde(default = "rom_only")]
    pub args: Vec<String>,
    /// Argumentos para abrirlo solo, sin juego. Casi ninguno los necesita.
    #[serde(default, rename = "openArgs")]
    pub open_args: Vec<String>,
    /// Parejas de tecla y acción que se muestran en la ficha.
    #[serde(default)]
    pub controls: Vec<(String, String)>,
}

fn rom_only() -> Vec<String> {
    vec!["{rom}".into()]
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Launch {
    Steam {
        app_id: u32,
        label: Option<String>,
    },
    Exe {
        path: String,
        #[serde(default)]
        args: Vec<String>,
        cwd: Option<String>,
        #[serde(default)]
        admin: bool,
        /// Carpeta cuyos procesos cuentan como "el juego" al medir el tiempo.
        track_dir: Option<String>,
        label: Option<String>,
    },
    Emulator {
        emulator: String,
        rom: String,
        label: Option<String>,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: String,
    pub title: String,
    pub platform: String,
    pub year: Option<u32>,
    pub developer: Option<String>,
    pub description: Option<String>,
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    pub cover: Option<String>,
    pub hero: Option<String>,
    pub logo: Option<String>,
    #[serde(default)]
    pub screenshots: Vec<String>,
    /// Si está vacío se usan los controles del emulador.
    #[serde(default)]
    pub controls: Vec<(String, String)>,
    #[serde(deserialize_with = "one_or_many")]
    pub launch: Vec<Launch>,
}

/// `launch` puede ser un objeto o una lista de objetos.
fn one_or_many<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<Launch>, D::Error> {
    let items = match Value::deserialize(d)? {
        Value::Array(items) => items,
        one => vec![one],
    };
    if items.is_empty() {
        return Err(serde::de::Error::custom(tr!("\"launch\" está vacío", "\"launch\" is empty")));
    }
    items
        .into_iter()
        .map(|v| serde_json::from_value(v).map_err(serde::de::Error::custom))
        .collect()
}

#[derive(Debug, Clone, Default)]
pub struct Library {
    pub platforms: BTreeMap<String, String>,
    pub emulators: HashMap<String, Emulator>,
    pub games: Vec<Game>,
    /// Entradas descartadas y su motivo. El resto de la biblioteca sigue cargando.
    pub warnings: Vec<String>,
}

/// `removed.json`: las fichas eliminadas, con la misma forma que `library.json`.
#[derive(Default, Serialize, Deserialize)]
pub struct Removed {
    pub games: Vec<Value>,
}

/// Quita un juego del texto de `library.json`. Devuelve el texto nuevo y lo quitado.
pub fn remove(text: &str, id: &str) -> Result<(String, Vec<Value>), String> {
    let mut root: Value =
        serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?;
    let mut gone = vec![];
    if let Some(games) = root["games"].as_array_mut() {
        games.retain(|game| {
            let keep = game["id"] != id;
            if !keep {
                gone.push(game.clone());
            }
            keep
        });
    }
    if gone.is_empty() {
        return Err(tr!("ese juego ya no está", "that game is gone"));
    }
    let text = serde_json::to_string_pretty(&root).map_err(|e| e.to_string())? + "\n";
    Ok((text, gone))
}

/// Lo que tiene que existir para que un juego siga en el PC: su exe, su ROM o su carpeta.
/// Los de Steam no guardan ruta.
pub fn target(data: &Path, launch: &Launch) -> Option<PathBuf> {
    match launch {
        Launch::Steam { .. } => None,
        Launch::Exe { path, track_dir: Some(dir), .. } => {
            let (path, dir) = (resolve(data, path), resolve(data, dir));
            // Si el exe está fuera, es el de un launcher como Epic y no dice nada del juego.
            Some(if path.starts_with(&dir) { path } else { dir })
        }
        Launch::Exe { path, .. } => Some(resolve(data, path)),
        Launch::Emulator { rom, .. } => Some(resolve(data, rom)),
    }
}

/// Con un disco desconectado, o una ruta que no se puede leer, no se sabe: no cuenta.
fn is_gone(path: &Path) -> bool {
    matches!(path.try_exists(), Ok(false)) && path.ancestors().last().is_some_and(Path::exists)
}

/// Juego que ya no está donde dice la biblioteca.
pub struct Lost {
    pub id: String,
    /// Dónde estaba; `None` si era de Steam.
    pub from: Option<PathBuf>,
}

/// Juegos que no se pueden abrir de ninguna forma porque ya no están.
/// `steam_gone` dice si un juego de Steam se ha desinstalado.
pub fn lost(lib: &Library, data: &Path, steam_gone: &dyn Fn(u32) -> bool) -> Vec<Lost> {
    let gone = |launch: &Launch| match launch {
        Launch::Steam { app_id, .. } => steam_gone(*app_id),
        other => target(data, other).is_some_and(|path| is_gone(&path)),
    };
    lib.games
        .iter()
        .filter(|game| game.launch.iter().all(gone))
        .map(|game| Lost { id: game.id.clone(), from: game.launch.iter().find_map(|l| target(data, l)) })
        .collect()
}

/// Cambia en `library.json` la ubicación de un juego que estaba en `from` y ahora en `to`.
/// Lo que se movió con él, como sus otros discos, también se arregla.
pub fn relocate(text: &str, data: &Path, id: &str, from: &Path, to: &Path) -> Result<String, String> {
    let parts = |path: &Path| -> Vec<String> {
        path.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect()
    };
    let equal = |a: &[String], b: &[String]| {
        a.len() == b.len() && a.iter().zip(b).all(|(a, b)| a.to_lowercase() == b.to_lowercase())
    };
    let (old, new) = (parts(from), parts(to));
    // De "D:/Juegos/X/x.exe" a "E:/X/x.exe" cambia "D:/Juegos" por "E:/".
    let tail = old.iter().rev().zip(new.iter().rev()).take_while(|(a, b)| a.to_lowercase() == b.to_lowercase()).count();
    let (old_root, new_root) = (&old[..old.len() - tail], &new[..new.len() - tail]);
    let moved = |path: &Path| -> Option<PathBuf> {
        let path = parts(path);
        if equal(&path, &old) {
            return Some(to.to_owned());
        }
        let inside = path.len() >= old_root.len() && equal(&path[..old_root.len()], old_root);
        let path: PathBuf = new_root.iter().chain(path.get(old_root.len()..)?).collect();
        (inside && path.exists()).then_some(path)
    };

    let mut root: Value =
        serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?;
    let game = root["games"].as_array_mut().and_then(|games| games.iter_mut().find(|g| g["id"] == id));
    let launch = game.and_then(|g| g.get_mut("launch")).ok_or_else(|| tr!("ese juego ya no está", "that game is gone"))?;
    let launches = match launch {
        Value::Array(items) => items.iter_mut().collect(),
        one => vec![one],
    };
    for launch in launches.into_iter().filter_map(Value::as_object_mut) {
        let mut changed = false;
        for key in ["path", "rom", "cwd", "trackDir"] {
            let Some(path) = launch.get(key).and_then(Value::as_str).map(|p| resolve(data, p)) else { continue };
            if path.exists() {
                continue;
            }
            if let Some(path) = moved(&path) {
                launch.insert(key.into(), path.to_string_lossy().replace('\\', "/").into());
                changed = true;
            } else if changed && matches!(key, "cwd" | "trackDir") {
                // Son opcionales, y una carpeta que no existe impediría abrir el juego.
                launch.remove(key);
            }
        }
    }
    Ok(serde_json::to_string_pretty(&root).map_err(|e| e.to_string())? + "\n")
}

/// Un error aquí significa que el archivo entero es inservible. Los fallos de
/// un juego concreto van a `warnings`.
pub fn parse(text: &str) -> Result<Library, String> {
    #[derive(Deserialize)]
    struct Raw {
        #[serde(default)]
        platforms: BTreeMap<String, String>,
        #[serde(default)]
        emulators: BTreeMap<String, Value>,
        games: Vec<Value>,
    }

    let raw: Raw =
        serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?;
    let mut lib = Library {
        platforms: raw.platforms,
        ..Default::default()
    };

    for (id, value) in raw.emulators {
        match serde_json::from_value(value) {
            Ok(e) => {
                lib.emulators.insert(id, e);
            }
            Err(e) => lib.warnings.push(tr!("Emulador \"{id}\": {e}", "Emulator \"{id}\": {e}")),
        }
    }

    let mut seen = HashSet::new();
    for (i, value) in raw.games.into_iter().enumerate() {
        let name = ["title", "id"]
            .iter()
            .find_map(|k| value.get(k)?.as_str())
            .map_or(tr!("Juego n.º {}", "Game no. {}", i + 1), str::to_owned);
        let game: Game = match serde_json::from_value(value) {
            Ok(g) => g,
            Err(e) => {
                lib.warnings.push(format!("{name}: {e}"));
                continue;
            }
        };
        if !seen.insert(game.id.clone()) {
            lib.warnings.push(tr!("{name}: id repetido \"{}\"", "{name}: duplicate id \"{}\"", game.id));
            continue;
        }
        for l in &game.launch {
            if let Launch::Emulator { emulator, .. } = l
                && !lib.emulators.contains_key(emulator)
            {
                lib.warnings
                    .push(tr!("{name}: no existe el emulador \"{emulator}\"", "{name}: there is no emulator \"{emulator}\""));
            }
        }
        lib.games.push(game);
    }
    Ok(lib)
}

/// Las rutas relativas parten de la carpeta de datos.
pub fn resolve(data: &Path, p: &str) -> PathBuf {
    data.join(p)
}

#[derive(Debug, Clone, Serialize)]
pub struct LaunchView {
    pub label: String,
    /// Id del emulador que lo abre, si usa uno.
    pub emulator: Option<String>,
    /// Motivo por el que no se puede lanzar, si lo hay.
    pub problem: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameView {
    pub id: String,
    pub title: String,
    pub platform: String,
    pub year: Option<u32>,
    pub developer: Option<String>,
    pub description: Option<String>,
    pub genres: Vec<String>,
    pub tags: Vec<String>,
    pub cover: Option<String>,
    pub hero: Option<String>,
    pub logo: Option<String>,
    pub screenshots: Vec<String>,
    pub launch: Vec<LaunchView>,
    pub controls: Vec<(String, String)>,
    /// Los datos o la carátula se eligieron a mano en el buscador.
    pub custom_info: bool,
    /// Tiene textos escritos a mano.
    pub edited: bool,
}

/// Lo que el usuario cambia a mano en la ficha. Manda sobre todo lo demás.
/// Un texto vacío, o un año 0, es «sin dato»; `None` es «como estaba».
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Edits {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub developer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genres: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover: Option<PathBuf>,
}

impl Edits {
    /// Añade los cambios nuevos y olvida los que dejan el dato como en `original`.
    pub fn update(&mut self, new: Edits, original: &GameView) {
        fn set<T: PartialEq>(slot: &mut Option<T>, new: Option<T>, original: T) {
            if let Some(new) = new {
                *slot = (new != original).then_some(new);
            }
        }
        let trim = |text: Option<String>| text.map(|t| t.trim().to_owned());
        // Un juego sin título no se podría encontrar: vacío es volver al original.
        let title = trim(new.title).map(|t| if t.is_empty() { original.title.clone() } else { t });
        set(&mut self.title, title, original.title.clone());
        set(&mut self.year, new.year, original.year.unwrap_or_default());
        let text = |t: &Option<String>| t.clone().unwrap_or_default();
        set(&mut self.developer, trim(new.developer), text(&original.developer));
        set(&mut self.description, trim(new.description), text(&original.description));
        set(&mut self.genres, new.genres, original.genres.clone());
    }

    pub fn apply(&self, game: &mut GameView) {
        let shown = |text: &String| (!text.is_empty()).then(|| text.clone());
        if let Some(title) = &self.title {
            game.title = title.clone();
        }
        if let Some(year) = self.year {
            game.year = (year > 0).then_some(year);
        }
        if let Some(developer) = &self.developer {
            game.developer = shown(developer);
        }
        if let Some(description) = &self.description {
            game.description = shown(description);
        }
        if let Some(genres) = &self.genres {
            game.genres = genres.clone();
        }
        // Si alguien borró el archivo, vuelve a verse la original.
        if let Some(cover) = self.cover.as_ref().filter(|path| path.is_file()) {
            game.cover = Some(cover.to_string_lossy().into_owned());
            game.custom_info = true;
        }
        game.edited = Edits { cover: None, ..self.clone() } != Edits::default();
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct EmulatorView {
    pub id: String,
    pub problem: Option<String>,
}

pub fn emulators(lib: &Library, data: &Path) -> Vec<EmulatorView> {
    let view = |(id, e): (&String, &Emulator)| EmulatorView {
        id: id.clone(),
        problem: (!resolve(data, &e.exe).is_file())
            .then(|| tr!("No se encuentra el emulador: {}", "Could not find the emulator: {}", e.exe)),
    };
    lib.emulators.iter().map(view).collect()
}

fn controls(lib: &Library, game: &Game) -> Vec<(String, String)> {
    if !game.controls.is_empty() {
        return game.controls.clone();
    }
    game.launch
        .iter()
        .find_map(|l| match l {
            Launch::Emulator { emulator, .. } => lib.emulators.get(emulator),
            _ => None,
        })
        .map(|e| e.controls.clone())
        .unwrap_or_default()
}

fn launch_view(lib: &Library, data: &Path, l: &Launch) -> LaunchView {
    let missing = |what: &str, p: &str| {
        (!resolve(data, p).is_file()).then(|| tr!("No se encuentra {what}: {p}", "Could not find {what}: {p}"))
    };
    let (label, fallback, problem) = match l {
        Launch::Steam { label, .. } => (label, "Steam".to_owned(), None),
        Launch::Exe { path, label, .. } => (label, "PC".to_owned(), missing(&tr!("el exe", "the exe"), path)),
        Launch::Emulator {
            emulator,
            rom,
            label,
        } => {
            let problem = match lib.emulators.get(emulator) {
                None => Some(tr!("Emulador sin configurar: {emulator}", "Emulator not set up: {emulator}")),
                Some(e) => missing(&tr!("el emulador", "the emulator"), &e.exe)
                    .or_else(|| missing(&tr!("la ROM", "the ROM"), rom)),
            };
            (label, emulator.clone(), problem)
        }
    };
    let emulator = match l {
        Launch::Emulator { emulator, .. } => Some(emulator.clone()),
        // BlueStacks abre los juegos de Android como un exe con argumentos.
        Launch::Exe { path, .. } if path.to_lowercase().ends_with("hd-player.exe") => {
            Some("bluestacks".to_owned())
        }
        _ => None,
    };
    LaunchView {
        emulator,
        label: label.clone().unwrap_or(fallback),
        problem,
    }
}

/// `image` traduce una dirección de internet a lo que se debe mostrar, o `None`
/// si se sabe que no existe.
pub fn view(
    lib: &Library,
    data: &Path,
    steam: Option<&Path>,
    metas: &Metas,
    image: &dyn Fn(&str, &str, &str) -> Option<String>,
) -> Vec<GameView> {
    let empty = Default::default();
    lib.games
        .iter()
        .map(|g| {
            let meta = metas.get(&g.id).unwrap_or(&empty);
            let app_id = g.launch.iter().find_map(|l| match l {
                Launch::Steam { app_id, .. } => Some(*app_id),
                _ => None,
            });
            let local = |slot: &str, p: &String| {
                if p.starts_with("https://") {
                    return image(&g.id, slot, p);
                }
                let path = resolve(data, p);
                path.is_file().then(|| path.to_string_lossy().into_owned())
            };
            // Lo elegido a mano manda; lo encontrado automáticamente solo rellena huecos.
            let art = |slot: &str, own: &Option<String>, found: &Option<String>, file: &str| {
                let own = || own.as_ref().and_then(|p| local(slot, p));
                let found = || found.as_ref().and_then(|p| local(slot, p));
                // La copia de Steam tiene menos calidad: solo vale mientras se baja la buena.
                let steam = || {
                    let shown = local(slot, &steam_url(app_id?, file));
                    match shown {
                        Some(path) if !path.starts_with("https://") => Some(path),
                        other => steam.and_then(|s| steam_cache(s, app_id?, file)).or(other),
                    }
                };
                if meta.manual {
                    found().or_else(own).or_else(steam)
                } else {
                    own().or_else(steam).or_else(found)
                }
            };
            let text = |own: &Option<String>, found: &Option<String>| {
                let (a, b) = if meta.manual { (found, own) } else { (own, found) };
                a.clone().or_else(|| b.clone())
            };
            let list = |own: &Vec<String>, found: &Vec<String>| {
                let (a, b) = if meta.manual { (found, own) } else { (own, found) };
                if a.is_empty() { b.clone() } else { a.clone() }
            };
            GameView {
                id: g.id.clone(),
                title: g.title.clone(),
                platform: g.platform.clone(),
                year: if meta.manual { meta.year.or(g.year) } else { g.year.or(meta.year) },
                developer: text(&g.developer, &meta.developer),
                description: text(&g.description, &meta.description),
                genres: list(&g.genres, &meta.genres),
                tags: g.tags.clone(),
                cover: art("cover", &g.cover, &meta.cover, "library_600x900.jpg"),
                hero: art("hero", &g.hero, &meta.hero, "library_hero.jpg"),
                logo: art("logo", &g.logo, &None, "logo.png"),
                screenshots: list(&g.screenshots, &meta.screenshots)
                    .iter()
                    .filter_map(|p| local("captura", p))
                    .collect(),
                launch: g.launch.iter().map(|l| launch_view(lib, data, l)).collect(),
                controls: controls(lib, g),
                custom_info: meta.manual,
                edited: false,
            }
        })
        .collect()
}

fn steam_url(app_id: u32, file: &str) -> String {
    format!("https://cdn.cloudflare.steamstatic.com/steam/apps/{app_id}/{file}")
}

/// Imagen que ya tiene guardada el propio Steam.
fn steam_cache(steam: &Path, app_id: u32, file: &str) -> Option<String> {
    let cache = steam.join("appcache").join("librarycache");
    let dir = cache.join(app_id.to_string());
    let mut candidates = vec![cache.join(format!("{app_id}_{file}")), dir.join(file)];
    // Las versiones recientes guardan cada imagen en una subcarpeta con hash.
    if let Ok(entries) = std::fs::read_dir(&dir) {
        candidates.extend(entries.flatten().map(|e| e.path().join(file)));
    }
    let found = candidates.into_iter().find(|p| p.is_file())?;
    Some(found.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_single_and_multiple_launches() {
        let lib = parse(
            r#"{"emulators":{"pcsx2":{"exe":"p.exe"}},"games":[
            {"id":"a","title":"A","platform":"steam","launch":{"type":"steam","appId":1}},
            {"id":"b","title":"B","platform":"ps2","launch":[
              {"type":"emulator","emulator":"pcsx2","rom":"b.iso"},
              {"type":"exe","path":"b.exe","trackDir":"C:/b"}]}]}"#,
        )
        .unwrap();
        assert!(lib.warnings.is_empty(), "{:?}", lib.warnings);
        assert_eq!(lib.games[0].launch.len(), 1);
        assert_eq!(lib.games[1].launch.len(), 2);
        assert_eq!(lib.emulators["pcsx2"].args, ["{rom}"]);
        let shown = emulators(&lib, Path::new("."));
        assert!(shown[0].id == "pcsx2" && shown[0].problem.is_some());
    }

    #[test]
    fn game_controls_replace_the_emulator_ones() {
        let lib = parse(
            r#"{"emulators":{"e":{"exe":"e.exe","controls":[["K","A"]]}},"games":[
            {"id":"a","title":"A","platform":"wii","launch":{"type":"emulator","emulator":"e","rom":"a"}},
            {"id":"b","title":"B","platform":"wii","controls":[["K","Saltar"]],
             "launch":{"type":"emulator","emulator":"e","rom":"b"}}]}"#,
        )
        .unwrap();
        assert_eq!(controls(&lib, &lib.games[0]), [("K".to_owned(), "A".to_owned())]);
        assert_eq!(controls(&lib, &lib.games[1]), [("K".to_owned(), "Saltar".to_owned())]);
    }

    #[test]
    fn a_bad_game_does_not_hide_the_rest() {
        let lib = parse(
            r#"{"games":[
            {"id":"a","title":"A","platform":"pc","launch":{"type":"exe","path":"a.exe"}},
            {"id":"a","title":"Repe","platform":"pc","launch":{"type":"exe","path":"a.exe"}},
            {"id":"x","title":"Sin launch","platform":"pc"},
            {"id":"y","title":"Vacio","platform":"pc","launch":[]},
            {"id":"z","title":"Emu","platform":"gba","launch":{"type":"emulator","emulator":"no","rom":"r"}}]}"#,
        )
        .unwrap();
        assert_eq!(lib.games.len(), 2);
        assert_eq!(lib.warnings.len(), 4, "{:?}", lib.warnings);
    }

    #[test]
    fn chosen_art_wins_and_found_art_only_fills_gaps() {
        use crate::art::Meta;
        let lib = parse(
            r#"{"games":[{"id":"a","title":"A","platform":"pc","year":2000,
            "cover":"https://x/own.png","launch":{"type":"exe","path":"a.exe"}}]}"#,
        )
        .unwrap();
        let show = |manual| {
            let meta = Meta {
                manual,
                year: Some(2020),
                developer: Some("Dev".into()),
                cover: Some("https://x/found.png".into()),
                ..Default::default()
            };
            let metas = Metas::from([("a".to_owned(), meta)]);
            view(&lib, Path::new("."), None, &metas, &|_, _, u| Some(u.into())).remove(0)
        };
        let auto = show(false);
        assert_eq!(auto.cover.as_deref(), Some("https://x/own.png"));
        assert_eq!((auto.year, auto.developer.as_deref()), (Some(2000), Some("Dev")));
        let chosen = show(true);
        assert_eq!(chosen.cover.as_deref(), Some("https://x/found.png"));
        assert_eq!(chosen.year, Some(2020));
    }

    #[test]
    fn edits_win_and_only_keep_what_differs() {
        let lib = parse(
            r#"{"games":[{"id":"a","title":"A","platform":"pc","year":2000,"developer":"Dev",
            "launch":{"type":"exe","path":"a.exe"}}]}"#,
        )
        .unwrap();
        let game = || view(&lib, Path::new("."), None, &Metas::new(), &|_, _, _| None).remove(0);
        let mut edits = Edits::default();
        let change = Edits {
            title: Some(" Mi juego ".into()),
            year: Some(2000),
            developer: Some(String::new()),
            genres: Some(vec!["Acción".into()]),
            ..Default::default()
        };
        edits.update(change, &game());
        assert_eq!(edits.year, None, "igual que el original: no se guarda");
        let mut shown = game();
        edits.apply(&mut shown);
        assert_eq!((shown.title.as_str(), shown.year), ("Mi juego", Some(2000)));
        assert!(shown.developer.is_none() && shown.genres == ["Acción"] && shown.edited);

        // Volver a escribir lo original, o borrar el título, deshace el cambio.
        let undo = Edits {
            title: Some(String::new()),
            developer: Some("Dev".into()),
            genres: Some(vec![]),
            ..Default::default()
        };
        edits.update(undo, &game());
        assert_eq!(edits, Edits::default());
    }

    #[test]
    fn removes_only_the_chosen_game() {
        let text = r#"{"extra":1,"games":[
            {"id":"a","title":"A","platform":"pc","launch":{"type":"exe","path":"C:/no/a.exe"}},
            {"id":"b","title":"B","platform":"steam","launch":{"type":"steam","appId":7}}]}"#;
        let (left, gone) = remove(text, "a").unwrap();
        assert!(left.contains("\"extra\": 1"));
        let lib = parse(&left).unwrap();
        assert_eq!((lib.games.len(), lib.games[0].id.as_str()), (1, "b"));
        assert_eq!((gone.len(), gone[0]["title"].as_str()), (1, Some("A")));
        assert!(remove(&left, "a").is_err());
    }

    #[test]
    fn notices_and_fixes_games_that_moved() {
        let dir = std::env::temp_dir().join(format!("gameflix-lost-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        for file in ["here.exe", "new/X/bin/x.exe", "new/r1.iso", "new/r2.iso"] {
            let file = dir.join(file);
            std::fs::create_dir_all(file.parent().unwrap()).unwrap();
            std::fs::write(file, "").unwrap();
        }
        let text = r#"{"emulators":{"e":{"exe":"no.exe"}},"games":[
            {"id":"ok","title":"A","platform":"pc","launch":{"type":"exe","path":"here.exe"}},
            {"id":"x","title":"X","platform":"pc","launch":
              {"type":"exe","path":"old/X/bin/x.exe","trackDir":"old/X","cwd":"old/nada"}},
            {"id":"half","title":"H","platform":"pc","launch":[
              {"type":"exe","path":"no.exe"},{"type":"exe","path":"here.exe"}]},
            {"id":"epic","title":"E","platform":"epic","launch":
              {"type":"exe","path":"no-launcher.exe","trackDir":"new"}},
            {"id":"s","title":"S","platform":"steam","launch":{"type":"steam","appId":7}},
            {"id":"r","title":"R","platform":"ps1","launch":[
              {"type":"emulator","emulator":"e","rom":"old/r1.iso"},
              {"type":"emulator","emulator":"e","rom":"old/r2.iso"}]}]}"#;
        let ids = |text: &str, steam: bool| -> Vec<String> {
            lost(&parse(text).unwrap(), &dir, &|_| steam).into_iter().map(|l| l.id).collect()
        };
        assert_eq!(ids(text, false), ["x", "r"]);
        assert_eq!(ids(text, true), ["x", "s", "r"]);

        let text = relocate(text, &dir, "x", &dir.join("old/X/bin/x.exe"), &dir.join("new/X/bin/x.exe")).unwrap();
        let text = relocate(&text, &dir, "r", &dir.join("old/r1.iso"), &dir.join("new/r1.iso")).unwrap();
        assert!(ids(&text, false).is_empty());
        let lib = parse(&text).unwrap();
        let Launch::Exe { track_dir, cwd, .. } = &lib.games[1].launch[0] else { panic!() };
        assert!(track_dir.as_ref().unwrap().ends_with("new/X") && cwd.is_none());
        let Launch::Emulator { rom, .. } = &lib.games[5].launch[1] else { panic!() };
        assert!(rom.ends_with("new/r2.iso"));
        let _ = std::fs::remove_dir_all(&dir);

        // Un disco desconectado no es un juego borrado.
        if let Some(drive) = ('D'..='Z').map(|l| format!("{l}:/")).find(|d| !Path::new(d).exists()) {
            assert!(!is_gone(&Path::new(&drive).join("x.exe")));
        }
    }

    #[test]
    fn tolerates_bom_and_rejects_broken_json() {
        assert!(parse("\u{feff}{\"games\":[]}").is_ok());
        assert!(parse("{\"games\":[").is_err());
    }
}
