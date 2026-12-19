# RoboBackup Studio 개발 및 유지보수 작업 로그 (WorkLog.md)

- **프로젝트 명**: RoboBackup Studio - High Performance Robocopy GUI & C# WPF Generator
- **개발자**: AhBiYout
- **블로그**: https://ahbiyoutvibe.blogspot.com/
- **GitHub**: https://github.com/AhBiYout-all/robobackup-studio
- **최신 릴리즈 버전**: v2.21.0 (2026-12-18)

---

## 📌 주요 릴리즈 및 개발 작업 히스토리

### [2026-12-18] - [v2.21.0] 다중 백업 프로필 · 오류 건너뛰기 순차 큐 · JSON 내보내기/가져오기 · KO/EN 다국어 전환 (Dual Sync)
- **코어 엔진 (`src/utils/profileQueue.ts`, `Core/RoboProfileQueueService.cs`)**: 프로필 추가/복제/삭제 가드/순서변경, 비밀번호 자동 제외 JSON 내보내기 및 검증 기반 병합/교체 가져오기, 작업별 NAS 인증·스케줄 독립 보관, `continue-on-error` 순차 실행 및 요약 보고서 구현.
- **다국어 전환 (`src/utils/i18n.ts`, `Core/LocalizationService.cs`)**: KO/EN 공통 키 사전 구축 및 상단 헤더 토글(`Navbar.tsx`, `MainWindow.xaml`) 연동.
- **UI 통합 (`ProfileQueuePanel.tsx`, `App.tsx`, `JobDesigner.tsx`, `LiveRunner.tsx`, `MainViewModel.ProfilesAndLanguage.cs`, `MainWindow.xaml`)**: 별도 탭 신설 없이 작업 설정·실행 화면에 통합 배치하고 C# WPF와 100% 동시 구현.
- **단위 테스트 확장 (`TS-23 ~ TS-30`) & `v2.21.0` 문서/버전 일괄 동기화**: TS(`tests/profileQueue.i18n.test.ts`) 및 C# xUnit(`ProfileQueueAndLocalizationTests.cs`) 추가 및 전체 빌드 스크립트·`docs/` 동기화.

### [2026-12-18] - [v2.20.11] 자아성찰(Deep Audit) · 코어 버그 수정 · 2단계 단위 테스트(`TS-01 ~ TS-22`) & `docs/` 전면 최신화
- **C# 코어 결함 수정 및 보안 보강 (`Core/`, `ViewModels/`)**: `SelfUpdateService`(SemVer 비교, `ValidatePeHeaderAndSize` 공통화, `ValidateDownloadedBinaryFile`), `MainViewModel`(빈 `tag_name` 가드 및 SemVer 위임), `RoboTimeMachine`(자기포함 가드·`EnumerateFilesSafely`), `RoboDirectoryCrawler`(루트 정규화·중첩 `/XD` 매칭), `RoboSyncWatch`(`Path.GetRelativePath`), `RoboBandwidthThrottler`(비동기 `Task.Delay` 전환), `SystemTrayNotifier`(트레이 63자 제한), `NasDiscoveryService`(`TryParseUncRoot` 공개) 수정 및 `.csproj` 내 `tests\**` 제외.
- **TypeScript 순수 유틸리티 분리 및 정합성 보강 (`src/utils/`)**: `selfUpdate.ts`, `cleanup.ts`, `eta.ts` 추출·리팩토링 및 `robocopy.ts` 내 제어문자/따옴표/괄호 이스케이프·블로그 URL(`ahbiyoutvibe.blogspot.com`) 정정.
- **2단계 단위 테스트 및 CI 연동 (`docs/TEST_SCENARIOS.md`, `tests/`, `.github/workflows/build.yml`)**: `TS-01 ~ TS-22` 명세 작성, Node.js `npm test` 19/19 통과(`robocopy.core.test.ts` + `robocopy.expanded.test.ts`), C# xUnit 테스트 프로젝트(`tests/RoboBackupStudio.Tests/`) 구축 및 GitHub Actions `npm test`/`dotnet test` 추가.
- **버전 메타데이터 & `docs/` 전체 문서 `v2.20.11` 동기화**: `.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 전체 14종 최신화.

### [2026-12-02] - [v2.20.10] 사용자 확인형 셀프 업데이트(Self-Update) 엔진 & 듀얼 동기화 구현
- **C# 네이티브 셀프 업데이트 엔진 신설 (`Core/SelfUpdateService.cs`)**: GitHub HTTPS·리다이렉트 화이트리스트 검증, `SetupInstaller`/`PortableExecutable` 자동 매칭, 스트리밍 다운로드·진행률 보고, PE(`MZ`)·`SHA-256` 무결성 검증, 무인 `/SILENT` Inno Setup·`.bak` 롤백 보호 포터블 교체 및 PID 안전 종료 대기 `.cmd` 업데이터 구현.
- **2단계 사용자 확인 WPF UI & 트레이 무결 종료 (`MainWindow.xaml.cs`, `ViewModels/MainViewModel.cs`, `MainWindow.xaml`)**: 다운로드 전 1차 확인 및 최종 설치·재시작 전 2차 확인, 진행률/취소/무인설치 옵션 UI 바인딩, `RequestGracefulShutdown` 이벤트 연동으로 트레이 최소화 우회 안전 종료 구현.
- **React 웹 프리뷰 동기화 (`src/components/AutoUpdateModal.tsx`) & 메타데이터/문서 일괄 갱신 (`v2.20.10`)**: 2단계 사용자 확인 셀프 업데이트 UI·Web Crypto SHA-256 검증 동기화, `.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `src/`, `README.md` 및 `docs/` 일괄 최신화.

