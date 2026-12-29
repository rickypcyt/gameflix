//! Idioma de los textos que escribe la app: español o inglés. Se guarda en `language.txt`.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

static ENGLISH: AtomicBool = AtomicBool::new(false);

pub fn english() -> bool {
    ENGLISH.load(Relaxed)
}

pub fn code() -> &'static str {
    if english() { "en" } else { "es" }
}

/// El texto en el idioma elegido, con el formato de `format!`.
macro_rules! tr {
    ($es:literal, $en:literal $(, $arg:expr)* $(,)?) => {
        if $crate::lang::english() { format!($en $(, $arg)*) } else { format!($es $(, $arg)*) }
    };
}
pub(crate) use tr;

pub fn save(data: &Path, code: &str) -> std::io::Result<()> {
    std::fs::write(data.join("language.txt"), code)?;
    ENGLISH.store(code == "en", Relaxed);
    Ok(())
}

/// La primera vez usa el idioma de Windows. Quien ya tenía una biblioteca, de antes
/// de que se pudiera elegir, sigue en español.
pub fn load(data: &Path, has_library: bool) -> std::io::Result<()> {
    if let Ok(saved) = std::fs::read_to_string(data.join("language.txt")) {
        ENGLISH.store(saved.trim() == "en", Relaxed);
        return Ok(());
    }
    save(data, if has_library || windows_in_spanish() { "es" } else { "en" })
}

fn windows_in_spanish() -> bool {
    const SPANISH: u16 = 0x0A;
    // Los diez primeros bits son el idioma; el resto, el país.
    unsafe { windows_sys::Win32::Globalization::GetUserDefaultUILanguage() & 0x3FF == SPANISH }
}
