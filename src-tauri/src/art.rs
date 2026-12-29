//! Carátulas y datos de los juegos: búsqueda en fuentes públicas y copia local.
//!
//! Lo encontrado se guarda en `metadata.json` y las imágenes en `images/`. No se
//! toca `library.json`, que es del usuario.

use crate::lang::{self, english, tr};
use crate::library::{Game, Launch};
use crate::state::{now_ms, write_atomic};
use futures_util::StreamExt;
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::Duration;

const MAX_IMAGE: usize = 25 * 1024 * 1024;
const DAY_MS: u64 = 24 * 60 * 60 * 1000;
const RESULTS: usize = 8;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Meta {
    /// Elegido a mano: tiene prioridad sobre `library.json`. Si no, solo rellena huecos.
    pub manual: bool,
    /// Última búsqueda automática sin resultado, para no repetirla en cada arranque.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tried: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub developer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub genres: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hero: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub screenshots: Vec<String>,
}

pub type Metas = BTreeMap<String, Meta>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub title: String,
    pub source: Source,
    pub steam_app: Option<u32>,
    pub meta: Meta,
    /// Otros nombres del mismo juego, para reconocerlo en la búsqueda automática.
    #[serde(skip)]
    pub aliases: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Steam,
    Microsoft,
    Nintendo,
    Libretro,
    Wikipedia,
}

