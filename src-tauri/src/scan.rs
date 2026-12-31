//! Busca juegos instalados, juegos sueltos, ROMs y emuladores. Solo lee.

use crate::lang::tr;
use crate::library::{self, Launch, Library, Lost};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use winreg::RegKey;
use winreg::enums::{HKEY_CLASSES_ROOT, HKEY_LOCAL_MACHINE};

const MAX_DEPTH: usize = 7;

struct KnownEmulator {
    id: &'static str,
    /// Principio del nombre del exe, en minúsculas.
    exe: &'static [&'static str],
    platforms: &'static [&'static str],
    args: &'static [&'static str],
}

const fn emulator(
    id: &'static str,
    exe: &'static [&'static str],
    platforms: &'static [&'static str],
    args: &'static [&'static str],
) -> KnownEmulator {
    KnownEmulator { id, exe, platforms, args }
}

/// Si hay varios para una consola, gana el que está antes.
const EMULATORS: &[KnownEmulator] = &[
    emulator("dolphin", &["dolphin.exe"], &["gamecube", "wii"], &["-b", "-e", "{rom}"]),
    emulator("pcsx2", &["pcsx2-qt"], &["ps2"], &["-batch", "-fullscreen", "--", "{rom}"]),
    emulator("duckstation", &["duckstation-qt"], &["ps1"], &["-batch", "-fullscreen", "--", "{rom}"]),
    emulator("ppsspp", &["ppssppwindows"], &["psp"], &["--fullscreen", "{rom}"]),
    emulator("eden", &["eden.exe"], &["switch"], &["-f", "-g", "{rom}"]),
    emulator("citron", &["citron.exe"], &["switch"], &["-f", "-g", "{rom}"]),
    emulator("yuzu", &["yuzu.exe"], &["switch"], &["-f", "-g", "{rom}"]),
    emulator("ryujinx", &["ryujinx.exe"], &["switch"], &["{rom}"]),
    emulator("azahar", &["azahar.exe"], &["3ds"], &["{rom}"]),
    emulator("lime3ds", &["lime3ds.exe", "lime3ds-gui.exe"], &["3ds"], &["{rom}"]),
    emulator("citra", &["citra-qt.exe"], &["3ds"], &["{rom}"]),
    emulator("melonds", &["melonds.exe"], &["nds"], &["{rom}"]),
    emulator("desmume", &["desmume"], &["nds"], &["{rom}"]),
    emulator("cemu", &["cemu.exe"], &["wiiu"], &["-f", "-g", "{rom}"]),
    emulator("mgba", &["mgba.exe"], &["gba", "gb", "gbc"], &["-f", "{rom}"]),
    emulator("visualboyadvance-m", &["visualboyadvance-m"], &["gba", "gb", "gbc"], &["{rom}"]),
    emulator("snes9x", &["snes9x"], &["snes"], &["{rom}"]),
    emulator("mesen", &["mesen.exe"], &["nes", "snes", "gb", "gbc", "gba"], &["{rom}"]),
    emulator("project64", &["project64.exe"], &["n64"], &["{rom}"]),
    emulator("flycast", &["flycast.exe"], &["dreamcast"], &["{rom}"]),
    emulator("xemu", &["xemu.exe"], &["xbox"], &["-full-screen", "-dvd_path", "{rom}"]),
    emulator("xenia", &["xenia.exe", "xenia_canary.exe"], &["xbox360"], &["{rom}"]),
];

/// Nombres de carpeta que dicen de qué consola son las ROMs que hay dentro.
const FOLDERS: &[(&str, &[&str])] = &[
    ("ps1", &["ps1", "psx", "playstation", "playstation1", "sonyplaystation"]),
    ("ps2", &["ps2", "playstation2", "sonyplaystation2"]),
    ("psp", &["psp", "playstationportable"]),
    ("gamecube", &["gamecube", "gc", "ngc", "nintendogamecube"]),
    ("wii", &["wii", "nintendowii"]),
    ("wiiu", &["wiiu", "nintendowiiu"]),
    ("switch", &["switch", "nintendoswitch"]),
    ("nes", &["nes", "famicom"]),
    ("snes", &["snes", "supernintendo", "superfamicom"]),
    ("n64", &["n64", "nintendo64"]),
    ("gb", &["gb", "gameboy"]),
    ("gbc", &["gbc", "gameboycolor"]),
    ("gba", &["gba", "gameboyadvance"]),
    ("nds", &["nds", "ds", "nintendods"]),
    ("3ds", &["3ds", "n3ds", "nintendo3ds"]),
    ("dreamcast", &["dreamcast", "dc", "segadreamcast"]),
    ("xbox", &["xbox", "xboxclassic"]),
    ("xbox360", &["xbox360", "x360"]),
];

/// Juego encontrado que aún no está en la biblioteca.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    /// Identifica la fila mientras dura la búsqueda.
    pub key: usize,
    pub title: String,
    pub platform: String,
    /// Dónde está, para que el usuario lo reconozca.
    pub place: String,
    /// Programas que podrían abrirlo, el más probable primero. Solo en juegos sueltos.
    pub choices: Vec<String>,
    /// Algo que conviene mirar antes de añadirlo.
    pub doubt: Option<String>,
    /// No va a funcionar tal como está: sale sin marcar.
    pub broken: bool,
    #[serde(skip)]
    launch: Vec<Value>,
    /// Id de Steam u otro fijo; si no, sale del título.
    #[serde(skip)]
    id: Option<String>,
    #[serde(skip)]
    dir: Option<PathBuf>,
}

/// ROMs que no se pueden añadir porque falta un emulador.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Lonely {
    platform: String,
    count: usize,
    /// Los que servirían.
    emulators: Vec<&'static str>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Scan {
    pub games: Vec<Found>,
    pub lonely: Vec<Lonely>,
    /// ROMs de consola desconocida.
    pub unknown: usize,
    /// Carpetas elegidas por el usuario y las que se miran sin pedirlo.
    pub folders: Vec<PathBuf>,
    pub usual: Vec<PathBuf>,
    #[serde(skip)]
    new_emulators: BTreeMap<String, Value>,
}

struct Dir {
    path: PathBuf,
    name: String,
    files: Vec<(String, u64)>,
    dirs: Vec<Dir>,
}

const SKIPPED: &[&str] = &[
    "$recycle.bin", "system volume information", "windows", "windows.old", "programdata", "program files",
    "program files (x86)", "recovery", "node_modules", "_commonredist", "commonredist", "redist", "__macosx",
    "steam", "steamlibrary", "steamapps", "epic games", "riot games",
];

fn read_dir(path: &Path, depth: usize) -> Dir {
    let name = path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned();
    let mut dir = Dir { path: path.to_owned(), name, files: vec![], dirs: vec![] };
    for entry in std::fs::read_dir(path).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        // Los enlaces pueden formar bucles o repetir una carpeta.
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_symlink() || name.starts_with('.') {
            continue;
        }
        if kind.is_dir() {
            if depth < MAX_DEPTH && !SKIPPED.contains(&name.to_lowercase().as_str()) {
                dir.dirs.push(read_dir(&entry.path(), depth + 1));
            }
        } else if let Ok(meta) = entry.metadata() {
            dir.files.push((name, meta.len()));
        }
    }
    dir.dirs.sort_by(|a, b| a.name.cmp(&b.name));
    dir.files.sort();
    dir
}

