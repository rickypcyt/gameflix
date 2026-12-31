//! Encuentra el desinstalador de un juego. No borra nada: solo abre el suyo.

use crate::launch::{is_specific, normalize, shell_open_raw, steam_path};
use crate::library::{Launch, Library, target};
use crate::scan::steam_gone;
use serde::Serialize;
use std::path::{Path, PathBuf};
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

#[derive(Debug, PartialEq, Serialize)]
pub struct Uninstaller {
    /// Nombre con el que lo conoce Windows, para que el usuario lo compruebe.
    pub name: Option<String>,
    /// Archivo que se abre; nada si lo hace Steam.
    pub place: Option<String>,
    #[serde(skip)]
    file: String,
    #[serde(skip)]
    args: String,
}

impl Uninstaller {
    pub fn open(&self) -> Result<(), String> {
        let dir = Path::new(&self.file).parent().filter(|d| d.is_dir());
        shell_open_raw(&self.file, &self.args, dir, false)
    }
}

/// Programa apuntado en «Aplicaciones instaladas» de Windows.
struct Entry {
    name: String,
    dir: String,
    command: String,
}

fn installed() -> Vec<Entry> {
    const KEYS: &[(winreg::HKEY, &str)] = &[
        (HKEY_CURRENT_USER, "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
        (HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
        (HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
    ];
    let mut entries = vec![];
    for (root, path) in KEYS {
        let Ok(list) = winreg::RegKey::predef(*root).open_subkey(path) else { continue };
        for key in list.enum_keys().flatten().filter_map(|id| list.open_subkey(id).ok()) {
            let text = |name| key.get_value::<String, _>(name).unwrap_or_default();
            entries.push(Entry { name: text("DisplayName"), dir: text("InstallLocation"), command: text("UninstallString") });
        }
    }
    entries
}

/// Separa `"C:\a b\unins.exe" /X` en programa y argumentos. Algunos no llevan comillas.
fn split(command: &str) -> Option<(String, String)> {
    let command = command.trim();
    let (file, args) = match command.strip_prefix('"') {
        Some(rest) => rest.split_once('"')?,
        None => command.split_at(command.to_ascii_lowercase().find(".exe")? + 4),
    };
    Some((file.to_owned(), args.trim().to_owned()))
}

fn is_inside(path: &str, dir: &str) -> bool {
    path.strip_prefix(dir).is_some_and(|rest| rest.starts_with('\\') || rest.is_empty())
}

/// `others`: dónde están los demás juegos. Una carpeta con varios no es la de este, y su
/// desinstalador sería de otra cosa.
fn choose(game: &Path, others: &[PathBuf], entries: &[Entry]) -> Option<Uninstaller> {
    let path = normalize(game);
    let others: Vec<_> = others.iter().map(normalize).filter(|o| *o != path).collect();
    let own = |dir: &str| {
        is_specific(Path::new(dir)) && is_inside(&path, dir) && !others.iter().any(|o| is_inside(o, dir))
    };

    let mut best: Option<(usize, Uninstaller)> = None;
    for entry in entries {
        let Some((file, args)) = split(&entry.command) else { continue };
        let mut dir = normalize(entry.dir.trim().trim_matches('"'));
        if dir.is_empty() {
            dir = Path::new(&file).parent().map(normalize).unwrap_or_default();
        }
        // El de Windows Installer no lleva ruta: siempre está.
        let exists = Path::new(&file).is_file() || file.to_ascii_lowercase().starts_with("msiexec");
        // La carpeta más concreta es la que más se parece a la del juego.
        if exists && own(&dir) && best.as_ref().is_none_or(|(len, _)| dir.len() > *len) {
            let name = Some(entry.name.clone()).filter(|n| !n.is_empty());
            best = Some((dir.len(), Uninstaller { name, place: Some(file.clone()), file, args }));
        }
    }
    if let Some((_, found)) = best {
        return Some(found);
    }

    // Sin apuntar en Windows: se busca al lado del juego y en las carpetas que lo contienen.
    game.ancestors().take(5).filter(|dir| own(&normalize(dir))).find_map(|dir| {
        let mut files: Vec<_> = std::fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).collect();
        files.sort();
        let file = files.into_iter().find(|file| {
            let name = file.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
            name.starts_with("unins") && name.ends_with(".exe") && file.is_file()
        })?;
        let file = file.to_string_lossy().replace('/', "\\");
        Some(Uninstaller { name: None, place: Some(file.clone()), file, args: String::new() })
    })
}

pub fn find(lib: &Library, data: &Path, id: &str) -> Option<Uninstaller> {
    let game = lib.games.iter().find(|g| g.id == id)?;
    let places = |launch: &Launch| target(data, launch);
    let others: Vec<_> =
        lib.games.iter().filter(|g| g.id != id).flat_map(|g| &g.launch).filter_map(places).collect();
    let entries = installed();
    game.launch.iter().find_map(|launch| match launch {
        Launch::Steam { app_id, .. } => (!steam_gone(steam_path().as_deref(), *app_id)).then(|| Uninstaller {
            name: None,
            place: None,
            file: format!("steam://uninstall/{app_id}"),
            args: String::new(),
        }),
        // Una ROM no se instala, y lo que hay alrededor puede ser el emulador.
        Launch::Emulator { .. } => None,
        // Los juegos de Android se abren con BlueStacks: se desinstalaría entero.
        Launch::Exe { path, .. } if path.to_lowercase().ends_with("hd-player.exe") => None,
        Launch::Exe { .. } => choose(&target(data, launch)?, &others, &entries),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_commands() {
        let split = |c| split(c).unwrap();
        assert_eq!(split(r#""C:\a b\unins000.exe" /LOG"#), (r"C:\a b\unins000.exe".into(), "/LOG".into()));
        assert_eq!(split(r"C:\a b\Uninst.EXE /All"), (r"C:\a b\Uninst.EXE".into(), "/All".into()));
        assert_eq!(split("MsiExec.exe /X{1}"), ("MsiExec.exe".into(), "/X{1}".into()));
    }

    #[test]
    fn finds_the_uninstaller_of_the_game_and_no_other() {
        let root = std::env::temp_dir().join(format!("gameflix-unins-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for file in ["unins000.exe", "A/bin/a.exe", "A/unins000.exe", "B/b.exe", "C/c.exe", "C/quitar.exe"] {
            let file = root.join(file);
            std::fs::create_dir_all(file.parent().unwrap()).unwrap();
            std::fs::write(file, "").unwrap();
        }
        let at = |path: &str| root.join(path);
        let entry = |name: &str, dir: PathBuf, file: PathBuf| Entry {
            name: name.into(),
            dir: dir.display().to_string(),
            command: format!("\"{}\" /X", file.display()),
        };
        let entries = [
            entry("Todo", root.clone(), at("unins000.exe")),
            entry("C", at("C"), at("C/quitar.exe")),
            entry("B roto", at("B"), at("B/no.exe")),
        ];
        let games = [at("A/bin/a.exe"), at("B/b.exe"), at("C/c.exe")];
        let find = |i: usize| choose(&games[i], &games, &entries);
        assert_eq!(normalize(find(0).unwrap().file), normalize(at("A/unins000.exe")));
        assert_eq!(find(1), None, "el de la carpeta común no es el suyo");
        let c = find(2).unwrap();
        assert_eq!((c.name.as_deref(), c.args.as_str()), (Some("C"), "/X"));
        let _ = std::fs::remove_dir_all(&root);
    }
}
