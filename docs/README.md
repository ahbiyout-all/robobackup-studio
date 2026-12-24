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

6. [순수 창작 코어 DLL & 안전성 엔진 아키텍처 명세서](./CORE_DLL_ARCHITECTURE.md)
   - RoboBackup Studio 고유의 6대 코어 모듈(`RoboDiffEngine`, `RoboVssProvider`, `RoboSyncWatch`, `RoboVault`, `RoboTimeMachine`, `RoboBandwidthThrottler`), 안전·탐색·업데이트 엔진(`RobocopyCommandBuilder`, `BackupSafetyValidator`, `RobocopyExitCodeAnalyzer`, `NasDiscoveryService`, `SelfUpdateService`) 및 프로필·다국어·타임머신 복원/보존·알림 서비스 심층 설계 명세

7. [패치 및 릴리즈 노트](./PATCH_NOTES.md)
   - 프로젝트 버전별 업데이트 내역 (v1.0.0 ~ v2.23.4) 및 기능 변경 이력

8. [오픈소스 라이선스 고지](./THIRD_PARTY_LICENSES.md)
   - MIT, Lucide Icons, OS 내장 유틸리티 및 개발자 정보

9. **영문 자동 빌드 스크립트 (`build.bat`)**
   - `docs/PATCH_NOTES.md` 내 최신 버전 태그(예: `v2.23.4`)를 파싱하여 `RoboBackupStudio_v2.23.4_Portable.exe` 및 Inno Setup 설치 파일(`RoboBackupStudio_v2.23.4_Setup.exe`) 자동 컴파일 및 패키징

10. [구글 블로거 포스팅 가이드 - 작성 모드 (서식 있는 텍스트)](./GOOGLE_BLOGGER_COMPOSE_MODE.md)
    - 구글 블로거(Blogger / Blogspot) 시각적 편집기(작성 모드)에 바로 복사하여 붙여넣을 수 있는 마크다운 및 서식 문서

11. [구글 블로거 포스팅 가이드 - HTML 편집 모드](./GOOGLE_BLOGGER_HTML_MODE.html)
    - 구글 블로거 `< > HTML 보기` 탭에 바로 붙여넣어 사용하는 인라인 스타일 적용 완벽 호환 반응형 카드 HTML 템플릿

12. [단위 테스트 시나리오 명세서](./TEST_SCENARIOS.md)
    - 1~5단계 통합 스위트(`TS-01 ~ TS-55`) — TypeScript(`npm test`) · C# xUnit(`dotnet test`) 검증 기준

---

