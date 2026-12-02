# ADR 0002 · 네이티브 파일 드롭

2026-12-02 채택. F01-012를 위해 Linux 앱은 Tauri 창의 드롭 이벤트를 사용한다. Ubuntu 24.04의 WebKitGTK 2.52.6에서 GTK 원본 창으로부터 파일을 놓아도 HTML 드롭의 `DataTransfer.files`로 들어오지 않는 동작을 재현했다. 브라우저 개발 화면은 HTML 드롭을 사용할 수 있어 두 입력 경로 모두 동일한 Worker 열기 함수에 연결했다. [WebKitGTK 이슈](https://bugs.webkit.org/show_bug.cgi?id=323277) · [Tauri 드롭 설정](https://v2.tauri.app/reference/config/#dragdropenabled)

Tauri는 주 창에 놓인 로컬 절대 경로 한 개를 보류하고 React에 파일명과 일회용 ID를 보낸다. 창의 문서 읽기 명령이 해당 ID를 제시하면 보류 건을 소비하고, 별도 스레드에서 일반 파일의 바이트를 64 MiB 한도까지 읽는다. 새 드롭은 이전 ID를 무효화한다. 프런트엔드의 읽기 요청에는 경로 인수가 없으며 범용 파일 시스템 권한도 추가하지 않았다. 파일 선택과 드롭에 동일한 형식·패키지 검사와 실패 처리, 취소 동작을 적용한다.

Rust 호스트에서 이미 Tauri의 잠금 파일에 있던 `libc` 0.2.191과 `serde_json` 1.0.154를 직접 사용한다. 각각 비차단 파일 열기와 파일명 안전 직렬화에 필요하다.