### [2026-12-02] - [v2.20.9] Windows .NET Release 빌드 오류(`CS1503`, `CS1061`, `CS0117`) 긴급 핫픽스
- **`Core/NasDiscoveryService.cs` (`CS1503`)**: `CollectCmdkeyTargets` 내 `GetOrAdd(key, _ => ...)` 람다 매개변수 `_`가 `IPAddress.TryParse(..., out _)` 폐기 문법과 충돌하던 컴파일 오류를 `isIpAddress` 사전 계산 및 `_key` 파라미터 분리로 수정.
- **`Core/RobocopyCommandBuilder.cs` (`CS0117`)**: `RobocopyCommandOptions.IsTee` 속성 및 `BuildArguments` `/TEE` 출력 지원 추가로 `UpdateEasyWizardCommand` 컴파일 오류 해결.
- **`ViewModels/MainViewModel.cs` (`CS1061`)**: `ParseSummaryReport` 내 `cancelAnalysis.ExitCode`를 `cancelAnalysis.RawExitCode`로 교정.
- **프로젝트 메타데이터 & `docs/` 일괄 동기화 (`v2.20.9`)**: `.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `src/`, `README.md` 및 `docs/` 최신화.

### [2026-12-02] - [v2.20.8] 자아성찰(Deep Audit) 코어·파이프·필터·템플릿 결함 일괄 수정 & `docs/` 전면 최신화
- **C# 코어 엔진 정밀도·안정성 개선 (`Core/`)**: `NasDiscoveryService` 물리/게이트웨이 어댑터 우선순위(상위 3개 서브넷)·WS-Discovery `CancellationTokenSource` 타임아웃 적용, `RoboDiffEngine`/`RoboTimeMachine` `Path.GetRelativePath` 전환, `SystemTrayNotifier` `(int)elapsed.TotalHours` 장기 경과 시간 보정, `RoboDirectoryCrawler` `FileSystemName.MatchesSimpleExpression` `/XD` 필터 정확 일치 개선.
- **C# WPF 파이프 데드락 차단·스레드/자동정리/NAS 가드 보강 (`ViewModels/MainViewModel.cs`)**: `IsMt16`/`Threads` 덮어쓰기 순서 교정, `EasyWizardApplyAndStartAsync()` `try/catch` 전환, `TotalFiles`/`TotalDirs` 실행 시작 초기화, `cmdkey`/`net use`/`schtasks` 병렬 `Task.Run` 파이프 읽기·실제 등록 검증(`QuerySchtasksWithEncodingSafe`), `GetCandidateFilesForCleanup` 다중 패턴(`,`, `;`) 매칭 및 `ShowNasPathInputDialog`/`SetSampleNasPath` 가짜 IP 주입 제거.
- **React 프리뷰·템플릿 동기화 & `docs/` 최신화 (`src/`, `docs/`)**: `/XF`/`/XD` 필터 정합성(`robocopy.ts`, `LiveRunner.tsx`), `generateSchtasksCommand`·`generateNasBatchScript` 이스케이프, `AutoCleanup` 다중 패턴·임계치 동기화, `JobDesigner`/`EasyBackupWizardModal` 가짜 IP 주입 제거, `CSHARP_MVVM_TEMPLATES` `both`/다중 패턴 동기화 및 프로젝트/문서 전체 `v2.20.8` 일괄 갱신.

### [2026-12-01] - [v2.20.7] NAS 백업 진입 순서 최적화 (계정·NAS 탐색 ➔ 대상 공유폴더 ➔ PC 원본)
- **초보자 안심 마법사 2단계 NAS 전용 레이아웃 개편 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/EasyBackupWizardModal.tsx`)**: NAS 목적 선택 시 가짜 IP 주입 제거, 2단계 진입 즉시 LAN NAS 자동 탐색 시작, UI 순서를 `① 1-1. ID/PW → 1-2. LAN NAS·공유폴더 자동 탐색 → 1-3. 연결 테스트` ➔ `② 대상 NAS 공유폴더` ➔ `③ PC 원본 폴더`로 재정렬(로컬 모드는 기존 `원본 → 대상` 유지).
- **메인 화면 NAS 패널 배치·프리셋 연동 개선 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `JobDesigner.tsx`, `NasAuthManager.tsx`)**: NAS 연결·탐색 패널을 프리셋 직후·원본/대상 폴더 드롭존 상단으로 이동하고 `lan_nas`/`nas_safe` 선택 시 자동 확장 및 LAN 탐색 자동 실행 구현. `ShowNasPathInputDialog` 계정 입력 순서도 버튼 상단으로 정렬.
- **`docs/` 전체 문서 및 버전 메타데이터 `v2.20.7` 일괄 동기화**: `.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 최신화.

### [2026-12-01] - [v2.20.6] 로컬 네트워크 NAS 자동 탐색(TCP 445/WS-Discovery) & Win32 NetShareEnum 공유 폴더 조회 구현
- **C# 네이티브 NAS 탐색 엔진 (`Core/NasDiscoveryService.cs`) 신설**: `WNetGetConnection`, `net use`, `cmdkey /list`, WS-Discovery UDP 3702, ARP + 로컬 /24 서브넷 TCP 445 병렬 스캔과 Win32 `NetShareEnum` (`netapi32.dll`, `IPC$` 선인증 및 `net view` 폴백 포함) 구현.
- **C# WPF 데스크탑 UI 3중 통합 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`)**: 메인 NAS 자격 증명 패널, 초보자 안심 마법사 2단계, `ShowNasPathInputDialog` 대화상자에 NAS 서버·공유 폴더 자동 탐색 및 원클릭 대상 적용 연동.
- **React 웹 프리뷰 듀얼 동기화 (`src/components/NasAuthManager.tsx`, `src/components/EasyBackupWizardModal.tsx`)**: NAS 자동 탐색·공유 폴더 후보 선택 UI 및 원클릭 `targetPath` 적용 반영.
- **`docs/` 전체 문서 및 버전 메타데이터 `v2.20.6` 일괄 동기화**: `.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `src/`, `README.md` 및 `docs/` 최신화.

### [2026-12-01] - [v2.20.5] 초보자 안심 백업 마법사 NAS 사전 인증(아이디/패스워드) & SMB 폴더 미연결 방지 구현
- **C# WPF 이지 마법사 및 실행기 NAS 사전 연결 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`)**: 마법사 2단계 NAS 계정(ID/PW)·`cmdkey`/`net use` 사전 인증 패널 신설, `[폴더 찾기]`/단계 이동/`/L` 시뮬레이션/`RunRobocopyAsync()` 실행 전 `ArgumentList` 기반 SMB 자동 연결 및 1219 세션 충돌 정리 재시도 적용, 메인 프로필 `NasAuth` 동기화 및 무평문 `.bat` SMB 연결 프리앰블 추가.
- **React 웹 프리뷰 이지 마법사 듀얼 동기화 (`src/components/EasyBackupWizardModal.tsx`)**: NAS 아이디/비밀번호(눈 아이콘 토글)·`cmdkey`/`net_use` 테스트·2단계 자동 연결 확인·`currentJob.nasAuth` 및 `robobackup_nas_credentials` 동기화·`.bat` SMB 사전 연결 스크립트 반영.
- **`docs/` 전체 문서 및 버전 메타데이터 `v2.20.5` 일괄 동기화**: `.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `src/`, `README.md` 및 `docs/` 최신화.

### [2026-12-01] - [v2.20.4] 자아성찰(Deep Audit) 동시성·보안 이스케이프·자동정리·리포트 결함 수정 & `docs/` 전체 문서 최신화
- **C# WPF 동시 실행·실시간 감시 경합 차단 (`ViewModels/MainViewModel.cs`)**: `RunRobocopyAsync()` 최상단 `if (IsRobocopyRunning) return;` 재진입 가드 추가 및 `_syncWatcher.SyncTriggered`의 `!IsBusy && !IsRobocopyRunning` 이중 검사 보강.
- **React 이지 마법사·코어 위자드·스케줄러 정합성 수정 (`EasyBackupWizardModal.tsx`, `CoreDllWizardModal.tsx`, `robocopy.ts`, `TaskScheduler.tsx`)**: 이지 마법사 `.bat` 중앙 빌더(`buildRobocopyCommand`) 및 `escapeBatchEcho`·`GEQ 0 LEQ 7` 통합, `RoboSyncWatch` `setInterval` 정리, `RoboVault` UNC `/ZB` 해제, `resolveScheduleTaskName()` 중앙 통일.
- **자동정리 보안 가드·이스케이프 & 라이브 러너 요약 보정 (`AutoCleanup.tsx`, `LiveRunner.tsx`)**: 드라이브 루트/시스템 폴더 차단, PowerShell `-LiteralPath`·`''` 및 XML 이스케이프·옵션 동기화, `formatElapsedHms` (`H:MM:SS`) 및 제외 바이트(`bytesSkipped`) 실측 반영.
- **`docs/` 전체 문서 및 버전 메타데이터 `v2.20.4` 일괄 동기화**: `.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `src/`, `README.md` 및 `docs/` 12종 최신화.

