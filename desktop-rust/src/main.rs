pub mod address;
pub mod gecko;
pub mod search;
pub mod settings;
pub mod storage;

use std::{env, process::ExitCode};

use address::{AddressAction, resolve_input, search_url};
use gecko::{GeckoRuntime, profile_dir, write_profile};
use settings::BrowserSettings;

const HELP_TEXT: &str = "Linden

Uso:
  linden [URL o búsqueda]
  linden --open URL
  linden --search TEXTO
  linden --print-config
  linden --print-gecko
  linden --version
  linden --help

Linden inicia el motor Gecko incluido en su paquete, con un perfil propio. Las búsquedas usan Linden Search en GitHub Pages; no necesita un servidor localhost ni abre una instalación externa de Firefox.
";

#[derive(Debug, PartialEq, Eq)]
enum CliAction {
    Help,
    Version,
    PrintConfig,
    PrintGecko,
    Open(String),
}

fn parse_arguments(arguments: &[String], settings: &BrowserSettings) -> Result<CliAction, String> {
    let Some(first_argument) = arguments.first().map(String::as_str) else {
        return Ok(CliAction::Open(settings.homepage.clone()));
    };

    match first_argument {
        "--help" | "-h" => Ok(CliAction::Help),
        "--version" | "-V" => Ok(CliAction::Version),
        "--print-config" if arguments.len() == 1 => Ok(CliAction::PrintConfig),
        "--print-config" => Err("No se esperan argumentos después de --print-config.".into()),
        "--print-gecko" if arguments.len() == 1 => Ok(CliAction::PrintGecko),
        "--print-gecko" => Err("No se esperan argumentos después de --print-gecko.".into()),
        "--search" => {
            let query = arguments
                .iter()
                .skip(1)
                .map(String::as_str)
                .collect::<Vec<_>>()
                .join(" ");

            if query.trim().is_empty() {
                return Err("Falta el texto después de --search.".into());
            }

            let target = search_url(&query, &settings.search_template);
            Ok(CliAction::Open(target))
        }
        "--open" => {
            if arguments.len() != 2 || arguments[1].trim().is_empty() {
                return Err("Indica una URL después de --open.".into());
            }

            let target = match resolve_input(&arguments[1], &settings.search_template) {
                AddressAction::Navigate(url) | AddressAction::Search(url) => url,
            };
            Ok(CliAction::Open(target))
        }
        argument if argument.starts_with('-') => Err(format!(
            "Opción no reconocida: {argument}. Ejecuta linden --help."
        )),
        _ => {
            let input = arguments
                .iter()
                .map(String::as_str)
                .collect::<Vec<_>>()
                .join(" ");
            let target = match resolve_input(&input, &settings.search_template) {
                AddressAction::Navigate(url) | AddressAction::Search(url) => url,
            };
            Ok(CliAction::Open(target))
        }
    }
}

fn migrate_settings(settings: &mut BrowserSettings) {
    let defaults = BrowserSettings::default();
    if settings.search_template.is_empty()
        || settings.search_template == "http://127.0.0.1:8787/search?q={query}"
        || settings.search_template == "https://ftrevino739-ctrl.github.io/Linden/?q={query}"
        || settings.search_template == "https://ftrevino739-ctrl.github.io/Linden/search?q={query}"
        || settings.search_template == "https://ftrevino739-ctrl.github.io/Linden/search/?q={query}"
    {
        settings.search_template = defaults.search_template.clone();
    }
    if settings.homepage == "about:home"
        || settings.homepage == "about:newtab"
        || settings.homepage == "http://127.0.0.1:8787/search"
        || settings.homepage == "https://ftrevino739-ctrl.github.io/Linden/"
    {
        settings.homepage = defaults.homepage;
    }
}