/// Letras y cifras en minúscula y sin acentos: "Hades II" y "hades2" quedan iguales.
fn plain(text: &str) -> String {
    let words = text.split(|c: char| !c.is_alphanumeric()).map(|word| {
        match word.to_lowercase().as_str() {
            "ii" => "2".into(),
            "iii" => "3".into(),
            "iv" => "4".into(),
            other => other.to_owned(),
        }
    });
    words
        .collect::<String>()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ñ' => 'n',
            other => other,
        })
        .collect()
}

fn slug(title: &str) -> String {
    let words = title.split(|c: char| !c.is_alphanumeric() && c != '\'');
    let words: Vec<_> = words
        .map(|w| w.chars().map(|c| plain(&c.to_string())).collect::<String>())
        .filter(|w| !w.is_empty())
        .collect();
    if words.is_empty() { "juego".into() } else { words.join("-") }
}

/// Quita lo que va entre paréntesis o corchetes.
fn without_brackets(text: &str) -> String {
    let mut depth = 0;
    let mut out = String::new();
    for c in text.chars() {
        match c {
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth = (depth - 1).max(0),
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out
}

fn is_version(word: &str) -> bool {
    let digits = word.trim_start_matches(['v', 'V']);
    let marked = digits.len() < word.len();
    digits.starts_with(|c: char| c.is_ascii_digit())
        && (marked || (digits.contains('.') && digits.chars().all(|c| c.is_ascii_digit() || c == '.')))
}

fn clean_title(name: &str, rom: bool) -> String {
    let mut text = without_brackets(name).replace('_', " ");
    if !text.trim().contains(' ') {
        // "Star.Wars.The.Complete.Saga": los puntos hacen de espacio.
        text = text.replace('.', " ");
    }
    if rom {
        // "0085 - Jump Super Stars"
        if let Some((number, rest)) = text.clone().split_once(" - ")
            && number.trim().len() == 4
            && number.trim().chars().all(|c| c.is_ascii_digit())
        {
            text = rest.to_owned();
        }
        // "Simpsons, The - Hit & Run"
        for article in ["The", "A", "El", "La", "Los"] {
            let tail = format!(", {article}");
            if let Some(at) = text.find(&tail)
                && matches!(text[at + tail.len()..].trim_start().chars().next(), None | Some('-'))
            {
                text = format!("{article} {}{}", &text[..at], &text[at + tail.len()..]);
                break;
            }
        }
    }
    if rom {
        // "Super Mario 3D Land Español", "Majora's Mask 3D Decrypted"
        while let Some((start, last)) = text.trim_end().rsplit_once(' ')
            && ["decrypted", "español", "spanish", "usa", "eur"].contains(&last.to_lowercase().as_str())
        {
            text = start.to_owned();
        }
    }
    const NOISE: &[&str] = &[
        "repack", "fitgirl", "dodi", "goldberg", "codex", "skidrow", "plaza", "rune", "tenoke", "empress",
        "flt", "gog", "pc", "portable", "win64", "win32", "x64", "x86", "windows", "multi", "steamrip", "com",
    ];
    let mut words: Vec<&str> = vec![];
    for word in text.split_whitespace() {
        // Lo que sigue a la versión o al grupo ya no es el título.
        let bare = word.trim_matches(['-', '.', ',']);
        if !words.is_empty() && !rom && (is_version(bare) || NOISE.contains(&bare.to_lowercase().as_str())) {
            break;
        }
        words.push(word);
    }
    let mut title = words.join(" ");
    if !rom
        && let Some((start, group)) = title.rsplit_once('-')
        && NOISE.contains(&group.to_lowercase().as_str())
    {
        title = start.to_owned();
    }
    let title = title.trim_matches([' ', '-', ',']);
    // "New Super Mario Bros." acaba en punto; una carpeta, no.
    let title = if rom { title } else { title.trim_matches('.') }.trim().to_owned();
    if title.is_empty() { name.to_owned() } else { title }
}

fn is_exe(name: &str) -> bool {
    name.to_lowercase().ends_with(".exe")
}

/// Exes que acompañan al juego pero no lo abren.
fn is_extra(name: &str) -> bool {
    const PARTS: &[&str] = &[
        "unins", "crash", "redist", "dxsetup", "dxwebsetup", "directx", "dotnet", "oalinst", "setup", "install",
        "config", "settings", "updater", "helper", "server", "editor", "benchmark", "errorreport", "quicksfv",
        "cleanup", "touchup", "activation", "anticheat", "beservice", "cefprocess", "subprocess", "webhelper",
        "ffmpeg", "ffprobe", "python", "7z", "unrar", "curl", "overlay", "diagnostic", "physx", "physxloader",
    ];
    let name = name.to_lowercase();
    PARTS.iter().any(|part| name.contains(part))
}

fn known_emulator(exe: &str) -> Option<&'static KnownEmulator> {
    let exe = exe.to_lowercase();
    if !exe.ends_with(".exe") {
        return None;
    }
    EMULATORS.iter().find(|e| e.exe.iter().any(|start| exe.starts_with(start)))
}

fn has_game_exe(dir: &Dir) -> bool {
    dir.files.iter().any(|(name, _)| is_exe(name) && !is_extra(name)) || dir.dirs.iter().any(has_game_exe)
}

/// Subcarpetas en las que un juego guarda su exe.
fn is_inner(name: &str) -> bool {
    const INNER: &[&str] = &[
        "bin", "binaries", "game", "ship", "engine", "system", "retail", "release", "build", "x64", "x86", "win64",
        "win32", "win", "windows", "bin64", "bin32", "app", "pc", "exe",
    ];
    INNER.contains(&name.to_lowercase().as_str())
}

/// Exes de un juego con su puntuación, el mejor primero.
fn rank(dir: &Dir, title: &str) -> Vec<(i64, PathBuf)> {
    fn collect(dir: &Dir, depth: i64, out: &mut Vec<(i64, PathBuf, u64)>) {
        for (name, size) in &dir.files {
            if is_exe(name) && !is_extra(name) {
                out.push((depth, dir.path.join(name), *size));
            }
        }
        for sub in &dir.dirs {
            collect(sub, depth + 1, out);
        }
    }
    let mut all = vec![];
    collect(dir, 0, &mut all);
    let wanted = plain(title);
    let initials: String = title.split_whitespace().filter_map(|w| w.chars().next()).collect();
    let mut ranked: Vec<_> = all
        .into_iter()
        .map(|(depth, path, size)| {
            let stem = path.file_stem().unwrap_or_default().to_string_lossy().to_lowercase();
            let mut name = plain(&stem);
            for tail in ["win64shipping", "shipping", "win64", "win32", "x64", "x86"] {
                name = name.strip_suffix(tail).unwrap_or(&name).to_owned();
            }
            let related = name.len() >= 3 && wanted.len() >= 3;
            let mut score = -5 * depth + (3.0 * (size as f64 / 1e6 + 1.0).log2()).min(20.0) as i64;
            score += if name == wanted {
                50
            } else if related && (wanted.contains(&name) || name.contains(&wanted)) {
                30
            } else if name == plain(&initials) {
                20
            } else {
                0
            };
            score -= if stem.contains("launch") { 25 } else { 0 };
            score -= if stem.contains("shipping") { 10 } else { 0 };
            (score, path)
        })
        .collect();
    ranked.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    ranked
}

/// Consola de una carpeta por su nombre o el de las que la contienen.
fn folder_platform(path: &Path) -> Option<&'static str> {
    path.ancestors().find_map(|dir| {
        let name = plain(&dir.file_name()?.to_string_lossy());
        FOLDERS.iter().find(|(_, names)| names.contains(&name.as_str())).map(|(id, _)| *id)
    })
}

