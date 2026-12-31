//! Lanzamiento de juegos y detección de cuándo se cierran.

use crate::lang::tr;
use crate::library::{Launch, Library, resolve};
use std::collections::HashSet;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::time::{Duration, Instant};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use windows_sys::Win32::Foundation::{HWND, LPARAM};
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowThreadProcessId, IsWindowVisible, SW_SHOWNORMAL,
};
use windows_sys::core::BOOL;

const POLL: Duration = Duration::from_secs(2);
/// Margen para launchers que se cierran antes de que aparezca el juego.
const GRACE: Duration = Duration::from_secs(10);
const SAVE_EVERY: Duration = Duration::from_secs(60);
/// Un emulador se abre directamente: sin ventana este rato, está cerrado.
const NO_WINDOW: Duration = Duration::from_secs(4);
/// Si después sigue vivo sin ventana, se ha quedado colgado y se termina.
const LEFTOVER: Duration = Duration::from_secs(30);

/// Cómo saber si el juego sigue abierto.
enum Target {
    Steam(u32),
    Emulator(PathBuf),
    /// El propio exe, o cualquier proceso nuevo dentro de la carpeta. Sin `exe`,
    /// el que lanzamos es solo un launcher que puede quedarse abierto (Epic, Riot).
    Process {
        exe: Option<PathBuf>,
        dir: Option<PathBuf>,
    },
}

pub struct Tracker {
    target: Target,
    system: System,
    already_running: HashSet<Pid>,
}

/// Lanza el juego y devuelve un `Tracker` para medir la sesión.
pub fn start(lib: &Library, data: &Path, launch: &Launch) -> Result<Tracker, String> {
    let existing = |what: &str, p: &str| {
        let path = resolve(data, p);
        if path.is_file() {
            Ok(path)
        } else {
            Err(tr!("No se encuentra {what}: {}", "Could not find {what}: {}", path.display()))
        }
    };

    match launch {
        Launch::Steam { app_id, .. } => {
            let tracker = Tracker::new(Target::Steam(*app_id))?;
            shell_open(&format!("steam://rungameid/{app_id}"), &[], None, false)?;
            Ok(tracker)
        }
        Launch::Exe {
            path,
            args,
            cwd,
            admin,
            track_dir,
            ..
        } => {
            let exe = existing(&tr!("el exe", "the exe"), path)?;
            let cwd = cwd
                .as_ref()
                .map(|c| resolve(data, c))
                .or_else(|| exe.parent().map(Path::to_owned));
            let dir = match track_dir {
                Some(d) => Some(resolve(data, d)),
                None => exe.parent().filter(|d| is_specific(d)).map(Path::to_owned),
            };
            let tracker = Tracker::new(Target::Process {
                exe: track_dir.is_none().then(|| exe.clone()),
                dir,
            })?;
            shell_open(&win(&exe), args, cwd.as_deref(), *admin)?;
            Ok(tracker)
        }
        Launch::Emulator { emulator, rom, .. } => {
            let emu = lib
                .emulators
                .get(emulator)
                .ok_or_else(|| tr!("Emulador sin configurar: {emulator}", "Emulator not set up: {emulator}"))?;
            let exe = existing(&tr!("el emulador", "the emulator"), &emu.exe)?;
            let rom = win(&existing(&tr!("la ROM", "the ROM"), rom)?);
            let args: Vec<_> = emu.args.iter().map(|a| a.replace("{rom}", &rom)).collect();
            let tracker = Tracker::new(Target::Emulator(exe.clone()))?;
            shell_open(&win(&exe), &args, exe.parent(), false)?;
            Ok(tracker)
        }
    }
}

/// Abre la página de un juego en la tienda de Steam, en el navegador.
pub fn open_steam_page(app: u32) -> Result<(), String> {
    shell_open(&format!("https://store.steampowered.com/app/{app}/"), &[], None, false)
}

/// Abre en el Explorador la carpeta del juego, con su exe o su ROM seleccionado.
pub fn show_folder(data: &Path, steam: Option<&Path>, launch: &Launch) -> Result<(), String> {
    let (folder, file) = place(data, steam, launch)?;
    let mut explorer = std::process::Command::new("explorer.exe");
    match file {
        // Con las comillas solo en la ruta: es como lo entiende el Explorador.
        Some(file) => explorer.raw_arg(format!("/select,\"{}\"", win(&file))),
        None => explorer.raw_arg(format!("\"{}\"", win(&folder))),
    };
    explorer.spawn().map(drop).map_err(|e| tr!("No se pudo abrir la carpeta: {e}", "Could not open the folder: {e}"))
}

