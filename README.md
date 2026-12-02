# OpenHWP Editor

Ubuntu에서 HWP 5.x와 HWPX의 한글 본문, 표, 포함 그림을 열어보는 오프라인 읽기 전용 데스크톱 앱이다. 파일 선택과 끌어 놓기, 쪽 탐색, 배율 조절, 문서 정보, 파일 닫기를 제공한다. 이번 버전의 구현 범위는 Phase 1이다.

본 제품은 한컴의 HWP 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.

## 빌드

Ubuntu 24.04 LTS x86_64에서 Node.js 22.12 이상과 현재 Rust stable 툴체인, C 빌드 도구, pkg-config, GTK 3 및 WebKitGTK 4.1 개발 패키지를 준비한다. Ubuntu 패키지 이름은 `build-essential`, `pkg-config`, `libwebkit2gtk-4.1-dev`이다. 한글 표시에는 Nanum 또는 Noto CJK처럼 한국어 글리프가 있는 시스템 글꼴을 사용한다. [Tauri Linux 준비 사항](https://v2.tauri.app/start/prerequisites/)

저장소 루트에서 아래 명령을 실행한다. 첫 빌드는 npm과 Cargo 의존성을 받는다. 릴리스 바이너리에 UI와 WASM이 내장된다.

```sh
cd apps/desktop
npm ci
npm run build
cd ../..
cargo build --release --locked --features custom-protocol
```

## 실행

```sh
./target/release/openhwp-editor
```

**파일 열기** 또는 `Alt+O`로 파일을 선택하거나 파일 관리자에서 문서 파일 하나를 앱 창에 끌어다 놓는다. 탐색 버튼과 쪽 번호로 이동하며, **화면 배율**에서 쪽 너비 맞춤·쪽 전체 맞춤·정해진 확대율을 선택할 수 있다. **파일 닫기**는 열람 화면을 닫고 같은 창에서 다른 파일을 열 수 있는 상태로 돌아간다.

**쪽 미리보기**를 열어 문서의 축소 그림을 탐색한다. 강조된 항목이 현재 쪽이며 다른 그림을 누르면 해당 쪽으로 이동한다.

개발 시에는 `cd apps/desktop && npm run tauri -- dev`를 사용한다.

## 테스트와 문서

```sh
cd apps/desktop
npm run build
npx playwright install chromium
npm test
```

이미 설치된 Chromium 계열 브라우저는 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`로 지정할 수 있다. Rust 호스트 빌드 및 테스트, 표본 출처와 실행 결과는 [테스트 계획](docs/TEST_PLAN.md)에 기록한다.

- [요구사항](docs/PRD.md) · [아키텍처](docs/ARCHITECTURE.md) · [로드맵](docs/ROADMAP.md)
- [기능 현황](docs/FEATURE_MATRIX.md) · [호환성](docs/COMPATIBILITY.md) · [보안](docs/SECURITY.md)
- [변경 기록](CHANGELOG.md) · [프로젝트 라이선스](LICENSE) · [제3자 고지](docs/THIRD_PARTY_LICENSES.md)
# HWP_EDITOR
