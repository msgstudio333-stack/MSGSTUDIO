# MSGSTUDIO Official Site

MSGSTUDIO 홈페이지와 관리자 CMS의 소스 저장소입니다. GitHub 저장소는 비공개로 운영하고, 기존 공개 홈페이지의 배포와는 별도로 관리합니다.

## 실행 환경

- Node.js 24 이상
- GitHub 저장소에 접근할 수 있는 계정 또는 Codex 연결

저장소 최상위에서 다음 명령을 실행합니다.

```sh
npm --prefix msgstudio-review-site ci
npm run dev
```

기본 미리보기 주소는 `http://127.0.0.1:4177`입니다. 서버가 표시한 실제 주소를 사용하세요. 미리보기 관리자 데이터는 일회용 테스트 저장소이며 실제 운영 계정 및 데이터와 별개입니다.

## 수정 위치

- 최상위 HTML·CSS·JavaScript 및 `assets/`: 공개 화면의 수정 원본
- `msgstudio-review-site/studio/`: 관리자 편집 화면과 공유 렌더러
- `msgstudio-review-site/worker/`: 인증·CMS·뉴스·문의 API
- `msgstudio-review-site/db/`, `drizzle/`: 데이터베이스 스키마와 마이그레이션
- `msgstudio-review-site/tests/`: 기존 기능 검증
- `msgstudio-review-site/site/`: 빌드 시 공개 화면 원본에서 갱신되는 복사본

최상위 공개 화면을 수정하면 빌드가 `site/`에 반영합니다. 두 위치를 서로 다르게 수정하지 마세요. 프로젝트의 로컬 폴더명은 고정되어 있지 않습니다.

## 검증

```sh
npm run validate
```

빌드와 공개 파일 검사, 전체 자동 테스트를 순서대로 실행합니다. 빌드 결과는 `msgstudio-review-site/dist/server/index.js`에 생성됩니다.

## Codex에서 작업

연결된 GitHub 저장소 `msgstudio333-stack/MSGSTUDIO-OFFICIAL-SITE`의 최신 커밋을 작업 기준으로 사용합니다. 요청 범위에 맞춰 수정한 뒤 검증하고 GitHub에 반영합니다. Codex Cloud를 쓰는 경우 저장소 선택과 실행 환경 설정은 해당 작업에서 별도로 확인해야 합니다.

이 저장소에 커밋하거나 PR을 만드는 것만으로 현재 ChatGPT Sites 홈페이지가 자동 배포되지는 않습니다. 기존 사이트의 배포는 별도 작업입니다.

## 데이터와 배포 설정

운영 관리자 데이터는 D1, 업로드 파일은 R2에 있습니다. 저장소에는 서버 소스와 스키마만 포함합니다. `.data/`, 인증 키, 비밀번호, 토큰, DB 백업은 올리지 않습니다.

`msgstudio-review-site/.openai/hosting.json`과 `.openai/share.json`은 기존 사이트를 식별하는 설정입니다. 프로젝트 ID·D1·R2 연결을 임의로 변경하지 마세요. 기존 관리자 접근 정책과 검색 제외 설정도 유지합니다.

기존 로컬 관리자 실험용 `msgstudio-admin-review/`는 업로드하지 않습니다.
