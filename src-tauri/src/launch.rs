//! Lanzamiento de juegos y detección de cuándo se cierran.

use crate::library::{Launch, Library, resolve};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

const POLL: Duration = Duration::from_secs(2);
/// Margen para launchers que se cierran antes de que aparezca el juego.
const GRACE: Duration = Duration::from_secs(10);
const SAVE_EVERY: Duration = Duration::from_secs(60);

/// Cómo saber si el juego sigue abierto.
enum Target {
    Steam(u32),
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
            Err(format!("No se encuentra {what}: {}", path.display()))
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
            let exe = existing("el exe", path)?;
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
                .ok_or_else(|| format!("Emulador sin configurar: {emulator}"))?;
            let exe = existing("el emulador", &emu.exe)?;
            let rom = win(&existing("la ROM", rom)?);
            let args: Vec<_> = emu.args.iter().map(|a| a.replace("{rom}", &rom)).collect();
            let tracker = Tracker::new(Target::Process {
                exe: Some(exe.clone()),
                dir: None,
            })?;
            shell_open(&win(&exe), &args, exe.parent(), false)?;
            Ok(tracker)
        }
    }
}

impl Tracker {
    fn new(target: Target) -> Result<Self, String> {
        let mut t = Self {
            target,
            system: System::new().map_err(|e| format!("No se pueden consultar los procesos: {e}"))?,
            already_running: HashSet::new(),
        };
        if matches!(t.target, Target::Process { .. }) {
            t.refresh();
            t.already_running = t.system.processes().keys().copied().collect();
        }
        Ok(t)
    }

    fn refresh(&mut self) {
        self.system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet),
        );
    }

    fn is_running(&mut self) -> bool {
        if matches!(self.target, Target::Process { .. }) {
            self.refresh();
        }
        match &self.target {
            Target::Steam(id) => steam_running_app() == Some(*id),
            Target::Process { exe, dir } => {
                let exe = exe.as_ref().map(normalize);
                let dir = dir.as_ref().map(|d| normalize(d) + "\\");
                self.system.processes().iter().any(|(pid, p)| {
                    let Some(path) = p.exe().map(normalize) else {
                        return false;
                    };
                    exe.as_ref() == Some(&path)
                        || (!self.already_running.contains(pid)
                            && dir.as_ref().is_some_and(|d| path.starts_with(d)))
                })
            }
        }
    }

    /// Bloquea hasta que el juego se cierra. Va entregando los segundos jugados
    /// a `on_time`, para no perder la sesión si la app se cierra antes.
    pub fn wait(mut self, mut on_time: impl FnMut(u64)) {
        // Un launcher puede tener que actualizar o iniciar sesión antes de abrir el juego.
        let start_timeout = match self.target {
            Target::Steam(_) | Target::Process { exe: None, .. } => Duration::from_secs(300),
            Target::Process { .. } => Duration::from_secs(60),
        };
        let launched = Instant::now();
        while !self.is_running() {
            if launched.elapsed() > start_timeout {
                return;
            }
            std::thread::sleep(POLL);
        }

        let mut saved_until = Instant::now();
        let mut last_seen = saved_until;
        loop {
            std::thread::sleep(POLL);
            if self.is_running() {
                last_seen = Instant::now();
            }
            let closed = last_seen.elapsed() > GRACE;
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
}

fn win(p: &Path) -> String {
    p.to_string_lossy().replace('/', "\\")
}

fn normalize(p: impl AsRef<Path>) -> String {
    win(p.as_ref()).trim_end_matches('\\').to_lowercase()
}

/// Evita vigilar carpetas genéricas como `D:\` o `C:\Windows\System32`, donde
/// cualquier programa contaría como el juego.
fn is_specific(dir: &Path) -> bool {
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
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let verb = wide(if admin { "runas" } else { "open" });
    let file_w = wide(file);
    let args_w = wide(&args.iter().map(|a| quote(a)).collect::<Vec<_>>().join(" "));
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
        5 => Err("Windows denegó el acceso o cancelaste el permiso".into()),
        31 => Err(format!("No hay ningún programa que abra {file}")),
        n => Err(format!("Windows no pudo abrir {file} (código {n})")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
