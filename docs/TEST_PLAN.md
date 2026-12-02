# 검증 계획 및 결과

검증일은 2026-12-02다. Ubuntu 24.04.4 LTS x86_64, Rust 1.97.1, Node.js 22.22.0, Vite 7.3.8, rhwp 0.9.1, 시스템 Nanum 글꼴 환경에서 확인했다. Rust 및 GTK 개발 파일은 임시 경로에 준비했다.

## 재현

```sh
cd apps/desktop
npm ci
npm run build
npx playwright install chromium
npm test
cd ../..
cargo build --release --locked --features custom-protocol
cargo test --release --locked --features custom-protocol
```

설치된 Chrome을 사용한 이번 실행에서는 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/google-chrome npm test`를 사용했다. 문서별 입력과 검증 대상은 [자체 표본 설명](../tests/fixtures/README.md)에 있다. 배포 바이너리를 띄우는 방법은 [README](../README.md)에 있다.

| 층 | 이번 실행 결과 | 다룬 기능 |
|---|---|---|
| TypeScript 및 배포 자산 | 통과 | 타입 검사, React·Worker·WASM·라이선스 포함 |
| 브라우저 코드 단위 | 13개 통과 | 파일·Worker·드롭·캐시·썸네일 경계 및 자동 분할의 쪽수·가용 높이 검사 |
| 실제 파일 통합 | 3개 통과 | 암호 보호 파일 거부, 자동 분할 HWP·HWPX의 전체 문단 순서·누락·중복 검사 |
| 브라우저 UI 및 통합 | 15개 통과 | 기존 파일 선택·드롭·열람·닫기, HWP·HWPX 썸네일 픽셀 및 이동, HWPX 40쪽의 스크롤 범위 렌더링 |
| Ubuntu X11 네이티브 UI | WebKitGTK 2.52.6에서 파일 선택 및 드롭 6회 통과 | 각 경로에서 HWPX → HWP → HWPX 열기, 두 번째 쪽 썸네일과 본문의 PNG 픽셀·닫기·원본 바이트 확인 |
| Rust 호스트 | 릴리스 빌드 및 단위 테스트 3개 통과 | 일회용 드롭 ID, 교체·재사용 거부, 로컬 절대 경로 하나만 허용, 읽기 상한과 디렉터리 거부 |

F01-003은 두 번째 쪽에서 닫기, 열기 버튼의 포커스, Worker 종료, 이전 SVG URL 만료, 원본 바이트 동일성, 같은 파일의 첫 쪽 재개방을 검사한다. 교체 파일의 응답과 닫기가 겹칠 때 이전·교체 세션이 함께 해제되는지 확인한다. 파일 쓰기를 대상으로 하는 인수 시험은 편집 단계에서 시행한다.

F01-012는 Chromium에서 실제 HWP와 HWPX 드롭으로 첫 쪽 열기와 문서 교체를 검사한다. 여러 파일, 손상 문서, URL 및 드래그 취소 후 기존 문서를 계속 볼 수 있는지 확인한다. Ubuntu 시험에서는 GTK 원본 창에서 OS 수준으로 두 형식 파일을 놓는다.

F22-016은 양 형식의 실제 썸네일 픽셀, 클릭 이동, 현재 쪽 강조, 패널 닫기 후 URL 해제를 검사한다. 추가 HWPX 40쪽 문서는 테스트에서 rhwp로 생성한다. 마지막 쪽 이동 뒤 화면 근처의 항목만 표시하고 이전 쪽의 이미지 URL을 해제하는지 확인한다.

L-022는 캐시 LRU와 페이지 수·문자열 용량 한도, 동시 요청 병합, 오류 재시도 및 문서 종료를 단위 시험한다. HWP·HWPX 각각에서 본문과 썸네일을 오갈 때 Worker 요청을 관측해 쪽별 한 번의 렌더링으로 재사용하는지 확인한다. 원본 바이트도 대조한다. X11 네이티브 시험은 썸네일에서 2쪽 → 1쪽 → 2쪽을 방문해 캐시된 본문의 PNG를 확인한다. 캐시 32 MiB는 UTF-16 문자열 추정값이며 전체 프로세스 메모리 상한과 다르다.

F08-010은 수동 쪽 나누기가 없는 120개 문단의 HWP·HWPX에서 전체 문단의 순서·중복·누락, 쪽수와 인덱스 한도, 끝 문단 탐색, 확대 후 쪽 유지와 원본 바이트 동일성을 확인한다. 용지 높이를 줄여 같은 본문의 쪽수가 늘고 복원하면 돌아오는지 시험한다. 복잡한 표·각주·다단의 자동 분할과 한컴 기준 PDF의 경계 대조는 후속 검증 대상이다.

## Ubuntu 네이티브 재현

빌드 후 Python GI의 GTK 3·AT-SPI 바인딩과 Xvfb, xauth, xdotool, dbus-run-session을 사용할 수 있는 Ubuntu에서 아래 명령을 실행한다. 테스트는 별도 X11 화면에서 실제 GTK 선택기를 제어하고 WebKitGTK에 표시된 그림 픽셀을 읽는다.

```sh
env -u WAYLAND_DISPLAY XDG_CURRENT_DESKTOP=X11 GTK_USE_PORTAL=0 \
  dbus-run-session -- xvfb-run -a -s '-screen 0 1280x900x24' \
  env LC_ALL=C.UTF-8 GDK_BACKEND=x11 WEBKIT_DISABLE_COMPOSITING_MODE=1 \
  /usr/bin/python3 tests/native_smoke.py
