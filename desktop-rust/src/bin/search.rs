use axum::{
    Json, Router,
    body::Body,
    extract::{Query, State},
    http::{HeaderName, HeaderValue, Method, Request, StatusCode, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::get,
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    env,
    net::SocketAddr,
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::{net::TcpListener, sync::Mutex, time::sleep};
use tower_http::cors::{AllowOrigin, CorsLayer};
use url::Url;

use linden_desktop::{
    search::{SearchDocument, rank_local_documents},
    storage,
};

const SEARCH_PAGE: &str = include_str!("../../../firefox/search-engine/gateway/search.html");

struct Gateway {
    client: reqwest::Client,
    host: String,
    port: u16,
    extension_origin: String,
    searxng_url: String,
    meli_site_id: String,
    meli_access_token: String,
    index_path: PathBuf,
    queue_path: PathBuf,
    map_cache: Mutex<HashMap<String, (Instant, Value)>>,
    nominatim_last_request: Mutex<Instant>,
}

#[derive(Debug, Deserialize)]
struct SearchQuery {
    q: Option<String>,
    category: Option<String>,
    page: Option<usize>,
}

impl Gateway {
    fn from_environment() -> Result<Self, Box<dyn std::error::Error>> {
        let port = env::var("PORT").unwrap_or_else(|_| "8787".into()).parse()?;
        let data_directory = storage::data_dir()?;
        let host = env::var("HOST").unwrap_or_else(|_| "127.0.0.1".into());
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(12))
            .user_agent(concat!(
                "LindenSearch/",
                env!("CARGO_PKG_VERSION"),
                " (local browser search)"
            ))
            .build()?;

        Ok(Self {
            client,
            host,
            port,
            extension_origin: env::var("LINDEN_EXTENSION_ORIGIN").unwrap_or_default(),
            searxng_url: env::var("SEARXNG_URL")
                .unwrap_or_else(|_| "http://127.0.0.1:8080/".into()),
            meli_site_id: env::var("MELI_SITE_ID").unwrap_or_else(|_| "MLM".into()),
            meli_access_token: env::var("MELI_ACCESS_TOKEN").unwrap_or_default(),
            index_path: env::var_os("LINDEN_INDEX_PATH")
                .map(PathBuf::from)
                .unwrap_or_else(|| data_directory.join("index.json")),
            queue_path: env::var_os("LINDEN_QUEUE_PATH")
                .map(PathBuf::from)
                .unwrap_or_else(|| data_directory.join("crawl-queue.json")),
            map_cache: Mutex::new(HashMap::new()),
            nominatim_last_request: Mutex::new(Instant::now() - Duration::from_secs(2)),
        })
    }

    async fn get_json(&self, request: reqwest::RequestBuilder) -> Result<Value, String> {
        let response = request
            .header(header::ACCEPT, "application/json")
            .send()
            .await
            .map_err(|error| error.to_string())?;
        let status = response.status();
        if !status.is_success() {
            return Err(format!("El proveedor respondió HTTP {status}."));
        }
        response
            .json::<Value>()
            .await
            .map_err(|error| error.to_string())
    }

    async fn search_local(&self, query: &str, images_only: bool) -> Vec<Value> {
        let contents = match tokio::fs::read(&self.index_path).await {
            Ok(contents) => contents,
            Err(_) => return Vec::new(),
        };
        let index: Value = match serde_json::from_slice(&contents) {
            Ok(index) => index,
            Err(_) => return Vec::new(),
        };
        let documents: Vec<SearchDocument> =
            match serde_json::from_value(index["documents"].clone()) {
                Ok(documents) => documents,
                Err(_) => return Vec::new(),
            };

        rank_local_documents(query, &documents, images_only, 8)
            .into_iter()
            .filter_map(|result| serde_json::to_value(result).ok())
            .collect()
    }

    async fn search_web(&self, query: &str, category: &str, page: usize) -> Result<Value, String> {
        let local = if category == "general" || category == "images" {
            self.search_local(query, category == "images").await
        } else {
            Vec::new()
        };

        let target = format!("{}/search", self.searxng_url.trim_end_matches('/'));
        let remote = self
            .get_json(self.client.get(target).query(&[
                ("q", query),
                ("format", "json"),
                ("categories", category),
                ("language", "es-MX"),
                ("pageno", &page.to_string()),
                ("safesearch", "1"),
            ]))
            .await;

        let (payload, remote_error) = match remote {
            Ok(payload) => (Some(payload), None),
            Err(error) => (None, Some(error)),
        };

        if payload.is_none() && local.is_empty() {
            return Err(remote_error.unwrap_or_else(|| "No hay resultados disponibles.".into()));
        }
        let remote_payload = payload.as_ref();
        let remote_results = remote_payload
            .and_then(|value| value["results"].as_array())
            .into_iter()
            .flatten()
            .filter_map(normalize_search_result)
            .collect::<Vec<_>>();

        let results = if category == "general" || category == "images" {
            merge_results(&local, &remote_results, category == "images")
        } else {
            remote_results.clone()
        };

        let remote_total = remote_payload
            .map(|value| {
                value["number_of_results"]
                    .as_u64()
                    .unwrap_or(remote_results.len() as u64) as usize
            })
            .unwrap_or(0);
        let mut response = json!({
            "query": query,
            "category": category,
            "total": remote_total + local.len(),
            "source": if local.is_empty() {
                "Brave Search independiente vía SearXNG"
            } else {
                "Linden Index + Brave Search independiente vía SearXNG"
            },
            "results": results
        });
        if let Some(error) = remote_error {
            response["notice"] = json!(format!(
                "Brave no respondió; se muestran coincidencias del índice local de Linden. ({error})"
            ));
        }
        Ok(response)
    }

    async fn index_stats(&self) -> Value {
        let index = read_json(&self.index_path).await.unwrap_or(Value::Null);
        let documents = index["documents"].as_array().cloned().unwrap_or_default();
        let domains = documents
            .iter()
            .filter_map(|document| {
                Url::parse(document["url"].as_str()?)
                    .ok()
                    .and_then(|url| url.host_str().map(str::to_owned))
            })
            .collect::<HashSet<_>>();

        let queue = read_json(&self.queue_path).await.unwrap_or(Value::Null);
        json!({
            "name": "Linden Index",
            "documents": documents.len(),
            "domains": domains.len(),
            "updatedAt": index["updatedAt"],
            "lastCrawl": index["crawl"],
            "pendingQueue": queue["queue"].as_array().map_or(0, Vec::len),
            "rememberedUrls": queue["seen"].as_array().map_or(0, Vec::len),
            "queueUpdatedAt": queue["updatedAt"]
        })
    }

    async fn search_shopping(&self, query: &str) -> Result<Value, String> {
        let target = format!(
            "https://api.mercadolibre.com/sites/{}/search",
            self.meli_site_id
        );
        let mut request =
            self.client
                .get(target)
                .query(&[("q", query), ("limit", "30"), ("sort", "relevance")]);
        if !self.meli_access_token.is_empty() {
            request = request.bearer_auth(&self.meli_access_token);
        }

        if let Ok(payload) = self.get_json(request).await {
            let results = payload["results"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|item| {
                    let url = https_url(item["permalink"].as_str()?)?;
                    Some(json!({
                        "title": item["title"].as_str().unwrap_or("Producto"),
                        "url": url,
                        "image": https_url(item["thumbnail"].as_str().unwrap_or("")),
                        "price": item["price"].as_f64().unwrap_or(0.0),
                        "currency": item["currency_id"].as_str().unwrap_or("MXN"),
                        "condition": item["condition"],
                        "seller": item["seller"]["nickname"],
                        "freeShipping": item["shipping"]["free_shipping"].as_bool().unwrap_or(false),
                        "store": "Mercado Libre"
                    }))
                })
                .collect::<Vec<_>>();
            return Ok(json!({
                "query": query,
                "source": "Mercado Libre México",
                "total": payload["paging"]["total"].as_u64().unwrap_or(results.len() as u64),
                "alternatives": marketplace_links(query),
                "results": results
            }));
        }

        let fallback = self
            .get_json(
                self.client
                    .get("https://world.openfoodfacts.org/cgi/search.pl")
                    .query(&[
                        ("search_terms", query),
                        ("search_simple", "1"),
                        ("action", "process"),
                        ("json", "1"),
                        ("page_size", "24"),
                        (
                            "fields",
                            "product_name,brands,quantity,code,image_front_small_url,product_url",
                        ),
                    ]),
            )
            .await?;

        let results = fallback["products"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|item| {
                let product_url =
                    https_url(item["product_url"].as_str().unwrap_or("")).or_else(|| {
                        let code = item["code"].as_str()?;
                        Some(format!("https://world.openfoodfacts.org/product/{code}"))
                    })?;
                let condition = [item["brands"].as_str(), item["quantity"].as_str()]
                    .into_iter()
                    .flatten()
                    .collect::<Vec<_>>()
                    .join(" · ");
                Some(json!({
                    "title": item["product_name"].as_str().unwrap_or("Producto sin nombre"),
                    "url": product_url,
                    "image": https_url(item["image_front_small_url"].as_str().unwrap_or("")),
                    "price": Value::Null,
                    "currency": "MXN",
                    "condition": condition,
                    "seller": "",
                    "freeShipping": false,
                    "store": "Open Food Facts"
                }))
            })
            .collect::<Vec<_>>();
        Ok(json!({
            "query": query,
            "source": "Open Food Facts · catálogo abierto de alimentos y productos relacionados",
            "notice": "Mercado Libre no respondió. Se muestran coincidencias del catálogo abierto cuando existen.",
            "total": results.len(),
            "alternatives": marketplace_links(query),
            "results": results
        }))
    }

    async fn search_maps(&self, query: &str) -> Result<Value, String> {
        {
            let cache = self.map_cache.lock().await;
            if let Some((expires, value)) = cache.get(&query.to_lowercase())
                && *expires > Instant::now()
            {
                return Ok(value.clone());
            }
        }

        let target = self
            .client
            .get("https://nominatim.openstreetmap.org/search")
            .query(&[
                ("q", query),
                ("format", "jsonv2"),
                ("addressdetails", "1"),
                ("limit", "8"),
                ("accept-language", "es-MX"),
            ]);

        {
            let mut last_request = self.nominatim_last_request.lock().await;
            let wait = Duration::from_millis(1100).saturating_sub(last_request.elapsed());
            if !wait.is_zero() {
                sleep(wait).await;
            }
            *last_request = Instant::now();
        }

        let payload = self.get_json(target).await?;
        let results = payload
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|item| {
                let lat = item["lat"].as_str()?.parse::<f64>().ok()?;
                let lon = item["lon"].as_str()?.parse::<f64>().ok()?;
                let box_values = item["boundingbox"].as_array();
                let embed = box_values
                    .filter(|values| values.len() == 4)
                    .and_then(|values| {
                        let south = values[0].as_str()?.parse::<f64>().ok()?;
                        let north = values[1].as_str()?.parse::<f64>().ok()?;
                        let west = values[2].as_str()?.parse::<f64>().ok()?;
                        let east = values[3].as_str()?.parse::<f64>().ok()?;
                        Some(format!(
                            "https://www.openstreetmap.org/export/embed.html?bbox={west}%2C{south}%2C{east}%2C{north}&layer=mapnik&marker={lat}%2C{lon}"
                        ))
                    })
                    .unwrap_or_default();
                Some(json!({
                    "title": item["name"].as_str()
                        .or_else(|| item["display_name"].as_str()).unwrap_or("Lugar"),
                    "address": item["display_name"],
                    "type": format!("{} · {}", item["category"].as_str().unwrap_or(""), item["type"].as_str().unwrap_or("")).trim_matches([' ', '·']).to_owned(),
                    "lat": lat,
                    "lon": lon,
                    "url": format!("https://www.openstreetmap.org/?mlat={lat}&mlon={lon}#map=16/{lat}/{lon}"),
                    "embed": embed
                }))
            })
            .collect::<Vec<_>>();

        let value = json!({
            "query": query,
            "source": "OpenStreetMap · búsqueda geográfica con Nominatim",
            "attribution": "Datos © OpenStreetMap contributors",
            "total": results.len(),
            "results": results
        });
        let mut cache = self.map_cache.lock().await;
        if cache.len() > 100
            && let Some(oldest) = cache.keys().next().cloned()
        {
            cache.remove(&oldest);
        }
        cache.insert(
            query.to_lowercase(),
            (Instant::now() + Duration::from_secs(900), value.clone()),
        );
        Ok(value)
    }
}

