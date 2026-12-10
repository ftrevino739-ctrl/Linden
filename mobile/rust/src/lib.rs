use std::{
    ffi::{CStr, CString, c_char},
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use url::Url;

const SEARCH_ORIGIN: &str = "https://example.org";


const HISTORY_LIMIT: usize = 100;
const BOOKMARK_LIMIT: usize = 200;
static STORE_WRITE_SEQUENCE: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
struct StoredPage {
    title: String,
    url: String,
    timestamp: u64,
}

fn normalize_stored_url(value: &str) -> Result<String, String> {
    let mut url = Url::parse(value.trim()).map_err(|error| format!("URL no válida: {error}"))?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err("Solo se pueden guardar páginas HTTP o HTTPS.".into());
    }
    url.set_fragment(None);
    Ok(url.to_string())
}

fn read_stored_pages(path: &Path) -> Result<Vec<StoredPage>, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|error| format!("El archivo de Linden no se pudo leer; no se modificó: {error}")),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(format!("No se pudo leer el almacenamiento de Linden: {error}")),
    }
}

fn write_stored_pages(path: &Path, entries: &[StoredPage]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("No se pudo crear el directorio de Linden: {error}"))?;
    }
    let contents = serde_json::to_vec_pretty(entries)
        .map_err(|error| format!("No se pudo serializar el almacenamiento: {error}"))?;
    let parent = path.parent().unwrap_or(Path::new("."));
    let filename = path.file_name().and_then(|value| value.to_str()).unwrap_or("linden-store");
    let temporary = parent.join(format!(
        ".{filename}.{}.{}.{}.tmp",
        std::process::id(),
        current_timestamp(),
        STORE_WRITE_SEQUENCE.fetch_add(1, Ordering::Relaxed)
    ));

    let write_result = (|| {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| format!("No se pudo crear el archivo temporal de Linden: {error}"))?;
        file.write_all(&contents)
            .map_err(|error| format!("No se pudo escribir el archivo temporal de Linden: {error}"))?;
        file.sync_all()
            .map_err(|error| format!("No se pudo confirmar el archivo temporal de Linden: {error}"))?;
        drop(file);
        fs::rename(&temporary, path)
            .map_err(|error| format!("No se pudo reemplazar el almacenamiento de Linden: {error}"))
    })();

    if write_result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    write_result
}

fn current_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().min(u64::MAX as u128) as u64)
        .unwrap_or(0)
}

fn record_history(path: &Path, url: &str, title: &str) -> Result<(), String> {
    let url = normalize_stored_url(url)?;
    let title = title.trim();
    let title = if title.is_empty() { url.as_str() } else { title };
    let mut entries = read_stored_pages(path)?;
    entries.retain(|entry| entry.url != url);
    entries.insert(0, StoredPage {
        title: title.chars().take(300).collect(),
        url,
        timestamp: current_timestamp(),
    });
    entries.truncate(HISTORY_LIMIT);
    write_stored_pages(path, &entries)
}

fn list_history(path: &Path) -> Result<String, String> {
    serde_json::to_string(&read_stored_pages(path)?)
        .map_err(|error| format!("No se pudo preparar el historial: {error}"))
}

fn clear_history(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("No se pudo limpiar el historial: {error}")),
    }
}

fn add_bookmark(path: &Path, url: &str, title: &str) -> Result<(), String> {
    let url = normalize_stored_url(url)?;
    let title = title.trim();
    let title = if title.is_empty() { url.as_str() } else { title };
    let mut entries = read_stored_pages(path)?;
    entries.retain(|entry| entry.url != url);
    entries.insert(0, StoredPage {
        title: title.chars().take(300).collect(),
        url,
        timestamp: current_timestamp(),
    });
    entries.truncate(BOOKMARK_LIMIT);
    write_stored_pages(path, &entries)
}

fn remove_bookmark(path: &Path, url: &str) -> Result<(), String> {
    let url = normalize_stored_url(url)?;
    let mut entries = read_stored_pages(path)?;
    entries.retain(|entry| entry.url != url);
    write_stored_pages(path, &entries)
}

fn list_bookmarks(path: &Path) -> Result<String, String> {
    serde_json::to_string(&read_stored_pages(path)?)
        .map_err(|error| format!("No se pudieron preparar los marcadores: {error}"))
}

