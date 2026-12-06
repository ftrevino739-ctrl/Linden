pub mod address;
pub mod settings;
pub mod storage;

use std::{
    env, fs,
    path::{Path, PathBuf},
    process::{Command, ExitCode},
};

use address::{resolve_input, search_url, AddressAction};
use settings::BrowserSettings;

const HELP_TEXT: &str = "Linden

Uso:
  linden [URL o búsqueda]
  linden --open URL
  linden --search TEXTO
  linden --print-config
  linden --version
  linden --help

Linden inicia Firefox con un perfil separado. Firefox/Gecko debe estar instalado.
";

#[derive(Debug, PartialEq, Eq)]
enum CliAction {
    Help,
    Version,
    PrintConfig,
    Open(String),
}

fn firefox_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();

    if cfg!(target_os = "windows") {
        for root in [
            env::var_os("PROGRAMFILES"),
            env::var_os("PROGRAMFILES(X86)"),
            env::var_os("LOCALAPPDATA"),
        ]
        .into_iter()
        .flatten()
        {
            let base = PathBuf::from(root);
            candidates.push(base.join("Mozilla Firefox/firefox.exe"));
            candidates.push(base.join("Programs/Firefox/firefox.exe"));
        }
    } else if cfg!(target_os = "macos") {
        candidates.push(PathBuf::from(
            "/Applications/Firefox.app/Contents/MacOS/firefox",
        ));
        if let Some(home) = env::var_os("HOME") {
            candidates.push(
                PathBuf::from(home).join("Applications/Firefox.app/Contents/MacOS/firefox"),
            );
        }
    } else {
        candidates.extend(
            ["/usr/bin/firefox", "/usr/bin/firefox-esr", "/snap/bin/firefox"]
                .map(PathBuf::from),
        );
    }

    candidates
}

fn firefox_from_path() -> Option<PathBuf> {
    let executable = if cfg!(target_os = "windows") {
        "firefox.exe"
    } else {
        "firefox"
    };
    let search_path = env::var_os("PATH")?;

    env::split_paths(&search_path)
        .map(|directory| directory.join(executable))
        .find(|candidate| candidate.is_file())
}

fn locate_firefox() -> Option<PathBuf> {
    if let Some(path) = env::var_os("LINDEN_FIREFOX_BIN") {
        let candidate = PathBuf::from(path);
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    firefox_candidates()
        .into_iter()
        .chain(firefox_from_path())
        .find(|candidate| candidate.is_file())
}

fn profile_dir() -> Result<PathBuf, String> {
    let profile = storage::data_dir()
        .map_err(|error| error.to_string())?
        .join("GeckoProfile");
    fs::create_dir_all(&profile).map_err(|error| error.to_string())?;
    Ok(profile)
}

fn write_profile(profile: &Path, settings: &BrowserSettings) -> Result<(), String> {
    let homepage =
        serde_json::to_string(&settings.homepage).map_err(|error| error.to_string())?;
    let tracking_protection = serde_json::to_string(&settings.tracking_protection)
        .map_err(|error| error.to_string())?;

    let preferences = format!(
        r#"// Linden profile defaults
user_pref("browser.startup.homepage", {homepage});
user_pref("browser.newtabpage.enabled", true);
user_pref("browser.urlbar.suggest.searches", true);
user_pref("browser.urlbar.suggest.bookmark", true);
user_pref("browser.urlbar.suggest.history", true);
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.sessionstore.resume_session_once", {});
user_pref("browser.toolbars.bookmarks.visibility", "{}");
user_pref("devtools.chrome.enabled", {});
user_pref("devtools.debugger.remote-enabled", {});
user_pref("browser.contentblocking.category", {tracking_protection});
"#,
        settings.restore_session,
        if settings.show_bookmarks_bar {
            "always"
        } else {
            "never"
        },
        settings.developer_tools,
        settings.developer_tools,
    );

    fs::write(profile.join("user.js"), preferences).map_err(|error| error.to_string())?;

    let chrome_directory = profile.join("chrome");
    fs::create_dir_all(&chrome_directory).map_err(|error| error.to_string())?;
    fs::write(
        chrome_directory.join("userChrome.css"),
        include_str!("../assets/userChrome.css"),
    )
    .map_err(|error| error.to_string())?;

    Ok(())
}

fn parse_arguments(
    arguments: &[String],
    settings: &BrowserSettings,
) -> Result<CliAction, String> {
    let Some(first_argument) = arguments.first().map(String::as_str) else {
        return Ok(CliAction::Open(settings.homepage.clone()));
    };

    match first_argument {
        "--help" | "-h" => Ok(CliAction::Help),
        "--version" | "-V" => Ok(CliAction::Version),
        "--print-config" if arguments.len() == 1 => Ok(CliAction::PrintConfig),
        "--print-config" => Err("No se esperan argumentos después de --print-config.".into()),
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
        argument if argument.starts_with('-') => {
            Err(format!("Opción no reconocida: {argument}. Ejecuta linden --help."))
        }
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

    if settings.search_template.is_empty() {
        settings = BrowserSettings::default();
    }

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

    let CliAction::Open(target) = action else {
        return ExitCode::FAILURE;
    };

    let firefox = match locate_firefox() {
        Some(path) => path,
        None => {
            eprintln!(
                "Linden necesita Mozilla Firefox/Gecko. Instala Firefox o define LINDEN_FIREFOX_BIN."
            );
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

    match Command::new(firefox)
        .arg("-no-remote")
        .arg("-profile")
        .arg(profile)
        .arg(target)
        .status()
    {
        Ok(status) if status.success() => ExitCode::SUCCESS,
        Ok(status) => {
            eprintln!("Gecko terminó con {status}");
            ExitCode::FAILURE
        }
        Err(error) => {
            eprintln!("No se pudo iniciar Gecko: {error}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn test_settings() -> BrowserSettings {
        BrowserSettings {
            search_template: "https://search.example/?q={query}".into(),
            homepage: "about:home".into(),
            ..BrowserSettings::default()
        }
    }

    #[test]
    fn no_arguments_open_the_configured_homepage() {
        assert_eq!(
            parse_arguments(&[], &test_settings()),
            Ok(CliAction::Open("about:home".into()))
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
            Ok(CliAction::Open("https://search.example/?q=example.com".into()))
        );
    }

    #[test]
    fn open_requires_one_nonempty_target() {
        assert!(parse_arguments(&["--open".into()], &test_settings()).is_err());
        assert!(parse_arguments(
            &["--open".into(), " ".into()],
            &test_settings()
        )
        .is_err());
    }

    #[test]
    fn unknown_options_are_rejected() {
        assert!(parse_arguments(&["--unknown".into()], &test_settings()).is_err());
    }

    #[test]
    fn profile_settings_are_written_as_escaped_javascript_strings() {
        let directory = tempdir().unwrap();
        let mut settings = test_settings();
        settings.homepage = r#"https://example.test/"); user_pref("browser.startup.homepage", "about:config");//"#.into();

        write_profile(directory.path(), &settings).unwrap();

        let preferences = fs::read_to_string(directory.path().join("user.js")).unwrap();
        assert!(preferences.contains(
            r#"user_pref(\"browser.startup.homepage\", \"about:config\")"#
        ));
        assert!(!preferences.contains(
            r#"user_pref("browser.startup.homepage", "about:config")"#
        ));
    }
}
