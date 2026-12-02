# 제3자 코드 및 리소스

본 제품은 한컴의 HWP 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다. [한컴 공식 사용 조건](https://license.hancom.co.kr/support/downloadCenter/hwpOwpml)

| 구성 요소 | 버전과 라이선스 |
|---|---|
| rhwp | `@rhwp/core` 0.9.1, MIT, Edward Kim. npm 배포본의 `LICENSE`와 `notices/`에 포함 코드·폰트 등 추가 고지가 있다. [릴리스 및 소스](https://github.com/edwardkim/rhwp/releases/tag/v0.9.1) |
| React · React DOM | 19.3.0, MIT. Scheduler의 고지도 포함한다. [React 고지](https://github.com/facebook/react/blob/main/LICENSE) |
| fflate | 0.8.2, MIT. [저장소](https://github.com/101arrowz/fflate) |
| saxes · xmlchars | 6.0.0 ISC 및 2.2.0 MIT. [saxes ISC 원문](https://github.com/lddubeau/saxes/blob/v6.0.0/LICENSE) |
| Tauri | Rust 호스트 2.13.0, MIT 또는 Apache-2.0. [Tauri 소스](https://github.com/tauri-apps/tauri) |
| libc · serde_json | Rust 호스트의 기존 잠금 의존성 0.2.191 및 1.0.154. 둘 다 MIT 또는 Apache-2.0. [libc](https://github.com/rust-lang/libc) · [serde_json](https://github.com/serde-rs/json) |
| Vite · TypeScript · Playwright | 개발 도구. 잠금 파일에서 설치 버전을 추적한다. |

프런트엔드 빌드는 런타임 JS 및 rhwp 고지를 `apps/desktop/dist/licenses/`에 포함한다. Rust 호스트의 의존성 버전과 체크섬은 Cargo.lock에서 관리한다. Linux 시스템 구성 요소의 고지는 설치된 배포판 패키지에 있다. DEB·AppImage 배포 전에 배포 파일 전체의 의존성·폰트 고지 및 임시 제품명을 추가로 점검한다.

[자체 문서 표본](../tests/fixtures/README.md)은 테스트에 포함한다. 공개 형식 설명서와 외부 호환성 문서는 출처를 기록하고 테스트용으로만 사용했다.