fn read_at(file: &mut File, at: u64, len: usize) -> Option<Vec<u8>> {
    let mut bytes = vec![0; len];
    file.seek(SeekFrom::Start(at)).ok()?;
    file.read_exact(&mut bytes).ok()?;
    Some(bytes)
}

/// Consola de una imagen de disco, mirando dentro.
fn disc_platform(path: &Path) -> Option<&'static str> {
    let mut file = File::open(path).ok()?;
    let head = read_at(&mut file, 0, 0x60)?;
    let nintendo = |head: &[u8]| {
        if head[0x1C..0x20] == [0xC2, 0x33, 0x9F, 0x3D] {
            Some("gamecube")
        } else if head[0x18..0x1C] == [0x5D, 0x1C, 0x9E, 0xA3] {
            Some("wii")
        } else {
            None
        }
    };
    if let Some(found) = nintendo(&head) {
        return Some(found);
    }
    match &head[..4] {
        b"RVZ\x01" | b"WIA\x01" => return if head[0x4B] == 1 { Some("gamecube") } else { Some("wii") },
        b"WBFS" => return Some("wii"),
        [0x01, 0xC0, 0x0B, 0xB1] => return if head[4] == 0 { Some("gamecube") } else { Some("wii") },
        b"CISO" => {
            return match read_at(&mut file, 0x8000, 0x60) {
                Some(disc) if nintendo(&disc).is_some() => nintendo(&disc),
                _ => Some("psp"),
            };
        }
        _ => {}
    }
    // PlayStation y PSP usan ISO 9660. Los `.bin` traen cabecera en cada sector.
    for (size, start) in [(2048, 0), (2352, 24), (2352, 16)] {
        let mut sector = |n: u64| read_at(&mut file, n * size + start, 2048);
        let Some(info) = sector(16).filter(|s| &s[1..6] == b"CD001") else { continue };
        if info[8..].starts_with(b"PSP GAME") {
            return Some("psp");
        }
        if !info[8..].starts_with(b"PLAYSTATION") {
            break;
        }
        let place = |record: &[u8]| u32::from_le_bytes(record[2..6].try_into().unwrap()) as u64;
        let root = sector(place(&info[156..190]))?;
        let at = root.windows(10).position(|w| w == b"SYSTEM.CNF")?;
        let boot = sector(place(root.get(at.checked_sub(33)?..at)?))?;
        return if boot.windows(5).any(|w| w == b"BOOT2") { Some("ps2") } else { Some("ps1") };
    }
    let mut xbox = |start: u64| {
        read_at(&mut file, start + 0x10000, 20).is_some_and(|s| s == b"MICROSOFT*XBOX*MEDIA")
    };
    if xbox(0xFD90000) || xbox(0x2080000) {
        Some("xbox360")
    } else if xbox(0) || xbox(0x18300000) {
        // Un disco recortado de 360 se ve igual: decide la carpeta.
        Some(folder_platform(path).filter(|p| *p == "xbox360").unwrap_or("xbox"))
    } else {
        None
    }
}

/// Archivos a los que apunta un `.cue`.
fn cue_tracks(path: &Path) -> Vec<PathBuf> {
    let bytes = std::fs::read(path).unwrap_or_default();
    let text = String::from_utf8_lossy(&bytes);
    let names = text.lines().filter_map(|line| {
        let line = line.trim();
        let rest = line.strip_prefix("FILE").or_else(|| line.strip_prefix("file"))?;
        Some(rest.split('"').nth(1)?.to_owned())
    });
    let dir = path.parent().unwrap_or(Path::new(""));
    names.map(|name| dir.join(name)).collect()
}

/// Las ROMs de 3DS cifradas no se pueden abrir.
fn is_encrypted_3ds(path: &Path) -> bool {
    let check = || {
        let mut file = File::open(path).ok()?;
        let head = read_at(&mut file, 0x100, 0x24)?;
        let start = match &head[..4] {
            b"NCSD" => u32::from_le_bytes(head[0x20..0x24].try_into().unwrap()) as u64 * 0x200,
            b"NCCH" => 0,
            _ => return None,
        };
        Some(read_at(&mut file, start + 0x18F, 1)?[0] & 4 == 0)
    };
    check().unwrap_or(false)
}

/// De un `[0100152000022100]`, los que no acaban en 000 son actualizaciones o DLC.
fn is_switch_extra(name: &str) -> bool {
    name.split(['[', ']'])
        .any(|part| part.len() == 16 && part.starts_with("01") && part.chars().all(|c| c.is_ascii_hexdigit())
            && !part.ends_with("000"))
}

enum Rom {
    Game { platform: &'static str, doubt: Option<String> },
    /// Es una ROM, pero no se sabe de qué consola.
    Unknown,
    No,
}

fn encrypted() -> String {
    tr!("Está cifrada: el emulador no la podrá abrir", "It is encrypted: the emulator won't be able to open it")
}

fn identify(path: &Path, name: &str) -> Rom {
    let lower = name.to_lowercase();
    let extension = lower.rsplit_once('.').map_or("", |(_, e)| e);
    let folder = || folder_platform(path.parent().unwrap_or(path));
    let game = |platform| Rom::Game { platform, doubt: None };
    match extension {
        "nes" => game("nes"),
        "sfc" | "smc" => game("snes"),
        "n64" | "z64" | "v64" => game("n64"),
        "gb" => game("gb"),
        "gbc" => game("gbc"),
        "gba" => game("gba"),
        "nds" => game("nds"),
        "wbfs" => game("wii"),
        "wua" | "wud" | "wux" => game("wiiu"),
        "cso" => game("psp"),
        "gdi" | "cdi" => game("dreamcast"),
        "nsp" | "xci" if is_switch_extra(name) => Rom::No,
        "nsp" | "xci" => game("switch"),
        "3ds" | "cci" | "cxi" => Rom::Game {
            platform: "3ds",
            doubt: if is_encrypted_3ds(path) {
                Some(encrypted())
            } else if extension == "3ds" {
                Some(tr!(
                    "Si el emulador no la abre, cambia .3ds por .cci en su nombre",
                    "If the emulator won't open it, change .3ds to .cci in its name"
                ))
            } else {
                None
            },
        },
        "iso" | "rvz" | "wia" | "gcz" | "ciso" => match disc_platform(path).or_else(folder) {
            Some(platform) => game(platform),
            // Una .iso cualquiera puede ser un instalador: no se menciona.
            None => Rom::No,
        },
        "cue" => match cue_tracks(path).first().and_then(|t| disc_platform(t)).or_else(folder) {
            Some(platform) => game(platform),
            None => Rom::No,
        },
        "m3u" => match folder() {
            Some(platform @ ("ps1" | "ps2" | "dreamcast")) => game(platform),
            _ => Rom::No,
        },
        "chd" => folder().map_or(Rom::Unknown, game),
        "zip" | "7z" => match folder() {
            // A veces las de 3DS se guardan con las de DS.
            Some("nds") if lower.contains("3ds") => Rom::No,
            Some(platform @ ("nds" | "gb" | "gbc" | "gba" | "nes" | "n64")) => game(platform),
            Some("snes") if extension == "zip" => game("snes"),
            _ => Rom::No,
        },
        _ => Rom::No,
    }
}

/// "Resident Evil 4 (USA) (Disc 2)" es el disco 2.
fn disc_number(name: &str) -> Option<u32> {
    let lower = name.to_lowercase();
    ["(disc ", "(disk ", "(cd ", "(disco "].iter().find_map(|mark| {
        let rest = lower.split_once(mark)?.1;
        rest.chars().take_while(char::is_ascii_digit).collect::<String>().parse().ok()
    })
}

fn slashes(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

/// Misma ruta escrita de otra forma, o a través de un enlace.
fn same(path: &Path) -> String {
    let real = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_owned());
    slashes(&real).trim_start_matches("//?/").to_lowercase()
}

/// Lo que ya está en la biblioteca.
struct Known {
    steam: HashSet<u32>,
    files: HashSet<String>,
    args: String,
    titles: HashSet<String>,
}

impl Known {
    fn new(lib: &Library, data: &Path) -> Known {
        let mut known =
            Known { steam: HashSet::new(), files: HashSet::new(), args: String::new(), titles: HashSet::new() };
        for game in &lib.games {
            for launch in &game.launch {
                match launch {
                    Launch::Steam { app_id, .. } => {
                        known.steam.insert(*app_id);
                    }
                    Launch::Exe { path, args, .. } => {
                        known.files.insert(same(&library::resolve(data, path)));
                        known.titles.insert(plain(&game.title));
                        known.args.push_str(&args.join("\n"));
                    }
                    Launch::Emulator { rom, .. } => {
                        known.files.insert(same(&library::resolve(data, rom)));
                    }
                }
            }
        }
        known
    }