## 🚀 프로젝트 개요 (v2.23.4)
- **앱 이름**: RoboBackup Studio
- **목적**: Windows 기본 내장 백업 유틸리티인 `Robocopy.exe`를 GUI 기반으로 시각화 및 제어하고, C# WPF MVVM 생산용 코드를 즉시 제공하며, 순수 창작 코어 모듈과 안전/보안 검증 엔진으로 무중단·초고속·무결점 백업을 실현하는 고성능 백업 스튜디오.
- **주요 기능**:
  - **다중 백업 프로필 · 순차 실행 큐 & KO/EN 실시간 다국어 전환 (`v2.21.0~v2.22.0`)**: 작업별 독립 NAS/스케줄 프로필 관리, 오류 건너뛰기(`continue-on-error`) 순차 실행 큐, 실패·건너뜀 작업만 원클릭 큐 재시도, 비밀번호 제거 JSON 내보내기/가져오기 및 한국어/영어 헤더 즉시 전환
  - **타임머신 스냅샷 브라우저 · `/L` 안전 복원 마법사 & 이중 스냅샷 트리 비교 (`v2.22.0~v2.22.4`)**: `yyyy-MM-dd_HHmmss` 스냅샷 탐색, 차이 하이라이트 배지/용량 변화량, 5-비트 종료코드 비트마스크 `/L` 드라이런 검증 후 복원 확정 및 `.bak_*` 자동 보존, A ⇄ B 계층형 파일 트리 좌우 나란히 비교
  - **GFS 스냅샷 보존 정책 · 전용 설정 서브 패널 & 드라이런 미리보기 모달 (`v2.23.0~v2.23.4`)**: 최대 스냅샷 수(`maxSnapshots`)·보존 일수(`maxAgeDays`)·GFS 버킷·총 용량 기반 정리, 전용 설정 서브 패널(`localStorage` 저장·프리셋) 및 드라이런 미리보기 모달(필터/검색/빈 상태/동의 게이트), 미인식 폴더·NTFS 리파스 포인트·UNC/시스템 루트 보호, UTF-8 BOM Excel 호환 CSV(수식 인젝션 방어) & JSON 리포트 내보내기
  - **메모리 전용 외부 웹훅 알림 (`v2.22.0`)**: Discord / Slack / Telegram / Generic HTTPS 웹훅 지원(`both` / `failure_only` / 테스트 발송), 시크릿 디스크 미저장 및 HTTPS 외 차단
  - **프로필 자동 저장 (`Auto-save settings`) & 프리셋 동기화**: `localStorage`(웹) 및 `%LocalAppData%\RoboBackupStudio\autosave_profile.json`(C# WPF, 테마·종료 플러시 포함) 기반 백업 프로필 주기적 자동 저장·복원 및 프리셋 상태 실시간 매칭
  - **초보자 백업 마법사 (Easy Backup Wizard)**: 5단계 원클릭 가이드 설정, **NAS 전용 진입 순서(① ID/PW · LAN NAS 탐색 · 사전 연결 ➔ ② NAS 대상 폴더 ➔ ③ PC 원본)**, **로컬 LAN NAS·공유폴더 자동 탐색**, **NAS 아이디/패스워드 사전 SMB 인증**(`cmdkey` / `net use`), 실제 `/L` 시뮬레이션 및 무평문 배치 스크립트(`.bat`) 내보내기
  - **안전성·보안·탐색·업데이트 코어 엔진 (`Core/`)**:
    - `RobocopyCommandBuilder`: 중앙 명령줄 조합, `/XF`/`/XD` 후행 역슬래시 보호 및 정확한 필터 일치 평가, 배치/PowerShell 이스케이프
    - `BackupSafetyValidator`: 루트/시스템/자기포함 경로 차단 및 `/MIR` 실행 전 `/L` 삭제(*EXTRA) 사전 승인 모달
    - `RobocopyExitCodeAnalyzer`: 5-비트 종료코드 정밀 진단, 음수(`-1`) 실패 판별, 권장 조치 및 상태 색상 UI 바인딩
    - `NasDiscoveryService`: 물리·게이트웨이 어댑터 우선순위 기반 SMB/445 · WS-Discovery(취소 타임아웃 적용) · 매핑 드라이브 · `NetShareEnum` NAS 위치 및 공유 폴더 자동 탐색
    - `SelfUpdateService`: 2단계 사용자 확인 후 공식 GitHub HTTPS 다운로드, PE(`MZ`)·`SHA-256` 무결성 검증, `/SILENT` Inno Setup 설치 또는 롤백(`.bak`) 포터블 교체 및 자동 재시작
  - **🧩 6대 순수 창작 코어 DLL 모듈**:
    1. `RoboDiffEngine`: 사전 차이 분석 & 바이트 예측 프리플라이트
    2. `RoboVssProvider`: VSS 섀도 복사본 잠금 파일(Locked Files) 무중단 캡처 (`ArgumentList` & GUID 검증)
    3. `RoboSyncWatch`: 스마트 디바운스 큐 기반 실시간 자동 동기화
    4. `RoboVault`: DPAPI & Credential Manager 제로-로그인 NAS 보안 볼트
    5. `RoboTimeMachine`: NTFS 스마트 하드링크 기반 90% 용량 절감 타임머신 보관소
    6. `RoboBandwidthThrottler`: 네트워크 대역폭 스로틀링 및 `/IPG` 제어
  - **성능 분석 센터 (Analytics)**: 실시간 전송 속도(Mbps)·파일 수 시계열 추적 및 CSV/JSON 내보내기
  - **NAS 2중 자격 증명 관리자**: `cmdkey` 및 `net use` 기반 SMB 무인 인증 및 비밀번호 마스킹 배치 스크립트 생성
  - **윈도우 예약 백업 & Windows 서비스 (`Queue\Failed` 격리)**: 매시간/매일/매주/매월 스케줄 관리, 실시간 오류 감지, 자동정리(시스템/루트 보호 포함)
  - **🛡️ Windows Defender 방화벽 & UAC 관리**: 버전 명시 규칙 원클릭 등록, `app.manifest` 관리자 권한 및 13종 멀티 테마 지원
