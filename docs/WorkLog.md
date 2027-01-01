# RoboBackup Studio 개발 및 유지보수 작업 로그 (WorkLog.md)

- **프로젝트 명**: RoboBackup Studio - Windows C# WPF Robocopy Desktop App & Layout Preview
- **개발자**: AhBiYout
- **블로그**: https://ahbiyoutvibe.blogspot.com/
- **GitHub**: https://github.com/AhBiYout-all/robobackup-studio
- **최신 릴리즈 버전**: v2.26.0 (2026-12-31)

---

## 📌 주요 릴리즈 및 개발 작업 히스토리

### [2026-12-31] - [v2.26.0] 무인 자동화 신뢰성 · 헤드리스 CLI 스케줄러 기본화 · 자동 검증/재시도 · Tab 4 통합 개편 (Dual Sync)
- **신규 C# Core 2종**: `GlobalAutomationPolicyService.cs`(`automation_policy_v1.json` 원자적 저장/락/손상 백업/GFS 변환), `FailedFileRetryService.cs`(경로이탈/제어문자/`ReparsePoint` 차단, 타깃 `robocopy.exe` 재시도, 60초 타임아웃/병렬 드레인, 사후 SHA-256 재검증).
- **CLI 기본 등록 & 자동 복구 연동**: `RoboHeadlessCliRunner.BuildScheduledTaskAction()`(헤드리스 CLI 기본 + `.bat` 폴백), `ExecuteSingleProfile()` 전역 정책 연동(자동 검증/재시도/GFS `--prune`), `MainViewModel.cs` `RunRobocopyAsync()` 디스패처 외부 `RunPostBackupVerifyAndRetryAsync()` 안전 실행, `RegisterTaskAsync()` 폴백 `.bat` 동시 생성.
- **Tab 4 정돈 & React 버그 수정**: `MainWindow.xaml` 5-탭 유지(`🕰️ 타임머신 & 자동정리`), 레거시 PowerShell 자동정리 접이식 수납, `OperationsHubPanel.tsx` `targetPath`/`sourcePath` 버그 수정 및 전역 정책/타깃 재시도 UI 추가, `TaskScheduler.tsx` CLI 기본 토글 추가, `TS-63~66` 및 `V226AutomationTests.cs` 추가.

### [2026-12-30] - [v2.25.0] 운영 안정화 허브 · 헤드리스 CLI · DPAPI · CI & 심층 점검 수정 (Dual Sync)
- **신규 C# Core 6종**: `DpapiSecretStore.cs`(무의존성 `crypt32.dll` P/Invoke + 원자적 저장), `BackupHistoryService.cs`(락/원자적 저장/손상 백업/CSV 수식 방어), `DiskSpaceAndLogService.cs`(`DriveInfo` + 활성 로그 보호 로테이션), `BackupIntegrityService.cs`(파일·디렉터리 `ReparsePoint` 차단 SHA-256 + 실패 파일 추출), `RoboTimeMachineSnapshotCreator.cs`, `RoboHeadlessCliRunner.cs`(프로필 ID 접미사 로그 + `--prune` 안전 안내).
- **통합·자원 안전화**: `Program.cs` CLI 라우팅, `MainViewModel.V225Features.cs` 분리, `MainViewModel.cs` `RunRobocopyAsync()`에 디스크 여유 공간 점검·옵트인 스냅샷 생성(실패 시 `autoVss` 해제 가드 포함)·실제 실행 이력 자동 기록 연동, `RobocopyCommandBuilder.BuildArguments`에 `overrideDestinationPath` 추가.
- **UI · CI · 테스트 · 문서**: `MainWindow.xaml` 5-탭 유지(DPAPI/CLI/운영 허브), `src/utils/operationsHub.ts` + `src/components/OperationsHubPanel.tsx`, `.github/workflows/windows-ci.yml`, `tests/operationsHub.test.ts`(`TS-59~62`) + `V225OperationsTests.cs`, 전 문서·버전 `v2.25.0` 동기화 완료.