### [2026-11-27] - [v2.20.3] 자아성찰(Deep Audit) 결함 일괄 수정 & `docs/` 전체 문서 최신화
- **C# WPF 프리셋·스레드·자동 저장 결함 수리 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml.cs`, `MainWindow.xaml`)**: `IsMt16`/`Threads` 양방향 동기화, `IsMir`/`IsE`/`IsS` 상호 배타 교정, `ApplyPreset`(`incremental`, `safe_test`, `high_speed_mirror`, `lan_nas`) 플래그·UI 정합성 수정, `AutoSaveProfileSnapshot`에 `CurrentTheme` 영구 저장·복원 추가 및 종료/트레이 최소화 시 `FlushAutoSaveIfPending()` 즉시 플러시 연동.
- **React 웹 프리뷰 배치/스케줄러/프리셋 결함 수정 (`src/utils/robocopy.ts`, `src/components/JobDesigner.tsx`)**: `generateNasBatchScript()` `if %ROBO_EXIT% geq 0 if %ROBO_EXIT% leq 7` 음수 차단 적용, `generateSchtasksCommand()` 순수 한글 작업명 폴백(`RoboBackup_DefaultTask`) 추가, `JobDesigner.tsx` `inferStandardPresetId` + `useMemo` 기반 프리셋 하이라이트 동기화.
- **`docs/` 전체 문서 및 버전 메타데이터 `v2.20.3` 일괄 동기화**: `CORE_DLL_ARCHITECTURE.md`, `WPF_MVVM_ARCHITECTURE.md`, `ROBOCOPY_FLAGS_GUIDE.md`, `TASK_SCHEDULER_GUIDE.md`, `NAS_AUTHENTICATION_GUIDE.md`, `CSHARP_WPF_RECOMMENDATION.md`, `THIRD_PARTY_LICENSES.md`, `README.md`, `PATCH_NOTES.md`, `GOOGLE_BLOGGER_*` 및 `.csproj`/`build.bat`/`installer.iss`/`src/` 전체 버전 최신화.

