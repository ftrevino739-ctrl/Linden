use std::{env, fs, path::{Path, PathBuf}, process::{Command, ExitCode}};

fn firefox_candidates() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if cfg!(target_os = "windows") {
        for root in [env::var_os("PROGRAMFILES"), env::var_os("PROGRAMFILES(X86)"), env::var_os("LOCALAPPDATA")] {
            if let Some(root) = root {
                let base = PathBuf::from(root);
                paths.push(base.join("Mozilla Firefox").join("firefox.exe"));
                paths.push(base.join("Programs").join("Firefox").join("firefox.exe"));
            }
        }
    } else if cfg!(target_os = "macos") {
        paths.push(PathBuf::from("/Applications/Firefox.app/Contents/MacOS/firefox"));
    } else {
        paths.extend([PathBuf::from("/usr/bin/firefox"), PathBuf::from("/usr/bin/firefox-esr"), PathBuf::from("/snap/bin/firefox")]);
    }
    paths
}

fn locate_firefox() -> Option<PathBuf> {
    if let Some(path) = env::var_os("LINDEN_FIREFOX_BIN") {
        let candidate = PathBuf::from(path);
        if candidate.is_file() { return Some(candidate); }
    }
    firefox_candidates().into_iter().find(|p| p.is_file())
}

fn profile_dir() -> Result<PathBuf, String> {
    let root = if cfg!(target_os = "windows") {
        env::var_os("APPDATA").map(PathBuf::from).ok_or("APPDATA is not defined")?.join("Linden")
    } else if cfg!(target_os = "macos") {
        env::var_os("HOME").map(PathBuf::from).ok_or("HOME is not defined")?.join("Library/Application Support/Linden")
    } else {
        env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).or_else(|| env::var_os("HOME").map(|h| PathBuf::from(h).join(".config"))).ok_or("No config directory is available")?.join("linden")
    };
    let profile = root.join("GeckoProfile");
    fs::create_dir_all(&profile).map_err(|e| format!("Could not create Linden profile: {e}"))?;
    Ok(profile)
}

fn write_preferences(profile: &Path) -> Result<(), String> {
    let prefs = r#"// Linden defaults. This is an isolated profile; your existing Firefox profile is untouched.
user_pref("browser.startup.homepage", "about:home");
user_pref("browser.newtabpage.enabled", true);
user_pref("browser.urlbar.suggest.searches", true);
user_pref("browser.urlbar.suggest.bookmark", true);
user_pref("browser.urlbar.suggest.history", true);
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("browser.shell.checkDefaultBrowser", false);
"#;
    fs::write(profile.join("user.js"), prefs).map_err(|e| format!("Could not write Linden preferences: {e}"))
}

fn main() -> ExitCode {
    let firefox = match locate_firefox() {
        Some(path) => path,
        None => {
            eprintln!("Linden needs Mozilla Firefox (Gecko). Install Firefox or set LINDEN_FIREFOX_BIN to firefox.exe.");
            return ExitCode::FAILURE;
        }
    };
    let profile = match profile_dir() {
        Ok(path) => path,
        Err(error) => { eprintln!("{error}"); return ExitCode::FAILURE; }
    };
    if let Err(error) = write_preferences(&profile) {
        eprintln!("{error}");
        return ExitCode::FAILURE;
    }
    let target = env::args().nth(1).unwrap_or_else(|| "about:home".to_string());
    let status = Command::new(firefox)
        .arg("-no-remote")
        .arg("-profile")
        .arg(profile)
        .arg(target)
        .status();
    match status {
        Ok(status) if status.success() => ExitCode::SUCCESS,
        Ok(status) => { eprintln!("Firefox exited with {status}"); ExitCode::FAILURE }
        Err(error) => { eprintln!("Could not start Firefox: {error}"); ExitCode::FAILURE }
    }
}