### [2026-12-30] - [v2.24.5] VSS · NAS 탐색 · 스케줄러 즉시 실행 타임아웃·종료코드 완성 (Dual Sync)
- **`Core/RoboVssProvider.cs`**: `vssadmin`/`Win32_ShadowCopy` stdout·stderr 병렬 드레인 + 30초 타임아웃 및 `Kill()` 추가.
- **`Core/NasDiscoveryService.cs`**: `net view`/`net use`/`cmdkey /list`/`arp -a` 비동기 드레인 + 타임아웃 `Kill()` 가드 적용.
- **`ViewModels/MainViewModel.cs`**: `RunTaskNowAsync` (`schtasks /run`) stdout/stderr 리다이렉션, 5초 타임아웃 및 `ExitCode == 0` 검증 추가. 전 파일 `v2.24.5` 동기화 완료.

### [2026-12-30] - [v2.24.4] 네트워크 세션 안전 해제 · `schtasks`/자격 증명 검증 & 웹 프리뷰 정리 (Dual Sync)
- **NAS 해제/삭제 안전화 (`ViewModels/MainViewModel.cs`)**: `DisconnectNetUseAsync` `net use *` 경고 확인 게이트 및 `ExitCode`/타임아웃 검증 추가, `DeleteSpecificCredentialCommand` `catch { }` 제거 및 보안 가드·`ExitCode`/타임아웃 보고 적용.
- **간편 마법사 NAS & `schtasks` 보강 (`ViewModels/MainViewModel.cs`)**: `AuthenticateSmbShareAsync` 보안 검증·타임아웃 `Kill()` 추가, 스케줄러 등록 `StandardError` 비동기 드레인 + 7초 타임아웃 및 `DeleteTaskAsync` `ExitCode` 검증 적용.
- **웹 프리뷰 정리 (`src/components/TaskScheduler.tsx`)**: 등록·즉시 실행 알림을 `[웹 레이아웃 미리보기]` 데모 문구로 명확화하고 전 파일 `v2.24.4` 동기화 완료.

### [2026-12-30] - [v2.24.3] 비밀번호 전체 마스킹 · `cmdkey`/`net use` 오류·타임아웃 검증 & 웹 프리뷰 정리 (Dual Sync)
- **WPF 비밀번호 마스킹 (`MainWindow.xaml`, `MainWindow.xaml.cs`, `ViewModels/MainViewModel.cs`)**: `EasyWizardNasPasswordBox` `<PasswordBox>` 교체·양방향 동기화 및 탐색 팝업 `nasPassBox` `PasswordBox` 교체 완료.
- **오류/타임아웃/진단 (`ViewModels/MainViewModel.cs`)**: `DeleteNasCredentialAsync` `ExitCode == 0` 검증, `SaveNasCredentialAsync`/`DeleteNasCredentialAsync`/`ConnectNetUseAsync` `WaitForExit` 타임아웃 가드 추가, `TestNasConnectionAsync` UNC 단독 입력 허용.
- **이벤트 중복 방지 & 웹 프리뷰 (`MainWindow.xaml.cs`, `EasyBackupWizardModal.tsx`)**: `Loaded` 재진입 시 `RequestScrollToBottom`/`PropertyChanged` `-=` 후 `+=`, 고아 파일 `RecommendationGuide.tsx` 삭제, 웹 마법사 4단계 샘플 안내 명확화 및 전 파일 `v2.24.3` 동기화 완료.

