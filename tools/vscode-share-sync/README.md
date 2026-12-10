# MSGSTUDIO GitHub Preview

VS Code의 `msgstudio333-stack/MSGSTUDIO-OFFICIAL-SITE [GitHub]` 작업 공간에서 저장한 공개 HTML·CSS를 기존 로컬 자동 반영 서버에 전달합니다. Git 저장소를 로컬로 clone하지 않습니다.

## 실행 흐름
1. 기존 로컬 서버를 실행합니다: `cd "/Users/msgstudio/Downloads/msgstudio/msgstudio-review-site" && npm run dev`
2. `http://127.0.0.1:4177/share/`에서 관리자 연결을 유지합니다.
3. 이 확장을 설치한 GitHub 원격 작업 공간에서 HTML·CSS를 저장합니다.
4. 확장이 VS Code 파일시스템으로 저장본을 읽어 로컬 공개 원본에 전달합니다. 기존 서버가 검사 후 공유 화면을 갱신합니다.

저장 시 공유 **미리보기**를 업데이트합니다. GitHub 커밋은 별도입니다. GitHub에 변경 이력을 남기려면 Source Control에서 Commit하세요. 공유 화면 반영은 테스트 시간이 추가될 수 있습니다.

## 명령
- `MSGSTUDIO: Sync GitHub HTML/CSS`: 저장된 HTML·CSS를 다시 확인합니다.
- `MSGSTUDIO: Show Shared Preview Status`: 출력 로그와 연결 페이지를 엽니다.
- 출력 패널: `MSGSTUDIO GitHub Preview`

## 범위
정확히 지정된 GitHub 작업 공간과 allowlist.json의 기존 공개 HTML·CSS만 전달합니다. 영상, JavaScript, 관리자·서버 코드, 인증 키, DB, 환경변수는 전송하지 않습니다. 아직 저장하지 않은 문서는 최초 동기화에서 제외합니다.

로컬 파일도 별도로 변경된 경우 덮어쓰지 않고 충돌을 알립니다. 서버를 재시작하면 관리자 연결이 다시 필요합니다. 브라우저에는 공개 페이지를 유지하고, 원격 편집 작업 공간에서 계속 편집하면 됩니다.

## 로컬 설정
- `msgstudio.preview.localProjectPath`: 로컬 빌드 폴더. 기본값 `/Users/msgstudio/Downloads/msgstudio`.
- `msgstudio.preview.nodePath`: Node 실행 파일. 기본값 `/usr/local/bin/node`.
- 4178 포트는 확장이 시작하는 loopback 연결 서버입니다. 기존 4177 서버와 관리자 세션을 재사용합니다.
- 확장이 비활성화되면 자신이 시작한 연결 프로세스를 종료합니다.

## 개발
`node --test bridge.test.cjs`로 연결 테스트를 실행합니다. `python3 pack.py /private/tmp/msgstudio-github-preview.vsix`로 로컬 설치 파일을 만듭니다. 설치 파일·로그·인증 정보는 GitHub에 올리지 않습니다.