    fn has(&self, game: &Found) -> bool {
        game.launch.iter().any(|l| {
            l["appId"].as_u64().is_some_and(|id| self.steam.contains(&(id as u32)))
                || l["args"][0].as_str().is_some_and(|url| self.args.contains(url))
                || l["rom"].as_str().is_some_and(|rom| self.files.contains(&same(Path::new(rom))))
        }) || game.dir.as_ref().is_some_and(|dir| self.has_dir(dir))
            || (game.platform != "steam" && self.titles.contains(&plain(&game.title)))
    }

    fn has_dir(&self, dir: &Path) -> bool {
        let dir = same(dir) + "/";
        self.files.iter().any(|file| file.starts_with(&dir))
    }
}

#[derive(Default)]
struct Finds {
    games: Vec<Found>,
    roms: BTreeMap<(String, String), Vec<(PathBuf, Option<String>)>>,
    emulators: Vec<(&'static KnownEmulator, PathBuf)>,
    unknown: usize,
}

impl Finds {
    fn emulator(&mut self, known: &'static KnownEmulator, path: PathBuf) {
        if !self.emulators.iter().any(|(_, old)| same(old) == same(&path)) {
            self.emulators.push((known, path));
        }
    }

    /// `top`: carpeta que eligió el usuario, que normalmente contiene varios juegos.
    fn explore(&mut self, dir: &Dir, top: bool, games: bool) {
        let mut is_emulator = false;
        for (name, _) in &dir.files {
            if let Some(known) = known_emulator(name) {
                self.emulator(known, dir.path.join(name));
                is_emulator = true;
            }
        }
        let kids = dir.dirs.iter().filter(|d| has_game_exe(d));
        let (inner, apart): (Vec<_>, Vec<_>) = kids.partition(|d| is_inner(&d.name));
        let direct = dir.files.iter().any(|(name, _)| is_exe(name) && !is_extra(name));
        let is_game = if top { direct && apart.is_empty() } else { direct || !inner.is_empty() };
        if games && !is_emulator && is_game && !RUNTIMES.contains(&dir.name.to_lowercase().as_str()) {
            self.game(dir);
            return;
        }
        self.roms_in(dir);
        for sub in &dir.dirs {
            self.explore(sub, false, games && !is_emulator);
        }
    }

    fn game(&mut self, dir: &Dir) {
        let title = clean_title(&dir.name, false);
        let ranked = rank(dir, &title);
        let unsure = ranked.len() > 1 && ranked[0].0 < 30 && ranked[0].0 - ranked[1].0 < 10;
        self.games.push(Found {
            key: 0,
            title,
            platform: "pc".into(),
            place: slashes(&dir.path),
            choices: ranked.iter().take(6).map(|(_, path)| slashes(path)).collect(),
            doubt: unsure.then(|| tr!("Hay varios programas: comprueba que es el del juego", "There are several programs: check this is the game's")),
            broken: false,
            launch: vec![],
            id: None,
            dir: Some(dir.path.clone()),
        });
    }

    fn roms_in(&mut self, dir: &Dir) {
        // Los discos que ya salen en un .m3u no van aparte.
        let listed: String = dir
            .files
            .iter()
            .filter(|(name, _)| name.to_lowercase().ends_with(".m3u"))
            .filter_map(|(name, _)| std::fs::read_to_string(dir.path.join(name)).ok())
            .collect();
        for (name, _) in &dir.files {
            if listed.contains(name.as_str()) {
                continue;
            }
            let path = dir.path.join(name);
            match identify(&path, name) {
                Rom::No => {}
                Rom::Unknown => self.unknown += 1,
                Rom::Game { platform, doubt } => {
                    let stem = name.rsplit_once('.').map_or(name.as_str(), |(stem, _)| stem);
                    let title = clean_title(stem.trim_end_matches(".nkit"), true);
                    self.roms.entry((platform.to_owned(), title)).or_default().push((path, doubt));
                }
            }
        }
    }