```

가상 화면에서는 소프트웨어 합성을 사용했다. Wayland와 데스크톱 포털 경로는 별도로 검증한다. 같은 PNG를 포함한 두 번째 앱 입력의 그림이 WebKitGTK에서 누락되는 현상을 양 형식 순서에서 재현했다. SVG에서 이미지 주소를 구분한 뒤 연속 세 번의 픽셀 검사에 통과했다.

같은 명령에서 스크립트에 `--drop`을 전달하면 GTK 파일 선택기 대신 별도 GTK 원본 창으로부터 로컬 파일 드래그를 수행한다.

`--thumbnails`를 추가하면 두 번째 쪽 썸네일을 눌러 이동하고, 미리보기 영역과 본문 영역에서 각각 내장 PNG를 확인한다. 두 옵션은 함께 사용할 수 있다.

스크립트의 `--flow` 옵션은 네이티브 드롭으로 기본 본문의 자동 분할 표본 두 형식을 열어 3쪽 탐색과 썸네일로 첫 쪽 돌아오기를 확인한다.

## 독립 호환성 입력

테스트용 공개 문서는 배포 소스에 포함하지 않았다. Chromium 앱에서 사용자가 파일을 선택한 경로로 열었다. 화면 네트워크 관측 범위는 로컬 preview 기원으로 제한됐다.

| 표본 | SHA-256 | 관측 |
|---|---|---|
| 한컴 HWP 형식 설명서 revision 1.3의 HWP 원본 | `f21edf2138e134702366f2fb6a2ab082b05c6dcb42216ec4fa2575ed292efd1d` | 71쪽, 1쪽 제목 및 이미지 2개, 36쪽 표 셀 영역, 71쪽 발행처 확인 |
| rhwp 공개 샘플 basic-table-01.hwpx, Hancom Office Hangul 11.0.0.8969에서 작성 | `8d9df52bb09803fa1754317360e27709621555b3e1163a0d7eb4ad9abab5b26b` | 1쪽, 셀 영역 12개 및 숫자 1–12 확인 |

[한컴 공개 문서 HWP](https://cdn.hancom.com/link/docs/한글문서파일형식_5.0_revision1.3.hwp) · [HWPX 표 샘플](https://github.com/edwardkim/rhwp/blob/v0.9.1/samples/hwpx/basic-table-01.hwpx)

## 다음 단계 검증

- 읽기 호환성은 같은 한컴 버전·용지·글꼴로 만든 기준 PDF와 쪽수, 문단·글자 좌표, 줄바꿈, 셀·그림 경계, 번호와 수식 위치를 비교한다. 다단·각주·수식·복합표·다중 구역의 말뭉치가 필요하다.
- Phase 2는 문자 입력, IME, 이동 및 범위, 글자·문단 서식과 undo/redo를 엔진과 UI에서 시험한다. 무수정 사본과 편집된 사본 각각에 대해 파싱된 내용·서식·참조 보존을 검사한다. 임시 파일 검증 실패의 원본 해시도 확인한다.
- X11과 Wayland를 각각 실제 세션에서 검증한다. IBus/Fcitx5 조합, 화면 배율, 보조기기와 100·1,000쪽 입력의 열기 지연, 메모리, 스크롤 및 편집 성능을 측정한다. 기준 PDF 대조, 네이티브 Wayland, 입력 지연·대용량 실측, 배포 패키지는 현재 미검증 범위다.

이번 실행에서 X11 GTK 선택기 자동화는 파일 경로 입력 후 선택기가 닫히지 않아 시간 초과됐다. Chromium 파일 선택은 통과했고 X11 문서 경로는 네이티브 드롭으로 검사한다. 네이티브 선택기의 이번 실행은 미통과로 기록한다.

자동 분할 표본의 네이티브 드롭은 HWP와 HWPX 모두 3쪽 탐색·썸네일 복귀·닫기에 통과했다. 이어 기존 2쪽 문서의 HWPX → HWP → HWPX 드롭·PNG·썸네일·닫기 회귀 3회가 통과했고 전체 실행은 종료 코드 0으로 끝났다.