fn ffi_string(value: String) -> *mut c_char {
    CString::new(value)
        .map(CString::into_raw)
        .unwrap_or(std::ptr::null_mut())
}

fn ffi_argument(value: *const c_char) -> Result<String, String> {
    if value.is_null() {
        return Err("Falta un argumento requerido.".into());
    }
    Ok(unsafe { CStr::from_ptr(value) }.to_string_lossy().into_owned())
}

fn ffi_status(result: Result<(), String>) -> *mut c_char {
    ffi_string(match result {
        Ok(()) => "ok".into(),
        Err(error) => format!("error: {error}"),
    })
}

/// Records an HTTP(S) page visit in the persistent history store.
///
/// # Safety
/// Each pointer must reference a valid NUL-terminated string for this call. The
/// returned allocation must be released exactly once with `linden_string_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_history_record(
    path: *const c_char,
    url: *const c_char,
    title: *const c_char,
) -> *mut c_char {
    let result = (|| {
        let path = PathBuf::from(ffi_argument(path)?);
        let url = ffi_argument(url)?;
        let title = ffi_argument(title)?;
        record_history(&path, &url, &title)
    })();
    ffi_status(result)
}

/// Returns the history store as a JSON array allocated for the C caller.
///
/// # Safety
/// `path` must reference a valid NUL-terminated string for this call. Release
/// a non-null result exactly once with `linden_string_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_history_list(path: *const c_char) -> *mut c_char {
    match ffi_argument(path).and_then(|path| list_history(Path::new(&path))) {
        Ok(value) => ffi_string(value),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Removes the history store without changing the bookmarks store.
///
/// # Safety
/// `path` must reference a valid NUL-terminated string for this call. Release
/// the returned status exactly once with `linden_string_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_history_clear(path: *const c_char) -> *mut c_char {
    ffi_status(ffi_argument(path).and_then(|path| clear_history(Path::new(&path))))
}

/// Adds or updates a bookmark in the persistent bookmarks store.
///
/// # Safety
/// Each pointer must reference a valid NUL-terminated string for this call. The
/// returned allocation must be released exactly once with `linden_string_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_bookmark_add(
    path: *const c_char,
    url: *const c_char,
    title: *const c_char,
) -> *mut c_char {
    let result = (|| {
        let path = PathBuf::from(ffi_argument(path)?);
        let url = ffi_argument(url)?;
        let title = ffi_argument(title)?;
        add_bookmark(&path, &url, &title)
    })();
    ffi_status(result)
}

/// Returns the bookmarks store as a JSON array allocated for the C caller.
///
/// # Safety
/// `path` must reference a valid NUL-terminated string for this call. Release
/// a non-null result exactly once with `linden_string_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_bookmark_list(path: *const c_char) -> *mut c_char {
    match ffi_argument(path).and_then(|path| list_bookmarks(Path::new(&path))) {
        Ok(value) => ffi_string(value),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Removes a bookmark from the persistent store.
///
/// # Safety
/// Both pointers must reference valid NUL-terminated strings for this call. The
/// returned allocation must be released exactly once with `linden_string_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_bookmark_remove(
    path: *const c_char,
    url: *const c_char,
) -> *mut c_char {
    ffi_status((|| {
        let path = PathBuf::from(ffi_argument(path)?);
        let url = ffi_argument(url)?;
        remove_bookmark(&path, &url)
    })())
}