    /// Solo emuladores, sin entrar en más de `depth` carpetas.
    fn emulators_under(&mut self, path: &Path, depth: usize) {
        for entry in std::fs::read_dir(path).into_iter().flatten().flatten() {
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_dir() && depth > 0 {
                self.emulators_under(&entry.path(), depth - 1);
            } else if kind.is_file()
                && let Some(known) = known_emulator(&entry.file_name().to_string_lossy())
            {
                self.emulator(known, entry.path());
            }
        }
    }
}

/// Carpetas con exes que no son juegos.
const RUNTIMES: &[&str] = &["mods", "tools", "herramientas", "instaladores", "drivers"];

fn installed(title: String, platform: &str, place: String, launch: Value) -> Found {
    Found {
        key: 0,
        title,
        platform: platform.into(),
        place,
        choices: vec![],
        doubt: None,
        broken: false,
        launch: vec![launch],
        id: None,
        dir: None,
    }
}

/// Valor de `"clave" "valor"` en los archivos de Steam.
fn vdf<'a>(text: &'a str, key: &'a str) -> impl Iterator<Item = String> + 'a {
    text.lines().filter_map(move |line| {
        let mut parts = line.trim().split('"').skip(1).step_by(2);
        (parts.next()?.eq_ignore_ascii_case(key)).then(|| parts.next().unwrap_or("").replace("\\\\", "\\"))
    })
}

/// Carpetas donde Steam instala juegos, puede que alguna repetida.
fn steam_roots(steam: &Path) -> Vec<PathBuf> {
    let mut roots = vec![steam.to_owned()];
    if let Ok(text) = std::fs::read_to_string(steam.join("steamapps/libraryfolders.vdf")) {
        roots.extend(vdf(&text, "path").map(PathBuf::from));
    }
    roots
}

/// Carpeta de un juego de Steam instalado.
pub fn steam_dir(steam: &Path, app: u32) -> Option<PathBuf> {
    steam_roots(steam).into_iter().find_map(|root| {
        let apps = root.join("steamapps");
        let text = std::fs::read_to_string(apps.join(format!("appmanifest_{app}.acf"))).ok()?;
        let name = vdf(&text, "installdir").next().filter(|n| !n.is_empty())?;
        Some(apps.join("common").join(name)).filter(|dir| dir.is_dir())
    })
}

/// Si un juego se ha desinstalado de Steam. Si falta el disco de alguna biblioteca, no se sabe.
pub fn steam_gone(steam: Option<&Path>, app: u32) -> bool {
    steam.is_some_and(|steam| {
        steam_roots(steam).iter().all(|root| root.join("steamapps").is_dir()) && steam_dir(steam, app).is_none()
    })
}

fn steam_games(steam: &Path) -> Vec<Found> {
    let mut seen = HashSet::new();
    let mut games = vec![];
    for root in steam_roots(steam) {
        for entry in std::fs::read_dir(root.join("steamapps")).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if !name.starts_with("appmanifest_") {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(entry.path()) else { continue };
            let first = |key| vdf(&text, key).next().unwrap_or_default();
            let (Ok(id), title) = (first("appid").parse::<u32>(), first("name")) else { continue };
            const TOOLS: &[&str] = &["Steamworks Common", "Proton", "Steam Linux Runtime", "SteamVR"];
            // El bit 4 es «instalado del todo».
            let ready = first("StateFlags").parse::<u32>().is_ok_and(|flags| flags & 4 != 0);
            if ready && !title.is_empty() && !TOOLS.iter().any(|t| title.starts_with(t)) && seen.insert(id) {
                let mut game = installed(title, "steam", "Steam".into(), json!({"type": "steam", "appId": id}));
                game.id = Some(format!("steam-{id}"));
                games.push(game);
            }
        }
    }
    games
}

fn epic_game(item: &Value, launcher: &str) -> Option<Found> {
    let text = |key: &str| item[key].as_str().filter(|t| !t.is_empty());
    let app = text("AppName")?;
    // Los DLC dicen cuál es su juego.
    if item["bIsIncompleteInstall"] == true || text("MainGameAppName").is_some_and(|main| main != app) {
        return None;
    }
    let is_game = |c: &Vec<Value>| c.iter().any(|c| c == "games");
    if !item["AppCategories"].as_array().is_none_or(is_game) {
        return None;
    }
    let name = match (text("CatalogNamespace"), text("CatalogItemId")) {
        (Some(space), Some(id)) => format!("{space}%3A{id}%3A{app}"),
        _ => app.to_owned(),
    };
    let url = format!("com.epicgames.launcher://apps/{name}?action=launch&silent=true");
    let dir = slashes(Path::new(text("InstallLocation")?));
    let launch = json!({"type": "exe", "path": launcher, "args": [url], "trackDir": dir});
    let mut game = installed(text("DisplayName")?.to_owned(), "epic", "Epic Games".into(), launch);
    game.dir = Some(dir.into());
    Some(game)
}

fn epic_games() -> Vec<Found> {
    let open = RegKey::predef(HKEY_CLASSES_ROOT)
        .open_subkey("com.epicgames.launcher\\shell\\open\\command")
        .and_then(|key| key.get_value::<String, _>(""));
    let Some(launcher) = open.ok().and_then(|c| c.split('"').nth(1).map(|p| p.replace('\\', "/"))) else {
        return vec![];
    };
    let program_data = std::env::var_os("ProgramData").unwrap_or("C:/ProgramData".into());
    let items = Path::new(&program_data).join("Epic/EpicGamesLauncher/Data/Manifests");
    std::fs::read_dir(items)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "item"))
        .filter_map(|e| serde_json::from_str(&std::fs::read_to_string(e.path()).ok()?).ok())
        .filter_map(|item| epic_game(&item, &launcher))
        .collect()
}

fn gog_games() -> Vec<Found> {
    let Ok(root) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey("SOFTWARE\\WOW6432Node\\GOG.com\\Games")
    else {
        return vec![];
    };
    let game = |id: String| {
        let key = root.open_subkey(id).ok()?;
        let text = |name| key.get_value::<String, _>(name).ok().filter(|t| !t.is_empty());
        let exe = PathBuf::from(text("exe")?);
        if text("dependsOn").is_some() || !exe.is_file() {
            return None;
        }
        let mut launch = json!({"type": "exe", "path": slashes(&exe)});
        if let Some(dir) = text("workingDir").filter(|d| Path::new(d).is_dir()) {
            launch["cwd"] = slashes(Path::new(&dir)).into();
        }
        let mut found = installed(text("gameName")?, "gog", "GOG".into(), launch);
        found.dir = exe.parent().map(Path::to_owned);
        Some(found)
    };
    root.enum_keys().flatten().filter_map(game).collect()
}

/// Carpetas de juegos con un nombre corriente, para no tener que preguntar.
fn usual_folders(home: &Path) -> Vec<PathBuf> {
    let drives = ('C'..='Z').map(|letter| PathBuf::from(format!("{letter}:/")));
    let mine = ["", "Documents", "Desktop", "Downloads"].iter().map(|sub| home.join(sub));
    const NAMES: &[&str] =
        &["games", "juegos", "mis juegos", "roms", "emuladores", "emulators", "emulation", "emulador"];
    let mut found = vec![];
    for place in drives.chain(mine) {
        for entry in std::fs::read_dir(place).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().to_lowercase();
            if NAMES.contains(&name.as_str()) && entry.file_type().is_ok_and(|t| t.is_dir()) {
                found.push(entry.path());
            }
        }
    }
    found
}

/// Juegos de Epic, GOG, las carpetas habituales y las que haya elegido el usuario.
fn collect(folders: &[PathBuf], usual: &[PathBuf]) -> Finds {
    let mut finds = Finds::default();
    finds.games.extend(epic_games());
    finds.games.extend(gog_games());
    let mut seen: Vec<String> = vec![];
    for folder in folders.iter().chain(usual) {
        // Una carpeta dentro de otra ya mirada no se repite.
        let real = same(folder) + "/";
        if !seen.iter().any(|old| real.starts_with(old)) {
            finds.explore(&read_dir(folder, 0), true, true);
            seen.push(real);
        }
    }
    finds
}

/// Busca dónde están ahora los juegos perdidos: id y ruta nueva.
pub fn find_moved(
    lib: &Library,
    data: &Path,
    lost: &[Lost],
    home: &Path,
    folders: &[PathBuf],
) -> BTreeMap<String, String> {
    let finds = collect(folders, &usual_folders(home));
    let known = Known::new(lib, data);
    let place = |lost: &Lost| {
        let game = lib.games.iter().find(|g| g.id == lost.id)?;
        Some((lost.id.clone(), new_place(&finds, &known, data, game, lost.from.as_deref()?)?))
    };
    lost.iter().filter_map(place).collect()
}

