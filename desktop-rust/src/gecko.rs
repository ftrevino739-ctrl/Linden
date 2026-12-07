use crate::{settings::BrowserSettings, storage};
use std::{
    env, fs,
    path::{Path, PathBuf},
    ffi::OsString,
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
            if executable.is_file() {
                return Ok(Self { executable });
            }
            return Err(format!(
                "LINDEN_GECKO_BIN apunta a un archivo que no existe: {}",
                executable.display()
            ));
        }

        if let Some(directory) = env::var_os("LINDEN_GECKO_DIR") {
            let directory = PathBuf::from(directory);
            if let Some(executable) = first_existing(gecko_names().iter().map(|name| directory.join(*name))) {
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

        if let Some(path) = env::var_os("LINDEN_FIREFOX_BIN") {
            let executable = PathBuf::from(path);
            if executable.is_file() {
                return Ok(Self { executable });
            }
            return Err(format!(
                "LINDEN_FIREFOX_BIN apunta a un archivo que no existe: {}",
                executable.display()
            ));
        }

        let system = system_candidates();
        if let Some(executable) = first_existing(system) {
            return Ok(Self { executable });
        }

        Err(
            "No se encontró el runtime Gecko de Linden ni una instalación compatible de Firefox. \
             Reinstala Linden para recuperar los archivos del runtime o define LINDEN_GECKO_BIN."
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
        Command::new(&self.executable)
            .args(launch_arguments(profile, target))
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

pub fn profile_dir() -> Result<PathBuf, String> {
    let profile = storage::data_dir()
        .map_err(|error| error.to_string())?
        .join("GeckoProfile");
    storage::ensure_private_dir(&profile).map_err(|error| error.to_string())?;
    Ok(profile)
}

pub fn write_profile(profile: &Path, settings: &BrowserSettings) -> Result<(), String> {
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

fn launch_arguments(profile: &Path, target: &str) -> [OsString; 4] {
    [
        OsString::from("-no-remote"),
        OsString::from("-profile"),
        profile.as_os_str().to_os_string(),
        OsString::from(target),
    ]
}

fn gecko_names() -> &'static [&'static str] {
    if cfg!(target_os = "windows") {
        &["linden.exe", "firefox.exe"]
    } else {
        &["linden", "firefox", "firefox-bin"]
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
        candidates.push(application_directory.join("resources").join("gecko").join(name));
    }

    if cfg!(target_os = "macos") {
        // Linden.app/Contents/MacOS/linden -> Contents/Resources/Gecko/linden
        if let Some(contents_directory) = application_directory.parent() {
            let gecko_directory = contents_directory.join("Resources/Gecko");
            for &name in gecko_names() {
                candidates.push(gecko_directory.join(name));
            }
            candidates.push(
                gecko_directory.join("Firefox.app/Contents/MacOS/firefox"),
            );
        }
    } else if cfg!(target_os = "linux") {
        // /usr/bin/linden -> /usr/lib/linden/gecko/linden
        for &name in gecko_names() {
            candidates.push(
                application_directory
                    .join("../lib/linden/gecko")
                    .join(name),
            );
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

fn system_candidates() -> Vec<PathBuf> {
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

    let executable_names = gecko_names();
    if let Some(path) = env::var_os("PATH") {
        candidates.extend(
            env::split_paths(&path)
                .flat_map(|directory| executable_names.iter().map(move |name| directory.join(name))),
        );
    }

    candidates
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn runtime_search_uses_the_first_existing_candidate() {
        let directory = tempdir().unwrap();
        let missing = directory.path().join("missing-gecko");
        let existing = directory.path().join("linden");
        fs::write(&existing, b"test executable").unwrap();

        assert_eq!(
            first_existing([missing, existing.clone()]),
            Some(existing)
        );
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
        let mut settings = BrowserSettings::default();
        settings.homepage =
            r#"https://example.test/"); user_pref("browser.startup.homepage", "about:config");//"#
                .into();

        write_profile(directory.path(), &settings).unwrap();

        let preferences = fs::read_to_string(directory.path().join("user.js")).unwrap();
        assert!(preferences.contains(
            r#"user_pref(\"browser.startup.homepage\", \"about:config\")"#
        ));
        assert!(!preferences.contains(
            r#"user_pref("browser.startup.homepage", "about:config")"#
        ));
    }

    #[test]
    fn profile_setup_creates_the_chrome_stylesheet_directory() {
        let directory = tempdir().unwrap();

        write_profile(directory.path(), &BrowserSettings::default()).unwrap();

        assert!(directory.path().join("user.js").is_file());
        assert!(directory.path().join("chrome/userChrome.css").is_file());
    }
}
