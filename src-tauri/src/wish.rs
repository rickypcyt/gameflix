//! `wishlist.json`: juegos que el usuario quiere tener. Solo lo escribe la app.

use crate::lang::tr;
use crate::art::{self, Candidate};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Wish {
    pub id: String,
    /// Milisegundos Unix.
    pub added: u64,
    #[serde(flatten)]
    pub game: Candidate,
}

/// Precio de hoy en Steam. No se guarda: cambia con cada oferta.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Price {
    /// "19,99€", "Gratis" o "Próximamente".
    pub now: String,
    /// Precio sin la oferta.
    pub before: Option<String>,
    /// Porcentaje de descuento; 0 si no hay oferta.
    pub discount: u64,
}

/// Mete el juego en la lista, el primero. Falla si ya estaba.
pub fn add(list: &mut Vec<Wish>, game: Candidate, now: u64) -> Result<(), String> {
    let title = art::normalize(&game.title);
    if list.iter().any(|w| art::normalize(&w.game.title) == title) {
        return Err(tr!("{} ya está en tu lista", "{} is already on your list", game.title));
    }
    // La fecha basta como id, salvo que dos lleguen a la vez.
    let mut id = now;
    while list.iter().any(|w| w.id == id.to_string()) {
        id += 1;
    }
    list.insert(0, Wish { id: id.to_string(), added: now, game });
    Ok(())
}

pub async fn prices(client: &Client, apps: &[u32]) -> Result<BTreeMap<u32, Price>, String> {
    let mut found = BTreeMap::new();
    for apps in apps.chunks(50) {
        let ids: Vec<Value> = apps.iter().map(|id| serde_json::json!({ "appid": id })).collect();
        let items = art::steam_items(client, &ids, serde_json::json!({ "include_release": true })).await?;
        found.extend(items.iter().filter_map(|i| {
            Some((i["appid"].as_u64()?.try_into().ok()?, price(i)?))
        }));
    }
    Ok(found)
}

fn price(item: &Value) -> Option<Price> {
    let plain = |now: &str| Price { now: now.into(), before: None, discount: 0 };
    let offer = &item["best_purchase_option"];
    if let Some(now) = offer["formatted_final_price"].as_str() {
        let discount = offer["discount_pct"].as_u64().unwrap_or(0);
        let before = offer["formatted_original_price"].as_str().filter(|_| discount > 0);
        return Some(Price { before: before.map(str::to_owned), discount, ..plain(now) });
    }
    if item["release"]["is_coming_soon"] == true || item["is_coming_soon"] == true {
        return Some(plain(&tr!("Próximamente", "Coming soon")));
    }
    (item["is_free"] == true).then(|| plain(&tr!("Gratis", "Free")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn game(title: &str) -> Candidate {
        serde_json::from_value(json!({
            "title": title, "source": "steam", "steamApp": 7, "meta": { "year": 2020 }
        }))
        .unwrap()
    }

    #[test]
    fn keeps_newest_first_without_repeats() {
        let mut list = vec![];
        add(&mut list, game("Hades"), 5).unwrap();
        add(&mut list, game("Celeste"), 5).unwrap();
        assert!(add(&mut list, game("HADES™"), 9).is_err());
        let ids: Vec<_> = list.iter().map(|w| (w.id.as_str(), w.game.title.as_str())).collect();
        assert_eq!(ids, [("6", "Celeste"), ("5", "Hades")]);

        let text = serde_json::to_string(&list).unwrap();
        let back: Vec<Wish> = serde_json::from_str(&text).unwrap();
        assert_eq!(back[1].game.steam_app, Some(7));
        assert_eq!(back[1].game.meta.year, Some(2020));
    }

    #[test]
    fn reads_steam_prices() {
        let sale = price(&json!({ "best_purchase_option": {
            "formatted_final_price": "19,99€", "formatted_original_price": "49,99€", "discount_pct": 60
        }}))
        .unwrap();
        assert_eq!((sale.now.as_str(), sale.before.as_deref(), sale.discount), ("19,99€", Some("49,99€"), 60));
        let full = price(&json!({ "best_purchase_option": { "formatted_final_price": "10€" } })).unwrap();
        assert_eq!((full.before, full.discount), (None, 0));
        assert_eq!(price(&json!({ "is_free": true })).unwrap().now, "Gratis");
        assert_eq!(price(&json!({ "release": { "is_coming_soon": true } })).unwrap().now, "Próximamente");
        assert_eq!(price(&json!({ "appid": 1 })), None);
    }
}