fn clean_query(value: Option<&str>) -> Result<String, String> {
    let query = value
        .unwrap_or("")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if query.is_empty() {
        return Err("Escribe algo para buscar.".into());
    }
    if query.chars().count() > 200 {
        return Err("La búsqueda no puede superar 200 caracteres.".into());
    }
    Ok(query)
}

fn https_url(value: &str) -> Option<String> {
    if value.is_empty() {
        return None;
    }
    let mut url = Url::parse(value).ok()?;
    if !matches!(url.scheme(), "https" | "http") {
        return None;
    }
    url.set_scheme("https").ok()?;
    Some(url.to_string())
}

fn normalize_search_result(item: &Value) -> Option<Value> {
    let url = https_url(item["url"].as_str()?)?;
    let engines = item["engines"].as_array().map(|values| {
        values
            .iter()
            .filter_map(Value::as_str)
            .collect::<Vec<_>>()
            .join(", ")
    });
    Some(json!({
        "title": item["title"].as_str().filter(|value| !value.is_empty()).unwrap_or("Resultado sin título"),
        "url": url,
        "content": item["content"].as_str().or_else(|| item["description"].as_str()).unwrap_or(""),
        "img_src": https_url(item["img_src"].as_str().or_else(|| item["image"].as_str()).unwrap_or("")),
        "thumbnail": https_url(item["thumbnail"].as_str().or_else(|| item["thumbnail_src"].as_str()).unwrap_or("")),
        "publishedDate": item["publishedDate"],
        "engine": item["engine"].as_str().or(engines.as_deref()).unwrap_or(""),
        "score": item["score"].as_f64().unwrap_or(0.0)
    }))
}