### [2026-12-30] - [v2.24.2] 정밀 점검 오류 일괄 수정 · 5-탭 WPF 정합성 완성 & 보안 강화 (Dual Sync)
- **WPF 데드 바인딩 64건 제거 (`MainWindow.xaml`)**: 폐기된 Analytics 탭, Core DLL Studio 탭/위자드 모달, `ShowExternalConsole`, Windows 서비스/방화벽 카드를 제거하고 5개 활성 탭·Auto VSS 프리플라이트 카드·5대 코어 엔진 도움말 카드로 현행화. `SelectedTabIndex = 2`가 `⏰ 백업 스케줄러`로 정확히 이동하도록 수정.
- **설치/자격 증명 보안 (`installer.iss`, `MainWindow.xaml.cs`, `src/utils/robocopy.ts`)**: `installer.iss`의 폐기된 `serviceinstall`/`firewallrule` 제거(언인스톨 레거시 서비스 정리만 유지), WPF `NasPassword` `<PasswordBox>` 마스킹 양방향 동기화, React `generateNasBatchScript()` `net_use` 모드 `*` 강제 마스킹 적용.
- **진단 중복 제거·테스트·버전 동기화**: `TestNasConnectionAsync()` 단일 진단(`ValidateNasSharePathAsync`) 통합, `NasAuthManager.tsx` 미사용 코드 정리, `tests/nasAuth.test.ts` 배치 마스킹 검증 추가 및 전 파일 `v2.24.2` 동기화 완료.

### [2026-12-30] - [v2.24.1] NAS 보안 `cmdkey /add` 래퍼 미리보기 & 공유 경로 자동 검증 테스트 (Dual Sync)
- **핵심 엔진 (`Core/NasAuthHelper.cs`, `src/utils/robocopy.ts`)**: `CLI`/`CMD`/`PowerShell` 보안 `cmdkey /add` 래퍼 생성기(기본 마스킹, 안전 복사 시 평문 제외, `ZeroFreeBSTR`·`Read-Host -AsSecureString` 대화형 입력) 및 8단계 정적 UNC 경로/특수문자/경로이탈(`..`)/1219 충돌 검증 + WPF 실시간 TCP 445·Ping·접근·선택형 쓰기 프로브 구현.
- **UI 동기화 (`ViewModels/MainViewModel.NasAuthValidation.cs`, `MainWindow.xaml`, `src/components/NasAuthManager.tsx`)**: NAS 관리 패널에 보안 래퍼 미리보기/마스킹 토글/삭제 명령 복사 카드와 공유 경로 자동 검증 체크리스트 추가, `SaveNasCredentialAsync`·`DeleteNasCredentialAsync` 사전 보안 검증 가드 적용, React 웹 프리뷰 가짜 성공 메시지 제거.
- **테스트 & 버전 동기화**: `tests/nasAuth.test.ts` 및 `tests/RoboBackupStudio.Tests/NasAuthValidationTests.cs`(`TS-56 ~ TS-57`) 추가, `installer.iss`(기존 `v2.23.4` 보정)·`.csproj`·스크립트·`README.md`·`docs/` `v2.24.1` 일괄 동기화 완료.

### [2026-12-30] - [v2.24.0] 5-탭 통합 워크플로우 개편 · 저가치/미동작 모듈 제거 & WPF 주력 최적화 (Dual Sync)
- **저가치·미동작 모듈 정리 (`Core/`, `Services/`, `Program.cs`, `src/`, `installer.iss`)**: C# 백엔드(`RoboBackupWindowsService`, `RoboBandwidthThrottler`, `RoboVault`, `RoboTimeMachine`, `--service`, `ShowExternalConsole`), React 프리뷰(`PerformanceAnalytics`, `CsharpStudio`, `CoreDllStudio`, `CoreDllWizardModal`, `CSHARP_MVVM_TEMPLATES`), 설치 스크립트(`serviceinstall`, `firewallrule`) 제거 및 `MainViewModel.cs` `App.LogAppEvent` 호출 수정.
- **5-탭 통합 UI & 코어 배치 재정비 (`MainWindow.xaml`, `MainViewModel*.cs`, `App.tsx`, `Navbar.tsx`)**: Tab 1에 Pre-flight Diff & Auto VSS 프리플라이트 추가, Tab 2 라이브 동기화 집중, Tab 3에 `RoboSyncWatch` 실시간 감시 통합, Tab 4에 타임머신 복원/비교 + GFS 보존 + 자동 정리 단일 통합, Tab 5에 5대 활성 코어 엔진 카드 현행화.
- **테스트·메타데이터·문서 일괄 동기화**: TS(`tests/*.test.ts`) 및 C# xUnit(`tests/RoboBackupStudio.Tests/*.cs`) `v2.24.0` 5-탭 검증 갱신, `.csproj`·`package.json`·`build.bat`·`build.ps1`·`push_github.bat`·`installer.iss`·`README.md`·`docs/` 전체 `v2.24.0` 최신화 완료.