### [2026-11-27] - [v2.20.2] 백업 프로필 자동 저장(`Auto-save settings`) 영구 토글 구현
- **React 웹 프리뷰 (`src/App.tsx`, `src/components/JobDesigner.tsx`)**: JobDesigner 탭에 `Auto-save settings` 영구 토글 추가, `localStorage`(`robobackup_autosave_enabled`, `robobackup_profile_autosave`) 기반 변경 디바운스 및 10초 주기 자동 저장/복원 구현.
- **C# WPF 데스크탑 앱 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**: `%LocalAppData%\RoboBackupStudio\autosave_profile.json` 영구 저장 및 `DispatcherTimer` 주기적 프로필 스냅샷 저장/복원, `IsAutoSaveEnabled`/`SaveProfileNowCommand` XAML 바인딩 구현.

### [2026-11-27] - [v2.20.1] 자아성찰(Deep Audit) 결함 일괄 수정 & `docs/` 전체 문서 최신화
- **C# WPF 런타임·안전성·배치 스크립트 결함 수리**: `MainWindow.xaml` line 776 `ThemeForeground` 누락 바인딩 교정, `SystemTrayNotifier` 음수 종료코드 오판 수정, `RunRobocopyAsync` `/MIR` `/L` 취소 경합 차단, `EnqueueServiceJobAsync`/`RegisterTaskAsync`/`TaskScheduler.tsx` `.bat` `if %RC_EXIT% GEQ 0 if %RC_EXIT% LEQ 7` 및 VSS(`setlocal enabledelayedexpansion` + 한/영 매칭 + `mklink /d` 마운트/정리) 수리.
- **프로세스/자동정리/마법사 하드닝**: `BackupSafetyValidator.IsDriveRootOrSystemFolder()` 기반 자동정리 안전 차단 추가, `schtasks`/`netsh` `ArgumentList` 전환, `GetSafeOemEncoding()` 통일, `EasyWizard` 중앙 빌더/이스케이프 통합, Updater `User-Agent` 동적 버전 적용.
- **`docs/` 기술 문서 전면 개편**: `CORE_DLL_ARCHITECTURE.md`, `WPF_MVVM_ARCHITECTURE.md`, `ROBOCOPY_FLAGS_GUIDE.md`, `TASK_SCHEDULER_GUIDE.md`, `NAS_AUTHENTICATION_GUIDE.md`, `CSHARP_WPF_RECOMMENDATION.md`, `README.md`, `PATCH_NOTES.md`, `GOOGLE_BLOGGER_*`를 `v2.20.1` 스펙으로 완전 갱신.

