//! `state.json`: favoritos y tiempo jugado. Solo lo escribe la app.

use crate::lang::tr;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GameState {
    pub favorite: bool,
    pub play_seconds: u64,
    /// Milisegundos Unix.
    pub last_played: Option<u64>,
    /// Cuándo apareció en la biblioteca, en milisegundos Unix. 0: antes de que se anotara.
    pub added: Option<u64>,
}

pub type State = BTreeMap<String, GameState>;

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

pub struct Store {
    path: PathBuf,
    pub games: State,
}

impl Store {
    /// Si el archivo existe pero está dañado, se aparta en vez de sobrescribirlo.
    pub fn load(path: PathBuf) -> std::io::Result<Self> {
        let games = match std::fs::read_to_string(&path) {
            Ok(text) => match serde_json::from_str(&text) {
                Ok(games) => games,
                Err(_) => {
                    std::fs::rename(&path, path.with_extension(format!("dañado-{}.json", now_ms())))?;
                    State::default()
                }
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => State::default(),
            Err(e) => return Err(e),
        };
        Ok(Self { path, games })
    }

    pub fn update(&mut self, id: &str, f: impl FnOnce(&mut GameState)) -> Result<(), String> {
        f(self.games.entry(id.to_owned()).or_default());
        self.save()
    }

    /// Anota la fecha de los juegos que aún no la tienen. La primera vez no se
    /// sabe cuándo llegó cada uno: quedan a 0 y su orden es el de la biblioteca.
    pub fn note_added<'a>(&mut self, ids: impl Iterator<Item = &'a str>) -> Result<(), String> {
        let first_time = self.games.values().all(|g| g.added.is_none());
        let when = if first_time { 0 } else { now_ms() };
        let mut changed = false;
        for id in ids {
            let game = self.games.entry(id.to_owned()).or_default();
            if game.added.is_none() {
                game.added = Some(when);
                changed = true;
            }
        }
        if changed { self.save() } else { Ok(()) }
    }

    fn save(&self) -> Result<(), String> {
        let text = serde_json::to_string_pretty(&self.games).map_err(|e| e.to_string())?;
        write_atomic(&self.path, &text).map_err(|e| tr!("No se pudo guardar state.json: {e}", "Could not save state.json: {e}"))
    }
}

/// Escribe en un temporal y lo renombra: un corte a medias no deja el archivo roto.
pub fn write_atomic(path: &Path, text: &str) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, text)?;
    std::fs::rename(&tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_only_games_added_later() {
        let dir = std::env::temp_dir().join(format!("gameflix-added-{}", now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("state.json");
        std::fs::write(&path, r#"{"a":{"favorite":true,"playSeconds":5,"lastPlayed":7}}"#).unwrap();

        let mut s = Store::load(path.clone()).unwrap();
        s.note_added(["a", "b"].into_iter()).unwrap();
        s.note_added(["a", "b", "c"].into_iter()).unwrap();
        let games = Store::load(path).unwrap().games;
        assert_eq!((games["a"].added, games["b"].added), (Some(0), Some(0)));
        assert!(games["c"].added.unwrap() > 0);
        assert!(games["a"].favorite && games["a"].play_seconds == 5);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn persists_and_sets_aside_damaged_files() {
        let dir = std::env::temp_dir().join(format!("gameflix-test-{}", now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("state.json");

        let mut s = Store::load(path.clone()).unwrap();
        s.update("a", |g| g.play_seconds += 90).unwrap();
        assert_eq!(Store::load(path.clone()).unwrap().games["a"].play_seconds, 90);

        std::fs::write(&path, "{roto").unwrap();
        assert!(Store::load(path).unwrap().games.is_empty());
        let kept = std::fs::read_dir(&dir).unwrap().flatten().any(|e| {
            std::fs::read_to_string(e.path()).is_ok_and(|t| t == "{roto")
        });
        assert!(kept);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
