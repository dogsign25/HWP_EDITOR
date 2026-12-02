# 문서 열람 회귀 자료

`two-pages.hwp`와 `two-pages.hwpx`는 이 프로젝트에서 작성한 한국어 문자열, 2행 2열 표, 단색 1픽셀 PNG, 쪽 나누기를 담은 문서다. 입력 문서는 rhwp 0.9.1의 공개 생성 API와 내장 빈 문서 템플릿으로 만들었다. 프로젝트가 작성한 자료는 루트 LICENSE를 따른다. rhwp의 코드와 템플릿 고지는 @rhwp/core의 MIT LICENSE 및 notices에 있다. 상용 글꼴 파일은 포함하지 않는다.

첫 쪽은 ‘문서 열람 검증’, 두 번째 쪽은 ‘두 번째 쪽’과 셀 값 ‘항목 / 결과 / 표 내용 / 정상’ 및 붉은 정사각형을 포함한다. 각 형식에서 독립적으로 파일을 선택하고 두 쪽의 렌더링을 검사한다. 한컴에서 출력한 기준 문서와 비교하는 시험은 별도로 관리한다.

```sh
cd apps/desktop
npm ci
node scripts/generate-fixtures.mjs
```

재생성 스크립트는 이 두 파일을 교체한다. 뷰어 앱에는 문서 생성·저장 API를 노출하지 않는다.


`automatic-flow.hwp`와 `automatic-flow.hwpx`는 ‘자동 페이지 검증 000’부터 ‘자동 페이지 검증 119’까지 120개 문단을 담는다. 수동 쪽 나누기와 구역 나누기를 추가하지 않았다. HWPX의 모든 pageBreak 값은 0이다. 같은 rhwp 0.9.1 API와 빈 문서 템플릿으로 생성했고 위와 같은 프로젝트·엔진 고지를 따른다.

```sh
cd apps/desktop
node scripts/generate-flow-fixtures.mjs
```
