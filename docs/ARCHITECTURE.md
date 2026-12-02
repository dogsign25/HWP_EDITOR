# OpenHWP Editor 아키텍처

## Phase 1 실행 경로

```text
Ubuntu · Tauri 2 · WebKitGTK
  └─ React 파일 선택기 또는 네이티브 파일 드롭 → 사용자 지정 File
        └─ 문서별 전용 Worker
             ├─ 형식 판별 · ZIP/XML 예비 검사
             ├─ rhwp Rust/WASM → Document IR → 조판 → 페이지 목록
             └─ 요청한 쪽 → SVG 문자열 → Blob URL → WebKit 이미지
```

| 경계 | 소유하는 데이터와 책임 |
|---|---|
| apps/desktop/src-tauri | Rust 창, 내장 정적 자산, 배포 CSP, OS에서 들어온 파일 드롭 처리. IPC는 드롭 ID와 연결된 파일 한 개의 읽기만 허용한다. |
| apps/desktop/src/engine/package.ts | 파일 헤더와 패키지 확인. HWPX 엔트리의 선언·실제 길이, CRC, XML 스트림을 검사한 뒤 엔진에 전달한다. HWP 스트림 검증은 rhwp가 담당한다. |
| apps/desktop/src/engine/worker.ts | 원본 바이트로 HwpDocument를 열고 pageCount와 renderPageSvg를 호출한다. 글자 폭 측정에 Worker의 OffscreenCanvas를 쓴다. 작업자는 문서 모델과 조판 상태의 소유자다. pagination.ts에서 rhwp가 계산한 쪽수를 검증하고 읽기 전용 세션의 탐색 범위를 고정한다. |
| apps/desktop/src/engine/index.ts | 비동기 문서 열기, 요청 ID 대응, 제한 시간, 취소와 Worker 해제. 호출자는 파일명·바이트 크기·형식·쪽수 및 쪽 렌더링 핸들을 받는다. |
| apps/desktop/src/App.tsx 및 Reader.tsx | 파일 선택·드롭·교체, 진행·오류, 문서 정보, 쪽 이동, 배율 및 현재 쪽 표시. 새 입력에 실패하면 기존 세션을 유지한다. 쪽 교체·해제 시 Blob URL을 반환한다. |

새 쪽을 요청할 때만 SVG를 만든다. WebKitGTK의 동일 이미지 주소 재사용으로 그림이 누락되는 현상을 피하기 위해 내장 이미지 주소의 MIME 매개변수를 각 화면 이미지 생성 시 구분한다. 캐시의 SVG와 원본 이미지 바이트는 그대로 재사용한다. 배율은 렌더링된 쪽의 표시 크기에 적용하므로 이미 계산한 줄바꿈과 쪽수에 영향을 주지 않는다. XML·CFB·이미지의 내부 레코드를 UI로 보내지 않는다. Worker가 한도를 초과하거나 종료되면 해당 세션의 요청들을 오류로 끝낸다.

문서 세션의 페이지 캐시는 SVG 문자열을 최대 8쪽·32 MiB까지 보관한다. 같은 쪽의 진행 중 요청은 Promise를 공유한다. 가장 오래 사용하지 않은 결과부터 해제하며 문서 종료 시 캐시와 진행 요청 목록을 비운다. 읽기 전용 세션에서는 페이지 내용이 바뀌지 않는다. 편집 연결 시 변경 범위에 대한 캐시 무효화를 추가한다.

쪽 미리보기는 같은 Worker에 보이는 범위와 양옆 한 쪽의 렌더링을 한 번에 한 장씩 요청한다. 본문 표시가 준비되기 전에는 새 미리보기 요청을 시작하지 않는다. 썸네일은 페이지 SVG를 비율에 맞춰 축소하고, 스크롤 범위를 벗어나거나 패널 또는 문서를 닫으면 Blob URL을 해제한다.

파일 선택기는 읽기 핸들을 건네고, Tauri 네이티브 드롭은 일회용 ID로 해당 로컬 파일의 바이트를 건넨다. 브라우저 개발 화면은 DOM 드롭의 `File`을 사용한다. 세 경로는 같은 문서 검사와 Worker를 거친다. [ADR 0002](adr/0002-native-file-drop.md)

## 파일 형식과 모델

HWP 5.x의 CFB에는 FileHeader, DocInfo, BodyText/SectionN과 BinData 등이 있다. FileHeader의 버전·플래그에 따라 스트림을 해석하고, 레코드의 태그·수준·길이 및 예외 길이 필드로 중첩 본문을 읽는다. 문자 모양·문단 모양·테두리와 개체는 DocInfo의 정의를 참조한다. 배포용 문서와 암호 문서는 별도 처리 대상이다. [한컴 HWP 5.0 규격 revision 1.3](https://cdn.hancom.com/link/docs/한글문서파일형식_5.0_revision1.3.pdf)

HWPX의 ZIP 안에서 content.hpf의 manifest가 ID와 리소스 경로를 연결하고 spine이 본문 순서를 지정한다. header.xml은 문서 공통 정의, section XML은 문단·런·표·개체, BinData는 포함 리소스를 제공한다. rhwp 구현은 spine의 항목을 해석하고 해석된 본문이 없으면 파일명 기반 대체 순서를 사용한다. 모든 참조·스키마를 검증하는 기능은 후속 과제다. [한컴의 패키지 설명](https://tech.hancom.com/hwpxformat/) · [rhwp의 content.hpf 처리](https://github.com/edwardkim/rhwp/blob/v0.9.1/src/parser/hwpx/content.rs)

두 경로는 rhwp의 공통 Document와 구역·문단·런·컨트롤·리소스 참조로 수렴한다. 표의 셀과 중첩 문단, 수식과 그림은 엔진 모델에 속한다. 문서 단위는 1인치당 7,200 HWPUNIT이고, 기기·화면 확대와 독립적이다. 메타데이터와 글꼴·스타일 정의를 포함한 IR 전체를 JS로 복사하지 않는다. [rhwp 모델](https://github.com/edwardkim/rhwp/tree/v0.9.1/src/model) · [rhwp 조판·렌더링](https://github.com/edwardkim/rhwp/tree/v0.9.1/src/renderer)

## 편집기로 확장하는 경계

- Phase 2에서 트랜잭션과 논리 선택 범위를 Worker에 추가한다. 커서·선택을 안정 ID와 유니코드 경계에 연결하고, 화면 좌표는 조판 결과를 통해 변환한다. IME 조합은 임시 표시하고 확정 시 한 명령으로 적용한다. 실행 취소·재실행은 본문과 선택을 함께 복원한다.
- 직렬화기는 원본 리소스와 미지원 데이터의 유지 여부를 보고한다. 원본과 임시 출력의 의미적 비교를 통과한 경우에만 같은 형식으로 덮어쓴다. 손실을 설명할 수 없는 입력은 읽기 전용으로 유지한다. [rhwp 쓰기·손실 보고 API](https://github.com/edwardkim/rhwp/blob/v0.9.1/src/serializer/mod.rs)
- Phase 3에서 표와 구역 편집이 레이아웃에 미치는 범위를 계산한다. Phase 4의 인쇄·PDF는 동일 조판 결과를 소비하고, 자동 저장·복구는 원본과 다른 경로를 쓴다. 맞춤법·플러그인 권한 및 확장 포맷은 독립 경계로 추가한다.

제품 선택의 근거는 [ADR 0001](adr/0001-rhwp-worker.md), 단계별 구현 상태는 [기능표](FEATURE_MATRIX.md)에 있다.