fn merge_results(primary: &[Value], secondary: &[Value], include_image: bool) -> Vec<Value> {
    let mut seen = HashSet::new();
    let mut output = Vec::new();
    let longest = primary.len().max(secondary.len());
    for index in 0..longest {
        for list in [primary, secondary] {
            let Some(item) = list.get(index) else {
                continue;
            };
            let Some(url) = item["url"].as_str() else {
                continue;
            };
            let image_key = if include_image {
                format!(
                    "|{}",
                    normalized_url(item["img_src"].as_str().unwrap_or(""))
                )
            } else {
                String::new()
            };
            let key = format!("{}{image_key}", normalized_url(url));
            if seen.insert(key) {
                output.push(item.clone());
            }
        }
    }
    output
}

fn normalized_url(value: &str) -> String {
    Url::parse(value)
        .map(|mut url| {
            url.set_fragment(None);
            url.to_string().trim_end_matches('/').to_owned()
        })
        .unwrap_or_else(|_| value.to_owned())
}

fn marketplace_links(query: &str) -> Value {
    let term = url::form_urlencoded::byte_serialize(query.as_bytes()).collect::<String>();
    json!([
        {"name":"Amazon México","url":format!("https://www.amazon.com.mx/s?k={term}")},
        {"name":"Walmart México","url":format!("https://www.walmart.com.mx/search?q={term}")},
        {"name":"Google Shopping","url":format!("https://www.google.com/search?tbm=shop&q={term}")}
    ])
}