/// Carpeta del juego y, si existe, el archivo que se abre al jugar.
fn place(data: &Path, steam: Option<&Path>, launch: &Launch) -> Result<(PathBuf, Option<PathBuf>), String> {
    let file = match launch {
        Launch::Steam { app_id, .. } => {
            return steam
                .and_then(|s| crate::scan::steam_dir(s, *app_id))
                .map(|dir| (dir, None))
                .ok_or_else(|| tr!("Este juego no está instalado en Steam", "This game is not installed on Steam"));
        }
        // El exe es el de un launcher como Epic: el juego está en la otra carpeta.
        Launch::Exe { track_dir: Some(dir), .. } if resolve(data, dir).is_dir() => {
            return Ok((resolve(data, dir), None));
        }
        Launch::Exe { path, .. } => resolve(data, path),
        Launch::Emulator { rom, .. } => resolve(data, rom),
    };
    let folder = file.parent().filter(|d| d.is_dir()).map(Path::to_owned);
    let folder = folder.ok_or_else(|| tr!("No se encuentra la carpeta de {}", "Could not find the folder of {}", file.display()))?;
    let file = file.exists().then_some(file);
    Ok((folder, file))
}

/// Abre un emulador sin ningún juego.
pub fn open_emulator(lib: &Library, data: &Path, id: &str) -> Result<(), String> {
    let emu = lib.emulators.get(id).ok_or_else(|| tr!("Ese emulador ya no está en la biblioteca", "That emulator is no longer in the library"))?;
    let exe = resolve(data, &emu.exe);
    if !exe.is_file() {
        return Err(tr!("No se encuentra el emulador: {}", "Could not find the emulator: {}", exe.display()));
    }
    shell_open(&win(&exe), &emu.open_args, exe.parent(), false)
}

impl Tracker {
    fn new(target: Target) -> Result<Self, String> {
        let mut t = Self {
            target,
            system: System::new().map_err(|e| tr!("No se pueden consultar los procesos: {e}", "Could not read the running processes: {e}"))?,
            already_running: HashSet::new(),
        };
        t.refresh();
        t.already_running = t.system.processes().keys().copied().collect();
        Ok(t)
    }

    fn refresh(&mut self) {
        self.system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet),
        );
    }

    /// Procesos del juego que están abiertos ahora.
    fn processes(&mut self) -> Vec<Pid> {
        self.refresh();
        let is_new = |pid: &Pid| !self.already_running.contains(pid);
        let matches = |pid: &Pid, path: &str| match &self.target {
            Target::Steam(_) => is_new(pid) && path.contains("\\steamapps\\common\\"),
            // Otra ventana del mismo emulador, abierta antes, no es este juego.
            Target::Emulator(exe) => is_new(pid) && path == normalize(exe),
            Target::Process { exe, dir } => {
                exe.as_ref().is_some_and(|e| path == normalize(e))
                    || (is_new(pid)
                        && dir.as_ref().is_some_and(|d| path.starts_with(&(normalize(d) + "\\"))))
            }
        };
        self.system
            .processes()
            .iter()
            .filter(|(pid, p)| p.exe().is_some_and(|e| matches(pid, &normalize(e))))
            .map(|(pid, _)| *pid)
            .collect()
    }

    fn is_running(&mut self) -> bool {
        match self.target {
            Target::Steam(id) => steam_running_app() == Some(id),
            Target::Emulator(_) => {
                let windows = pids_with_window();
                self.processes().iter().any(|p| windows.contains(p))
            }
            Target::Process { .. } => !self.processes().is_empty(),
        }
    }

    fn kill(&mut self) {
        for pid in self.processes() {
            if let Some(process) = self.system.process(pid) {
                process.kill();
            }
        }
    }

    /// Espera al siguiente repaso, o menos si piden cerrar el juego.
    fn pause(&mut self, stop: &AtomicBool) {
        let until = Instant::now() + POLL;
        while Instant::now() < until {
            if stop.load(SeqCst) {
                self.kill();
                std::thread::sleep(Duration::from_millis(300));
                return;
            }
            std::thread::sleep(Duration::from_millis(200));
        }
    }

    /// Bloquea hasta que el juego se cierra. Va entregando los segundos jugados
    /// a `on_time`, para no perder la sesión si la app se cierra antes. Con `stop`
    /// se fuerza el cierre.
    pub fn wait(&mut self, stop: &AtomicBool, mut on_time: impl FnMut(u64)) {
        // Un launcher puede tener que actualizar o iniciar sesión antes de abrir el juego.
        let start_timeout = match self.target {
            Target::Steam(_) | Target::Process { exe: None, .. } => Duration::from_secs(300),
            _ => Duration::from_secs(60),
        };
        let launched = Instant::now();
        while !self.is_running() {
            if launched.elapsed() > start_timeout || stop.load(SeqCst) {
                return;
            }
            self.pause(stop);
        }

        let grace = match self.target {
            Target::Emulator(_) => NO_WINDOW,
            _ => GRACE,
        };
        let mut saved_until = Instant::now();
        let mut last_seen = saved_until;
        loop {
            self.pause(stop);
            if self.is_running() {
                last_seen = Instant::now();
            }
            // Sin ningún proceso no hay nada que esperar, salvo que sea un launcher.
            let gone = matches!(self.target, Target::Emulator(_)) && self.processes().is_empty();
            let killed = stop.load(SeqCst) && !self.is_running();
            let closed = gone || killed || last_seen.elapsed() > grace;
            let pending = last_seen.duration_since(saved_until);
            if closed || pending >= SAVE_EVERY {
                let secs = pending.as_secs();
                on_time(secs);
                saved_until += Duration::from_secs(secs);
            }
            if closed {
                return;
            }
        }
    }

    /// Termina el emulador si cerró su ventana pero se quedó ocupando memoria.
    pub fn clean_up(&mut self) {
        if !matches!(self.target, Target::Emulator(_)) {
            return;
        }
        // Solo los de esta partida: puede que ya hayan abierto otra.
        let leftover = self.processes();
        if leftover.is_empty() {
            return;
        }
        std::thread::sleep(LEFTOVER);
        let alive = self.processes();
        let windows = pids_with_window();
        for pid in leftover {
            if alive.contains(&pid)
                && !windows.contains(&pid)
                && let Some(process) = self.system.process(pid)
            {
                process.kill();
            }
        }
    }
}

