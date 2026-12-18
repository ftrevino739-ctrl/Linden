use crate::{settings::BrowserSettings, storage};
use std::{
    env,
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GeckoRuntime {
    executable: PathBuf,
}

impl GeckoRuntime {
    pub fn locate() -> Result<Self, String> {
        if let Some(path) = env::var_os("LINDEN_GECKO_BIN") {
            let executable = PathBuf::from(path);
            if !executable.is_file() {
                return Err(format!(
                    "LINDEN_GECKO_BIN apunta a un archivo que no existe: {}",
                    executable.display()
                ));
            }
            if !is_linden_gecko_executable(&executable) {
                return Err(format!(
                    "LINDEN_GECKO_BIN debe apuntar al ejecutable Gecko de Linden ({}): {}",
                    gecko_names().join(" o "),
                    executable.display()
                ));
            }
            return Ok(Self { executable });
        }

        if let Some(directory) = env::var_os("LINDEN_GECKO_DIR") {
            let directory = PathBuf::from(directory);
            if let Some(executable) =
                first_existing(gecko_names().iter().map(|name| directory.join(*name)))
            {
                return Ok(Self { executable });
            }
            return Err(format!(
                "LINDEN_GECKO_DIR no contiene un ejecutable Gecko de Linden: {}",
                directory.display()
            ));
        }

        let bundled = bundled_candidates();
        if let Some(executable) = first_existing(bundled) {
            return Ok(Self { executable });
        }

        Err(
            "No se encontró el motor Gecko incluido en Linden. Reinstala el paquete completo; no se abrirá un navegador externo."
                .into(),
        )
    }

    pub fn executable(&self) -> &Path {
        &self.executable
    }

    /// Starts Gecko as a detached application process. OS protocol handlers and
    /// desktop launchers must return as soon as the browser has started, not when
    /// the user closes the browser window.
    pub fn open(&self, profile: &Path, target: &str) -> Result<(), String> {
        let _ = install_new_tab_override(&self.executable);
        Command::new(&self.executable)
            .args(launch_arguments(profile, target))
            .env("MOZ_APP_REMOTINGNAME", "linden")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map(|_| ())
            .map_err(|error| {
                format!(
                    "No se pudo iniciar Gecko desde {}: {error}",
                    self.executable.display()
                )
            })
    }
}

const NEW_TAB_AUTOCONFIG: &str = concat!(
    "pref(\"general.config.filename\", \"linden.cfg\");\n",
    "pref(\"general.config.obscure_value\", 0);\n",
    "pref(\"general.config.sandbox_enabled\", false);\n"
);

const NEW_TAB_CONFIG: &str = concat!(
    "// Linden new-tab override. Runs inside the packaged Gecko browser.\n",
    "pref(\"browser.newtabpage.enabled\", true);\n",
    "pref(\"browser.startup.homepage\", \"https://ftrevino739-ctrl.github.io/Linden/\");\n",
    "try {\n",
    "  const { AboutNewTab } = ChromeUtils.importESModule(\"resource:///modules/AboutNewTab.sys.mjs\");\n",
    "  AboutNewTab.newTabURL = \"https://ftrevino739-ctrl.github.io/Linden/\";\n",
    "} catch (error) {}\n"
);

fn application_directory(executable: &Path) -> PathBuf {
    let Some(parent) = executable.parent() else {
        return PathBuf::from(".");
    };
    let resources = parent.join("../Resources");
    if resources.join("application.ini").is_file() {
        return resources;
    }
    parent.to_path_buf()
}

pub fn install_new_tab_override(executable: &Path) -> Result<(), String> {
    let directory = application_directory(executable);
    let preference_directory = directory.join("defaults").join("pref");
    fs::create_dir_all(&preference_directory).map_err(|error| error.to_string())?;
    fs::write(
        preference_directory.join("autoconfig.js"),
        NEW_TAB_AUTOCONFIG,
    )
    .map_err(|error| error.to_string())?;
    fs::write(directory.join("linden.cfg"), NEW_TAB_CONFIG).map_err(|error| error.to_string())?;
    Ok(())
}

pub fn profile_dir() -> Result<PathBuf, String> {
    let profile = storage::data_dir()
        .map_err(|error| error.to_string())?
        .join("GeckoProfile");
    storage::ensure_private_dir(&profile).map_err(|error| error.to_string())?;
    Ok(profile)
}

pub fn write_profile(profile: &Path, settings: &BrowserSettings) -> Result<(), String> {
    let homepage = serde_json::to_string(&settings.homepage).map_err(|error| error.to_string())?;
    let tracking_protection =
        serde_json::to_string(&settings.tracking_protection).map_err(|error| error.to_string())?;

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
user_pref("browser.toolbars.bookmarks.visibility", "always");
user_pref("browser.tabs.inTitlebar", 0);
user_pref("browser.tabs.loadBookmarksInTabs", true);
user_pref("browser.tabs.insertAfterCurrent", true);
user_pref("browser.tabs.closeWindowWithLastTab", false);
user_pref("devtools.chrome.enabled", {});
user_pref("devtools.debugger.remote-enabled", {});
user_pref("browser.contentblocking.category", {tracking_protection});
user_pref("browser.link.open_newwindow", 3);
user_pref("browser.link.open_newwindow.restriction", 0);
user_pref("browser.link.open_newwindow.override.external", 3);
user_pref("network.protocol-handler.external.http", false);
user_pref("network.protocol-handler.external.https", false);
user_pref("network.protocol-handler.external.mailto", true);
"#,
        settings.restore_session, settings.developer_tools, settings.developer_tools,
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

fn launch_arguments(profile: &Path, target: &str) -> [OsString; 4] {
    [
        OsString::from("-no-remote"),
        OsString::from("-profile"),
        profile.as_os_str().to_os_string(),
        OsString::from(target),
    ]
}

fn is_linden_gecko_executable(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| {
            gecko_names()
                .iter()
                .any(|expected| name.eq_ignore_ascii_case(expected))
        })
}

fn gecko_names() -> &'static [&'static str] {
    if cfg!(target_os = "windows") {
        &["linden.exe"]
    } else {
        &["linden"]
    }
}

