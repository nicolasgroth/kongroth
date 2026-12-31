// Autor: Nicolás Groth <ngroth@gmail.com>
// Organización: ISGROTH — Innovación y Soluciones GROTH
// Licencia: AGPL-3.0-or-later
// Descripción: Proyecto con que se abrió la app desde el Explorador (doble clic en un archivo asociado). Windows entrega
// la ruta como argumento; la webview nunca la ve: solo pide el contenido, una vez, cuando el motor está listo.

use crate::project_files::{is_project_path, project_response};
use std::ffi::OsString;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::ipc::Response;
use tauri::{Manager, WebviewWindow};

pub struct StartupProject(Mutex<Option<PathBuf>>);

impl StartupProject {
    /// Keeps the first argument (after the executable) that is an existing project file.
    pub fn from_args(args: impl IntoIterator<Item = OsString>) -> Self {
        let path = args
            .into_iter()
            .skip(1)
            .map(PathBuf::from)
            .find(|path| is_project_path(path) && path.is_file())
            .and_then(|path| Some(path.parent()?.canonicalize().ok()?.join(path.file_name()?)));
        Self(Mutex::new(path))
    }

    fn take(&self) -> Option<PathBuf> {
        self.0.lock().ok()?.take()
    }
}

/// The project the app was launched with, or an empty response. Choosing the file in the system
/// counts as choosing it in a dialog: saving writes to it without asking again.
#[tauri::command]
pub async fn startup_project_open(window: WebviewWindow) -> Result<Response, String> {
    match window.state::<StartupProject>().take() {
        Some(path) => project_response(&window, path, false),
        None => Ok(Response::new(Vec::<u8>::new())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn launched_with(args: &[&std::path::Path]) -> StartupProject {
        let exe = OsString::from("kongroth.exe");
        StartupProject::from_args(std::iter::once(exe).chain(args.iter().map(|a| a.as_os_str().to_owned())))
    }

    #[test]
    fn opens_both_extensions_and_only_once() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["nuevo.kongroth", "viejo.kura"] {
            let path = dir.path().join(name);
            fs::write(&path, b"x").unwrap();
            let startup = launched_with(&[&path]);
            assert_eq!(startup.take().unwrap().file_name().unwrap(), name);
            assert!(startup.take().is_none());
        }
    }

    #[test]
    fn ignores_the_executable_and_anything_that_is_not_an_existing_project() {
        let dir = tempfile::tempdir().unwrap();
        let model = dir.path().join("pieza.stl");
        fs::write(&model, b"x").unwrap();
        let folder = dir.path().join("carpeta.kongroth");
        fs::create_dir(&folder).unwrap();
        let missing = dir.path().join("no-existe.kongroth");
        assert!(launched_with(&[]).take().is_none());
        assert!(launched_with(&[&model, &folder, &missing]).take().is_none());
        assert!(StartupProject::from_args([dir.path().join("nuevo.kongroth").into_os_string()]).take().is_none());
    }
}