pub fn resolve_input(input: &str) -> String {
    let value = input.trim();
    if value.is_empty() {
        return format!("{SEARCH_ORIGIN}/search?q=");
    }

    if let Ok(url) = Url::parse(value) {
        if matches!(url.scheme(), "http" | "https") && url.host_str().is_some() {
            return url.to_string();
        }
    }

    let candidate = format!("https://{value}");
    if let Ok(url) = Url::parse(&candidate) {
        if value.contains('.') && !value.chars().any(char::is_whitespace) && url.host_str().is_some() {
            return url.to_string();
        }
    }

    let encoded = url::form_urlencoded::byte_serialize(value.as_bytes()).collect::<String>();
    format!("{SEARCH_ORIGIN}/search?q={encoded}")
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct SearchResult {
    title: String,
    url: String,
    snippet: String,
}

fn html_text(value: &str) -> String {
    let mut plain = String::with_capacity(value.len());
    let mut inside_tag = false;
    for character in value.chars() {
        match character {
            '<' => inside_tag = true,
            '>' => inside_tag = false,
            _ if !inside_tag => plain.push(character),
            _ => {}
        }
    }
    plain.replace("&nbsp;", " ")
        .replace("&#160;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#34;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn parse_search_results(provider_json: &str, limit: usize) -> Vec<SearchResult> {
    let Ok(payload) = serde_json::from_str::<serde_json::Value>(provider_json) else {
        return Vec::new();
    };
    let Some(items) = payload.pointer("/query/search").and_then(serde_json::Value::as_array) else {
        return Vec::new();
    };

    let mut results = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for item in items.iter().take(limit.max(1)) {
        let Some(title) = item["title"].as_str().map(str::trim).filter(|value| !value.is_empty()) else {
            continue;
        };
        let slug = url::form_urlencoded::byte_serialize(title.replace(' ', "_").as_bytes()).collect::<String>();
        let url = format!("https://es.wikipedia.org/wiki/{slug}");
        if !seen.insert(url.clone()) {
            continue;
        }
        let snippet = html_text(item["snippet"].as_str().unwrap_or_default());
        results.push(SearchResult { title: title.to_owned(), url, snippet });
    }
    results
}

fn escape_html(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

pub fn render_search_html(query: &str, provider_json: &str) -> String {
    const LOGO: &str = r##"<svg viewBox="0 0 96 112" role="img" aria-label="Linden" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="gold" x1="18" y1="8" x2="78" y2="104" gradientUnits="userSpaceOnUse"><stop stop-color="#E7D2A0"/><stop offset=".48" stop-color="#B88D48"/><stop offset="1" stop-color="#80602F"/></linearGradient></defs><path d="M48 5C39 21 13 49 13 73a35 35 0 0 0 70 0C83 49 57 21 48 5Z" fill="url(#gold)"/><path d="M46 20C37 36 25 51 25 69c0 11 5 20 13 25-12-3-20-14-20-27 0-18 17-39 28-47Z" fill="#FFF8E8" fill-opacity=".45"/></svg>"##;

    let query = query.trim();
    let escaped_query = escape_html(query);
    let results = if query.is_empty() {
        Vec::new()
    } else {
        parse_search_results(provider_json, 16)
    };
    let mut result_markup = String::new();

    for result in &results {
        let _ = std::fmt::Write::write_fmt(
            &mut result_markup,
            format_args!(
                r#"<article class="search-result"><a class="result-title" href="{}">{}</a><div class="result-url">{}</div><p>{}</p></article>"#,
                escape_html(&result.url),
                escape_html(&result.title),
                escape_html(
                    Url::parse(&result.url)
                        .ok()
                        .and_then(|url| url.host_str().map(str::to_owned))
                        .as_deref()
                        .unwrap_or("")
                ),
                escape_html(&result.snippet)
            ),
        );
    }

    let status = if query.is_empty() {
        "Busca sitios, respuestas y temas en la web.".to_owned()
    } else if results.is_empty() {
        "No llegaron resultados en esta consulta. Comprueba la conexión e inténtalo otra vez.".to_owned()
    } else {
        format!("{} resultados · Search de Linden", results.len())
    };
    let section_class = if query.is_empty() { "home" } else { "results" };
    let body = if query.is_empty() {
        r#"<div class="home-hint">Tu punto de partida para explorar la web.</div><div class="quick-links"><span>Web</span><span>Noticias</span><span>Imágenes</span><span>Vídeos</span></div>"#.to_owned()
    } else if results.is_empty() {
        r#"<div class="empty">No se encontraron resultados para mostrar.</div>"#.to_owned()
    } else {
        result_markup
    };

    format!(
        r##"<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#101113">
<title>Search | Linden</title>
<style>
:root{{color-scheme:dark;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#101113;color:#e9e8e5;--gold:#c6a76b;--gold-soft:#e7d2a0}}
*{{box-sizing:border-box}}
body{{margin:0;min-height:100vh;background:radial-gradient(ellipse at 50% -8%,#30291e 0,#171719 34%,#101113 72%);}}
main{{width:min(900px,calc(100% - 36px));margin:0 auto;padding:clamp(22px,5vw,54px) 0 64px}}
.brand{{display:flex;align-items:center;gap:12px;color:#f0eadf;letter-spacing:.13em;font-size:14px;font-weight:650}}
.brand svg{{width:32px;height:38px;flex:none;filter:drop-shadow(0 5px 16px #b88d4825)}}
.brand small{{display:block;margin-top:1px;color:#cbb27d;letter-spacing:.22em;font-size:9px;font-weight:600}}
.home{{min-height:min(68vh,720px);display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:22px 0 64px}}
.home .brand{{flex-direction:column;gap:10px;font-size:clamp(22px,3vw,30px);letter-spacing:.22em}}
.home .brand svg{{width:76px;height:88px}}
.home .brand small{{font-size:10px}}
.tagline{{margin:18px 0 27px;color:#aaa7a0;font-size:14px}}
form{{display:flex;gap:9px;width:min(760px,100%);padding:7px;border:1px solid #4b4336;border-radius:17px;background:rgba(27,27,29,.92);box-shadow:0 18px 60px #0007, inset 0 1px #ffffff0b;backdrop-filter:blur(22px)}}
input{{flex:1;min-width:0;padding:13px 15px;border:0;outline:0;background:transparent;color:#f5f1e8;font:inherit}}
input::placeholder{{color:#8d8b87}}
button{{min-width:94px;border:1px solid #9a7947;border-radius:11px;padding:10px 18px;background:linear-gradient(135deg,#dfc58e,#a98249);color:#17130d;font:650 14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;cursor:pointer}}
button:hover{{filter:brightness(1.08)}}
button:focus-visible,input:focus-visible,a:focus-visible{{outline:2px solid #dfc58e;outline-offset:3px}}
.home-hint{{margin-top:25px;color:#8f8c85;font-size:13px}}
.quick-links{{display:flex;flex-wrap:wrap;justify-content:center;gap:9px;margin-top:18px}}
.quick-links span{{padding:6px 12px;border:1px solid #34302a;border-radius:999px;color:#b5a47f;font-size:11px;letter-spacing:.03em}}
.results{{margin-top:30px}}
.results form{{width:100%;margin:18px 0 0}}
.status{{margin:18px 0 12px;color:#a9a69f;font-size:12px}}
.search-result{{padding:18px 0;border-bottom:1px solid #2b2a28}}
.result-title{{color:#dfc58e;text-decoration:none;font-size:clamp(16px,2vw,19px);font-weight:560}}
.result-title:hover{{text-decoration:underline;text-underline-offset:3px}}
.result-url{{margin-top:4px;color:#92a58d;font-size:12px;overflow-wrap:anywhere}}
.search-result p{{margin:7px 0 0;color:#c0beb8;font-size:14px;line-height:1.6}}
.empty{{margin-top:24px;padding:23px 0;color:#99968f;font-size:13px}}
footer{{padding-top:38px;color:#73716b;font-size:11px;text-align:center;letter-spacing:.03em}}
@media(min-width:760px){{main{{width:min(980px,calc(100% - 64px))}}.home{{min-height:70vh}}.search-result{{padding:21px 0}}}}
@media(max-width:560px){{main{{width:calc(100% - 28px);padding-top:25px}}.home{{min-height:66vh;padding-bottom:48px}}form{{gap:5px}}button{{min-width:76px;padding:9px 12px}}.quick-links{{gap:7px}}.quick-links span{{padding:5px 9px}}}}
</style>
</head>
<body>
<main>
<header class="brand">{LOGO}<span>LINDEN <small>SEARCH</small></span></header>
<section class="{section_class}">
{hero_brand}
<p class="tagline">Busca con claridad. Explora sin salir de Linden.</p>
<form id="search-form" action="https://example.org/search" method="get">
<input id="q" name="q" type="search" value="{escaped_query}" placeholder="¿Qué quieres encontrar?" autocomplete="off" aria-label="Buscar en la web" required>
<button type="submit">Buscar</button>
</form>
<div class="status" role="status" aria-live="polite">{status}</div>
<section id="results" aria-label="Resultados de Search">{body}</section>
</section>
<footer>Search · Parte de Linden · Resultados web presentados en tu navegador</footer>
</main>
<script>
document.getElementById('search-form').addEventListener('submit',event=>{{
 event.preventDefault();
 const query=document.getElementById('q').value.trim();
 if(!query)return;
 location.href='https://example.org/search?q='+encodeURIComponent(query);
}});
</script>
</body>
</html>"##,
        LOGO = LOGO,
        section_class = section_class,
        hero_brand = if query.is_empty() {
            format!(r#"<div class="brand">{LOGO}<span>LINDEN <small>SEARCH</small></span></div>"#)
        } else {
            String::new()
        },
        escaped_query = escaped_query,
        status = escape_html(&status),
        body = body,
    )
}

/// Resolves an address or text query and returns an owned C string.
///
/// # Safety
/// `input` must be null or point to a valid NUL-terminated string. Release a
/// non-null return value exactly once with `linden_string_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_resolve_input(input: *const c_char) -> *mut c_char {
    if input.is_null() {
        return std::ptr::null_mut();
    }
    let value = unsafe { CStr::from_ptr(input) }.to_string_lossy();
    match CString::new(resolve_input(&value)) {
        Ok(output) => output.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Renders the Linden Search page and returns an owned HTML C string.
///
/// # Safety
/// Both inputs must be null or valid NUL-terminated strings. Release a non-null
/// return value exactly once with `linden_string_free`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_render_search_html(
    query: *const c_char,
    provider_json: *const c_char,
) -> *mut c_char {
    if query.is_null() || provider_json.is_null() {
        return std::ptr::null_mut();
    }
    let query = unsafe { CStr::from_ptr(query) }.to_string_lossy();
    let provider_json = unsafe { CStr::from_ptr(provider_json) }.to_string_lossy();
    match CString::new(render_search_html(&query, &provider_json)) {
        Ok(output) => output.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Releases a string allocated by another Linden C-ABI function.
///
/// # Safety
/// `value` must be null or an allocation returned by Linden, not previously
/// freed and not used after this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_string_free(value: *mut c_char) {
    if !value.is_null() {
        drop(unsafe { CString::from_raw(value) });
    }
}

#[cfg(target_os = "android")]
mod android {
    use super::{render_search_html, resolve_input};
    use jni::{
        JNIEnv,
        objects::{JClass, JString},
        sys::jstring,
    };

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_resolveInputNative(
        mut env: JNIEnv,
        _class: JClass,
        input: JString,
    ) -> jstring {
        let value: String = match env.get_string(&input) {
            Ok(value) => value.into(),
            Err(_) => return std::ptr::null_mut(),
        };
        match env.new_string(resolve_input(&value)) {
            Ok(value) => value.into_raw(),
            Err(_) => std::ptr::null_mut(),
        }
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_renderSearchResultsNative(
        mut env: JNIEnv,
        _class: JClass,
        query: JString,
        provider_json: JString,
    ) -> jstring {
        let query: String = match env.get_string(&query) {
            Ok(value) => value.into(),
            Err(_) => return std::ptr::null_mut(),
        };
        let provider_json: String = match env.get_string(&provider_json) {
            Ok(value) => value.into(),
            Err(_) => return std::ptr::null_mut(),
        };
        match env.new_string(render_search_html(&query, &provider_json)) {
            Ok(value) => value.into_raw(),
            Err(_) => std::ptr::null_mut(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{parse_search_results, render_search_html, resolve_input};

    #[test]
    fn a_full_web_address_is_preserved() {
        assert_eq!(resolve_input("https://example.org/path"), "https://example.org/path");
    }

    #[test]
    fn a_domain_gets_https() {
        assert_eq!(resolve_input("example.org"), "https://example.org/");
    }

    #[test]
    fn ordinary_text_uses_lindens_search_route() {
        assert_eq!(
            resolve_input("linden browser"),
            "https://example.org/search?q=linden+browser"
        );
    }

    #[test]
    fn hola_opens_search_instead_of_a_third_party_search_page() {
        assert_eq!(
            resolve_input("hola"),
            "https://example.org/search?q=hola"
        );
    }

    #[test]
    fn an_empty_address_opens_the_linden_search_home() {
        assert_eq!(resolve_input(""), "https://example.org/search?q=");
    }

    #[test]
    fn unicode_and_reserved_characters_are_encoded() {
        assert_eq!(
            resolve_input("navegación & privacidad"),
            "https://example.org/search?q=navegaci%C3%B3n+%26+privacidad"
        );
    }

    #[test]
    fn api_json_titles_urls_and_snippets_are_extracted() {
        let fixture = r#"{"query":{"search":[{"title":"Hola mundo","snippet":"Una página de <b>ejemplo</b> para probar Search."}]}}"#;
        let results = parse_search_results(fixture, 8);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].url, "https://es.wikipedia.org/wiki/Hola_mundo");
        assert_eq!(results[0].title, "Hola mundo");
        assert_eq!(results[0].snippet, "Una página de ejemplo para probar Search.");
    }

    #[test]
    fn search_page_uses_linden_branding_and_escapes_query_text() {
        let html = render_search_html("<script>alert(1)</script>", "");
        assert!(html.contains("Search | Linden"));
        assert!(html.contains("LINDEN"));
        assert!(html.contains("&lt;script&gt;"));
        assert!(!html.contains("<script>alert(1)</script>"));
    }
}


#[cfg(test)]
mod browser_store_tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temporary_path(label: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "linden-mobile-{label}-{}-{nonce}.json",
            std::process::id()
        ))
    }

    #[test]
    fn history_persists_latest_visit_and_deduplicates_urls() {
        let path = temporary_path("history");
        record_history(&path, "https://example.com/first#section", "Primera").unwrap();
        record_history(&path, "https://example.org/", "Segunda").unwrap();
        record_history(&path, "https://example.com/first", "Primera actualizada").unwrap();

        let entries = read_stored_pages(&path).unwrap();
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].url, "https://example.com/first");
        assert_eq!(entries[0].title, "Primera actualizada");
        let _ = fs::remove_file(path);
    }

    #[test]
    fn history_rejects_non_web_schemes_without_writing() {
        let path = temporary_path("invalid-history");
        assert!(record_history(&path, "javascript:alert(1)", "Unsafe").is_err());
        assert!(!path.exists());
    }

    #[test]
    fn bookmarks_are_idempotent_and_can_be_removed() {
        let path = temporary_path("bookmarks");
        add_bookmark(&path, "https://example.com/", "Example").unwrap();
        add_bookmark(&path, "https://example.com/#top", "Example updated").unwrap();
        assert_eq!(read_stored_pages(&path).unwrap().len(), 1);

        remove_bookmark(&path, "https://example.com/").unwrap();
        assert!(read_stored_pages(&path).unwrap().is_empty());
        let _ = fs::remove_file(path);
    }

    #[test]
    fn clearing_history_does_not_remove_bookmarks() {
        let history = temporary_path("history-clear");
        let bookmarks = temporary_path("bookmarks-preserved");
        record_history(&history, "https://example.com/", "Example").unwrap();
        add_bookmark(&bookmarks, "https://example.com/", "Example").unwrap();
        clear_history(&history).unwrap();

        assert!(read_stored_pages(&history).unwrap().is_empty());
        assert_eq!(read_stored_pages(&bookmarks).unwrap().len(), 1);
        let _ = fs::remove_file(bookmarks);
    }

    #[test]
    fn replacing_a_store_leaves_only_the_complete_final_file() {
        let path = temporary_path("atomic-replace");
        record_history(&path, "https://example.com/first", "First").unwrap();
        record_history(&path, "https://example.com/second", "Second").unwrap();

        let entries = read_stored_pages(&path).unwrap();
        assert_eq!(entries.len(), 2);
        let parent = path.parent().unwrap();
        let filename = path.file_name().unwrap().to_string_lossy();
        let temporary_prefix = format!(".{filename}.");
        let temporary_files = fs::read_dir(parent)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|entry| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with(temporary_prefix.as_str())
            })
            .count();
        assert_eq!(temporary_files, 0);
        let _ = fs::remove_file(path);
    }

    #[test]
    fn malformed_store_is_not_silently_overwritten() {
        let path = temporary_path("corrupt");
        fs::write(&path, b"{not-json").unwrap();
        assert!(record_history(&path, "https://example.com/", "Example").is_err());
        assert_eq!(fs::read(&path).unwrap(), b"{not-json");
        let _ = fs::remove_file(path);
    }
}
