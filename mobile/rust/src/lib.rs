use std::ffi::{CStr, CString, c_char};
use url::Url;

const QSEARCH_ORIGIN: &str = "https://example.org";

pub fn resolve_input(input: &str) -> String {
    let value = input.trim();
    if value.is_empty() {
        return format!("{QSEARCH_ORIGIN}/search?q=");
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
    format!("{QSEARCH_ORIGIN}/search?q={encoded}")
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct SearchResult {
    title: String,
    url: String,
    snippet: String,
}

fn html_attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let lower = tag.to_ascii_lowercase();
    let needle = format!("{name}=");
    let mut offset = 0;

    while let Some(found) = lower[offset..].find(&needle) {
        let start = offset + found;
        let boundary = start == 0
            || tag[..start]
                .chars()
                .last()
                .is_some_and(|character| character.is_whitespace() || character == '<');
        let value_start = start + needle.len();
        if boundary && value_start < tag.len() {
            let first = tag.as_bytes()[value_start];
            if first == b'"' || first == b'\'' {
                let quote = first as char;
                let end = tag[value_start + 1..].find(quote)?;
                return Some(&tag[value_start + 1..value_start + 1 + end]);
            }
            let end = tag[value_start..]
                .find(|character: char| character.is_whitespace() || character == '>')
                .unwrap_or(tag.len() - value_start);
            return Some(&tag[value_start..value_start + end]);
        }
        offset = value_start;
        if offset >= lower.len() {
            break;
        }
    }
    None
}

fn decode_entities(value: &str) -> String {
    value
        .replace("&nbsp;", " ")
        .replace("&#160;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#34;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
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
    decode_entities(&plain)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn normalize_result_url(value: &str) -> Option<String> {
    let candidate = if value.starts_with("//") {
        format!("https:{value}")
    } else if value.starts_with('/') {
        format!("https://html.duckduckgo.com{value}")
    } else {
        value.to_owned()
    };
    let mut url = Url::parse(&candidate).ok()?;

    if url.host_str().is_some_and(|host| host == "duckduckgo.com" || host.ends_with(".duckduckgo.com"))
        && url.path().starts_with("/l/")
    {
        let destination = url
            .query_pairs()
            .find(|(key, _)| key == "uddg")
            .map(|(_, value)| value.into_owned())?;
        url = Url::parse(&destination).ok()?;
    }

    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    url.set_fragment(None);
    Some(url.to_string())
}

fn next_element_text(source: &str, from: usize, wanted_class: &str) -> String {
    let lower = source.to_ascii_lowercase();
    let mut offset = from;
    while let Some(relative) = lower[offset..].find('<') {
        let start = offset + relative;
        let Some(tag_end_relative) = source[start..].find('>') else {
            return String::new();
        };
        let tag_end = start + tag_end_relative;
        let tag = &source[start..=tag_end];
        if html_attribute(tag, "class")
            .is_some_and(|classes| classes.split_whitespace().any(|class| class == wanted_class))
        {
            let name = tag
                .trim_start_matches('<')
                .split(|character: char| character.is_whitespace() || character == '>' || character == '/')
                .next()
                .unwrap_or("")
                .to_ascii_lowercase();
            if name.is_empty() {
                return String::new();
            }
            let closing = format!("</{name}");
            let Some(end_relative) = lower[tag_end + 1..].find(&closing) else {
                return String::new();
            };
            return html_text(&source[tag_end + 1..tag_end + 1 + end_relative]);
        }
        offset = tag_end + 1;
        if offset >= source.len() {
            break;
        }
    }
    String::new()
}

fn parse_search_results(provider_html: &str, limit: usize) -> Vec<SearchResult> {
    let lower = provider_html.to_ascii_lowercase();
    let mut offset = 0;
    let mut results = Vec::new();
    let mut seen = std::collections::HashSet::new();

    while let Some(relative) = lower[offset..].find("<a") {
        let start = offset + relative;
        let Some(tag_end_relative) = provider_html[start..].find('>') else {
            break;
        };
        let tag_end = start + tag_end_relative;
        let tag = &provider_html[start..=tag_end];
        let classes = html_attribute(tag, "class").unwrap_or_default();
        if classes.split_whitespace().any(|class| class == "result__a") {
            let href = html_attribute(tag, "href").unwrap_or_default();
            let Some(url) = normalize_result_url(href) else {
                offset = tag_end + 1;
                continue;
            };
            let Some(anchor_end_relative) = lower[tag_end + 1..].find("</a>") else {
                break;
            };
            let anchor_end = tag_end + 1 + anchor_end_relative;
            let title = html_text(&provider_html[tag_end + 1..anchor_end]);
            let snippet = next_element_text(provider_html, anchor_end + 4, "result__snippet");
            if !title.is_empty() && seen.insert(url.clone()) {
                results.push(SearchResult { title, url, snippet });
                if results.len() >= limit.max(1) {
                    break;
                }
            }
            offset = anchor_end + 4;
        } else {
            offset = tag_end + 1;
        }
        if offset >= provider_html.len() {
            break;
        }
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

pub fn render_search_html(query: &str, provider_html: &str) -> String {
    const LOGO: &str = r##"<svg viewBox="0 0 96 112" role="img" aria-label="Linden" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="gold" x1="18" y1="8" x2="78" y2="104" gradientUnits="userSpaceOnUse"><stop stop-color="#E7D2A0"/><stop offset=".48" stop-color="#B88D48"/><stop offset="1" stop-color="#80602F"/></linearGradient></defs><path d="M48 5C39 21 13 49 13 73a35 35 0 0 0 70 0C83 49 57 21 48 5Z" fill="url(#gold)"/><path d="M46 20C37 36 25 51 25 69c0 11 5 20 13 25-12-3-20-14-20-27 0-18 17-39 28-47Z" fill="#FFF8E8" fill-opacity=".45"/></svg>"##;

    let query = query.trim();
    let escaped_query = escape_html(query);
    let results = if query.is_empty() {
        Vec::new()
    } else {
        parse_search_results(provider_html, 16)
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
        format!("{} resultados · QSearch de Linden", results.len())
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
<title>QSearch | Linden</title>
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
<header class="brand">{LOGO}<span>LINDEN <small>QSEARCH</small></span></header>
<section class="{section_class}">
{hero_brand}
<p class="tagline">Busca con claridad. Explora sin salir de Linden.</p>
<form id="search-form" action="https://example.org/search" method="get">
<input id="q" name="q" type="search" value="{escaped_query}" placeholder="¿Qué quieres encontrar?" autocomplete="off" aria-label="Buscar en la web" required>
<button type="submit">Buscar</button>
</form>
<div class="status" role="status" aria-live="polite">{status}</div>
<section id="results" aria-label="Resultados de QSearch">{body}</section>
</section>
<footer>QSearch · Parte de Linden · Resultados web presentados en tu navegador</footer>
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
            format!(r#"<div class="brand">{LOGO}<span>LINDEN <small>QSEARCH</small></span></div>"#)
        } else {
            String::new()
        },
        escaped_query = escaped_query,
        status = escape_html(&status),
        body = body,
    )
}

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

#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_render_search_html(
    query: *const c_char,
    provider_html: *const c_char,
) -> *mut c_char {
    if query.is_null() || provider_html.is_null() {
        return std::ptr::null_mut();
    }
    let query = unsafe { CStr::from_ptr(query) }.to_string_lossy();
    let provider_html = unsafe { CStr::from_ptr(provider_html) }.to_string_lossy();
    match CString::new(render_search_html(&query, &provider_html)) {
        Ok(output) => output.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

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
        provider_html: JString,
    ) -> jstring {
        let query: String = match env.get_string(&query) {
            Ok(value) => value.into(),
            Err(_) => return std::ptr::null_mut(),
        };
        let provider_html: String = match env.get_string(&provider_html) {
            Ok(value) => value.into(),
            Err(_) => return std::ptr::null_mut(),
        };
        match env.new_string(render_search_html(&query, &provider_html)) {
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
    fn ordinary_text_uses_lindens_qsearch_route() {
        assert_eq!(
            resolve_input("linden browser"),
            "https://example.org/search?q=linden+browser"
        );
    }

    #[test]
    fn hola_opens_qsearch_instead_of_a_third_party_search_page() {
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
    fn provider_links_are_unwrapped_and_snippets_are_extracted() {
        let fixture = r#"
          <div class="result">
            <h2><a rel="nofollow" class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fhola&amp;rut=abc">Hola <b>mundo</b></a></h2>
            <a class="result__snippet">Una página de <b>ejemplo</b> para probar QSearch.</a>
          </div>"#;
        let results = parse_search_results(fixture, 8);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].url, "https://example.org/hola");
        assert_eq!(results[0].title, "Hola mundo");
        assert_eq!(results[0].snippet, "Una página de ejemplo para probar QSearch.");
    }

    #[test]
    fn qsearch_page_uses_linden_branding_and_escapes_query_text() {
        let html = render_search_html("<script>alert(1)</script>", "");
        assert!(html.contains("QSearch | Linden"));
        assert!(html.contains("LINDEN"));
        assert!(html.contains("&lt;script&gt;"));
        assert!(!html.contains("<script>alert(1)</script>"));
    }
}
