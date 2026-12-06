use url::Url;
#[derive(Debug,Clone,PartialEq,Eq)] pub enum AddressAction{Navigate(String),Search(String)}
pub fn resolve_input(input:&str,template:&str)->AddressAction{
 let value=input.trim(); if value.is_empty(){return AddressAction::Navigate("about:home".into())}
 if value.starts_with("about:")||value.starts_with("file:"){return AddressAction::Navigate(value.into())}
 if let Ok(u)=Url::parse(value){if matches!(u.scheme(),"http"|"https")&&u.host_str().is_some(){return AddressAction::Navigate(u.to_string())}}
 let candidate=format!("https://{value}"); if let Ok(u)=Url::parse(&candidate){if value.contains('.')&&!value.chars().any(char::is_whitespace)&&u.host_str().is_some(){return AddressAction::Navigate(u.to_string())}}
 let q=value.bytes().map(|b|if b.is_ascii_alphanumeric()||b"-_.~".contains(&b){(b as char).to_string()}else{format!("%{b:02X}")}).collect::<String>();
 AddressAction::Navigate(template.replace("{query}",&q))
}
#[cfg(test)] mod tests{use super::*;#[test]fn address(){assert_eq!(resolve_input("example.com","https://search.invalid/?q={query}"),AddressAction::Navigate("https://example.com/".into()));}#[test]fn search(){assert_eq!(resolve_input("linden browser","https://search.invalid/?q={query}"),AddressAction::Navigate("https://search.invalid/?q=linden%20browser".into()));}#[test]fn empty(){assert_eq!(resolve_input(" ","x{query}"),AddressAction::Navigate("about:home".into()));}}