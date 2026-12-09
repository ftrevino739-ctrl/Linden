use std::ffi::{CStr, CString, c_char};
use url::Url;

const SEARCH_TEMPLATE: &str = "https://search.brave.com/search?q={query}";

pub fn resolve_input(input: &str) -> String {
    let value = input.trim();
    if value.is_empty() {
        return "https://search.brave.com/".to_owned();
    }

    if let Ok(url) = Url::parse(value) {
        if matches!(url.scheme(), "http" | "https") && url.host_str().is_some() {
            return url.to_string();
        }
    }

    let candidate = format!("https://{value}");
    if let Ok(url) = Url::parse(&candidate) {
        if value.contains('.') && !value.chars().any(char::is_whitespace) && url.host_str().is_some() {
            return url.to_string();
        }
    }

    let encoded = url::form_urlencoded::byte_serialize(value.as_bytes()).collect::<String>();
    SEARCH_TEMPLATE.replace("{query}", &encoded)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_resolve_input(input: *const c_char) -> *mut c_char {
    if input.is_null() {
        return std::ptr::null_mut();
    }
    let value = unsafe { CStr::from_ptr(input) }.to_string_lossy();
    match CString::new(resolve_input(&value)) {
        Ok(output) => output.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn linden_string_free(value: *mut c_char) {
    if !value.is_null() {
        drop(unsafe { CString::from_raw(value) });
    }
}

#[cfg(target_os = "android")]
mod android {
    use super::resolve_input;
    use jni::{
        JNIEnv,
        objects::{JClass, JString},
        sys::jstring,
    };

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_io_linden_browser_NativeBridge_resolveInputNative(
        mut env: JNIEnv,
        _class: JClass,
        input: JString,
    ) -> jstring {
        let value: String = match env.get_string(&input) {
            Ok(value) => value.into(),
            Err(_) => return std::ptr::null_mut(),
        };
        match env.new_string(resolve_input(&value)) {
            Ok(value) => value.into_raw(),
            Err(_) => std::ptr::null_mut(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::resolve_input;

    #[test]
    fn a_full_web_address_is_preserved() {
        assert_eq!(resolve_input("https://example.org/path"), "https://example.org/path");
    }

    #[test]
    fn a_domain_gets_https() {
        assert_eq!(resolve_input("example.org"), "https://example.org/");
    }

    #[test]
    fn ordinary_text_uses_the_search_provider() {
        assert_eq!(
            resolve_input("linden browser"),
            "https://search.brave.com/search?q=linden+browser"
        );
    }

    #[test]
    fn hola_opens_a_real_brave_search_results_page() {
        assert_eq!(
            resolve_input("hola"),
            "https://search.brave.com/search?q=hola"
        );
    }

    #[test]
    fn unicode_and_reserved_characters_are_encoded() {
        assert_eq!(
            resolve_input("navegación & privacidad"),
            "https://search.brave.com/search?q=navegaci%C3%B3n+%26+privacidad"
        );
    }
}
