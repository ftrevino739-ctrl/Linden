use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{
    error::Error,
    fmt, fs, io,
    path::{Path, PathBuf},
};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Visit {
    pub url: String,
    pub title: String,
    pub visited_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Bookmark {
    pub url: String,
    pub title: String,
    pub folder: String,
}

#[derive(Debug)]
pub enum StorageError {
    Io(io::Error),
    InvalidData(serde_json::Error),
}

impl fmt::Display for StorageError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(error) => write!(f, "storage I/O error: {error}"),
            Self::InvalidData(error) => write!(f, "stored JSON is invalid: {error}"),
        }
    }
}

impl Error for StorageError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Io(error) => Some(error),
            Self::InvalidData(error) => Some(error),
        }
    }
}

impl From<io::Error> for StorageError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

/// Returns None only when the file does not exist. Corrupt or unreadable files
/// are reported so callers never silently overwrite potentially recoverable data.
pub fn load<T: DeserializeOwned>(path: &Path) -> Result<Option<T>, StorageError> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(StorageError::Io(error)),
    };
    serde_json::from_slice(&bytes)
        .map(Some)
        .map_err(StorageError::InvalidData)
}

/// Writes through a unique temporary file in the destination directory, flushes
/// it to disk, then persists it over the destination. Keeping both paths on the
/// same filesystem allows the tempfile crate to use an atomic replacement.
pub fn save<T: Serialize>(path: &Path, value: &T) -> Result<(), StorageError> {
    let bytes = serde_json::to_vec_pretty(value).map_err(StorageError::InvalidData)?;
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    fs::create_dir_all(parent)?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent)?;
    use io::Write;
    temporary.write_all(&bytes)?;
    temporary.as_file().sync_all()?;
    temporary
        .persist(path)
        .map_err(|error| StorageError::Io(error.error))?;
    Ok(())
}

/// Creates a directory for browser data and restricts it to the current
/// user on Unix platforms. Gecko profiles contain cookies, history and other
/// browsing data, so they must not be readable by other local accounts.
pub fn ensure_private_dir(path: &Path) -> io::Result<()> {
    fs::create_dir_all(path)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o700))?;
    }
    Ok(())
}

fn linux_data_dir(xdg_data_home: Option<PathBuf>, home: Option<PathBuf>) -> io::Result<PathBuf> {
    if let Some(base) = xdg_data_home.filter(|path| path.is_absolute()) {
        return Ok(base.join("linden"));
    }

    if let Some(home) = home.filter(|path| path.is_absolute()) {
        return Ok(home.join(".local/share/linden"));
    }

    Err(io::Error::new(
        io::ErrorKind::NotFound,
        "an absolute XDG_DATA_HOME or HOME directory is required",
    ))
}

pub fn data_dir() -> io::Result<PathBuf> {
    let path = if cfg!(target_os = "windows") {
        std::env::var_os("APPDATA")
            .map(PathBuf::from)
            .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "APPDATA missing"))?
            .join("Linden")
    } else if cfg!(target_os = "macos") {
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "HOME missing"))?
            .join("Library/Application Support/Linden")
    } else {
        linux_data_dir(
            std::env::var_os("XDG_DATA_HOME").map(PathBuf::from),
            std::env::var_os("HOME").map(PathBuf::from),
        )?
    };

    ensure_private_dir(&path)?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[cfg(target_os = "linux")]
    #[test]
    fn linux_data_directory_ignores_relative_xdg_override() {
        assert_eq!(
            linux_data_dir(
                Some(PathBuf::from("relative/data")),
                Some(PathBuf::from("/home/fernando")),
            )
            .unwrap(),
            PathBuf::from("/home/fernando/.local/share/linden"),
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn linux_data_directory_prefers_absolute_xdg_override() {
        assert_eq!(
            linux_data_dir(
                Some(PathBuf::from("/mnt/private-data")),
                Some(PathBuf::from("/home/fernando")),
            )
            .unwrap(),
            PathBuf::from("/mnt/private-data/linden"),
        );
    }

    #[cfg(unix)]
    #[test]
    fn private_directories_are_not_accessible_to_other_users() {
        use std::os::unix::fs::PermissionsExt;

        let directory = tempdir().unwrap();
        let private_path = directory.path().join("linden-profile");
        ensure_private_dir(&private_path).unwrap();

        let mode = fs::metadata(private_path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o700);
    }

    #[test]
    fn records_serialize() {
        let visit = Visit {
            url: "https://example.com".into(),
            title: "Example".into(),
            visited_at: 1,
        };
        let serialized = serde_json::to_string(&visit).unwrap();
        assert_eq!(serde_json::from_str::<Visit>(&serialized).unwrap(), visit);
    }

    #[test]
    fn missing_file_is_not_an_error() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("missing.json");
        let loaded: Result<Option<Visit>, _> = load(&path);
        assert!(matches!(loaded, Ok(None)));
    }

    #[test]
    fn malformed_json_is_reported_not_defaulted() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("broken.json");
        fs::write(&path, b"{ definitely not json").unwrap();
        let loaded: Result<Option<Visit>, _> = load(&path);
        assert!(matches!(loaded, Err(StorageError::InvalidData(_))));
    }

    #[test]
    fn save_creates_parent_and_replaces_existing_file() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("nested").join("settings.json");
        let first = Visit {
            url: "https://first.example".into(),
            title: "First".into(),
            visited_at: 1,
        };
        let second = Visit {
            url: "https://second.example".into(),
            title: "Second".into(),
            visited_at: 2,
        };

        save(&path, &first).unwrap();
        save(&path, &second).unwrap();

        assert_eq!(load::<Visit>(&path).unwrap(), Some(second));
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
    }
}