async fn read_json(path: &PathBuf) -> Option<Value> {
    let contents = tokio::fs::read(path).await.ok()?;
    serde_json::from_slice(&contents).ok()
}

async fn browser_gateway_headers(request: Request<Body>, next: Next) -> Response {
    let mut response = next.run(request).await;
    response.headers_mut().insert(
        HeaderName::from_static("access-control-allow-private-network"),
        HeaderValue::from_static("true"),
    );
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

fn json_response(status: StatusCode, value: Value) -> Response {
    (status, Json(value)).into_response()
}

async fn health() -> Json<Value> {
    Json(
        json!({"ok":true,"name":"Linden Search Gateway","version":env!("CARGO_PKG_VERSION"),"runtime":"rust"}),
    )
}

async fn search_page() -> Html<&'static str> {
    Html(SEARCH_PAGE)
}

async fn index_stats(State(gateway): State<Arc<Gateway>>) -> Json<Value> {
    Json(gateway.index_stats().await)
}

async fn search(
    State(gateway): State<Arc<Gateway>>,
    Query(params): Query<SearchQuery>,
) -> Response {
    let query = match clean_query(params.q.as_deref()) {
        Ok(query) => query,
        Err(error) => return json_response(StatusCode::BAD_REQUEST, json!({"error":error})),
    };
    let category = params.category.as_deref().unwrap_or("general");
    if !["general", "images", "news", "videos"].contains(&category) {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({"error":"Categoría de búsqueda no válida."}),
        );
    }
    let page = params.page.unwrap_or(1).clamp(1, 20);
    match gateway.search_web(&query, category, page).await {
        Ok(payload) => json_response(StatusCode::OK, payload),
        Err(error) => json_response(StatusCode::BAD_GATEWAY, json!({"error":error})),
    }
}