fn new_place(finds: &Finds, known: &Known, data: &Path, game: &library::Game, from: &Path) -> Option<String> {
    let launch = game.launch.iter().find(|l| library::target(data, l).as_deref() == Some(from))?;
    let name = from.file_name()?.to_string_lossy().to_lowercase();
    // El mismo archivo en otra carpeta, si no es ya de otro juego.
    let fits = |path: &Path| {
        path.file_name().is_some_and(|n| n.to_string_lossy().to_lowercase() == name)
            && !known.files.contains(&same(path))
    };
    match launch {
        Launch::Steam { .. } => None,
        Launch::Emulator { .. } => {
            finds.roms.values().flatten().map(|(path, _)| path).find(|path| fits(path)).map(|path| slashes(path))
        }
        // Los de Epic se reconocen por su enlace; lo que cambia es la carpeta.
        Launch::Exe { path, args, .. } if library::resolve(data, path) != from => {
            let url = args.first()?;
            let launch = finds.games.iter().flat_map(|g| &g.launch).find(|l| l["args"][0] == url.as_str())?;
            launch["trackDir"].as_str().filter(|dir| Path::new(dir).is_dir()).map(str::to_owned)
        }
        Launch::Exe { .. } => {
            // Muchos se llaman "game.exe" o "launcher.exe": algo más tiene que coincidir.
            let title = plain(&game.title);
            let stem = plain(&from.file_stem()?.to_string_lossy());
            let telling = stem.len() >= 4 && title.contains(&stem);
            finds.games.iter().find_map(|found| {
                let dir = found.dir.as_ref().and_then(|d| d.file_name());
                let related =
                    telling || plain(&found.title) == title || from.iter().any(|part| Some(part) == dir);
                let exes = found.choices.iter().map(String::as_str);
                let mut exes = exes.chain(found.launch.iter().filter_map(|l| l["path"].as_str()));
                exes.find(|exe| related && fits(Path::new(exe))).map(str::to_owned)
            })
        }
    }
}

/// Busca en Steam, Epic, GOG, las carpetas habituales y las que haya elegido el usuario.
pub fn scan(lib: &Library, data: &Path, steam: Option<&Path>, home: &Path, folders: &[PathBuf]) -> Scan {
    let usual = usual_folders(home);
    let mut finds = collect(folders, &usual);
    finds.games.splice(0..0, steam.map(steam_games).unwrap_or_default());
    for name in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA", "APPDATA"] {
        if let Some(dir) = std::env::var_os(name) {
            let programs = name == "LOCALAPPDATA";
            let dir = if programs { Path::new(&dir).join("Programs") } else { dir.into() };
            finds.emulators_under(&dir, 1);
        }
    }
    if let Some(dir) = std::env::var_os("APPDATA") {
        finds.emulators_under(&Path::new(&dir).join("EmuDeck/Emulators"), 1);
    }
    for name in ["Desktop", "Downloads", "Documents"] {
        finds.emulators_under(&home.join(name), 2);
    }
    let mut scan = finish(finds, lib, data);
    scan.folders = folders.to_vec();
    scan.usual = usual;
    scan
}

/// Quita lo que ya está en la biblioteca y une cada ROM con su emulador.
/// Los que el usuario eliminó salen sin marcar, por si cambia de idea.
pub fn mark_removed(scan: &mut Scan, removed: &Library, data: &Path) {
    let known = Known::new(removed, data);
    for game in scan.games.iter_mut().filter(|g| known.has(g)) {
        game.broken = true;
        game.doubt.get_or_insert_with(|| tr!("Lo eliminaste de Gameflix", "You removed it from Gameflix"));
    }
}

fn finish(finds: Finds, lib: &Library, data: &Path) -> Scan {
    let known = Known::new(lib, data);
    let mut scan = Scan::default();
    let mut taken = HashSet::new();
    for mut game in finds.games {
        let repeated = known.has(&game) || !taken.insert(plain(&game.title));
        if !repeated {
            game.key = scan.games.len();
            scan.games.push(game);
        }
    }

    // Emulador de cada consola: antes los que ya están configurados.
    let mut by_platform: BTreeMap<&str, String> = BTreeMap::new();
    let mut have = HashSet::new();
    let mut ids: Vec<_> = lib.emulators.keys().collect();
    ids.sort();
    for id in ids {
        let exe = library::resolve(data, &lib.emulators[id].exe);
        have.insert(same(&exe));
        let name = exe.file_name().unwrap_or_default().to_string_lossy().into_owned();
        if let Some(known) = known_emulator(&name).filter(|_| exe.is_file()) {
            have.insert(known.id.to_owned());
            for platform in known.platforms {
                by_platform.entry(platform).or_insert_with(|| id.clone());
            }
        }
    }
    let order = |known: &KnownEmulator| EMULATORS.iter().position(|e| e.id == known.id);
    let mut emulators = finds.emulators;
    emulators.sort_by_key(|(known, _)| order(known));
    for (known, path) in emulators {
        if have.contains(&same(&path)) || !have.insert(known.id.to_owned()) {
            continue;
        }
        scan.new_emulators
            .insert(known.id.to_owned(), json!({"exe": slashes(&path), "args": known.args}));
        for platform in known.platforms {
            by_platform.entry(platform).or_insert_with(|| known.id.to_owned());
        }
    }

    let mut lonely: BTreeMap<String, usize> = BTreeMap::new();
    for ((platform, title), mut files) in finds.roms {
        files.sort();
        files.dedup_by_key(|(path, _)| same(path));
        if files.iter().any(|(path, _)| known.files.contains(&same(path))) {
            continue;
        }
        let Some(emulator) = by_platform.get(platform.as_str()) else {
            *lonely.entry(platform).or_default() += 1;
            continue;
        };
        // De un mismo juego de 3DS en dos formatos, vale el que abren todos los emuladores.
        let old_3ds = |path: &Path| path.extension().is_some_and(|e| e.eq_ignore_ascii_case("3ds"));
        if files.iter().any(|(path, _)| !old_3ds(path)) {
            files.retain(|(path, _)| !old_3ds(path));
        }
        let disc = |path: &Path| disc_number(&path.file_name().unwrap_or_default().to_string_lossy());
        let mut launch: Vec<_> = files.iter().map(|(path, _)| (disc(path), path)).collect();
        launch.sort();
        let several = launch.len() > 1;
        let launch: Vec<_> = launch
            .into_iter()
            .map(|(disc, path)| {
                let mut l = json!({"type": "emulator", "emulator": emulator, "rom": slashes(path)});
                if several {
                    let file = path.file_stem().unwrap_or_default().to_string_lossy();
                    l["label"] = disc.map_or(file.into_owned(), |n| tr!("Disco {n}", "Disc {n}")).into();
                }
                l
            })
            .collect();
        let doubt = files.iter().find_map(|(_, doubt)| doubt.clone());
        scan.games.push(Found {
            key: scan.games.len(),
            title,
            platform,
            place: slashes(&files[0].0),
            choices: vec![],
            broken: doubt == Some(encrypted()),
            doubt,
            launch,
            id: None,
            dir: None,
        });
    }
    for (platform, count) in lonely {
        let fits = EMULATORS.iter().filter(|e| e.platforms.contains(&platform.as_str()));
        let emulators = fits.map(|e| e.id).take(3).collect();
        scan.lonely.push(Lonely { platform, count, emulators });
    }
    scan.unknown = finds.unknown;
    scan
}

fn wrong_format(what: &str) -> String {
    tr!("{what} no tiene el formato esperado", "{what} is not in the expected format")
}