/// Lee un JSON de la app. Si está dañado lo aparta, para no pisarlo al guardar.
pub fn load<T: Default + serde::de::DeserializeOwned>(path: &Path) -> std::io::Result<T> {
    match std::fs::read_to_string(path) {
        Ok(text) => match serde_json::from_str(&text) {
            Ok(value) => Ok(value),
            Err(_) => {
                std::fs::rename(path, path.with_extension(format!("dañado-{}.json", now_ms())))?;
                Ok(T::default())
            }
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(T::default()),
        Err(e) => Err(e),
    }
}

pub fn save(path: &Path, metas: &Metas) -> Result<(), String> {
    let text = serde_json::to_string_pretty(metas).map_err(|e| e.to_string())?;
    write_atomic(path, &text).map_err(|e| tr!("No se pudo guardar metadata.json: {e}", "Could not save metadata.json: {e}"))
}

pub fn client() -> Client {
    // El mismo cifrado que usa el actualizador. Falla solo si ya estaba instalado.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    Client::builder()
        .user_agent(concat!("Gameflix/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(20))
        .build()
        .expect("cliente HTTP")
}

// ---------------------------------------------------------------- imágenes

/// Copia local de las imágenes: una carpeta por juego, `images/<id>/cover-<hash>.jpg`.
/// El hash sale de la dirección, así se nota cuándo cambia la imagen elegida.
pub struct Images {
    dir: PathBuf,
    /// El servidor confirmó que no existen: se trata como si no hubiera imagen.
    pub missing: HashSet<String>,
}

impl Images {
    pub fn new(dir: PathBuf) -> std::io::Result<Self> {
        std::fs::create_dir_all(&dir)?;
        Ok(Self {
            dir,
            missing: HashSet::new(),
        })
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn game_dir(&self, id: &str) -> PathBuf {
        let safe = |c: char| if c.is_alphanumeric() || c == '-' { c } else { '_' };
        self.dir.join(id.chars().map(safe).collect::<String>())
    }

    pub fn path(&self, id: &str, slot: &str, url: &str) -> PathBuf {
        self.game_dir(id).join(format!("{slot}-{}", Self::file_name(url)))
    }

    /// Hasta la 0.4 estaban todas juntas y con menos calidad. Sirven mientras se
    /// baja la buena.
    pub fn old_path(&self, url: &str) -> PathBuf {
        self.dir.join(Self::file_name(url))
    }

    fn file_name(url: &str) -> String {
        let clean = url.split(['?', '#']).next().unwrap_or(url);
        let ext = match clean.rsplit('.').next().map(str::to_lowercase).as_deref() {
            Some("png") => "png",
            Some("webp") => "webp",
            Some("gif") => "gif",
            _ => "jpg",
        };
        // FNV-1a: estable entre versiones, a diferencia del hash de la biblioteca estándar.
        let hash = clean.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| {
            (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
        });
        format!("{hash:016x}.{ext}")
    }

    /// Lo que debe mostrar la interfaz: la copia local o, mientras se baja, la dirección.
    pub fn resolve(&self, id: &str, slot: &str, url: &str) -> Option<String> {
        [self.path(id, slot, url), self.old_path(url)]
            .into_iter()
            .find(|p| p.is_file())
            .map(|p| p.to_string_lossy().into_owned())
            .or_else(|| (!self.missing.contains(url)).then(|| url.to_owned()))
    }
}

pub fn is_image(bytes: &[u8]) -> bool {
    bytes.starts_with(b"\x89PNG")
        || bytes.starts_with(b"\xff\xd8\xff")
        || bytes.starts_with(b"GIF8")
        || (bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"))
}

/// Guarda una imagen propia en la carpeta de un juego.
pub fn store(dir: &Path, slot: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    if !is_image(bytes) {
        return Err(tr!("Ese archivo no es una imagen PNG, JPG, WebP o GIF", "That file is not a PNG, JPG, WebP or GIF image"));
    }
    let ext = match bytes[0] {
        0x89 => "png",
        b'G' => "gif",
        b'R' => "webp",
        _ => "jpg",
    };
    let path = dir.join(format!("{slot}-{}.{ext}", now_ms()));
    std::fs::create_dir_all(dir)
        .and_then(|()| std::fs::write(&path, bytes))
        .map_err(|e| tr!("No se pudo guardar la imagen: {e}", "Could not save the image: {e}"))?;
    Ok(path)
}

pub enum Download {
    Saved,
    /// No existe o no es una imagen: no merece la pena reintentar.
    Missing,
    /// Fallo de red: se reintentará en otro momento.
    Failed,
}

/// La misma imagen en más calidad, si la fuente la ofrece, y al final la original.
fn best_versions(url: &str) -> Vec<String> {
    let clean = url.split('?').next().unwrap_or(url);
    let mut versions = vec![];
    if clean.contains("store-images.s-microsoft.com") {
        // Sin medidas devuelve el original.
        versions.push(clean.to_owned());
    } else if clean.contains("nintendo.com/") {
        versions.push(clean.replace("_image500w.", "."));
    } else if clean.contains("steamstatic.com/") {
        for name in ["library_600x900.jpg", "library_capsule.jpg", "library_hero.jpg", "logo.png"] {
            if let Some(base) = clean.strip_suffix(name) {
                versions.push(format!("{base}{}", name.replace('.', "_2x.")));
            }
        }
    }
    versions.push(url.to_owned());
    versions.dedup();
    versions
}

/// Baja la mejor versión que exista.
pub async fn download(client: &Client, url: &str, path: &Path) -> Download {
    for version in best_versions(url) {
        let mut result = download_one(client, &version, path).await;
        // Algunos servidores cortan cuando se les piden varias a la vez.
        for wait in [2, 5] {
            if !matches!(result, Download::Failed) {
                break;
            }
            tokio::time::sleep(Duration::from_secs(wait)).await;
            result = download_one(client, &version, path).await;
        }
        match result {
            Download::Missing => {}
            result => return result,
        }
    }
    Download::Missing
}

async fn download_one(client: &Client, url: &str, path: &Path) -> Download {
    if !url.starts_with("https://") {
        return Download::Missing;
    }
    let Ok(response) = client.get(url).send().await else {
        return Download::Failed;
    };
    let status = response.status();
    if !status.is_success() {
        return if matches!(status.as_u16(), 400 | 403 | 404 | 410) {
            Download::Missing
        } else {
            Download::Failed
        };
    }
    let mut bytes = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let Ok(chunk) = chunk else {
            return Download::Failed;
        };
        bytes.extend_from_slice(&chunk);
        if bytes.len() > MAX_IMAGE {
            return Download::Missing;
        }
    }
    if !is_image(&bytes) {
        return Download::Missing;
    }
    let tmp = path.with_extension("tmp");
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if std::fs::write(&tmp, &bytes).is_ok() && std::fs::rename(&tmp, path).is_ok() {
        Download::Saved
    } else {
        Download::Failed
    }
}

// ---------------------------------------------------------------- búsqueda

/// Forma comparable de un título: "Legend of Zelda, The - X (USA)" → "legend of zelda x".
pub fn normalize(title: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    for c in title.to_lowercase().chars() {
        match c {
            '(' | '[' => depth += 1,
            ')' | ']' => depth -= 1,
            _ if depth > 0 => {}
            '®' | '™' | '\'' | '’' => {}
            'á' | 'à' | 'ä' | 'â' => out.push('a'),
            'é' | 'è' | 'ë' | 'ê' => out.push('e'),
            'í' | 'ì' | 'ï' | 'î' => out.push('i'),
            'ó' | 'ò' | 'ö' | 'ô' => out.push('o'),
            'ú' | 'ù' | 'ü' | 'û' => out.push('u'),
            'ñ' => out.push('n'),
            c if c.is_alphanumeric() => out.push(c),
            _ => out.push(' '),
        }
    }
    out.split_whitespace()
        .filter(|w| !matches!(*w, "the" | "and"))
        .collect::<Vec<_>>()
        .join(" ")
}

fn libretro_system(platform: &str) -> Option<&'static str> {
    Some(match platform {
        "gamecube" => "Nintendo_-_GameCube",
        "wii" => "Nintendo_-_Wii",
        "wiiu" => "Nintendo_-_Wii_U",
        "n64" => "Nintendo_-_Nintendo_64",
        "nes" => "Nintendo_-_Nintendo_Entertainment_System",
        "snes" => "Nintendo_-_Super_Nintendo_Entertainment_System",
        "gb" => "Nintendo_-_Game_Boy",
        "gbc" => "Nintendo_-_Game_Boy_Color",
        "gba" => "Nintendo_-_Game_Boy_Advance",
        "nds" => "Nintendo_-_Nintendo_DS",
        "3ds" => "Nintendo_-_Nintendo_3DS",
        "ps1" => "Sony_-_PlayStation",
        "ps2" => "Sony_-_PlayStation_2",
        "ps3" => "Sony_-_PlayStation_3",
        "psp" => "Sony_-_PlayStation_Portable",
        "psvita" => "Sony_-_PlayStation_Vita",
        "megadrive" => "Sega_-_Mega_Drive_-_Genesis",
        "dreamcast" => "Sega_-_Dreamcast",
        "xbox" => "Microsoft_-_Xbox",
        "xbox360" => "Microsoft_-_Xbox_360",
        "arcade" => "MAME",
        _ => return None,
    })
}

async fn json(client: &Client, base: &str, params: &[(&str, &str)]) -> Result<Value, String> {
    let url = Url::parse_with_params(base, params).map_err(|e| e.to_string())?;
    let offline = |_| tr!("No se pudo conectar. Comprueba tu conexión", "Could not connect. Check your connection");
    let mut response = client.get(url.clone()).send().await.map_err(offline)?;
    if response.status().as_u16() == 429 {
        tokio::time::sleep(Duration::from_secs(3)).await;
        response = client.get(url).send().await.map_err(offline)?;
    }
    if !response.status().is_success() {
        return Err(tr!("El servidor respondió {}", "The server answered {}", response.status()));
    }
    response.json().await.map_err(|_| tr!("Respuesta no válida", "Invalid response"))
}

pub async fn search(
    client: &Client,
    cache: &Path,
    source: Source,
    query: &str,
    platform: &str,
) -> Result<Vec<Candidate>, String> {
    if normalize(query).is_empty() {
        return Ok(vec![]);
    }
    match source {
        Source::Steam => search_steam(client, query).await,
        Source::Microsoft => search_microsoft(client, query).await,
        Source::Nintendo if is_nintendo(platform) => search_nintendo(client, query).await,
        Source::Nintendo => Ok(vec![]),
        Source::Libretro => match libretro_system(platform) {
            Some(system) => search_libretro(client, cache, system, query).await,
            None => Ok(vec![]),
        },
        Source::Wikipedia => search_wikipedia(client, query).await,
    }
}

fn is_nintendo(platform: &str) -> bool {
    matches!(
        platform,
        "nes" | "snes" | "n64" | "gamecube" | "wii" | "wiiu" | "switch" | "switch2" | "gb" | "gbc"
            | "gba" | "nds" | "3ds"
    )
}

async fn search_microsoft(client: &Client, query: &str) -> Result<Vec<Candidate>, String> {
    const API: &str = "https://displaycatalog.mp.microsoft.com/v7.0";
    let region = if english() {
        [("market", "US"), ("languages", "en-US")]
    } else {
        [("market", "ES"), ("languages", "es-ES")]
    };
    let found = json(
        client,
        &format!("{API}/productFamilies/autosuggest"),
        &[
            region[0],
            region[1],
            ("platformdependencyname", "Windows.Desktop"),
            ("productFamilyNames", "Games"),
            ("query", query),
        ],
    )
    .await?;
    let ids = found["Results"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|r| r["Products"].as_array().into_iter().flatten())
        .filter_map(|p| p["ProductId"].as_str())
        .take(RESULTS)
        .collect::<Vec<_>>()
        .join(",");
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let details =
        json(client, &format!("{API}/products"), &[region[0], region[1], ("bigIds", &ids)]).await?;
    Ok(details["Products"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(microsoft_candidate)
        .collect())
}

fn microsoft_candidate(product: &Value) -> Option<Candidate> {
    let info = &product["LocalizedProperties"][0];
    let text = |v: &Value| v.as_str().map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned);
    let images = info["Images"].as_array()?;
    let image = |purpose: &str| {
        let found = images.iter().find(|i| i["ImagePurpose"] == purpose)?;
        let path = found["Uri"].as_str()?.trim_start_matches("https:");
        Some(format!("https:{path}"))
    };
    Some(Candidate {
        title: text(&info["ProductTitle"])?,
        source: Source::Microsoft,
        steam_app: None,
        meta: Meta {
            year: product["MarketProperties"][0]["OriginalReleaseDate"].as_str().and_then(year_in),
            developer: text(&info["DeveloperName"]).or_else(|| text(&info["PublisherName"])),
            description: text(&info["ShortDescription"])
                .or_else(|| text(&info["ProductDescription"]))
                .map(|d| shorten(&d)),
            cover: image("Poster").or_else(|| image("BoxArt")),
            hero: image("SuperHeroArt"),
            ..Default::default()
        },
        aliases: vec![],
    })
}

async fn search_nintendo(client: &Client, query: &str) -> Result<Vec<Candidate>, String> {
    let found = json(
        client,
        &format!("https://searching.nintendo-europe.com/{}/select", lang::code()),
        &[("q", query), ("fq", "type:GAME"), ("rows", "8"), ("wt", "json")],
    )
    .await?;
    let text = |v: &Value| v.as_str().filter(|s| !s.is_empty()).map(str::to_owned);
    let secure = |v: &Value| text(v).filter(|u| u.starts_with("https://"));
    Ok(found["response"]["docs"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|d| {
            Some(Candidate {
                title: text(&d["title"])?,
                source: Source::Nintendo,
                steam_app: None,
                meta: Meta {
                    year: d["dates_released_dts"][0].as_str().and_then(year_in),
                    developer: text(&d["developer"]).or_else(|| text(&d["publisher"])),
                    description: text(&d["product_catalog_description_s"])
                        .or_else(|| text(&d["excerpt"])),
                    genres: d["pretty_game_categories_txt"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(text)
                        .collect(),
                    cover: secure(&d["image_url"]),
                    hero: secure(&d["image_url_h2x1_s"]),
                    ..Default::default()
                },
                aliases: d["title_extras_txt"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .chain([&d["title_master_s"]])
                    .filter_map(text)
                    .collect(),
            })
        })
        .collect())
}

/// Las tiendas a veces solo dan la descripción completa: basta con el principio.
fn shorten(text: &str) -> String {
    const MAX: usize = 320;
    if text.chars().count() <= MAX {
        return text.to_owned();
    }
    let cut: String = text.chars().take(MAX).collect();
    let end = cut.rfind(['.', '\n']).or_else(|| cut.rfind(' ')).unwrap_or(cut.len());
    format!("{}…", cut[..end].trim_end())
}

async fn search_steam(client: &Client, query: &str) -> Result<Vec<Candidate>, String> {
    let found = json(
        client,
        "https://store.steampowered.com/api/storesearch/",
        &[("term", query), ("l", steam_language()), ("cc", "ES")],
    )
    .await?;
    let ids: Vec<Value> = found["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|i| i["id"].as_u64())
        .take(RESULTS)
        .map(|id| serde_json::json!({ "appid": id }))
        .collect();
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let wanted = serde_json::json!({
        "include_assets": true, "include_basic_info": true,
        "include_release": true, "include_screenshots": true
    });
    let items = steam_items(client, &ids, wanted).await?;
    Ok(items.iter().filter_map(steam_candidate).collect())
}

fn steam_language() -> &'static str {
    if english() { "english" } else { "spanish" }
}

/// Fichas de la tienda de Steam. `wanted` dice qué partes traer.
pub async fn steam_items(client: &Client, ids: &[Value], wanted: Value) -> Result<Vec<Value>, String> {
    let request = serde_json::json!({
        "ids": ids,
        "context": { "language": steam_language(), "country_code": "ES" },
        "data_request": wanted
    });
    let mut items = json(
        client,
        "https://api.steampowered.com/IStoreBrowseService/GetItems/v1",
        &[("input_json", &request.to_string())],
    )
    .await?;
    Ok(match items["response"]["store_items"].take() {
        Value::Array(items) => items,
        _ => vec![],
    })
}

fn steam_candidate(item: &Value) -> Option<Candidate> {
    const CDN: &str = "https://shared.akamai.steamstatic.com/store_item_assets/";
    let text = |v: &Value| v.as_str().filter(|s| !s.is_empty()).map(str::to_owned);
    let assets = &item["assets"];
    let asset = |names: &[&str]| {
        let format = assets["asset_url_format"].as_str()?;
        let file = names.iter().find_map(|n| assets[*n].as_str())?;
        Some(format!("{CDN}{}", format.replace("${FILENAME}", file)))
    };
    Some(Candidate {
        title: text(&item["name"])?,
        source: Source::Steam,
        steam_app: item["appid"].as_u64().and_then(|id| id.try_into().ok()),
        meta: Meta {
            year: item["release"]["steam_release_date"]
                .as_u64()
                .and_then(|s| (1970 + s / 31_556_952).try_into().ok()),
            developer: text(&item["basic_info"]["developers"][0]["name"]),
            description: text(&item["basic_info"]["short_description"]),
            cover: asset(&["library_capsule_2x", "library_capsule", "header"]),
            hero: asset(&["library_hero_2x", "library_hero", "main_capsule_2x", "main_capsule"]),
            screenshots: item["screenshots"]["all_ages_screenshots"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|s| Some(format!("{CDN}{}", s["filename"].as_str()?)))
                .take(6)
                .collect(),
            ..Default::default()
        },
        aliases: vec![],
    })
}

/// Los géneros solo vienen con nombre en la ficha de cada juego.
pub async fn steam_genres(client: &Client, app: u32) -> Vec<String> {
    let id = app.to_string();
    let Ok(details) = json(
        client,
        "https://store.steampowered.com/api/appdetails",
        &[("appids", &id), ("l", steam_language()), ("filters", "genres")],
    )
    .await
    else {
        return vec![];
    };
    details[&id]["data"]["genres"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|g| g["description"].as_str().map(str::to_owned))
        .filter(|g| !matches!(g.as_str(), "Free to Play" | "Free To Play" | "Acceso anticipado" | "Early Access"))
        .collect()
}

/// Lista de imágenes de una consola. Pesa bastante, así que se guarda un mes.
async fn libretro_index(
    client: &Client,
    cache: &Path,
    system: &str,
) -> Result<Vec<String>, String> {
    let file = cache.join(format!("libretro-{system}.json"));
    let fresh = std::fs::metadata(&file)
        .and_then(|m| m.modified())
        .is_ok_and(|t| t.elapsed().is_ok_and(|e| e < Duration::from_secs(30 * 86_400)));
    let read = || serde_json::from_str(&std::fs::read_to_string(&file).ok()?).ok();
    if fresh && let Some(index) = read() {
        return Ok(index);
    }
    let tree = json(
        client,
        &format!("https://api.github.com/repos/libretro-thumbnails/{system}/git/trees/master"),
        &[("recursive", "1")],
    )
    .await;
    match tree {
        Ok(tree) => {
            let index: Vec<String> = tree["tree"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|e| e["path"].as_str()?.strip_suffix(".png").map(str::to_owned))
                .collect();
            if !index.is_empty() {
                let _ = write_atomic(&file, &serde_json::to_string(&index).unwrap_or_default());
            }
            Ok(index)
        }
        // Sin conexión vale la lista antigua.
        Err(e) => read().ok_or(e),
    }
}

async fn search_libretro(
    client: &Client,
    cache: &Path,
    system: &str,
    query: &str,
) -> Result<Vec<Candidate>, String> {
    let index = libretro_index(client, cache, system).await?;
    let all: HashSet<&str> = index.iter().map(String::as_str).collect();
    let url = |path: &str| {
        let mut url = Url::parse("https://raw.githubusercontent.com").ok()?;
        url.path_segments_mut()
            .ok()?
            .extend(["libretro-thumbnails", system, "master"])
            .extend(format!("{path}.png").split('/'));
        Some(url.to_string())
    };
    let names = index.iter().filter_map(|p| p.strip_prefix("Named_Boxarts/"));
    Ok(rank_names(names, query)
        .into_iter()
        .map(|name| Candidate {
            title: name.replace('_', "&"),
            source: Source::Libretro,
            steam_app: None,
            meta: Meta {
                cover: url(&format!("Named_Boxarts/{name}")),
                screenshots: ["Named_Snaps", "Named_Titles"]
                    .iter()
                    .map(|dir| format!("{dir}/{name}"))
                    .filter(|p| all.contains(p.as_str()))
                    .filter_map(|p| url(&p))
                    .collect(),
                ..Default::default()
            },
            aliases: vec![],
        })
        .collect())
}

/// Nombres que contienen todas las palabras buscadas: primero los exactos, una
/// sola edición por juego, con preferencia por las occidentales.
fn rank_names<'a>(names: impl Iterator<Item = &'a str>, query: &str) -> Vec<&'a str> {
    let wanted = normalize(query);
    let words: Vec<&str> = wanted.split(' ').collect();
    let region = |n: &str| {
        ["(Spain", "(USA", "(Europe", "(World"]
            .iter()
            .position(|r| n.contains(r))
            .unwrap_or(9)
    };
    let mut hits: Vec<(String, &str)> = names
        .filter(|n| !n.contains("(Demo") && !n.contains("(Beta") && !n.contains("(Video"))
        .map(|n| (normalize(n), n))
        .filter(|(norm, _)| words.iter().all(|w| norm.split(' ').any(|x| x == *w)))
        .collect();
    hits.sort_by_key(|(norm, n)| (*norm != wanted, norm.len(), region(n), n.len()));
    let mut seen = HashSet::new();
    hits.retain(|(norm, _)| seen.insert(norm.clone()));
    hits.into_iter().map(|(_, n)| n).take(RESULTS).collect()
}

async fn search_wikipedia(client: &Client, query: &str) -> Result<Vec<Candidate>, String> {
    let search = format!("{query} video game");
    let found = json(
        client,
        "https://en.wikipedia.org/w/api.php",
        &[
            ("action", "query"),
            ("format", "json"),
            ("generator", "search"),
            ("gsrsearch", &search),
            ("gsrlimit", "8"),
            ("prop", "pageimages|description|langlinks"),
            ("piprop", "original"),
            ("pilicense", "any"),
            ("lllang", "es"),
            ("lllimit", "50"),
        ],
    )
    .await?;
    let mut pages: Vec<&Value> = found["query"]["pages"]
        .as_object()
        .into_iter()
        .flat_map(|p| p.values())
        .filter(|p| p["description"].as_str().is_some_and(|d| d.contains("game")))
        .collect();
    pages.sort_by_key(|p| p["index"].as_u64());

    // El artículo en el idioma elegido, si lo hay.
    let local_title = |p: &Value| {
        let title = if english() { &p["title"] } else { &p["langlinks"][0]["*"] };
        title.as_str().map(str::to_owned)
    };
    let titles = pages.iter().filter_map(|p| local_title(p)).collect::<Vec<_>>().join("|");
    let mut local: HashMap<String, Value> = HashMap::new();
    if !titles.is_empty() {
        // El texto es un extra: si falla, se muestran igual los resultados.
        if let Ok(found) = json(
            client,
            &format!("https://{}.wikipedia.org/w/api.php", lang::code()),
            &[
                ("action", "query"),
                ("format", "json"),
                ("titles", &titles),
                ("prop", "extracts|pageimages"),
                ("exintro", "1"),
                ("explaintext", "1"),
                ("exsentences", "2"),
                ("exlimit", "20"),
                ("piprop", "original"),
                ("pilicense", "any"),
            ],
        )
        .await
        {
            for p in found["query"]["pages"].as_object().into_iter().flat_map(|p| p.values()) {
                if let Some(title) = p["title"].as_str() {
                    local.insert(title.to_owned(), p.clone());
                }
            }
        }
    }

    let image = |p: &Value| {
        p["original"]["source"]
            .as_str()
            .map(|u| u.split('?').next().unwrap_or(u))
            .filter(|u| !u.to_lowercase().ends_with(".svg"))
            .map(str::to_owned)
    };
    Ok(pages
        .into_iter()
        .filter_map(|p| {
            let page = local_title(p).and_then(|t| local.get(&t));
            Some(Candidate {
                title: p["title"].as_str()?.to_owned(),
                source: Source::Wikipedia,
                steam_app: None,
                meta: Meta {
                    year: p["description"].as_str().and_then(year_in),
                    description: page
                        .and_then(|e| e["extract"].as_str())
                        .map(|t| t.trim().to_owned())
                        .filter(|t| !t.is_empty()),
                    cover: image(p).or_else(|| page.and_then(image)),
                    ..Default::default()
                },
                aliases: vec![],
            })
        })
        .collect())
}

fn year_in(text: &str) -> Option<u32> {
    text.split(|c: char| !c.is_ascii_digit())
        .filter(|n| n.len() == 4)
        .find_map(|n| n.parse().ok())
        .filter(|y| (1950..2100).contains(y))
}

// ---------------------------------------------------------------- automático

/// ¿Toca buscar la carátula o el banner de este juego? Se reintenta cada semana.
pub fn should_look_up(meta: Option<&Meta>) -> bool {
    meta.and_then(|m| m.tried).is_none_or(|t| now_ms().saturating_sub(t) > 7 * DAY_MS)
}

/// Une lo encontrado con lo que había. De lo elegido a mano solo rellena el banner.
pub fn merge(current: Option<Meta>, found: Option<Meta>) -> Meta {
    let mut meta = current.unwrap_or_default();
    if let Some(found) = found {
        if !meta.manual && meta.cover.is_none() {
            meta = found;
        } else if meta.hero.is_none() {
            meta.hero = found.hero;
        }
    }
    meta.tried = Some(now_ms());
    meta
}

/// Solo acepta títulos idénticos: es mejor avisar que poner la carátula de otro juego.
pub async fn look_up(client: &Client, cache: &Path, game: &Game) -> Result<Option<Meta>, String> {
    let rom = game.launch.iter().find_map(|l| match l {
        Launch::Emulator { rom, .. } => Path::new(rom).file_stem()?.to_str(),
        _ => None,
    });
    // Sin Wikipedia: suele dar logos o fotos, que valen para elegir pero no a ciegas.
    let sources: &[Source] = if libretro_system(&game.platform).is_some() {
        &[Source::Libretro, Source::Nintendo]
    } else if is_nintendo(&game.platform) {
        &[Source::Nintendo]
    } else {
        &[Source::Steam, Source::Microsoft]
    };
    let mut queries: Vec<&str> = rom.into_iter().chain([game.title.as_str()]).collect();
    queries.dedup_by_key(|q| normalize(q));
    let mut best: Option<Meta> = None;
    for source in sources {
        for query in &queries {
            let wanted = normalize(query);
            let hit = search(client, cache, *source, &wanted, &game.platform)
                .await?
                .into_iter()
                .find(|c| {
                    let mut names = c.aliases.iter().chain([&c.title]);
                    c.meta.cover.is_some() && names.any(|n| normalize(n) == wanted)
                });
            let Some(mut hit) = hit else { continue };
            if let Some(app) = hit.steam_app {
                hit.meta.genres = steam_genres(client, app).await;
            }
            // La carátula sale de la primera fuente; el banner, de la primera que lo tenga.
            match &mut best {
                Some(best) => best.hero = hit.meta.hero,
                None => best = Some(hit.meta),
            }
            break;
        }
        if best.as_ref().is_some_and(|b| b.hero.is_some()) {
            break;
        }
    }
    Ok(best)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stores_only_images() {
        let dir = std::env::temp_dir().join(format!("gameflix-store-{}", now_ms()));
        assert!(store(&dir, "banner", b"hola").is_err());
        assert!(!dir.exists());
        let path = store(&dir, "banner", b"\x89PNG datos").unwrap();
        assert_eq!(path.extension().unwrap(), "png");
        assert_eq!(std::fs::read(&path).unwrap(), b"\x89PNG datos");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn titles_compare_across_catalogues() {
        assert_eq!(
            normalize("Legend of Zelda, The - Majora's Mask 3D (USA) (En,Fr,Es)"),
            normalize("The Legend of Zelda: Majora’s Mask 3D")
        );
        assert_eq!(normalize("Pokémon® Platino™"), "pokemon platino");
        assert_ne!(normalize("Mario Kart 8 Deluxe"), normalize("Mario Kart 8"));
    }

    #[test]
    fn ranks_exact_western_editions_first() {
        let names = [
            "New Super Mario Bros. Wii (Japan)",
            "Super Mario Bros. (Japan)",
            "Super Mario Bros. (USA)",
            "Super Mario Bros. (USA) (Demo)",
            "Tetris (USA)",
        ];
        assert_eq!(
            rank_names(names.into_iter(), "Super Mario Bros"),
            ["Super Mario Bros. (USA)", "New Super Mario Bros. Wii (Japan)"]
        );
    }

    #[test]
    fn asks_for_the_best_version_first() {
        let steam = "https://cdn.cloudflare.steamstatic.com/steam/apps/1/";
        assert_eq!(
            best_versions(&format!("{steam}library_hero.jpg")),
            [format!("{steam}library_hero_2x.jpg"), format!("{steam}library_hero.jpg")]
        );
        assert_eq!(
            best_versions("https://www.nintendo.com/a_image500w.jpg")[0],
            "https://www.nintendo.com/a.jpg"
        );
        assert_eq!(best_versions("https://a/b.png?x=1"), ["https://a/b.png?x=1"]);
    }

    #[test]
    fn found_art_respects_what_was_chosen() {
        let meta = |manual, cover: &str, hero: Option<&str>| Meta {
            manual,
            cover: Some(cover.into()),
            hero: hero.map(str::to_owned),
            ..Default::default()
        };
        let merged = merge(Some(meta(true, "mia", None)), Some(meta(false, "otra", Some("h"))));
        assert_eq!((merged.cover.as_deref(), merged.hero.as_deref()), (Some("mia"), Some("h")));
        assert!(merged.manual && !should_look_up(Some(&merged)));
        assert_eq!(merge(None, Some(meta(false, "c", None))).cover.as_deref(), Some("c"));
    }

    #[test]
    fn image_files_are_stable_and_checked() {
        let images = Images {
            dir: "x".into(),
            missing: HashSet::from(["https://a/no.png".to_owned()]),
        };
        let path = |url| images.path("juego", "cover", url);
        assert_eq!(path("https://a/b.PNG?t=1"), path("https://a/b.PNG?t=2"));
        assert_ne!(path("https://a/b.png"), path("https://a/c.png"));
        assert_ne!(images.path("a", "cover", "https://a/b.png"), path("https://a/b.png"));
        assert_eq!(images.game_dir("../a:b"), Path::new("x").join("___a_b"));
        assert_eq!(images.resolve("juego", "cover", "https://a/no.png"), None);
        assert!(is_image(b"\x89PNG\r\n") && !is_image(b"<html>"));
        assert_eq!(year_in("2017 video game"), Some(2017));
        assert_eq!(shorten("Corto."), "Corto.");
        assert!(shorten(&"ñandú veloz. ".repeat(60)).chars().count() <= 321);
    }
}