### [2026-12-24] - [v2.23.4] 자아성찰(Deep Audit) 결함 수정 · React/WPF UI 정합성 완성 & `docs/` 전면 최신화 (Dual Sync)
- **React UI & 기능 동기화 (`RetentionPolicySubPanel.tsx`, `SnapshotRetentionPanel.tsx`, `AutoCleanup.tsx`)**: 무제한(`0`) 게이지 바 `100%` 오버라이드 UI 버그 수정(`25%`), Job Designer/Live Runner 보존 패널에 `maxSnapshots`/`maxAgeDays`·연령 배지·사유 레이블 반영 및 미사용 임포트 정리.
- **C# WPF 모달 UX & 바인딩 수정 (`Core/RoboSnapshotRetentionService.cs`, `ViewModels/MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`)**: `ReasonsDisplay`·`AgeDaysLabel`·`IsRetentionModalEmpty`/`RetentionModalEmptyMessageText` 추가, GFS 요약 문자열 실시간 알림 및 `"무제한"`/`"Unlimited"` 다국어화 적용.
- **회귀 테스트(`TS-55`), 스크립트 & 문서 현행화**: 복합 한도 우선순위·빈 필터·디스플레이 속성 `TS-55` 테스트 추가, `push_github.bat` 및 `docs/` 전체 문서 `v2.23.4` 일괄 동기화 완료.

### [2026-12-24] - [v2.23.3] 자동정리 탭 전용 스냅샷 보존 정책 설정 서브 패널 추가 (Dual Sync)
- **엔진 확장 (`src/utils/snapshotRetention.ts`, `Core/RoboSnapshotRetentionService.cs`)**: `maxSnapshots`(최대 스냅샷 수), `maxAgeDays`(최대 보존 일수), `ageDays` 및 결정론적 `referenceDate` 파라미터 추가; 보호 항목(`minKeepLatest`/미인식 폴더) 절대 보존 규칙 유지.
- **전용 서브 패널 (`RetentionPolicySubPanel.tsx`, `AutoCleanup.tsx`, `MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`)**: 최대 스냅샷 수 & 보존 일수 슬라이더/입력/프리셋/기본값 복원/접이식 GFS 버킷, `localStorage` 자동 저장 및 실시간 영향 미리보기 연동.
- **다국어 & 테스트(`TS-53 ~ TS-54`)**: KO/EN 키 11종 동기화, TS/C# 단위 테스트 추가 및 전체 버전 `v2.23.3` 일괄 동기화 완료.

### [2026-12-24] - [v2.23.2] 자동정리 탭 타임머신 스냅샷 보존 정책 드라이런 미리보기 모달 추가 (Dual Sync)
- **드라이런 미리보기 모달 (`RetentionDryRunModal.tsx`, `AutoCleanup.tsx`, `MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`)**: Auto Cleanup 탭(웹 및 WPF Tab 4)에서 보존 한도 적용 전에 영구 삭제될 오래된 스냅샷을 KPI 카드·필터(`삭제 예정`/`보존됨`/`보호됨`/`전체`)·검색·CSV/JSON 내보내기·명시적 동의 게이트와 함께 미리 확인하는 모달 구현.
- **필터·폴더 추출 엔진 (`src/utils/snapshotRetention.ts`, `Core/RoboSnapshotRetentionService.cs`)**: `filterRetentionDecisions` / `FilterDecisions` 및 로컬 보관소 하위 폴더 자동 집계 `extractSnapshotsFromFiles` 추가.
- **다국어(`retention.modal_*` 15종) & 단위 테스트(`TS-51 ~ TS-52`)**: React/WPF KO-EN 동기화 및 TS·C# xUnit 테스트 확장, 전체 버전 `v2.23.2` 일괄 동기화 완료.

