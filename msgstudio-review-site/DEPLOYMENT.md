# 화면 검토용 공유 사이트 배포 기록

- 배포일: 2026-10-21 (Asia/Seoul)
- 공유 주소: https://msgstudio.workspace-478582.chatgpt.site/#home
- 접속 범위: 링크를 가진 누구나, 로그인 불필요
- 원본 화면: http://127.0.0.1:4173/#home
- 관리자: http://127.0.0.1:4174/admin/ (이 Mac 내부, 지정 계정 + OTP)
- 관리자 프로그램·DB·OTP 키·초안은 공유본에 포함하지 않습니다.
- 공개 주소의 /admin/, /api/auth/status, /.data/studio.sqlite, /.data/auth.key 경로에서 404를 확인했습니다.
- 공개 홈페이지·CSS·로고는 인증 없이 HTTP 200을 확인했습니다.
- 브라우저에서 실제 공개 홈페이지 표시를 확인했습니다.
- 관리자에서 수정한 내용은 이 정적 공유본에 자동 반영되지 않습니다.

배포된 버전의 메타데이터:

```json
{
  "date": "2026-10-21",
  "url": "https://msgstudio.workspace-478582.chatgpt.site/#home",
  "project_id": "appgprj_6ad8395b80cc8191940fe70ac9c09eef",
  "version_id": "appgprj_6ad8395b80cc8191940fe70ac9c09eef~appgver_1d6606a8ed348191910d30053ed0270a",
  "deployment_id": "appgdep_6ad83a31a8ec8191825f3b6211a351a1",
  "commit_sha": "b199048fd64de480fd0a3e898c1a0a88277bf780",
  "access_mode": "public"
}
```

이 문서는 배포 후 생성한 로컬 인계 기록이며 공개 정적 파일에는 포함되지 않습니다.

2026-10-21: 사이트 주소 라벨을 msgstudio로 변경했습니다. 사이트 ID와 공개 범위는 유지합니다.