fn first_existing(candidates: impl IntoIterator<Item = PathBuf>) -> Option<PathBuf> {
    candidates.into_iter().find(|candidate| candidate.is_file())
}

fn bundled_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    let Ok(executable) = env::current_exe() else {
        return candidates;
    };
    let Some(application_directory) = executable.parent() else {
        return candidates;
    };

    for &name in gecko_names() {
        candidates.push(application_directory.join("gecko").join(name));
        candidates.push(application_directory.join("Gecko").join(name));
        candidates.push(
            application_directory
                .join("resources")
                .join("gecko")
                .join(name),
        );
    }

    if cfg!(target_os = "macos") {
        // Linden.app/Contents/MacOS/linden -> Contents/Resources/Gecko/linden
        if let Some(contents_directory) = application_directory.parent() {
            let gecko_directory = contents_directory.join("Resources/Gecko");
            // The source-built macOS Linden.app Contents tree is staged in Resources/Gecko.
            candidates.push(gecko_directory.join("MacOS/linden"));
            candidates.push(gecko_directory.join("Linden.app/Contents/MacOS/linden"));
        }
    } else if cfg!(target_os = "linux") {
        // Portable installation: ~/.local/share/linden/gecko/<binary>.
        if let Ok(data_directory) = storage::data_dir() {
            for &name in gecko_names() {
                candidates.push(data_directory.join("gecko").join(name));
            }
        }
        // /usr/bin/linden -> /usr/lib/linden/gecko/<binary>.
        for &name in gecko_names() {
            candidates.push(application_directory.join("../lib/linden/gecko").join(name));
            candidates.push(
                application_directory
                    .join("../lib64/linden/gecko")
                    .join(name),
            );
            candidates.push(
                application_directory
                    .join("../share/linden/gecko")
                    .join(name),
            );
        }
    }

    candidates
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn runtime_search_uses_the_first_existing_linden_candidate() {
        let directory = tempdir().unwrap();
        let missing = directory.path().join("missing-gecko");
        let existing = directory.path().join("linden");
        fs::write(&existing, b"test executable").unwrap();

        assert_eq!(first_existing([missing, existing.clone()]), Some(existing));
    }

    #[test]
    fn explicit_runtime_override_rejects_firefox_named_binaries() {
        let directory = tempdir().unwrap();
        let linden_name = if cfg!(target_os = "windows") {
            "linden.exe"
        } else {
            "linden"
        };
        let stock_name = format!(
            "{}{}",
            ["fire", "fox"].concat(),
            if cfg!(target_os = "windows") {
                ".exe"
            } else {
                ""
            }
        );
        let linden = directory.path().join(linden_name);
        let stock = directory.path().join(stock_name);
        fs::write(&linden, b"test executable").unwrap();
        fs::write(&stock, b"test executable").unwrap();

        assert!(is_linden_gecko_executable(&linden));
        assert!(!is_linden_gecko_executable(&stock));
    }

    #[test]
    fn runtime_allow_list_uses_only_linden_named_gecko() {
        assert!(
            gecko_names()
                .iter()
                .all(|name| !name.to_ascii_lowercase().contains("firefox"))
        );
        assert!(gecko_names().iter().any(|name| name.starts_with("linden")));
    }

    #[test]
    fn launch_arguments_keep_paths_with_spaces_as_single_arguments() {
        let profile = Path::new("/home/test user/.local/share/linden/GeckoProfile");
        let arguments = launch_arguments(profile, "https://example.org/a path?q=hello world");

        assert_eq!(arguments[0], "-no-remote");
        assert_eq!(arguments[1], "-profile");
        assert_eq!(arguments[2], profile.as_os_str());
        assert_eq!(arguments[3], "https://example.org/a path?q=hello world");
        assert_eq!(arguments.len(), 4);
    }

    #[test]
    fn profile_preferences_escape_user_supplied_strings() {
        let directory = tempdir().unwrap();
        let settings = BrowserSettings {
            homepage: r#"https://example.test/"); user_pref("browser.startup.homepage", "about:config");//"#
                .into(),
            ..BrowserSettings::default()
        };

        write_profile(directory.path(), &settings).unwrap();

        let preferences = fs::read_to_string(directory.path().join("user.js")).unwrap();
        assert!(
            preferences.contains(r#"user_pref(\"browser.startup.homepage\", \"about:config\")"#)
        );
        assert!(!preferences.contains(r#"user_pref("browser.startup.homepage", "about:config")"#));
    }

    #[test]
    fn profile_setup_creates_the_chrome_stylesheet_directory() {
        let directory = tempdir().unwrap();

        write_profile(directory.path(), &BrowserSettings::default()).unwrap();

        assert!(directory.path().join("user.js").is_file());
        assert!(directory.path().join("chrome/userChrome.css").is_file());
        let preferences = fs::read_to_string(directory.path().join("user.js")).unwrap();
        assert!(
            preferences
                .contains(r#"user_pref("browser.toolbars.bookmarks.visibility", "always");"#)
        );
        assert!(preferences.contains(r#"user_pref("browser.tabs.inTitlebar", 0);"#));
        assert!(preferences.contains(r#"user_pref("browser.newtabpage.enabled", true);"#));
        assert!(preferences.contains(r#"user_pref("browser.startup.homepage", "https://ftrevino739-ctrl.github.io/Linden/");"#));
    }

    #[test]
    fn packaged_gecko_receives_a_linden_new_tab_url_without_disabling_signatures() {
        let directory = tempdir().unwrap();
        let executable = directory.path().join("linden");
        fs::write(&executable, "").unwrap();
        fs::write(directory.path().join("application.ini"), "").unwrap();

        install_new_tab_override(&executable).unwrap();

        let config = fs::read_to_string(directory.path().join("linden.cfg")).unwrap();
        let autoconfig =
            fs::read_to_string(directory.path().join("defaults/pref/autoconfig.js")).unwrap();
        assert!(
            config
                .contains("AboutNewTab.newTabURL = \"https://ftrevino739-ctrl.github.io/Linden/\"")
        );
        assert!(autoconfig.contains("general.config.sandbox_enabled"));
        assert!(!config.contains("xpinstall.signatures.required"));
        assert!(!autoconfig.contains("xpinstall.signatures.required"));
    }
}