/// Procesos con alguna ventana visible, aunque esté minimizada.
fn pids_with_window() -> HashSet<Pid> {
    unsafe extern "system" fn add(window: HWND, found: LPARAM) -> BOOL {
        // SAFETY: `found` es el conjunto de abajo, vivo mientras dura EnumWindows.
        unsafe {
            if IsWindowVisible(window) != 0 {
                let mut pid = 0;
                GetWindowThreadProcessId(window, &mut pid);
                (*(found as *mut HashSet<Pid>)).insert(Pid::from_u32(pid));
            }
        }
        1
    }
    let mut found = HashSet::new();
    // SAFETY: EnumWindows llama a `add` en este hilo y termina antes de volver.
    unsafe { EnumWindows(Some(add), &raw mut found as LPARAM) };
    found
}

fn win(p: &Path) -> String {
    p.to_string_lossy().replace('/', "\\")
}

pub fn normalize(p: impl AsRef<Path>) -> String {
    win(p.as_ref()).trim_end_matches('\\').to_lowercase()
}

/// Evita vigilar carpetas genéricas como `D:\` o `C:\Windows\System32`, donde
/// cualquier programa contaría como el juego.
pub fn is_specific(dir: &Path) -> bool {
    let d = normalize(dir);
    d.matches('\\').count() >= 2 && !d.contains(":\\windows\\") && !d.ends_with("\\desktop")
}

fn steam_running_app() -> Option<u32> {
    winreg::HKCU
        .open_subkey("Software\\Valve\\Steam")
        .and_then(|k| k.get_value("RunningAppID"))
        .ok()
}

pub fn steam_path() -> Option<PathBuf> {
    winreg::HKCU
        .open_subkey("Software\\Valve\\Steam")
        .and_then(|k| k.get_value::<String, _>("SteamPath"))
        .ok()
        .map(PathBuf::from)
}

/// Entrecomilla un argumento según las reglas de `CommandLineToArgvW`.
fn quote(arg: &str) -> String {
    if !arg.is_empty() && !arg.contains([' ', '\t', '"']) {
        return arg.to_owned();
    }
    let mut out = String::from("\"");
    let mut slashes = 0;
    for c in arg.chars() {
        match c {
            '\\' => slashes += 1,
            '"' => {
                out.push_str(&"\\".repeat(slashes + 1));
                slashes = 0;
            }
            _ => slashes = 0,
        }
        out.push(c);
    }
    out.push_str(&"\\".repeat(slashes));
    out.push('"');
    out
}