### [2026-12-24] - [v2.23.1] 자아성찰(Deep Audit) 결함 일괄 수정 · 안전 가드레일 강화 & `docs/` 전면 최신화 (Dual Sync)
- **날짜·정렬·UTC 정합성 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`)**: JS 달력 이월 날짜(`2026-02-31`) 역검증 차단, 유효 타임스탬프 우선 내림차순 정렬 통일, `LastWriteTimeUtc` 통일 및 `RestorePlanItem` `INotifyPropertyChanged` 구현으로 개별 선택 변경 시 `/L` 드라이런 즉시 무효화 적용.
- **경로·리파스 포인트·Excel UTF-8 BOM (`src/utils/snapshotRetention.ts`, `Core/RoboSnapshotRetentionService.cs`, `SnapshotRetentionPanel.tsx`, `MainViewModel.RestoreAndAlerts.cs`)**: UNC 서버 루트(`\\server`) 및 Windows 보호 폴더 차단, NTFS `ReparsePoint` 순회/삭제 차단, `fileCount` 시그니처 추적 및 CSV UTF-8 BOM(JSON 비-BOM) 출력 보강.
- **UI·다국어·상태 동기화 (`TimeMachineRestoreWizard.tsx`, `SnapshotTreeCompareView.tsx`, `Core/LocalizationService.cs`, `MainWindow.xaml`)**: 중첩 `setState` 제거, 비교 뷰 스냅샷 목록 변경 자동 보정, `retention.*` 6종 KO/EN XAML 바인딩 완성 및 `ExecuteRetentionPruneFromVmAsync` 후처리 보강.
- **회귀 테스트(`TS-49 ~ TS-50`) & `docs/`·버전 일괄 동기화**: TS 및 C# xUnit 테스트 확장, `docs/` 전체 문서 최신화 및 `v2.23.1` 버전 일괄 동기화 완료.

### [2026-12-24] - [v2.23.0] 스냅샷 보존 정책(GFS) & 안전 자동 정리 구현 (Dual Sync)
- **보존 정책·정리 엔진 (`src/utils/snapshotRetention.ts`, `Core/RoboSnapshotRetentionService.cs`)**: `minKeepLatest >= 1`, 일간/주간(ISO-Week)/월간 GFS 버킷, `maxTotalSizeMb` 초과 시 보호 항목 제외 오래된 순 정리, 미인식 폴더 보호, 보관소 경로 이탈/루트 차단 및 수식 인젝션 방어 CSV/JSON 리포트 내보내기 구현.
- **UI & WPF 통합 (`SnapshotRetentionPanel.tsx`, `TimeMachineRestoreWizard.tsx`, `MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`, `i18n.ts`, `LocalizationService.cs`)**: 작업 설정(Tab 1)과 실시간 실행(Tab 2) 마법사 내부에 통합 배치, 드라이런 미리보기+명시적 동의 게이트·설정 변경 시 자동 무효화, KO/EN 다국어 동등성 반영.
- **단위 테스트(`TS-45 ~ TS-48`) & `v2.23.0` 버전/문서 일괄 동기화**: `tests/snapshotRetention.test.ts` 및 `tests/RoboBackupStudio.Tests/SnapshotRetentionTests.cs` 추가 및 전체 파일 `v2.23.0` 동기화 완료.

### [2026-12-24] - [v2.22.4] 이중 스냅샷 파일 트리 좌우 나란히(Side-by-Side) 비교 뷰 구현 (Dual Sync)
- **트리 비교 엔진 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`)**: `buildSnapshotTreeDiff` / `filterVisibleTreeRows` 및 C# `BuildSnapshotTreeDiff` / `CompareSnapshotFoldersAsync` 구현(폴더 상태 롤업, 용량 변화량, 경로 이탈 차단).
- **UI & WPF 동기화 (`SnapshotTreeCompareView.tsx`, `TimeMachineRestoreWizard.tsx`, `MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`, `i18n.ts`, `LocalizationService.cs`)**: A/B 선택·교대, 동기화된 3열 트리 그리드, 필터/검색/접기/펼치기, B 시점 즉시 복원 연계 및 WPF Tab 1/Tab 2 동시 반영.
- **단위 테스트(`TS-43 ~ TS-44`) & `v2.22.4` 버전/문서 일괄 동기화**: TS 및 C# xUnit 테스트 확장과 전체 프로젝트 버전 일괄 동기화 완료.

