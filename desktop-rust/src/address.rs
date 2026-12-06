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

    if let Ok(url) = Url::parse(value) {
        if matches!(url.scheme(), "http" | "https") && url.host_str().is_some() {
            return AddressAction::Navigate(url.to_string());
        }
    }

    let candidate = format!("https://{value}");
    if let Ok(url) = Url::parse(&candidate) {
        if value.contains('.') && !value.chars().any(char::is_whitespace) && url.host_str().is_some()
        {
            return AddressAction::Navigate(url.to_string());
        }
    }

    AddressAction::Search(search_url(value, template))
}

#[cfg(test)]
mod tests {
    use super::*;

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
    fn empty_input_opens_the_home_page() {
        assert_eq!(
            resolve_input(" ", "https://search.invalid/?q={query}"),
            AddressAction::Navigate("about:home".into())
        );
    }
}