### [2026-11-15] - [v2.20.0] Windows 데스크탑 앱 안전성 및 보안 아키텍처 대폭 강화 (MINOR)
- **중앙 명령줄 빌더 (`Core/RobocopyCommandBuilder.cs`)**: `/MT:{Threads}` 중복 플래그 제거, `/XF`·`/XD` 따옴표 및 후행 역슬래시(`\"`) 깨짐 방지, `/RH:HHMM-HHMM` 정규식 검증, 배치/PowerShell 인젝션 이스케이프 및 안전 OEM 인코딩 지원.
- **`/L` 시뮬레이션 & `/MIR` 삭제 가드 (`Core/BackupSafetyValidator.cs`)**: 자기 포함/시스템 폴더/루트 미러링 차단, 비동기 `/L` 드라이런 스캔 및 `*EXTRA` 영구 삭제 대상 확인 모달(최대 30건 미리보기) 도입.
- **Robocopy 5-비트 종료코드 정밀 분석 (`Core/RobocopyExitCodeAnalyzer.cs`) & stdout EOF 동기화**: `-1` 프로세스 오류를 성공으로 오판하던 버그 수정, 비트마스크 진단·권장 조치·배지 색상 UI 바인딩 추가, `DispatcherPriority.Background` 큐 플러시로 요약 통계 누락 해결.
- **인수 리스트(`ArgumentList`) 전환 & 서비스 실패 큐 격리**: `RoboVssProvider`, `RoboBackupWindowsService`, `schtasks`, `cmdkey`/`net use` 셸 인젝션 차단, 실패 배치 스크립트 `Queue\Failed` 격리 및 클립보드 스크립트 비밀번호 마스킹.

