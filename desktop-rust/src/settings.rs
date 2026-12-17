use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct BrowserSettings {
    pub search_template: String,
    pub homepage: String,
    pub restore_session: bool,
    pub show_bookmarks_bar: bool,
    pub show_sidebar: bool,
    pub theme: String,
    pub default_provider: String,
    pub hardware_acceleration: bool,
    pub developer_tools: bool,
    pub tracking_protection: String,
}

impl Default for BrowserSettings {
    fn default() -> Self {
        Self {
            search_template: "https://ftrevino739-ctrl.github.io/Linden/web-demo/search?q={query}".into(),
            homepage: "https://ftrevino739-ctrl.github.io/Linden/".into(),
            restore_session: true,
            show_bookmarks_bar: true,
            show_sidebar: true,
            theme: "dark-glass".into(),
            default_provider: "chatgpt".into(),
            hardware_acceleration: true,
            developer_tools: false,
            tracking_protection: "strict".into(),
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AiProvider {
    Chatgpt,
    Claude,
    Gemini,
    Perplexity,
    Copilot,
}

impl AiProvider {
    pub fn homepage(self) -> &'static str {
        match self {
            Self::Chatgpt => "https://chatgpt.com/",
            Self::Claude => "https://claude.ai/",
            Self::Gemini => "https://gemini.google.com/",
            Self::Perplexity => "https://www.perplexity.ai/",
            Self::Copilot => "https://copilot.microsoft.com/",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_define_the_initial_browser_profile() {
        let settings = BrowserSettings::default();

        assert_eq!(settings.theme, "dark-glass");
        assert_eq!(
            settings.search_template,
            "https://ftrevino739-ctrl.github.io/Linden/web-demo/search?q={query}"
        );
        assert_eq!(
            settings.homepage,
            "https://ftrevino739-ctrl.github.io/Linden/"
        );
        assert!(settings.restore_session);
        assert!(settings.show_sidebar);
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
        assert_eq!(settings.theme, "dark-glass");
        assert!(settings.hardware_acceleration);
    }

    #[test]
    fn provider_homepages_match_the_selected_provider() {
        assert_eq!(AiProvider::Chatgpt.homepage(), "https://chatgpt.com/");
        assert_eq!(AiProvider::Claude.homepage(), "https://claude.ai/");
        assert_eq!(AiProvider::Gemini.homepage(), "https://gemini.google.com/");
        assert_eq!(
            AiProvider::Perplexity.homepage(),
            "https://www.perplexity.ai/"
        );
        assert_eq!(
            AiProvider::Copilot.homepage(),
            "https://copilot.microsoft.com/"
        );
    }
}
