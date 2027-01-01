# RoboBackup Studio 문서 (Documentation Index)

Windows **Robocopy** 전용 GUI 백업 관리자 및 **C# WPF (MVVM)** 프로젝트 문서 모음입니다.

---

## 📁 문서 목차

1. [C# WPF MVVM 아키텍처 및 구현 가이드](./WPF_MVVM_ARCHITECTURE.md)
   - Robocopy 기반 백업 앱의 핵심 장점, MVVM 패턴 구조, 실시간 스트림 파싱 코드 예시 및 UAC/경로 공백 주의사항

2. [개발 언어 및 아키텍처 추천서](./CSHARP_WPF_RECOMMENDATION.md)
   - 윈도우 환경에서 Robocopy 백업 앱 개발 시 **C# + WPF + MVVM**을 추천하는 핵심 이유
   - Electron, Python(PyQt) 대비 초경량 메모리 및 실행 속도 비교

3. [Robocopy 종합 스위치 & 고급 플래그 레퍼런스 가이드](./ROBOCOPY_FLAGS_GUIDE.md)
   - 5대 핵심 카테고리 (보안/권한, 성능/대역폭, 정밀필터링, 실시간감시, NAS호환성) 전체 플래그 상세 해설
   - 실무 추천 5대 엔터프라이즈 마스터 프리셋 조합 수록

4. [NAS / 네트워크 공유 자격 증명(로그인 인증) 가이드](./NAS_AUTHENTICATION_GUIDE.md)
   - Windows 자격 증명 관리자(`cmdkey`) 및 SMB 세션(`net use`) 2중 인증 아키텍처
   - NAS 일체형 배치 스크립트(.bat) 생성 및 네트워크 진단

5. [윈도우 작업 스케줄러(Task Scheduler) 연동 가이드](./TASK_SCHEDULER_GUIDE.md)
   - 사용자 지정 작업 이름(Task Name) 다중 관리 지원
   - `schtasks.exe` CLI 자동 생성, 관리자 권한(`HIGHEST`), 정기 백업 & 자동정리 무인 실행

6. [순수 창작 코어 및 안전성 엔진 아키텍처 명세서](./CORE_DLL_ARCHITECTURE.md)
   - RoboBackup Studio 5대 활성 코어 엔진(`RoboDiffEngine`, `RoboVssProvider`, `RoboSyncWatch`, `RoboTimeMachineRestoreService`, `RoboSnapshotRetentionService`), 안전·탐색·업데이트 엔진(`RobocopyCommandBuilder`, `BackupSafetyValidator`, `RobocopyExitCodeAnalyzer`, `NasDiscoveryService`, `SelfUpdateService`) 및 프로필·다국어·알림 서비스 심층 설계 명세

7. [패치 및 릴리즈 노트](./PATCH_NOTES.md)
   - 프로젝트 버전별 업데이트 내역 (v1.0.0 ~ v2.27.4) 및 기능 변경 이력

8. [오픈소스 라이선스 고지](./THIRD_PARTY_LICENSES.md)
   - MIT, Lucide Icons, OS 내장 유틸리티 및 개발자 정보

9. **영문 자동 빌드 스크립트 (`build.bat`)**
   - `docs/PATCH_NOTES.md` 내 최신 버전 태그(예: `v2.27.4`)를 파싱하여 `RoboBackupStudio_v2.27.4_Portable.exe` 및 Inno Setup 설치 파일(`RoboBackupStudio_v2.27.4_Setup.exe`) 자동 컴파일 및 패키징

10. [구글 블로거 포스팅 가이드 - 작성 모드 (서식 있는 텍스트)](./GOOGLE_BLOGGER_COMPOSE_MODE.md)
    - 구글 블로거(Blogger / Blogspot) 시각적 편집기(작성 모드)에 바로 복사하여 붙여넣을 수 있는 마크다운 및 서식 문서

11. [구글 블로거 포스팅 가이드 - HTML 편집 모드](./GOOGLE_BLOGGER_HTML_MODE.html)
    - 구글 블로거 `< > HTML 보기` 탭에 바로 붙여넣어 사용하는 인라인 스타일 적용 완벽 호환 반응형 카드 HTML 템플릿

12. [단위 테스트 시나리오 명세서](./TEST_SCENARIOS.md)
    - 1~8단계 통합 스위트(`TS-01 ~ TS-75`) — TypeScript(`npm test`) · C# xUnit(`dotnet test`) · GitHub Actions Windows CI(`.github/workflows/windows-ci.yml`) 검증 기준

---

## 🚀 프로젝트 개요 (v2.27.4)
- **앱 이름**: RoboBackup Studio
- **목적**: Windows 기본 내장 백업 유틸리티인 `Robocopy.exe`를 **C# .NET 8 WPF 주력 데스크탑 앱**으로 안전하게 제어(React 웹 앱은 5-탭 레이아웃 및 로직 검증 프리뷰 전용)하며, 순수 C# 코어 엔진·헤드리스 CLI·DPAPI 암호화 저장소 및 안전·보안 검증 스위트로 무중단·초고속·무결점 백업을 실현합니다.
- **주요 기능**:
  - **4차 정밀 감사 버그 10건 일괄 수정 (`v2.27.4`)**: `/MIR` 사전 검증(/L) 앵커 매칭 및 콤마/단위 파싱, `profiles_v1.json`/`ui_prefs.json` 원자적 저장, 스냅샷 정리 `ReadOnly` 해제, CLI 스냅샷 실패 이력/붙은 단위(`512.0m`) 파싱, 비재시도 오류 시 실패 건수 보존, VSS 타임아웃 트리 종료/`IsActive` 가드, `RoboSyncWatch.IsRunning` 동기화, 소실 파일 재시도 반복 차단
  - **3차 정밀 감사 버그 6건 일괄 수정 (`v2.27.3`)**: VSS 파이프 비동기 드레인·타임아웃 트리 종료·오류 보존, `RoboDiffEngine` UTC/`ReparsePoint`/`/XF`·`/XD` 적용, 스냅샷 비교 `ReparsePoint` 제외, 업데이터 PID CSV 정확 매칭·레거시 `sc` 제거, 다중 프로세스 고유 `.tmp` 원자적 저장, 이력 `TotalBytesCopied` 드라이런 제외
  - **2차 정밀 감사 버그 8건 일괄 수정 (`v2.27.2`)**: 스냅샷 폴더명 포맷 통합(`yyyy-MM-dd_HHmmss` · `yyyyMMdd_HHmmss` · `_NN`), `RoboSyncWatch` `InvokeAsync` 및 예외 안전 트리거, CLI UNC/NAS 사전 점검(`cmdkey` 안내) 및 `--prune` 실패 반영, 복원 스캔 `ReparsePoint` 제외, 하드링크 계획 `/XD` 사전 가지치기, `BackupRunLock` TOCTOU 제거, `schtasks` `ExitCode` 검증
  - **정밀 감사 버그 9건 일괄 수정 (`v2.27.1`)**: 프로필 전환 `Threads` 보존(`IsMt16` 순서 교정), 스냅샷 실패 `BackupRunLock` 누수 차단, `/MIR`+스냅샷 저장소 루트 오탐 방지, GUI 원시 로그 파일 저장(`📄 로그 보기` 연동), `[#N]`/콤마 크기 변경 우선 추출, 크롤러 `SplitFilterPatterns` 통일, CLI 사전 검증 10분 타임아웃 및 실패 차단(`ExitCode=16`), 무결성 우선 매칭 파일명 충돌 제거, 스케줄러 조회 사용자 지정 작업 이름 지원
  - **운영 신뢰성 & 불변 하드링크 스냅샷 (`v2.27.0`)**: 크로스 프로세스 실행 락(`BackupRunLock`, 충돌 시 `ExitCode=17`), 전체 43개 옵션 무손실 `RobocopyOptionsJson` 저장/복원, `/MIR` 대량 삭제·랜섬웨어 가드(기본 `20%` / `500건`, CLI 차단 `ExitCode=18`), 변경 없음 파일 전용 Win32 `CreateHardLinkW` 증분 스냅샷, 변경·최신 파일 우선 SHA-256 샘플링, `RoboSyncWatch.Error` 방어, Tab 4 단일 통합(복원+비교+GFS+로그 뷰어), Tab 3 실시간 `schtasks` 상태 조회
  - **무인 자동화 & 자동 복구 (`v2.26.0~v2.26.1`)**: 공유 전역 자동화·GFS 보존 정책(`automation_policy_v1.json` / `localStorage`, 탭 간 실시간 동기화), 작업 스케줄러 헤드리스 CLI 기본 등록 + `.bat` 자동 폴백(Auto VSS 활성 시 `.bat` 안전 폴백, 등록 전 프로필 즉시 저장), 단일 GUI/CLI 백업 완료 후 UI 스레드 안전 자동 SHA-256 검증(`/XF`·`/XD` 제외 규칙 준수) & 실패/불일치 파일 제한 재시도(`FailedFileRetryService`, 최대 0~2 라운드, 한/영 로그 분석·디렉터리 오류 보호), Tab 4 타임머신/운영 허브 통합 및 레거시 PowerShell 정리 접이식 수납
  - **운영 안정화 허브 · 헤드리스 CLI & CI (`v2.25.0~v2.27.4`)**: 스냅샷 폴더 자동 생성(`YYYYMMDD_HHMMSS`, 옵트인), `Program.cs` 무인 CLI(`--run-profile`, `--run-queue`, `--snapshot`, `--verify-hash`, `--prune`, `--dry-run`, OEM/CP949 로그 파싱·4시간 타임아웃·`CustomFlags` 전달), 무의존성 Windows DPAPI(`crypt32.dll`) 웹훅 암호화 저장소, `DriveInfo` 여유 공간 점검 및 로그 로테이션, SHA-256 무결성 검증/실패 파일 추출, 영구 실행 이력(`history_v1.json`, 최대 500건, 드라이런 제외 성공률·누적 용량, CSV 내보내기) 및 GitHub Actions Windows CI
  - **5-탭 통합 워크플로우 (`v2.24.0~v2.27.4`)**: ① 백업 프로필 설계(Pre-flight Diff + Auto VSS + DPAPI 웹훅) → ② 라이브 동기화 → ③ 백업 스케줄러(`schtasks` CLI 기본/`.bat` 폴백 + 실시간 상태 조회 + `RoboSyncWatch` + CLI 빌더) → ④ 타임머신 & 자동정리(복원/비교 + 증분 스냅샷/GFS 보존 + 운영/자동 복구 허브/로그 뷰어 + 접이식 레거시 자동정리) → ⑤ 도움말 & 라이선스
  - **다중 백업 프로필 · 순차 실행 큐 & KO/EN 실시간 다국어 전환 (`v2.21.0~v2.24.0`)**: 작업별 독립 NAS/스케줄 프로필 관리, 오류 건너뛰기(`continue-on-error`) 순차 실행 큐, 실패·건너뜀 작업만 원클릭 큐 재시도, 비밀번호 제거 JSON 내보내기/가져오기 및 한국어/영어 헤더 즉시 전환
  - **타임머신 스냅샷 브라우저 · `/L` 안전 복원 마법사 & 이중 스냅샷 트리 비교 (`v2.22.0~v2.24.0`)**: Tab 4 통합 환경에서 `yyyy-MM-dd_HHmmss` 스냅샷 탐색, 차이 하이라이트 배지/용량 변화량, 5-비트 종료코드 비트마스크 `/L` 드라이런 검증 후 복원 확정 및 `.bak_*` 자동 보존, A ⇄ B 계층형 파일 트리 좌우 나란히 비교
  - **GFS 스냅샷 보존 정책 · 전용 설정 서브 패널 & 드라이런 미리보기 모달 (`v2.23.0~v2.24.0`)**: 최대 스냅샷 수(`maxSnapshots`)·보존 일수(`maxAgeDays`)·GFS 버킷·총 용량 기반 정리, 전용 설정 서브 패널(`localStorage` 저장·프리셋) 및 드라이런 미리보기 모달(필터/검색/빈 상태/동의 게이트), 미인식 폴더·NTFS 리파스 포인트·UNC/시스템 루트 보호, UTF-8 BOM Excel 호환 CSV(수식 인젝션 방어) & JSON 리포트 내보내기
  - **메모리 전용 외부 웹훅 알림 (`v2.22.0`)**: Discord / Slack / Telegram / Generic HTTPS 웹훅 지원(`both` / `failure_only` / 테스트 발송), 시크릿 디스크 미저장 및 HTTPS 외 차단
  - **프로필 자동 저장 (`Auto-save settings`) & 프리셋 동기화**: `localStorage`(웹) 및 `%LocalAppData%\RoboBackupStudio\autosave_profile.json`(C# WPF, 테마·종료 플러시 포함) 기반 백업 프로필 주기적 자동 저장·복원 및 프리셋 상태 실시간 매칭
  - **초보자 백업 마법사 (Easy Backup Wizard)**: 5단계 원클릭 가이드 설정, **NAS 전용 진입 순서(① ID/PW · LAN NAS 탐색 · 사전 연결 ➔ ② NAS 대상 폴더 ➔ ③ PC 원본)**, **로컬 LAN NAS·공유폴더 자동 탐색**, **NAS 아이디/패스워드 사전 SMB 인증**(`cmdkey` / `net use`), 실제 `/L` 시뮬레이션 및 무평문 배치 스크립트(`.bat`) 내보내기
  - **안전성·보안·탐색·업데이트 코어 엔진 (`Core/`)**:
    - `RobocopyCommandBuilder`: 중앙 명령줄 조합, `/XF`/`/XD` 후행 역슬래시 보호 및 정확한 필터 일치 평가, 배치/PowerShell 이스케이프
    - `BackupSafetyValidator`: 루트/시스템/자기포함 경로 차단 및 `/MIR` 실행 전 `/L` 삭제(*EXTRA) 사전 승인 모달
    - `RobocopyExitCodeAnalyzer`: 5-비트 종료코드 정밀 진단, 음수(`-1`) 실패 판별, 권장 조치 및 상태 색상 UI 바인딩
    - `NasDiscoveryService`: 물리·게이트웨이 어댑터 우선순위 기반 SMB/445 · WS-Discovery(취소 타임아웃 적용) · 매핑 드라이브 · `NetShareEnum` NAS 위치 및 공유 폴더 자동 탐색
    - `SelfUpdateService`: 2단계 사용자 확인 후 공식 GitHub HTTPS 다운로드, PE(`MZ`)·`SHA-256` 무결성 검증, `/SILENT` Inno Setup 설치 또는 롤백(`.bak`) 포터블 교체 및 자동 재시작
  - **🧩 5대 활성 순수 C# 코어 엔진**:
    1. `RoboDiffEngine`: 사전 차이 분석 & 바이트 예측 프리플라이트 (Tab 1 통합)
    2. `RoboVssProvider`: VSS 섀도 복사본 잠금 파일(Locked Files) 무중단 캡처 (`ArgumentList` & GUID 검증, Tab 1 통합)
    3. `RoboSyncWatch`: 스마트 디바운스 큐 기반 실시간 폴더 감시 (Tab 3 통합)
    4. `RoboTimeMachineRestoreService`: 스냅샷 브라우저 · `/L` 안전 복원 · A⇄B 이중 트리 비교 (Tab 4 통합)
    5. `RoboSnapshotRetentionService`: GFS · 최대 개수/일수 보존 정책 & 드라이런 안전 자동 정리 (Tab 4 통합)
  - **NAS 2중 자격 증명 관리자**: `cmdkey` 및 `net use` 기반 SMB 무인 인증 및 비밀번호 마스킹 배치 스크립트 생성
  - **윈도우 예약 백업 (`schtasks.exe`) & 오래된 파일 자동정리**: 매시간/매일/매주/매월 스케줄 관리, 실시간 오류 감지, 자동정리(시스템/루트 보호 포함) 및 `app.manifest` UAC 관리자 권한 · 4종 멀티 테마 지원
