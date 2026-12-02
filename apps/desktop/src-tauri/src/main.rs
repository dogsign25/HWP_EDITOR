// 본 제품은 한컴의 HWP 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
mod file_drop;

use std::sync::Mutex;

fn main() -> tauri::Result<()> {
    tauri::Builder::default()
        .manage(Mutex::new(file_drop::DropSlot::default()))
        .on_window_event(file_drop::notify)
        .invoke_handler(tauri::generate_handler![file_drop::read_dropped_document])
        .run(tauri::generate_context!())
}
