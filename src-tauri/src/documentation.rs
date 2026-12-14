use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs::{self, File},
    io::{self, Read},
    path::{Component, Path, PathBuf},
    sync::Mutex,
};
use tauri::{ipc::Response, AppHandle, Manager, Url};
use tauri_plugin_dialog::DialogExt;

const MAX_PHOTO_BYTES: u64 = 20 * 1024 * 1024;
static ROOTS_LOCK: Mutex<()> = Mutex::new(());

#[derive(Serialize)]
pub struct Entry {
    name: String,
    kind: &'static str,
}

async fn on_disk<T: Send + 'static>(
    task: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|e| e.to_string())?
}

fn roots_file(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|dir| dir.join("mahesa-documentation-folders.json"))
        .map_err(|e| e.to_string())
}

fn load_roots(file: &Path) -> Result<BTreeMap<PathBuf, PathBuf>, String> {
    match fs::read(file) {
        Ok(data) => serde_json::from_slice(&data).map_err(|e| e.to_string()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(BTreeMap::new()),
        Err(e) => Err(e.to_string()),
    }
}

fn register_root(file: &Path, folder: &Path) -> Result<(), String> {
    let canonical = folder.canonicalize().map_err(|e| e.to_string())?;
    let _guard = ROOTS_LOCK.lock().map_err(|e| e.to_string())?;
    let mut roots = load_roots(file)?;
    roots.insert(folder.to_path_buf(), canonical);
    let data = serde_json::to_vec(&roots).map_err(|e| e.to_string())?;
    let parent = file.parent().ok_or("Folder data aplikasi tidak ditemukan.")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let temporary = file.with_extension("tmp");
    fs::write(&temporary, data).map_err(|e| e.to_string())?;
    fs::rename(temporary, file).map_err(|e| e.to_string())
}

fn plain_component(name: &str) -> bool {
    let mut parts = Path::new(name).components();
    matches!(parts.next(), Some(Component::Normal(value)) if value == std::ffi::OsStr::new(name))
        && parts.next().is_none()
        && !name.contains(['/', '\\', ':'])
        && !name.chars().any(char::is_control)
}

fn validate_folder_name(name: &str) -> Result<(), String> {
    let stem = name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$")
        || ["COM", "LPT"].iter().any(|prefix| {
            stem.strip_prefix(*prefix).is_some_and(|suffix| {
                matches!(suffix, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³")
            })
        });
    if !plain_component(name) || name.ends_with(['.', ' ']) || name.contains(['<', '>', '"', '|', '?', '*'])
        || name.encode_utf16().count() > 120 || reserved
    {
        return Err("Nama folder tidak valid untuk Windows.".into());
    }
    Ok(())
}

fn resolve_path(file: &Path, root: &Path, parts: &[String]) -> Result<(PathBuf, PathBuf), String> {
    let guard = ROOTS_LOCK.lock().map_err(|e| e.to_string())?;
    let roots = load_roots(file)?;
    drop(guard);
    let canonical_root = roots.get(root).ok_or("Pilih ulang folder ini lewat Ubah lokasi agar bisa dibuka di komputer ini.")?;
    let mut path = root.to_path_buf();
    for name in parts {
        if !plain_component(name) {
            return Err("Lokasi folder tidak valid.".into());
        }
        path.push(name);
    }
    let current_root = root.canonicalize().map_err(|_| "Folder tidak ditemukan. Sambungkan drive atau pilih ulang lokasinya.")?;
    let canonical = path.canonicalize().map_err(|_| "Folder atau berkas tidak ditemukan. Muat ulang atau pilih lokasi lain.")?;
    if current_root != *canonical_root || !canonical.starts_with(canonical_root) {
        return Err("Lokasi sudah berubah. Pilih ulang folder lewat Ubah lokasi.".into());
    }
    Ok((path, canonical))
}

fn is_photo(path: &Path) -> bool {
    let ext = path.extension().and_then(|ext| ext.to_str()).unwrap_or("");
    matches!(ext.to_ascii_lowercase().as_str(), "jpg" | "jpeg" | "png" | "webp" | "gif" | "avif" | "bmp")
}

#[tauri::command]
pub async fn pick_documentation_folder(app: AppHandle, folder_name: Option<String>, drive: bool) -> Result<Option<String>, String> {
    let file = roots_file(&app)?;
    on_disk(move || {
        let title = match (folder_name.is_some(), drive) {
            (true, true) => "Pilih lokasi folder baru di Google Drive",
            (true, false) => "Pilih lokasi folder baru",
            (false, true) => "Pilih folder Google Drive",
            (false, false) => "Pilih folder dokumentasi",
        };
        if let Some(name) = &folder_name {
            validate_folder_name(name)?;
        }
        let Some(selected) = app.dialog().file().set_title(title).blocking_pick_folder() else {
            return Ok(None);
        };
        let mut folder = selected.simplified().into_path().map_err(|e| e.to_string())?;
        if !folder.is_absolute() || !folder.is_dir() {
            return Err("Lokasi yang dipilih tidak bisa dibuka.".into());
        }
        if let Some(name) = folder_name {
            folder.push(name);
            fs::create_dir(&folder).map_err(|e| match e.kind() {
                io::ErrorKind::AlreadyExists => "Nama itu sudah ada. Pilih folder yang sudah ada atau gunakan nama lain.".into(),
                _ => format!("Folder tidak bisa dibuat. {e}"),
            })?;
        }
        register_root(&file, &folder).map_err(|e| {
            format!("Akses folder belum bisa disimpan. Pilih ulang folder yang sudah ada. {e}")
        })?;
        Ok(Some(folder.to_string_lossy().into_owned()))
    }).await
}

#[tauri::command]
pub async fn read_documentation_folder(app: AppHandle, root: PathBuf, parts: Vec<String>) -> Result<Vec<Entry>, String> {
    let file = roots_file(&app)?;
    on_disk(move || {
        let (_, folder) = resolve_path(&file, &root, &parts)?;
        let items = fs::read_dir(folder).map_err(|e| format!("Isi folder tidak bisa dibaca. {e}"))?;
        let mut entries = Vec::new();
        for entry in items {
            let entry = entry.map_err(|e| e.to_string())?;
            let file_type = entry.file_type().map_err(|e| e.to_string())?;
            let Ok(name) = entry.file_name().into_string() else { continue };
            let kind = if file_type.is_dir() {
                "folder"
            } else if file_type.is_file() && is_photo(Path::new(&name)) {
                "photo"
            } else {
                "file"
            };
            entries.push(Entry { name, kind });
        }
        Ok(entries)
    }).await
}

#[tauri::command]
pub async fn read_documentation_photo(app: AppHandle, root: PathBuf, parts: Vec<String>) -> Result<Response, String> {
    let file = roots_file(&app)?;
    on_disk(move || {
        let (_, path) = resolve_path(&file, &root, &parts)?;
        if !is_photo(&path) || !path.is_file() {
            return Err("Format berkas ini perlu dibuka dari Explorer.".into());
        }
        let photo = File::open(path).map_err(|e| e.to_string())?;
        let mut data = Vec::new();
        photo.take(MAX_PHOTO_BYTES + 1).read_to_end(&mut data).map_err(|e| e.to_string())?;
        if data.len() as u64 > MAX_PHOTO_BYTES {
            return Err("Foto lebih dari 20 MB. Buka lewat Explorer untuk melihatnya.".into());
        }
        Ok(Response::new(data))
    }).await
}

#[tauri::command]
pub async fn open_documentation_folder(app: AppHandle, root: PathBuf, parts: Vec<String>) -> Result<(), String> {
    let file = roots_file(&app)?;
    on_disk(move || {
        let (path, canonical) = resolve_path(&file, &root, &parts)?;
        if !canonical.is_dir() {
            return Err("Lokasi ini bukan folder.".into());
        }
        #[cfg(windows)]
        return std::process::Command::new("explorer.exe")
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Explorer tidak bisa dibuka. {e}"));
        #[cfg(not(windows))]
        {
            let _ = path;
            Err("Buka folder tersedia di aplikasi Windows.".into())
        }
    }).await
}

#[tauri::command]
pub fn open_documentation_drive(url: String) -> Result<(), String> {
    let url = Url::parse(&url).map_err(|_| "Tautan Google Drive tidak valid.")?;
    if url.scheme() != "https" || url.host_str() != Some("drive.google.com") || !url.username().is_empty()
        || url.password().is_some() || url.port().is_some() || !url.path().starts_with("/drive/")
    {
        return Err("Tautan Google Drive tidak valid.".into());
    }
    crate::winsys::open_url(url.as_str())
}

#[tauri::command]
pub fn open_documentation_photos(url: String) -> Result<(), String> {
    const INVALID: &str = "Masukkan tautan album atau foto dari Google Photos.";
    let url = Url::parse(&url).map_err(|_| INVALID)?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() || url.port().is_some() {
        return Err(INVALID.into());
    }

    let path = url.path().strip_prefix('/').unwrap_or(url.path());
    let parts: Vec<_> = path.strip_suffix('/').unwrap_or(path).split('/').collect();
    let valid_id = |id: &str| {
        !id.is_empty() && id.bytes().all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, b'-' | b'_'))
    };
    let allowed = match url.host_str() {
        Some("photos.app.goo.gl") => matches!(parts.as_slice(), [id] if valid_id(id)),
        Some("photos.google.com") => {
            let album_path = match parts.as_slice() {
                ["u", account, rest @ ..] if !account.is_empty() && account.bytes().all(|ch| ch.is_ascii_digit()) => rest,
                other => other,
            };
            match album_path {
                ["albums"] => url.as_str() == "https://photos.google.com/albums",
                ["album" | "share" | "photo", id] => valid_id(id),
                ["album" | "share", album, "photo", photo] => valid_id(album) && valid_id(photo),
                _ => false,
            }
        }
        _ => false,
    };
    if !allowed {
        return Err(INVALID.into());
    }
    crate::winsys::open_url(url.as_str())
}
