use std::{
    fs::OpenOptions,
    io::Read,
    os::unix::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde_json::json;
use tauri::{ipc::Response, DragDropEvent, Manager, State, Webview, Window, WindowEvent, Wry};

// Match MAX_FILE_BYTES in the shared renderer intake.
const MAX_FILE_BYTES: u64 = 64 * 1024 * 1024;
const SINGLE_FILE: &str = "문서 파일을 한 번에 하나만 놓아 주세요.";
const LOCAL_FILE: &str = "놓은 항목에서 로컬 파일을 읽을 수 없습니다.";
const READ_LIMIT: &str = "64 MiB를 넘는 파일은 현재 열 수 없습니다.";
const STALE_FILE: &str = "놓은 파일이 취소되었거나 다른 파일로 바뀌었습니다.";

#[derive(Default)]
pub struct DropSlot {
    next_id: u32,
    pending: Option<(u32, PathBuf)>,
}

impl DropSlot {
    fn offer(&mut self, paths: &[PathBuf]) -> Result<(u32, String), &'static str> {
        self.pending = None;
        let [path] = paths else {
            return Err(if paths.is_empty() { LOCAL_FILE } else { SINGLE_FILE });
        };
        if !path.is_absolute() {
            return Err(LOCAL_FILE);
        }
        let name = path.file_name().ok_or(LOCAL_FILE)?.to_string_lossy().into_owned();
        self.next_id = self.next_id.wrapping_add(1);
        let id = self.next_id;
        self.pending = Some((id, path.clone()));
        Ok((id, name))
    }

    fn claim(&mut self, id: u32) -> Result<PathBuf, &'static str> {
        if self.pending.as_ref().is_some_and(|(offered, _)| *offered != id) {
            return Err(STALE_FILE);
        }
        self.pending.take().map(|(_, path)| path).ok_or(STALE_FILE)
    }
}

pub fn notify(window: &Window<Wry>, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    let WindowEvent::DragDrop(event) = event else {
        return;
    };
    let Some(webview) = window.get_webview_window("main") else {
        return;
    };
    let details = match event {
        DragDropEvent::Enter { paths, .. } if !paths.is_empty() => json!({ "kind": "enter" }),
        DragDropEvent::Leave => json!({ "kind": "leave" }),
        DragDropEvent::Drop { paths, .. } => {
            let slot = webview.state::<Mutex<DropSlot>>();
            let offered = slot.lock().map_err(|_| LOCAL_FILE).and_then(|mut slot| slot.offer(paths));
            match offered {
                Ok((id, name)) => json!({ "kind": "drop", "id": id, "name": name }),
                Err(message) => json!({ "kind": "error", "message": message }),
            }
        }
        _ => return,
    };
    // The frontend receives a filename and a single-use ID. Paths stay in the host.
    let _ = webview.eval(format!(
        "window.dispatchEvent(new CustomEvent('openhwp-native-drop', {{detail: {details}}}));"
    ));
}

#[tauri::command]
pub async fn read_dropped_document(
    webview: Webview<Wry>,
    slots: State<'_, Mutex<DropSlot>>,
    id: u32,
) -> Result<Response, String> {
    if webview.label() != "main" {
        return Err(STALE_FILE.into());
    }
    let path = slots.lock().map_err(|_| STALE_FILE)?.claim(id)?;
    let bytes = tauri::async_runtime::spawn_blocking(move || read_file(&path, MAX_FILE_BYTES))
        .await
        .map_err(|_| LOCAL_FILE)??;
    Ok(Response::new(bytes))
}

fn read_file(path: &Path, limit: u64) -> Result<Vec<u8>, &'static str> {
    // A vanished or replaced file can point to a pipe. Opening in nonblocking mode
    // lets us inspect the opened handle without waiting for its peer.
    let file = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NONBLOCK)
        .open(path)
        .map_err(|_| LOCAL_FILE)?;
    let metadata = file.metadata().map_err(|_| LOCAL_FILE)?;
    if metadata.is_dir() {
        return Err("폴더 안에서 열 문서 파일을 골라 놓아 주세요.");
    }
    if !metadata.is_file() {
        return Err(LOCAL_FILE);
    }
    if metadata.len() > limit {
        return Err(READ_LIMIT);
    }
    let mut bytes = Vec::new();
    file.take(limit + 1).read_to_end(&mut bytes).map_err(|_| LOCAL_FILE)?;
    if bytes.len() as u64 > limit {
        return Err(READ_LIMIT);
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drop_ids_are_single_use_and_replaced_ids_cannot_read_the_new_file() {
        let mut slot = DropSlot::default();
        let hwp = PathBuf::from("/test/sample.hwp");
        let hwpx = PathBuf::from("/test/sample.hwpx");
        let (old, _) = slot.offer(std::slice::from_ref(&hwp)).unwrap();
        let (current, name) = slot.offer(std::slice::from_ref(&hwpx)).unwrap();
        assert_eq!(name, "sample.hwpx");
        assert_eq!(slot.claim(old), Err(STALE_FILE));
        assert_eq!(slot.claim(current), Ok(hwpx));
        assert_eq!(slot.claim(current), Err(STALE_FILE));
    }

    #[test]
    fn only_one_absolute_path_is_offered() {
        let mut slot = DropSlot::default();
        let (id, _) = slot.offer(&["/test/sample.hwp".into()]).unwrap();
        assert_eq!(slot.offer(&["/test/a.hwp".into(), "/test/b.hwpx".into()]), Err(SINGLE_FILE));
        assert_eq!(slot.claim(id), Err(STALE_FILE));
        assert_eq!(slot.offer(&["https://example.invalid/sample.hwp".into()]), Err(LOCAL_FILE));
        assert_eq!(slot.offer(&[]), Err(LOCAL_FILE));
    }

    #[test]
    fn bounded_reader_accepts_document_bytes_and_rejects_large_files_and_directories() {
        let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../tests/fixtures");
        let file = fixtures.join("two-pages.hwp");
        let expected = std::fs::read(&file).unwrap();
        assert_eq!(read_file(&file, expected.len() as u64), Ok(expected));
        assert_eq!(read_file(&file, 1), Err(READ_LIMIT));
        assert!(read_file(&fixtures, MAX_FILE_BYTES).is_err());
        assert_eq!(read_file(&fixtures.join("missing.hwp"), MAX_FILE_BYTES), Err(LOCAL_FILE));
    }
}