/// ShellExecute, a diferencia de CreateProcess, muestra el aviso de permisos
/// cuando el exe los exige y entiende `steam://`.
fn shell_open(file: &str, args: &[String], cwd: Option<&Path>, admin: bool) -> Result<(), String> {
    shell_open_raw(file, &args.iter().map(|a| quote(a)).collect::<Vec<_>>().join(" "), cwd, admin)
}

/// Con los argumentos ya escritos como los espera el programa.
pub fn shell_open_raw(file: &str, args: &str, cwd: Option<&Path>, admin: bool) -> Result<(), String> {
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let verb = wide(if admin { "runas" } else { "open" });
    let file_w = wide(file);
    let args_w = wide(args);
    let cwd_w = cwd.map(|c| wide(&win(c)));

    // SAFETY: todos los punteros son cadenas UTF-16 terminadas en cero que viven
    // hasta el final de la función.
    let code = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb.as_ptr(),
            file_w.as_ptr(),
            args_w.as_ptr(),
            cwd_w.as_ref().map_or(std::ptr::null(), |c| c.as_ptr()),
            SW_SHOWNORMAL,
        )
    } as isize;
    match code {
        33.. => Ok(()),
        5 => Err(tr!("Windows denegó el acceso o cancelaste el permiso", "Windows denied access or you cancelled the prompt")),
        31 => Err(tr!("No hay ningún programa que abra {file}", "No program can open {file}")),
        n => Err(tr!("Windows no pudo abrir {file} (código {n})", "Windows could not open {file} (code {n})")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Un proceso de verdad: se cierra solo, y también a la fuerza.
    #[test]
    fn notices_when_a_game_closes_or_is_killed() {
        // Copia propia, para no confundirla con otro ping del sistema.
        let dir = std::env::temp_dir().join(format!("gameflix-prueba-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("juego.exe");
        std::fs::copy("C:/Windows/System32/PING.EXE", &exe).unwrap();
        let mut tracker =
            Tracker::new(Target::Process { exe: Some(exe.clone()), dir: None }).unwrap();
        assert!(!tracker.is_running());
        let mut game = std::process::Command::new(&exe)
            .args(["-n", "60", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        assert!(tracker.is_running());
        tracker.pause(&AtomicBool::new(true));
        assert!(!tracker.is_running());
        game.wait().unwrap();
        // Abierto antes de empezar: para un emulador no cuenta como este juego.
        let mut game = std::process::Command::new(&exe)
            .args(["-n", "60", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let mut other = Tracker::new(Target::Emulator(exe.clone())).unwrap();
        assert!(other.processes().is_empty());
        game.kill().unwrap();
        game.wait().unwrap();
        let _ = std::fs::remove_file(exe);
        let _ = std::fs::remove_dir(dir);
    }

    #[test]
    fn finds_the_folder_of_a_game() {
        let dir = std::env::temp_dir().join(format!("gameflix-carpeta-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("Juego")).unwrap();
        std::fs::write(dir.join("Juego/a, b.exe"), "").unwrap();
        let exe = |path: &str, track: Option<&str>| Launch::Exe {
            path: path.into(),
            args: vec![],
            cwd: None,
            admin: false,
            track_dir: track.map(Into::into),
            label: None,
        };
        let found = |launch| place(&dir, None, &launch);
        let game = dir.join("Juego");
        assert_eq!(found(exe("Juego/a, b.exe", None)).unwrap(), (game.clone(), Some(dir.join("Juego/a, b.exe"))));
        assert_eq!(found(exe("Juego/borrado.exe", None)).unwrap(), (game.clone(), None));
        assert_eq!(found(exe("Epic.exe", Some("Juego"))).unwrap(), (game, None));
        assert!(found(exe("Otro/a.exe", None)).is_err());
        assert!(found(Launch::Steam { app_id: 1, label: None }).is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn quotes_like_windows_expects() {
        assert_eq!(quote("-fullscreen"), "-fullscreen");
        assert_eq!(quote(r"D:\ROMs\God of War.iso"), r#""D:\ROMs\God of War.iso""#);
        assert_eq!(quote(r"D:\mis roms\"), r#""D:\mis roms\\""#);
        assert_eq!(quote(r#"a "b""#), r#""a \"b\"""#);
        assert_eq!(quote(""), "\"\"");
    }

    #[test]
    fn only_tracks_specific_folders() {
        assert!(is_specific(Path::new("D:/Juegos/Hades")));
        assert!(!is_specific(Path::new("D:/")));
        assert!(!is_specific(Path::new("D:/Juegos")));
        assert!(!is_specific(Path::new("C:/Windows/System32")));
        assert!(!is_specific(Path::new("C:/Users/yo/Desktop")));
    }
}
