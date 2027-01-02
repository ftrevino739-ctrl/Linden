use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct BrowserSettings {
    pub search_template: String,
    pub homepage: String,
    pub restore_session: bool,
    pub theme: String,
    pub hardware_acceleration: bool,
    pub developer_tools: bool,
    pub tracking_protection: String,
}

impl Default for BrowserSettings {
    fn default() -> Self {
        Self {
            search_template: "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/?q={query}".into(),
            homepage: "https://ftrevino739-ctrl.github.io/Linden/web-demo/".into(),
            restore_session: true,
            theme: "graphite".into(),
            hardware_acceleration: true,
            developer_tools: false,
            tracking_protection: "strict".into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_open_linden_pages_and_first_party_search() {
        let settings = BrowserSettings::default();

        assert_eq!(settings.theme, "graphite");
        assert_eq!(
            settings.search_template,
            "https://ftrevino739-ctrl.github.io/Linden/web-demo/search/?q={query}"
        );
        assert_eq!(
            settings.homepage,
            "https://ftrevino739-ctrl.github.io/Linden/web-demo/"
        );
        assert!(settings.restore_session);
        assert!(settings.hardware_acceleration);
        assert_eq!(settings.tracking_protection, "strict");
    }

    #[test]
    fn missing_settings_fields_use_current_defaults() {
        let settings: BrowserSettings =
            serde_json::from_str(r#"{"homepage":"https://example.test/"}"#).unwrap();

        assert_eq!(settings.homepage, "https://example.test/");
        assert_eq!(
            settings.search_template,
            BrowserSettings::default().search_template
        );
        assert_eq!(settings.theme, "graphite");
        assert!(settings.hardware_acceleration);
    }

    #[test]
    fn unknown_legacy_settings_fields_are_ignored() {
        let settings: BrowserSettings = serde_json::from_str(
            r#"{"obsolete_sidebar":true,"obsolete_provider":"legacy","old_bookmarks_setting":false}"#,
        )
        .unwrap();

        assert_eq!(
            settings.homepage,
            "https://ftrevino739-ctrl.github.io/Linden/web-demo/"
        );
        assert_eq!(
            settings.search_template,
            BrowserSettings::default().search_template
        );
    }
}
