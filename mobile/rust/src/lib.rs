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
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|error| {
            format!("El archivo de Linden no se pudo leer; no se modificó: {error}")
        }),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(format!(
            "No se pudo leer el almacenamiento de Linden: {error}"
        )),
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
    let filename = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("linden-store");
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
        file.write_all(&contents).map_err(|error| {
            format!("No se pudo escribir el archivo temporal de Linden: {error}")
        })?;
        file.sync_all().map_err(|error| {
            format!("No se pudo confirmar el archivo temporal de Linden: {error}")
        })?;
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
    let title = if title.is_empty() {
        url.as_str()
    } else {
        title
    };
    let mut entries = read_stored_pages(path)?;
    entries.retain(|entry| entry.url != url);
    entries.insert(
        0,
        StoredPage {
            title: title.chars().take(300).collect(),
            url,
            timestamp: current_timestamp(),
        },
    );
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
    let title = if title.is_empty() {
        url.as_str()
    } else {
        title
    };
    let mut entries = read_stored_pages(path)?;
    entries.retain(|entry| entry.url != url);
    entries.insert(
        0,
        StoredPage {
            title: title.chars().take(300).collect(),
            url,
            timestamp: current_timestamp(),
        },
    );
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
    Ok(unsafe { CStr::from_ptr(value) }
        .to_string_lossy()
        .into_owned())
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
        if value.contains('.')
            && !value.chars().any(char::is_whitespace)
            && url.host_str().is_some()
        {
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
    plain
        .replace("&nbsp;", " ")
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
    let Some(items) = payload
        .pointer("/query/search")
        .and_then(serde_json::Value::as_array)
    else {
        return Vec::new();
    };

    let mut results = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for item in items.iter().take(limit.max(1)) {
        let Some(title) = item["title"]
            .as_str()
            .map(str::trim)
            .filter(|value| !value.is_empty())
        else {
            continue;
        };
        let slug = url::form_urlencoded::byte_serialize(title.replace(' ', "_").as_bytes())
            .collect::<String>();
        let url = format!("https://es.wikipedia.org/wiki/{slug}");
        if !seen.insert(url.clone()) {
            continue;
        }
        let snippet = html_text(item["snippet"].as_str().unwrap_or_default());
        results.push(SearchResult {
            title: title.to_owned(),
            url,
            snippet,
        });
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
    let mut result_markup = String::new();

    if !query.is_empty() {
        for result in parse_search_results(provider_json, 16) {
            let _ = std::fmt::Write::write_fmt(
                &mut result_markup,
                format_args!(
                    r#"<article class="result"><a href="{}" target="_blank" rel="noopener noreferrer">{}</a><p>{}</p></article>"#,
                    escape_html(&result.url),
                    escape_html(&result.title),
                    escape_html(&result.snippet)
                ),
            );
        }
        if result_markup.is_empty() {
            result_markup.push_str(r#"<p class="empty">No se encontraron resultados.</p>"#);
        }
    }

    format!(
        r##"<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#101113">
<title>Linden</title>
<style>
:root{{color-scheme:dark;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#101113;color:#e9e7e1}}
*{{box-sizing:border-box}}
html,body{{min-width:320px;min-height:100%;margin:0}}
body{{min-height:100vh;background:#101113}}
main{{width:min(760px,calc(100% - 36px));min-height:100vh;margin:0 auto;padding:max(16vh,84px) 0 48px;display:flex;flex-direction:column;align-items:center}}
.logo svg{{display:block;width:76px;height:88px;margin:0 0 30px}}
form{{display:flex;align-items:center;width:100%;min-height:60px;padding:5px 7px 5px 18px;border:1px solid #3b3c3e;border-radius:14px;background:#191a1c}}
input{{flex:1;width:100%;min-width:0;border:0;outline:0;background:transparent;color:#f0eee8;font:inherit}}
input::placeholder{{color:#898a8c;opacity:1}}
button{{display:grid;place-items:center;width:46px;height:46px;flex:0 0 46px;border:0;border-radius:10px;background:transparent;color:#d3bd91;cursor:pointer}}
button:hover{{background:#242527}}
button svg{{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round}}
#results{{width:100%;margin:28px 0 0}}
.result{{padding:16px 0;border-bottom:1px solid #2a2b2d}}
.result a{{color:#e4d0a6;font-size:16px;font-weight:550;text-decoration:none}}
.result a:hover{{text-decoration:underline;text-underline-offset:3px}}
.result p{{margin:7px 0 0;color:#b8b8b5;font-size:13px;line-height:1.55}}
.empty{{margin:20px 0;color:#b8aaa0;font-size:13px}}
.visually-hidden{{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;clip-path:inset(50%);border:0}}
button:focus-visible,input:focus-visible,a:focus-visible{{outline:2px solid #d3bd91;outline-offset:3px}}
@media(max-width:560px){{main{{width:calc(100% - 28px);padding-top:max(17vh,78px)}}.logo svg{{width:66px;height:76px;margin-bottom:25px}}form{{min-height:56px;border-radius:12px}}button{{width:42px;height:42px;flex-basis:42px}}}}
</style>
</head>
<body>
<main>
<div class="logo">{LOGO}</div>
<form id="search-form" action="https://example.org/search" method="get" role="search">
<label class="visually-hidden" for="query">Buscar</label>
<input id="query" name="q" type="search" value="{escaped_query}" placeholder="Buscar" autocomplete="off" aria-label="Buscar">
<button type="submit" aria-label="Buscar"><svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg></button>
</form>
<section id="results" aria-live="polite">{result_markup}</section>
</main>
<script>
document.getElementById('search-form').addEventListener('submit',event=>{{
 event.preventDefault();
 const query=document.getElementById('query').value.trim();
 if(query)location.href='https://example.org/search?q='+encodeURIComponent(query);
}});
</script>
</body>
</html>"##,
        LOGO = LOGO,
        escaped_query = escaped_query,
        result_markup = result_markup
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
    use super::{
        add_bookmark, clear_history, list_bookmarks, list_history, record_history,
        remove_bookmark, render_search_html, resolve_input,
    };
    use std::path::{Path, PathBuf};
    use jni::{
        JNIEnv,
        objects::{JClass, JString},
        sys::jstring,
    };

    fn read_argument(env: &mut JNIEnv, value: &JString) -> Result<String, String> {
        env.get_string(value)
            .map(|value| value.into())
            .map_err(|error| format!("No se pudo leer el argumento JNI: {error}"))
    }

    fn into_jstring(env: &mut JNIEnv, value: String) -> jstring {
        match env.new_string(value) {
            Ok(value) => value.into_raw(),
            Err(_) => std::ptr::null_mut(),
        }
    }

    fn status_string(result: Result<(), String>) -> String {
        match result {
            Ok(()) => "ok".into(),
            Err(error) => format!("error: {error}"),
        }
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_resolveInputNative(
        mut env: JNIEnv,
        _class: JClass,
        input: JString,
    ) -> jstring {
        let value = match read_argument(&mut env, &input) {
            Ok(value) => value,
            Err(_) => return std::ptr::null_mut(),
        };
        into_jstring(&mut env, resolve_input(&value))
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_renderSearchResultsNative(
        mut env: JNIEnv,
        _class: JClass,
        query: JString,
        provider_json: JString,
    ) -> jstring {
        let query = match read_argument(&mut env, &query) {
            Ok(value) => value,
            Err(_) => return std::ptr::null_mut(),
        };
        let provider_json = match read_argument(&mut env, &provider_json) {
            Ok(value) => value,
            Err(_) => return std::ptr::null_mut(),
        };
        into_jstring(&mut env, render_search_html(&query, &provider_json))
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_historyRecordNative(
        mut env: JNIEnv,
        _class: JClass,
        path: JString,
        url: JString,
        title: JString,
    ) -> jstring {
        let result = (|| {
            let path = PathBuf::from(read_argument(&mut env, &path)?);
            let url = read_argument(&mut env, &url)?;
            let title = read_argument(&mut env, &title)?;
            record_history(&path, &url, &title)
        })();
        into_jstring(&mut env, status_string(result))
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_historyListNative(
        mut env: JNIEnv,
        _class: JClass,
        path: JString,
    ) -> jstring {
        let result = read_argument(&mut env, &path)
            .and_then(|path| list_history(Path::new(&path)));
        match result {
            Ok(value) => into_jstring(&mut env, value),
            Err(_) => std::ptr::null_mut(),
        }
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_historyClearNative(
        mut env: JNIEnv,
        _class: JClass,
        path: JString,
    ) -> jstring {
        let result = read_argument(&mut env, &path)
            .and_then(|path| clear_history(Path::new(&path)));
        into_jstring(&mut env, status_string(result))
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_bookmarkAddNative(
        mut env: JNIEnv,
        _class: JClass,
        path: JString,
        url: JString,
        title: JString,
    ) -> jstring {
        let result = (|| {
            let path = PathBuf::from(read_argument(&mut env, &path)?);
            let url = read_argument(&mut env, &url)?;
            let title = read_argument(&mut env, &title)?;
            add_bookmark(&path, &url, &title)
        })();
        into_jstring(&mut env, status_string(result))
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_bookmarkListNative(
        mut env: JNIEnv,
        _class: JClass,
        path: JString,
    ) -> jstring {
        let result = read_argument(&mut env, &path)
            .and_then(|path| list_bookmarks(Path::new(&path)));
        match result {
            Ok(value) => into_jstring(&mut env, value),
            Err(_) => std::ptr::null_mut(),
        }
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_bookmarkRemoveNative(
        mut env: JNIEnv,
        _class: JClass,
        path: JString,
        url: JString,
    ) -> jstring {
        let result = (|| {
            let path = PathBuf::from(read_argument(&mut env, &path)?);
            let url = read_argument(&mut env, &url)?;
            remove_bookmark(&path, &url)
        })();
        into_jstring(&mut env, status_string(result))
    }
}

#[cfg(test)]
mod tests {
    use super::{parse_search_results, render_search_html, resolve_input};

    #[test]
    fn a_full_web_address_is_preserved() {
        assert_eq!(
            resolve_input("https://example.org/path"),
            "https://example.org/path"
        );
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
        assert_eq!(resolve_input("hola"), "https://example.org/search?q=hola");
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
        assert_eq!(
            results[0].snippet,
            "Una página de ejemplo para probar Search."
        );
    }

    #[test]
    fn homepage_renders_only_linden_mark_and_search_input() {
        let html = render_search_html("", "");
        assert!(html.contains("aria-label=\"Linden\""));
        assert!(html.contains("id=\"search-form\""));
        assert!(html.contains("id=\"query\""));
        assert!(html.contains("placeholder=\"Buscar\""));
        assert!(!html.contains("Noticias"));
        assert!(!html.contains("recent"));
        assert!(!html.contains("Visitados recientemente"));
        assert!(!html.contains("BROWSER"));
    }

    #[test]
    fn search_results_escape_provider_content_and_keep_wikipedia_links() {
        let provider = r#"{"query":{"search":[{"title":"<script>alert(1)</script>","snippet":"Texto <b>seguro</b>"}]}}"#;
        let html = render_search_html("test", provider);
        assert!(html.contains("&lt;script&gt;"));
        assert!(html.contains("https://es.wikipedia.org/wiki/"));
        assert!(!html.contains("<script>alert(1)</script>"));
        assert!(html.contains("Texto seguro"));
    }

    #[test]
    fn search_page_uses_linden_branding_and_escapes_query_text() {
        let html = render_search_html("<script>alert(1)</script>", "");
        assert!(html.contains("<title>Linden</title>"));
        assert!(html.contains("aria-label=\"Linden\""));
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
