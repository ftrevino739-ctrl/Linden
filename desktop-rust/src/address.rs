use std::path::Path;
use url::Url;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AddressAction {
    Navigate(String),
    Search(String),
}

pub fn search_url(query: &str, template: &str) -> String {
    let encoded_query = query
        .trim()
        .bytes()
        .map(|byte| {
            if byte.is_ascii_alphanumeric() || b"-_.~".contains(&byte) {
                (byte as char).to_string()
            } else {
                format!("%{byte:02X}")
            }
        })
        .collect::<String>();

    template.replace("{query}", &encoded_query)
}

pub fn resolve_input(input: &str, template: &str) -> AddressAction {
    let value = input.trim();

    if value.is_empty() {
        return AddressAction::Navigate("about:home".into());
    }

    if value.starts_with("about:") || value.starts_with("file:") {
        return AddressAction::Navigate(value.into());
    }

    // File associations on Windows pass a native path; Linux and macOS may
    // pass a file:// URL. Accept only paths that already exist on disk.
    let local_file = Path::new(value);
    if local_file.is_file()
        && let Ok(url) = Url::from_file_path(local_file)
    {
        return AddressAction::Navigate(url.to_string());
    }

    if let Ok(url) = Url::parse(value)
        && matches!(url.scheme(), "http" | "https")
        && url.host_str().is_some()
    {
        return AddressAction::Navigate(url.to_string());
    }

    let candidate = format!("https://{value}");
    if let Ok(url) = Url::parse(&candidate)
        && !value.chars().any(char::is_whitespace)
        && url.host_str().is_some()
        && is_navigable_host(&url, value)
    {
        let target = if is_loopback(url.host_str()) {
            format!("http://{value}")
        } else {
            url.to_string()
        };
        if let Ok(target_url) = Url::parse(&target)
            && target_url.host_str().is_some()
        {
            return AddressAction::Navigate(target_url.to_string());
        }
    }

    AddressAction::Search(search_url(value, template))
}

fn is_navigable_host(url: &Url, raw: &str) -> bool {
    is_loopback(url.host_str()) || raw.contains('.') || raw.contains(':')
}

fn is_loopback(host: Option<&str>) -> bool {
    matches!(host, Some("localhost" | "127.0.0.1" | "::1" | "[::1]"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_gecko_search_routes_text_to_linden_pages() {
        let settings = crate::settings::BrowserSettings::default();
        assert_eq!(
            resolve_input("Linden browser", &settings.search_template),
            AddressAction::Search(
                "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/?q=Linden%20browser".into()
            )
        );
    }

    #[test]
    fn domain_input_opens_a_secure_url() {
        assert_eq!(
            resolve_input("example.com", "https://search.invalid/?q={query}"),
            AddressAction::Navigate("https://example.com/".into())
        );
    }

    #[test]
    fn free_text_uses_the_search_template() {
        assert_eq!(
            resolve_input("linden browser", "https://search.invalid/?q={query}"),
            AddressAction::Search("https://search.invalid/?q=linden%20browser".into())
        );
    }

    #[test]
    fn explicit_search_encodes_domain_like_queries() {
        assert_eq!(
            search_url("example.com", "https://search.invalid/?q={query}"),
            "https://search.invalid/?q=example.com"
        );
    }

    #[test]
    fn search_query_special_characters_are_encoded() {
        assert_eq!(
            search_url("cats & dogs", "https://search.invalid/?q={query}"),
            "https://search.invalid/?q=cats%20%26%20dogs"
        );
    }

    #[test]
    fn existing_html_file_paths_open_as_file_urls() {
        let directory = tempfile::tempdir().unwrap();
        let page = directory.path().join("local page.html");
        std::fs::write(&page, "<h1>Linden</h1>").unwrap();
        let input = page.to_str().unwrap();

        let expected = Url::from_file_path(&page).unwrap().to_string();
        assert_eq!(
            resolve_input(input, "https://search.invalid/?q={query}"),
            AddressAction::Navigate(expected)
        );
    }

    #[test]
    fn single_words_stay_searches_and_domains_navigate() {
        let template = "https://search.invalid/?q={query}";
        assert_eq!(
            resolve_input("youtube", template),
            AddressAction::Search("https://search.invalid/?q=youtube".into())
        );
        assert_eq!(
            resolve_input("perro", template),
            AddressAction::Search("https://search.invalid/?q=perro".into())
        );
        assert_eq!(
            resolve_input("youtube.com", template),
            AddressAction::Navigate("https://youtube.com/".into())
        );
        assert_eq!(
            resolve_input("www.wikipedia.org", template),
            AddressAction::Navigate("https://www.wikipedia.org/".into())
        );
        assert_eq!(
            resolve_input("https://github.com", template),
            AddressAction::Navigate("https://github.com/".into())
        );
        assert_eq!(
            resolve_input("127.0.0.1:8080", template),
            AddressAction::Navigate("http://127.0.0.1:8080/".into())
        );
        assert_eq!(
            resolve_input("mejores navegadores para Linux", template),
            AddressAction::Search(
                "https://search.invalid/?q=mejores%20navegadores%20para%20Linux".into()
            )
        );
    }

    #[test]
    fn local_port_opens_as_a_local_url() {
        assert_eq!(
            resolve_input("localhost:3000", "https://search.invalid/?q={query}"),
            AddressAction::Navigate("http://localhost:3000/".into())
        );
    }

    #[test]
    fn empty_input_opens_the_home_page() {
        assert_eq!(
            resolve_input(" ", "https://search.invalid/?q={query}"),
            AddressAction::Navigate("about:home".into())
        );
    }
}