/// Añade lo elegido al texto de `library.json` sin tocar lo que ya había.
/// `picks` son parejas de fila y programa elegido.
pub fn add(text: &str, data: &Path, scan: &Scan, picks: &[(usize, usize)]) -> Result<String, String> {
    let mut root: Value =
        serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?;
    let object = root.as_object_mut().ok_or_else(|| wrong_format("library.json"))?;
    let emulators = object.entry("emulators").or_insert_with(|| json!({}));
    let emulators = emulators.as_object_mut().ok_or_else(|| wrong_format("\"emulators\""))?;
    let used: HashSet<_> = picks
        .iter()
        .filter_map(|&(key, _)| scan.games.get(key))
        .flat_map(|game| &game.launch)
        .filter_map(|launch| launch["emulator"].as_str())
        .collect();
    for (id, value) in scan.new_emulators.iter().filter(|(id, _)| used.contains(id.as_str())) {
        match emulators.get_mut(id) {
            // Uno con ese id cuyo exe ya no existe se arregla; lo demás se respeta.
            Some(old) => {
                if !old["exe"].as_str().is_some_and(|exe| library::resolve(data, exe).is_file()) {
                    old["exe"] = value["exe"].clone();
                }
            }
            None => {
                emulators.insert(id.clone(), value.clone());
            }
        }
    }
    let games = object.entry("games").or_insert_with(|| json!([]));
    let games = games.as_array_mut().ok_or_else(|| wrong_format("\"games\""))?;
    let mut ids: HashSet<String> =
        games.iter().filter_map(|g| g["id"].as_str().map(str::to_owned)).collect();
    for &(key, choice) in picks {
        let game = scan.games.get(key).ok_or_else(|| tr!("Esa búsqueda ya no vale: vuelve a buscar", "That search is out of date: search again"))?;
        let launch = match game.choices.get(choice).or(game.choices.first()) {
            Some(exe) => vec![json!({"type": "exe", "path": exe})],
            None => game.launch.clone(),
        };
        let base = game.id.clone().unwrap_or_else(|| slug(&game.title));
        let mut id = base.clone();
        let mut names = std::iter::once(format!("{base}-{}", game.platform))
            .chain((2..).map(|n| format!("{base}-{}-{n}", game.platform)));
        while !ids.insert(id.clone()) {
            id = names.next().unwrap_or_default();
        }
        games.push(json!({
            "id": id,
            "title": game.title,
            "platform": game.platform,
            "launch": if launch.len() == 1 { launch[0].clone() } else { launch.into() },
        }));
    }
    let text = serde_json::to_string_pretty(&root).map_err(|e| e.to_string())? + "\n";
    library::parse(&text)?;
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Temp(PathBuf);
    impl Temp {
        fn new(name: &str) -> Temp {
            let dir = std::env::temp_dir().join(format!("gameflix-scan-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            Temp(dir)
        }
        fn file(&self, path: &str, bytes: &[u8]) {
            let path = self.0.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, bytes).unwrap();
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn explore(dir: &Path, lib: &Library) -> Scan {
        let mut finds = Finds::default();
        finds.explore(&read_dir(dir, 0), true, true);
        finish(finds, lib, Path::new("."))
    }
    fn titles(scan: &Scan) -> Vec<String> {
        scan.games.iter().map(|g| format!("{}:{}", g.platform, g.title)).collect()
    }

    #[test]
    fn cleans_titles() {
        for (name, rom, title) in [
            ("ULTRAKILL.v17d4", false, "ULTRAKILL"),
            ("Star.Wars.The.Complete.Saga.PC.Game(djDEVASTATE)", false, "Star Wars The Complete Saga"),
            ("Zenonia.1-GoldBerg", false, "Zenonia 1"),
            ("Portal 2", false, "Portal 2"),
            ("Hollow Knight v1.5.78 [FitGirl Repack]", false, "Hollow Knight"),
            ("Half-Life", false, "Half-Life"),
            ("0085 - Jump Super Stars (J)(Trashman)", true, "Jump Super Stars"),
            ("Simpsons, The - Hit & Run (USA)", true, "The Simpsons - Hit & Run"),
            ("Mario Kart 8 Deluxe[0100152000022000][US][v0]", true, "Mario Kart 8 Deluxe"),
            ("Super Mario 3D Land [3DS] Español", true, "Super Mario 3D Land"),
            ("0434 - New Super Mario Bros. (U)(Psyfer)", true, "New Super Mario Bros."),
            ("[BIOS]", true, "[BIOS]"),
        ] {
            assert_eq!(clean_title(name, rom), title);
        }
        assert_eq!(slug("Pokémon: Edición Ñ"), "pokemon-edicion-n");
        assert_eq!(slug("Majora's Mask"), "majoras-mask");
    }

    #[test]
    fn finds_where_a_game_moved() {
        let t = Temp::new("moved");
        for path in ["Celeste/Celeste.exe", "Otro/game.exe", "Mio/game.exe", "GBA/Zelda.gba"] {
            t.file(path, b"");
        }
        let lib = library::parse(
            r#"{"emulators":{"m":{"exe":"m.exe"}},"games":[
            {"id":"c","title":"Celeste","platform":"pc","launch":{"type":"exe","path":"C:/no/Celeste/celeste.exe"}},
            {"id":"m","title":"Con otro nombre","platform":"pc","launch":{"type":"exe","path":"C:/no/Mio/game.exe"}},
            {"id":"n","title":"Nada","platform":"pc","launch":{"type":"exe","path":"C:/no/Nada/game.exe"}},
            {"id":"z","title":"Zelda","platform":"gba","launch":{"type":"emulator","emulator":"m","rom":"C:/no/Zelda.gba"}}]}"#,
        )
        .unwrap();
        let data = Path::new(".");
        let mut finds = Finds::default();
        finds.explore(&read_dir(&t.0, 0), true, true);
        let known = Known::new(&lib, data);
        let places: Vec<_> = library::lost(&lib, data, &|_| false)
            .iter()
            .map(|l| {
                let game = lib.games.iter().find(|g| g.id == l.id).unwrap();
                new_place(&finds, &known, data, game, l.from.as_deref().unwrap())
            })
            .collect();
        let at = |path: &str| Some(slashes(&t.0.join(path)));
        assert_eq!(places, [at("Celeste/Celeste.exe"), at("Mio/game.exe"), None, at("GBA/Zelda.gba")]);
    }

    #[test]
    fn finds_loose_games_and_their_exe() {
        let t = Temp::new("pc");
        for path in [
            "Hades II/Ship/Hades2.exe",
            "Hades II/Ship/CrashReporter.exe",
            "Celeste/Celeste.exe",
            "Celeste/unins000.exe",
            "Grupo/Uno/uno.exe",
            "Grupo/Dos/dos.exe",
            "Sin instalar/setup.exe",
            "Raro/aaa.exe",
            "Raro/bbb.exe",
        ] {
            t.file(path, b"MZ");
        }
        let scan = explore(&t.0, &Library::default());
        assert_eq!(titles(&scan), ["pc:Celeste", "pc:Dos", "pc:Uno", "pc:Hades II", "pc:Raro"]);
        let hades = &scan.games[3];
        assert!(hades.choices.len() == 1 && hades.choices[0].ends_with("Ship/Hades2.exe"));
        assert!(scan.games[0].doubt.is_none() && scan.games[4].doubt.is_some());

        // La carpeta elegida puede ser la del propio juego.
        assert_eq!(titles(&explore(&t.0.join("Celeste"), &Library::default())), ["pc:Celeste"]);
    }

    #[test]
    fn joins_roms_with_emulators() {
        let t = Temp::new("roms");
        t.file("Emus/PCSX2/pcsx2-qt.exe", b"MZ");
        t.file("Emus/mGBA/mGBA.exe", b"MZ");
        t.file("ROMs/PS2/Juego (Disc 2).chd", b"x");
        t.file("ROMs/PS2/Juego (Disc 1).chd", b"x");
        t.file("ROMs/GBA/Metroid (USA).zip", b"x");
        t.file("ROMs/algo.zip", b"x");
        t.file("ROMs/suelto.chd", b"x");
        t.file("ROMs/Zelda.sfc", b"x");
        t.file("ROMs/Switch/DLC [0100152000022001][v0].nsp", b"x");
        let scan = explore(&t.0, &Library::default());
        assert_eq!(titles(&scan), ["gba:Metroid", "ps2:Juego"]);
        assert!(scan.new_emulators.keys().eq(["mgba", "pcsx2"]));
        let discs: Vec<_> = scan.games[1].launch.iter().map(|l| l["label"].as_str().unwrap()).collect();
        assert_eq!(discs, ["Disco 1", "Disco 2"]);
        let lonely = Lonely { platform: "snes".into(), count: 1, emulators: vec!["snes9x", "mesen"] };
        assert_eq!((scan.lonely.as_slice(), scan.unknown), (&[lonely][..], 1));

        // Lo añadido no vuelve a salir y conserva lo que ya había.
        let old = r#"{"extra":1,"games":[{"id":"metroid","title":"X","platform":"pc","launch":{"type":"steam","appId":1}}]}"#;
        let text = add(old, &t.0, &scan, &[(0, 0), (1, 0)]).unwrap();
        let lib = library::parse(&text).unwrap();
        assert!(lib.warnings.is_empty(), "{:?}", lib.warnings);
        assert!(text.contains("\"extra\": 1") && lib.games[1].id == "metroid-gba");
        assert_eq!(lib.games[2].launch.len(), 2);
        let again = explore(&t.0, &lib);
        assert!(again.games.is_empty() && again.new_emulators.is_empty(), "{again:?}");
        // Lo eliminado sale otra vez, pero sin marcar.
        let mut again = explore(&t.0, &Library::default());
        mark_removed(&mut again, &Library { games: lib.games[1..2].to_vec(), ..Default::default() }, &t.0);
        assert_eq!(again.games.iter().map(|g| g.broken).collect::<Vec<_>>(), [true, false]);
        // Los emuladores que no se usan no se añaden.
        assert!(!add(old, &t.0, &scan, &[(0, 0)]).unwrap().contains("pcsx2"));
        assert!(add(old, &t.0, &scan, &[(9, 0)]).is_err());
        assert!(add("{", &t.0, &scan, &[]).is_err());
    }

    #[test]
    fn looks_inside_discs() {
        let t = Temp::new("discos");
        let mut gc = vec![0; 0x60];
        gc[0x1C..0x20].copy_from_slice(&[0xC2, 0x33, 0x9F, 0x3D]);
        t.file("gc.iso", &gc);
        let sony = |size: usize, start: usize, boot: &[u8]| {
            let mut disc = vec![0; size * 24];
            let at = |n: usize| n * size + start;
            disc[at(16) + 1..at(16) + 6].copy_from_slice(b"CD001");
            disc[at(16) + 8..at(16) + 19].copy_from_slice(b"PLAYSTATION");
            disc[at(16) + 158] = 20;
            disc[at(20) + 2] = 21;
            disc[at(20) + 33..at(20) + 43].copy_from_slice(b"SYSTEM.CNF");
            disc[at(21)..at(21) + boot.len()].copy_from_slice(boot);
            disc
        };
        t.file("ps2.iso", &sony(2048, 0, b"BOOT2 = cdrom0:"));
        t.file("ps1.bin", &sony(2352, 24, b"BOOT = cdrom:"));
        t.file("ps1.cue", b"FILE \"ps1.bin\" BINARY\r\n  TRACK 01 MODE2/2352\r\n");
        t.file("windows.iso", &[0; 0x20000]);
        let what = |name: &str| match identify(&t.0.join(name), name) {
            Rom::Game { platform, .. } => platform,
            _ => "",
        };
        assert_eq!(["gc.iso", "ps2.iso", "ps1.cue", "windows.iso"].map(what), ["gamecube", "ps2", "ps1", ""]);
    }

    #[test]
    fn reads_steam_and_epic() {
        let t = Temp::new("tiendas");
        let app = |id: u32, name: &str, flags: u32| {
            let text = format!("\"AppState\"\n{{\n\t\"appid\"\t\t\"{id}\"\n\t\"name\"\t\t\"{name}\"\n\t\"StateFlags\"\t\t\"{flags}\"\n\t\"installdir\"\t\t\"{name}\"\n}}");
            t.file(&format!("steamapps/appmanifest_{id}.acf"), text.as_bytes());
        };
        app(105600, "Terraria", 4);
        app(228980, "Steamworks Common Redistributables", 4);
        app(7, "A medias", 2);
        let games = steam_games(&t.0);
        assert!(games.len() == 1 && games[0].title == "Terraria" && games[0].id.as_deref() == Some("steam-105600"));
        assert_eq!(steam_dir(&t.0, 105600), None);
        t.file("steamapps/common/Terraria/Terraria.exe", b"");
        assert_eq!(steam_dir(&t.0, 105600), Some(t.0.join("steamapps").join("common").join("Terraria")));

        let mut item = json!({"AppName": "Fortnite", "MainGameAppName": "Fortnite", "DisplayName": "Fortnite",
            "CatalogNamespace": "fn", "CatalogItemId": "4fe", "InstallLocation": "C:\\F", "AppCategories": ["public", "games"]});
        let game = epic_game(&item, "C:/E.exe").unwrap();
        assert_eq!(game.launch[0]["args"][0], "com.epicgames.launcher://apps/fn%3A4fe%3AFortnite?action=launch&silent=true");
        item["MainGameAppName"] = "Otro".into();
        assert!(epic_game(&item, "C:/E.exe").is_none());
    }

    /// Prueba manual con los juegos de este PC: `GAMEFLIX_SCAN=carpeta;carpeta cargo test real -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn real_pc() {
        let folders: Vec<_> = std::env::var("GAMEFLIX_SCAN").unwrap_or_default().split(';').filter(|f| !f.is_empty()).map(PathBuf::from).collect();
        let home = PathBuf::from(std::env::var_os("USERPROFILE").unwrap());
        let lib = std::env::var("GAMEFLIX_LIB").ok().map(|p| library::parse(&std::fs::read_to_string(p).unwrap()).unwrap()).unwrap_or_default();
        let start = std::time::Instant::now();
        let scan = scan(&lib, Path::new("."), crate::launch::steam_path().as_deref(), &home, &folders);
        for g in &scan.games {
            println!("{} | {} | {} | {:?} {}", g.platform, g.title, g.choices.first().unwrap_or(&g.place), g.doubt, g.choices.len());
        }
        println!("{:?}\n{:?}\n{:?}\n{:?}", scan.new_emulators.keys(), scan.lonely, scan.usual, start.elapsed());
    }
}
