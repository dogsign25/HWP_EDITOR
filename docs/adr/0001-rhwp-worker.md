# ADR 0001 · rhwp 릴리스 의존성과 문서별 Worker

2026-12-02 채택. Ubuntu 네이티브 호스트는 Tauri 2, UI는 React·TypeScript·Vite, 문서 코어는 rhwp 0.9.1의 Rust/WASM 배포본을 사용한다. 제품 코드는 MIT로 배포한다.

| 검토 항목 | 판단 근거 |
|---|---|
| 고정 npm 배포본 | Rust 파서·조판·SVG 렌더러와 TS 선언, WASM, 고지 묶음이 함께 배포된다. 브라우저 회귀 시험과 Linux 앱이 동일 바이트를 실행한다. WASM 파일과 폰트 대체 정책을 고려한 실기 검증이 필요하다. |
| 네이티브 Rust 의존성 | Cargo API를 쓰면 프로세스 자원 통제와 native 렌더링 선택이 가능하다. 문서 핸들·IPC·비동기 수명 관리가 더 필요하다. 대용량 성능·글꼴 측정 결과를 근거로 재검토한다. |
| 포크와 독립 구현 | 손실 보고나 렌더링에 공개 API로 해결할 수 없는 문제가 생기면 검토한다. 현재 두 형식의 이미 구현된 파서와 회귀 자료를 장기 동기화하는 비용이 크다. |

버전별 공개 API·소스 및 테스트를 다음 경계에서 검토했다.

- 파서는 CFB/ZIP을 HWP와 HWPX용 경로로 나누고 Document로 가져온다. HWP5 본문 압축 해제 예산 및 HWPX 패키지 내부 검사도 엔진에 있다. [파서](https://github.com/edwardkim/rhwp/blob/v0.9.1/src/parser/mod.rs)
- 편집 명령·질의는 DocumentCore에 있다. writer는 형식별 직렬화와 ContentLossReport를 제공한다. 이 릴리스에서 편집·저장 명령은 공개하지 않는다. [코어](https://github.com/edwardkim/rhwp/tree/v0.9.1/src/document_core) · [직렬화](https://github.com/edwardkim/rhwp/tree/v0.9.1/src/serializer)
- renderer의 composer, layout, pagination, svg가 글자와 표의 흐름·쪽별 장면을 계산한다. Skia 네이티브 빌드와 상용 글꼴 재배포는 현재 필요하지 않다. Worker에서는 WebKit 글꼴 메트릭과 시스템 글꼴에 의존한다. [렌더러](https://github.com/edwardkim/rhwp/tree/v0.9.1/src/renderer)
- upstream에는 Rust 단위·통합 및 Studio 회귀 자료가 있다. 이 앱의 인수 시험은 자체 fixture와 실제 HWP/HWPX 파일에 대해 별도로 수행한다. [업스트림 테스트](https://github.com/edwardkim/rhwp/tree/v0.9.1/tests) · [릴리스](https://github.com/edwardkim/rhwp/releases/tag/v0.9.1)

엔진은 번들에 포함하므로 최초 빌드 후 앱 열람에는 서버가 필요 없다. 런타임의 측정·표시 차이와 파서의 자원 제한은 [호환성](../COMPATIBILITY.md), [보안](../SECURITY.md)에서 추적한다.
