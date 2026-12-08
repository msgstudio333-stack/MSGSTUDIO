# MSGSTUDIO — Tasty Everything

Figma의 **MSGSTUDIO official website**를 분석해 구성한 반응형 정적 웹사이트입니다.

## 실행

`index.html`을 브라우저에서 열거나 VS Code Live Server로 실행하세요. 별도 설치·빌드는 필요 없습니다.

로컬 서버를 사용한다면 프로젝트 폴더에서 다음을 실행하세요.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

브라우저 주소: `http://127.0.0.1:4173`

## 구성

- `index.html`: Home → About → Design → Content → Goods → Contact
- `styles.css`: 디자인 토큰, 화면 구성, 3열·2열·1열 반응형 규칙
- `script.js`: 전체 메뉴, 필터, 프로젝트 바로가기, SVG 비율 유지
- `assets/`: Figma에서 다운로드한 원본 SVG 8개
- [설계 문서](docs/design-plan.md): 톤앤매너 분석, 정보 구조, 반응형 규칙, 원본과 달라진 점, 등록할 콘텐츠

## 수정 위치

- 색상·여백: `styles.css`의 `:root`
- 소개·서비스·제안 문구: `index.html`의 해당 섹션
- 프로젝트: `.project` 요소, `data-category` 값, `.project-index` 링크
- 대표 이미지: `.project-image` 안을 실제 `<img>`로 교체하고, 이미지 스타일에 `width: 100%; height: 100%; object-fit: cover;` 적용. `.figma-asset`의 원본 로고·그래픽에는 적용하지 않기
- 연락처: Contact에 공식 이메일 또는 문의 URL 등록. 소셜 링크는 확인 후 추가

프로젝트 이미지·상세 설명·공식 문의 채널은 원본에 없어 등록 예정으로 표시했습니다. Content·Goods는 소개용 준비 상태이며, 결제·계정·문의 전송 서버는 포함하지 않습니다. 현재 작업은 로컬 코드이며 온라인에 배포하지 않았습니다.