### [2026-11-15] - [v2.19.3] 코드베이스 자가 점검(Self-Reflection Audit) 및 런타임/스케줄러/UI 버그 일괄 수정
- **C# WPF 작업 스케줄러 및 메타데이터 수정**: `ViewModels/MainViewModel.cs` 내 `schtasks /sd` Windows 로케일 날짜 포맷 오류 해결 및 `HOURLY`/`WEEKLY`/`MONTHLY` 인수 조립 보완, `Core/SystemTrayNotifier.cs` 동적 버전 참조 적용, `installer.iss` 버전 동기화.
- **스케줄러 CLI & XML 정밀도 개선 (`src/utils/robocopy.ts`, `TaskScheduler.tsx`)**: 매주 요일(`weeklyDays`) UI 및 명령어 반영, Task XML `<ScheduleByWeek>` 및 XML 이스케이프(`escapeXml`), `\${robocopyCmd}` 템플릿 보간 수정.
- **네이티브 브라우저 대화상자(`alert`/`confirm`/`prompt`) 전면 제거**: `src/` 내 15개 호출을 인앱 토스트·배너·인라인 확인 UI로 전환하여 iFrame 안정성 확보.

### [2026-10-30] - [v2.17.9] 문서 시스템 전면 최신화 및 안정화 배포
- **문서 동기화**: `README.md`, `PATCH_NOTES.md`, `WorkLog.md` 및 블로거용 문서들을 실시간 오류 알림 기능 포함하여 v2.17.9 기준으로 일괄 갱신.
- **버전 정합성**: 프로젝트 내 18개 핵심 파일의 메타데이터 및 버전 정보를 v2.17.9로 동기화 완료.

### [2026-10-30] - [v2.17.8] 작업 스케줄러 실시간 오류 감지 시스템 및 알림 엔진 고도화
- **작업 스케줄러 실시간 오류 감지 및 알림 엔진 탑재**:
  - `schtasks.exe /query /v` 쿼리 결과를 정밀 파싱하여 '마지막 실행 결과'가 성공(`0`)이 아닌 경우 즉시 감지.
  - UI 상단 로즈 테마 경고 배너 및 C# `MessageBox` 시스템 경고를 통한 실시간 알림 시스템 구축.
- **TaskScheduler UI 고도화**:
  - 오류 발생 시 작업 리스트 카드에 `🚨 ERROR` 배지 및 시각적 강조 효과 적용.
  - 오류 일괄 무시 및 새로고침 로직 개선.
- **C# WPF MVVM 및 18개 프로젝트 파일 버전 v2.17.8 정합성 동기화**:
  - `AGENTS.md` & `GEMINI.md` 지침에 따라 React 웹 UI와 Windows 데스크탑 앱 비즈니스 로직 100% 완전 동기화.


### [2026-10-30] - [v2.17.7] Windows 작업 스케줄러 자동정리 예약 등록 기능 고도화 및 듀얼 동기화
- **자동정리 스케줄러 트리거 옵션 대폭 확장 (`src/components/AutoCleanup.tsx`, `ViewModels/MainViewModel.cs`)**:
  - 매일(DAILY), 매주(WEEKLY - 요일 선택), 매월(MONTHLY - 일자 선택), 시간 간격(HOURLY - N시간마다), 부팅 시(ONSTART), 로그인 시(ONLOGON) 전체 트리거 주기 지원.
- **PowerShell 자동정리 스크립트 및 XML 내보내기/다운로드 기능 탑재**:
  - `downloadCleanupTaskXml` 함수로 작업 스케줄러 내보내기 XML 파일 생성 지원.
  - 관리자 권한(`/RL HIGHEST`) 및 로그 파일 자동 기재(`Out-File -Append`) 지원.
- **C# WPF MVVM 듀얼 아키텍처 및 18개 프로젝트 파일 메타데이터 v2.17.7 동기화**:
  - `AGENTS.md` & `GEMINI.md` 지침에 따라 React 웹 컴포넌트와 Windows 데스크탑 C# WPF 비즈니스 로직 100% 완전 동기화.

### [2026-10-13] - [v2.13.0] 6번째 순수 창작 코어 DLL (`RoboBandwidthThrottler`) 추가 및 기술 명세서 전면 갱신
- **6대 순수 창작 코어 DLL 모듈 완성 (`RoboBandwidthThrottler.cs`)**:
  - NAS / SMB 원격 공유 폴더 백업 시 네트워크 대역폭 독점을 방지하고 패킷 간격(`/IPG:ms`)을 동적으로 제어하여 시스템 안정성을 보장하는 고성능 스로틀링 엔진 추가.