fn main() -> ExitCode {
    let arguments = env::args().skip(1).collect::<Vec<_>>();

    if matches!(arguments.first().map(String::as_str), Some("--help" | "-h")) {
        print!("{HELP_TEXT}");
        return ExitCode::SUCCESS;
    }
    if matches!(
        arguments.first().map(String::as_str),
        Some("--version" | "-V")
    ) {
        println!("Linden {}", env!("CARGO_PKG_VERSION"));
        return ExitCode::SUCCESS;
    }

    let data_directory = match storage::data_dir() {
        Ok(path) => path,
        Err(error) => {
            eprintln!("Directorio de Linden: {error}");
            return ExitCode::FAILURE;
        }
    };

    let settings_path = data_directory.join("settings.json");
    let mut settings: BrowserSettings = match storage::load(&settings_path) {
        Ok(Some(settings)) => settings,
        Ok(None) => BrowserSettings::default(),
        Err(error) => {
            eprintln!(
                "No se pudo leer settings.json; no se sobrescribió para proteger tus datos: {error}"
            );
            return ExitCode::FAILURE;
        }
    };

    migrate_settings(&mut settings);

    let action = match parse_arguments(&arguments, &settings) {
        Ok(action) => action,
        Err(error) => {
            eprintln!("{error}");
            return ExitCode::FAILURE;
        }
    };

    if action == CliAction::Help {
        print!("{HELP_TEXT}");
        return ExitCode::SUCCESS;
    }
    if action == CliAction::Version {
        println!("Linden {}", env!("CARGO_PKG_VERSION"));
        return ExitCode::SUCCESS;
    }
    if let Err(error) = storage::save(&settings_path, &settings) {
        eprintln!("Configuración: {error}");
        return ExitCode::FAILURE;
    }

    if action == CliAction::PrintConfig {
        println!(
            "{}",
            serde_json::to_string_pretty(&settings).unwrap_or_default()
        );
        return ExitCode::SUCCESS;
    }
    if action == CliAction::PrintGecko {
        return match GeckoRuntime::locate() {
            Ok(runtime) => {
                println!("{}", runtime.executable().display());
                ExitCode::SUCCESS
            }
            Err(error) => {
                eprintln!("{error}");
                ExitCode::FAILURE
            }
        };
    }

    let CliAction::Open(target) = action else {
        return ExitCode::FAILURE;
    };

    let runtime = match GeckoRuntime::locate() {
        Ok(runtime) => runtime,
        Err(error) => {
            eprintln!("{error}");
            return ExitCode::FAILURE;
        }
    };

    let profile = match profile_dir() {
        Ok(path) => path,
        Err(error) => {
            eprintln!("Perfil de Linden: {error}");
            return ExitCode::FAILURE;
        }
    };

    if let Err(error) = write_profile(&profile, &settings) {
        eprintln!("Configuración de Gecko: {error}");
        return ExitCode::FAILURE;
    }

    match runtime.open(&profile, &target) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_settings() -> BrowserSettings {
        BrowserSettings {
            search_template: "https://search.example/?q={query}".into(),
            homepage: "https://ftrevino739-ctrl.github.io/Linden/web-demo/".into(),
            ..BrowserSettings::default()
        }
    }

    #[test]
    fn migrates_legacy_gecko_newtab_to_linden_pages_homepage() {
        let mut settings = BrowserSettings {
            homepage: "about:newtab".into(),
            search_template: "https://ftrevino739-ctrl.github.io/Linden/search?q={query}".into(),
            ..BrowserSettings::default()
        };

        migrate_settings(&mut settings);

        assert_eq!(
            settings.homepage,
            "https://ftrevino739-ctrl.github.io/Linden/web-demo/"
        );
        assert_eq!(
            settings.search_template,
            "https://ftrevino739-ctrl.github.io/Linden/search/?q={query}"
        );
    }

    #[test]
    fn preserves_custom_homepages_during_migration() {
        let mut settings = BrowserSettings {
            homepage: "https://example.test/my-home".into(),
            search_template: "https://search.example.test/?q={query}".into(),
            ..BrowserSettings::default()
        };

        migrate_settings(&mut settings);

        assert_eq!(settings.homepage, "https://example.test/my-home");
        assert_eq!(
            settings.search_template,
            "https://search.example.test/?q={query}"
        );
    }

    #[test]
    fn no_arguments_open_the_configured_homepage() {
        assert_eq!(
            parse_arguments(&[], &test_settings()),
            Ok(CliAction::Open(
                "https://ftrevino739-ctrl.github.io/Linden/web-demo/".into()
            ))
        );
    }

    #[test]
    fn help_and_version_do_not_require_firefox() {
        assert_eq!(
            parse_arguments(&["--help".into()], &test_settings()),
            Ok(CliAction::Help)
        );
        assert_eq!(
            parse_arguments(&["--version".into()], &test_settings()),
            Ok(CliAction::Version)
        );
    }

    #[test]
    fn print_config_is_a_supported_command() {
        assert_eq!(
            parse_arguments(&["--print-config".into()], &test_settings()),
            Ok(CliAction::PrintConfig)
        );
    }

    #[test]
    fn print_gecko_is_a_supported_command() {
        assert_eq!(
            parse_arguments(&["--print-gecko".into()], &test_settings()),
            Ok(CliAction::PrintGecko)
        );
    }

    #[test]
    fn search_accepts_a_multiword_query() {
        assert_eq!(
            parse_arguments(
                &["--search".into(), "privacy".into(), "browser".into()],
                &test_settings()
            ),
            Ok(CliAction::Open(
                "https://search.example/?q=privacy%20browser".into()
            ))
        );
    }

    #[test]
    fn explicit_search_treats_domain_like_text_as_a_query() {
        assert_eq!(
            parse_arguments(&["--search".into(), "example.com".into()], &test_settings()),
            Ok(CliAction::Open(
                "https://search.example/?q=example.com".into()
            ))
        );
    }

    #[test]
    fn open_requires_one_nonempty_target() {
        assert!(parse_arguments(&["--open".into()], &test_settings()).is_err());
        assert!(parse_arguments(&["--open".into(), " ".into()], &test_settings()).is_err());
    }

    #[test]
    fn unknown_options_are_rejected() {
        assert!(parse_arguments(&["--unknown".into()], &test_settings()).is_err());
    }
}
