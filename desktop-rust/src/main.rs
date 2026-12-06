pub mod address;pub mod settings;pub mod storage;
use std::{env,fs,path::{Path,PathBuf},process::{Command,ExitCode}};
use address::{resolve_input,AddressAction};use settings::BrowserSettings;
fn firefox_candidates()->Vec<PathBuf>{let mut p=Vec::new();if cfg!(target_os="windows"){for root in [env::var_os("PROGRAMFILES"),env::var_os("PROGRAMFILES(X86)"),env::var_os("LOCALAPPDATA")]{if let Some(root)=root{let b=PathBuf::from(root);p.push(b.join("Mozilla Firefox/firefox.exe"));p.push(b.join("Programs/Firefox/firefox.exe"));}}}else if cfg!(target_os="macos"){p.push("/Applications/Firefox.app/Contents/MacOS/firefox".into())}else{p.extend(["/usr/bin/firefox","/usr/bin/firefox-esr","/snap/bin/firefox"].map(PathBuf::from));}p}
fn locate_firefox()->Option<PathBuf>{if let Some(v)=env::var_os("LINDEN_FIREFOX_BIN"){let p=PathBuf::from(v);if p.is_file(){return Some(p)}}firefox_candidates().into_iter().find(|p|p.is_file())}
fn profile_dir()->Result<PathBuf,String>{let p=storage::data_dir().map_err(|e|e.to_string())?.join("GeckoProfile");fs::create_dir_all(&p).map_err(|e|e.to_string())?;Ok(p)}
fn write_profile(profile:&Path,s:&BrowserSettings)->Result<(),String>{let prefs=format!(r#"// Linden profile defaults
user_pref("browser.startup.homepage","{}");
user_pref("browser.newtabpage.enabled",true);
user_pref("browser.urlbar.suggest.searches",true);
user_pref("browser.urlbar.suggest.bookmark",true);
user_pref("browser.urlbar.suggest.history",true);
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets",true);
user_pref("browser.shell.checkDefaultBrowser",false);
user_pref("browser.sessionstore.resume_session_once",{});
user_pref("browser.toolbars.bookmarks.visibility","{}");
user_pref("devtools.chrome.enabled",{});
user_pref("devtools.debugger.remote-enabled",{});
user_pref("browser.contentblocking.category","{}");
"#,s.homepage.replace('"',""),s.restore_session,if s.show_bookmarks_bar{"always"}else{"never"},s.developer_tools,s.developer_tools,s.tracking_protection.replace('"',""));
fs::write(profile.join("user.js"),prefs).map_err(|e|e.to_string())?;let chrome=profile.join("chrome");fs::create_dir_all(&chrome).map_err(|e|e.to_string())?;fs::write(chrome.join("userChrome.css"),include_str!("../assets/userChrome.css")).map_err(|e|e.to_string())?;Ok(())}
fn main()->ExitCode{let args:Vec<String>=env::args().skip(1).collect();let data=match storage::data_dir(){Ok(p)=>p,Err(e)=>{eprintln!("Linden data directory: {e}");return ExitCode::FAILURE}};let settings_path=data.join("settings.json");let mut settings:BrowserSettings=match storage::load(&settings_path){Ok(Some(value))=>value,Ok(None)=>BrowserSettings::default(),Err(e)=>{eprintln!("No se pudo leer settings.json; no se sobrescribió para proteger tus datos: {e}");return ExitCode::FAILURE}};if settings.search_template.is_empty(){settings=BrowserSettings::default()}if let Err(e)=storage::save(&settings_path,&settings){eprintln!("Settings: {e}");return ExitCode::FAILURE}
if args.first().is_some_and(|a|a=="--print-config"){println!("{}",serde_json::to_string_pretty(&settings).unwrap_or_default());return ExitCode::SUCCESS}
let target=if args.first().is_some_and(|a|a=="--search"){let q=args.iter().skip(1).cloned().collect::<Vec<_>>().join(" ");match resolve_input(&q,&settings.search_template){AddressAction::Navigate(u)|AddressAction::Search(u)=>u}}else if args.first().is_some_and(|a|a=="--open"){args.get(1).cloned().unwrap_or(settings.homepage.clone())}else{args.first().map(|v|match resolve_input(v,&settings.search_template){AddressAction::Navigate(u)|AddressAction::Search(u)=>u}).unwrap_or(settings.homepage.clone())};
let firefox=match locate_firefox(){Some(p)=>p,None=>{eprintln!("Linden necesita un binario Mozilla Firefox/Gecko. Instala Firefox o define LINDEN_FIREFOX_BIN.");return ExitCode::FAILURE}};
let profile=match profile_dir(){Ok(p)=>p,Err(e)=>{eprintln!("Perfil: {e}");return ExitCode::FAILURE}};if let Err(e)=write_profile(&profile,&settings){eprintln!("Configuración Gecko: {e}");return ExitCode::FAILURE}
match Command::new(firefox).arg("-no-remote").arg("-profile").arg(profile).arg(target).status(){Ok(s)if s.success()=>ExitCode::SUCCESS,Ok(s)=>{eprintln!("Gecko terminó con {s}");ExitCode::FAILURE},Err(e)=>{eprintln!("No se pudo iniciar Gecko: {e}");ExitCode::FAILURE}}}