### [2026-12-24] - [v2.22.3] 타임머신 스냅샷 브라우저 진입 애니메이션 & 파일 차이 하이라이트 배지 강화 (Dual Sync)
- **애니메이션 & 모션 접근성 (`src/index.css`, `TimeMachineRestoreWizard.tsx`, `MainWindow.xaml`)**: 컴포지터 전용 진입 키프레임(`.tm-panel-enter`, `.tm-step-enter`, `.tm-card-enter`, `.tm-row-enter`, `.tm-badge-enter`, `.tm-stagger-0~7`)과 `prefers-reduced-motion` 대응, WPF `Loaded` `CubicEase` 페이드·슬라이드 트리거를 양쪽 탭에 적용.
- **차이 하이라이트 배지 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`)**: `formatRestoreSizeDelta` / `FormatSizeDelta`, 스냅샷별 변경 요약 배지, 아이콘+텍스트 상태 배지, `.bak` 보호 표시 및 `RestorePlanItem` 색상/글리프 속성 동기화.
- **단위 테스트(`TS-42`) & `v2.22.3` 버전/문서 일괄 동기화**: TS 및 C# xUnit 테스트 확장과 전체 프로젝트 버전 일괄 동기화 완료.

### [2026-12-24] - [v2.22.2] 안전 복원 마법사 `/L` 드라이런 검증 & 5-비트 종료코드 비트마스크 커밋 게이트 (Dual Sync)
- **코어 엔진 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`)**: `/L` 강제 `robocopy.exe` CLI 생성, `analyzeRobocopyExitCodeBitmask` 5-비트 분해, `evaluateRestoreDryRunSimulation` / `VerifyRestoreDryRunAsync` / `CanCommitRestore` 커밋 게이트 구현.
- **UI & WPF 동기화 (`TimeMachineRestoreWizard.tsx`, `MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`, `i18n.ts`, `LocalizationService.cs`)**: `/L` 명령어 미리보기·복사, 시나리오 테스트, 5-비트 시각화 카드, 검증 통과 전 Commit 잠금 및 입력 변경 시 자동 무효화 적용(Tab 1 & Tab 2 동시 반영).
- **단위 테스트(`TS-39 ~ TS-41`) & `v2.22.2` 버전/문서 동기화**: TS 및 C# xUnit 테스트 확장과 전체 프로젝트 버전 일괄 동기화 완료.

### [2026-12-24] - [v2.22.1] 타임머신 스냅샷 브라우저 & 안전 복원 마법사 Job Designer / Live Runner 통합 구현 (Dual Sync)
- **전용 마법사 UI (`src/components/TimeMachineRestoreWizard.tsx`, `src/utils/snapshotRestore.ts`)**: 3단계 스냅샷 선택→차이 비교/필터/검색/빠른 선택→안전 확인/진행률/요약 카드 구현, `realFiles` 연동 및 `onRestoreLog` 콜백 지원.
- **양 탭 통합 배치 (`JobDesigner.tsx`, `LiveRunner.tsx`, `MainWindow.xaml` Tab 1 & Tab 2, `MainViewModel.RestoreAndAlerts.cs`)**: React 및 C# WPF 양쪽 모두 작업 설정·실시간 실행 탭에 동시 배치하고 WPF 누락 다국어 키(`Core/LocalizationService.cs`) 및 검색/빠른 선택 커맨드를 보강.
- **단위 테스트(`TS-38`) & `v2.22.1` 버전·문서 동기화**: 필터링·선택 용량 집계 테스트 추가 및 전체 버전 동기화 완료.