- **기술 명세서 전면 개정 및 등록 (`docs/CORE_DLL_ARCHITECTURE.md`)**:
  - 5대 코어 DLL에서 6대 코어 DLL (`RoboDiffEngine`, `RoboVssProvider`, `RoboSyncWatch`, `RoboVault`, `RoboTimeMachine`, `RoboBandwidthThrottler`)으로 확장된 아키텍처와 세부 동작 원리, WPF MVVM 바인딩 명세를 v2.13.0 기준으로 문서화 및 등록.

### [2026-09-27] - 전체 앱 정보 및 버전 메타데이터 정합성 전수 감사 및 교정
- **검사 대상**: `index.html`, `package.json`, `metadata.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/TaskScheduler.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts`, `build.ps1`, `docs/` 전반
- **수정 및 동기화 내역**:
  1. `index.html`: `metadata.json` 명세에 부합하도록 `<title>`, `<meta name="description">`, `og:title`, `og:description` 동기화 및 누락 메타 태그 추가.
  2. `package.json`: 기본 placeholder(`react-example`, `0.0.0`)를 프로젝트 명칭 `robobackup-studio` 및 최신 버전 `2.12.4`로 교정.
  3. `MainWindow.xaml`: 하단 푸터 텍스트의 구버전 하드코딩(`v2.12.0`)을 `{Binding AppVersionBadgeText, FallbackValue='v2.12.4 (Dual)'}`로 변경, 방화벽 설명 및 모듈 뱃지 버전 텍스트를 `v2.12.4`로 일괄 동기화.
  4. `ViewModels/MainViewModel.cs`: 클래스 상단 요약 주석 내 버전 정보 `v2.12.4`로 동기화.
  5. `src/App.tsx`: 하단 푸터 뱃지 `v2.12.0` -> `v2.12.4` 동기화.
  6. `src/components/TaskScheduler.tsx`: 기본 방화벽 규칙 기준명(`v2.11.2`) 및 쿼리 작성자(`v2.6.1`)를 최신 `v2.12.4`로 동기화.
  7. `src/components/HelpAndLicense.tsx`: 상단 뱃지, 코어 DLL 명세 뱃지, 복사 템플릿의 `v2.7.2`를 `v2.12.4`로 갱신, 저작권 표기를 `AhBiYout`로 통일.
  8. `src/utils/robocopy.ts`: 인노셋업(.iss) 및 빌드 스크립트(.bat / .ps1) 템플릿 내 구버전(`v2.7.7`)을 `v2.12.4`로 동기화.
  9. `build.ps1`: 기본 버전값(`v2.6.1`)을 `v2.12.4`로 동기화.
  10. `docs/README.md`, `docs/THIRD_PARTY_LICENSES.md`, `docs/CORE_DLL_ARCHITECTURE.md`: 구버전 표기(`v2.5.7`, `v2.7.2`)를 `v2.12.4`로 갱신하고 최신 기능 명세 추가.

### [2026-09-22] - [v2.12.4] 초보자 마법사 5단계 시작 연동 및 NAS /ZB 프리징 방지
- 초보자 마법사 Step 5에서 '다음 단계 ▶' 버튼 클릭 시 즉시 백업 시작 액션 연동 (`EasyWizardApplyAndStart`)
- 대상 경로가 UNC 네트워크 경로이거나 용도가 NAS일 때 `/ZB` 플래그 자동 배제 (무한 대기 프리징 제거)
- 증분 백업 시 `/XC`(변경 파일 제외) 오설정 제거
- WPF 표준 입출력 파이프 비동기 BeginInvoke 전환으로 고속 파일 로깅 시 UI/입출력 데드락 방지

### [2026-09-22] - [v2.12.3] 런타임 ToggleButton.IsChecked 예외 해결
- `MainViewModel.cs`의 `IsModeIncremental` 및 `IsModeMirror`에 TwoWay 바인딩을 위한 `set` 접근자 구현
- XAML 로더 초기화 시 발생하던 `InvalidOperationException` 완벽 차단

---