async fn shopping(
    State(gateway): State<Arc<Gateway>>,
    Query(params): Query<SearchQuery>,
) -> Response {
    let query = match clean_query(params.q.as_deref()) {
        Ok(query) => query,
        Err(error) => return json_response(StatusCode::BAD_REQUEST, json!({"error":error})),
    };
    match gateway.search_shopping(&query).await {
        Ok(payload) => json_response(StatusCode::OK, payload),
        Err(error) => json_response(StatusCode::BAD_GATEWAY, json!({"error":error})),
    }
}

async fn maps(State(gateway): State<Arc<Gateway>>, Query(params): Query<SearchQuery>) -> Response {
    let query = match clean_query(params.q.as_deref()) {
        Ok(query) => query,
        Err(error) => return json_response(StatusCode::BAD_REQUEST, json!({"error":error})),
    };
    match gateway.search_maps(&query).await {
        Ok(payload) => json_response(StatusCode::OK, payload),
        Err(error) => json_response(StatusCode::BAD_GATEWAY, json!({"error":error})),
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let gateway = Arc::new(Gateway::from_environment()?);
    let port = gateway.port;
    let address: SocketAddr = format!("{}:{port}", gateway.host).parse()?;
    let extension_origin = gateway.extension_origin.clone();
    let loopback_origins = [
        format!("http://127.0.0.1:{port}"),
        format!("http://localhost:{port}"),
    ];

    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::predicate(move |origin: &HeaderValue, _| {
            let origin = origin.to_str().unwrap_or_default();
            (!extension_origin.is_empty() && origin == extension_origin)
                || loopback_origins.iter().any(|allowed| origin == allowed)
        }))
        .allow_methods([Method::GET, Method::OPTIONS])
        .allow_headers([header::CONTENT_TYPE]);

    let app = Router::new()
        .route("/", get(search_page))
        .route("/search", get(search_page))
        .route("/health", get(health))
        .route("/api/index/stats", get(index_stats))
        .route("/api/search", get(search))
        .route("/api/shopping", get(shopping))
        .route("/api/maps", get(maps))
        .layer(cors)
        .layer(middleware::from_fn(browser_gateway_headers))
        .with_state(gateway);

    let listener = TcpListener::bind(address).await?;
    println!("Linden Search Gateway escuchando en http://{address}");
    axum::serve(listener, app).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn query_is_trimmed_and_limited() {
        assert_eq!(
            clean_query(Some("   navegador   privado  ")).unwrap(),
            "navegador privado"
        );
        assert!(clean_query(Some(" ")).is_err());
        assert!(clean_query(Some(&"x".repeat(201))).is_err());
    }

    #[test]
    fn unsafe_url_schemes_are_rejected() {
        assert!(https_url("javascript:alert(1)").is_none());
        assert_eq!(
            https_url("http://example.com/path").as_deref(),
            Some("https://example.com/path")
        );
    }

    #[test]
    fn result_merge_drops_duplicate_pages() {
        let first = json!([{"url":"https://example.com/page#top"}]);
        let second = json!([{"url":"https://example.com/page"}]);
        let merged = merge_results(first.as_array().unwrap(), second.as_array().unwrap(), false);
        assert_eq!(merged.len(), 1);
    }
}