### [2026-12-24] - [v2.22.0] 타임머신 스냅샷 안전 복원 · 메모리 전용 외부 알림 · 실패 작업 원클릭 재실행 (Dual Sync)
- **스냅샷 복원 엔진 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`)**: `yyyy-MM-dd_HHmmss` 타임스탬프 파싱/최신순 정렬, 경로 이탈·드라이브 루트·자기덮어쓰기 차단, `신규`/`덮어쓰기`/`동일` 차이 분석 및 선택적 `.bak_yyyyMMdd_HHmmss` 백업 생성 구현.
- **외부 알림 엔진 (`src/utils/webhookNotifier.ts`, `Core/WebhookNotificationService.cs`)**: Discord/Slack/Telegram/Generic HTTPS 웹훅 4종, `both`(기본)/`failure_only` 정책 및 테스트 전송 지원, 메모리 전용 시크릿 관리·마스킹·비HTTPS/로컬호스트 차단 적용.
- **UI 통합 & 재실행 (`SnapshotRestoreAndWebhookPanel.tsx`, `ProfileQueuePanel.tsx`, `JobDesigner.tsx`, `LiveRunner.tsx`, `App.tsx`, `MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`)**: 별도 탭 없이 작업 설정/실행 화면에 접이식 카드 및 `실패 작업만 재실행` 버튼 통합 배치, KO/EN 번역 키 동시 반영.
- **단위 테스트(`TS-32 ~ TS-37`) & `v2.22.0` 버전/문서 일괄 동기화**: `tests/restoreWebhook.test.ts` 및 `tests/RoboBackupStudio.Tests/RestoreAndWebhookTests.cs` 추가 및 전체 파일 `v2.22.0` 동기화.

### [2026-12-23] - [v2.21.1] 자아성찰(Deep Audit) · 프로필/큐/보안/다국어 결함 수정 & `docs/` 전면 최신화
- **C# WPF 결함 수정 (`ViewModels/MainViewModel.ProfilesAndLanguage.cs`, `MainWindow.xaml`)**: 메모리 전용 `_sessionNasPasswords` 도입으로 프로필 전환 시 비밀번호 교차 누출/유실 차단, `RunProfileQueueAsync` 사전 `BackupSafetyValidator.ValidatePaths` 무인 차단 및 `SummaryReport == null` 거짓 성공 방지, `ui_prefs.json` 언어 저장·복원, `KO/EN` 활성 버튼 `DataTrigger` 표시, `QueueEnabled` `TwoWay` 바인딩 및 `Dispatcher` null 가드 보강.
- **검증·보안 강화 (`Core/RoboProfileQueueService.cs`, `src/utils/profileQueue.ts`, `src/App.tsx`)**: `00:00~23:59` 시각 검증·빈도 허용 목록·플래그 클램핑 및 `__proto__` 등 오염 키 차단, `excludeFiles`/`excludeDirs` 비배열 방어, 웹 큐 동일/자기포함 경로 차단 추가.
- **스크립트·다국어 정정 (`build.ps1`, `src/utils/i18n.ts`, `Core/LocalizationService.cs`, `ProfileQueuePanel.tsx`)**: `build.ps1` 구 블로그 주소(`ahbiyoutvibe.blogspot.com`) 및 구 기본 버전(`v2.21.1`) 정정, `queue.stop` 번역 키 동기화.
- **회귀 테스트(`TS-31`) & `v2.21.1` 문서/버전 일괄 동기화**: TS(`profileQueue.i18n.test.ts`)·C# xUnit(`ProfileQueueAndLocalizationTests.cs`) 테스트 확장 및 전체 메타데이터·`docs/` 동기화.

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
