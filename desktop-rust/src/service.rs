use std::{
    env,
    io::{Read, Write},
    net::{SocketAddr, TcpStream},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

const DEFAULT_PORT: u16 = 8787;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(3);

/// Starts the bundled local search gateway if it is not already answering its
/// health endpoint. The child is detached from the browser launcher so closing
/// a tab or the short-lived OS URL handler does not stop search requests.
pub fn ensure_started(data_directory: &Path) -> Result<(), String> {
    let port = configured_port()?;
    if gateway_is_ready(port) {
        return Ok(());
    }

    let executable = search_executable()?;
    let mut command = Command::new(&executable);
    command
        .env("HOST", "127.0.0.1")
        .env("PORT", port.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    if env::var_os("LINDEN_INDEX_PATH").is_none() {
        command.env("LINDEN_INDEX_PATH", data_directory.join("index.json"));
    }
    if env::var_os("LINDEN_QUEUE_PATH").is_none() {
        command.env("LINDEN_QUEUE_PATH", data_directory.join("crawl-queue.json"));
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("No se pudo iniciar {}: {error}", executable.display()))?;

    let deadline = Instant::now() + STARTUP_TIMEOUT;
    while Instant::now() < deadline {
        if gateway_is_ready(port) {
            return Ok(());
        }
        if let Some(status) = child
            .try_wait()
            .map_err(|error| format!("No se pudo comprobar Linden Search: {error}"))?
        {
            return Err(format!(
                "Linden Search terminó durante el inicio (código {status})."
            ));
        }
        thread::sleep(Duration::from_millis(60));
    }

    Err(format!(
        "Linden Search no respondió en 127.0.0.1:{port} durante el inicio."
    ))
}

fn configured_port() -> Result<u16, String> {
    match env::var("LINDEN_SEARCH_PORT") {
        Ok(value) => parse_port(&value),
        Err(_) => Ok(DEFAULT_PORT),
    }
}

fn parse_port(value: &str) -> Result<u16, String> {
    value
        .parse::<u16>()
        .ok()
        .filter(|port| *port != 0)
        .ok_or_else(|| "LINDEN_SEARCH_PORT debe ser un puerto TCP entre 1 y 65535.".into())
}

fn search_executable() -> Result<PathBuf, String> {
    if let Some(explicit) = env::var_os("LINDEN_SEARCH_BIN") {
        let path = PathBuf::from(explicit);
        if path.is_file() {
            return Ok(path);
        }
        return Err(format!(
            "LINDEN_SEARCH_BIN apunta a un archivo inexistente: {}",
            path.display()
        ));
    }

    let filename = if cfg!(windows) {
        "linden-search.exe"
    } else {
        "linden-search"
    };
    let sibling = env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|directory| directory.join(filename)));

    sibling
        .filter(|path| path.is_file())
        .ok_or_else(|| {
            format!(
                "No se encontró {filename} junto al ejecutable de Linden. \
                 Reinstala el paquete o configura LINDEN_SEARCH_BIN."
            )
        })
}

fn gateway_is_ready(port: u16) -> bool {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(180)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(350)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(250)));

    let request = format!(
        "GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    );
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }

    let mut response = String::new();
    let _ = stream.read_to_string(&mut response);
    is_linden_health_response(&response)
}

fn is_linden_health_response(response: &str) -> bool {
    let Some((headers, body)) = response.split_once("\r\n\r\n") else {
        return false;
    };
    let status_line = headers.lines().next().unwrap_or_default();
    status_line.contains(" 200 ")
        && body.contains("\"ok\":true")
        && body.contains("\"name\":\"Linden Search Gateway\"")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_linden_search_health_endpoint_counts_as_ready() {
        let response = concat!(
            "HTTP/1.1 200 OK\r\n",
            "content-type: application/json\r\n",
            "connection: close\r\n\r\n",
            "{\"ok\":true,\"name\":\"Linden Search Gateway\",",
            "\"version\":\"0.3.0\",\"runtime\":\"rust\"}"
        );
        assert!(is_linden_health_response(response));
        assert!(!is_linden_health_response(
            "HTTP/1.1 200 OK\r\n\r\n{\"ok\":true,\"name\":\"Other service\"}"
        ));
        assert!(!is_linden_health_response(
            "HTTP/1.1 404 Not Found\r\n\r\n{\"ok\":true,\"name\":\"Linden Search Gateway\"}"
        ));
    }

    #[test]
    fn invalid_search_ports_are_rejected() {
        assert!(parse_port("0").is_err());
        assert!(parse_port("65536").is_err());
        assert!(parse_port("not-a-port").is_err());
        assert_eq!(parse_port("8787").unwrap(), 8787);
    }
}
