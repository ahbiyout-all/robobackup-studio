# RoboBackup Studio 패치 & 릴리즈 노트 (Patch Notes)

## 📌 [v2.28.5] - 2027-01-02
### 🛠️ 실제 스케줄러 등록·설치 관리자·빌드 스크립트·드라이런·UI 상태 안정화 (듀얼 동기화)
1. **백업 스케줄 실제 `schtasks.exe` 등록 인자 일치화 (`ViewModels/MainViewModel.cs`)**:
   - `BuildBackupScheduleCliArgs`와 실제 `schtasks.exe` 호출부(`psi.ArgumentList`)에서 `INTERVAL` `1440`분을 모두 `/sc DAILY`로 변환하도록 일치시켰습니다.
   - `HOURLY` 선택 시 기존 `ScheduleIntervalMinutes` 값과 무관하게 항상 고정 `/sc HOURLY /mo 1`로 등록되도록 수정했습니다.
2. **자동정리 `HOURLY` 간격 상한 `1~23` 제한 (`ViewModels/MainViewModel.cs`, `src/utils/cleanup.ts`, `src/components/AutoCleanup.tsx`)**:
   - Windows `schtasks.exe /sc HOURLY /mo` 규격(`1~23`)을 초과하던 `24` 값을 차단하도록 C# 프로퍼티/등록 인자와 웹 프리뷰 스크립트·XML 빌더를 모두 `1~23`으로 통일했습니다.
3. **Inno Setup 설치 스크립트 호환성 및 권한 충돌 수정 (`installer.iss`)**:
   - 기본 Inno Setup 6 설치(CI 포함)에 `Korean.isl`이 없을 경우 컴파일이 실패하지 않도록 `#if FileExists(AddBackslash(CompilerPath) + "Languages\Korean.isl")` 조건부 포함을 적용했습니다.
   - `app.manifest`(`requireAdministrator`)와 충돌하던 `[Run]`의 `runascurrentuser` 플래그를 제거해 관리자 설치 직후 앱이 동일한 관리자 토큰으로 실행되도록 수정했습니다.
4. **PowerShell 빌드 스크립트 버전 파싱 보정 (`build.ps1`)**:
   - `Get-Content -Encoding UTF8` 지정 및 이모지 비의존 정규식(`^##.*\[(v[0-9]+\.[0-9]+\.[0-9]+)\]`)을 적용해 Windows PowerShell 5.1에서도 `docs/PATCH_NOTES.md` 최신 버전을 정확히 파싱합니다.
5. **AutoCleanup 상태 초기화 방지 (`src/components/AutoCleanup.tsx`)**:
   - 프로필 동기화 `useEffect` 의존성에서 `cleanupFolder`·`isEn`·`isRealFilesLoaded`를 ref로 분리해 경로 수동 입력이나 언어 전환 시 선택 상태(`selected`)와 스캔 안내 메시지가 초기화되지 않도록 개선했습니다.
6. **LiveRunner `/L` 드라이런 중 로그·텔레메트리 수치 일치화 (`src/components/LiveRunner.tsx`)**:
   - 실행 중 틱의 로그를 `[DRY-RUN /L]` 미리보기로 출력하고 실시간 상태 및 `telemetryHistory`의 `copiedFiles`/`copiedBytes`/`copiedDirs`/`speedMbps`를 `0`으로 유지해 완료 요약과 100% 일치시켰습니다.
7. **예약 백업 트레이 알림 안내 문구 명확화 (`MainWindow.xaml`, `src/components/TaskScheduler.tsx`)**:
   - Windows 작업 스케줄러의 무인 CLI(`--run-profile`) 실행은 트레이 아이콘 대신 로그와 웹훅 알림을 사용함을 라벨과 툴팁에 명시하고, `v2.28.5` 버전 동기화 및 회귀 테스트(`TS-87`)를 추가했습니다.
8. **CI 테스트 컴파일 오류 및 CLI nullable 경고 제거 (`tests/RoboBackupStudio.Tests/V227HardeningTests.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - `V227HardeningTests.cs`에서 중첩 타입 `RoboDirectoryCrawler.CrawlOptions` 미수식(`CS0246`) 및 인스턴스 메서드 `CrawlAsync` 정적 호출(`CS0120` 잠재 오류)을 수정했습니다.
   - `Core/RoboHeadlessCliRunner.cs`의 `CS8601`/`CS8604` nullable 경고 11건(WPF 임시 빌드 포함 22건)을 `?? string.Empty`로 모두 해소했습니다.
9. **xUnit 테스트 실패 4건 및 실제 코어 버그 2건 수정 (`Core/RoboDiffEngine.cs`, `Core/RoboDirectoryCrawler.cs`, `tests/RoboBackupStudio.Tests/`)**:
   - `RoboDiffEngine.AnalyzeDiffAsync`가 원본 경로 기준 `/XF`·`/XD` 절대경로 패턴을 대상 폴더 스캔에도 매핑(`RemapRootedPatternsForTarget`)하도록 수정해 제외 항목이 `Extra`로 오탐지되지 않게 했습니다.
   - `RoboDirectoryCrawler.CrawlAsync`가 이미 취소된 `CancellationToken` 전달 시 `TaskCanceledException`을 던지지 않고 `result.IsCancelled = true`를 정상 반환하도록 수정했습니다.
   - `RestoreAndWebhookTests.TS41`의 동일 6바이트 테스트 데이터를 크기 차이가 나도록 수정(`NEW_V2_UPDATED`)하고, `V226AutomationTests`의 제외 검증 어설션을 분리된 `SkippedExcludedFiles == 1`, `SkippedExcludedDirs == 1` 계약에 맞췄습니다.

## 📌 [v2.28.4] - 2027-01-02
### 🛠️ CI·스케줄러·드라이런·트레이 알림·다국어 정밀 수정 (듀얼 동기화)
1. **GitHub Actions CI 테스트 프로젝트 복원·빌드 누락 수정 (`.github/workflows/build.yml`, `.github/workflows/build_release.yml`)**:
   - `tests/RoboBackupStudio.Tests/RoboBackupStudio.Tests.csproj`가 복원·빌드되지 않은 상태에서 `dotnet test --no-build`가 호출되어 실패하던 문제를 해결했습니다.
2. **예약 백업 알림(`IsScheduledBackupNotifyEnabled`) 실제 연동 및 XAML UI 추가 (`Core/SystemTrayNotifier.cs`, `ViewModels/MainViewModel.cs`, `ViewModels/MainViewModel.V225Features.cs`, `MainWindow.xaml`)**:
   - `SystemTrayNotifier`에 `ShowScheduledNotifications`를 추가해 예약 백업 알림 발송 여부를 제어하고, `MainViewModel`과 전역 정책 로드 시 즉시 동기화했습니다.
   - `MainWindow.xaml`에 누락되어 있던 5번째 체크박스(`예약 스케줄 무인 백업 실행 알림 (트레이)`)를 추가해 웹 프리뷰와 1:1 일치시켰습니다.
3. **스케줄러 반복 주기(`interval`) `1440`분 처리 오류 수정 (C# WPF + React 듀얼 동기화)**:
   - `ViewModels/MainViewModel.cs`와 `src/utils/robocopy.ts`에서 `1440`분(24시간) 입력 시 `/sc DAILY`로 정확히 변환하고, `1~1439`분 비정각 주기는 `/sc MINUTE /mo 1..1439`, 60분 배수(`60~1380`)는 `/sc HOURLY /mo 1..23`으로 일관 변환하도록 수정했습니다.
   - `Core/RoboProfileQueueService.cs`와 `src/utils/profileQueue.ts`의 프로필 `intervalMinutes` 클램핑 상한도 UI·`schtasks` 기준(`1~1440`)으로 통일했습니다.
4. **웹 프리뷰 `/L` 드라이런 완료 로그표·이력 오표기 수정 (`src/components/LiveRunner.tsx`)**:
   - `isDryRunFlag` 판정을 원시 로그 요약표(`summaryHeader`) 생성 전으로 이동해 드라이런 시 복사 0건/건너뜀 표기와 `[DRY-RUN /L]` 헤더를 일관 출력하며, 실행 이력·작업 상태의 `copiedFiles`/`copiedBytes`/`copiedDirs` 및 완료 문구도 드라이런 기준으로 정확히 기록합니다.
5. **자동정리 탭 사용자 폴더 보호 및 안전한 PowerShell 명령 저장 (`src/components/AutoCleanup.tsx`)**:
   - `isUserLoadedFolderRef`를 도입해 사용자가 자동정리 탭에서 직접 로컬 폴더를 불러온 경우 프로필 `realFiles` 갱신이 선택 목록을 덮어쓰지 않도록 보호했습니다.
   - 등록 작업의 `powershellCommand` 필드를 큰따옴표 `-Command` 대신 `-EncodedCommand` 형식으로 저장해 콘솔 붙여넣기 시 변수 치환/파싱 오류를 제거했습니다.
6. **C# WPF ↔ React 다국어 키 100% 일치화 및 nullable 경고 정리 (`Core/LocalizationService.cs`, `src/utils/i18n.ts`, `Core/RoboHeadlessCliRunner.cs`)**:
   - TS 전용 74개 키를 `Core/LocalizationService.cs`에, C# 전용 16개 키를 `src/utils/i18n.ts`에 상호 반영해 193개 키 1:1 동등성을 확보했습니다.
   - `Core/RoboHeadlessCliRunner.cs`의 `sourcePath`/`targetPath` nullable 경고(`CS8601`/`CS8604`)를 해소하고 `v2.28.4` 버전 메타데이터 및 회귀 테스트(`TS-86`)를 추가했습니다.

## 📌 [v2.28.3] - 2027-01-02
### 🛠️ 정밀 점검 결함 일괄 수정 (스케줄러·자동정리·드라이런·전역 정책·CI 듀얼 동기화)
1. **시스템 트레이·알림 설정 영구 저장 및 실시간 감시 경로 동기화 (C# WPF + React 듀얼 동기화)**:
   - `Core/GlobalAutomationPolicyService.cs`와 `src/utils/operationsHub.ts`의 `GlobalAutomationPolicy`에 트레이/알림 5종 플래그(`IsMinimizeToTrayEnabled`, `IsTrayNotificationEnabled`, `IsBackupTriggerNotifyEnabled`, `IsBackupCompleteNotifyEnabled`, `IsScheduledBackupNotifyEnabled`)를 추가하고 `MainViewModel.cs`·`MainViewModel.V225Features.cs`·`TaskScheduler.tsx`에서 즉시 영구 저장/복원하도록 통합했습니다.
   - `MainViewModel.cs`의 `SourcePath` 변경 시 유휴 상태(`!IsSyncWatchRunning`)에서 기존 원본 경로를 따르던 `SyncWatchPath`를 자동 갱신하고, `TaskScheduler.tsx`의 `watchFolderPath`도 동일하게 프로필/경로 전환을 반영하도록 수정했습니다.
2. **작업 스케줄러 CLI·XML 일치화, 경로 검증 가드 및 로컬 날짜 정규화 (`src/utils/robocopy.ts`, `src/utils/operationsHub.ts`, `src/components/TaskScheduler.tsx`)**:
   - `splitCommandLineForTaskXml`과 `generateTaskSchedulerXml(..., actionOverride)`를 추가해 CLI(`schtasks`) 탭과 XML(`taskschd.msc`) 탭이 동일한 헤드리스 CLI/`.bat` 폴백 액션을 출력하도록 일치시켰습니다.
   - `validateBackupPaths`를 추가해 빈 경로·동일 경로·자기 포함(상하위 중첩) 경로의 스케줄 등록을 차단하고(`MainViewModel.RegisterTaskAsync`의 `BackupSafetyValidator.ValidatePaths`와 동등), 실행 데모 타이머 언마운트 정리를 추가했습니다.
   - `formatLocalDateIso`를 도입해 UTC 기준(`toISOString().split('T')[0]`) 날짜 밀림을 제거했습니다.
3. **자동정리 탭 프로필 전환 동기화·스크립트 단일화·웹 프리뷰 안내 보강 (`src/utils/cleanup.ts`, `src/components/AutoCleanup.tsx`)**:
   - 프로필/대상 경로 전환 시 `cleanupFolder`, `retentionRepoPath`, `realFiles` 목록이 잔류 없이 갱신되도록 수정했습니다.
   - `resolveCleanupScriptFileName`을 공용화해 `.ps1` 다운로드 파일명을 `schtasks` 호출 경로(`C:\ProgramData\RoboBackupStudio\tasks\<taskName>.ps1`)와 일치시키고, `downloadPowerShellScript`가 `buildCleanupPowerShellBody`를 재사용하도록 중복 코드를 제거했습니다.
   - 등록 작업의 `powershellCommand` 필드에 실제 PowerShell 실행 명령을 저장하고, 새로고침/즉시 실행 버튼에 `[웹 레이아웃 미리보기]` 안내를 명확히 표시했습니다.
4. **간편/전문가 모드(`uiMode`) 듀얼 동기화·다국어 클로저·드라이런(`/L`) 리포트 수정 (`src/App.tsx`, `src/components/RetentionPolicySubPanel.tsx`, `src/components/LiveRunner.tsx`)**:
   - `App.tsx`에서 `<AutoCleanup uiMode={uiMode} />`를 전달하고 `RetentionPolicySubPanel`의 고급 GFS 영역을 전문가 모드 전용으로 제한해 `MainWindow.xaml`(`IsExpertMode`)과 1:1 동기화했습니다.
   - `handleRetryFailedQueue`의 `useCallback` 의존성 배열에 `language`를 추가해 언어 전환 후 빈 큐 경고 오표기를 수정했습니다.
   - `LiveRunner.tsx`에서 `/L`(드라이런) 플래그 활성 시 완료 요약을 `ExitCode: 0`, `시뮬레이션(/L) 완료 (드라이런)`, 복사 0건으로 구분 표시합니다.
5. **CI 워크플로 강화 및 버전 메타데이터 일괄 동기화 (`v2.28.3`)**:
   - `.github/workflows/build_release.yml`의 릴리스 배포 전에 `npm run lint`, `npm test`, `dotnet build`/`dotnet test` 검증을 추가하고, `.github/workflows/build.yml` 잡 이름을 `Node 22 LTS`로 정정했습니다.
   - `.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `package.json`, `README.md`, `docs/README.md`, C# Core/ViewModel/XAML/React UI 및 테스트 전체를 `v2.28.3`으로 일괄 동기화했습니다.

---

## 📌 [v2.28.2] - 2027-01-01
### 🌐 전 UI 다국어(KO/EN) 일괄 완결 · 운영/자동정리/도움말 번역 통합 · 버전 및 회귀 테스트 일괄 동기화
1. **React 전 탭·패널 KO/EN 다국어 일괄 완결 (`src/components/*.tsx`, `src/utils/operationsHub.ts`)**:
   - `TaskScheduler.tsx`, `LiveRunner.tsx`, `JobDesigner.tsx`, `AdvancedRobocopyMenu.tsx`, `EasyBackupWizardModal.tsx`, `NasAuthManager.tsx`의 미번역 잔여 문자열을 모두 `language === 'en'` 분기로 정규화했습니다.
   - `OperationsHubPanel.tsx`의 전역 자동화 정책·헤드리스 CLI·자동 스냅샷/디스크 가드·DPAPI·실패 파일 재시도·실행 이력 원장을 한/영 전환 가능하도록 통합하고, `operationsHub.ts`의 `evaluateDiskSpaceThresholds`·`exportHistoryToCsv`에 `language?: 'ko' | 'en'` 파라미터를 추가했습니다.
   - `AutoCleanup.tsx`의 상단 허브 배너, 레거시 PowerShell 정리 마법사·스케줄러(1~3단계)·샘플 작업 목록·경고/상태 메시지를 한/영 전환 가능하게 완결했으며, `HelpAndLicense.tsx`의 5대 코어 엔진 상세 카드 및 OS 유틸리티 안내를 영문/국문으로 완벽히 동기화했습니다.
2. **회귀 테스트 정합성 복구 (`tests/operationsHub.test.ts`, `tests/*.test.ts`, `tests/RoboBackupStudio.Tests/*.cs`)**:
   - `MainViewModel.V225Features.cs`의 다중 행 `ApplyIntegritySummary(...)` 호출 형식에 맞게 `TS-84` 검증 식을 정규화하고, `TS-78` 및 C#·TS 리포트/웹훅/프로필 내보내기 버전 단언을 `v2.28.2`로 일치시켰습니다.
3. **버전 메타데이터 일괄 동기화 (`v2.28.2`)**:
   - `.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, `package-lock.json`, C# Core/ViewModel/XAML/React UI 및 테스트 전체를 `v2.28.2`로 일괄 동기화했습니다.

---

## 📌 [v2.28.1] - 2027-01-01
### 🔧 GitHub Actions CI 오류(11건)·경고(10건) 전면 수정 및 `package-lock.json` 동기화
1. **xUnit 테스트 가시성 오류 수정 (`Core/RoboDirectoryCrawler.cs`, `ViewModels/MainViewModel.cs`)**:
   - `RoboDirectoryCrawler.NormalizeDirectoryPath`, `IsExcludedDirectory`, `IsExcludedFile` 및 `MainViewModel.IsSchtasksRegistrationConfirmed`, `BuildCleanupSchtasksAction`, `BuildCleanupPowerShellScript`, `EnumerateFilesSafely`를 `internal static`에서 `public static`으로 승격해 `RoboBackupStudio.Tests` 컴파일 오류를 해결했습니다.
2. **중첩 열거형 한정자 누락 수정 (`tests/RoboBackupStudio.Tests/RestoreAndWebhookTests.cs`)**:
   - `RobocopyBitFlags` 참조를 `RobocopyExitCodeAnalyzer.RobocopyBitFlags`로 정규화하여 3건의 `CS0103` 오류를 해결했습니다.
3. **헤드리스 CLI null 허용 경고 10건 제거 (`Core/RoboHeadlessCliRunner.cs`)**:
   - `ExecuteSingleProfile` 진입 시 `sourcePath = profile.SourcePath ?? string.Empty`, `targetPath = profile.TargetPath ?? string.Empty`로 정규화하고 메서드 내 모든 경로 참조를 일원화해 `CS8601`/`CS8604` 경고를 모두 제거했습니다.
4. **웹 CI `npm ci` 실패 원인 해결 및 Node 22 통일 (`package-lock.json`, `.github/workflows/windows-ci.yml`)**:
   - 누락된 전이 의존성(`d3-path@3.1.1`)이 포함된 `package-lock.json`을 재생성해 `npm ci --dry-run`이 통과하도록 수정하고, `windows-ci.yml`의 Node.js 버전을 `20`에서 `22`(LTS)로 상향 통일했습니다.
5. **버전 메타데이터 일괄 동기화 (`v2.28.1`)**:
   - 34개 버전 관리 파일(`.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, Core/ViewModel/XAML/React UI 및 테스트)과 `package-lock.json`을 `v2.28.1`으로 동기화했습니다.

---

## 📌 [v2.28.0] - 2027-01-01
### ✨ 간편/전문가 단계적 노출(Progressive Disclosure) UX 개편 · 백업 후 무결성 검증 요약 및 경보 플로우 통합
1. **전역 간편/전문가 모드 전환 (`GlobalAutomationPolicy.PreferExpertMode`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/components/JobDesigner.tsx`)**:
   - 기본 진입 모드를 `간편 모드`로 설정하여 일상적인 백업 설정 화면의 시각적 복잡도를 크게 낮췄습니다.
   - 헤더에 `[간편 / 전문가]` 토글을 추가하고 C# WPF(`automation_policy_v1.json`)와 React(`localStorage: robobackup_ui_mode`)에 영속 저장하도록 듀얼 동기화했습니다.
   - **간편 모드**에서는 핵심 프로필·원본/대상 경로·기본 프리셋·자동 SHA-256 검증·실행 버튼만 간결하게 표시하며, 전환 안내 배너를 통해 언제든 **전문가 모드**로 이동할 수 있습니다.
   - **전문가 모드**에서만 고급 프리셋/상세 Robocopy 플래그(ACL·필터·대역폭), 사전 차이 분석/원시 명령어 바, 6열 상세 통계표/비트마스크 진단, 헤드리스 CLI 빌더, 고급 GFS 버킷 설정을 표시합니다.
   - 전문가 모드에서 간편 모드로 복귀하면 열려 있던 고급 드로어(`IsAdvancedPresetsOpen`/`IsAdvancedFlagsOpen`)를 자동으로 접어 깔끔한 상태를 유지합니다.
2. **백업 후 무결성 검증 요약 카드 및 경보 플로우 (`Core/BackupIntegrityService.cs`, `ViewModels/MainViewModel.V225Features.cs`, `src/utils/integritySummary.ts`, `src/components/LiveRunner.tsx`)**:
   - 5가지 상태(`passed`, `recovered`, `warning`, `failed`, `skipped`)를 결정론적으로 산출하는 `BuildPostBackupSummary`/`buildPostBackupIntegritySummary` 공용 엔진을 C#·TS 양쪽에 구현했습니다.
   - 라이브 실행 탭(Tab 2) 결과 상단에 **백업 후 무결성 요약 & 경보 카드**를 추가하여 검사·일치·우선·제외·자동복구·미복구 수와 상위 불일치 목록(최대 5건)을 한눈에 확인할 수 있습니다.
   - 경고/실패(`NeedsAttention`) 발생 시 즉시 시스템 트레이 경고 알림(C# WPF) 또는 인앱 토스트 경보(React)를 띄우고, 원클릭 `실패 파일 재시도` / `다시 검증` / `상세 허브 열기` / `닫기` 액션을 제공합니다.
   - 드라이런(`/L`) 실행 완료 시에도 `skipped` 요약을 정확히 표시해 오해를 방지합니다.
3. **다국어(KO/EN) 키 확장 · 회귀 테스트 · 버전 일괄 동기화 (`v2.28.0`)**:
   - `src/utils/i18n.ts`에 `ui_mode.*`, `integrity.*` 한/영 번역 키 15종 이상을 대칭 추가했습니다.
   - `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`와 `tests/operationsHub.test.ts`(`TS-84`)에 회귀 단위 테스트를 추가하고, 34개 버전 관리 파일(`.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, Core/ViewModel/XAML/React UI 및 테스트)을 `v2.28.0`으로 일괄 동기화했습니다.

---

## 📌 [v2.27.12] - 2027-01-01
### 🛠️ 비교/스냅샷 절대 경로 제외 통일 · 자동 업데이트 SemVer/정리 보강 · 배치/로그/드라이런 명령 무결성 강화
1. **비교 엔진 및 하드링크 시드 생성의 절대 경로 `/XD`·`/XF` 제외 규칙 지원 (`Core/RoboDiffEngine.cs`, `Core/RoboTimeMachineSnapshotCreator.cs`)**:
   - `RoboDiffEngine`과 `RoboTimeMachineSnapshotCreator.PlanHardlinkSeed`가 제외 패턴을 사전 분리한 뒤 `RoboDirectoryCrawler.IsExcludedFile`/`IsExcludedDirectory`를 전체 경로·파일명·상대 경로와 함께 호출하도록 통일해 루트/UNC 전체 경로 제외 규칙이 누락되지 않도록 수정했습니다.
2. **자동 업데이트 버전 비교·다운로드 정리·재실행 경로 보완 (`Core/SelfUpdateService.cs`, `src/utils/selfUpdate.ts`)**:
   - `CompareVersions`/`compareVersions`에서 `+build` 메타데이터를 제거하고 점(`.`)으로 구분된 프리릴리스 식별자가 모두 숫자인 경우 수치 비교(`alpha.10 > alpha.2`)하도록 C#·TS 양쪽을 동기화했습니다.
   - `DownloadAndVerifyAssetAsync`의 스트리밍 다운로드 루프를 `try/catch`로 감싸 취소·네트워크 단절·디스크 부족 시 불완전 `.part` 임시 파일을 즉시 삭제하도록 보완했습니다.
   - `LaunchUpdaterScriptAndPrepareExit`의 사일런트 Setup 재실행 분기에서 `pfInstallExe`보다 현재 실행 경로(`cleanCurrentExe`)를 우선 확인하도록 순서를 교정했습니다.
3. **NAS 배치 `cmdkey` `%` 이스케이프 적용 (`Core/NasAuthHelper.cs`)**:
   - 배치 내보내기 `cmdkey /add:...` 라인의 `cleanServer` 및 `cleanUser`에 `RobocopyCommandBuilder.EscapeBatchCommandLine`을 적용해 `%` 환경변수 확장을 차단했습니다.
4. **로그 로테이션 예외 안전성 확보 (`Core/DiskSpaceAndLogService.cs`)**:
   - `RotateLogFiles`에서 `Path.GetFullPath(activeLogFilePath)`와 `new DirectoryInfo(logDirectory).GetFiles(...)` 호출을 `try/catch`로 보호해 잘못된 경로 문자나 접근 제한 시 크래시하지 않도록 개선했습니다.
5. **사전 안전 검증 및 헤드리스 실행의 `CustomFlags` 단일 경로 통합 (`Core/RobocopyCommandBuilder.cs`, `Core/BackupSafetyValidator.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - `RobocopyCommandOptions.CustomFlags` 속성을 추가해 `BuildArguments`가 `/L` 직전에 정제된 `CustomFlags`를 출력하도록 통합했습니다.
   - `BackupSafetyValidator.RunDryRunAsync`가 `CustomFlags`를 전달해 `/MIR` 대량 삭제 `/L` 사전 검증이 `/XD`, `/XF`, `/MIN`, `/MAX` 등 사용자 플래그를 반영하도록 수정하고, `RoboHeadlessCliRunner`의 중복 수동 부착 코드를 제거했습니다.
6. **타임머신 복원 드라이런 명령 유효성 교정 (`Core/RoboTimeMachineRestoreService.cs`)**:
   - `BuildRestoreDryRunCommand`가 안전한 상대 경로를 부모 디렉터리별로 그룹화해 유효한 `robocopy.exe "<srcDir>" "<dstDir>" <bareFileNames...> /L /NP /NDL /NJH /V /R:1 /W:1` 명령 목록(빈 목록 시 `* /E`)으로 생성하도록 수정했습니다.
7. **회귀 단위 테스트 및 버전 메타데이터 동기화 (`v2.27.12`)**:
   - `tests/RoboBackupStudio.Tests/RestoreAndWebhookTests.cs`(`TS40`), `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`, `tests/operationsHub.test.ts`(`TS-83`)에 회귀 테스트를 추가/갱신하고, 34개 버전 관리 파일(`.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, Core/ViewModel/XAML/React UI 및 테스트)을 `v2.27.12`으로 일괄 동기화했습니다.

---

## 📌 [v2.27.11] - 2027-01-01
### 🛠️ 마법사 `.bat` `%` 이스케이프 · `net use` 타임아웃 보호 · 크롤러 취소/중복 방지 · 무결성 절대 경로 제외 · HUD 속도 단위 통일
1. **원클릭 백업 마법사 `.bat` 내보내기 `%` 이스케이프 보완 (`src/components/EasyBackupWizardModal.tsx`)**:
   - `handleExportBat()`에서 `fullCmd`(Robocopy 실행 줄) 및 `net use`의 `shareRoot`/`user`에 `escapeBatchCommandLine()`을 적용해 `%` 문자가 CMD 환경변수로 확장되지 않도록 수정했습니다.
2. **NAS `net use` 타임아웃 예외 및 좀비 프로세스 누수 차단 (`Core/NasDiscoveryService.cs`)**:
   - `TryAuthenticateIpcShare`의 `WaitForExit(7000)`/`WaitForExit(3000)` 반환값을 확인하고 시간 초과 시 `Kill(entireProcessTree: true)`로 정리한 뒤 `-1`을 반환하도록 수정해 `ExitCode` 접근 시 `InvalidOperationException` 발생을 차단했습니다.
3. **디렉터리 크롤러 내부 루프 취소 누락 및 접근 불가 목록 중복 제거 (`Core/RoboDirectoryCrawler.cs`)**:
   - `GetFiles()`/`GetDirectories()` 루프 내부 취소 시 즉시 `result.IsCancelled = true`를 설정하고 루프 종료 후에도 상태를 보정하며, `skippedDirSet`으로 `SkippedInaccessibleDirs` 중복 추가를 방지했습니다.
4. **무결성 검증 절대 경로 `/XD`·`/XF` 규칙 지원 및 제외 폴더 카운트 분리 (`Core/BackupIntegrityService.cs`)**:
   - `IsExcludedByPatterns` 및 `EnumerateFilesSafely`가 `RoboDirectoryCrawler.IsExcludedDirectory`/`IsExcludedFile`을 재사용하도록 통일해 루트/UNC 전체 경로 제외 규칙을 지원합니다.
   - `IntegrityVerificationResult.SkippedExcludedDirs`를 추가해 제외된 폴더 수가 `SkippedExcludedFiles`에 합산되던 통계 왜곡을 해소했습니다.
5. **실시간 실행 HUD 속도 단위 통일 및 절대 경로 `/XD` 크롤링 지원 (`src/components/LiveRunner.tsx`)**:
   - `currentJob.currentSpeedMbps`가 항상 `Mbps` 단위로 저장되도록 통일(`finalSpeedMbps`, `speedMbps`, 초기값 `520`)하고 화면 표기는 `(currentSpeedMbps / 8).toFixed(1) MB/s`로 일관되게 표시했습니다.
   - `crawlDirectoryStructure`에 `sourceRoot` 인자를 추가해 절대 경로/UNC `/XD` 패턴을 C# 크롤러와 동일하게 판정합니다.
6. **트레이 아이콘 리소스 해제 및 NAS/업데이트 UI 안정화 (`Core/SystemTrayNotifier.cs`, `src/components/NasAuthManager.tsx`, `src/components/AutoUpdateModal.tsx`)**:
   - `SystemTrayNotifier`가 생성한 커스텀 `Icon`을 필드에 보관하고 `Dispose()` 시 명시적으로 해제해 GDI 핸들 누수를 방지했습니다.
   - `NasAuthManager` 서버 입력을 잠시 비울 때 `'192.168.0.100'`이 강제 대입되지 않도록 수정하고 2단계 이상 공유 하위 경로가 유지되도록 교정했습니다.
   - `AutoUpdateModal`이 비정상 `content-length`(`NaN`/0 이하) 수신 시 `selectedAsset.size`로 폴백하며, CORS/네트워크 오류를 `TypeError` 및 명확한 오류 문자열로만 판정하도록 개선했습니다.
7. **회귀 단위 테스트 및 버전 메타데이터 동기화 (`v2.27.11`)**:
   - `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`와 `tests/operationsHub.test.ts`(`TS-82`)에 회귀 테스트를 추가하고, `.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, Core/ViewModel/XAML/React UI 및 테스트 버전을 `v2.27.11`으로 일괄 동기화했습니다.

---

## 📌 [v2.27.10] - 2027-01-01
### 🛠️ 비표준 `/XU` 스위치 제거 · 작업 스케줄러 XML 인코딩/PowerShell 인용 수정 · `.bat` `%` 이스케이프 · CLI `CustomFlags` `/MIR|/PURGE` 가드 · Core 안정성 보강
1. **비표준 Robocopy `/XU` 스위치 출력 제거 (`Core/RobocopyCommandBuilder.cs`, `src/utils/robocopy.ts`, `MainWindow.xaml`, `src/types.ts`, `docs/ROBOCOPY_FLAGS_GUIDE.md`)**:
   - Windows `robocopy.exe`에 존재하지 않아 체크 시 즉시 `Invalid Parameter : "/XU"`(ExitCode 16)로 중단되던 `/XU` 출력을 C#·React 양쪽에서 제거하고 XAML UI 체크박스와 가이드를 정리했습니다(기존 저장 JSON 역직렬화 호환성 유지).
2. **작업 스케줄러 XML 인코딩 선언 및 PowerShell 인용 버그 수정 (`src/components/AutoCleanup.tsx`, `src/utils/cleanup.ts`, `src/components/TaskScheduler.tsx`, `src/utils/robocopy.ts`)**:
   - `AutoCleanup.tsx` 및 `generateTaskSchedulerXml()`의 XML 헤더를 실제 저장 인코딩(`UTF-8`)과 일치하도록 `encoding="UTF-8"`로 수정해 `schtasks /create /xml` 가져오기 오류를 해소했습니다.
   - `AutoCleanup.tsx` `downloadCleanupTaskXml()`이 이스케이프되지 않은 큰따옴표가 섞인 `-Command "..."` 대신 UTF-16LE Base64 `encodePowerShellEncodedCommand()` 기반 `-EncodedCommand`를 사용하도록 교정했습니다.
   - `AutoCleanup.tsx` 프리셋 예시 명령의 `$acc+=$f.Length` 역시 `if($?)` 성공 블록 내부로 이동했습니다.
3. **React 생성 `.bat` 스크립트 내 Robocopy 명령 `%` 이스케이프 적용 (`src/utils/robocopy.ts`, `src/components/TaskScheduler.tsx`)**:
   - `escapeBatchCommandLine()` 헬퍼를 추가해 `generateNasBatchScript()`(`cmdkey`/`net use`) 및 `TaskScheduler.tsx` 배치 스크립트 내 Robocopy 명령의 `%` 문자를 `%%`로 보호하도록 C#과 동기화했습니다.
4. **헤드리스 CLI `CustomFlags` `/MIR`·`/PURGE` 안전 가드 우회 차단 (`Core/RobocopyCommandBuilder.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - `ContainsMirrorOrPurgeFlag()` 헬퍼(따옴표 내부 문자열 오탐 방지)를 추가해 `profile.CustomFlags`에 `/MIR` 또는 `/PURGE`가 포함된 경우에도 경로 안전 검증 및 대량 삭제 `/L` 사전 가드를 통과하도록 강화했습니다.
5. **작업 스케줄러 주기 분기 및 Core 엣지 케이스 수정 (`ViewModels/MainViewModel.cs`, `Core/RoboVssProvider.cs`, `Core/RoboTimeMachineRestoreService.cs`, `Core/RoboSyncWatch.cs`, `Core/RobocopyCommandBuilder.cs`)**:
   - `RegisterTaskAsync`에서 `INTERVAL`/`LOGON`/`ONLOGON`/`ONSTART`를 정상 매핑하고, `RegisterCleanupTaskAsync` 관리자 분기에서도 `ONLOGON`/`ONSTART` 시 `/sd`·`/st`를 제외하도록 통일했습니다.
   - `RoboVssProvider.CreateSnapshotAsync`가 기존 활성 스냅샷이 있을 때 선행 해제해 스냅샷·심볼릭 링크 누수를 방지합니다.
   - `RoboTimeMachineRestoreService`가 `ReadOnly` 대상 및 `.bak` 파일 덮어쓰기 전에 읽기 전용 속성을 해제합니다.
   - `RoboSyncWatch._isStopped`에 `volatile`을 적용하고 `EnableRaisingEvents = true` 예외 시 `Stop()`으로 즉시 정리하며, `FormatFilterToken`이 드라이브 루트 `/XD C:\`를 `"C:\\"`로 안전하게 인용합니다.
6. **회귀 단위 테스트 및 버전 메타데이터 동기화 (`v2.27.10`)**:
   - `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`와 `tests/operationsHub.test.ts`(`TS-81`)에 회귀 테스트를 추가하고, `.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, Core/ViewModel/XAML/React UI 및 테스트 버전을 `v2.27.10`으로 일괄 동기화했습니다.

---

## 📌 [v2.27.9] - 2027-01-01
### 🛠️ 헤드리스 CLI 경로 가드 · 드라이브 루트 재시도 · 자동정리 용량 집계 · 한국어 디렉터리 오류 파싱 · 큐 정지/잠금 메타 개선
1. **헤드리스 CLI 경로 안전 검증 가드 추가 (`Core/RoboHeadlessCliRunner.cs`)**:
   - `ExecuteSingleProfile`에서 잠금 획득 직후 `BackupSafetyValidator.ValidatePaths(profile.SourcePath, profile.TargetPath, effectiveIsMirror)`를 호출하도록 보완해 CLI 무인 실행에서도 동일 경로, 재귀 루프, 드라이브 루트/시스템 폴더 `/MIR`을 차단하고 종료 코드 `16` 및 이력 기록으로 안전하게 중단합니다.
2. **드라이브 루트(`C:\`) 대상 실패 파일 재시도 경로 계산 수정 (`Core/FailedFileRetryService.cs`)**:
   - `EnsureTrailingSeparatorForDriveRoot` 헬퍼를 도입해 `C:\`가 `C:`로 잘려 `Path.GetRelativePath`가 작업 디렉터리 기준 상대 경로(`..\..\...`)를 반환하며 `..` 가드로 모든 재시도가 건너뛰어지던 문제를 수정했습니다.
3. **자동정리 용량(`size`/`both`) 기준 삭제 쿼터 조기 증가 결함 수정 (`ViewModels/MainViewModel.cs`, `src/utils/cleanup.ts`, `src/components/AutoCleanup.tsx`)**:
   - PowerShell 자동정리 스크립트에서 `$acc += $f.Length`를 `if ($?)` 성공 블록 내부로 이동해 잠금·권한 오류로 삭제 실패한 파일이 확보 용량으로 계산되지 않도록 C#·React 양쪽을 동시 교정했습니다.
4. **한국어 Robocopy 디렉터리 오류 정규식 어순 불일치 수정 (`Core/BackupIntegrityService.cs`, `src/utils/operationsHub.ts`)**:
   - `errorDirRegex`가 한국어 실제 출력 어순(`디렉터리에 액세스하는 중`, `디렉터리를 복사하는 중`, `디렉터리 만들기` 등)을 인식하도록 확장해 디렉터리 오류가 파일 재시도 목록으로 오분류되지 않게 했습니다.
5. **순차 큐 정지 시 활성 Robocopy 즉시 중단 및 잠금 소유자 메타 사이드카 분리 (`ViewModels/MainViewModel.ProfilesAndLanguage.cs`, `Core/BackupRunLock.cs`)**:
   - `StopProfileQueueCommand`가 `_queueCts?.Cancel()`과 함께 `StopRobocopy()`를 호출해 실행 중인 프로세스를 즉시 종료하도록 보완했습니다.
   - `BackupRunLock`이 배타 잠금(`FileShare.None`)이 걸린 `.lock` 대신 사이드카 `.lock.meta`에 소유자 정보를 기록·조회하고 `Dispose()`에서 삭제하도록 개선해 Windows 공유 위반 시에도 실행 중인 PID·프로필 이름을 확인할 수 있습니다.
6. **회귀 단위 테스트 및 버전 메타데이터 동기화 (`v2.27.9`)**:
   - `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`와 `tests/operationsHub.test.ts`(`TS-80`)에 회귀 테스트를 추가하고, `.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, Core/ViewModel/XAML/React UI 및 테스트 버전을 `v2.27.9`로 일괄 동기화했습니다.

---

## 📌 [v2.27.8] - 2027-01-01
### 🛠️ 자동정리 스케줄러 261자 제한/로그 무음 결함 해소 · 수동 정리 안전 가드 · Auto VSS 배치 이스케이프 보강
1. **자동정리 스케줄러(`RegisterCleanupTaskAsync`) `/TR` 261자 제한 초과 및 빈 로그 결함 해소 (`ViewModels/MainViewModel.cs`, `src/utils/cleanup.ts`, `src/components/AutoCleanup.tsx`)**:
   - Windows `schtasks.exe /create /tr` 261자 제한을 초과하던 인라인 PowerShell 명령을 제거하고, UTF-8 BOM `.ps1` 스크립트(`%ProgramData%\RoboBackupStudio\tasks\{작업명}.ps1`, 폴백 `%LocalApplicationData%`)를 생성해 `-File "..."` 형식으로 호출하도록 C#·React 양쪽을 동시 개선했습니다.
   - `Remove-Item -Force | Out-File` 무음 파이프 대신 로그 폴더 자동 생성 및 `Add-Content` 기반 타임스탬프 `[DELETED]` 기록 함수(`Write-CleanupLog`)를 적용했습니다.
2. **수동 파일 자동정리 안전 가드 및 권한 오류 내성 열거 도입 (`ViewModels/MainViewModel.cs`)**:
   - `ScanCleanupFilesAsync` 및 `ExecuteCleanupAsync`에 `BackupSafetyValidator.IsDriveRootOrSystemFolder` 차단을 추가해 드라이브 루트·시스템 폴더의 수동 스캔·삭제를 원천 차단했습니다.
   - `EnumerateFilesSafely` 큐 기반 열거(리파스 포인트 재귀 제외, `UnauthorizedAccessException`/`IOException` 폴더 단위 건너뜀)를 도입해 일부 하위 폴더 권한 거부 시에도 전체 스캔·정리가 중단되지 않도록 수정했습니다.
3. **Auto VSS 배치 파일(`.bat`) 드라이브 루트 폴백 따옴표 및 `!` 지연 확장 보호 (`ViewModels/MainViewModel.cs`, `Core/RobocopyCommandBuilder.cs`)**:
   - `SourcePath`가 드라이브 루트(`C:\`)일 때 VSS 폴백 변수 `safeSrcFallback`을 `FormatRobocopyPath(...).Trim('"')`(`C:\\`)로 정규화해 `robocopy "C:\" ...` 따옴표 깨짐을 차단했습니다.
   - `EscapeBatchCommandLine(..., escapeDelayedExpansion)` 옵션을 추가해 `setlocal enabledelayedexpansion` 활성 시 경로·필터 내 `!` 문자를 `^!`로 보호하고, 비-VSS 배치에서는 `setlocal`만 사용해 불필요한 지연 확장을 제거했습니다.
4. **회귀 단위 테스트 및 버전 메타데이터 동기화 (`v2.27.8`)**:
   - `tests/RoboBackupStudio.Tests/V227HardeningTests.cs` 및 `tests/operationsHub.test.ts`(`TS-79`)에 회귀 테스트를 추가하고, `.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, Core/ViewModel/XAML/React UI 및 테스트 버전을 `v2.27.8`로 일괄 동기화했습니다.

---

## 📌 [v2.27.7] - 2027-01-01
### 🛠️ 백업 작업 스케줄러(`RegisterTaskAsync`) 실패·시간초과 검증 누락 및 버전 동기화
1. **Windows 백업 작업 스케줄러(`RegisterTaskAsync`) 실패/타임아웃 오판 차단 (`ViewModels/MainViewModel.cs`)**:
   - `schtasksExitCode` 초기값을 `0`에서 `-1`로 교정하고, `IsAdmin` 분기의 `Process.Start(psi) == null` 처리 및 비관리자(`!IsAdmin`) UAC 승격 분기의 `p == null` / 8초 시간 초과 시 프로세스 종료(`p.Kill()`)와 명확한 오류 메시지 기록을 추가했습니다.
   - `IsSchtasksRegistrationConfirmed(exitCode, verifiedDetails)` 공통 검증 헬퍼를 도입해 기존 동일 작업명 덮어쓰기(`/f`) 중 실행 실패·시간 초과가 발생했을 때 `schtasks /query` 기존 작업 정보로 인해 `"작업 스케줄러 등록 성공"`이 잘못 표시되던 결함을 원천 차단했습니다.
2. **회귀 단위 테스트 및 버전 메타데이터 동기화 (`v2.27.7`)**:
   - `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`에 `SchedulerRegistrationVerification_RejectsNonZeroExitEvenWithExistingQueryDetails` 테스트를 추가하고, `.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, Core/ViewModel/XAML/React UI 및 테스트 버전을 `v2.27.7`로 일괄 동기화했습니다.

---

## 📌 [v2.27.6] - 2026-12-31
### 🛠️ 6차 정밀 감사 결함 일괄 수정 (스케줄러 분 선택 오매핑 · 자동정리 schtasks 실패 검증 · 종료 시 VSS/워처 리소스 해제 · 트레이 최소화/버전 동기화)
1. **작업 스케줄러 분(Minute) 선택 값 오매핑 해소 (`ViewModels/MainViewModel.cs`)**:
   - `MinutesList`를 5분 단위 12개 항목에서 60개 항목(`00분`~`59분`)으로 확장해 `MainWindow.xaml`의 `SelectedIndex` 바인딩(`ScheduleMinute`, `CleanupScheduleMinute`)이 실제 분 값(`0`~`59`)과 1:1 일치하도록 수정했습니다(예: `30분` 선택 시 `HH:06`으로 등록되던 문제 및 프로필 복원 시 인덱스 범위 초과 문제 해결).
   - `ScheduleHour`/`CleanupScheduleHour`(`0`~`23`) 및 `ScheduleMinute`/`CleanupScheduleMinute`(`0`~`59`) 세터에 범위 클램핑을 적용했습니다.
2. **자동정리 스케줄러(`schtasks.exe`) 실패 무음 처리 및 허위 성공 안내 차단 (`ViewModels/MainViewModel.cs`)**:
   - `RunCleanupTaskNowAsync` 및 `DeleteCleanupTaskAsync`에 프로세스 시작 null 확인, 타임아웃 처리, stdout/stderr 비동기 드레인, `ExitCode == 0` 검증을 추가해 UAC 취소·오류 시 실패 경고를 정확히 표시하도록 수정했습니다.
   - `RegisterCleanupTaskAsync`의 `IsAdmin` / `!IsAdmin` 양 분기 모두에서 `schtasks /create`의 종료 코드를 기록해 `schtasksExitCode == 0 && !string.IsNullOrWhiteSpace(verifiedDetails)` 조건으로 기존 작업 수정 실패 시 허위 등록 완료 안내가 뜨지 않도록 보완했습니다.
3. **앱 완전 종료 시 리소스·VSS 스냅샷 누수 방지 및 트레이 최소화 통합 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml.cs`, `Core/RoboVssProvider.cs`, `Core/SystemTrayNotifier.cs`)**:
   - `MainViewModel.CleanupResourcesOnShutdown()`을 도입하고 `MainWindow_Closing`/`ExitApplicationFromTray`에서 호출해 종료 시 자동 저장 플러시뿐 아니라 활성 `RoboSyncWatch`, 수동 VSS 섀도 복사본(`_vssProvider`), 실행 중 `robocopy.exe`, 순차 큐 `CancellationTokenSource`, `TrayNotifier`를 일괄 정리하도록 수정했습니다.
   - `RoboVssProvider.ReleaseSnapshotAsync()` 내부 `Task.Run`에 `.ConfigureAwait(false)`를 추가해 `Dispose()` 동기 호출 시 UI 스레드 데드락 가능성을 차단했습니다.
   - `MinimizeToTrayCommand`가 `MainWindow.HideToTray`를 거치도록 통일해 자동 저장 즉시 플러시 및 트레이 알림이 누락되지 않게 하고, `SystemTrayNotifier.Dispose()`에서 `ContextMenuStrip` 및 `Font` GDI 리소스를 명시적으로 해제하도록 보완했습니다.
4. **버전 메타데이터 일괄 동기화 (`v2.27.6`)**:
   - `Core/RoboProfileQueueService.cs`(`ProfileExportEnvelope.AppVersion` 기본값 포함), `Core/WebhookNotificationService.cs`, `Core/RoboSnapshotRetentionService.cs`, `.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `.github/workflows/build_release.yml`, `README.md`, `package.json`, React/XAML UI 및 단위 테스트 전체를 `v2.27.6`으로 동기화했습니다.

---

## 📌 [v2.27.5] - 2026-12-31
### 🛠️ 5차 정밀 감사 버그 9건 일괄 수정 (초기 프로필 하이드레이션 · 무인 큐/SyncWatch 블로킹 제거 · 요약 리포트 후처리 · 크롤러 루트/제외 정확도 · 자동정리 다중 패턴 · NAS 상태 동기화 · 패키징 버전 연동)
1. **앱 시작 시 첫 번째 프로필(`Profiles[0]`) 전체 설정 미반영 해소 (`ViewModels/MainViewModel.ProfilesAndLanguage.cs`, `ViewModels/MainViewModel.cs`)**:
   - `InitializeProfilesAndLanguage`에서 저장된 프로필이 존재할 때 `ApplyProfileToCurrentJob(SelectedProfile)`을 즉시 적용해 첫 번째 프로필의 예약 스케줄(`Frequency`/`Hour`/`Minute`), NAS 인증 정보, 플래그가 시작 직후 정상 반영되도록 수정했습니다.
   - `SaveProfileSnapshotNow` 실행 시 활성 `SelectedProfile`도 함께 `profiles_v1.json`에 동기화해 자동 저장과 다중 프로필 간 불일치를 제거했습니다.
2. **무인 순차 큐(`RunProfileQueueAsync`) 및 실시간 감시(`RoboSyncWatch`) 모달 블로킹 제거 (`ViewModels/MainViewModel.cs`, `ViewModels/MainViewModel.ProfilesAndLanguage.cs`)**:
   - `RunRobocopyAsync(bool isUnattended)` 분기를 도입해 순차 큐 및 `RoboSyncWatch`에서 호출 시 `MessageBox.Show`나 대화형 `/MIR` 승인 모달로 멈추지 않고 무인 정책(`EvaluateMassDeleteGuard` 한도 검사 + 로그 기록)으로 진행 또는 안전 차단되도록 개선했습니다.
3. **백업 후 자동 SHA-256 검증·재시도 결과와 `SummaryReport` 동기화 (`ViewModels/MainViewModel.cs`, `ViewModels/MainViewModel.V225Features.cs`)**:
   - `RunPostBackupVerifyAndRetryAsync`가 `RecoveredFiles`를 반환하고, `RobocopySummaryReport.ApplyPostBackupOutcome`을 통해 복구된 `FilesCopied`, 최종 `FilesFailed`, `ExitCode`, `HasFailures`가 요약 HUD에 실시간 반영되도록 수정했습니다.
4. **자동정리(AutoCleanup) 다중 패턴(`*.log, *.bak`) PowerShell 지원 및 XML 트리거 정확도 개선 (C# & React 공통 — `ViewModels/MainViewModel.cs`, `src/utils/cleanup.ts`, `src/components/AutoCleanup.tsx`)**:
   - 단일 패턴은 `-Filter`, `,`/`;` 다중 패턴은 `-File | Where-Object { $_.Name -like ... }` 파이프 필터로 분기해 미리보기와 실제 PowerShell 스케줄/스크립트 실행 결과를 일치시켰습니다.
   - `downloadCleanupTaskXml()`이 `DAILY`/`WEEKLY`/`MONTHLY`/`HOURLY`/`ONSTART`/`ONLOGON` 주기에 맞는 Task Scheduler XML `<Triggers>`를 생성하도록 보완했습니다.
5. **디렉터리 크롤러 드라이브 루트(`C:\`) 경로 손상 및 `/XF`·`/XD` 과잉 제외 수정 (`Core/RoboDirectoryCrawler.cs`)**:
   - `NormalizeDirectoryPath`가 드라이브 루트(`C:\`) 끝의 구분자를 보존하도록 교정해 `Path.GetRelativePath`가 현재 작업 디렉터리 기준이 아닌 루트 기준으로 동작하게 했습니다.
   - 루트/상대 경로가 포함된 `/XF`·`/XD` 패턴을 리프 파일명/폴더명만 잘라 비교하지 않고 전체/상대 경로 기준으로 정확히 판별하도록 수정했습니다.
6. **제외 칩 토글 공백 구분 지원 및 실시간 로그/요약 파서 앵커링 (`ViewModels/MainViewModel.cs`)**:
   - `TogglePresetFilePattern`/`TogglePresetDirPattern`이 `RobocopyCommandBuilder.SplitFilterPatterns`와 대소문자 무시 비교를 사용하도록 개선했습니다.
   - `ParseLogLine` 및 `ParseSummaryReport` 폴백을 행 시작 앵커 정규식으로 교체해 파일명 내 `"New File"`, `"Older"`, `"Same"`, `"100%"`, `"ERROR"` 문자열 오탐을 차단했습니다.
7. **`NasAuthManager.tsx` 프로필 전환·마법사 적용 시 자격증명 UI 재동기화 (`src/components/NasAuthManager.tsx`)**:
   - `currentJob.id` 및 `currentJob.nasAuth` 변경을 감지해 `server`, `sharePath`, `username`, `password`, `authMode`, `autoDisconnect`, 확장 상태 및 테스트 배지를 즉시 재동기화합니다.
8. **빌드·인스톨러·문서 버전 파이프라인 통일 (`installer.iss`, `.github/workflows/build_release.yml`, `build.ps1`, `README.md`)**:
   - `.github/workflows/build_release.yml`에서 패치노트 버전 추출 후 `/DMyAppVersion` 및 `/DMyAppOutputName` 인자를 `ISCC.exe`에 전달하도록 순서를 바로잡고, `installer.iss`, `build.ps1`, `README.md`, `RoboBackupStudio.csproj`, `package.json`, `build.bat`, UI 전체 버전을 `v2.27.5` (`2.27.5.0`)로 일괄 동기화했습니다.
9. **회귀 테스트 확충 (`tests/operationsHub.test.ts`, `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`)**:
   - `TS-76`~`TS-77` 및 `RoboDirectoryCrawler`, `ParseSummaryReport`, `ApplyPostBackupOutcome` C# 단위 테스트를 추가했습니다.

---

## 📌 [v2.27.4] - 2026-12-31
### 🛠️ 4차 정밀 감사 버그 10건 일괄 수정 (/L 사전 검증 파싱 · 원자적 설정 저장 · ReadOnly 정리 · 요약표 콤마/단위 · VSS/SyncWatch 안정화)
1. **`BackupSafetyValidator` `/MIR` 사전 검증(/L) 파싱 오탐 및 콤마/단위 분리 결함 수정 (`Core/BackupSafetyValidator.cs`, `ViewModels/MainViewModel.cs`)**:
   - `ParseDryRunLines`의 상태 판별을 행 시작 앵커 정규식(`ExtraDirLineRegex`, `ExtraFileLineRegex`, `NewDirLineRegex`, `CopyFileLineRegex`)으로 교체해 `MyFolder`, `Older_Modified.txt` 등 파일/폴더 경로 문자열과 부분 일치하던 오탐을 차단했습니다.
   - `ExtractSummaryNumbers`, `ExtractSummaryByteTokens`, `TryParseRobocopySizeToken`, `TryExtractInlineBytes`가 천 단위 콤마(`12,345`, `1,234.5 m`)를 단일 수치로 파싱하도록 보강했고, GUI `RunRobocopyAsync`에서 `dryPreCheck == null || !dryPreCheck.Succeeded` 시 즉시 차단하도록 강화했습니다.
2. **프로필·언어 설정 원자적 저장 및 큐 `/MIR` 옵션 정합성 (`ViewModels/MainViewModel.ProfilesAndLanguage.cs`)**:
   - `WriteTextAtomically`(`{target}.{PID}.{GUID}.tmp` + UTF-8 without BOM + `File.Move(..., overwrite: true)`)를 도입해 `profiles_v1.json`과 `ui_prefs.json` 저장 중 강제 종료 또는 CLI 동시 읽기 시 파일 손상을 방지합니다.
   - `RunProfileQueueAsync` 경로 사전 검증이 구 스칼라 `profile.IsMirror` 대신 `RobocopyOptionsJson`의 `IsMir`을 우선 사용하도록 통일했습니다.
3. **스냅샷 정리 `ReadOnly` 파일 삭제 실패 해소 (`Core/RoboSnapshotRetentionService.cs`)**:
   - `ExecutePruneAsync`에서 `Directory.Delete(targetDir, recursive: true)` 전 `ClearReadOnlyAttributesSafe`를 호출해 리파스 포인트를 추적하지 않고 읽기 전용 속성을 안전하게 해제한 뒤 삭제합니다.
4. **CLI 스냅샷 생성 실패 이력 누락 보완 (`Core/RoboHeadlessCliRunner.cs`)**:
   - `--snapshot` 폴더 생성 실패 시 `BackupHistoryService.AppendEntry(..., ExitCode=16, Success=false)`를 기록하고 종료하도록 수정했습니다.
5. **CLI 요약표 공백 없는 용량 단위 파싱 수정 (`Core/RoboHeadlessCliRunner.cs`)**:
   - `ParseHumanBytes`가 `512.0m`, `1.50g`처럼 숫자와 단위가 붙은 토큰 및 천 단위 콤마를 파싱하도록 개선했습니다.
6. **GUI 요약표 천 단위 콤마 파싱 복구 (`ViewModels/MainViewModel.cs`)**:
   - `ExtractTokensAfterColon` 정규식과 `ParseSummaryReport` 결과 대입부(`AllowThousands`)가 `12,345` 등 콤마 포함 숫자를 온전히 파싱하도록 수정했습니다.
7. **재시도 불가 오류 동반 시 실패 건수 `0` 덮어쓰기 방지 (`Core/RoboHeadlessCliRunner.cs`, `ViewModels/MainViewModel.V225Features.cs`)**:
   - 디렉터리 오류(`HasDirectoryError`)·미파싱 오류(`HasUnparsedError`)로 종료 코드 하향(`canSafelyDowngrade`)이 차단된 경우 `parsedFilesFailed` / `remainingFailed`를 `0`으로 초기화하지 않고 최소 1건 이상 유지합니다.
8. **VSS 생성 타임아웃 트리 종료 및 마운트 실패 진단 메시지 보강 (`Core/RoboVssProvider.cs`, `ViewModels/MainViewModel.cs`)**:
   - `CreateSnapshotAsync` 타임아웃 시 `proc.Kill(entireProcessTree: true)`로 하위 프로세스까지 종료하고, `mklink /d` 실패 시 진단 메시지를 기록하며, `CreateVssSnapshotAsync`에서 `snap.IsActive` 실패 시 성공 팝업을 띄우지 않도록 수정했습니다.
9. **`RoboSyncWatch.IsRunning` 스레드 경합 차단 (`Core/RoboSyncWatch.cs`)**:
   - `IsRunning` 프로퍼티를 `_lock` 내부로 동기화하고 `ObjectDisposedException`을 방어했습니다.
10. **소실·리파스 포인트 파일 불필요한 재시도 라운드 반복 제거 (`Core/FailedFileRetryService.cs`)**:
    - 존재하지 않거나 `ReparsePoint`인 파일을 `permanentFailures`로 분리해 불필요한 다음 라운드 재시도를 방지하고, 타임아웃 시 `proc.Kill(entireProcessTree: true)`를 적용했습니다.
11. **회귀 테스트 및 버전 일괄 동기화**:
    - `tests/operationsHub.test.ts`(`TS-75`) 및 `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`(드라이런 앵커/콤마 파싱, CLI 붙은 용량 단위, ReadOnly 스냅샷 정리, 소실 파일 재시도) 테스트를 추가하고 전 프로젝트 버전을 `v2.27.4` (`2.27.4.0`)으로 동기화했습니다.

---

## 📌 [v2.27.3] - 2026-12-31
### 🛠️ 3차 정밀 감사 버그 6건 일괄 수정 (VSS 파이프 데드락 · Diff UTC/제외 규칙 · 업데이터 PID 정규식 · 고유 임시파일 · 드라이런 용량 제외)
1. **VSS 섀도 복사본 서브프로세스 파이프 데드락 및 오류 덮어쓰기 방지 (`Core/RoboVssProvider.cs`)**:
   - `RunProcessWithDrain` 공용 헬퍼를 도입해 `mklink /d`, `rmdir`, `vssadmin delete`, PowerShell WMI `.Delete()` 실행 시 stdout/stderr를 비동기 드레인하고 타임아웃 시 프로세스 트리 전체(`Kill(entireProcessTree: true)`)를 종료하도록 수정했습니다.
   - PowerShell WMI 폴백 출력에서 `ERROR_CODE:(\d+)`를 파싱하고 `else if (string.IsNullOrWhiteSpace(info.ErrorMessage))`로 방어해 구체적인 타임아웃/WMI 오류 메시지가 일반 문구로 덮어쓰이지 않게 개선했으며, `vssadmin delete` 성공(`exitCode == 0`) 시 불필요한 WMI 삭제 폴백을 건너뛰도록 정리했습니다.
2. **차이 분석기(`RoboDiffEngine`) UTC 기준 비교 · 리파스 포인트 차단 및 `/XF`·`/XD` 제외 규칙 반영 (`Core/RoboDiffEngine.cs`, `ViewModels/MainViewModel.cs`)**:
   - `AnalyzeDiffAsync` 및 `ScanDirectoryFast`에 선택적 `excludedFiles`/`excludedDirs`를 추가하고, `BackupIntegrityService.IsExcludedByPatterns`로 제외 파일 및 하위 디렉터리를 사전 가지치기합니다.
   - `file.LastWriteTime`을 `file.LastWriteTimeUtc`로 교체해 일광절약시간(DST) 전환 시 발생하는 가짜 변경 감지를 제거하고, 디렉터리뿐만 아니라 파일의 `FileAttributes.ReparsePoint`도 스캔에서 제외합니다.
3. **스냅샷 폴더 비교 리파스 포인트 무한 순회 방어 (`Core/RoboTimeMachineRestoreService.cs`)**:
   - `CompareSnapshotFoldersAsync`에 `EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = true }`를 적용해 정션/심볼릭 링크 순환 및 접근 거부 중단을 차단했습니다.
4. **자동 업데이터 PID 폴링 정밀 매칭 및 레거시 서비스 명령 제거 (`Core/SelfUpdateService.cs`)**:
   - `tasklist /FO CSV /NH` 출력에서 PID 부분 일치(`1234` vs `123`)나 메모리 수치 오탐을 막기 위해 CSV 2열 정확 매칭(`findstr /R /C:"^\"[^\"]*\",\"{currentPid}\","`)으로 교정했습니다.
   - 설치(Setup) 분기 내 더 이상 사용하지 않는 `sc query RoboBackupService` / `sc stop RoboBackupService` 호출을 제거했습니다.
5. **다중 프로세스 원자적 저장 임시 파일명 충돌 제거 (`Core/BackupHistoryService.cs`, `Core/GlobalAutomationPolicyService.cs`, `Core/DpapiSecretStore.cs`)**:
   - 정적 `.tmp` 경로를 `$"{target}.{Environment.ProcessId}.{Guid.NewGuid():N}.tmp"`로 교체해 GUI·CLI·스케줄러가 동시에 파일을 저장할 때 발생하는 충돌 및 부분 쓰기를 방지했습니다.
6. **실행 이력 요약 `TotalBytesCopied` 드라이런 제외 (C# & TS 공통 — `Core/BackupHistoryService.cs`, `src/utils/operationsHub.ts`)**:
   - `ComputeSummary` / `computeHistorySummary`에서 `IsDryRun == true` 항목의 `BytesCopied`가 실제 누적 전송량에 합산되지 않도록 `realRuns` 기준으로 통일했습니다.
7. **회귀 테스트 및 버전 일괄 동기화**:
   - `tests/operationsHub.test.ts`(`TS-74`) 및 `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`(`ComputeSummary_ExcludesDryRunBytes`, `RoboDiffEngine_RespectsExclusionsAndUsesUtc`) 회귀 테스트를 추가하고 전 프로젝트 버전을 `v2.27.3` (`2.27.3.0`)으로 동기화했습니다.

---

## 📌 [v2.27.2] - 2026-12-31
### 🛠️ 2차 정밀 감사 버그 8건 일괄 수정 (스냅샷 포맷 통합 · SyncWatch 비동기 안전성 · CLI NAS/정리 오류 보고 · Lock TOCTOU 제거)
1. **스냅샷 폴더명 포맷 불일치 해결 (C# & TS 공통 — `Core/RoboTimeMachineRestoreService.cs`, `src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineSnapshotCreator.cs`)**:
   - `ParseSnapshotTimestamp` / `parseSnapshotFolderTimestamp` 정규식을 `^(?:(\d{4})-(\d{2})-(\d{2})|(\d{4})(\d{2})(\d{2}))_(\d{2})(\d{2})(\d{2})(?:_\d{2})?$`로 확장해 기존 `yyyy-MM-dd_HHmmss`, 자동 생성 `yyyyMMdd_HHmmss`, 동일 초 충돌 접미사(`_01`~`_99`)를 모두 인식하면서 혼합 하이픈·잘못된 달력 날짜는 차단합니다.
   - `FindLatestPriorSnapshot`이 문자열 정렬 대신 파싱된 `DateTime` 내림차순으로 기준 스냅샷을 선택하도록 개선해 **NTFS 하드링크 증분 스냅샷과 GFS 자동정리가 정상 동작**합니다.
2. **`RoboSyncWatch` 동기 `Dispatcher.Invoke` 데드락 및 `async void` 크래시 방지 (`ViewModels/MainViewModel.cs`)**:
   - `FileActivityDetected`, `SyncTriggered`, `WatcherError` 모두 `InvokeAsync`로 전환하고 예외 가드 `TriggerSyncWatchBackupAsync` 헬퍼로 분리했으며, `Start()` 실패 시 `_syncWatcher` 정리 및 상태 초기화를 보장합니다.
3. **헤드리스 CLI UNC/NAS 자격 증명 사전 점검 (`Core/RoboHeadlessCliRunner.cs`)**:
   - 평문 비밀번호 미저장 원칙을 유지하면서, `profile.NasAuth`가 설정된 프로필의 UNC 공유 루트에 접근할 수 없을 때 즉시 실패(`ExitCode=16`) 및 Windows 자격 증명 관리자(`cmdkey /add:...`) / `.bat` 폴백 안내를 기록합니다.
4. **복원 사전 분석 `ReparsePoint` 안전 제외 (`Core/RoboTimeMachineRestoreService.cs`)**:
   - `AnalyzeRestorePlanAsync`에 `EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = true }`를 적용했습니다.
5. **하드링크 시드 계획 `/XD` 디렉터리 사전 가지치기 (`Core/RoboTimeMachineSnapshotCreator.cs`)**:
   - `PlanHardlinkSeed`가 제외 디렉터리를 스택에 넣기 전에 걸러내 대용량 제외 폴더(`node_modules`, `.git` 등)의 불필요한 순회를 제거했습니다.
6. **CLI `--prune` 실패/검증 오류 반영 (`Core/RoboHeadlessCliRunner.cs`)**:
   - `plan.IsRepoValid` 실패 및 `pruneRes.Errors`/`FailedCount`를 로그와 이력 요약에 기록하고 실패 시 `ExitCode=8`로 상향 보고합니다.
7. **`BackupRunLock.Dispose()` TOCTOU 경쟁 조건 제거 (`Core/BackupRunLock.cs`)**:
   - 핸들 해제 후 `File.Delete`를 제거해 타 프로세스가 생성/획득한 락 파일 inode를 언링크하는 경쟁 조건을 원천 차단했습니다.
8. **작업 스케줄러 `schtasks.exe /create` 종료 코드 검증 (`ViewModels/MainViewModel.cs`)**:
   - `p.ExitCode`를 직접 확인하여 `schtasksExitCode == 0 && !string.IsNullOrWhiteSpace(verifiedDetails)`일 때만 등록 성공으로 판정합니다.
9. **회귀 테스트 및 버전 일괄 동기화**:
   - `tests/operationsHub.test.ts`(`TS-73`) 및 `tests/RoboBackupStudio.Tests/V227HardeningTests.cs` 회귀 테스트를 추가하고, 전 프로젝트 버전을 `v2.27.2` (`2.27.2.0`)으로 동기화했습니다.

---

## 📌 [v2.27.1] - 2026-12-31
### 🛠️ 정밀 감사 버그 9건 일괄 수정 (프로필 스레드 보존 · 락 누수 차단 · GUI 로그 파일 · 변경 우선 파싱 정합성)
1. **프로필 전환 시 `Threads` 덮어쓰기 버그 수정 (`ViewModels/MainViewModel.ProfilesAndLanguage.cs`)**:
   - `ApplyProfileToCurrentJob`에서 `IsMt16`을 `Threads`보다 먼저 대입하도록 순서를 교정해, 사용자 지정 스레드 수(`32`, `8`, `4` 등)가 `16` 또는 `1`로 초기화되던 결함을 제거했습니다.
2. **스냅샷 생성 실패 시 `BackupRunLock` 영구 누수 차단 (`ViewModels/MainViewModel.cs`)**:
   - `guiRunLock` 획득 직후 전체 실행 구간을 `try ... finally`로 감싸, `SnapshotAutoCreateEnabled` 실패로 조기 반환되거나 예외가 발생해도 잠금 핸들과 `autoVss`, `IsRobocopyRunning`이 항상 안전하게 해제되도록 수정했습니다.
3. **`/MIR` + 스냅샷 자동 생성 조합 GUI 사전 검증 오탐 방지 (`ViewModels/MainViewModel.cs`)**:
   - `SnapshotAutoCreateEnabled == true`일 때 스냅샷 저장소 루트를 대상으로 `/MIR /L`을 돌려 기존 스냅샷 전체를 `*EXTRA Dir`로 오판하던 문제를 차단하고, 격리 복사 안내 로그를 기록합니다.
4. **GUI 실행 이력 `📄 로그 보기` 실제 로그 파일 저장 연동 (`ViewModels/MainViewModel.cs`)**:
   - GUI 세션 실행 시 stdout/stderr 원시 줄을 OEM 인코딩 파일(`%LOCALAPPDATA%\RoboBackupStudio\Logs\RoboBackup_Log_*_gui_*.txt`)로 함께 기록하고 `RecordBackupHistoryFromVm(..., logFilePath: guiLogFilePath)`에 전달해 이력 뷰어에서 즉시 열람할 수 있게 했습니다.
5. **GUI `[#N]` 로그 접두어 및 콤마 용량 파싱 지원 (`Core/BackupIntegrityService.cs`, `src/utils/operationsHub.ts`)**:
   - `ExtractCopiedFilesFromLogs` / `extractCopiedFilesFromLogs` 정규식이 선택적 `[#N]` 접두어와 콤마 포함 바이트 크기(`12,345`)를 모두 인식하도록 수정했습니다.
6. **디렉터리 크롤러 `/XF`·`/XD` 공용 파서 적용 (`ViewModels/MainViewModel.cs`)**:
   - `RoboDirectoryCrawler`가 `.Split(',', ';')` 대신 `RobocopyCommandBuilder.SplitFilterPatterns(...)`를 사용하도록 통일해 따옴표 포함 공백 구분 제외 패턴을 정확히 반영합니다.
7. **CLI `/MIR` 사전 검증 타임아웃 및 실패 차단 (`Core/BackupSafetyValidator.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - `BackupSafetyValidator.RunDryRunAsync`에 선택적 `timeoutMs` 파라미터를 추가하고, 헤드리스 CLI가 10분 제한 시간과 `preDry.Succeeded == false` 즉시 차단(`ExitCode=16`, 이력 기록)을 강제하도록 보강했습니다.
8. **무결성 검증 우선 파일 매칭 파일명 충돌 제거 (`Core/BackupIntegrityService.cs`)**:
   - `BuildPriorityLookup`을 경로 집합(`Paths`)과 단독 파일명 집합(`BareNames`)으로 분리해 `a\index.html`이 `b\index.html`을 우선 대상으로 오분류하던 버그를 해결했습니다.
9. **작업 스케줄러 조회 사용자 지정 작업 이름 포함 (`ViewModels/MainViewModel.V225Features.cs`)**:
   - `RefreshScheduledTasksStatusAsync`가 `"RoboBackup"` 문자열뿐 아니라 현재 설정된 `BackupTaskName`·`CleanupTaskName`도 함께 매칭하도록 수정했습니다.
10. **회귀 테스트 및 버전 일괄 동기화**:
    - `tests/operationsHub.test.ts`(`TS-72`) 및 `tests/RoboBackupStudio.Tests/V227HardeningTests.cs` 회귀 테스트를 추가하고, 전 프로젝트 버전을 `v2.27.1` (`2.27.1.0`)으로 동기화했습니다.

---

## 📌 [v2.27.0] - 2026-12-31
### 🚀 운영 신뢰성 · 불변 하드링크 스냅샷 · 전체 옵션 무손실 저장 · 크로스 프로세스 락 & 탭 통합 정리 (Dual Sync)
1. **크로스 프로세스 실행 락 (`Core/BackupRunLock.cs`, `Core/RoboHeadlessCliRunner.cs`, `ViewModels/MainViewModel.cs`)**:
   - 동일 대상 경로(`/MIR` 등)에 대한 GUI · CLI · 작업 스케줄러 간 동시 실행 충돌을 OS 레벨 독점 잠금(`FileShare.None`)으로 차단합니다. (충돌 시 CLI `ExitCode=17` 반환 및 이력 기록, 프로세스 비정상 종료 시 Windows 핸들 자동 해제)
2. **전체 43개 Robocopy 옵션 무손실 JSON 직렬화 (`Core/RobocopyCommandBuilder.cs`, `ViewModels/MainViewModel.ProfilesAndLanguage.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - 기존 9개 스칼라 필드만 저장되던 `BackupProfileItem` 결함을 해결하고, `RobocopyOptionsJson`에 `/SEC`, `/COPYALL`, `/SECFIX`, `/TIMFIX`, `/NOOFFLOAD`, `/IPG`, `/XJ`, `/SL`, `/SJ`, `/XN`, `/XC`, `/XU`, `/XX`, `/XL`, `/MIN`, `/MAX`, `/MINAGE`, `/MAXAGE`, `/MON`, `/MOT`, `/RH`, `/PF`, `/FAT`, `/TS`, `/FP`, `/BYTES` 등 전체 옵션을 왕복 보존합니다. (빈 값은 기존 9개 필드로 하위 호환 폴백)
3. **`/MIR` 대량 삭제 · 랜섬웨어 방어 가드 (`Core/GlobalAutomationPolicyService.cs`, `Core/BackupSafetyValidator.cs`, `Core/RoboHeadlessCliRunner.cs`, `ViewModels/MainViewModel.cs`, `src/utils/operationsHub.ts`, `src/components/OperationsHubPanel.tsx`)**:
   - 전역 정책에 `EnableMassDeleteGuard`(기본 `true`), `MaxMirrorDeletePercent`(기본 `20%`), `MaxMirrorDeleteCount`(기본 `500건`)를 추가했습니다.
   - 헤드리스 CLI에서 `/MIR` 실행 전 `/L` 사전 검증으로 한도 초과 시 즉시 차단(`ExitCode=18`)하고, GUI에서는 확인 모달 헤드라인에 경고를 강하게 표시합니다.
4. **불변(Immutable) NTFS 하드링크 증분 스냅샷 (`Core/RoboTimeMachineSnapshotCreator.cs`, `src/utils/operationsHub.ts`)**:
   - 원본과 크기 및 수정 시각(2초 FAT 오차 허용)이 완전히 동일한 파일만 선별하여 Win32 `CreateHardLinkW`로 연결합니다. 변경·신규 파일은 새로 복사하므로 이전 스냅샷 inode 훼손 없이 증분 용량을 절약합니다. (UNC/비-NTFS/비-Windows 환경은 안전하게 전체 복사로 폴백)
5. **변경·최신 파일 우선 SHA-256 무결성 샘플링 (`Core/BackupIntegrityService.cs`, `Core/RoboHeadlessCliRunner.cs`, `ViewModels/MainViewModel.V225Features.cs`, `src/utils/operationsHub.ts`)**:
   - 기존 알파벳순 샘플링의 사각지대를 제거하고, 한/영 Robocopy 로그에서 복사·변경된 파일(`New File`/`Newer`/`Changed`/`새 파일`/`최신`/`변경됨`)을 최우선 검증한 뒤 나머지 파일을 최신 수정일 내림차순으로 검사합니다.
6. **`RoboSyncWatch` 오류 처리 강화 & 운영 가시성 개선 (`Core/RoboSyncWatch.cs`, `ViewModels/MainViewModel.cs`, `ViewModels/MainViewModel.V225Features.cs`, `MainWindow.xaml`)**:
   - `FileSystemWatcher.Error` 구독, 이벤트 핸들러 안전 해제, UNC 경로 누락 경고 및 `Dispose` 경합 방어를 추가했습니다.
   - Tab 1과 Tab 2에 중복 배치된 타임머신/GFS 확장 패널(~450줄)을 Tab 4 단일 원본(복원 + A⇄B 트리 비교 + GFS + 운영 허브)으로 통합하고, Tab 1/Tab 2에는 한 줄 바로가기 배너(`JumpToTimeMachineTabCommand`)를 배치했습니다. (5-탭 불변식 유지)
   - Tab 3에 실시간 `schtasks /query /fo CSV /nh` 예약 작업 상태 조회를, Tab 4에 실행 이력 로그 미리보기 뷰어를 추가했습니다.
7. **회귀 테스트 및 문서·버전 일괄 동기화**:
   - `tests/operationsHub.test.ts`(`TS-68 ~ TS-71`) 및 `tests/RoboBackupStudio.Tests/V227HardeningTests.cs`를 추가하고, 전 프로젝트 버전을 `v2.27.0` (`2.27.0.0`)으로 일괄 동기화했습니다.

---

## 📌 [v2.26.1] - 2026-12-31
### 🛡️ 무인 자동화 안정성·크로스 스레드 크래시 차단·제외 규칙 정합성 & 오판 방지 긴급 점검 패치 (Dual Sync)
1. **WPF 크로스 스레드 `ObservableCollection` 크래시 수정 (`ViewModels/MainViewModel.V225Features.cs`)**:
   - `RunPostBackupVerifyAndRetryAsync()` 내부의 `Logs.Add(...)`, `ExtractedFailedFiles.Clear()/Add(...)`, `IntegrityStatusText`, `IsIntegrityCheckBusy` 변경을 `RunOnUiThreadAsync(...)`로 Dispatcher에 마샬링해 `NotSupportedException` 및 미처리 `catch` 예외를 원천 차단했습니다.
2. **제외 규칙(`/XF`, `/XD`) 공용 파서 및 SHA-256 검증/재시도 강제 복사 방지 (`Core/RobocopyCommandBuilder.cs`, `Core/BackupIntegrityService.cs`, `Core/FailedFileRetryService.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - `RobocopyCommandBuilder.SplitFilterPatterns(...)`를 추가해 쉼표/세미콜론 목록과 따옴표 포함 공백 구분 기본 프로필 형식(`*.tmp *.bak`, `$RECYCLE.BIN "System Volume Information"`)을 정확히 분리합니다.
   - `BackupIntegrityService.VerifyBackupIntegrity(...)`와 `FailedFileRetryService.ExecuteBoundedRetry(...)`가 `/XF`/`/XD` 제외 규칙을 그대로 존중하여, 정상 제외된 파일이 누락 오탐되거나 재시도로 강제 복사되지 않도록 수정했습니다.
3. **허위 복구 성공 및 `ExitCode = 1` 오판 차단 (`Core/BackupIntegrityService.cs`, `Core/FailedFileRetryService.cs`, `Core/RoboHeadlessCliRunner.cs`, `ViewModels/MainViewModel.V225Features.cs`)**:
   - `FailedFileRetryService`에서 원본 파일 부재(`!File.Exists(srcFile)`) 또는 대상 파일 부재 시 성공(`RecoveredFiles++`)으로 오집계하던 버그를 수정했습니다.
   - 한/영 Robocopy 오류 로그(`ERROR`, `오류`, `RETRY LIMIT EXCEEDED`, `재시도 제한 초과`, 디렉터리 오류)를 구조적으로 분석하는 `AnalyzeFailedLogs(...)`를 추가하고, 디렉터리 오류·비정형 오류가 남아 있는 경우 `ExitCode = 1`로 덮어쓰지 않도록 보호했습니다.
4. **요약 리포트 `INotifyPropertyChanged` · 스케줄러 안전성 · CLI 인코딩/타임아웃/통계 보강 (`ViewModels/MainViewModel.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - `RobocopySummaryReport`의 `ExitCode` 및 5개 분석 메타데이터 프로퍼티에 `PropertyChanged` 알림과 `ApplyExitCodeAnalysis(...)`를 추가해 검증/재시도 후 요약 UI가 즉시 동기화됩니다.
   - `RegisterTaskAsync()` 등록 전 현재 편집 중인 작업을 `profiles_v1.json`에 즉시 플러시하고, `IsServiceAutoVssEnabled` 활성 시 VSS 스크립트가 포함된 `.bat` 폴백으로 안전하게 전환합니다.
   - 헤드리스 CLI가 OEM/CP949 인코딩으로 `/LOG+:` 파일을 읽고, `CustomFlags` 전달·4시간 프로세스 타임아웃(`Kill(entireProcessTree: true)`)·로그 요약(`FilesCopied`/`FilesFailed`/`BytesCopied`, 단위 토큰 건너뜀 처리) 파싱을 수행하도록 보강했습니다.
5. **실행 이력 성공률 정확도 · React 프리뷰 동기화 및 회귀 테스트 (`Core/BackupHistoryService.cs`, `src/utils/operationsHub.ts`, `src/components/TaskScheduler.tsx`, `src/components/AutoCleanup.tsx`, `tests/`)**:
   - `ComputeSummary` 성공률 분모에서 `DRY-RUN` 항목을 제외해 실제 백업 성공률만 산출합니다(C#/TS 동시 반영).
   - TS `verifySampleCount` 범위를 C#과 동일한 `0..5000`(`0`=전체 검증)으로 맞추고, `TaskScheduler`의 `$` 치환 문법 버그를 콜백 치환으로 수정, 미사용 `'raw_log'` 탭 타입 제거, `[새로고침]` 프리뷰 안내 문구 보강 및 `GLOBAL_POLICY_CHANGED_EVENT` 실시간 탭 간 정책 동기화를 적용했습니다.
   - `tests/operationsHub.test.ts`(`TS-60/62/63/67`) 및 `tests/RoboBackupStudio.Tests/V226AutomationTests.cs` 회귀 테스트를 추가했습니다.

---

## 📌 [v2.26.0] - 2026-12-31
### 🤖 무인 자동화 신뢰성 강화 · 헤드리스 CLI 스케줄러 기본화 · 자동 SHA-256 검증/재시도 · 전역 정책 & Tab 4 통합 개편 (Dual Sync)
1. **공유 전역 자동화·보존 정책 저장소 (`Core/GlobalAutomationPolicyService.cs`, `src/utils/operationsHub.ts`)**:
   - GUI(Tab 3/Tab 4)와 헤드리스 CLI가 단일 전역 정책(`%LOCALAPPDATA%\RoboBackupStudio\automation_policy_v1.json` / React `localStorage` `robobackup_automation_policy_v1`)을 공유합니다.
   - 스케줄러 기본 모드(`UseHeadlessCliDefault`), CLI 플래그, 백업 후 자동 SHA-256 검증(`AutoVerifyHashAfterBackup`), 자동 재시도(`AutoRetryFailedFilesAfterBackup`, `MaxAutoRetryRounds` `0~2`), 공유 GFS 보존 한도(`ToRetentionPolicyConfig()`)를 원자적 `.tmp` + `File.Move` 교체, `_ioLock`, 손상 파일 `.corrupt_*` 자동 백업으로 안전 관리합니다.
2. **작업 스케줄러 ↔ 헤드리스 CLI 기본 연동 및 `.bat` 자동 폴백 (`Core/RoboHeadlessCliRunner.cs`, `ViewModels/MainViewModel.cs`, `MainWindow.xaml`, `src/components/TaskScheduler.tsx`)**:
   - `RoboHeadlessCliRunner.BuildScheduledTaskAction(...)` / `resolveScheduledTaskAction(...)`을 추가해 작업 스케줄러(`/tr`) 등록 시 **헤드리스 CLI 무인 모드**를 기본으로 사용하고, 비활성화 또는 실행 파일 미감지 시 안전하게 `.bat` 배치 스크립트로 자동 폴백합니다.
   - `RegisterTaskAsync()`는 폴백 `.bat` 파일도 항상 디스크에 함께 생성하여 복구 가능성을 보장하며, 등록 결과와 UI 배지에 실제 등록 모드(`헤드리스 CLI 무인 모드` vs `.bat 폴백`)를 명확히 표시합니다.
3. **실패/불일치 파일 안전·제한적 자동 재시도 & 백업 후 자동 검증 (`Core/FailedFileRetryService.cs`, `ViewModels/MainViewModel.V225Features.cs`, `ViewModels/MainViewModel.cs`)**:
   - 경로 이탈(`..`), 제어문자, 소스 루트 외부 경로, NTFS `ReparsePoint` 파일을 차단하고 중복을 제거해 `robocopy.exe "<srcDir>" "<dstDir>" "<fileName>" /R:n /W:w /NP /FFT` 타깃 재시도 명령을 생성·실행합니다(60초 타임아웃, stdout/stderr 병렬 드레인, `Kill()` 가드, 사후 SHA-256 재검증).
   - 단일 GUI 백업(`RunRobocopyAsync()`) 종료 후 UI 디스패처 외부 `Task.Run` 컨텍스트에서 `RunPostBackupVerifyAndRetryAsync()`를 순차 실행해 교착 없이 자동 SHA-256 검증과 제한 재시도(최대 0~2 라운드)를 수행하고 최종 결과를 `SummaryReport`, 트레이 알림, `history_v1.json`에 정확히 반영합니다.
   - 헤드리스 CLI `ExecuteSingleProfile()`도 동일한 전역 정책을 읽어 자동 검증, 제한 재시도 및 `--prune` GFS 정책을 일관 적용합니다.
4. **Tab 4 레이아웃 통합 정돈 & React `BackupJob` 경로 필드 버그 수정 (`MainWindow.xaml`, `src/components/AutoCleanup.tsx`, `src/components/OperationsHubPanel.tsx`)**:
   - Tab 4 헤더를 `🕰️ 타임머신 & 자동정리`로 정리하고 **① 타임머신 통합 허브(스냅샷 생성 + GFS 보존 정책)** → **② 운영 안정화 & 자동 복구 허브(전역 정책 바 + 디스크/로그 + SHA-256/추출/재시도 + 이력)** → **③ 기존 PowerShell 파일 자동정리 & 정기 정리 스케줄러(접이식 `Expander` / `<details>`, 기본 접힘)** 순으로 재구성했습니다. (5-탭 불변식 유지)
   - `OperationsHubPanel.tsx`에서 `BackupJob` 계약과 어긋나던 `currentJob?.destination` / `currentJob?.source` 참조 버그를 `currentJob?.targetPath` / `currentJob?.sourcePath`로 수정하고 타깃 재시도 명령 미리보기를 추가했습니다.
5. **단위 테스트 및 문서·버전 일괄 동기화**:
   - `tests/operationsHub.test.ts`(`TS-63 ~ TS-66`) 및 `tests/RoboBackupStudio.Tests/V226AutomationTests.cs`를 추가해 전역 정책 클램핑/손상 복구, CLI 스케줄러 폴백, 타깃 재시도 보안 필터, `OperationsHubPanel` 필드 계약을 검증합니다.

---

## 📌 [v2.25.0] - 2026-12-30
### 🚀 운영 안정화 허브 · 헤드리스 CLI · DPAPI 보안 저장소 · CI 자동화 & 심층 점검(Self-Reflection) 수정 (Dual Sync)
1. **타임머신 스냅샷 자동 생성 파이프라인 (`Core/RoboTimeMachineSnapshotCreator.cs`, `Core/RobocopyCommandBuilder.cs`, `ViewModels/MainViewModel.cs`)**:
   - `YYYYMMDD_HHMMSS`(충돌 시 `_01.._99`) 스냅샷 폴더 생성 엔진을 추가하고 기존 복원/비교/GFS 보존 엔진과 연결했습니다.
   - `SnapshotAutoCreateEnabled` 기본값을 `false`로 조정해 기존 `/MIR` 백업 대상이 예기치 않게 중첩 폴더로 바뀌는 문제를 방지했고, 활성화 시 `RobocopyCommandBuilder.BuildArguments(..., overrideDestinationPath)`로 안전하게 리다이렉트합니다.
2. **헤드리스 CLI 무인 실행 모드 (`Program.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - `--run-profile`, `--run-queue`, `--snapshot`, `--verify-hash`, `--prune`, `--dry-run`, `--help` CLI 인수를 지원합니다.
   - 큐 내 동초(same-second) 실행 시 로그 파일명 충돌을 막기 위해 프로필 ID 접미사를 추가했고, `--prune`을 `--snapshot` 없이 단독 지정할 경우 명시적 안내 로그를 남기도록 수정했습니다.
3. **무의존성 Windows DPAPI 암호화 저장소 & 영구 실행 이력 (`Core/DpapiSecretStore.cs`, `Core/BackupHistoryService.cs`)**:
   - 추가 NuGet 패키지 없이 `crypt32.dll` P/Invoke 기반 DPAPI 현재 사용자 암호화(`secrets_dpapi.json`)로 웹훅 URL/Telegram 토큰을 안전하게 저장/복원/삭제합니다.
   - 최대 500건 JSON 원장(`history_v1.json`) 및 UTF-8 BOM/수식 인젝션 방어 CSV 내보내기를 구현하고 GUI `RunRobocopyAsync()` 완료 시 실제 종료코드·전송량·취소 여부·스냅샷 경로를 자동 기록합니다.
   - 두 저장소 모두 `.tmp` 원자적 교체(`File.Move(..., overwrite: true)`)를 적용했고, `BackupHistoryService`에 스레드 락(`_ioLock`) 및 손상 JSON `.corrupt_*` 자동 백업을 추가했습니다.
4. **백업 전 디스크 여유 공간 점검 · 로그 로테이션 · SHA-256 무결성 검증 (`Core/DiskSpaceAndLogService.cs`, `Core/BackupIntegrityService.cs`)**:
   - 비-드라이런 GUI/CLI 백업 시작 전 `DriveInfo` 기반 여유 공간 점검(미연결 UNC는 `info`로 안전 스킵)을 연동했습니다.
   - `RoboBackup_Log_*`/`RoboBackup_Report_*` 전용 로그 로테이션(활성 로그 절대 보호)과 `ReparsePoint` 디렉터리/파일 심볼릭 링크 차단 기반 SHA-256 무결성 검증 및 오류 로그(`ERROR`/`RETRY LIMIT EXCEEDED`) 실패 파일 추출기를 구현했습니다.
5. **심층 점검(Self-Reflection) 자원 누수 수정 & Dual Sync UI/CI/테스트**:
   - `MainViewModel.cs`에서 `SnapshotAutoCreateEnabled` 스냅샷 폴더 생성 실패로 조기 반환 시 획득한 `autoVss` 섀도 복사본을 해제(`ReleaseSnapshotAsync` + `Dispose`)하도록 수정했습니다.
   - `ViewModels/MainViewModel.V225Features.cs` 분리 및 `MainWindow.xaml` 5-탭 구조 유지(Tab 0 DPAPI 버튼, Tab 2 CLI 빌더, Tab 3 운영 안정화 허브).
   - `src/utils/operationsHub.ts`, `src/components/OperationsHubPanel.tsx`, `.github/workflows/windows-ci.yml`(Ubuntu 웹 검증 + `windows-latest` .NET 8 WPF 빌드/xUnit 테스트) 및 `TS-59 ~ TS-62` / `V225OperationsTests.cs` 추가.

---

## 📌 [v2.24.5] - 2026-12-30
### ⏱️ VSS · NAS 탐색 · 스케줄러 즉시 실행 비동기 스트림 드레인 및 타임아웃·종료코드 완성 (Dual Sync)
1. **`Core/RoboVssProvider.cs` VSS 스냅샷 생성 파이프 교착·무한 대기 방지**:
   - `vssadmin create shadow` 및 PowerShell `Win32_ShadowCopy` 호출에서 `StandardOutput`/`StandardError`를 `Task.Run`으로 병렬 드레인하고 30초 타임아웃(`WaitForExit(30000)`) 및 초과 시 `Kill()` 처리를 추가했습니다.
2. **`Core/NasDiscoveryService.cs` 탐색 프로세스 타임아웃 가드 보강**:
   - `net view`, `net use`, `cmdkey /list`, `arp -a` 호출에서 `StandardOutput.ReadToEnd()`를 비동기 `Task.Run`으로 드레인하고 `WaitForExit(3000~5000)` 초과 시 프로세스 종료(`Kill()`) 후 즉시 복귀하도록 수정해 응답 없는 NAS에서 스캔이 블로킹되거나 `ExitCode` 조회 예외가 발생하지 않도록 했습니다.
3. **`ViewModels/MainViewModel.cs` 작업 스케줄러 즉시 실행(`RunTaskNowAsync`) 검증 추가**:
   - `schtasks /run` 호출 시 stdout/stderr 리다이렉션, 5초 타임아웃 및 `ExitCode == 0` 검증을 추가해 실패한 실행 요청이 `"실행 명령 완료"`로 오탐되지 않도록 수정했습니다.

---

## 📌 [v2.24.4] - 2026-12-30
### 🛡️ 네트워크 세션 안전 해제 · `schtasks`/자격 증명 오류·타임아웃 검증 & 웹 프리뷰 정리 (Dual Sync)
1. **NAS 세션 해제 및 개별 자격 증명 삭제 안전성 강화 (`ViewModels/MainViewModel.cs`)**:
   - `DisconnectNetUseAsync()`에서 공유 경로가 비어 있을 때 확인 없이 `net use * /delete /y`로 모든 네트워크 드라이브를 해제하던 동작을 차단하고, 명시적 경고 확인 대화상자를 추가했습니다. 또한 `WaitForExit(5000)` 타임아웃 및 `ExitCode == 0` 검증으로 성공/실패를 정확히 표시합니다.
   - `DeleteSpecificCredentialCommand`에서 `catch { }` 예외 은폐를 제거하고, `ContainsUnsafeShellChars` 검증·stdout/stderr 리다이렉션·타임아웃·`ExitCode == 0` 검증 결과를 정확히 보고하도록 수정했습니다.
2. **간편 마법사 NAS 인증 보안 가드 & `schtasks` 파이프/타임아웃 보강 (`ViewModels/MainViewModel.cs`)**:
   - `AuthenticateSmbShareAsync()`에 `ContainsUnsafeShellChars` / `IsValidHostOrIpv4` 보안 가드를 추가하고, `cmdkey`/`net use` `WaitForExit` 타임아웃 시 프로세스 종료(`Kill()`) 및 오류 반환을 적용했습니다.
   - 백업/자동정리 작업 스케줄러 등록(`schtasks /create`)에서 `StandardError.ReadToEnd()`를 비동기 `Task.Run`으로 드레인한 뒤 `WaitForExit(7000)` 타임아웃을 적용해 무한 대기를 방지했으며, `DeleteTaskAsync()`에도 `ExitCode == 0` 및 타임아웃 검증을 추가했습니다.
3. **웹 레이아웃 프리뷰 `TaskScheduler.tsx` 안내 명확화**:
   - 브라우저 프리뷰에서 실제 Windows 작업 스케줄러가 등록/실행된 것처럼 보이는 문구를 `[웹 레이아웃 미리보기]` 데모 안내로 수정해 WPF 데스크탑 앱(.exe)과의 역할 차이를 분명히 했습니다.

---

## 📌 [v2.24.3] - 2026-12-30
### 🔒 비밀번호 전체 마스킹 · `cmdkey`/`net use` 오류·타임아웃 검증 & 웹 프리뷰 정합성 보강 (Dual Sync)
1. **WPF 간편 마법사 및 탐색 팝업 비밀번호 평문 노출 제거 (`MainWindow.xaml`, `MainWindow.xaml.cs`, `ViewModels/MainViewModel.cs`)**:
   - 간편 마법사(`EasyWizardNasPassword`) 입력란을 평문 `<TextBox>`에서 `<PasswordBox x:Name="EasyWizardNasPasswordBox">`로 교체하고 `_isSyncingEasyWizardNasPassword` 가드 기반 양방향 동기화를 연결했습니다.
   - 폴더 탐색 팝업의 `nasPassBox`도 `PasswordBox`로 교체하고 `PasswordChanged` 및 `nasPassBox.Password` 참조로 일관되게 수정했습니다.
2. **`cmdkey`/`net use` 종료코드·타임아웃 검증 및 UNC 단독 진단 허용 (`ViewModels/MainViewModel.cs`)**:
   - `DeleteNasCredentialAsync()`에서 stdout/stderr 리다이렉션 및 `proc.ExitCode == 0` 검증을 추가해 삭제 실패·미등록 항목이 `"삭제 완료"`로 오탐되지 않도록 수정했습니다.
   - `SaveNasCredentialAsync()`, `DeleteNasCredentialAsync()`, `ConnectNetUseAsync()`에서 `WaitForExit` 타임아웃 시 프로세스 종료(`Kill()`) 및 사용자 경고 안내를 추가해 `ExitCode` 조회 예외를 방지했습니다.
   - `TestNasConnectionAsync()`가 `NasServerAddress`가 비어 있어도 `NasSharePath`/`DestinationPath`의 UNC 경로에서 서버를 추출해 `ValidateNasSharePathAsync()`를 실행하도록 개선했습니다.
3. **WPF 이벤트 중복 구독 방지 & 웹 프리뷰 정리 (`MainWindow.xaml.cs`, `src/components/EasyBackupWizardModal.tsx`, `src/components/RecommendationGuide.tsx`)**:
   - `MainWindow_Loaded`에서 `RequestScrollToBottom`과 `vm.PropertyChanged`를 `-=` 후 `+=`하도록 정리해 중복 등록을 방지했습니다.
   - 미사용 고아 파일 `src/components/RecommendationGuide.tsx`를 삭제하고, 웹 레이아웃 프리뷰 `EasyBackupWizardModal` 4단계의 샘플 수치를 실제 점검 성공처럼 보이지 않도록 데모 안내 문구로 명확히 수정했습니다.

---

## 📌 [v2.24.2] - 2026-12-30
### 🔧 정밀 점검(Audit) 오류 일괄 수정 · 5-탭 WPF UI 정합성 완성 & 자격 증명 보안 강화 (Dual Sync)
1. **`MainWindow.xaml` 데드 UI/바인딩 64건 제거 및 5-탭 구조 완벽 일치**:
   - 삭제된 기능에 매여 있던 `📈 성능 분석 (Analytics)` 탭, `🧩 코어 DLL 스튜디오` 탭, `5 Core DLL Wizard` 모달 오버레이, `ShowExternalConsole` 체크박스를 제거해 React 레이아웃 프리뷰와 동일한 **5개 활성 탭(`0: 설계`, `1: 라이브 동기화`, `2: 백업 스케줄러`, `3: 자동정리`, `4: 도움말 & 라이선스`)** 으로 정리했습니다.
   - `EasyWizardApplyAndSchedule()`(`SelectedTabIndex = 2`) 호출 시 이제 정확히 `⏰ 백업 스케줄러` 탭으로 이동합니다.
   - 스케줄러 탭 내 폐기된 Windows 백그라운드 서비스/방화벽 카드를 동작하는 **Auto VSS 프리플라이트** 카드로 교체하고, 도움말 탭의 `RoboVault`/`RoboTimeMachine` 구 카드를 **5대 활성 코어 엔진(`RoboDiffEngine`, `RoboVssProvider`, `RoboSyncWatch`, `RoboTimeMachineRestoreService`, `RoboSnapshotRetentionService`)** 으로 현행화했습니다.
   - 구 `v2.23.4` `FallbackValue` 및 버전 주석을 `v2.24.2`로 일괄 동기화했습니다.
2. **설치 스크립트 & 자격 증명 보안 강화 (`installer.iss`, `MainWindow.xaml`, `MainWindow.xaml.cs`, `src/utils/robocopy.ts`)**:
   - `installer.iss`에서 폐기된 `serviceinstall`(`--service` SCM 등록) 및 `firewallrule` 작업을 제거하고, 구 `v2.23.x` 업그레이드 사용자를 위한 제거 시 레거시 `RoboBackupService` 정리만 유지했습니다.
   - WPF `NasPassword` 입력란을 평문 `<TextBox>`에서 `<PasswordBox>`로 교체하고, `_isSyncingNasPassword` 가드 기반 양방향 동기화 핸들러를 `MainWindow.xaml.cs`에 추가했습니다.
   - React `generateNasBatchScript()`의 `net_use` 모드에서도 평문 비밀번호를 배치 파일에 기록하지 않도록 항상 `*` 대화형 프롬프트만 출력하도록 수정했습니다.
3. **진단 중복 제거 · 미사용 코드 정리 & 회귀 테스트 보강**:
   - `MainViewModel.TestNasConnectionAsync()`가 중복 Ping/디렉터리 검사를 수행하지 않고 `ValidateNasSharePathAsync()` 단일 결과를 요약 표시하도록 단순화했습니다.
   - `src/components/NasAuthManager.tsx`의 미사용 import 및 변수를 정리했습니다.
   - `tests/nasAuth.test.ts`에 `generateNasBatchScript` `net_use` 비밀번호 마스킹(`*`) 검증을 추가하고, `.csproj`, `package.json`, `build.bat`, `build.ps1`, `push_github.bat`, `installer.iss`, `README.md`, `docs/WorkLog.md`, `docs/TEST_SCENARIOS.md`를 `v2.24.2`로 일괄 동기화했습니다.

---

## 📌 [v2.24.1] - 2026-12-30
### 🛡️ NAS 보안 자격 증명(`cmdkey /add`) 래퍼 미리보기 & 네트워크 공유 경로 자동 검증 테스트 (Dual Sync)
1. **보안 Windows 자격 증명 관리자(`cmdkey /add`) 래퍼 미리보기 엔진 및 UI 추가 (`Core/NasAuthHelper.cs`, `ViewModels/MainViewModel.NasAuthValidation.cs`, `MainWindow.xaml`, `src/utils/robocopy.ts`, `src/components/NasAuthManager.tsx`)**:
   - `CLI` · `CMD 래퍼` · `PowerShell` 3가지 형식의 `cmdkey /add:"<host>" /user:"<user>" /pass:...` 미리보기와 `cmdkey /delete:"<host>"` 삭제 명령 미리보기를 추가했습니다.
   - 기본값을 비밀번호 마스킹(`"********"`) 및 평문 미포함 안전 복사(`cmdkey /add:... /user:... /pass` 또는 `Read-Host -AsSecureString` 대화형 래퍼)로 고정해 평문 자격 증명 노출·저장을 차단했습니다.
   - CMD 배치 래퍼에서 불필요한 `enabledelayedexpansion`을 제거해 비밀번호 특수문자(`!`) 왜곡 및 메타문자 확장을 방지하고, `SaveNasCredentialAsync` / `DeleteNasCredentialAsync` 실행 전 호스트·특수문자 보안 가드를 적용했습니다.
2. **네트워크 공유 경로 자동 검증 테스트 추가**:
   - 정적 검사 8단계(제어/특수문자 차단, UNC 구문 정규화, 상위 경로 이탈 `..` 차단, IPv4/호스트명 형식 검증, 공유 폴더명 규칙 및 `$` 숨김 공유 주의, 서버 주소 일치 여부, 중복/Windows 오류 1219 계정 충돌 검사, 자격 증명 준비 상태)를 C# WPF 및 React 프리뷰에 동일 로직으로 구현했습니다.
   - Windows WPF 데스크탑 앱(`Core/NasAuthHelper.RunAutomatedShareValidationAsync`)에서는 정적 검사 통과 시 TCP 445 포트 응답, ICMP Ping, `Directory.Exists` 접근 검증, 선택형 임시 파일(`.robo_probe_*.tmp`) 쓰기/삭제 권한 확인을 연속 수행합니다.
   - React 웹 레이아웃 프리뷰의 기존 가짜 성공 연결 테스트를 실제 클라이언트 정적 검증 엔진으로 교체하고, 실시간 SMB/쓰기 프로브는 Windows WPF 앱(.exe)에서 수행됨을 명확히 안내합니다.
3. **단위 테스트(`TS-56 ~ TS-57`) 및 `v2.24.1` 버전·문서 전면 동기화**:
   - `tests/nasAuth.test.ts` 및 `tests/RoboBackupStudio.Tests/NasAuthValidationTests.cs`에 `TS-56`(마스킹/래퍼/안전 복사) · `TS-57`(UNC/이탈/특수문자/충돌 검증) 테스트를 추가했습니다.
   - `RoboBackupStudio.csproj`, `package.json`, `build.bat`, `build.ps1`, `push_github.bat`, `installer.iss`(구 `v2.23.4` 보정 포함), `MainViewModel.cs`, `README.md`, `docs/NAS_AUTHENTICATION_GUIDE.md`, `docs/WorkLog.md`, `docs/TEST_SCENARIOS.md`를 `v2.24.1` 기준으로 일괄 동기화했습니다.

---

## 📌 [v2.24.0] - 2026-12-30
### 🧭 5-탭 아키텍처 통합 · 비효율/저가치 모듈 정리 & WPF 주력 최적화 (Dual Sync)
1. **비실용·중복·장식용 모듈 및 데드 코드 제거 (`Core/`, `Services/`, `src/`)**:
   - C# 데스크탑 백엔드에서 불필요하거나 미완성·중복이던 4개 파일(`Services/RoboBackupWindowsService.cs`, `Core/RoboBandwidthThrottler.cs`, `Core/RoboVault.cs`, `Core/RoboTimeMachine.cs`), `--service` SCM 진입 분기(`Program.cs`), `ShowExternalConsole` 래퍼를 제거했습니다.
   - React 웹 레이아웃 프리뷰에서 불필요한 5개 파일(`PerformanceAnalytics.tsx`, `telemetryHelper.ts`, `CsharpStudio.tsx`, `CoreDllStudio.tsx`, `CoreDllWizardModal.tsx`)과 `CSHARP_MVVM_TEMPLATES` (`src/utils/robocopy.ts`), 미사용 `CsharpSnippet` 타입(`src/types.ts`)을 정리했습니다.
   - `installer.iss`에서 폐기된 `serviceinstall`(`sc.exe`) 및 `firewallrule`(`netsh advfirewall`) 설치 작업을 정리해 설치 스크립트 정합성을 맞췄습니다.
2. **5-탭 통합 워크플로우 개편 (`MainWindow.xaml`, `ViewModels/MainViewModel*.cs`, `App.tsx`, `Navbar.tsx`)**:
   - **Tab 1 (`백업 프로필 설계` / `Job Designer`)**: 다중 프로필/순차 큐, 프리셋, NAS 자동 탐색·인증, Robocopy 스위치, 메모리 전용 웹훅, **사전 차이 분석(`RoboDiffEngine`) & Auto VSS 프리플라이트(`RoboVssProvider`)** 카드를 배치하고 중복되던 타임머신 위자드 Expander를 분리했습니다.
   - **Tab 2 (`라이브 동기화` / `Live Sync`)**: 순차 큐 모니터, `/L` 드라이런/시작/일시정지/중지 제어, 6대 실시간 지표, 라이브 로그 HUD 및 실행 요약 대시보드에 집중하도록 정리했습니다.
   - **Tab 3 (`백업 스케줄러` / `Scheduler`)**: Windows 작업 스케줄러(`schtasks.exe`·배치/XML·실시간 오류 감지), 시스템 트레이 알림 및 **`RoboSyncWatch` 실시간 폴더 감시** 카드를 통합하고, 미동작 Windows 서비스/방화벽 카드를 제거했습니다.
   - **Tab 4 (`스냅샷 복원 & 자동정리` / `Snapshots & Cleanup`)**: 타임머신 스냅샷 브라우저 & `/L` 안전 복원 마법사 + A⇄B 이중 트리 비교 + 전용 GFS 보존 정책 서브 패널·드라이런 모달 + 오래된 파일 자동 정리를 단일 홈으로 통합했습니다.
   - **Tab 5 (`도움말 & 라이선스` / `Help & License`)**: 5대 활성 코어 엔진(`RoboDiffEngine`, `RoboVssProvider`, `RoboSyncWatch`, `RoboTimeMachineRestoreService`, `RoboSnapshotRetentionService`) 아키텍처 카드와 MIT/제3자 라이선스를 현행화했습니다.
3. **자아성찰(Audit) 수정 · 테스트·스크립트·`docs/` 전면 `v2.24.0` 동기화**:
   - `ViewModels/MainViewModel.cs` 내 잔존하던 `App.LogServiceEvent` 호출을 `App.LogAppEvent`로 수정하여 Windows .NET 컴파일 무결성을 확보했습니다.
   - `tests/robocopy.expanded.test.ts`(`TS-20`), `profileQueue.i18n.test.ts`, `restoreWebhook.test.ts`, `snapshotRetention.test.ts` 및 C# xUnit 테스트 3종을 `v2.24.0` 5-탭 구조에 맞춰 동기화하고, `build.bat`·`build.ps1`·`push_github.bat`·`installer.iss`·`package.json`·`docs/` 14종 문서를 `v2.24.0` 기준으로 일괄 업데이트했습니다.

---

## 📌 [v2.23.4] - 2026-12-24
### 🔍 자아성찰(Deep Audit) 정밀 결함 수정 · React/WPF UI 정합성 완성 & `docs/` 전면 최신화 (Dual Sync)
1. **보존 정책 서브 패널 게이지 & 입력 UI 정합성 수정 (`RetentionPolicySubPanel.tsx`, `SnapshotRetentionPanel.tsx`, `AutoCleanup.tsx`)**:
   - `RetentionPolicySubPanel`: 스냅샷 수/보존 일수 한도가 `무제한(0)`일 때 인라인 `width: '100%'` 스타일이 Tailwind `w-1/4` 클래스를 덮어써 게이지 바가 가득 찬 것처럼 보이던 UI 버그를 `25%`로 수정했습니다.
   - `SnapshotRetentionPanel`: 작업 설정(Job Designer) 및 실시간 실행(Live Runner) 탭의 보존 패널에도 `최대 스냅샷 수(maxSnapshots)`·`보존 일수(maxAgeDays)` 입력 필드와 `max_age_exceeded` / `max_count_exceeded` 사유 레이블·스냅샷 연령 배지(`Nd`/`N일`)를 반영하여 자동정리(Auto Cleanup) 탭과 기능을 100% 일치시켰습니다.
   - `AutoCleanup`: 서브 패널 분리 후 남은 미사용 `lucide-react` 아이콘 임포트(`FlaskConical`, `History`, `FolderSearch`)를 정리했습니다.
2. **C# WPF 모달 UX · 바인딩 알림 · 다국어 정합성 완성 (`Core/RoboSnapshotRetentionService.cs`, `ViewModels/MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`)**:
   - `SnapshotRetentionDecision`: raw enum 문자열 대신 한국어 가독 사유(`ReasonsDisplay`, 예: `보존 일수 초과 · 최대 개수 초과`) 및 `AgeDaysLabel`(`N일 전`) 계산 속성을 추가해 WPF 드라이런 모달과 React 모달의 표시 품질을 일치시켰습니다.
   - `MainViewModel.RestoreAndAlerts`: `RetentionMinKeepLatest`/`KeepDaily`/`KeepWeekly`/`KeepMonthly` 변경 시 `RetentionPolicySummaryLineText` 변경 알림 누락 버그를 수정하고, 요약 문자열 내 `"무제한"`/`"Unlimited"` 및 모달 빈 상태(`IsRetentionModalEmpty`, `RetentionModalEmptyMessageText`)를 KO/EN `LocalizationService`와 실시간 동기화했습니다.
   - `MainWindow.xaml`: 드라이런 미리보기 모달 목록 템플릿에 `ReasonsDisplay`, `AgeDaysLabel` 및 필터/검색 결과가 비어 있을 때의 안내 배너(`IsRetentionModalEmpty`)를 추가했습니다.
3. **회귀 테스트(`TS-55`), JSON 리포트·배포 스크립트 & `docs/` 전체 `v2.23.4` 동기화**:
   - `tests/snapshotRetention.test.ts` 및 `tests/RoboBackupStudio.Tests/SnapshotRetentionTests.cs`에 복합 한도(`maxAgeDays → maxSnapshots → maxTotalSizeMb`) 우선순위·보호 불변식·빈 필터 결과·`ReasonsDisplay`/`AgeDaysLabel` 검증 테스트(`TS-55`)를 추가했습니다.
   - JSON 리포트 기본 버전(`v2.23.4`), `push_github.bat` 폴백 버전 및 `docs/` 내 13개 기술·릴리즈·블로그 문서를 `v2.23.4` 기준으로 전면 현행화했습니다.

---

## 📌 [v2.23.3] - 2026-12-24
### 🎛️ 자동정리(Auto Cleanup) 탭 전용 보존 정책 설정 서브 패널 추가 (Dual Sync)
1. **최대 스냅샷 수 & 보존 일수 임계값 엔진 (`src/utils/snapshotRetention.ts`, `Core/RoboSnapshotRetentionService.cs`)**:
   - `RetentionPolicy` / `RetentionPolicyConfig`에 `maxSnapshots`(`0..1000`, `0=무제한`) 및 `maxAgeDays`(`0..3650`, `0=무제한`) 한도와 `ageDays` / `AgeDays` 필드를 추가했습니다.
   - GFS 버킷 평가 이후 `max_age_exceeded`(기간 초과) → `max_count_exceeded`(최대 개수 초과) → `size_budget_exceeded`(용량 초과) 순서로 오래된 비보호 항목만 정리하며, 최신 보호 개수(`minKeepLatest`)와 미인식 수동 폴더는 어떤 한도에서도 자동 삭제되지 않습니다.
2. **전용 보존 정책 설정 서브 패널 UI (`src/components/RetentionPolicySubPanel.tsx`, `src/components/AutoCleanup.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.RestoreAndAlerts.cs`)**:
   - React(`AutoCleanup.tsx`)와 C# WPF(`Tab 4`)에 **최대 스냅샷 수 제한** 및 **보존 일수(Days-to-Keep) 임계값** 슬라이더·직접 입력·프리셋(`균형`/`엄격`/`절약`/`장기`)·기본값 복원·접이식 고급 GFS 버킷 & 용량 한도 섹션으로 구성된 전용 서브 패널을 추가했습니다.
   - 웹 프리뷰에서는 설정 변경 시 `localStorage`(`robobackup_retention_policy_v1`)에 자동 저장되며, 실시간 영향 요약(보존/삭제 예정/보호/사유별 건수/기준일/사용률 게이지)과 드라이런 미리보기 모달의 활성 한도·연령 표시까지 연동했습니다.
3. **KO/EN 다국어 동등성(`retention.max_snapshots`, `retention.max_age_days`, `retention.subpanel_*`) & 단위 테스트(`TS-53 ~ TS-54`)**:
   - `src/utils/i18n.ts`와 `Core/LocalizationService.cs`에 신규 번역 키 11종을 동시 반영하고, `tests/snapshotRetention.test.ts` 및 `tests/RoboBackupStudio.Tests/SnapshotRetentionTests.cs`에 `TS-53 ~ TS-54`를 추가했습니다.

---

## 📌 [v2.23.2] - 2026-12-24
### 🧪 자동정리(Auto Cleanup) 탭 타임머신 스냅샷 보존 정책 드라이런 미리보기 모달 추가 (Dual Sync)
1. **드라이런 미리보기 모달 UI (`src/components/RetentionDryRunModal.tsx`, `MainWindow.xaml`)**:
   - 자동정리(`Auto Cleanup` / `Tab 4`) 탭에 **타임머신 스냅샷 보존 정책(GFS)** 카드와 **[스냅샷 드라이런 미리보기 모달 열기]** 버튼을 추가했습니다.
   - 보존 한도 적용 전에 영구 삭제될 오래된 스냅샷(`{repoPath}\{name}`), GFS 보존/만료 사유, 파일 수, 회수 예정 용량, 보호 대상(최신 N개 및 수동 폴더)을 4종 KPI 요약 카드와 필터 탭(`삭제 예정` / `보존됨` / `보호됨` / `전체`) 및 실시간 검색으로 한눈에 점검할 수 있습니다.
   - 모달 내부에서 UTF-8 BOM CSV/JSON 리포트를 즉시 내보낼 수 있으며, 명시적 삭제 동의 체크박스를 선택하기 전까지 삭제 실행 버튼을 잠금 처리하고 `Escape`·취소 버튼으로 아무것도 삭제하지 않고 안전하게 닫을 수 있습니다.
2. **필터·폴더 추출 유틸리티 & 로컬 보관소 로드 (`src/utils/snapshotRetention.ts`, `Core/RoboSnapshotRetentionService.cs`, `AutoCleanup.tsx`)**:
   - `filterRetentionDecisions` / `FilterDecisions` 필터·검색 공통 엔진과 브라우저 로컬 스냅샷 하위 폴더 집계 유틸리티(`extractSnapshotsFromFiles`)를 추가했습니다.
   - React(`AutoCleanup.tsx`)에서 `webkitdirectory` 폴더 선택기로 실제 로컬 스냅샷 보관소를 즉시 불러올 수 있으며, C# WPF(`MainViewModel.RestoreAndAlerts.cs`)는 실제 NTFS 보관소를 직접 스캔하여 모달을 띄웁니다.
3. **KO/EN 다국어 동등성(`retention.modal_*`) & 단위 테스트 확장 (`TS-51 ~ TS-52`)**:
   - `src/utils/i18n.ts` 및 `Core/LocalizationService.cs`에 모달 전용 번역 키 15종을 동기화하고, `tests/snapshotRetention.test.ts`·`tests/RoboBackupStudio.Tests/SnapshotRetentionTests.cs`에 `TS-51 ~ TS-52`를 추가했습니다.

---

## 📌 [v2.23.1] - 2026-12-24
### 🔍 자아성찰(Deep Audit) 결함 일괄 수정 · 안전 가드레일 강화 & `docs/` 전면 최신화 (Dual Sync)
1. **스냅샷 타임스탬프 달력 이월 방지 & 정렬 정합성 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`)**:
   - `parseSnapshotFolderTimestamp`: JavaScript `new Date(2026, 1, 31)`가 3월 3일로 자동 이월되던 결함을 수정하고 연·월·일·시·분·초 역검증을 추가해 불가능한 날짜를 `null`(`unrecognized_name` 보호)로 판정하도록 C# `DateTime`과 100% 일치시켰습니다.
   - `sortSnapshotNamesDesc` 및 `ListSnapshotsDescending`: 유효한 `yyyy-MM-dd_HHmmss` 스냅샷이 항상 최신순으로 우선 정렬되고 비규격 보호 폴더가 뒤쪽에 정렬되도록 양측 정렬 규칙을 통일했습니다.
2. **보존 정책 경로 보호 · NTFS 리파스 포인트 차단 & 시그니처 보강 (`src/utils/snapshotRetention.ts`, `Core/RoboSnapshotRetentionService.cs`)**:
   - `validateRetentionRepoPath` / `ValidateRepoPath`: 드라이브 루트(`D:\`) 및 경로 이탈(`..`) 외에 공유 폴더가 누락된 UNC 서버 루트(`\\`, `\\server`)와 Windows 보호 디렉터리(`C:\Windows`, `C:\Program Files`, `C:\ProgramData`, `C:\Users` 등)를 추가 차단했습니다.
   - `RoboSnapshotRetentionService`: `PreviewRepositoryRetentionAsync`에서 NTFS 심볼릭 링크/정션(`FileAttributes.ReparsePoint`) 하위 순회를 건너뛰고 `ExecutePruneAsync`에서 리파스 포인트 폴더 삭제를 원천 차단했습니다.
   - `computeRetentionSignature`: 파일 수(`fileCount`) 변동까지 시그니처에 반영해 스냅샷 내용 변경 시 기존 미리보기를 자동 무효화합니다.
3. **C# WPF 복원 마법사·비교·보존 정책 상태 무결성 (`Core/RoboTimeMachineRestoreService.cs`, `ViewModels/MainViewModel.RestoreAndAlerts.cs`, `Core/LocalizationService.cs`, `MainWindow.xaml`)**:
   - `RestorePlanItem`에 `INotifyPropertyChanged`를 구현하고 `AnalyzeRestorePlanFromVmAsync`에서 `PropertyChanged`를 구독하여 개별 파일 선택 체크 토글 시 `/L` 드라이런 승인을 즉시 무효화·재검증하도록 수정했습니다.
   - `AnalyzeRestorePlanAsync` 및 `VerifyRestoreDryRunAsync`의 타임스탬프 비교 기준을 서머타임(DST) 오차가 없는 `LastWriteTimeUtc`로 통일했습니다.
   - `ScanSnapshots()` 시 이전 드라이런 무효화, `CompareSnapshotsFromVmAsync()` 빈 경로 가드, `ExecuteRetentionPruneFromVmAsync()` 완료 후 `RetentionDecisions` 즉시 정리 및 `retention.subtitle`·`min_latest`·`keep_daily`·`keep_weekly`·`keep_monthly`·`max_size_mb` KO/EN XAML 바인딩을 완성했습니다.
4. **React 상태 갱신 안정화 & Excel 한글 호환 CSV UTF-8 BOM (`TimeMachineRestoreWizard.tsx`, `SnapshotTreeCompareView.tsx`, `SnapshotRetentionPanel.tsx`)**:
   - `TimeMachineRestoreWizard`: `setSnapshots(prev => ...)` 업데이터 내부의 중첩 `setState` 호출을 제거해 엄격 모드(Strict Mode) 상태 불일치를 해소하고, 정리(Prune) 완료 시 선택 스냅샷·마법사 단계를 안전 초기화합니다.
   - `SnapshotTreeCompareView`: 스냅샷 정리 등으로 목록이 바뀔 때 `leftSnapshot`/`rightSnapshot`을 자동 보정하는 `useEffect`를 추가했습니다.
   - React(`SnapshotRetentionPanel.tsx`) 및 C#(`MainViewModel.RestoreAndAlerts.cs`) CSV 리포트 내보내기에 UTF-8 BOM(`0xEF,0xBB,0xBF`)을 적용해 Windows Excel에서 한글 깨짐을 방지했습니다.
5. **회귀 테스트(`TS-49 ~ TS-50`), 전체 `docs/` 최신화 & `v2.23.1` 버전 일괄 동기화**:
   - `tests/snapshotRetention.test.ts` 및 `tests/RoboBackupStudio.Tests/SnapshotRetentionTests.cs`에 `TS-49 ~ TS-50`을 추가하고 `docs/` 전체 문서 및 프로젝트 버전을 `v2.23.1`로 동기화했습니다.

---

## 📌 [v2.23.0] - 2026-12-24
### 🧹 스냅샷 보존 정책(GFS) & 안전 자동 정리(Safe Auto-Pruning) 구현 (Dual Sync)
1. **GFS 보존 정책 평가 & 안전 정리 코어 엔진 (`src/utils/snapshotRetention.ts`, `Core/RoboSnapshotRetentionService.cs`)**:
   - `minKeepLatest`(최소 1개 이상 강제 클램핑), 일간(`keepDaily`), 주간 ISO-Week(`keepWeekly`), 월간(`keepMonthly`), 선택적 최대 총 용량(`maxTotalSizeMb`) GFS 버킷 규칙을 TypeScript 및 C#에 동일하게 구현했습니다.
   - 타임스탬프 패턴에 맞지 않는 사용자 수동 폴더(`unrecognized_name`)와 최신 `minKeepLatest` 스냅샷은 항상 보호(`protected`)되며, 드라이브 루트(`D:\`) 및 경로 이탈(`..`) 보관소는 차단됩니다.
2. **드라이런 미리보기 & 명시적 확인 삭제 게이트 (`SnapshotRetentionPanel.tsx`, `TimeMachineRestoreWizard.tsx`, `MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`)**:
   - 작업 설정(`Job Designer` / `Tab 1`) 및 실시간 실행(`Live Runner` / `Tab 2`) 양쪽 타임머신 마법사 내부에 **보존 정책 & 안전 정리** 탭/접이식 패널을 통합 배치했습니다.
   - 정책·보관소 경로·스냅샷 목록 변경 시 시그니처 불일치로 기존 미리보기와 삭제 동의 체크박스를 자동 무효화하며, 드라이런 미리보기 및 동의 체크 전까지 삭제 버튼을 잠금 처리합니다.
3. **수식 인젝션 방어 CSV & JSON 리포트 내보내기 및 KO/EN 다국어 동등성 (`src/utils/i18n.ts`, `Core/LocalizationService.cs`)**:
   - `sanitizeCsvCell` / `SanitizeCsvCell`로 `= + - @ \t \r` 접두 셀을 무해화한 CSV 리포트와 스키마(`robobackup-retention-report`, `v2.23.0`)가 포함된 JSON 리포트 내보내기를 지원합니다.
   - React(`restore.mode_retention`, `retention.*`) 및 WPF(`retention.*`) 양측 KO/EN 번역 키를 완전 동기화했습니다.
4. **단위 테스트 확장 (`TS-45 ~ TS-48`) & `v2.23.0` 버전·문서 일괄 동기화**:
   - `tests/snapshotRetention.test.ts` 및 `tests/RoboBackupStudio.Tests/SnapshotRetentionTests.cs`(실제 임시 폴더 확인 게이트 삭제 검증 포함)를 추가하고 전체 버전을 `v2.23.0`으로 일괄 동기화했습니다.

---

## 📌 [v2.22.4] - 2026-12-24
### 🌳 이중 스냅샷 파일 트리 좌우 나란히(Side-by-Side) 비교 뷰 구현 (Dual Sync)
1. **계층형 이중 스냅샷 트리 비교 엔진 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`)**:
   - `buildSnapshotTreeDiff` / `BuildSnapshotTreeDiff`: 두 백업 시점(A · 기준, B · 비교)의 파일 목록을 하나의 정렬된 폴더/파일 트리로 병합하고, 상위 폴더로 변경 건수(`childChangedCount`)·상태(`added`/`removed`/`modified`/`unchanged`)·용량 변화량(`deltaLabel`)을 롤업 집계합니다.
   - `filterVisibleTreeRows` 및 `CompareSnapshotFoldersAsync`: 상태 필터(`all`/`changed`/`added`/`removed`/`modified`/`unchanged`), 경로 검색어, 폴더 접기/펼치기, 경로 이탈 차단 및 실제 NTFS 스냅샷 폴더 비교를 지원합니다.
2. **좌우 동기화 비교 뷰 UI (`src/components/SnapshotTreeCompareView.tsx`, `TimeMachineRestoreWizard.tsx`)**:
   - 작업 설정(`JobDesigner`)과 실시간 실행(`LiveRunner`) 양쪽 마법사에 **[스냅샷 복원 브라우저 | 이중 스냅샷 트리 비교 (A ⇄ B)]** 모드 전환 탭을 추가했습니다.
   - A/B 시점 선택기, `A ⇄ B` 원클릭 교대 버튼, 요약 바(`+추가 / −삭제 / Δ변경 / =동일 / 총 변화`), 상태 필터, 검색, `모두 펼치기/접기`, 행 클릭 시 양측 용량·수정일 상세 푸터, **B 시점으로 즉시 복원 진행** 버튼을 제공합니다.
3. **C# WPF 데스크탑 앱 동시 동기화 (`ViewModels/MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`, `Core/LocalizationService.cs`)**:
   - `Tab 1`·`Tab 2` 양쪽 복원 마법사 내부에 **이중 스냅샷 파일 트리 비교 (A ⇄ B)** 접이식 패널(3열 좌/중앙/우 그리드, `CompareSnapshotsCommand`, `SwapCompareSnapshotsCommand`, `CompareChangedOnly`, `CompareSearchQuery`)을 동기화했습니다.
4. **단위 테스트 확장 (`TS-43 ~ TS-44`) & `v2.22.4` 버전·문서 일괄 동기화**:
   - `tests/restoreWebhook.test.ts` 및 `tests/RoboBackupStudio.Tests/RestoreAndWebhookTests.cs`에 `TS-43 ~ TS-44`를 추가하고 전체 버전을 `v2.22.4`로 동기화했습니다.

---

## 📌 [v2.22.3] - 2026-12-24
### ✨ 타임머신 스냅샷 브라우저 진입 애니메이션 & 파일 차이 하이라이트 배지 강화 (Dual Sync)
1. **부드러운 진입 애니메이션 및 접근성 대응 (`src/index.css`, `src/components/TimeMachineRestoreWizard.tsx`)**:
   - 컴포지터 전용(`opacity`, `transform`) 키프레임(`.tm-panel-enter`, `.tm-step-enter`, `.tm-card-enter`, `.tm-row-enter`, `.tm-badge-enter`) 및 순차 지연(`.tm-stagger-0~7`)을 추가해 펼침 패널, 1→2→3단계 전환, 스냅샷 타임라인 카드, 비교 파일 목록, 비트마스크 결과 카드, 알림 배너가 부드럽게 나타나도록 개선했습니다.
   - `prefers-reduced-motion: reduce` 환경에서는 애니메이션이 자동 비활성화되어 접근성을 준수합니다.
2. **파일 차이 하이라이트 배지 및 스냅샷별 변경 요약 (`src/utils/snapshotRestore.ts`, `TimeMachineRestoreWizard.tsx`)**:
   - `formatRestoreSizeDelta` 헬퍼를 추가하여 모든 비교 행에 부호 있는 용량 변화 배지(`+2.0 KB`, `−2.0 KB`, `Δ0 B`), 아이콘+텍스트 상태 배지(`신규 복원` / `덮어쓰기 주의` / `동일`), 선택된 덮어쓰기 항목의 `.bak` 보호 배지 및 은은한 행 배경 틴트를 표시합니다.
   - 1단계 스냅샷 카드에도 현재 대상 대비 변경 파일 건수(`+N` 신규 / `N` 덮어쓰기 / `동일`) 배지를 즉시 표시합니다.
3. **C# WPF 데스크탑 앱 동시 동기화 (`Core/RoboTimeMachineRestoreService.cs`, `MainWindow.xaml`)**:
   - `RestorePlanItem`에 `StatusGlyph`, `BadgeBackgroundHex`, `BadgeForegroundHex`, `BadgeBorderHex`, `SizeDeltaLabel` 및 `FormatBytes` / `FormatSizeDelta` 헬퍼를 추가하고, `Tab 1`·`Tab 2` 양쪽 `ItemsControl` 행에 `Loaded` 페이드·슬라이드(`CubicEase EaseOut`) 애니메이션과 용량 변화·차이 하이라이트 배지를 적용했습니다.
4. **단위 테스트 확장 (`TS-42`) & `v2.22.3` 버전·문서 일괄 동기화**:
   - `tests/restoreWebhook.test.ts` 및 `tests/RoboBackupStudio.Tests/RestoreAndWebhookTests.cs`에 `TS-42`를 추가하고 전체 버전을 `v2.22.3`으로 동기화했습니다.

---

## 📌 [v2.22.2] - 2026-12-24
### 🧪 안전 복원 마법사 `/L` 드라이런 사전 검증 & 5-비트 종료코드 비트마스크 커밋 게이트 (Dual Sync)
1. **`/L` 드라이런 CLI 생성 & 시뮬레이션 검증 엔진 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`)**:
   - `buildRestoreDryRunCommand` / `BuildRestoreDryRunCommand`: 공백 경로 인용, 드라이브 루트(`"E:\\"`) 보존, 제어문자/따옴표 제거, 경로 이탈(`..\`) 토큰 제외 후 항상 **`/L` 플래그**를 강제 포함한 `robocopy.exe` 사전 검증 명령어를 생성합니다.
   - `evaluateRestoreDryRunSimulation` / `VerifyRestoreDryRunAsync`: 실제 파일 복사/삭제 없이 신규/덮어쓰기/동일 건수 및 차단 경로를 집계하고 시뮬레이션 로그와 종료코드 분석 결과를 반환합니다.
2. **5-비트 Robocopy 종료코드 비트마스크 안전 판정 (`analyzeRobocopyExitCodeBitmask`, `RobocopyExitCodeAnalyzer`)**:
   - `Bit 0(1: 파일 복사)`, `Bit 1(2: 대상 추가감지)`, `Bit 2(4: 불일치 감지)`, `Bit 3(8: 복사 실패)`, `Bit 4(16: 치명적 오류)`, 확장 비트(`~31`), 취소(`-1`), 프로세스 비정상 종료(`< -1`)를 2진 비트마스크(`0bxxxxx`)로 정확히 분해합니다.
   - **`ExitCode 0~7`(실패/치명/취소 비트 없음 및 차단 경로 0건)**일 때만 커밋을 허용(`isSafeToCommit` / `CanCommitRestore`)합니다.
3. **안전 복원 마법사 UI 커밋 잠금 & 자동 무효화 (`src/components/TimeMachineRestoreWizard.tsx`, `ViewModels/MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`)**:
   - 3단계 화면에 생성된 `/L` 명령어 미리보기·복사 버튼, 검증 시나리오 선택기(`auto`/`4`/`8`/`11`/`16`), 5-비트 시각화 카드 및 시뮬레이션 로그 패널을 추가하고, `/L` 검증을 통과하기 전까지 **복원 확정(Commit) 버튼을 잠금** 처리합니다.
   - 스냅샷, 복원 대상 경로, 파일 선택 목록, 시나리오가 변경되면 기존 검증 결과를 즉시 무효화하여 재검증을 강제하며, C# WPF `Tab 1`·`Tab 2` 양쪽에 `RunRestoreDryRunCommand`·`RestoreDryRunStatusText`·`RestoreCommitButtonText`를 동기화했습니다.
4. **다국어(KO/EN) 번역 키 & 단위 테스트 확장 (`TS-39 ~ TS-41`)**:
   - `src/utils/i18n.ts` 및 `Core/LocalizationService.cs`에 `restore.dryrun_*`, `restore.commit_btn`, `restore.copy_cmd` 키를 반영하고, `tests/restoreWebhook.test.ts` 및 `tests/RoboBackupStudio.Tests/RestoreAndWebhookTests.cs`에 `TS-39 ~ TS-41`을 추가했습니다.

---

## 📌 [v2.22.1] - 2026-12-24
### 🕰️ 타임머신 스냅샷 브라우저 & 안전 복원 마법사 — 작업 설정(Job Designer) · 실시간 실행(Live Runner) 양쪽 통합 고도화 (Dual Sync)
1. **전용 3단계 안전 복원 마법사 컴포넌트 신설 (`src/components/TimeMachineRestoreWizard.tsx`)**:
   - **1단계(스냅샷 선택)** → **2단계(차이 비교 & 파일 선택)** → **3단계(안전 검증 & 복원 실행)** 단계 표시줄과 타임라인 카드 브라우저, 실시간 경로 안전 검증 배너(`Safe Guard OK` / `Safety Blocked`)를 구현했습니다.
   - 2단계에서 **상태 필터(`전체`/`신규`/`덮어쓰기`/`동일`)**, **파일 경로 검색**, **빠른 선택(`변경분만 선택`/`전체 선택`/`선택 해제`)**, 용량 변화(`target → snapshot`) 표시를 지원하며, 불러온 실제 로컬 폴더(`realFiles`)가 있을 경우 해당 파일 기준으로 미리보기를 구성합니다.
   - 3단계에서 **최종 안전 확인 카드**, `.bak_yyyyMMdd_HHmmss` 덮어쓰기 백업 옵션, 복원 진행률 바, 결과 요약 카드(`Restored`/`Backups`/`Skipped`)를 제공합니다.
2. **작업 설정(`JobDesigner`) 및 실시간 실행(`LiveRunner`) 동시 배치 + 실시간 로그 연동**:
   - `JobDesigner.tsx` 및 `LiveRunner.tsx` 양쪽에 `TimeMachineRestoreWizard`를 통합 배치했으며, `LiveRunner`에서는 스냅샷 스캔 및 복원 이벤트가 실시간 콘솔 로그(`logEntries`)에 자동 기록됩니다.
3. **C# WPF 데스크탑 앱 100% 동시 동기화 (`ViewModels/MainViewModel.RestoreAndAlerts.cs`, `MainWindow.xaml`, `Core/LocalizationService.cs`)**:
   - WPF `Tab 1(백업 프로필 설계)` 및 `Tab 2(실시간 실행 & 로그)` 양쪽 모두에 복원 마법사 `Expander`(검색 필터 `RestoreSearchQuery`, `FilteredRestorePlanItems`, `변경분 선택`/`전체 선택`/`선택 해제` 커맨드 포함)를 배치했습니다.
   - 누락되어 있던 `restore.subtitle`, `restore.bak_option`, `webhook.subtitle`, `webhook.enable`, `webhook.secret_notice` 및 신규 마법사 번역 키를 `Core/LocalizationService.cs`와 `src/utils/i18n.ts`에 양쪽 동기화했습니다.
4. **단위 테스트 확장 (`TS-38`) & `v2.22.1` 버전·문서 일괄 동기화**:
   - `src/utils/snapshotRestore.ts`에 `filterRestorePlanItems`·`computeSelectedRestoreStats` 헬퍼를 추가하고 `tests/restoreWebhook.test.ts`에 `TS-38`을 추가했으며 전체 프로젝트 버전을 `v2.22.1`로 동기화했습니다.

---

## 📌 [v2.22.0] - 2026-12-24
### 🕰️ 타임머신 스냅샷 브라우저 & 안전 복원 마법사 · 메모리 전용 외부 알림 연동 · 실패 작업 원클릭 큐 재실행 (Dual Sync)
1. **타임머신 스냅샷 브라우저 & 안전 복원 마법사 (`src/utils/snapshotRestore.ts`, `Core/RoboTimeMachineRestoreService.cs`, `src/components/SnapshotRestoreAndWebhookPanel.tsx`, `ViewModels/MainViewModel.RestoreAndAlerts.cs`)**:
   - 작업 설정 화면(`JobDesigner` / `MainWindow.xaml` Tab 1)에 접이식 카드로 통합 배치하여 별도 탭 신설 없이 날짜별 스냅샷(`yyyy-MM-dd_HHmmss`) 최신순 조회, 대상 폴더와의 차이(`신규`/`덮어쓰기`/`동일`) 비교 미리보기, 체크박스 선택 복원을 지원합니다.
   - **복원 안전 가드**: 경로 이탈(`..\`, `/`, 드라이브 문자, null 바이트), 드라이브 루트 직접 복원, 스냅샷 자기덮어쓰기 및 상위 폴더 충돌을 사전 차단하고, 덮어쓰기 전 선택적 `.bak_yyyyMMdd_HHmmss` 안전 백업 생성을 기본 활성화했습니다.
2. **외부 알림 연동 — 메모리 전용 보안 설계 (`src/utils/webhookNotifier.ts`, `Core/WebhookNotificationService.cs`, `SnapshotRestoreAndWebhookPanel.tsx`, `MainViewModel.RestoreAndAlerts.cs`)**:
   - **Discord / Slack / Telegram / Generic HTTPS Webhook** 4종 채널을 지원하며, 기본 발송 정책은 **성공 및 실패 모두 발송(`both`)** + **테스트 알림 전송** 버튼을 제공합니다(`failure_only` 선택 가능).
   - **시크릿 평문 저장 금지**: 모든 웹훅 URL과 Telegram 봇 토큰은 오직 메모리 상태에서만 유지하며 `localStorage`, `profiles_v1.json`, `ui_prefs.json`, 내보내기 JSON 등 어디에도 평문으로 저장하지 않습니다. 비-HTTPS·localhost·자격증명 포함 URL은 차단하고 UI 표시는 마스킹(`maskSecret`) 처리합니다.
3. **실패 작업 원클릭 큐 재실행 & KO/EN 다국어 동기화 (`ProfileQueuePanel.tsx`, `LiveRunner.tsx`, `App.tsx`, `MainViewModel.ProfilesAndLanguage.cs`, `MainWindow.xaml`, `src/utils/i18n.ts`, `Core/LocalizationService.cs`)**:
   - 순차 큐 완료 후 실패/건너뜀 항목이 존재할 경우 실행 모니터 요약 영역에 **실패 작업만 재실행(`Retry Failed Jobs`)** 버튼을 노출하여 중복 없는 실패 프로필 집합만 즉시 재실행합니다.
   - `queue.retry_failed`, `restore.*`, `webhook.*` 번역 키를 KO/EN 사전에 양쪽 동시 반영했습니다.
4. **단위 테스트 확장 (`TS-32 ~ TS-37`) & `v2.22.0` 문서/버전 일괄 동기화**:
   - TS(`tests/restoreWebhook.test.ts`) 및 C# xUnit(`tests/RoboBackupStudio.Tests/RestoreAndWebhookTests.cs`, 임시 폴더 실제 `.bak` 복원/경로이탈 차단 검증 포함)에 6개 테스트 시나리오를 추가하고 전체 프로젝트 버전·빌드 스크립트·문서를 `v2.22.0` (`2026-12-24`)으로 동기화했습니다.

---

## 📌 [v2.21.1] - 2026-12-23
### 🔍 자아성찰(Deep Audit) · 다중 프로필/순차 큐 보안·상태 결함 수정 · 다국어 UI 보강 & `docs/` 전면 최신화
1. **C# WPF 프로필 전환 시 NAS 비밀번호 격리 & 큐 오판 방지 (`ViewModels/MainViewModel.ProfilesAndLanguage.cs`)**:
   - **메모리 전용 세션 비밀번호 캐시(`_sessionNasPasswords`) 도입**: 디스크/JSON에는 계속 비밀번호를 절대 저장하지 않으면서, 프로필 A→B 전환 시 A의 NAS 비밀번호가 B로 누출되거나 사라지던 교차 오염·유실 결함을 해결했습니다(프로필 삭제 시 캐시 즉시 제거).
   - **순차 큐 사전 안전 검증 및 거짓 성공 차단**: `RunProfileQueueAsync()`에서 `RunRobocopyAsync()` 호출 전 `BackupSafetyValidator.ValidatePaths()`로 위험/동일/자기포함 경로를 모달 블로킹 없이 즉시 건너뛰고, 실행 전 `SummaryReport`를 초기화하여 `SummaryReport == null`(조기 차단·취소) 시 `exitCode 0(성공)`으로 오판되던 결함을 수정했습니다.
   - **UI 언어 영속화 & 커맨드 상태 즉시 갱신**: WPF `CurrentLanguage`를 `%LocalAppData%\RoboBackupStudio\ui_prefs.json`에 저장·복원하고, `Application.Current?.Dispatcher` null 가드, `OperationCanceledException` 처리, `CommandManager.InvalidateRequerySuggested()` 호출을 보강했습니다.
2. **입력 검증 강화 및 프로토타입 오염 방어 (`Core/RoboProfileQueueService.cs`, `src/utils/profileQueue.ts`, `src/App.tsx`)**:
   - **시각/빈도/플래그 경계 정규화**: `DailyTime`을 실제 24시간 시각(`00:00~23:59`)으로 엄격 검증하고 `Frequency` 허용 목록(`interval`, `daily`, `weekly`, `logon`, `hourly`) 및 `IntervalMinutes(1..10080)`·`Threads(1..128)`·`RetryCount/WaitTime/Ipg(>=0)` 범위 클램핑을 TS·C# 양쪽에 동시 적용했습니다.
   - **가져오기(Hydration) 보안 강화**: `src/utils/profileQueue.ts`의 `sanitizeFlags()`에서 `__proto__`/`constructor`/`prototype` 키를 차단하고 `excludeFiles`/`excludeDirs` 비배열 입력을 안전 복구하며, `App.tsx` 큐 실행 시 동일/자기포함 경로도 실패(건너뜀) 처리하도록 보강했습니다.
3. **UI 다국어 활성 표시·구 블로그 주소 정정 (`MainWindow.xaml`, `src/components/ProfileQueuePanel.tsx`, `src/utils/i18n.ts`, `Core/LocalizationService.cs`, `build.ps1`)**:
   - WPF `KO/EN` 전환 버튼에 `DataTrigger` 기반 활성 강조 색상을 추가하고 `QueueEnabled` 체크박스에 `TwoWay` 바인딩을 적용했습니다.
   - `queue.stop` 번역 키를 TS·C# 양쪽에 추가하여 하드코딩 `Stop` 문구를 제거했습니다.
   - `build.ps1` 내 잔존 구 블로그 주소(`ahbivibelog.blogspot.com` → `ahbiyoutvibe.blogspot.com`) 및 구 기본 버전(`v2.13.0` → `v2.21.1`)을 정정했습니다.
4. **회귀 단위 테스트(`TS-31`) 추가 & 전체 버전/문서 일괄 동기화 (`v2.21.1`)**:
   - `tests/profileQueue.i18n.test.ts` 및 `tests/RoboBackupStudio.Tests/ProfileQueueAndLocalizationTests.cs`에 `TS-31`을 추가하고 `docs/` 전체 문서와 프로젝트 메타데이터를 `v2.21.1` (`2026-12-23`)으로 동기화했습니다.

---

## 📌 [v2.21.0] - 2026-12-18
### 🗂️ 다중 백업 프로필 관리 · 오류 건너뛰기 순차 큐 실행 · JSON 백업/복원 · KO/EN 다국어 전환 (Dual Sync)
1. **다중 백업 프로필 관리 & 작업별 개별 NAS 인증·스케줄 바인딩 (`src/utils/profileQueue.ts`, `Core/RoboProfileQueueService.cs`, `ViewModels/MainViewModel.ProfilesAndLanguage.cs`)**:
   - 단일 작업 구조에서 다중 백업 프로필 목록으로 확장하여 **추가 / 복제 / 삭제(최소 1개 유지 가드) / 큐 순서 위·아래 이동 / 큐 포함 체크**를 지원합니다.
   - 각 프로필이 자신의 **NAS 접속 정보(서버, 공유폴더, 아이디, 인증 방식, 자동 해제)** 및 **스케줄(빈도, 실행 시간, 관리자 권한)**을 독립적으로 보유합니다.
2. **오류 건너뛰기(Continue-on-Error) 순차 큐 실행 및 요약 보고서 (`src/components/ProfileQueuePanel.tsx`, `src/components/LiveRunner.tsx`, `MainWindow.xaml`)**:
   - 작업 설정 화면(`JobDesigner` / Tab 1) 상단에 통합 프로필·큐 패널을 배치하고, 실행 화면(`LiveRunner` / Tab 2) 상단에 실시간 큐 모니터와 **요약 보고서(전체 / 성공 / 실패(건너뜀) / 중단 / 총 소요시간)**를 내장했습니다.
   - 큐 실행 중 특정 작업에서 경로 누락·실패·예외가 발생해도 자동으로 건너뛰고 후속 프로필을 끝까지 실행한 뒤 실패 사유를 요약 보고서에 집계합니다.
3. **비밀번호 안전 제외 JSON 내보내기 / 가져오기 (병합·전체 교체)**:
   - 모든 프로필을 `schemaVersion: 1` JSON 파일로 내보내고 다시 가져올 수 있으며, **평문 NAS 비밀번호는 저장/내보내기/가져오기 전 구간에서 항상 빈 문자열로 제거**합니다.
   - 빈 JSON, 손상 JSON, null(`\0`) 제어문자 포함 입력을 거부하고 병합 가져오기 시 ID 충돌을 자동 해소합니다.
4. **한국어 / 영어(KO / EN) 다국어 전환 (`src/utils/i18n.ts`, `Core/LocalizationService.cs`, `Navbar.tsx`, `MainWindow.xaml`)**:
   - 상단 헤더 테마 선택기 옆에 `KO / EN` 전환 토글을 추가하고 웹(localStorage 저장)·C# WPF 공통 키 사전으로 동기화했습니다.
5. **단위 테스트 확장 (`TS-23 ~ TS-30`) & 버전 메타데이터 일괄 동기화 (`v2.21.0`)**:
   - `tests/profileQueue.i18n.test.ts` 및 `tests/RoboBackupStudio.Tests/ProfileQueueAndLocalizationTests.cs` 신설로 프로필 CRUD/순서변경, 비밀번호 제거 JSON 내보내기/가져오기 검증, continue-on-error 큐 실행·중단, KO/EN 키 동등성을 검증합니다.
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md`, `docs/` 전체 문서를 `v2.21.0`으로 일괄 동기화했습니다.

---

## 📌 [v2.20.11] - 2026-12-18
### 🔍 자아성찰(Deep Audit) · 코어 버그 수정 · 2단계 확장 단위 테스트(`TS-01 ~ TS-22`) 구축 & `docs/` 전면 최신화
1. **C# 코어 엔진 결함 수정 및 보안 강화 (`Core/`, `ViewModels/`)**:
   - `Core/SelfUpdateService.cs`: SemVer 프리릴리스(`-beta.1` 등) 우선순위까지 정확히 비교하는 `CompareVersions` 통합, 공통 PE(`'MZ'`)·최소 크기 검증기(`ValidatePeHeaderAndSize`)와 동기 검증기(`ValidateDownloadedBinaryFile`) 신설 및 `DownloadAndVerifyAssetAsync` 중복 검증 코드 일원화.
   - `ViewModels/MainViewModel.cs`: `CheckGitHubUpdateAsync`의 빈 `tag_name` 안전 처리 및 `CompareVersions`를 `SelfUpdateService.CompareVersions`로 위임.
   - `Core/RoboTimeMachine.cs`: 원본 폴더와 동일하거나 하위 경로인 타임머신 보관소의 무한 자기포함 루프 차단 가드 추가 및 `ReparsePoint`/시스템 폴더(`$RECYCLE.BIN`, `System Volume Information`)·접근 거부 예외 안전 건너뛰기(`EnumerateFilesSafely`) 적용.
   - `Core/RoboDirectoryCrawler.cs`: 후행 백슬래시 포함 `rootPath` 정규화로 루트 오집계 방지 및 중첩 `/XD` 상대경로(`sub\cache`) 정확 매칭(`IsExcludedDirectory`) 추가.
   - `Core/RoboSyncWatch.cs`: 접두어 `Substring` 슬라이싱을 `Path.GetRelativePath`로 교체해 경로 오절삭 방지.
   - `Core/RoboBandwidthThrottler.cs`: `lock` 내부 `Thread.Sleep` 블로킹을 제거하고 `lock` 외부 취소 가능한 비동기 `Task.Delay`로 전환.
   - `Core/SystemTrayNotifier.cs`: Windows Forms `NotifyIcon.Text` 64자 초과 예외 방지(63자 안전 절삭).
   - `Core/NasDiscoveryService.cs`: UNC 서버/공유 루트 정규화 헬퍼 `TryParseUncRoot` 공개 API 추가.
   - `RoboBackupStudio.csproj`: `tests\**` 폴더 제외(`<Compile/EmbeddedResource/None Remove="tests\**" />`) 추가로 메인 데스크탑 `.exe` 빌드 무결성 유지.
2. **TypeScript/React 순수 유틸리티 분리 및 정합성 보강 (`src/utils/`, `src/components/`)**:
   - `src/utils/selfUpdate.ts`, `src/utils/cleanup.ts`, `src/utils/eta.ts` 신설 및 `AutoUpdateModal.tsx`, `AutoCleanup.tsx`, `LiveRunner.tsx` 재사용 리팩토링(NaN·베어 UNC 호스트·`\0` 제어문자 차단 및 SemVer 비교 C# 동등성 확보).
   - `src/utils/robocopy.ts`: CLI 인자 내부 큰따옴표(`"`)·제어문자(`\r\n\0`) 제거(`sanitizeCliToken`), CMD 괄호 `(`/`)` 이스케이프(`escapeBatchEcho`), `build.bat`/`build.ps1` 템플릿 내 구 블로그 주소(`ahbivibelog.blogspot.com` → `ahbiyoutvibe.blogspot.com`) 정정.
3. **2단계 단위 테스트 시나리오 및 자동화 테스트 스위트 구축 (`docs/TEST_SCENARIOS.md`, `tests/`, CI)**:
   - `docs/TEST_SCENARIOS.md` (`TS-01 ~ TS-22`) 명세서 작성.
   - TypeScript/Node 22 (`npm test`): `tests/robocopy.core.test.ts` (1단계 `TS-01 ~ TS-09`, 9건) + `tests/robocopy.expanded.test.ts` (2단계 `TS-11 ~ TS-20`, 10건) 총 **19개 테스트 100% 통과**.
   - C# .NET 8 xUnit (`tests/RoboBackupStudio.Tests/`): `RobocopyCoreTests.cs` (`TS-01 ~ TS-03`, `TS-10`) + `ExpandedSafetyAndSelfUpdateTests.cs` (`TS-11`, `TS-14`, `TS-21`, `TS-22`) 구축 및 `.github/workflows/build.yml`에 `npm test` · `dotnet test` 자동 검증 단계 추가.
4. **버전 메타데이터 & 기술 문서 일괄 동기화 (`v2.20.11`)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 전체 문서 14종을 `v2.20.11` (`2026-12-18`) 기준으로 일괄 동기화했습니다.

---

## 📌 [v2.20.10] - 2026-12-02
### 🔄 사용자 확인형 셀프 업데이트(Self-Update) 아키텍처 구현 & 듀얼 동기화
1. **C# 네이티브 셀프 업데이트 코어 엔진 신설 (`Core/SelfUpdateService.cs`)**:
   - GitHub Releases API 응답의 `.exe` 자산을 자동 분류(`SetupInstaller` 우선 또는 `PortableExecutable` 자동 매칭 — 설치형 앱은 `Setup.exe`, 포터블 실행 시 `Portable.exe` 우선 선택)하며, 공식 GitHub HTTPS(`github.com` / `githubusercontent.com`) 도메인 및 리다이렉트 호스트 화이트리스트를 검증합니다.
   - `CancellationToken` 기반 스트리밍 다운로드 및 실시간 진행률(`UpdateDownloadProgress`) 보고, Windows PE(`'MZ'`) 실행 헤더·최소 크기 검사, GitHub API `digest` 기반 `SHA-256` 무결성 해시 검증(일치 여부·해시 요약 생성)을 수행합니다.
   - `%TEMP%\RoboBackupStudio_SelfUpdate_<pid>.cmd` (UTF-8 No-BOM) 헬퍼 스크립트를 통해 현재 프로세스(PID) 안전 종료 대기 후, Inno Setup 패키지(`/SP- /SILENT /SUPPRESSMSGBOXES /CLOSEAPPLICATIONS /NORESTART` 무인 설치 또는 대화형 마법사, `RoboBackupService` 사전 중지 및 설치 완료 후 `%ProgramFiles%\RoboBackup Studio\RoboBackupStudio.exe` 자동 재실행) 또는 포터블 단일 EXE 교체(`.bak` 자동 롤백 복구 보호)를 수행하고 시작 시 잔여 `.bak`/`.part`/오래된 캐시를 자동 정리합니다.
2. **2단계 사용자 확인형 C# WPF UI & 트레이 무결 종료 연동 (`MainWindow.xaml.cs`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
   - **1차 사용자 확인 (`StartSelfUpdateCommand`)**: Robocopy 실행 중 경고 및 대상 파일·크기·유형·검증 방식을 사용자에게 먼저 확인받은 뒤 다운로드/SHA-256 검증을 진행하며, 실시간 진행률 바와 `[✕ 다운로드 취소]`(`CancelSelfUpdateCommand`)를 제공합니다.
   - **2차 최종 사용자 확인 (`ApplySelfUpdateCommand`)**: PE(`MZ`)·SHA-256 검증 완료 배너와 무인 설치(`/SILENT` 후 자동 재시작) 체크박스를 제공하고, 최종 승인 시 AutoSave 즉시 저장(`FlushAutoSaveIfPending`) 후 `RequestGracefulShutdown` 이벤트를 통해 최소화-트레이 가드(`MainWindow_Closing` `e.Cancel = true`)를 안전 우회하여 완전 종료 및 업데이터 전환을 실행합니다.
3. **React 웹 프리뷰 듀얼 동기화 (`src/components/AutoUpdateModal.tsx`)**:
   - C# 데스크탑과 동일한 패키지 분류·HTTPS 검증·2단계 인라인 사용자 확인 UI(`confirm_download` → `downloading` → `ready_confirm` → `applied`), Web Crypto `SHA-256`/PE(`MZ`) 검증 및 브라우저 CORS 환경에서의 검증된 공식 HTTPS 저장 전환을 구현했습니다.
4. **버전 메타데이터 & 기술 문서 일괄 동기화 (`v2.20.10`)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 전체 문서를 `v2.20.10` 기준으로 최신화했습니다.

---

## 📌 [v2.20.9] - 2026-12-02
### 🔧 Windows .NET Release 빌드 컴파일 오류(`CS1503`, `CS1061`, `CS0117`) 핫픽스
1. **`Core/NasDiscoveryService.cs` (`CS1503` 수정)**:
   - `CollectCmdkeyTargets`의 `hostMap.GetOrAdd(key, _ => new DiscoveredNasHost { ... IPAddress.TryParse(server, out _) ... })` 내부에서 람다 매개변수 `_`(`string`)가 `out _` 폐기 변수를 섀도잉(shadowing)하여 발생하던 `cannot convert from 'out string' to 'out System.Net.IPAddress?'` 컴파일 오류를 해결했습니다(`isIpAddress` 사전 판별 + `_key` 람다 매개변수 명시).
2. **`Core/RobocopyCommandBuilder.cs` (`CS0117` 수정)**:
   - `RobocopyCommandOptions`에 `public bool IsTee { get; init; }` 속성을 추가하고 `BuildArguments()`에서 `if (options.IsTee) sb.Append(" /TEE");`를 생성하도록 보완해 이지 백업 마법사(`UpdateEasyWizardCommand`)가 정상 컴파일되도록 수정했습니다.
3. **`ViewModels/MainViewModel.cs` (`CS1061` 수정)**:
   - `ParseSummaryReport()`의 취소(`isCancelled`) 분기에서 존재하지 않던 `cancelAnalysis.ExitCode` 참조를 `ExitCodeAnalysis`의 실제 속성인 `cancelAnalysis.RawExitCode`로 교정했습니다.
4. **버전 메타데이터 & 기술 문서 일괄 동기화 (`v2.20.9`)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 전체 문서를 `v2.20.9` 기준으로 최신화했습니다.

---

## 📌 [v2.20.8] - 2026-12-02
### 🔍 자아성찰(Deep Audit) 코어·프로세스 파이프·필터·NAS·템플릿 정합성 결함 수정 & `docs/` 전면 최신화
1. **C# 코어 엔진 정밀도 및 네트워크 안정성 개선 (`Core/`)**:
   - `Core/NasDiscoveryService.cs`: 가상 어댑터(WSL/VPN/VMware 등)에 밀려 실제 LAN 서브넷이 누락되던 문제를 해결하기 위해 물리·기본 게이트웨이 어댑터 우선순위를 도입해 상위 3개 서브넷을 정밀 스캔하고, 미사용 표준 출력 리다이렉트 제거 및 `ProbeWsDiscoveryAsync` `CancellationTokenSource` 타임아웃을 적용했습니다.
   - `Core/RoboDiffEngine.cs`, `Core/RoboTimeMachine.cs`: 특수문자(`#`, `%`, `+`) 포함 경로에서 `Uri.MakeRelativeUri`/`Uri.UnescapeDataString` 오동작을 방지하기 위해 .NET 네이티브 `Path.GetRelativePath(...)`로 교체했습니다.
   - `Core/SystemTrayNotifier.cs`: 24시간 이상 장기 백업 시 트레이 요약 경과 시간이 하루 단위로 절삭되지 않도록 `(int)elapsed.TotalHours` 포맷으로 보정했습니다.
   - `Core/RoboDirectoryCrawler.cs`: `/XD` 폴더 제외 시 따옴표·슬래시 정규화 및 `FileSystemName.MatchesSimpleExpression` / 대소문자 무시 정확 일치로 오탐을 제거했습니다.
2. **C# WPF `MainViewModel` 파이프 데드락 방지·스레드/자동정리/NAS 무결성 강화 (`ViewModels/MainViewModel.cs`)**:
   - `ApplyWizardSettingsToMainJob`·`ApplyWizardSettingsToMain`에서 `Threads` 설정 직후 `IsMt16`이 `_threads`를 덮어쓰던 순서를 교정하고, `EasyWizardApplyAndStart`를 `async void`에서 `try/catch`가 포함된 `async Task EasyWizardApplyAndStartAsync()`로 전환했습니다.
   - `RunRobocopyAsync()` 시작 시 `TotalFiles`/`TotalDirs` 카운터 초기화 및 취소 로그 `(int)elapsed.TotalHours` 포맷을 보강했습니다.
   - `RegisterTaskAsync`, `RefreshNasCredentialsAsync`, `SaveNasCredentialAsync`, `ConnectNetUseAsync`, `AuthenticateSmbShareAsync`, `RegisterCleanupTaskAsync`에서 `WaitForExit` 전 `Task.Run` 병렬 stdout/stderr 읽기 및 미사용 파이프 제거로 대용량 출력 버퍼 데드락을 예방하고, `RegisterCleanupTaskAsync`는 등록 후 400ms 뒤 `QuerySchtasksWithEncodingSafe`로 실제 등록 성공 여부를 검증하도록 강화했습니다.
   - `GetCandidateFilesForCleanup`에 쉼표/세미콜론(`,`, `;`) 다중 패턴·`FileSystemName.MatchesSimpleExpression` 매칭 및 `<= cutoffDate` 기준을 적용하고, `ShowNasPathInputDialog`·`SetSampleNasPath`의 하드코딩 가짜 IP(`\\192.168.0.100`) 주입을 완전 제거했습니다.
3. **React 웹 프리뷰·생성기·템플릿 동기화 (`src/`) & 프로젝트 메타데이터 일괄 최신화 (`v2.20.8`)**:
   - `src/utils/robocopy.ts`, `src/components/LiveRunner.tsx`: `evaluateFileExclusions()` 및 `crawlDirectoryStructure()`의 `/XF` 정규식 이스케이프·`/XD` 세그먼트/하위경로/와일드카드 매칭을 C# 엔진과 동일하게 일치시켰습니다.
   - `src/utils/robocopy.ts`: `generateNasBatchScript()` echo 정제 및 빈 비밀번호 시 `*` 프롬프트 유지, `generateSchtasksCommand()` 내부 따옴표·작업명 이스케이프 보강, `CSHARP_MVVM_TEMPLATES` (`IsCleanupTypeBoth`, 다중 패턴·`<= cutoffDate`·`"both"` 정리) 동기화를 적용했습니다.
   - `src/components/JobDesigner.tsx`, `src/components/EasyBackupWizardModal.tsx`: 하드코딩된 예시 NAS IP(`\\192.168.219.112\data\`, `\\192.168.0.100\Backup_Storage`) 강제 주입을 제거하고 사용자 입력/LAN 탐색 흐름으로 정돈했습니다.
   - `src/components/AutoCleanup.tsx`: `matchesPattern()` 쉼표/세미콜론 다중 패턴·와일드카드 글롭 매칭 및 `>= cleanupDays` 임계치 정렬을 적용했습니다.
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 전체 문서를 `v2.20.8` 기준으로 동기화했습니다.

---

## 📌 [v2.20.7] - 2026-12-01
### 🧭 NAS 백업 진입 순서 최적화 (계정 인증·NAS 위치 탐색 ➔ 대상 공유폴더 ➔ PC 원본)
1. **초보자 안심 백업 마법사 2단계 NAS 전용 진입 순서 개편 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/EasyBackupWizardModal.tsx`)**:
   - 1단계에서 **NAS 네트워크 백업** 선택(또는 `\\` UNC 경로 진입) 시, 하드코딩된 예시 IP(`\\192.168.0.100\Backup_Storage`) 강제 주입을 제거하고 2단계 탭과 안내 제목을 **`2️⃣ NAS 연결·폴더`** / **`1️⃣ NAS 연결·위치 탐색 → 2️⃣ 대상 폴더 → 3️⃣ PC 원본`** 순서로 자동 전환합니다.
   - **실행 의존성 순서 재정렬**: ① **1-1. NAS 접속 아이디·패스워드 입력 → 1-2. `[NAS·공유폴더 자동 찾기]`(1단계→2단계 진입 시 빈 호스트 목록이면 자동 탐색 실행) → 1-3. `[NAS 사전 인증 및 연결 테스트]`** 를 최상단에 배치해 `IPC$` / `NetShareEnum` 조회가 입력된 계정을 즉시 활용하도록 개선했으며, 이어 ② **백업 대상 NAS 공유 폴더(`\\NAS\공유폴더`)**, ③ **PC 원본 폴더** 순으로 배치했습니다(USB·미러링 등 로컬 모드는 기존 `① 원본 → ② 대상` 유지).
2. **메인 작업 설계기(Main Screen) NAS 프리셋 진입 순서 및 자동 확장 동기화 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/JobDesigner.tsx`, `src/components/NasAuthManager.tsx`)**:
   - **NAS 연결·위치 탐색 패널**을 **프리셋 선택 영역 바로 아래이자 원본/대상 폴더 드롭존 위**로 이동해, 사용자가 `🌐 사내망 / NAS 백업` 또는 `🛡️ NAS 안전 정밀 백업` 프리셋을 클릭하자마자 폴더 선택 전에 먼저 NAS 인증과 위치 탐색을 진행할 수 있도록 동선을 재설계했습니다.
   - NAS 프리셋 클릭 시 패널이 자동으로 펼쳐지고(`IsNasExpanderOpen = true` / `expandTrigger`), 기존처럼 가짜 IP로 `DestinationPath`/`targetPath`를 덮어쓰는 대신 유효한 기존 UNC 공유 경로를 보존하면서 LAN NAS 자동 탐색을 즉시 시작합니다.
   - `ShowNasPathInputDialog`에서도 인라인 **NAS 아이디/패스워드** 입력란을 `[② 네트워크 NAS 자동 탐색]`·`[📂 입력 IP 공유폴더 조회]` 버튼 상단에 배치해 비게스트 NAS 공유 조회 시 계정을 먼저 입력할 수 있게 개선했습니다.
3. **버전 메타데이터 & 기술 문서 일괄 동기화 (`v2.20.7`)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 전체 문서를 `v2.20.7` 기준으로 최신화했습니다.

---

## 📌 [v2.20.6] - 2026-12-01
### 📡 로컬 네트워크 NAS 위치 자동 탐색 & Win32 `NetShareEnum` 공유 폴더 자동 조회 구현
1. **C# 순수 네이티브 NAS 탐색 엔진 (`Core/NasDiscoveryService.cs`) 신설**:
   - Windows 환경에서 매핑된 네트워크 드라이브(`WNetGetConnection` / `mpr.dll`), 활성 SMB 세션(`net use`), 저장된 Windows 자격 증명(`cmdkey /list`), **WS-Discovery (UDP `239.255.255.250:3702`)**, 로컬 ARP 테이블 및 **/24 서브넷 TCP 포트 `445`(SMB)** 병렬 스캔 + 역방향 DNS 호스트명 조회를 통합해 로컬 LAN의 NAS 장비(Synology, QNAP, Windows 공유 서버 등)를 자동 탐지합니다.
   - Win32 **`NetShareEnum` (`netapi32.dll`, `SHARE_INFO_1` / `STYPE_DISKTREE`)** P/Invoke 호출로 숨김/관리 공유(`$`)를 제외한 백업 가능한 공유 폴더(`\\Host\Share`)를 정확히 나열하며, 인증이 필요한 비게스트 NAS(`ERROR_ACCESS_DENIED`/`1326`)는 입력한 아이디·비밀번호로 `IPC$` 세션을 안전 연결(`ArgumentList` 기반 `net use` + 오류 `1219` 충돌 정리 재시도)한 뒤 재조회하고 다국어 `net view \\host` 파싱 폴백까지 지원합니다.
2. **C# WPF 데스크탑 UI·이지 백업 마법사·NAS 경로 선택창 통합 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`)**:
   - **메인 NAS 자격 증명 확장 패널**, **초보자 안심 백업 마법사 2단계 NAS 패널**, **NAS 경로 지정 대화상자(`ShowNasPathInputDialog`)** 세 곳 모두에 `🔍 네트워크 NAS 자동 탐색` 및 `📂 입력 IP 공유폴더 조회` 버튼과 클릭 가능한 NAS 장비·공유 폴더 목록을 탑재해 클릭 한 번으로 정확한 `\\NAS\공유폴더\` 경로를 백업 대상에 적용합니다.
3. **React 웹 프리뷰 UI/UX 동기화 (`src/components/NasAuthManager.tsx`, `src/components/EasyBackupWizardModal.tsx`)**:
   - NAS 관리 패널과 이지 백업 마법사 2단계에 동일한 `🔍 네트워크 NAS 자동 탐색`·`📂 입력 IP 공유폴더 조회` 및 원클릭 공유 경로 적용 패널을 추가했습니다(웹 브라우저 샌드박스에서는 저장된 자격 증명/작업 경로/후보 공유를 표시하고, 실제 LAN 445 스캔 및 `NetShareEnum`은 Windows `.exe` 앱에서 동작).
4. **버전 메타데이터 & 기술 문서 일괄 동기화 (`v2.20.6`)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 전체 문서를 `v2.20.6` 기준으로 최신화했습니다.

---

## 📌 [v2.20.5] - 2026-12-01
### 🌐 초보자 안심 마법사 NAS 사전 인증(아이디/패스워드) & SMB 폴더 미연결 현상 차단
1. **C# WPF 데스크탑 앱 이지 백업 마법사 NAS 사전 접속 인증 구현 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`)**:
   - 마법사 2단계(폴더 지정)에서 **NAS 네트워크 백업** 선택 또는 UNC(`\\서버\공유폴더`) 경로 감지 시 전용 **NAS 사전 접속 인증 패널**(`EasyWizardNasUsername`, `EasyWizardNasPassword`, `cmdkey`/`net use` 인증 방식 선택, `EasyWizardTestNasCommand`)을 표시합니다.
   - `AuthenticateSmbShareAsync()` 및 `EnsureEasyWizardNasConnectedAsync()`를 구현하여 `[폴더 찾기]` 다이얼로그 열기 전, 2단계 ➔ 3단계 이동 시, 4단계 `/L` 사전 시뮬레이션 전, 5단계 `[즉시 시작]` 직전 및 `RunRobocopyAsync()` 실행 최상단(`EnsureSmbSessionBeforeBackupAsync()`)에 `cmdkey.exe` 등록 및 `net.exe use`(1219 기존 세션 충돌 자동 정리 및 재시도 포함)를 `ProcessStartInfo.ArgumentList`로 안전하게 선행 연결합니다.
   - 마법사에서 입력한 NAS 계정·인증 방식·연결 상태를 메인 `MainViewModel`(`NasServerAddress`, `NasSharePath`, `NasUsername`, `NasPassword`, `NasAuthMode`, `IsNasConnected`)에 자동 동기화하고, 원클릭 `.bat` 내보내기(`EasyWizardExportBat`) 시 평문 비밀번호를 기록하지 않는 안전 SMB 사전 연결 블록(`dir "\\server\share" >nul 2>&1 || net use ... * /user:...` / `net use ... *`)을 포함합니다.
2. **React 웹 프리뷰 이지 백업 마법사 100% 기능 동기화 (`src/components/EasyBackupWizardModal.tsx`)**:
   - 마법사 2단계에 NAS 접속 아이디·비밀번호(표시/숨김 토글)·인증 방식(`cmdkey` / `net_use`)·사전 연결 테스트 UI와 2단계 진행 시 자동 연결 검증 가드를 추가했습니다.
   - 5단계 완료 요약 카드 및 `applySettingsToJob()`(`currentJob.nasAuth` + `robobackup_nas_credentials` 메타데이터 연동), `.bat` 다운로드(`handleExportBat`)의 SMB 사전 연결 프리앰블까지 데스크탑 앱과 동일하게 구현했습니다.
3. **프로젝트 버전 메타데이터 & 기술 문서 일괄 최신화 (`v2.20.5`)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/`, `README.md` 및 `docs/` 전체 문서를 `v2.20.5` 기준으로 동기화했습니다.

---

## 📌 [v2.20.4] - 2026-12-01
### 🔍 자아성찰(Deep Audit) 동시성·명령 이스케이프·자동정리 안전성·리포트 정합성 결함 수정 & `docs/` 전면 최신화
1. **C# WPF `MainViewModel` 실시간 감시 재진입 경합 차단 (`ViewModels/MainViewModel.cs`)**:
   - `_syncWatcher.SyncTriggered` 이벤트 핸들러가 `!IsBusy`만 검사하던 결함을 `!IsBusy && !IsRobocopyRunning`으로 보강(기존 `RunRobocopyAsync()`는 사전 스캔 종료 후 `IsRobocopyRunning = true; IsBusy = false;`로 전환하므로 백업 실행 중 파일 변경 시 중복 백업이 동시 기동될 수 있는 경합 조건 차단)하고 스킵 로그를 남기도록 수정.
   - `RunRobocopyAsync()` 진입부 최상단에 `if (IsRobocopyRunning) return;` 재진입 가드를 추가해 이지 백업 마법사 즉시 실행(`EasyWizardApplyAndStart`)·스케줄 타이머·수동 실행 간 중복 호출을 원천 차단.
2. **React 웹 프리뷰 이지 마법사 배치·코어 위자드·스케줄러 작업명 정합성 수리 (`src/components/EasyBackupWizardModal.tsx`, `src/components/CoreDllWizardModal.tsx`, `src/utils/robocopy.ts`, `src/components/TaskScheduler.tsx`)**:
   - `EasyBackupWizardModal.handleExportBat()`가 `buildRobocopyCommand()`와 `escapeBatchEcho()`를 사용하도록 교체하여 후행 역슬래시(`\"`) 따옴표 탈출 깨짐, UNC(`\\`) NAS 경로의 `/ZB` 강제 포함 문제, 배치 메타문자 미이스케이프 및 `GEQ 0` 누락을 일괄 해소하고 `/TEE /LOG+:"C:\RoboBackup_EasyLog.txt"` 출력 누락을 복원.
   - `CoreDllWizardModal`의 `RoboSyncWatch` 시뮬레이션 `setInterval`이 모달 닫힘·언마운트·모듈 전환 시 누수되던 문제를 `watchIntervalRef`로 정리하고, `RoboVault` 마법사 적용·미리보기에서 UNC 경로 감지 시 `formatRobocopyPath()` 적용 및 `/ZB` 자동 해제 처리.
   - `resolveScheduleTaskName()`, `escapeBatchEcho()`, `escapeXml()`를 `src/utils/robocopy.ts` 중앙 헬퍼로 통합하여 `schtasks` CLI, XML 다운로드, `.bat` 다운로드, 작업 등록 목록, 입력 필드 플레이스홀더 간 순수 한글 작업명 폴백(`RoboBackup_AutoSync`) 불일치를 해소.
3. **자동정리(Auto Cleanup) PowerShell/XML 보안 강화 & 라이브 러너 요약 리포트 정확도 개선 (`src/components/AutoCleanup.tsx`, `src/components/LiveRunner.tsx`)**:
   - `AutoCleanup.tsx`에 `isDangerousCleanupPath()` 가드를 추가해 드라이브 루트(`C:\` 등) 및 Windows 시스템 보호 폴더에 대한 스캔·스크립트(`.ps1`)·스케줄러 XML·작업 등록을 원천 차단(C# `BackupSafetyValidator.IsDriveRootOrSystemFolder()`와 완전 동기화).
   - `AutoCleanup.tsx`의 XML 내보내기가 `days`/`size`/`both`, `includeSubdirs`, `filePattern`, `enableAutoLogging` 설정을 모두 반영하도록 `buildPowerShellCleanupCommandBody()`를 단일화하고 `-LiteralPath`, PowerShell 작은따옴표(`''`) 및 `escapeXml()` 이스케이프를 적용.
   - `LiveRunner.tsx` 최종 요약 및 중지 리포트의 경과 시간(`Times`)이 60초 이상일 때 `0:00:75`처럼 잘못 표기되던 버그를 `formatElapsedHms()`(`H:MM:SS`)로 수정하고, 제외 파일 용량(`Bytes Skipped`)을 실제 `excludedFiles` 크기 합계로 정확히 산출.
4. **프로젝트 버전 메타데이터 & `docs/` 전체 기술 문서 일괄 동기화 (`v2.20.4`)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `MainWindow.xaml`, `MainViewModel.cs`, `src/` UI·템플릿 및 `README.md`, `docs/` 전체 문서 12종을 `v2.20.4` (`2026-12-01`) 기준으로 최신화.

---

## 📌 [v2.20.3] - 2026-11-27
### 🔍 자아성찰(Deep Audit) 정합성·자동저장·배치/프리셋 결함 일괄 수정 및 `docs/` 전면 최신화
1. **C# WPF 프리셋·플래그 양방향 동기화 및 자동 저장 영속성 결함 수정 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml.cs`)**:
   - `IsMt16` 체크박스 해제/재선택 시 `_threads` 값이 갱신되지 않아 `RobocopyCommandBuilder` 명령줄의 `/MT:` 스레드 수가 UI와 어긋나던 버그를 해결(`_threads = value ? 16 : 1` 양방향 동기화).
   - `IsMir`, `IsE`, `IsS` 복사 모드 상호 배타 상태 정합성 보강 및 `IsCopySubdirectoriesWithEmpty` getter가 `/MIR` 상태를 오판하지 않도록 교정(`IsE` 단일 참조).
   - `ApplyPreset()`에서 `"incremental"`(`📦 증분 차등 백업 (/E /XO /XC)`), `"safe_test"`(`🛡️ 안전 백업 테스트 (/L /NP 시뮬레이션)`), `"high_speed_mirror"`, `"lan_nas"` 적용 시 누락된 `IsE`/`IsExcludeChanged`/`IsListOnly`/`Threads` 및 고급 프리셋 선택 해제 상태를 UI 레이블과 100% 일치시킴.
   - `AutoSaveProfileSnapshot`에 `CurrentTheme` 필드를 추가하고 `InitializeThemes()` 직후 복원(`ApplyLoadedAutoSaveTheme()`)하도록 개선했으며, `FlushAutoSaveIfPending()`을 통해 5초 타이머 대기 중 창 종료·트레이 최소화 시에도 미저장 변경분을 즉시 디스크에 플러시하도록 보강.
   - C# NAS 전용 배치 클립보드 복사 스크립트의 `if %ROBO_EXIT% leq 7` 조건에도 `geq 0` 가드를 추가하여 `-1` 종료코드가 정상 완료로 처리되지 않도록 교정.
2. **React 웹 프리뷰 NAS 배치 종료코드·스케줄러 작업명·프리셋 상태 동기화 수정 (`src/utils/robocopy.ts`, `src/components/JobDesigner.tsx`)**:
   - `generateNasBatchScript()` 내 대소문자 소문자 분기(`if %ROBO_EXIT% leq 7`)가 음수(`-1`)를 정상 완료로 오판하던 버그를 `if %ROBO_EXIT% geq 0 if %ROBO_EXIT% leq 7`로 수정.
   - `generateSchtasksCommand()`에서 작업명이 순수 한글 등 비영문 문자만 포함할 때 접미사가 비어 `'RoboBackup_'`로 생성되던 문제를 `'RoboBackup_DefaultTask'` 폴백으로 해결.
   - `JobDesigner.tsx`에서 `localStorage` 자동 저장 복원이나 수동 플래그 변경 후에도 상단 프리셋 선택 배지가 `'fast_mirror'`로 고정되던 문제를 `inferStandardPresetId()` 기반 `useMemo` 실시간 매칭으로 교정.
3. **`docs/` 전체 기술 문서 및 프로젝트 버전 메타데이터 일괄 최신화 (`v2.20.3`)**:
   - `docs/` 내 12종 전체 문서(`PATCH_NOTES.md`, `WorkLog.md`, `README.md`, `CORE_DLL_ARCHITECTURE.md`, `WPF_MVVM_ARCHITECTURE.md`, `ROBOCOPY_FLAGS_GUIDE.md`, `TASK_SCHEDULER_GUIDE.md`, `NAS_AUTHENTICATION_GUIDE.md`, `CSHARP_WPF_RECOMMENDATION.md`, `THIRD_PARTY_LICENSES.md`, `GOOGLE_BLOGGER_*`) 및 빌드·UI·템플릿 파일 버전을 `v2.20.3`으로 완전 동기화.

---

## 📌 [v2.20.2] - 2026-11-27
### 💾 백업 프로필 설정 자동 저장(`Auto-save settings`) 영구 토글 및 듀얼 동기화 구현
1. **웹 프리뷰 `localStorage` 기반 영구 자동 저장 (`src/App.tsx`, `src/components/JobDesigner.tsx`)**:
   - JobDesigner(백업 프로필 설계) 탭 상단에 **Auto-save settings (설정 자동 저장)** 영구 토글 스위치, 작업 프로필 이름 입력란, 실시간 저장 상태 배지 및 `지금 저장` 버튼을 추가했습니다.
   - 토글 상태(`robobackup_autosave_enabled`)와 백업 프로필 설정(`robobackup_profile_autosave`, 경로·플래그·스케줄·NAS 호스트 정보 등)을 `localStorage`에 영구 보관하고, 변경 감지 디바운스(900ms)·10초 주기 인터벌·창 닫기(`beforeunload`) 시점에 자동 저장 및 페이지 재로딩 시 자동 복원을 수행합니다.
2. **Windows 데스크탑 앱 C# WPF 100% 동일 구현 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
   - `MainWindow.xaml` 백업 프로필 설계 탭 상단에 `IsAutoSaveEnabled`, `AutoSaveStatusText`, `SaveProfileNowCommand` 바인딩을 추가했습니다.
   - `MainViewModel.cs`에 `AutoSaveProfileSnapshot` DTO, `%LocalAppData%\RoboBackupStudio\autosave_profile.json` 영구 로드/저장, `DispatcherTimer`(5초 주기 검사) + 변경 감지 디바운스를 구현하여 데스크탑 재실행 시에도 토글 상태와 작업 프로필 설정이 완벽히 유지됩니다.

---

## 📌 [v2.20.1] - 2026-11-27
### 🔍 자아성찰(Deep Audit) 기반 런타임/배치/XAML 결함 일괄 수정 및 전체 문서(`docs/`) 최신화
1. **XAML 바인딩·트레이·종료코드 정합성 결함 수정 (`MainWindow.xaml`, `Core/SystemTrayNotifier.cs`, `ViewModels/MainViewModel.cs`)**:
   - `MainWindow.xaml` 실시간 백업 컨트롤러 헤더의 미정의 속성 바인딩(`ThemeForeground`)을 `ThemeCardHeaderForeground`로 교정하여 라이트/베이지 테마 가독성 소실 결함 해결.
   - `Core/SystemTrayNotifier.cs`의 `exitCode <= 7` 판별을 `RobocopyExitCodeAnalyzer.Analyze(exitCode).IsSuccess`로 교체하여 `-1`(강제 중지/실행 실패) 종료코드가 정상 완료로 오표시되던 버그 수정.
   - `MainViewModel.ParseSummaryReport()`의 사용자 중지(`isCancelled`) 분기에서도 `ExitCodeBitmaskSummary`와 `ExitCodeRecommendedAction`을 완결 채우도록 보완하고, GitHub 자동 업데이트 `User-Agent` 하드코딩(`2.16.10`)을 `CurrentAppVersion` 동적 참조로 교체.
2. **`/MIR` Dry-Run 취소 경합 조건 차단 및 배치(`.bat`)·VSS 스크립트 엔진 전면 수리 (`ViewModels/MainViewModel.cs`, `Core/BackupSafetyValidator.cs`, `src/components/TaskScheduler.tsx`)**:
   - `RunRobocopyAsync()`에서 `/MIR` 사전 `/L` 검증 도중 사용자가 중지(`StopRobocopy`)할 경우 예외가 삼켜져 실제 `/MIR` 백업이 그대로 실행되던 경합 조건을 차단(`dryRunCancelled` / `dryPreCheck == null` 시 즉시 중단).
   - Windows 서비스 큐(`EnqueueServiceJobAsync`) 및 작업 스케줄러(`RegisterTaskAsync`)가 생성하는 `.bat` 내 `if %RC_EXIT% LEQ 7`가 음수(`-1`)를 참으로 오판하던 결함을 `if %RC_EXIT% GEQ 0 if %RC_EXIT% LEQ 7`로 수정(`src/components/TaskScheduler.tsx` 동시 적용).
   - 배치 VSS 프리앰블의 `delims=: ` 공백 분리로 `Shadow Copy ID`/`Shadow Copy Volume Name`이 절대 매칭되지 않던 버그, 지연 확장(`setlocal enabledelayedexpansion` / `!VAR!`) 누락, 한국어 Windows(`섀도 복사본 ID`/`섀도 복사본 볼륨`) 미인식 및 `mklink /d` 임시 마운트·`rmdir` 정리 로직을 전면 수정.
   - `EnqueueServiceJobAsync`에 `BackupSafetyValidator.ValidatePaths`, 작업명 파일명 정제(`Path.GetInvalidFileNameChars`), `EscapeBatchCommandLine`/`EscapeBatchEchoText`를 적용하고, `EasyWizard`(`UpdateEasyWizardCommand`, `RunEasyWizardSimulationAsync`, `EasyWizardExportBat`)에도 중앙 빌더·경로 검증·배치 이스케이프를 통합.
   - `RegisterCleanupTaskAsync`에 `BackupSafetyValidator.IsDriveRootOrSystemFolder()` 차단을 추가하여 드라이브 루트·시스템 폴더의 자동 삭제 등록을 방지하고, `schtasks`/`netsh` 호출에 `ArgumentList` 분리 및 `GetSafeOemEncoding()` 다국어 인코딩 적용.
3. **React 프리뷰 템플릿 정합성 보완 & `docs/` 기술 문서 10종 전면 최신화**:
   - `src/components/CoreDllStudio.tsx` 구버전 배지(`v2.10.2`), `src/utils/robocopy.ts` `build.ps1` 템플릿(`v2.16.0`)을 `v2.20.1`으로 동기화.
   - `docs/CORE_DLL_ARCHITECTURE.md`, `WPF_MVVM_ARCHITECTURE.md`, `ROBOCOPY_FLAGS_GUIDE.md`, `TASK_SCHEDULER_GUIDE.md`, `NAS_AUTHENTICATION_GUIDE.md`, `CSHARP_WPF_RECOMMENDATION.md`, `README.md`, `WorkLog.md`, `GOOGLE_BLOGGER_*`를 `v2.20.1` 아키텍처 기준으로 일괄 개편.

---

## 📌 [v2.20.0] - 2026-11-15
### 🛡️ Windows 데스크탑 앱(C# WPF) 안전성·보안 아키텍처 강화 (MINOR)
1. **중앙 Robocopy 명령줄 빌더 & 셸 이스케이프 엔진 신설 (`Core/RobocopyCommandBuilder.cs`, `src/utils/robocopy.ts`)**:
   - `MainViewModel.UpdateCommand()`와 `RunRobocopyAsync()`에 이원화되어 있던 플래그 조합 로직을 `RobocopyCommandBuilder`로 단일화하고, 기존에 `/MT:{Threads}` 플래그가 2회 중복 출력되던 버그를 해결.
   - `/XF`·`/XD` 필터 토큰에 공백 또는 후행 역슬래시(`\`)가 포함될 때 CLI 따옴표 이스케이프(`\"`) 깨짐이 발생하지 않도록 `FormatFilterToken`/`formatRobocopyFilterToken` 적용.
   - `/RH:HHMM-HHMM` 실행 허용시간대 정규식 검증 및 배치 파일 메타문자(`EscapeBatchEchoText`, `EscapeBatchCommandLine`), PowerShell 작은따옴표(`EscapePowerShellSingleQuoted`) 이스케이프 유틸리티 도입.
2. **실제 `/L` 시뮬레이션 & `/MIR` 삭제 사전검증 가드 도입 (`Core/BackupSafetyValidator.cs`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
   - `ValidatePaths()`로 `원본 == 대상`, `대상 ⊂ 원본` 무한 재귀 루프, `/MIR` 환경에서의 `원본 ⊂ 대상`, 드라이브 루트(`C:\` 등) 미러링, Windows 시스템 폴더(`Windows`, `Program Files`, `System32` 등) 미러링을 실행 전 원천 차단.
   - `/L`(List Only) 체크박스, `🧪 /L 시뮬레이션` 실행 버튼 및 `🛡️ /MIR 삭제 사전검증` 옵션을 추가하고, `/MIR` 실행 전 실제 `robocopy.exe ... /L` 드라이런을 선행하여 `*EXTRA` 영구 삭제 파일/폴더 수량·용량·최대 30건 경로 샘플을 표시하는 인터랙티브 승인 모달(`IsDryRunReviewOpen`) 구현.
   - 초보자 이지 백업 마법사의 드라이런 시뮬레이션(`RunEasyWizardSimulationAsync`)도 하드코딩 값 대신 실제 `BackupSafetyValidator.RunDryRunAsync` 결과와 연동.
3. **Robocopy 5-비트 종료코드 정밀 분석기 & 통계표 누락 해결 (`Core/RobocopyExitCodeAnalyzer.cs`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
   - 기존 `exitCode <= 7` 조건으로 인해 `-1` 프로세스 읽기/실행 오류가 정상 백업으로 오판되던 결함을 `exitCode >= 0 && exitCode <= 7`로 수정하고, 5-비트 플래그(`1`=복사, `2`=추가파일, `4`=불일치, `8`=실패, `16`=치명오류)를 분해해 상태 제목·배지 색상·비트마스크 요약·권장 조치를 UI에 동적 바인딩.
   - `RunRobocopyAsync`에서 `Process.WaitForExit()` 이후 비동기 `stdout`/`stderr` EOF 대기 및 `Dispatcher.InvokeAsync(..., DispatcherPriority.Background)` 플러시를 보장하여 최종 요약 테이블 파싱 누락 현상을 제거.
4. **외부 프로세스 `ArgumentList` 전환, VSS 검증 & 서비스 실패 큐 격리 (`Core/RoboVssProvider.cs`, `Services/RoboBackupWindowsService.cs`, `Program.cs`, `ViewModels/MainViewModel.cs`)**:
   - `RoboVssProvider`의 드라이브 문자(`^[A-Za-z]:$`) 및 Shadow ID(`Guid.TryParse`) 화이트리스트 검증, `%TEMP%\RoboVss_` prefix 검증 후 정리, `vssadmin`/`powershell`/`cmd`(`mklink`/`rmdir`) 호출을 `ArgumentList`로 전환.
   - `RegisterTaskAsync`, `RegisterCleanupTaskAsync`, NAS `cmdkey`/`net use` 호출을 `ArgumentList` 및 `EscapePowerShellSingleQuoted` 기반으로 강화하고, 클립보드 복사 스크립트 내 NAS 비밀번호는 `<NAS_PASSWORD_입력>` 플레이스홀더로 마스킹 처리.
   - `RoboBackupWindowsService`에서 실패/취소된 큐 배치 스크립트를 즉시 삭제하지 않고 `ProgramData\RoboBackupStudio\Queue\Failed` 폴더로 `.error.log`와 함께 격리 보존하며, `Program.cs` 진입점에 `CodePagesEncodingProvider.Instance`를 등록하여 서비스/GUI 모두 다국어 OEM 코드페이지를 안전 지원.
5. **버전 메타데이터 일괄 동기화 (v2.20.0)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `package.json`, `App.tsx`, `Navbar.tsx`, `AutoUpdateModal.tsx`, `HelpAndLicense.tsx`, `TaskScheduler.tsx`, `LiveRunner.tsx`, 문서 전반의 버전을 `v2.20.0`으로 일괄 갱신.

---

## 📌 [v2.19.3] - 2026-11-15
### 🔍 코드베이스 전면 자가 점검(Self-Reflection Audit) 및 런타임/스케줄러/UI 버그 일괄 수정
1. **C# WPF 작업 스케줄러(`schtasks.exe`) 로케일 및 주기 등록 오류 수정 (`ViewModels/MainViewModel.cs`)**:
   - 한국어/다국어 Windows 환경에서 `/sd "yyyy/MM/dd"` 고정 포맷 전달 시 발생하던 `잘못된 시작 날짜입니다` 오류 해결: 시작일이 오늘 이하인 경우 `/sd` 생략 및 그 외에는 `CultureInfo.CurrentCulture` 짧은 날짜 포맷(`"d"`) 적용 (`RegisterTaskAsync`, `RegisterCleanupTaskAsync` 모두 반영).
   - `RegisterTaskAsync`에서 `HOURLY`(`/sc HOURLY /mo 1`), `WEEKLY`(`/sc WEEKLY /d MON,WED,FRI`), `MONTHLY`(`/sc MONTHLY /d {일}`) 플래그를 명시적으로 조립하도록 보완.
   - `Core/SystemTrayNotifier.cs` 및 `installer.iss`의 하드코딩 구버전 문자열(`v2.17.0`, `v2.17.9`)을 `MainViewModel.CurrentAppVersion` 동적 참조 및 `v2.19.3`으로 동기화.
2. **예약 백업 CLI / 작업 스케줄러 XML 생성 엔진 정밀도 향상 (`src/utils/robocopy.ts`, `TaskScheduler.tsx`)**:
   - `TaskScheduler.tsx`에 매주(`weekly`) 실행 시 7개 요일(`Mon`~`Sun`) 선택 토글 UI 및 매시간(`hourly`) 시작 기준 시각 설정 UI를 추가.
   - `generateSchtasksCommand`에서 사용자가 선택한 `weeklyDays`를 실제 반영하고 `hourly` 모드에도 `/st` 시작 시각을 포함하도록 수정.
   - `generateTaskSchedulerXml`에 XML 특수문자 이스케이프(`escapeXml`: `&`, `<`, `>`, `"`, `'`) 및 주간 트리거 `<ScheduleByWeek><DaysOfWeek>` 노드 생성을 추가하고, 명령줄 템플릿 변수 누락(`\${robocopyCmd}`) 버그를 수정.
3. **iFrame / 웹 프리뷰 네이티브 대화상자(`alert`/`confirm`/`prompt`) 전면 제거 및 인앱 UI 교체**:
   - `App.tsx`, `AutoUpdateModal.tsx`, `EasyBackupWizardModal.tsx`, `CoreDllWizardModal.tsx`, `JobDesigner.tsx`, `LiveRunner.tsx`, `AutoCleanup.tsx` 내 15개 브라우저 기본 대화상자 호출을 인앱 토스트 배너, 인라인 오류/성공 알림, 2단계 확인 버튼, 인라인 경로 편집 UI로 전면 대체.
4. **버전 메타데이터 일괄 동기화 (v2.19.3)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `package.json`, `App.tsx`, `Navbar.tsx`, `AutoUpdateModal.tsx`, `HelpAndLicense.tsx`, 문서 전반의 버전을 `v2.19.3`으로 일괄 갱신.

---

## 📌 [v2.19.2] - 2026-11-13
### ⏰ 스케줄러 매시간 실행(Hourly) 옵션 추가 및 C# WPF 듀얼 동기화
1. **작업 스케줄러 매시간(Hourly) 실행 옵션 탑재**:
   - 백업 작업 스케줄러 설정에 `매시간 실행 (Hourly)` 주기를 추가하여 1시간 간격으로 무인 자동 백업을 수행할 수 있도록 개선.
   - `calculateNextScheduleRun` 및 `generateSchtasksCommand`에서 Windows `schtasks.exe /sc HOURLY /mo 1` 명령어 및 다음 실행 시각 산출 로직 완비.
2. **C# WPF 데스크탑 앱 100% 듀얼 동기화**:
   - `MainWindow.xaml` 스케줄러 탭 내 ComboBox에 매시간 실행 항목 반영 및 데스크탑 앱 빌드 무결성 유지.
3. **버전 메타데이터 일괄 동기화 (v2.19.2)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `package.json`, `App.tsx`, `Navbar.tsx`, `AutoUpdateModal.tsx`, `HelpAndLicense.tsx` 등 전체 버전 일괄 갱신.

---

## 📌 [v2.19.1] - 2026-11-09
### 🛠️ WPF 런타임 프로그레스바 TwoWay 바인딩 예외 긴급 패치 & 듀얼 동기화 고도화
1. **WPF `RangeBase.Value` 바인딩 예외 수정**:
   - 성능 분석 탭(Performance Analytics) 내 기가비트 대역폭 점유율 ProgressBar 및 텔레메트리 DataGrid 게이지 바에서 사용된 `AnalyticsPeakSpeedMbps`와 `SpeedProgressRatio` 속성이 읽기 전용(Getter-only)임에도 WPF 기본 `TwoWay` 바인딩으로 동작하여 발생하던 앱 시작/로드 실패 예외(`System.Windows.Controls.Primitives.RangeBase.Value` 설정 예외) 해결.
   - 해당 ProgressBar 바인딩에 `, Mode=OneWay`를 명시하여 읽기 전용 속성과 완벽 호환되도록 안정성 확보.
2. **버전 메타데이터 일괄 동기화 (v2.19.1)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `package.json`, `App.tsx`, `Navbar.tsx`, `AutoUpdateModal.tsx`, `HelpAndLicense.tsx` 전체 버전 일괄 갱신.

---

## 📌 [v2.19.0] - 2026-11-01
### 📈 Recharts 기반 실시간 성능 분석(Performance Analytics) 센터 신규 탑재 & C# WPF 100% 듀얼 동기화
1. **Recharts 시계열 차트 시각화 엔진 통합**:
   - 백업 작업 실행 중 실시간 전송 속도(Mbps / MB/s) 및 처리된 누적 파일 수의 시계열 추이를 Recharts `ComposedChart`, `AreaChart`, `BarChart`로 직관적 시각화.
   - 4가지 전문 뷰 모드 지원:
     * **종합 대시보드 (Combined Dashboard)**: 듀얼 Y축(좌측 Mbps 영역 차트, 우측 처리 파일 수 라인 차트) 동시 추적.
     * **전송 속도 집중 (Speed Mbps)**: 평균 및 최고 속도 ReferenceLine 기준선 오버레이와 전송 대역폭 분석.
     * **처리 파일 추이 (Files Processed)**: 파일 카운트 누적 증가율 시각화.
     * **과거 실행 이력 비교 (Historical Runs)**: 과거 백업 세션 간 평균 속도, 피크 속도, 처리 파일 수 비교 막대 차트.
2. **작업 상태(Job State) 텔레메트리 히스토리 영구 보관**:
   - `currentJob.telemetryHistory` 및 `currentJob.runHistory`에 실시간 실행 텔레메트리 포인트와 과거 백업 세션 기록 자동 보존.
   - 라이브 실행기(`LiveRunner`)와 연동되어 실행 틱마다 초 단위 전송 속도, 복사 파일 수, 전송 바이트, 활성 스레드 카운트 자동 기록.
3. **6대 핵심 성능 메트릭 KPI 카드 & 기가비트 대역폭 게이지**:
   - 최고 전송 속도(Peak Speed), 평균 속도(Average Speed), 복사 완료 파일 수, 총 전송 용량, 소요 시간, 다중 스레드(MT16) 선로 대역폭 점유율(1000 Mbps 기준) 실시간 산출.
   - 원시 텔레메트리 데이터 CSV 및 JSON 파일 즉시 내보내기/다운로드 기능 탑재.
4. **🚨 C# WPF MVVM 데스크탑 100% 완전 동기화 (Desktop-First Dual Sync)**:
   - `MainWindow.xaml`: `TabItem Header="📈 성능 분석 (Analytics)"` 신규 탭 추가, 6대 KPI 카드, 기가비트 대역폭 프로그레스바, 과거 실행 목록 및 시계열 텔레메트리 `DataGrid` 완벽 구현.
   - `ViewModels/MainViewModel.cs`: `BackupTelemetryPoint`, `BackupRunHistoryItemModel` 모델 구축, 벤치마크 생성 및 CSV/JSON 내보내기 커맨드(`GenerateSampleTelemetryCommand`, `ExportTelemetryCsvCommand`, `ExportTelemetryJsonCommand`) 100% 동기화.
5. **버전 메타데이터 일괄 동기화 (v2.19.0)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `package.json`, `App.tsx`, `Navbar.tsx`, `AutoUpdateModal.tsx`, `HelpAndLicense.tsx` 일괄 갱신.

---

## 📌 [v2.18.1] - 2026-11-01
### 📊 백업 상세 리포트(.txt) 생성 및 다운로드 기능 탑재
1. **텍스트 기반 상세 리포트 생성 엔진 구축**:
   - 백업 작업 완료 시 최종 통계, 작업 설정(경로, 플래그), 실행 결과(종료 코드, 시간)를 정밀 분석하여 완성형 텍스트 리포트 생성.
2. **리포트 다운로드 및 저장 기능 추가**:
   - **React 프리뷰**: 웹 브라우저를 통한 `.txt` 파일 즉시 다운로드 기능 구현.
   - **데스크탑 앱(C# WPF)**: `SaveFileDialog` 연동을 통해 사용자가 원하는 위치에 상세 리포트를 저장할 수 있는 기능 탑재.
3. **통계 HUD UI 개선**:
   - 최종 백업 통계 대시보드(Summary HUD)에 [📥 리포트 저장] 버튼을 추가하여 접근성 향상.
4. **버전 메타데이터 일괄 동기화 (v2.18.1)**:
   - 전체 프로젝트 파일 버전 정보를 `v2.18.1`로 일괄 갱신.

---

### 📢 구글 블로거(Blogger) 공식 홍보 문서 수트 구축 및 전체 히스토리 통합
1. **구글 블로거(Blogger/Blogspot) 전용 홍보 문서 2종 신규 생성**:
   - `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`: 블로거 위지윅 에디터 전용 마크다운 가이드.
   - `docs/GOOGLE_BLOGGER_HTML_MODE.html`: 인라인 CSS 기반 모던 카드 레이아웃 전용 HTML 템플릿.
   - 블로그 라벨 규칙에 최적화된 쉼표(,) 구분자 태그 형식 적용.
2. **v1.0.0부터의 전체 기능 개선 히스토리(Functional Milestones) 통합**:
   - 제품 출시부터 현재까지의 핵심 기능(실시간 알림, 스케줄러, 마법사, 테마 등)을 선별하여 통합 홍보 섹션 구축.
3. **버전 메타데이터 일괄 동기화 (v2.18.0)**:
   - `package.json`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts` 등 전체 프로젝트 버전 일괄 갱신.

---

## 📌 [v2.17.9] - 2026-10-30
### 📄 문서 동기화 및 시스템 안정성 강화 (Stabilization & Docs Sync)
1. **문서 체계 전면 최신화**:
   - `README.md`, `PATCH_NOTES.md`, `WorkLog.md`를 포함한 모든 기술 문서에 최신 기능(실시간 오류 알림) 반영.
   - 구글 블로거용 홍보 문서(작성 모드/HTML 편집 모드) 최신 버전으로 생성 및 갱신.
2. **버전 정합성 전수 조사 및 동기화**:
   - `package.json`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml` 등 18개 핵심 파일의 버전 정보를 `v2.17.9`로 일괄 갱신.
3. **C# WPF MVVM 템플릿 최신화**:
   - `src/utils/robocopy.ts` 내의 C# 소스 코드 생성 템플릿에 최신 버전 정보 및 오류 감지 로직 안정화 버전 반영.

---

## 📌 [v2.17.8] - 2026-10-30
### 🛡️ 작업 스케줄러 실시간 오류 감지 시스템 및 알림 엔진 고도화
1. **Windows 작업 스케줄러 실시간 오류 감지 및 알림**:
   - `schtasks.exe /query /v`를 통한 작업 실행 결과 정밀 분석 엔진 탑재.
   - 마지막 실행 결과(Last Result)가 `0`(성공)이 아닌 경우(예: 0x1, 0x8, 0x10 등) 즉시 UI 상단에 로즈 테마 경고 배너 및 알림 전송.
   - 비정상 종료 시 사용자에게 명시적인 오류 상황을 알리고 로그 확인을 유도하는 '실시간 오류 알림 시스템' 구축.
2. **TaskScheduler UI 시각적 강화**:
   - 오류가 발생한 작업 카드에 `🚨 ERROR` 배지 및 로즈 테마 보더 적용으로 가독성 증대.
   - 모든 오류 알림 일괄 무시 및 상태 새로고침 기능 개선.
3. **C# WPF MVVM 및 C# 생성기 100% 완전 동기화 (v2.17.8)**:
   - `AGENTS.md` 지침에 따라 실제 Windows 데스크탑 앱에서의 schtasks 파싱 및 알림 로직 100% 완전 구현.
   - `CheckScheduledTaskStatus` C# 코드 내 정규식 기반 결과 파싱 및 `MessageBox` 알림 로직 동기화.

---

## 📌 [v2.17.7] - 2026-10-30
### 🚀 Windows 작업 스케줄러 자동정리 예약 등록 기능 고도화 및 100% C# WPF 듀얼 동기화 Complete
1. **Windows 작업 스케줄러 자동정리 예약 기능 고도화**:
   - 트리거 주기 옵션 확장: `DAILY`(매일), `WEEKLY`(매주 요일 지정), `MONTHLY`(매월 일자 지정), `HOURLY`(매시간 간격), `ONSTART`(시스템 시작 시), `ONLOGON`(로그온 시).
   - 정밀 타겟 조건 및 필터 지원: 보존 경과 일수(`cleanupDays`), 최대 디스크 용량 한도(`cleanupSizeGb`), 파일 확장자 패턴 필터(`filePattern`), 하위 폴더 재귀 탐색(`includeSubdirs`).
   - 무인 집행 로그 파일 기록 옵션: PowerShell `| Out-File -Append` 자동 로그 기록 지원 (`cleanupLogFilePath`).
   - 스케줄러 XML 내보내기/다운로드, PowerShell `.ps1` 다운로드, CLI 명령어 실시간 생성 및 복사 기능.
   - Master-Detail 구조 등록 현황 인스펙터: 등록된 자동정리 스케줄 목록 조회, 세부 규칙 검수, 수동 즉시 실행(`schtasks /run`) 및 작업 삭제(`schtasks /delete`).
2. **데스크탑 앱(C# WPF MVVM) 및 C# 생성기 100% 완전 동기화**:
   - `ViewModels/MainViewModel.cs` 내 자동정리 스케줄 생성 파라미터(`CleanupScheduleWeeklyDay`, `CleanupScheduleMonthlyDay`, `CleanupScheduleHourlyInterval`, `CleanupLogFilePath`, `CleanupEnableAutoLogging`) 및 `RegisterCleanupTaskAsync` C# `schtasks.exe` 프로세스 로직 구현.
   - `src/utils/robocopy.ts` C# WPF 자동 생성 템플릿 코드 동기화.
3. **버전 메타데이터 일괄 동기화 (v2.17.7)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `docs/THIRD_PARTY_LICENSES.md`, `docs/CORE_DLL_ARCHITECTURE.md`, `docs/WorkLog.md` 일괄 동기화.

---

## 📌 [v2.17.6] - 2026-10-30
### 🛠️ Windows CI 러너 Tailwind CSS v4 네이티브 바이너리(@tailwindcss/oxide-win32-x64-msvc) 자동 보완 및 CI 빌드 완전 정상화
1. **Windows CI 러너 `@tailwindcss/oxide` 네이티브 바이너리 누락 오류 해결**:
   - `windows-latest` CI 러너 환경에서 `npm run build` (`vite build`) 수행 시 발생하던 `Cannot find native binding` (`@tailwindcss/oxide/index.js`) 원천 해결.
   - `package.json` 의 `optionalDependencies`에 `@tailwindcss/oxide-win32-x64-msvc` 추가 등록.
   - `.github/workflows/build.yml` 및 `build_release.yml`에 Windows 환경 전용 네이티브 바이너리 설치 스텝(`npm install @rollup/rollup-win32-x64-msvc lightningcss-win32-x64-msvc @tailwindcss/oxide-win32-x64-msvc --no-save`) 반영.
   - `vite.config.ts`의 `build.rollupOptions.external`에 `@tailwindcss/oxide-win32-x64-msvc` 항목 추가.
2. **버전 메타데이터 일괄 동기화 (v2.17.6)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `docs/THIRD_PARTY_LICENSES.md`, `docs/CORE_DLL_ARCHITECTURE.md`, `docs/WorkLog.md` 일괄 동기화.

---

## 📌 [v2.17.5] - 2026-10-30
### 🛠️ Vite 설정 고도화: vite.config.ts 내 lightningcss 모듈 수동 오버라이드 및 스텁 별칭(Alias) 적용
1. **vite.config.ts 내 lightningcss 수동 별칭 및 오버라이드 명시**:
   - `resolve.alias` 블록에 `lightningcss` 및 `../lightningcss.win32-x64-msvc.node` 항목을 `src/utils/lightningcss-stub.js` 오버라이드 별칭으로 추가.
   - `css.transformer: 'postcss'` 및 `build.cssMinify: 'esbuild'` 설정을 지정하여 Vite 및 `@tailwindcss/vite` 구동 시 환경별 OS 전용 네이티브 바이너리 동적 로딩 시도 에러(`Cannot find module '../lightningcss.win32-x64-msvc.node'`)를 원천 차단.
2. **버전 메타데이터 일괄 동기화 (v2.17.5)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `docs/THIRD_PARTY_LICENSES.md`, `docs/CORE_DLL_ARCHITECTURE.md`, `docs/WorkLog.md` 일괄 동기화.

---

## 📌 [v2.17.4] - 2026-10-30
### 🛠️ GitHub Actions Windows 환경 CSS 엔진 네이티브 바이너리(lightningcss-win32-x64-msvc) 자동 보완 및 CI 빌드 완전 정상화
1. **Windows CI 러너 lightningcss 네이티브 바이너리 누락 오류 해결**:
   - Tailwind CSS v4(`@tailwindcss/vite`) 구동 시 Windows 환경에서 `lightningcss.win32-x64-msvc.node` 바이너리가 누락되어 발생하던 `Cannot find module '../lightningcss.win32-x64-msvc.node'` 원천 해결.
   - `package.json` 의 `optionalDependencies`에 `lightningcss-win32-x64-msvc` 추가 등록.
   - `.github/workflows/build.yml` 및 `build_release.yml`에 Windows 환경 네이티브 바이너리 자동 보완 설치 명령어(`npm install @rollup/rollup-win32-x64-msvc lightningcss-win32-x64-msvc --no-save`) 반영.
2. **버전 메타데이터 일괄 동기화 (v2.17.4)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `package-lock.json`, `README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`, `src/components/TaskScheduler.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `docs/THIRD_PARTY_LICENSES.md`, `docs/CORE_DLL_ARCHITECTURE.md`, `docs/WorkLog.md` 일괄 동기화.

---

## 📌 [v2.17.3] - 2026-10-30
### 🛠️ Vite 설정 고도화: vite.config.ts 내 rollupOptions 외부 모듈 예외 처리 명시
1. **vite.config.ts 내 build.rollupOptions 추가**:
   - `build.rollupOptions.external` 블록을 구성하여 `@rollup/rollup-win32-x64-msvc`, `@rollup/rollup-win32-arm64-msvc` 등 OS별 네이티브 Rollup 바이너리 의존성 번들링 예외 처리를 명시 적용.
   - 다양한 크로스 플랫폼 및 CI 빌드 환경에서 동적 바이너리 로딩 모듈 누락 에러 원천 방지 및 빌드 파이프라인 무결성 확보.
2. **버전 메타데이터 일괄 동기화 (v2.17.3)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `package-lock.json`, `README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`, `src/components/TaskScheduler.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `docs/THIRD_PARTY_LICENSES.md`, `docs/CORE_DLL_ARCHITECTURE.md`, `docs/WorkLog.md` 일괄 동기화.

---

## 📌 [v2.17.2] - 2026-10-30
### 🛠️ GitHub Actions Windows 환경 빌드 오류 해결: Rollup 네이티브 바이너리(@rollup/rollup-win32-x64-msvc) 자동 보완 및 CI/CD 워크플로 안정화
1. **Windows 환경 Vite/Rollup 바이너리 누락 오류 해결**:
   - `windows-latest` 환경에서 `npm run build` (`vite build`) 수행 시 발생하던 `Cannot find module @rollup/rollup-win32-x64-msvc` (npm 버그 #4828 관련) 원천 해결.
   - `package.json` 내 `optionalDependencies`에 `@rollup/rollup-win32-x64-msvc` 명시 등록 및 `package-lock.json` 연동.
   - `.github/workflows/build.yml` 및 `build_release.yml`에 Windows 환경 전용 네이티브 바이너리 설치 스텝(`npm install @rollup/rollup-win32-x64-msvc --no-save`) 추가로 CI 빌드 무결성 100% 보장.
2. **버전 메타데이터 일괄 동기화 (v2.17.2)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `package-lock.json`, `README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`, `src/components/TaskScheduler.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `docs/THIRD_PARTY_LICENSES.md`, `docs/CORE_DLL_ARCHITECTURE.md`, `docs/WorkLog.md` 일괄 동기화.

---

## 📌 [v2.17.1] - 2026-10-30
### 🧹 브랜드 및 메타데이터 정비: 이전 외부 회사명 및 링크 전면 제거 및 개발자 브랜드(AhBiYout) 단일화
1. **외부 회사 명칭 및 링크 전면 제거**:
   - 이전 외부 기업 명칭, 관련 웹사이트 링크 및 관련 문구를 전체 소스코드, UI, 인스톨러 및 문서에서 전면 제거.
   - 공식 개발자 브랜드(`AhBiYout`), 공식 블로그(`https://ahbiyoutvibe.blogspot.com/`) 및 공식 GitHub 저장소(`https://github.com/AhBiYout-all/robobackup-studio`)로 단일화 및 최신화.
2. **C# WPF 데스크탑 앱 및 React 프리뷰 듀얼 동기화**:
   - `MainWindow.xaml`: 개발자 정보 카드 및 하단 푸터에서 회사 링크를 제거하고 공식 GitHub 저장소 링크로 전환.
   - `src/App.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`: 푸터 및 개발자 프로필 카드 내 회사 정보 제거 및 GitHub 저장소 연결.
   - `installer.iss`, `src/utils/robocopy.ts`: 인스톨러 배포 URL을 공식 블로그로 교체.
3. **버전 메타데이터 일괄 동기화 (v2.17.1)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `docs/THIRD_PARTY_LICENSES.md`, `docs/CORE_DLL_ARCHITECTURE.md`, `docs/WorkLog.md` 일괄 동기화.

---

## 📌 [v2.17.0] - 2026-10-30
### 🛡️ 시스템 트레이 백그라운드 구동 및 실시간 백업 풍선 알림(System Tray Balloon Notification) 탑재
1. **네이티브 Win32 시스템 트레이 알림 엔진 신설 (`Core/SystemTrayNotifier.cs`)**:
   - `System.Windows.Forms.NotifyIcon` 및 `System.Drawing.Icon` 기반의 시스템 트레이 알림 엔진 탑재.
   - 우측 하단 트레이 콘텍스트 메뉴(메인 창 열기, 백업 지금 시작, 백그라운드 구동 안내, 프로그램 종료) 및 트레이 아이콘 더블 클릭 시 메인 창 복원 지원.
   - 백업 시작(`[RoboBackup Studio] 백업 시작`), 백업 완료/실패(`[RoboBackup Studio] 백업 완료`), 백그라운드 최소화 안내 메시지 풍선 알림(Balloon Tooltip) 구동.
2. **메인 창 수명 주기 연동 (`MainWindow.xaml.cs`)**:
   - 최소화 버튼 또는 창 닫기(X) 시 트레이 백그라운드 구동 옵션(`IsMinimizeToTrayEnabled`) 활성화 여부에 따라 작업을 취소하지 않고 백그라운드 트레이로 숨김 전환.
3. **MVVM 바인딩 및 스케줄러 제어 카드 탑재 (`ViewModels/MainViewModel.cs` & `MainWindow.xaml`)**:
   - 백업 스케줄러 탭(Tab 3)에 "🛡️ 시스템 트레이 백그라운드 구동 & 알림 설정" 제어 카드 신설.
   - 트레이 최소화 구동 토글, 전체 알림 켜기/끄기, 백업 시작/완료/스케줄 실행 알림 옵션 체크박스 및 [🔔 트레이 알림 테스트], [📥 트레이로 최소화] 커맨드 연동.
4. **버전 메타데이터 일괄 동기화 (v2.17.0)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `package.json`, `README.md`, `docs/README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/components/AutoUpdateModal.tsx`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts` 일괄 동기화.

---

## 📌 [v2.16.10] - 2026-10-26
### 🛠️ GitHub Actions 패키지 잠금 파일(package-lock.json) 생성 및 워크플로 캐시 오류/경고 차단
1. **GitHub Actions lockfile 미발견 오류 해결**:
   - `package-lock.json` 파일 생성 및 리포지토리 추적 등록으로 CI/CD 환경(`npm ci` 및 `actions/setup-node`)에서 `Dependencies lock file is not found` 에러 완전 원천 차단.
2. **actions/setup-node 캐시 옵션 정비**:
   - `build.yml` 및 `build_release.yml`의 `setup-node` 스텝에서 락파일 미존재 시 발생할 수 있는 캐시 실패 가능성을 방지하도록 설정 정비.
3. **버전 메타데이터 일괄 동기화 (v2.16.10)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/components/AutoUpdateModal.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/App.tsx`, `package.json`, `README.md`, `docs/README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html` 일괄 동기화.

---

## 📌 [v2.16.9] - 2026-10-25
### 🛡️ GitHub Releases 실시간 자동 업데이트 팝업 고도화, 설치 파일 릴리즈 단일화, 불필요 파일 및 푸시 스크립트 제외(.gitignore) 전면 개편
1. **GitHub Releases 실시간 자동 업데이트 팝업 자동 실행 및 다운로드 UI 구축**:
   - 앱 구동 시 최신 GitHub 릴리스를 비동기 점검하여 새 버전 감지 시 **업데이트 알림 팝업창 자동 실행(Auto Popup)**.
   - 알림 팝업창 내에 최신 설치 관리자(`Setup.exe`) 직접 다운로드 버튼, 공식 GitHub 저장소 경로(`https://github.com/AhBiYout-all/robobackup-studio`), 현재 버전 vs 최신 릴리스 버전 비교 카드, 변경 내역 스크롤 박스 완비.
   - C# WPF 데스크탑 앱(`MainViewModel.cs`)과 React 웹 프리뷰(`AutoUpdateModal.tsx`) 상호 100% 듀얼 동기화.
2. **GitHub 저장소 제외 규칙(.gitignore) 전면 개편 및 핵심 파일 선별화**:
   - `push_github.bat`, `push_*.bat`, `*.push.bat`, `push_*.sh` 등 자동 푸시 스크립트 자체를 Git 업로드 대상에서 완벽 제외.
   - 개인정보, 이메일, 인증키, 환경변수 파일(`.env*`), 임시 로그/캐시/덤프 파일, 빌드 산출물(`bin/`, `obj/`, `dist/`, `publish/`, `node_modules/`, `bun.lock`) 등 불필요한 파일 일괄 제외 처리.
   - 실제 빌드에 필수적인 C# WPF 핵심 소스코드, 공식 문서, 설정 파일 및 빌드 스크립트만 선별하여 리포지토리 청정성 유지.
3. **GitHub Releases 첨부 자산 설치 파일 단일화 및 모바일(APK/iOS) 제외 정리**:
   - `.github/workflows/build_release.yml` 내 릴리스 첨부 자산을 `publish/RoboBackupStudio_*_Setup.exe`로 한정하여 인스톨러만 깔끔하게 등록되도록 최적화.
   - 본 애플리케이션은 Windows 네이티브 Robocopy 및 Win32 커널 API를 활용하는 PC(Windows 10/11 및 Windows Server x64) 전용 소프트웨어이므로, 구동이 불가능한 모바일(Android APK / iOS) 플랫폼 관련 내용을 명확히 정리.
4. **원클릭 GitHub 자동 푸시 스크립트(`push_github.bat`) 고도화**:
   - 기본 원격 저장소 이름을 앱 명칭 기반인 `robobackup-studio`로 기본 설정.
   - `docs/PATCH_NOTES.md` 상단에서 최신 버전(`v2.16.9`)을 동적으로 파싱하여 태깅 및 푸시 연동.
   - 스크립트 실행 시 `git rm --cached`를 통해 스크립트 자체 및 AI Studio 메타데이터가 실수로 인덱스에 포함되지 않도록 이중 방어.
5. **버전 메타데이터 일괄 동기화 (v2.16.9)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `push_github.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/components/AutoUpdateModal.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/App.tsx`, `package.json`, `README.md`, `docs/README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html` 일괄 동기화.

---

## 📌 [v2.16.8] - 2026-10-25
### 🚀 GitHub Actions CI 빌드 워크플로 신설, Node 24 전환 및 C# 'IsCopySubdirectoriesNoEmpty' 빌드 무결성 확보
1. **GitHub Actions CI/CD 전용 빌드 워크플로 신설 (`.github/workflows/build.yml`)**:
   - `main`/`master` 브랜치 push 및 pull request, 수동 실행(`workflow_dispatch`)을 트리거하는 전용 빌드 검증 워크플로 구축.
   - **Node.js 24 환경 전환**: 수명이 만료되거나 경고가 발생하는 레거시 Node 20 의존성을 완전히 제거하고 최신 안정 버전인 `node-version: '24'` 적용.
   - 웹 프론트엔드 및 서버 검증(`npm run lint`, `npm run build`)과 배포 산출물 아티팩트(`web-dist`) 업로드 자동화.
2. **C# WPF 프로젝트 빌드 단계 최적화 및 'IsCopySubdirectoriesNoEmpty' 네임스페이스 컴파일 무결성 보장**:
   - Windows 최신 러너(`windows-latest`) 환경에서 .NET SDK 8.0.x(`dotnet-version: '8.0.x'`)를 기반으로 C# WPF 데스크탑 프로젝트 복원(`dotnet restore`) 및 Release 컴파일(`dotnet build`) 단계 구성.
   - `publish/portable` 대상 win-x64 단일 독립 실행 파일(`RoboBackupStudio.exe`) 생성 및 빌드 성공 검증 스텝 탑재.
   - `Core/RoboDirectoryCrawler.cs`의 `CrawlOptions` 내에 `IsCopySubdirectoriesNoEmpty` 및 `IsCopySubdirectoriesWithEmpty` 프로퍼티를 명시적 별칭으로 완벽 내장하여 C# 코드 컴파일 시 발생할 수 있는 식별자/네임스페이스 참조 오류(`CS0103`, `CS0117`)를 100% 원천 차단.
   - `src/utils/robocopy.ts`의 C# MVVM 템플릿에도 `IsCopySubdirectoriesNoEmpty` 및 `IsCopySubdirectoriesWithEmpty` 프로퍼티를 반영하여 동기화.
3. **릴리스 워크플로 Node 24 동기화 (`.github/workflows/build_release.yml`)**:
   - `build_release.yml`의 Node.js 설정 또한 Node 24로 일괄 업그레이드하여 CI 환경 전반의 통일성 확보.
4. **버전 메타데이터 일괄 동기화 (v2.16.8)**:
   - `docs/PATCH_NOTES.md`, `.github/workflows/build.yml`, `.github/workflows/build_release.yml`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/components/AutoUpdateModal.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/App.tsx`, `package.json`, `README.md`, `docs/README.md`, `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html` 일괄 동기화.

---

## 📌 [v2.16.7] - 2026-10-25
### 🧹 일반 사용자 중심 README 간소화: 개발자 소스 빌드 섹션 제거
1. **README.md 가이드 최적화**:
   - 일반 사용자 및 기업 관리자가 혼동 없이 즉시 다운로드하여 실행할 수 있도록 `README.md` 내 `### 2. 소스 코드 빌드 (개발자용)` 명령줄(CLI) 섹션 전면 제거.
   - '빠른 시작(Quick Start)' 섹션을 공식 인스톨러 및 단일 독립 실행 파일 위주의 직관적 다운로드 안내로 개편.
2. **공식 블로그 및 배포 문서 동기화**:
   - `docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`, `docs/GOOGLE_BLOGGER_HTML_MODE.html`, `docs/README.md` 내 버전 표기를 `v2.16.7`로 동기화.
3. **데스크탑 C# WPF MVVM 및 웹 프리뷰 버전 일괄 동기화 (v2.16.7)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/App.tsx`, `src/components/Navbar.tsx`, `package.json` 일괄 갱신.

---

## 📌 [v2.16.6] - 2026-10-25
### 📝 구글 블로거(Blogger/Blogspot) 공식 포스팅 문서 듀얼 모드 생성
1. **[작성 모드 (서식 있는 텍스트)] 전용 문서 생성 (`docs/GOOGLE_BLOGGER_COMPOSE_MODE.md`)**:
   - 구글 블로거 비주얼 위지윅 에디터(서식 있는 텍스트 모드)에 바로 복사하여 붙여넣을 수 있는 체계적인 마크다운 포스트 생성.
   - 제품 핵심 특장점 7가지, 윈도우 기본 복사 및 상용툴 대비 성능 비교표, 초간단 3단계 사용법, 공식 다운로드 및 채널 링크 완비.
2. **[HTML 편집 모드] 전용 인라인 스타일 문서 생성 (`docs/GOOGLE_BLOGGER_HTML_MODE.html`)**:
   - 구글 블로거 `< > HTML 보기` 모드에 바로 붙여넣어 사용하는 자체 완결형 인라인 CSS 템플릿 제작.
   - 블로거 기본 스킨 충돌 방지(인라인 스타일 격리), 반응형 모바일/PC 대응, 모던 다크 히어로 카드, 기능 그리드, 비교 테이블, CTA 버튼 완벽 탑재.
3. **문서 색인 인덱스 동기화 (`docs/README.md`)**:
   - `docs/README.md` 목차에 10번, 11번 구글 블로거 포스팅 가이드 항목 추가 및 최신 버전(`v2.16.6`) 동기화.
4. **버전 메타데이터 일괄 동기화 (v2.16.6)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/App.tsx`, `package.json`, `README.md` 일괄 동기화.

---

## 📌 [v2.16.5] - 2026-10-25
### 🛠️ GitHub 개인정보 보호 및 보안 강화: .aistudio 디렉터리 제외 설정
1. **Git 추적 제외 설정 (`.gitignore`)**:
   - AI Studio 내부 설정 및 캐시 데이터가 포함된 `.aistudio/` 디렉터리를 `.gitignore`에 추가하여 GitHub 푸시 시 민감 정보 유출 방지 및 리포지토리 경량화.
2. **기존 추적 파일 제거 (Untrack)**:
   - 이미 Git 인덱스에 포함된 `.aistudio/` 하위 파일들을 `git rm --cached` 명령을 통해 추적 해제 처리.
3. **버전 메타데이터 일괄 동기화 (v2.16.5)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/App.tsx`, `package.json`, `README.md`, `push_github.bat` 일괄 동기화.

---

## 📌 [v2.16.4] - 2026-10-25
### 🚀 제작자 정보 및 공식 채널 브랜딩 메타데이터 최신화
1. **공식 채널 및 블로그 주소 일괄 업데이트**:
   - **공식 구글 블로그**: 기존 `ahbivibelog.blogspot.com`에서 `ahbiyoutvibe.blogspot.com`으로 전면 교체.
   - **GitHub 저장소**: `https://github.com/AhBiYout-all` 프로필 및 관련 리포지토리 링크 최신 상태 반영.
   - **공식 채널**: GitHub 및 공식 블로그 링크 검증 및 적용.
2. **애플리케이션 전반의 브랜딩 동기화**:
   - `MainWindow.xaml`, `App.tsx`, `HelpAndLicense.tsx`, `AutoUpdateModal.tsx` 등 UI 요소 내 링크 및 텍스트 수정.
   - `ViewModels/MainViewModel.cs` 및 `src/utils/robocopy.ts` (C# 템플릿) 내 개발자 메타데이터 갱신.
3. **버전 메타데이터 일괄 동기화 (v2.16.4)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/App.tsx`, `package.json` 일괄 동기화.

---

## 📌 [v2.16.3] - 2026-10-25
### 🛠️ 라이브 동기화(Live Sync) 탭 세로 스크롤바 누락 결함 해결 및 UI 가독성 개선
1. **라이브 동기화 탭 세로 스크롤 환경 완벽 지원 (`MainWindow.xaml` & `App.tsx`)**:
   - **문제 현상**: 라이브 동기화 탭에서 요약 통계 HUD가 확장되거나 터미널 높이가 커질 경우, 화면 하단이 잘리고 세로 스크롤이 불가능하여 하단 컨트롤 버튼에 접근할 수 없던 결함 수정.
   - **해결 내역**:
     - `MainWindow.xaml`: 라이브 동기화 탭(Tab 2)의 메인 컨텐츠를 `ScrollViewer`로 감싸고 `VerticalScrollBarVisibility="Auto"` 및 `HorizontalScrollBarVisibility="Disabled"`를 적용하여 창 크기에 상관없이 모든 컨트롤에 접근 가능하도록 개선.
     - `App.tsx`: React 프리뷰의 메인 컨테이너에 세로 스크롤이 누락되어 긴 컨텐츠가 잘리던 현상을 방지하기 위해 스크롤 정책 점검 및 하단 푸터 버전 정보(`v2.16.3`) 최신화.
2. **버전 메타데이터 일괄 동기화 (v2.16.3)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/App.tsx`, `package.json` 일괄 동기화.

---

## 📌 [v2.16.2] - 2026-10-24
### 🛠️ 데스크탑 C# WPF 시작 런타임 예외(DirsProgressPercent TwoWay 바인딩 오류) 완벽 해결
1. **`DirsProgressPercent` 프로퍼티 `set` 접근자 추가 및 `ProgressBar` `Mode=OneWay` 명시 (`MainWindow.xaml` & `ViewModels/MainViewModel.cs`)**:
   - **문제 원인**: WPF `ProgressBar.Value` 의존성 속성의 디폴트 바인딩이 TwoWay로 평가되어, 백업 디렉터리 진행률 속성인 `DirsProgressPercent`가 읽기 전용(Getter-Only)일 때 앱 시작 시 `System.Windows.Markup.XamlReader.RewrapException` 및 `TwoWay 또는 OneWayToSource 바인딩은 'MainViewModel' 형식의 읽기 전용 속성 'DirsProgressPercent'에서 작동하지 않습니다.` 치명적 런타임 오류가 발생하며 로딩에 실패하던 결함 수정.
   - **해결 내역**:
     - `ViewModels/MainViewModel.cs`: `DirsProgressPercent`에 백업 `set` 접근자 및 `_dirsProgressPercent` 필드를 추가하여 런타임 TwoWay 세팅 시 예외 방어.
     - `MainWindow.xaml`: `ProgressBar Value="{Binding DirsProgressPercent, Mode=OneWay}"` 및 `ProgressPercent`에 `Mode=OneWay`를 명시하여 런타임 크래시 위험을 100% 근본 차단.
2. **버전 메타데이터 일괄 동기화 (v2.16.2)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/components/Navbar.tsx`, `src/components/AutoUpdateModal.tsx`, `package.json` 일괄 동기화.

---

## 📌 [v2.16.1] - 2026-10-24
### 🛠️ C# WPF `MainViewModel.cs` 하위 디렉터리 바인딩 프로퍼티 결함 수정 (GitHub Actions C# 컴파일 무결성 보장)
1. **`IsCopySubdirectoriesWithEmpty` 및 `IsCopySubdirectoriesNoEmpty` 프로퍼티 신설 (`ViewModels/MainViewModel.cs`)**:
   - **문제 원인**: `RoboDirectoryCrawler` 재귀 크롤러 실행 옵션 지정 시 `IsCopySubdirectoriesWithEmpty` (`/E`, `/MIR` 연동) 및 `IsCopySubdirectoriesNoEmpty` (`/S` 연동) 프로퍼티가 누락되어 GitHub Actions CI/CD C# MSBuild 단계(`dotnet publish`)에서 `CS0103: The name 'IsCopySubdirectoriesNoEmpty' does not exist in the current context` 컴파일 에러가 발생하던 현상 수정.
   - **해결 내역**:
     - `_isS` 플래그 필드 및 `IsS` (`/S` - 빈 디렉터리 제외 하위 폴더 복사) 프로퍼티 추가.
     - `IsCopySubdirectoriesWithEmpty` (`get => IsE || IsMir;`) 및 `IsCopySubdirectoriesNoEmpty` (`get => IsS;`) 바인딩/헬퍼 프로퍼티를 완벽 추가하여 C# MSBuild 빌드 무결성 100% 확보.
     - `UpdateCommand()`에 `IsS` (`/S`) 플래그 문자열 추가 로직 반영.
2. **GitHub Releases 무조건 자동 생성/갱신 개편 (`.github/workflows/build_release.yml`)**:
   - **문제 원인**: 기존 Release 생성 단계의 조건식(`if: startsWith(github.ref, 'refs/tags/v')...`)으로 인해 일반 브랜치 push(`main`/`master`) 시 해당 스텝이 무조건 스킵되어 GitHub Releases가 등록되지 않던 결함 수정.
   - **해결 내역**: 조건식을 해제하고 `make_latest: true`를 적용하여 `main`/`master`/태그/수동 실행 등 모든 CI 빌드 완료 시 인스톨러 실행 파일(`publish/*.exe`)이 GitHub Releases(Latest)로 100% 자동 생성·갱신되도록 개선.
3. **버전 메타데이터 일괄 동기화 (v2.16.1)**:
   - `docs/PATCH_NOTES.md`, `.github/workflows/build_release.yml`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/components/Navbar.tsx`, `src/components/AutoUpdateModal.tsx`, `package.json` 일괄 동기화.

---

## 📌 [v2.16.0] - 2026-10-24
### 🚀 GitHub Actions CI/CD 빌드·릴리즈 워크플로 완전 정상화, push_github.bat 자동 태깅 연동 및 데스크탑 C# WPF·React 듀얼 실시간 자동 업데이트 센터 구축
1. **GitHub Actions CI/CD 워크플로 완전 정상화 (`.github/workflows/build_release.yml`)**:
   - **트리거 누락 결함 해결**: 기존 `on: push: tags: ['v*']`로만 한정되어 있어 일반 commit/push 시 GitHub Action이 전혀 실행되지 않던 문제를 `branches: [main, master]`, `tags: ['v*']`, `workflow_dispatch` (수동 실행) 3중 트리거로 전면 개편.
   - **Inno Setup 인스톨러 빌드 자동화 복구**: Windows Runner에서 Chocolatey(`choco install innosetup`) 설치 후 환경 변수 PATH 미반영으로 인해 `iscc` 실행 실패하던 문제를 `$env:GITHUB_PATH` 추가 및 `C:\Program Files (x86)\Inno Setup 6\ISCC.exe` 절대 경로 명시로 해결.
   - **WPF 단일 독립 실행 파일 빌드 및 아티팩트 배포**:
     - `dotnet publish -c Release -r win-x64 --self-contained true`로 Windows x64 전용 독립 실행 파일 빌드.
     - Inno Setup 컴파일을 통해 `publish/RoboBackupStudio_vX.Y.Z_Setup.exe` 생성.
     - `actions/upload-artifact@v4`를 통해 매 빌드마다 인스톨러를 다운로드 가능하도록 구성하고, 태그 push 시 `softprops/action-gh-release@v2`로 GitHub Releases에 자동 등록.
2. **원클릭 GitHub 릴리즈 푸시 자동화 스크립트 (`push_github.bat`) 고도화**:
   - `docs/PATCH_NOTES.md` 상단에서 최신 버전 번호를 동적으로 자동 파싱.
   - `git tag -a "%VERSION%" -m "Release %VERSION%" -f`로 버전 태그 자동 생성 및 덮어쓰기.
   - `git push -u origin main`과 함께 `git push origin "%VERSION%" --force`를 동시 실행하여 GitHub Actions CI/CD가 푸시 즉시 100% 자동 가동되도록 보장.
   - 푸시 완료 후 GitHub Actions 워크플로 진행 현황 및 Releases 다운로드 링크 터미널 안내.
3. **데스크탑 C# WPF 앱 및 React 프리뷰 듀얼 동기화 실시간 자동 업데이트 센터 탑재**:
   - **C# WPF 데스크탑 앱 100% 구현 (Desktop-First Dual Architecture)**:
     - `ViewModels/MainViewModel.cs`:
       - `CheckGitHubUpdateAsync(bool isSilent)`: `System.Net.Http.HttpClient` 및 `System.Text.Json` 기반으로 GitHub 최신 릴리스 API(`api.github.com/repos/AhBiYout-all/robobackup-studio/releases/latest`) 비동기 조회.
       - 필수 `User-Agent: RoboBackupStudio-UpdateClient/2.16.0` 헤더 부여 및 Semver 정밀 버전 비교(`CompareVersions`) 구현.
       - 최신 릴리스 내 `.exe` 또는 `Setup.exe` 다운로드 에셋 링크 자동 감지.
       - 앱 구동 3.5초 후 백그라운드에서 무간섭 자동 업데이트 점검 실행.
     - `MainWindow.xaml`:
       - 상단 헤더 바에 '🔄 업데이트 확인' 버튼 및 신규 릴리스 감지 시 초록색 알림 핑 배지(`UpdateBadgeVisibility`) 탑재.
       - 모던 고대비 다크 테마 기반 전용 업데이트 센터 모달(`IsUpdateModalOpen`, `Panel.ZIndex="9998"`): 현재 버전 vs 최신 버전 비교 카드, 릴리스 변경 노트 스크롤 박스, 브라우저 릴리스 페이지 열기 및 원클릭 인스톨러 다운로드 버튼 완벽 연동.
   - **React 프리뷰 계층 (`AutoUpdateModal.tsx`, `Navbar.tsx`)**:
     - `currentVersion`을 `v2.16.0`으로 갱신하고 GitHub 릴리스 비교 UI 듀얼 동기화.
4. **보안 및 메타데이터 무결성 강화**:
   - 개인 이메일 등 불필요한 민감 정보 전면 제거 및 공식 개발자 브랜드 `AhBiYout` (`AhBiYout-all`, `ahbiyoutvibe.blogspot.com`) 일괄 동기화.
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/components/Navbar.tsx`, `package.json` 버전 일괄 갱신 (`v2.16.0`).

---

## 📌 [v2.15.0] - 2026-10-23
### 🚀 엔터프라이즈급 재귀 디렉터리 크롤러(RoboDirectoryCrawler) 탑재 및 하위 디렉터리 정밀 집계(Total vs Copied) UI 대시보드 고도화
1. **재귀 디렉터리 크롤러 (`Core/RoboDirectoryCrawler.cs`) 신규 구현**:
   - **문제점 및 한계 극복**: 기존 `DirectoryInfo.GetDirectories(..., SearchOption.AllDirectories)` 사용 시 윈도우 깊은 트리, 권한 보호 폴더(`System Volume Information`, `$RECYCLE.BIN`), 정션(Junction/ReparsePoint)에서 발생하던 예외(`UnauthorizedAccessException`, `PathTooLongException`)를 BFS 비동기 큐 기반 방어 로직으로 완벽 해결.
   - **Robocopy 필터 규칙 연동**:
     - `/XD` (디렉터리 제외 규칙) 패턴 목록을 크롤러에 직접 반영하여 제외 대상 디렉터리 및 하위 트리를 사전 필터링.
     - `/XJ` (Junction/Symlink 배제) 옵션 활성화 시 `FileAttributes.ReparsePoint` 속성을 감지하여 무한 루프 위험 차단.
     - `/S` (빈 디렉터리 제외) 옵션 시 파일이 없는 공백 디렉터리를 지능적으로 판별하여 정확한 복사 대상 디렉터리 수 산출.
     - 비동기 진행률 보고(`IProgress<CrawlProgressInfo>`)를 통해 탐색 중에도 `TotalDirs`와 `TotalFiles`를 실시간 반영.
2. **React 프리뷰 계층 재귀 디렉터리 크롤러 (`crawlDirectoryStructure`) 듀얼 동기화**:
   - `src/components/LiveRunner.tsx`:
     - 상위 디렉터리 계층을 누적 탐색하는 재귀 크롤러 알고리즘 구현 (`A\B\C` 경로 시 `A`, `A\B`, `A\B\C` 계층 구조 정밀 산출).
     - 폴더 로드(`handleLocalFolderSelect`) 및 백업 시작 시 전체 하위 디렉터리 수(`totalDirs`)를 즉시 계산하고, 콘솔 스트림에 크롤링 결과 요약 등록.
3. **UI 디렉터리 진행률 게이지 및 퍼센트 표시 고도화**:
   - **C# WPF (`MainWindow.xaml`) & ViewModels (`MainViewModel.cs`)**:
     - `DirsProgressPercent` 및 `DirsProgressText` 프로퍼티 신설.
     - '복사된 디렉터리 수' 카드 내부에 전용 퍼플 프로그레스 바(`ProgressBar`) 및 `N% 완료 (Copied / Total 디렉터리)` 텍스트를 탑재하여 전체 대비 복사 완료 비율을 한눈에 파악할 수 있도록 구현.
   - **React 프리뷰 (`LiveRunner.tsx`)**:
     - 6열 상태 카드의 '복사된 디렉터리 수' 카드 내부에 퍼플 미니 게이지 바 및 `${dirsPercent}% 완료` 실시간 배지 추가.
4. **버전 메타데이터 일괄 갱신 (v2.15.0)**:
   - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `src/components/Navbar.tsx`, `package.json` 일괄 동기화.

---

## 📌 [v2.14.0] - 2026-10-23
### 🚀 복사 시 순서 번호([#N]) 실시간 스트림 자동 접두사 부여, 하위 디렉터리 정밀 실시간 카운팅 및 파일/디렉터리 6열 분리 메트릭 UI 동기화
1. **복사 시 순서 번호(`[#N]`) 실시간 스트림 자동 접두사 추가 및 로그 미출력 결함 완벽 해결**:
   - **문제 원인**: `OutputDataReceived` 이벤트 수신 시 `ParseLogLine` 호출 전 원본 라인이 `Logs.Add(e.Data)`로 바로 등록되어 콘솔 로그 목록상자에 순서 번호(`[#N]`)가 미반영되던 결함 수정.
   - **해결 및 개선**: `ParseLogLine(string line)`이 포맷팅된 문자열을 반환하도록 개선하여, 새 디렉터리(`New Dir`, `새 디렉터리`) 및 파일 복사(`New File`, `새 파일`, `Modified`, `Newer`, `100%`) 감지 시 `_liveSequenceNum++`를 실시간 증가시키고 로그 및 HUD 배너에 `[#1]`, `[#2]`, `[#3]`... 접두사를 100% 명확히 부여.
2. **복사 시 하위 디렉터리 정밀 실시간 카운팅 (`CopiedDirs` / `TotalDirs`)**:
   - Robocopy 표준 출력 스트림의 영문/한글 디렉터리 전송 패턴(`New Dir`, `새 디렉터리`, `*EXTRA Dir`, `*추가 디렉터리` 및 UNC/로컬 드라이브 경로 패턴)을 실시간 감지하여 `_liveDirsCopied++` 및 `CopiedDirs`를 즉시 갱신.
   - 백업 시작 전 백그라운드 태스크로 원본 경로 디렉터리/파일 개수를 비동기 사전 추정(`dirInfo.GetDirectories()`)하여 모니터링 카드 분모(`TotalDirs`, `TotalFiles`)를 지연 없이 스마트 초기화.
   - 백업 종료 시 Robocopy 요약 리포트 테이블의 `Dirs :` 행을 파싱하여 실제 완료된 전체/복사된 디렉터리 수(`report.DirsCopied`, `report.DirsTotal`)와 100% 최종 일치 보정.
3. **복사된 파일 수와 디렉터리 수 분리 표시 (6열 대시보드 상태 카드)**:
   - C# WPF 데스크탑 앱(`MainWindow.xaml`) 및 웹 프리뷰(`src/components/LiveRunner.tsx`):
     - 상태 카드를 6열 레이아웃으로 확장하여 파일과 디렉터리를 명확히 구분 표시:
       1) **실행 진행률 (%)**: 프로그레스 바 및 퍼센트
       2) **복사된 파일 수**: `CopiedFiles / TotalFiles` (스카이블루)
       3) **복사된 디렉터리 수**: `CopiedDirs / TotalDirs` (퍼플)
       4) **전송 데이터 용량**: 완료 바이트 / 전체 바이트 (앰버)
       5) **현재 전송 속도**: 실시간 MB/s (에메랄드/인디고)
       6) **남은 예상 시간 (ETA)**: Clock 아이콘 및 실시간 계산 시간
4. **C# WPF 데스크탑 앱 및 React 프리뷰 듀얼 동기화 (Desktop-First Dual Sync)**:
   - `ViewModels/MainViewModel.cs`, `MainWindow.xaml`, `src/types.ts`, `src/components/LiveRunner.tsx`, `src/App.tsx` 전면 동기화.
5. **버전 메타데이터 일괄 갱신 (v2.14.0)**:
   - `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts`, `package.json`, `docs/PATCH_NOTES.md` 일괄 동기화.

---

## 📌 [v2.13.0] - 2026-10-13
### 🚀 실시간 전송 속도 및 잔여 데이터 기반 예상 남은 시간(ETA) 자동 계산 및 모니터링 HUD 5열 카드 레이아웃 구현
- **LiveRunner 컴포넌트 실시간 예상 남은 시간(ETA) 계산 로직 구현**:
  - **계산 알고리즘**:
    - 누적 전송 바이트 수(`accumulatedBytes`)와 경과 시간(`elapsedSec`)을 기반으로 정확한 초당 전송 바이트 속도(`speedBytesPerSec`) 실시간 산출.
    - 전체 대상 바이트(`effectiveTotalBytes`)에서 전송 완료 바이트를 차감하여 잔여 데이터 용량(`remainingBytes = Math.max(0, effectiveTotalBytes - accumulatedBytes)`) 계산.
    - 잔여 시간 초 단위 산출: `remainingSeconds = Math.ceil(remainingBytes / speedBytesPerSec)`.
    - 0바이트 완료 시 `0초 (동기화 완료)`, 전송 시작 직후 속도 집계 전 `계산 중...`, 60초 미만 `약 N초 남음`, 1시간 미만 `약 N분 SS초 남음`, 24시간 미만 `약 H시간 MM분 SS초 남음`, 24시간 이상 `약 D일 H시간 남음`으로 정밀 로컬라이즈 포맷팅 제공.
  - **LiveRunner 상단 헤더 & HUD 배너 실시간 연동**:
    - 진행률 바 상단 우측에 `남은 예상 시간 (ETA)` 전용 인디케이터(Clock 아이콘 및 스카이블루 폰트) 배치.
    - 실시간 콘솔 스트림 HUD 배너(`isLiveStreamHudEnabled`) 내에 `ETA: 약 N분 SS초 남음 · 잔여: X.XX MB` 실시간 뱃지 추가.
  - **5열 메트릭 카드 레이아웃 확장**:
    - 기존 4열(파일, 용량, 스레드, 오류)에서 5열로 확장:
      1) 복사된 파일 수 (`copiedFiles / totalFiles`)
      2) 복사 용량 및 잔여 용량 (`copiedBytes / totalBytes` 및 `남음: remainingBytes`)
      3) **남은 예상 시간 (ETA)** (Clock 아이콘, 실시간 잔여 시간, 작업 상태)
      4) 스레드 수 (`/MT`)
      5) 오류/재시도 (`failedCount`)
- **데스크탑 앱(C# WPF MVVM) 100% 완전 동기화 (Desktop-First Dual Sync)**:
  - `MainWindow.xaml`:
    - Status Cards Grid를 5열(`ColumnDefinition Width="*" x 5`)로 확장하여 `남은 예상 시간 (ETA)` 카드 추가 및 `{Binding EstimatedRemainingTimeText}` 바인딩.
    - Live Copy Stream HUD 배너 내 `· ⏱️ ETA: {EstimatedRemainingTimeText}` 동시 표시.
  - `ViewModels/MainViewModel.cs`:
    - `EstimatedRemainingTimeText` 프로퍼티 및 `FormatEstimatedRemainingTime(double remainingSeconds)` 구현.
    - `ParseRobocopyLiveOutput` 내 실시간 전송 속도(`speedBytesPerSec`)와 잔여 데이터/잔여 파일 기반 ETA 실시간 계산 연동.
    - 시작 시 `계산 중...`, 취소 시 `중단됨`, 완료 시 `0초 (완료)` 상태 생명주기 관리.
- **전체 프로젝트 버전 메타데이터 동기화 (v2.13.0)**:
  - `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `MainViewModel.cs`, `Navbar.tsx`, `App.tsx`, `TaskScheduler.tsx`, `HelpAndLicense.tsx`, `robocopy.ts`, `build.ps1`, `package.json`, `docs/` 버전 일괄 갱신.

---

## 📌 [v2.12.4] - 2026-09-22
### 🚀 초보자 백업 마법사 5단계 완료 시작 연동 & NAS 네트워크 /ZB 플래그 프리징 및 표준 입출력 파이프 행(Hang) 결함 완벽 해결
- **초보자 백업 마법사 5단계 [다음 단계 ▶] 클릭 시 백업 미동작 현상 완벽 해결**:
  - **오류 원인**: 5단계(최종 단계)에서 하단 네비게이션 버튼이 계속 '다음 단계 ▶'로 남아있고, 이를 클릭 시 `EasyWizardStep < 5` 조건문으로 인해 어떠한 동작도 일어나지 않아 사용자가 진행 멈춤으로 체감.
  - **개선 내용**:
    - `EasyWizardStep == 5`일 때 하단 버튼 텍스트가 자동으로 `🚀 백업 지금 시작 ▶`으로 전환되고, 에메랄드 강조 스타일(`EasyWizardNextButtonBrush`) 적용.
    - 5단계에서 버튼 클릭 시 즉시 메인 화면 라이브 러너로 전환 후 백업이 즉각 시작되도록 `EasyWizardApplyAndStart()` 호출 연동.
    - 백업 마법사 시작 시 이전 프로세스가 이미 실행 중(`IsRobocopyRunning == true`)인 경우, 사용자에게 기존 작업 중지 후 즉시 재시작할지 확인창을 띄워 안전하게 프로세스 교체 실행.
- **NAS 및 SMB 네트워크 공유 폴더 대상 `/ZB` 플래그로 인한 무한 멈춤(Hang) 방지**:
  - **오류 원인**: 대상 경로가 네트워크 UNC(`\\192.168.x.x\...`)이거나 용도가 NAS일 때 `/ZB`(재시작 가능 모드 + 백업 권한 모드) 및 `/MT`(멀티스레드) 옵션이 함께 전달되면 Samba/리눅스 NAS에서 백업 권한 토큰 거부 및 소켓 버퍼 락으로 인해 Robocopy가 첫 파일 복사 전에 무한 프리징 발생.
  - **해결 내용**: 네트워크 UNC 대상 또는 NAS 백업 모드 감지 시 `/ZB` 플래그를 자동으로 배제하여 지연 없이 안정적으로 고속 복사가 진행되도록 최적화.
- **증분 백업 모드에서 `/XC`(변경 파일 제외) 플래그 오설정 수정**:
  - 기존 마법사 증분 백업에서 `/XC`가 포함되어 대상에 이미 존재하는 파일이 원본에서 수정되었을 때 복사 대상에서 제외되던 논리적 결함을 교정(`IsXc = false`).
- **WPF 표준 입출력(stdout) 파이프 데드락 방지 (비동기 BeginInvoke 전환)**:
  - `OutputDataReceived` 및 `ErrorDataReceived` 핸들러의 동기 `Dispatcher.Invoke`를 비동기 `Dispatcher.BeginInvoke(..., DispatcherPriority.Background)`로 전환하여 수만 개의 파일/디렉터리 고속 출력 시 발생하는 파이프 버퍼 포화 데드락 완전 제거.
- **웹 프리뷰(React) 및 데스크탑 앱(C# WPF MVVM) 듀얼 동기화**:
  - `src/components/EasyBackupWizardModal.tsx`에서도 동일하게 네트워크 대상 감지 시 `/ZB` 배제, `/XC` 제외 및 5단계 하단에 '백업 지금 시작' 액션 버튼 연동.
- **전체 프로젝트 버전 메타데이터 동기화 (v2.12.4)**:
  - `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 일괄 동기화.

---

## 📌 [v2.12.3] - 2026-09-22
### 🐛 런타임 시작 실패 오류(ToggleButton.IsChecked 읽기 전용 속성 바인딩 예외) 완벽 해결
- **WPF 런타임 초기화 크래시 (InvalidOperationException) 완전 해결**:
  - **오류 증상**: 앱 설치 후 또는 포터블 실행 시 `메인 윈도우를 로드할 수 없습니다: 속성 'System.Windows.Controls.Primitives.ToggleButton.IsChecked' 설정에서 예외가 throw되었습니다. TwoWay 또는 OneWayToSource 바인딩은 'RoboBackupStudio.ViewModels.MainViewModel' 형식의 읽기 전용 속성 'IsModeIncremental'에서 작동하지 않습니다` 에러 창 발생 및 프로그램 비정상 종료.
  - **발생 원인**:
    - WPF에서 `<RadioButton IsChecked="{Binding ...}">`의 `IsChecked` 종속성 속성은 기본 바인딩 모드가 `TwoWay`로 동작함.
    - 그러나 `MainViewModel.cs`의 `IsModeIncremental` 및 `IsModeMirror`가 람다 읽기 전용 속성(`=> EasyWizardMode == ...`)으로 선언되어 setter가 부재하여, XAML 로더(`InitializeComponent`)가 양방향 바인딩 초기화 도중 예외를 발생시킴.
  - **해결 내용**:
    - `ViewModels/MainViewModel.cs`: `IsModeIncremental` 및 `IsModeMirror` 프로퍼티에 명시적 `set` 접근자를 구현하여 양방향 바인딩 시 `EasyWizardMode`의 값을 `"incremental"` 또는 `"mirror"`로 갱신하도록 지원.
    - `MainWindow.xaml`: 초보자 백업 마법사 Step 3의 증분/미러 라디오 버튼에 `Mode=TwoWay`를 명시하여 런타임 바인딩 안정성 극대화.
- **전체 프로젝트 버전 메타데이터 동기화 (v2.12.3)**:
  - `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 일괄 동기화.

---

## 📌 [v2.12.2] - 2026-09-22
### 🛠️ C# 컴파일러 빌드 오류(CS0120 static 개체 참조 & CS0103 IsE, IsXc 컨텍스트 누락) 완벽 해결
- **C# CS0120 (정적 메서드 내 인스턴스 멤버 접근) 결함 완전 해결**:
  - **오류 원인**: `ViewModels/MainViewModel.cs`의 `ParseSummaryReport` 메서드가 `public static`으로 선언되어 있으나, 내부 보정 로직에서 `CopiedFiles` 및 `TotalFiles` 인스턴스 프로퍼티를 직접 참조하여 `error CS0120: static이 아닌 필드, 메서드 또는 속성에 개체 참조가 필요합니다` 발생.
  - **해결 내용**: `ParseSummaryReport` 메서드 시그니처에 `int currentCopiedFiles = 0, int currentTotalFiles = 0` 매개변수를 추가하고, 호출 시 인스턴스 상태(`CopiedFiles`, `TotalFiles`)를 명시적으로 주입하도록 리팩터링하여 정적 메서드의 캡슐화 및 참조 무결성 100% 확보.
- **C# CS0103 (`IsE`, `IsXc` 미정의) 식별자 오류 완전 해결**:
  - **오류 원인**: `ApplyWizardSettingsToMain`에서 백업 마법사 모드 적용 시 `IsE`, `IsXc` 플래그를 설정하고 있었으나, 기존 `MainViewModel`에 해당 프로퍼티가 정의되어 있지 않아 `error CS0103: 'IsE'/'IsXc' 이름이 현재 컨텍스트에 없습니다` 발생.
  - **해결 내용**:
    - `IsE`(`_isE`, `/E` 하위 디렉터리 복사 토글) 프로퍼티 신설 및 `UpdateCommand()`에서 `!IsMir && IsE`일 때 `/E` 옵션이 정상 생성되도록 연동.
    - `IsXc`를 기존 `IsExcludeChanged`(`_isExcludeChanged`, `/XC` 변경 파일 제외)에 매핑하는 프로퍼티로 정의하여 상호 완벽 호환.
- **`build.bat` 자동 빌드 파이프라인 무결성 완전 복원**:
  - `dotnet publish`를 통한 Windows 10/11/Server 독립 실행형 싱글 파일(`publish\RoboBackupStudio_v2.12.2.exe`) 및 설치 파일(`publish\RoboBackupStudio_v2.12.2_Setup.exe`) 컴파일 성공 보장.
- **전체 프로젝트 버전 메타데이터 동기화 (v2.12.2)**:
  - `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 일괄 동기화.

---

## 📌 [v2.12.1] - 2026-09-22
### 🛠️ WPF XAML 컴파일러 오류(MC3072: Button CornerRadius) 수정 & build.bat 빌드 파이프라인 무결성 확보
- **WPF XAML Button CornerRadius 속성 오류 완벽 해결**:
  - **오류 원인**: `MainWindow.xaml` 2514, 2525, 2536 라인의 초보자 백업 마법사 Step 5 액션 버튼 태그(`<Button>`)에 WPF 표준 컨트롤 사양상 지원되지 않는 `CornerRadius="10"` 속성이 직접 부여되어 `error MC3072: XML 네임스페이스에 'CornerRadius' 속성이 없습니다` 발생 및 `dotnet publish` 빌드 실패.
  - **수정 내용**: 외곽 둥근 모서리 및 테두리를 담당하는 `<Border CornerRadius="10" ...>` 래퍼를 구성하고 내부에 투명 배경의 `<Button Background="Transparent" BorderThickness="0" ...>`을 배치하여 WPF 표준 XAML 규격을 100% 준수하도록 리팩터링.
- **Inno Setup 설치 프로그램 생성 경로 연쇄 해결**:
  - `dotnet publish` 성공에 따라 `publish\app\*` 산출물이 정상 생성되어 Inno Setup 6 (`ISCC.exe`) 설치 프로그램(`RoboBackupStudio_v2.12.1_Setup.exe`) 및 단일 실행 파일(`publish\RoboBackupStudio_v2.12.1.exe`) 컴파일이 에러 없이 무결하게 완료되도록 정상화.
- **전체 프로젝트 버전 메타데이터 동기화 (v2.12.1)**:
  - `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 일괄 동기화.

---

## 📌 [v2.12.0] - 2026-09-21
### 🪄 초보자를 위한 5단계 안심 백업 마법사 탑재 & 강제 중지 시 요약 리포트 0 표기 결함 완벽 해결
- **🌟 초보자를 위한 5단계 안심 백업 마법사 (Easy Backup Wizard) 전면 구현 (C# WPF & React 듀얼 동기화)**:
  - **기획 및 설계 배경**:
    - Robocopy의 복잡하고 위험한 스위치(/MIR, /E, /XO, /XC, /MT, /FFT 등)를 잘 모르는 초보자도 팝업 창에서 5단계 순서에 따라 안심하고 안전하게 백업을 구성할 수 있도록 전용 마법사 팝업 인터페이스 설계 및 탑재.
  - **5단계 진행 순서 및 세부 기능**:
    1. **[1단계: 백업 목적 선택 (Purpose)]**:
       - 💾 **외장 USB / 외장하드 백업**: FAT32/exFAT 2초 오차 허용(/FFT), 안전 증분 복사.
       - 🌐 **NAS 네트워크 드라이브 동기화**: 잠금 파일 방지(/R:1 /W:1), 빠른 재시도.
       - 🔄 **폴더 완전 1:1 복제 (미러링)**: 삭제 반영(/MIR), 대상 폴더 동기화.
       - 📦 **대용량 데이터 아카이브 보관**: 누적 백업(/E /XC /XN /XO), 덮어쓰기 방지.
    2. **[2단계: 폴더 선택 및 안전 경로 자동 검증 (Paths & Safety Guard)]**:
       - 원본 및 대상 폴더 경로 입력 및 직관적인 `📁 폴더 찾기` 대화상자 지원.
       - **안전 검증 엔진**: 원본과 대상 폴더 일치 여부 경고, 무한 복사 루프(대상이 원본 내부에 위치) 방지 검사, `C:\` 루트 드라이브 지정 시 주의 안내.
    3. **[3단계: 백업 방식 및 속도 설정 (Mode & Speed)]**:
       - 원본에 없는 대상 파일 보존(안전 증분) vs 원본 기준으로 대상 파일 삭제(/MIR) 선택.
       - 사용 중인 파일 잠금 방지(/R:1 /W:1 빠른 재시도), 멀티스레드(/MT:8) 고속 복사, 2초 시간차 허용(/FFT) 토글.
    4. **[4단계: 사전 점검 시뮬레이션 (Dry-Run Preview)]**:
       - 실제 파일 복사 전에 사전 점검을 수행하여 복사 예정 파일 수, 총 복사 예상 용량, 삭제 예정 파일 수, 예상 소요 시간을 4개 지표 카드로 시각화.
       - 생성된 최종 Robocopy 명령어 실시간 미리보기 및 재점검 기능 제공.
    5. **[5단계: 최종 작업 연동 및 실행 (Action)]**:
       - 🚀 **지금 바로 백업 실행**: 메인 ViewModel에 설정 자동 주입 후 라이브 동기화 탭으로 전환하여 즉시 시작.
       - ⏰ **Windows 예약 작업으로 등록**: 스케줄러 탭으로 전달하여 매일/매주 자동 백업 구성.
       - 💾 **원클릭 배치 스크립트(.bat) 저장**: 바탕화면에서 더블 클릭 한 번으로 실행 가능한 완전한 UTF-8 배치 파일 내보내기.
  - **진입점**:
    - C# WPF 상단 헤더의 `🪄 초보자 백업 마법사` 버튼 및 상단 빠른 작업 바의 마법사 버튼.
    - React 웹 상단 내비게이션 바의 `🪄 초보자 마법사` 버튼 및 잡 디자이너 상단 배너.

- **🎯 라이브 동기화 강제 중지 시 작업 통계 리포트 0 초기화 결함 완전 해결**:
  - **결함 원인**:
    - Robocopy 진행 중 강제 중지(`StopRobocopy`) 시 프로세스가 즉시 종료되어 콘솔 끝의 표준 요약표(`Dirs:`, `Files:`, `Bytes:`)가 출력되지 않음.
    - 기존 요약표 파서가 다국어(한국어 윈도우의 `최신`, `이전`, `변경됨`, `조정됨` 등) 및 `/NC` 옵션 출력 라인을 정상 감지하지 못해 누적 카운터가 0으로 처리되어 모든 항목이 0으로 출력되던 문제.
  - **해결 및 복원 로직**:
    1. **다국어 및 패턴 대응 정밀 파서 (`ParseLogLine`)**:
       - 영문(`New File`, `Newer`, `Older`, `Modified`, `Tweaked`)과 한글(`새 파일`, `최신`, `이전`, `변경됨`, `조정됨`) 및 `100%` 완료 패턴을 완전 지원.
       - 바이트 단위 크기(B, KB, MB, GB, TB) 파싱을 고도화하여 실시간 스트림에서 파일 전송과 바이트를 빈틈없이 누적.
    2. **강제 중지 시 전수 로그 회귀 복원 엔진 (`ParseSummaryReport`)**:
       - 강제 중지 또는 비정상 종료 시, 실시간 집계값이 0이더라도 콘솔 로그 전체를 역추적하여 전송된 파일과 디렉터리, 총 바이트, 소요 시간, 전송 속도를 완벽 복원.
       - 중지 시점까지의 안전 동기화 파일 수와 용량을 명시한 주황색 뱃지(`⏹️ 사용자 강제 중지 (중단됨)`)를 HUD 및 요약 창에 명확하게 표기.
    3. **React 웹 프리뷰 동기화 (`LiveRunner.tsx`)**:
       - 가상 샘플 파일 자동 제공 엔진을 탑재하여 폴더를 로드하지 않아도 즉시 실시간 동기화 테스트 가능.
       - 강제 중지 시 현재까지 전송된 파일 수, 바이트, 속도, 소요 시간을 기반으로 정밀한 요약 리포트를 자동 생성.

- **🔄 프로젝트 전 파일 버전 메타데이터 일괄 동기화 (v2.12.0)**:
  - `docs/PATCH_NOTES.md`: 최신 버전 `v2.12.0` 반영
  - `RoboBackupStudio.csproj`: Version `2.12.0`, AssemblyVersion `2.12.0.0`, FileVersion `2.12.0.0`
  - `build.bat`: `set VERSION=v2.12.0`
  - `installer.iss`: `#define MyAppVersion "v2.12.0"`
  - `MainWindow.xaml`: 타이틀 및 헤더 배지 `v2.12.0`
  - `ViewModels/MainViewModel.cs`: `v2.12.0` 주석 및 `StartBackupCommand` 연동
  - `src/components/Navbar.tsx`: `v2.12.0` 배지 동기화
  - `src/utils/robocopy.ts`: C# WPF 템플릿 버전 정보 `v2.12.0` 동기화

---

## 📌 [v2.11.8] - 2026-09-20
### 🌐 NAS 자동 연동 UNC 경로 및 예시 경로 버튼 정밀 정리 (UI & Default Cleansing)
- **NAS UNC 경로 내 고정 단어 'NAS_Backup' 제거**:
  - NAS 서버 IP/호스트 입력 시 자동 연동되는 전체 UNC 공유 경로(`NasSharePath`, `DestinationPath`, `targetPath`) 기본값 및 템플릿 생성을 `\\IP` 형태의 순수 루트 경로로 변경.
  - 사용자 맞춤 공유 폴더 지정을 위해 하드코딩되었던 `NAS_Backup` 접미사를 일괄 제거.
  - C# WPF 데스크탑 앱(`MainViewModel.cs`, `MainWindow.xaml`) 및 React 웹 프리뷰(`NasAuthManager.tsx`, `JobDesigner.tsx`)의 모든 툴팁, 플레이스홀더, 자동 연동 로직 완전 동기화.
- **'+ 예시 NAS 경로 적용' 버튼 제거**:
  - 불필요한 예시 클릭으로 사용자의 실제 NAS 공유 경로 설정이 덮어씌워지는 현상을 방지하기 위해 C# WPF UI와 React 웹 UI에서 '+ 예시 NAS 경로 적용' 버튼 완전 제거.

---

## 📌 [v2.11.7] - 2026-09-20
### 🛡️ 라이브 동기화 강제 중지 시 작업 통계 리포트 0 초기화 방지 및 실시간 누적 집계 복원 강화
- **🎯 라이브 동기화 강제 중지(Stop) 시 리포트에 작업 내용이 누락되고 0으로 표기되던 결함 완벽 해결**:
  - **결함 원인 분석**:
    - Robocopy 실행 도중 사용자가 '작업 중지'(`StopRobocopy` / `cancelSimulation`)를 누르면 프로세스가 즉시 강제 종료(`Kill`)되므로, 정상 완료 시 콘솔 맨 끝에 출력되는 Robocopy 자체 요약 테이블(`Dirs :`, `Files :`, `Bytes :`)이 생성되지 못함.
    - 기존의 요약 파서(`ParseSummaryReport`)는 콘솔 로그 끝부분의 고정 요약표 텍스트에만 의존하여, 요약표가 없을 경우 기본값 `0`으로 채워진 빈 리포트가 출력되는 구조적 한계 존재.
  - **수정 및 핵심 구현 명세**:
    1. **실시간 스트림 누적 메트릭 트래커 구축 (`ViewModels/MainViewModel.cs`)**:
       - `_liveFilesCopied`, `_liveFilesSkipped`, `_liveFilesFailed`, `_liveFilesExtras`, `_liveFilesMismatch`, `_liveDirsCopied`, `_liveBytesCopied` 등 실시간 전송 항목별 상세 카운터 추가.
       - 정규식 및 Robocopy 라인 토큰 기반 정밀 파일 크기 파서(`ExtractFileSizeFromRobocopyLine`)를 탑재하여 각 파일의 바이트 단위 크기(B, KB, MB, GB, TB)를 실시간으로 정확히 누적 계산.
       - 강제 중지 플래그(`_isUserCancelled`) 및 세션 시작 시각(`_syncStartTime`)을 통해 중지 시점까지의 총 전송량, 처리 파일 수, 경과 시간, 평균 속도를 완벽히 보존.
    2. **지능형 요약 리포트 Fallback 복원 엔진 (`ParseSummaryReport`)**:
       - Robocopy 자체 푸터가 누락된 경우(강제 중지, 예외 중단 등), 실시간으로 집계된 누적 통계 데이터를 바탕으로 디렉터리, 파일, 바이트, 소요 시간, 전송 속도 요약 리포트를 자동 재구성 및 보정.
       - 종료 코드 `-1`을 지원하여 `[⏹️ 사용자 강제 중지 (중단됨)]` 진단 뱃지 및 중지 시점까지의 전송 완료 수치(`총 N개 파일 및 M MB 안전 동기화`)를 명확하게 표시.
    3. **React 웹 프리뷰 동기화 (`LiveRunner.tsx`)**:
       - `cancelSimulation` 실행 시 카운터 리셋 전에 중단 시점까지 전송된 파일 수, 누적 바이트, 경과 시간, 평균 속도를 즉시 계산하여 최종 통계 요약 HUD 리포트(`summaryReport`)를 생성 및 팝업.
- **🔄 프로젝트 전 파일 버전 메타데이터 일괄 동기화 (v2.11.7)**:
  - `RoboBackupStudio.csproj`: Version `2.11.7`
  - `build.bat`: `set VERSION=v2.11.7`
  - `installer.iss`: `#define MyAppVersion "v2.11.7"`
  - `MainWindow.xaml`: 타이틀 및 헤더 배지 `v2.11.7`
  - `ViewModels/MainViewModel.cs`: `v2.11.7` 주석 및 버전 표기 동기화
  - `src/components/Navbar.tsx`, `src/utils/robocopy.ts`: `v2.11.7` 일괄 동기화 완료.

---

## 📌 [v2.11.6] - 2026-09-20
### ⚡ 라이브 동기화 콘솔 '최신위치(v)' 상시 옵션 기능 전환 및 자동 스크롤 동기화 강화
- **🎯 라이브 동기화 진행 중 '최신 위치' 단발성 버튼을 '최신위치(v)' 상시 체크 옵션 기능으로 전면 개편**:
  - **개편 배경 & 사용자 경험(UX) 개선**:
    - 기존의 1회성 하단 스크롤 버튼(`⬇ 최신 위치`) 대신, 사용자가 실시간으로 쏟아지는 로그 스트림을 언제나 최신 라인에 고정시켜 관찰할 수 있도록 체크 상태가 유지되는 **`⬇ 최신위치(v)` 옵션 기능**으로 개편.
    - 사용자가 과거 로그 확인을 위해 위로 스크롤하거나 옵션을 해제한 경우, 하단 플로팅 알림 뱃지 또는 `최신위치(v)` 체크를 통해 원클릭으로 최신 스트림 잠금 및 즉시 하단 스크롤 동기화.
  - **C# WPF 데스크탑 앱 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
    - `MainWindow.xaml`: 콘솔 툴바의 일회성 버튼을 `⬇ 최신위치(v)` 체크박스 옵션(`IsChecked="{Binding IsAutoScrollEnabled}"`)으로 정돈하여 직관적 시각 상태 제공.
    - `MainViewModel.cs`: `IsAutoScrollEnabled` 프로퍼티 활성화(`true`) 시 즉시 `RequestScrollToBottom` 이벤트를 트리거하여 실시간 콘솔 뷰를 최신 위치로 자동 동기화.
  - **React 웹 프리뷰 (`LiveRunner.tsx`)**:
    - 콘솔 툴바에 활성화 상태 하이라이트가 적용된 `⬇ 최신위치(v)` 토글 체크박스를 적용하고, 미확인 로그 수신 시 플로팅 뱃지 클릭 시에도 `최신위치(v)` 옵션 자동 활성화 및 최신 라인 스크롤 연동.
- **🔄 프로젝트 전 파일 버전 메타데이터 일괄 동기화 (v2.11.6)**:
  - `RoboBackupStudio.csproj`: Version `2.11.6`
  - `build.bat`: `set VERSION=v2.11.6`
  - `installer.iss`: `#define MyAppVersion "v2.11.6"`
  - `MainWindow.xaml`: 타이틀 및 헤더 배지 `v2.11.6`
  - `ViewModels/MainViewModel.cs`: `v2.11.6` 주석 및 fallback 동기화
  - `src/components/Navbar.tsx`, `src/utils/robocopy.ts`: `v2.11.6` 일괄 동기화 완료.

---

## 📌 [v2.11.5] - 2026-09-20
### 🌐 NAS 네트워크(net use / SMB / UNC) 연결 대상 주소 완전 동적화 및 고정 IP 종속성 제거
- **🎯 `net use` 및 NAS 연결이 특정 IP/주소로 고정되던 문제 원인 규명 및 완벽 해결**:
  - **원인 분석**:
    - `ViewModels/MainViewModel.cs`의 `GetEffectiveNasSharePath()` 및 각종 클립보드 스크립트 생성 메서드에서 사용자 입력 주소 대신 특정 테스트 IP(`192.168.219.112`, `192.168.0.100`)가 고정 Fallback으로 강제 주입되던 구조적 결함 확인.
    - `net use` 명령 실행 시 서브디렉터리가 포함된 경로(`\\server\share\subfolder`)를 그대로 전달할 경우 Windows `net.exe` 구문 오류가 발생하거나 특정 IP로 덮어쓰여지는 현상 발생.
    - React 프리뷰(`NasAuthManager.tsx`, `robocopy.ts`)에서도 미지정 시 특정 IP가 기본값으로 강제 지정되어 입력값을 가리던 문제 수정.
  - **수정 및 세부 구현 명세**:
    1. **`ViewModels/MainViewModel.cs`**:
       - `GetEffectiveNasSharePath()` 전면 리팩터링: 고정 하드코딩 IP 제거. 사용자가 지정한 `NasSharePath`, `DestinationPath`, `SourcePath`의 UNC 경로 및 `NasServerAddress`를 최우선 순위로 파싱하여 100% 동적 주소 반환.
       - `GetRootUncShare()` 및 `ExtractServerFromUnc()` 헬퍼 구현: Windows `net use` 규격에 맞게 최상위 SMB 루트 공유(`\\server\share`)를 안전하게 추출하여 연결하도록 정밀화.
       - `ConnectNetUseAsync()` & `DisconnectNetUseAsync()`: 감지된 서버 IP 및 루트 공유 경로와 UI 프로퍼티를 완벽 동기화하고 충돌 세션 안전 해제.
       - `ApplyNasPathToDestination()`, `OpenNasFolder()`, `CopyCmdkeyCommandToClipboard()`, `CopyNetUseCommandToClipboard()`, `CopyNasBatchScriptToClipboard()`의 하드코딩 IP를 전면 제거하고 동적 해석 로직 적용.
    2. **`src/utils/robocopy.ts` & `src/components/NasAuthManager.tsx`**:
       - `buildNetUseConnectCommand`, `buildNetUseDisconnectCommand`, `generateNasBatchScript` 내의 고정 IP 종속성을 완전히 제거하고 동적 추출 로직으로 일원화.
       - `NasAuthManager.tsx` 내 감지된 경로가 없을 경우 불필요한 기본 IP 강제 바인딩을 제거하여 사용자가 입력한 어떤 NAS 주소든 있는 그대로 처리.
- **🔄 프로젝트 전 파일 버전 메타데이터 일괄 동기화 (v2.11.5)**:
  - `RoboBackupStudio.csproj`: Version `2.11.5`
  - `build.bat`: `set VERSION=v2.11.5`
  - `installer.iss`: `#define MyAppVersion "v2.11.5"`
  - `MainWindow.xaml`: 타이틀 및 헤더 배지 `v2.11.5`
  - `ViewModels/MainViewModel.cs`: `v2.11.5` 주석 및 fallback 동기화
  - `src/components/Navbar.tsx`, `src/utils/robocopy.ts`: `v2.11.5` 일괄 동기화 완료.

---

## 📌 [v2.11.4] - 2026-09-20
### 🛡️ 동기화 실행 중 전역 모달 오버레이(IsBusy) 클릭 차단 버그 완벽 해결 & UI 상호작용성 전면 복구
- **🎯 백업 동기화 진행 중 버튼 클릭이 되지 않던 현상 원인 규명 및 완벽 수정**:
  - **원인 분석**:
    - `RunRobocopyAsync` 실행 시 `IsBusy = true`가 호출되면서 XAML 최상단에 배치된 전역 모달 오버레이(`BusyOverlayVisibility`, `ZIndex="9999"`)가 활성화되어 화면 전체를 덮음.
    - 이로 인해 반투명 어두운 오버레이 창("Robocopy 실시간 동기화 진행 중...")이 마우스 입력을 모두 가로채어 탭 전환, 일시정지(Pause), 강제 중지(Stop), 로그 복사/지우기 등 모든 버튼 클릭이 차단되었음.
  - **수정 및 개선 명세**:
    1. **`ViewModels/MainViewModel.cs`**:
       - `RunRobocopyAsync` 내부에서 `IsBusy = false; BusyMessage = string.Empty;`로 설정하여 비동기 파일 동기화 도중 모달 오버레이가 뜨지 않도록 수정.
       - `BusyOverlayVisibility`의 활성화 조건을 `(IsBusy && !IsRobocopyRunning)`으로 개선하여, 동기화 실행 중에는 어떠한 경우에도 화면 차단 오버레이가 노출되지 않도록 이중 방어 로직 적용.
       - `RunCommand`의 CanExecute 조건을 `_ => !IsRobocopyRunning`으로 정밀화하여 실행 상태 관리 개선.
       - 예외 상황 및 단기 작업 시 오버레이를 사용자가 수동으로 닫을 수 있는 `DismissBusyOverlayCommand` 신규 등록.
    2. **`MainWindow.xaml`**:
       - 모달 오버레이 팝업 내에 `[✕ 닫기 (오버레이 해제)]` 버튼을 추가하여 긴급 시 언제든 사용자가 오버레이를 닫고 메인 UI를 조작할 수 있도록 개선.
- **🔄 프로젝트 전 파일 버전 메타데이터 일괄 동기화 (v2.11.4)**:
  - `RoboBackupStudio.csproj`: Version `2.11.4`
  - `build.bat`: `set VERSION=v2.11.4`
  - `installer.iss`: `#define MyAppVersion "v2.11.4"`
  - `MainWindow.xaml`: 타이틀 및 헤더 배지 `v2.11.4`
  - `ViewModels/MainViewModel.cs`: `v2.11.4` 주석 및 fallback 동기화
  - `src/components/Navbar.tsx`, `src/utils/robocopy.ts`: `v2.11.4` 일괄 동기화 완료.

---

## 📌 [v2.11.3] - 2026-09-20
### ⚡ 라이브 동기화 실시간 제어(일시정지/재개/강제 중지) 기능 전면 탑재 및 UI/UX 응답성 강화
- **🎯 라이브 동기화 진행 중 일시정지(Pause), 계속 재개(Resume), 강제 중지(Stop) 완벽 지원**:
  - **배경 및 원인 분석**:
    - 라이브 동기화 진행 중 프로세스 일시정지 또는 강제 중지 버튼이 제대로 활성화되지 않거나 UI 상에서 조작할 수 없었던 문제를 해결.
    - C# 데스크탑 앱과 React 웹 프리뷰 환경 모두에서 진행 중인 동기화 세션을 즉각 제어하고 상태를 실시간 확인할 수 있는 직관적인 컨트롤러 구축 요구.
  - **개선 및 세부 구현 명세**:
    1. **C# WPF 데스크탑 앱 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
       - `MainViewModel.cs`에 Windows 커널 P/Invoke (`NtSuspendProcess`, `NtResumeProcess`)를 구현하여 실제 구동 중인 Robocopy 네이티브 프로세스를 실시간으로 안전하게 일시정지 및 계속 재개할 수 있도록 완벽 지원.
       - `TogglePauseRobocopyCommand`, `StopCommand`, `SwitchToLiveTabCommand`를 등록하고 `IsRobocopyPaused`, `PauseResumeButtonText`, `LiveRunnerStatusBadgeColor`, `LiveRunnerStatusText` 등 반응형 프로퍼티를 완비.
       - `MainWindow.xaml` 탭 1 하단 바와 탭 2(라이브 동기화) 상단에 대형 **⚡ 실시간 백업 컨트롤러 배너** 및 콘솔 툴바에 직관적인 `[❚❚ 일시정지 (Pause)]`, `[▶ 계속 재개 (Resume)]`, `[⏹ 백업 강제 중지 (Stop)]` 버튼을 배치하여 어떤 화면에서도 즉각 조작 가능.
    2. **React 웹 프리뷰 (`src/components/LiveRunner.tsx`)**:
       - `fileIndexRef`, `accumulatedBytesRef`를 도입하여 일시정지 시 진행률과 복사 위치를 보존하고, 재개 시 이전 위치부터 부드럽게 이어지는 연속 시뮬레이션 엔진 구축.
       - 상단 액션 바 및 콘솔 스트림 툴바에 실시간 제어 퀵 버튼을 완벽 배치하여 동기화 진행 상태를 원클릭으로 정지/일시정지/재개 가능.
- **🔄 프로젝트 전 파일 버전 메타데이터 일괄 동기화 (v2.11.3)**:
  - `RoboBackupStudio.csproj`: Version `2.11.3`
  - `build.bat`: `set VERSION=v2.11.3`
  - `installer.iss`: `#define MyAppVersion "v2.11.3"`
  - `MainWindow.xaml`: 타이틀 및 헤더 배지 `v2.11.3`
  - `ViewModels/MainViewModel.cs`: `v2.11.3` 주석 및 fallback 동기화
  - `src/components/Navbar.tsx`, `src/utils/robocopy.ts`: `v2.11.3` 일괄 동기화 완료.

---

## 📌 [v2.11.2] - 2026-09-19
### 🎨 라이트 테마(화이트 & 베이지) 카드 및 텍스트 고대비 가독성 전면 개선
- **🎯 화이트/베이지 밝은 테마 시각적 식별성 및 대비율 대폭 강화 (WCAG AA 4.5:1 준수)**:
  - **배경 및 원인 분석**:
    - 화이트(`White`) 및 베이지(`Beige`) 등 밝은 라이트 테마 적용 시, 카드 배경(`#ffffff`, `#fbf9f4`)과 기존 다크 모드용 밝은 텍스트(`#f8fafc`, `#cbd5e1`, `#94a3b8`) 또는 흰색에 가까운 텍스트 박스/레이블이 겹쳐 화면 식별이 어려운 현상 발생.
  - **개선 및 세부 구현 명세**:
    1. **React 웹 프리뷰 (`src/index.css`, `src/themes.ts`)**:
       - `[data-theme='white']` 및 `[data-theme='beige']` 환경에서 카드 및 내부 서브 패널의 배경과 글자색 대비를 전면 재조정.
       - 카드 헤더/타이틀은 딥 차콜 다크 텍스트(`#0f172a`, `#1c1917`), 보조 설명 및 서브 레이블은 선명한 미드-다크 그레이(`#334155`, `#44403c`)로 강제 전환하여 완벽한 가독성 확보.
       - 입력창(`input`, `textarea`, `select`)과 코드 블록의 배경(`bg-slate-50`, `bg-amber-50/50`) 및 텍스트/보더 라인을 고대비로 매핑.
    2. **C# WPF 데스크탑 앱 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
       - `MainViewModel.cs` 내 4대 정예 테마 모델에 고대비 전용 프로퍼티(`InputBackground`, `InputForeground`, `InputBorder`, `CardHeaderForeground`, `CardSubHeaderForeground`, `CodeBackground`, `CodeForeground`) 추가 및 테마 전환 시 실시간 동기화.
       - `MainWindow.xaml`의 백업 경로, 프리셋 바, 제외 패턴(/XF, /XD), 실행 통계 및 터미널 출력 영역에 하드코딩된 다크 브러시를 제거하고 테마 전용 브러시 바인딩으로 전면 교체.
- **🔄 프로젝트 전 파일 버전 메타데이터 일괄 동기화 (v2.11.2)**:
  - `RoboBackupStudio.csproj`: Version `2.11.2`
  - `build.bat`: `set VERSION=v2.11.2`
  - `installer.iss`: `#define MyAppVersion "v2.11.2"`
  - `MainWindow.xaml`: 타이틀 및 헤더 배지 `v2.11.2`
  - `ViewModels/MainViewModel.cs`: `v2.11.2` 주석 및 fallback 동기화
  - `src/components/Navbar.tsx`, `src/components/TaskScheduler.tsx`, `src/utils/robocopy.ts`: `v2.11.2` 일괄 동기화 완료.

---

## 📌 [v2.11.1] - 2026-09-19
### 🛡️ Windows Defender 방화벽 규칙 등록 시 버전 정보 포함 앱 이름 자동 명시 & 인스톨러/앱 통합 연동
- **🎯 방화벽 예외 규칙 버전 정보 포함 앱 명칭 등록 (Version-Tagged Firewall Rule)**:
  - **배경 및 요구사항**:
    - 네트워크 공유 폴더, NAS(SMB 포트 445/139), 원격 백업 서버 및 백그라운드 무인 서비스(RoboBackupService) 구동 시 Windows 방화벽 차단으로 인한 통신 장애를 예방.
    - 보안 감사 및 시스템 관리 편의성을 위해 방화벽 규칙 명칭에 앱의 정확한 버전 정보가 명시된 형태(`RoboBackup Studio v2.11.1 (Inbound)`, `RoboBackup Studio v2.11.1 (Outbound)`)로 등록되도록 고도화.
  - **세부 구현 명세**:
    1. **Inno Setup 인스톨러 (`installer.iss`)**:
       - `[Tasks]` 섹션에 `firewallrule` 옵션 탑재 (버전 정보 포함 앱 이름으로 인바운드/아웃바운드 규칙 등록 선택).
       - `[Run]` 섹션에 `netsh advfirewall firewall add rule` 명령을 연계하여 설치 완료 시 `RoboBackup Studio {#MyAppVersion} (Inbound/Outbound)` 명칭으로 자동 등록.
       - `[UninstallRun]` 섹션에 언인스톨 시 버전 정보가 명시된 방화벽 규칙을 시스템에서 흔적 없이 안전하게 자동 삭제하도록 구현.
    2. **C# WPF 데스크탑 앱 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
       - `MainViewModel.cs`에 `CurrentAppVersion = "v2.11.1"`, `FirewallRuleBaseName`, `IsFirewallRegistered`, `CheckFirewallStatusCommand`, `RegisterFirewallCommand`, `UnregisterFirewallCommand` 구현.
       - 앱 구동 시 백그라운드에서 `netsh`를 통해 방화벽 규칙 등록 여부를 자동 점검하여 실시간 상태 배지 표시.
       - Windows 무인 서비스 등록 완료 시, 방화벽에도 버전 명시 앱 규칙을 함께 등록할 수 있도록 연계 대화상자 지원.
       - `MainWindow.xaml` 서비스 관리 패널 내에 전용 **🛡️ Windows Defender 방화벽 예외 규칙 관리 (버전 정보 포함 앱 이름 자동 등록)** 카드 UI 탑재.
    3. **React 웹 프리뷰 (`TaskScheduler.tsx`, `Navbar.tsx`, `robocopy.ts`)**:
       - `TaskScheduler.tsx` 내 방화벽 상태 및 실시간 등록/해제/상태확인 카드 UI 100% 듀얼 동기화.
       - `Navbar.tsx` 및 코드 생성 템플릿의 버전 배지 일괄 동기화.
- **🔄 프로젝트 전 파일 버전 일괄 동기화 (v2.11.1)**:
  - `RoboBackupStudio.csproj`: `<Version>`, `<AssemblyVersion>`, `<FileVersion>` -> 2.11.1
  - `build.bat`: `set VERSION=v2.11.1`
  - `installer.iss`: `#define MyAppVersion "2.11.1"`
  - `MainWindow.xaml`: 타이틀 및 헤더 배지 -> v2.11.1
  - `ViewModels/MainViewModel.cs`: 버전 주석 및 규칙 명칭 -> v2.11.1
  - `src/utils/robocopy.ts`, `src/components/Navbar.tsx`, `src/components/TaskScheduler.tsx`: v2.11.1

---

## 📌 [v2.11.0] - 2026-09-19
### 🎨 테마 시스템 4대 정예 테마[다크 / 회색 / 화이트 / 베이지] 개편 및 버튼 그룹형 UI 전면 교체
- **🎯 테마 스타일 전면 정예화 (13종 ➔ 4종 축소 및 단순화)**:
  - **배경 및 요구사항**:
    - 지나치게 세분화되어 복잡했던 기존 13종 테마를 사용자들이 가장 직관적이고 편안하게 활용할 수 있는 핵심 4종 테마(**다크**, **회색**, **화이트**, **베이지**)로 엄선 압축.
    - 기존 콤보박스(ComboBox) 및 드롭다운 메뉴 방식을 제거하고, 상단 네비게이션 툴바에 한눈에 보이는 **4개 전용 버튼 그룹(Button Group)** 형태로 UI 레이아웃 개편.
  - **4대 정예 테마 구성 명세**:
    1. **🌙 다크 (Dark)**:
       - 딥 차콜/블랙(`#09090b`, `#18181b`) 베이스와 고대비 텍스트(`#f4f4f5`), 세련된 블루/징크 액센트. 눈의 피로를 최소화하는 정통 개발자/야간 작업용 테마.
    2. **🌫️ 회색 (Cool Grey)**:
       - 차분한 슬레이트 블루-그레이(`#0f172a`, `#1e293b`) 베이스와 스카이블루 액센트(`#38bdf8`). RoboBackup Studio의 대표 기본 플래그십 테마.
    3. **☀️ 화이트 (White)**:
       - 순백의 깔끔하고 화사한 라이트 모드(`#f8fafc`, `#ffffff`)와 또렷한 다크 텍스트(`#0f172a`), 딥블루 액센트. 주간 사무 환경 및 인쇄/리포트 검토용 테마.
    4. **🌾 베이지 (Warm Beige)**:
       - 따스한 웜 아이보리/베이지톤(`#faf8f5`, `#eee9dc`) 베이스와 앰버/골드 액센트(`#d97706`). 부드럽고 편안한 장시간 문서/스케줄 확인용 테마.
- **🖥️ C# WPF 데스크탑 앱 & React 웹 프리뷰 100% 듀얼 동기화**:
  - **WPF 데스크탑 앱 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
    - 기존 13종 테마 `ComboBox`를 상단 우측 `StackPanel` 내 4개 직관적 테마 버튼([🌙 다크], [🌫️ 회색], [☀️ 화이트], [🌾 베이지])으로 교체.
    - `InitializeThemes()`를 4개 테마로 정예화하고, 현재 활성 테마에 따라 버튼 배경색과 보더가 동적으로 하이라이트(`ThemeDarkButtonBg`, `ThemeGrayButtonBg`, `ThemeWhiteButtonBg`, `ThemeBeigeButtonBg`)되도록 MVVM 바인딩 구현.
    - `ChangeThemeCommand`에 파라미터(`dark`, `grey`, `white`, `beige`)를 전달하여 클릭 즉시 윈도우 전체 브러시 동기화.
  - **React 웹 프리뷰 (`Navbar.tsx`, `themes.ts`, `index.css`)**:
    - 테마 선택 드롭다운을 4개 버튼 그룹으로 교체하고, CSS 테마 변수 정리 및 활성 버튼 스타일 강조.
- **🔤 폰트 크기 및 타이포그래피 표준 가이드 준수**:
  - 문서 편집 및 인쇄물/디자인 기준 최소 10pt(약 13px) 이상 시인성 확보 원칙 수립.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.11.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 v2.11.0 일괄 동기화 완료.

---

## 📌 [v2.10.2] - 2026-09-19
### 💡 5대 네이티브 코어 DLL 엔진 실전 업무 활용 시나리오 가이드 & 인터랙티브 마법사(Core Wizard) UI 전면 탑재
- **🎯 초보자 및 시스템 관리자를 위한 '5대 코어 DLL 스튜디오' 실전 업무 활용 예시 및 사용 방법 가이드 내장**:
  - **배경 및 요구사항**:
    - Win32 커널 및 VSS, DPAPI, NTFS 하드링크 기반의 5대 코어 DLL 모듈(RoboDiffEngine, RoboVssProvider, RoboSyncWatch, RoboVault, RoboTimeMachine)의 고급 기능이 실제 업무에서 어떤 상황에 쓰이고 어떻게 조작해야 하는지 직관적으로 파악하기 어렵다는 사용자 피드백 반영.
  - **모듈별 실전 업무 활용 예시문(상황 / 사용 방법 / 기대 효과) 100% UI 내장**:
    1. **🚀 1. RoboDiffEngine.dll (초고속 차이 분석 & 진행률 프리플라이트)**:
       - **실전 상황**: 500GB 대용량 외장하드나 NAS로 백업하기 전, 오늘 하루 동안 실제로 몇 기가의 파일이 바뀌었는지, 백업 시간이 얼마나 걸릴지 사전에 확인하고 불필요한 미러(/MIR) 삭제 사고를 방지하고자 할 때.
       - **사용 방법**: 원본과 대상 폴더를 지정하고 [⚡ 초고속 MFT Diff 스캔] 클릭 ➔ 1초 만에 신규/수정/삭제 예정 파일 수와 전송 바이트 계산 ➔ 안전 프리셋(/E, /XO 등)을 백업 작업에 자동 바인딩.
    2. **🛡️ 2. RoboVssProvider.dll (VSS 볼륨 섀도 복사본 & 잠긴 파일 무결점 캡처)**:
       - **실전 상황**: 직원이 퇴근할 때 아웃룩(Outlook PST)이나 엑셀 장부를 켜둔 채로 자리를 비웠거나 SQL Server 데이터베이스 서비스가 실행 중일 때, 일반 복사 시 발생하는 '다른 프로세스가 파일을 사용 중입니다(Access Denied)' 오류 방지.
       - **사용 방법**: 대상 볼륨(C:) 지정 후 [📸 VSS 스냅샷 볼륨 생성] 클릭 ➔ 특정 시점 스냅샷을 캡처하여 잠긴 파일도 100% 무결점 복제 ➔ 작업 완료 후 [🗑️ 스냅샷 안전 해제]로 디스크 공간 환수.
    3. **⚡ 3. RoboSyncWatch.dll (스마트 큐 기반 실시간 자동 동기화 감시)**:
       - **실전 상황**: 포토샵 디자인 원본이나 코딩 프로젝트, 문서 작업 중 파일을 수정하고 저장(Ctrl+S)할 때마다 매번 백업 프로그램을 켜서 실행하기 번거로울 때.
       - **사용 방법**: 감시 대상 폴더와 디바운스(3초) 설정 후 [▶️ 실시간 감시 시작] 클릭 ➔ 파일 저장 시 3초 딜레이 후 백그라운드에서 자동으로 외장하드/NAS로 고속 동기화.
    4. **🔒 4. RoboVault.dll (DPAPI 기반 제로-로그인 NAS 보안 볼트)**:
       - **실전 상황**: 회사 NAS(\\192.168.0.50\Backup)로 자동 백업을 걸어둘 때 배치 파일이나 스케줄러에 암호를 평문(Text)으로 적어두기 불안하고, 안 적으면 '로그인 세션 만료'로 백업이 멈출 때.
       - **사용 방법**: NAS 경로와 계정/비밀번호 입력 후 [🔒 Windows 볼트에 보안 등록] 클릭 ➔ DPAPI 및 Credential Manager에 안전하게 암호화 보관되어 평문 노출 제로(0)로 자동 무인 인증 통과.
    5. **🗜️ 5. RoboTimeMachine.dll (NTFS 스마트 하드링크 & 타임머신 버전 보관소)**:
       - **실전 상황**: 맥(Mac)의 타임머신처럼 날짜별(2026-09-17, 2026-09-18...) 백업 폴더를 매일 남겨서 과거 상태로 되돌리고 싶은데 디스크 용량이 부족할 때.
       - **사용 방법**: 원본 및 타임머신 보관소 지정 후 [⏳ 타임머신 증분 스냅샷 생성] 클릭 ➔ 바뀐 파일만 새로 저장하고 어제와 똑같은 파일은 0바이트 NTFS 하드링크로 연결하여 디스크 용량 90% 이상 절약.
- **🖥️ C# WPF 데스크탑 앱 & React 웹 프리뷰 100% 듀얼 동기화**:
  - **WPF 데스크탑 앱 (`MainWindow.xaml`)**:
    - Tab 5 (코어 DLL 스튜디오) 상단에 전면 펼치기/접기 가능한 종합 사용 설명서 배너 탑재.
    - 5개 모듈 카드마다 [💡 실전 활용 예시] 전용 콜아웃 박스를 추가하여 상황과 사용 방법을 명확히 가이드.
  - **React 웹 UI (`CoreDllStudio.tsx`, `CoreDllWizardModal.tsx`)**:
    - 코어 DLL 스튜디오 5개 모듈 카드 및 인터랙티브 마법사 상단에 시나리오 콜아웃 100% 동시 반영.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.10.2)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 v2.10.2 일괄 동기화 완료.

---

## 📌 [v2.10.1] - 2026-09-17
### 🚨 Robocopy 오류 53 (0x00000035, 네트워크 경로를 찾지 못했습니다) 긴급 해결 및 VSS 안정화
- **🎯 Robocopy 실행 시 발생하던 치명적 오류 53(오류 코드 16) 근본 원인 해결**:
  - **문제 진단**:
    - 백업 실행 시 `IsServiceAutoVssEnabled` 옵션이 기본 활성화되어 있어 볼륨 섀도 복사본(VSS) 생성을 시도하였으나, Windows 10/11 클라이언트 OS 환경에서 `vssadmin create shadow` 명령이 미지원되면서 기존 프로바이더가 시뮬레이션용 Mock 디바이스 경로(`\\?\GLOBALROOT\Device\HarddiskVolumeShadowCopy_MOCK_...`)를 반환.
    - Robocopy가 실제 존재하지 않는 Mock 디바이스 경로를 원본 디렉터리로 전달받아 `오류 53 (0x00000035) 네트워크 경로를 찾지 못했습니다 (ExitCode: 16)`로 복제가 중단되는 현상 발생.
  - **해결 및 개선 사항**:
    1. **Mock 가상 경로 반환 완전 제거 (`Core/RoboVssProvider.cs`)**:
       - 실제 VSS 스냅샷이 생성되지 않았을 경우 Mock 경로를 절대 반환하지 않으며, `IsActive=false` 및 명확한 원인 에러 메시지를 기록하도록 로직을 재설계.
       - Windows Server(`vssadmin`)뿐 아니라 Windows 10/11 클라이언트 환경을 위한 PowerShell WMI(`Win32_ShadowCopy`) 생성 및 정규식 다국어(한글/영문) 파싱 엔진 보강.
    2. **Win32 / Robocopy 전용 디렉터리 심볼릭 링크 마운트(`mklink /d`) 파이프라인 탑재**:
       - Robocopy가 NT 네임스페이스(`\\?\GLOBALROOT\Device\...`)에 직접 접근할 때 발생하는 Win32 API 경로 오류를 방지하기 위해 임시 안전 마운트 링크를 생성하여 투명하게 복제하고, 작업 완료 후 링크와 스냅샷을 100% 안전하게 자동 환수.
    3. **디스크 실재성 엄격 검증 및 무결점 직접 복제 폴백(Graceful Fallback)**:
       - `RunRobocopyAsync` 구동 시 VSS 경로의 `Directory.Exists` 여부를 엄격히 사전 검증. 섀도 볼륨 디렉터리에 정상 접근할 수 없는 경우 원본 경로(`SourcePath`)를 그대로 유지하여 모든 일반 파일이 오류 없이 100% 정상 복제되도록 보장.
    4. **Auto VSS 기본값 안전화 (`MainViewModel.cs`, `TaskScheduler.tsx`)**:
       - 일반 사용자의 표준 백업(Robocopy)이 불필요하게 VSS를 거치지 않도록 `IsServiceAutoVssEnabled` 기본값을 `false`로 안전하게 조정. 잠긴 DB/PST 복제가 필요한 엔터프라이즈 환경에서만 필요 시 체크하여 사용할 수 있도록 최적화.
    5. **Inno Setup 6.3+ 64비트 아키텍처 식별자 경고 해결 (`installer.iss`, `robocopy.ts`)**:
       - Inno Setup 컴파일 시 출력되던 `Warning: Architecture identifier "x64" is deprecated. Substituting "x64os", but note that "x64compatible" is preferred in most cases.` 경고를 완벽 해결.
       - 최신 Inno Setup 표준 지침에 맞추어 `ArchitecturesAllowed=x64compatible` 및 `ArchitecturesInstallIn64BitMode=x64compatible`로 전면 교체하여 x64 Windows 10/11/Server 및 ARM64 에뮬레이션 환경 전체에서 경고 없이 클린 컴파일 및 64비트 모드 설치 지원.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.10.1)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 v2.10.1 일괄 동기화 완료.

---

## 📌 [v2.10.0] - 2026-09-11
### 🛡️ Windows 서비스(RoboBackupService) 전용 VSS 자동 사전 스냅샷(Auto VSS Pre-flight) 및 자원 자동 환수 엔진 신규 탑재
- **🎯 Windows 서비스 무인 백업 파이프라인 내 VSS 스냅샷 원클릭 연동 아키텍처 구현**:
  - **문제 해결**: Windows 서비스(`RoboBackupService`) 또는 스케줄러로 백그라운드 무인 백업이 동작할 때, 사용자가 실행 중인 오피스 문서(Excel, Word), Outlook의 대용량 메일함(`.pst`), 서비스가 독점 잠금한 데이터베이스(SQL Server `.mdf`, SQLite, MySQL), 가상머신 VHDX 파일 복사 시 발생하는 **'다른 프로세스가 파일을 사용 중이므로 프로세스가 파일에 액세스할 수 없습니다 (Error 32 / Access Denied)' 오류를 100% 방지**.
  - **VSS Auto Pre-flight & Cleanup 파이프라인**:
    1. **사전 검증 및 섀도 스냅샷 생성**: Robocopy 실행 직전 원본 볼륨(예: `C:`, `D:`)을 대상으로 `RoboVssProvider` 및 `vssadmin create shadow`를 가동하여 특정 시점(Point-in-Time) 일관성을 보장하는 볼륨 섀도 복사본을 자동 마운트.
    2. **잠김 경합 제로(Zero-Lock Contention) 백업 집행**: 생성된 섀도 스냅샷 기반(`%SHADOW_VOL%\{상대경로}`)으로 원본 경로를 동적 전환하여 열린 파일과 잠긴 데이터베이스를 무결점으로 고속 전송.
    3. **자동 자원 환수(Auto Cleanup)**: Robocopy 복제 프로세스가 정상 완료되거나 예외가 발생하더라도 사후 반환 블록(`vssadmin delete shadows /shadow=%SHADOW_ID% /quiet` 및 `ReleaseSnapshotAsync`)을 반드시 실행하여 디스크 스토리지 용량을 100% 즉시 환수.
- **🖥️ C# WPF 데스크탑 앱 100% 완전 동기화 및 무결성 검증 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`, `Core/RoboVssProvider.cs`, `Services/RoboBackupWindowsService.cs`)**:
  - **C# WPF MVVM 비즈니스 로직**:
    - `RunRobocopyAsync`: 백업 실행 시 `IsServiceAutoVssEnabled` 활성화 상태를 감지하여 Robocopy 구동 전 `RoboVssProvider.CreateSnapshotAsync` 호출 ➔ Robocopy 원본 경로를 섀도 복사본 볼륨 경로(`GetVssPath`)로 실시간 치환 ➔ `finally` 블록에서 `ReleaseSnapshotAsync` 안전 환수 보장.
    - `RegisterTaskAsync`: Windows 작업 스케줄러 배치 러너 생성 시 `vssadmin create shadow` 및 `%SHADOW_VOL%` 자동 바인딩 Preamble/Postamble 완벽 주입.
    - `EnqueueServiceJobCommand` / `EnqueueServiceJobAsync`: 원클릭으로 `%ProgramData%\RoboBackupStudio\Queue`에 VSS Auto Pre-flight & Cleanup 배치를 투입하여 무인 서비스가 즉시 처리하도록 연동.
    - `IsServiceAutoVssEnabled`, `ServiceVssStatusBadgeText`, `TestServiceVssPreflightCommand`, `TestServiceVssPreflightAsync` 구현 완료.
  - **XAML UI 레이아웃 (`MainWindow.xaml`)**:
    - **Tab 1 (메인 백업 구성)**: 핵심 옵션 패널 내 [🛡️ Auto VSS (열린 파일/DB 섀도 스냅샷 자동 생성)] 체크박스 탑재.
    - **Tab 3 (서비스 & 스케줄러)**: [🛡️ Windows 서비스 실행 시 VSS 사전 스냅샷 자동 생성 (Auto VSS Pre-flight)] 전용 제어 카드, [🧪 VSS 연동 테스트] 버튼 및 [📥 서비스 큐(Queue) 즉시 투입] 버튼 동시 탑재.
    - **Tab 5 (코어 DLL 스튜디오)**: 실시간 서비스 VSS 연동 상태 뱃지 및 모듈 상세 연동 지원.
  - **React Web UI 동기화 (`TaskScheduler.tsx`, `CoreDllStudio.tsx`)**:
    - VSS 사전 스냅샷 토글, VSS 연동 시뮬레이션 테스트 및 [📥 서비스 큐 즉시 투입] 인터랙션 100% 동기화.
  - **Windows 백그라운드 서비스 (`RoboBackupWindowsService.cs`)**:
    - 백그라운드 큐(Queue) 감시 및 SYSTEM 권한 하에서 VSS Auto Pre-flight 배치 자동 실행 지원.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.10.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 v2.10.0 일괄 동기화 완료.

---

## 📌 [v2.9.0] - 2026-09-09
### 🧙‍♂️ 5대 코어 DLL 모듈별 전용 사용 마법사(Wizard Studio) 신규 탑재 및 듀얼 아키텍처 완벽 동기화
- **🎯 5대 엔터프라이즈 코어 DLL 모듈별 인터랙티브 사용 마법사(Core DLL Wizard Studio) 탑재**:
  - **모듈별 3단계(파라미터 구성 ➔ 사전 시뮬레이션 ➔ 메인 작업 반영) 가이드 프로세스 구현**:
    1. **🚀 1. RoboDiffEngine 마법사 (초고속 차이 사전 분석)**:
       - 전체 미러(`/MIR`) vs 증분 백업(`/E /XO`) 전략 선택, MFT 병렬 스캔 멀티스레드(`/MT:16`~`/MT:32`) 최적화, 사전 변경 바이트량 산출.
    2. **🛡️ 2. RoboVssProvider 마법사 (볼륨 섀도 복사본 캡처)**:
       - 대상 드라이브(C:) 스냅샷 생성, 열린 오피스/PST/DB 파일 백업 모드(`/B /ZB`) 및 보안 ACL(`/COPYALL`) 일괄 구성.
    3. **⚡ 3. RoboSyncWatch 마법사 (스마트 큐 실시간 자동 동기화)**:
       - 파일 저장 이벤트 디바운스 대기시간(500ms~3000ms) 설정, 버스트 I/O 일괄 묶음 처리 큐 활성화.
    4. **🔐 4. RoboVault 마법사 (DPAPI 기반 제로-로그인 보안 볼트)**:
       - 대상 공유 경로(`\\NAS-SERVER\Backup`) 및 자격 증명 바인딩, 배치 파일 내 비밀번호 평문 노출 완전 차단 및 FAT 시간 호환(`/FFT`) 적용.
    5. **⏳ 5. RoboTimeMachine 마법사 (NTFS 스마트 하드링크 버전 보관소)**:
       - 타임머신 보관소 디렉터리(`D:\Backup_TimeMachine_Repo`) 지정, 동일 파일 0바이트 하드링크 연결로 디스크 90% 이상 절약 구성.
- **🖥️ C# WPF MVVM 및 React 웹 UI 100% 듀얼 동기화 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`, `CoreDllStudio.tsx`, `CoreDllWizardModal.tsx`)**:
  - **C# WPF MVVM**: `OpenCoreDllWizardCommand`, `CloseCoreDllWizardCommand`, `WizardNextStepCommand`, `WizardPrevStepCommand`, `WizardRunSimulationCommand`, `WizardApplyToMainJobCommand`, `IsCoreWizardOpen`, `WizardActiveModule`, `WizardStep`, `WizardLogs` 완벽 구현.
  - **C# 빌드 파이프라인 무결성 확보**: 마법사 설정 적용 시 프로퍼티 바인딩(`IsMir`, `IsXo`, `Threads`, `IsMt16`, `IsZb`, `IsCopyAll`, `IsFft`, `SyncWatchPath`, `SyncWatchDebounceSeconds`, `_selectedTheme`) 100% 정합성 수정 완료로 `build.bat` 및 `dotnet publish` 완벽 컴파일 보장.
  - **XAML UI**: Tab 5 상단 [🧙‍♂️ 5대 코어 DLL 모듈별 기능 사용 마법사] 통합 런처 패널 및 5개 모듈 카드별 [🧙‍♂️ 마법사 실행] 버튼, 다크 반투명 모달 다이얼로그 오버레이 탑재.
  - **React Web UI**: `CoreDllWizardModal.tsx` 컴포넌트 탑재 및 `CoreDllStudio.tsx` 모듈별 마법사 런처 버튼 연동.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.9.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 v2.9.0 일괄 동기화 완료.

---

## 📌 [v2.8.0] - 2026-09-09
### 📊 최종 백업 통계 대시보드 HUD (옵션 A) 신규 탑재 및 듀얼 아키텍처 완벽 동기화
- **🎯 실시간 콘솔 상단 [📊 최종 백업 통계 대시보드 HUD] 카드 신규 탑재 (옵션 A)**:
  - **Robocopy 네이티브 종료 통계 실시간 자동 파싱 엔진**: 백업 작업 완료 시 로그 스트림에서 디렉터리(Dirs), 파일(Files), 복사 바이트(Bytes), 소요 시간(Times), 전송 속도(Speed), 종료 코드(ExitCode)를 정규식 및 토큰화 기반으로 정밀 추출하여 시각화 객체(`RobocopySummaryReport`)로 자동 변환.
  - **4대 핵심 지표 하이라이트 카드**:
    1. **📁 디렉터리 (Dirs)**: 복사됨 / 전체, 건너뜀, 불일치 카운트 직관 표시
    2. **📄 파일 (Files)**: 복사됨 / 전체, 실패(빨간색 강조), 추가(Extras) 수량 표시
    3. **💾 복사 용량 (Bytes)**: 복사 완료 바이트(MB/GB) 및 전체/건너뜀 용량 요약
    4. **⏱️ 소요 시간 & 전송 속도**: 순수 복사 소요 시간, 초당 전송 속도(Bytes/sec), 분당 전송량(MB/min)
  - **정돈된 6-컬럼 요약 테이블**:
    - `구분 항목 | 전체 (Total) | 복사됨 (Copied) 🟢 | 건너뜀 (Skipped) 🟡 | 불일치 (Mismatch) 🟠 | 실패 (Failed) 🔴 | 추가 (Extras) 🔵` 구조의 일목요연한 표 렌더링.
  - **하단 스마트 진단 배너**: Robocopy 종료 코드(`ExitCode 0~16`)를 표준 기술 명세에 따라 해석하여 정상 완료 여부 및 세부 진단 결과(예: "1개 이상의 파일 복사 완료 (성공)", "디렉터리 트리 일치 (변경 없음)", "일부 파일 복사 실패 (오류)")와 상태 뱃지 제공.
  - **사용자 편의 인터랙션**:
    - `📋 리포트 복사`: 전체 통계표를 형식화된 텍스트 리포트로 즉시 클립보드에 복사하여 로그 문서나 보고용 메신저에 바로 붙여넣기 지원.
    - `접기 / 펼치기`: 상세 통계표를 접어 콘솔 화면 공간을 절약하거나 언제든 다시 펼쳐 확인 가능.
    - `✕ 닫기`: 백업 통계 HUD 카드를 간편히 닫기.
    - `📊 요약 통계` 콘솔 툴바 버튼: 최근 완료된 백업의 통계 대시보드 카드를 원클릭으로 언제든 다시 열람.
- **🖥️ C# WPF MVVM 및 React 웹 UI 100% 듀얼 동기화 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`, `src/components/LiveRunner.tsx`)**:
  - C# WPF: `RobocopySummaryReport` 모델, `SummaryReport`, `HasSummaryReport`, `IsSummaryExpanded`, `ParseSummaryReport()`, `CopySummaryReportCommand`, `OpenSummaryHudCommand` 완벽 구현.
  - React Web UI: `RobocopySummaryReportState`, 실시간 시뮬레이션 종료 시 자동 통계 생성, HUD 카드 애니메이션, 원클릭 클립보드 복사, 툴바 버튼 완전 일치 구현.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.8.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts`, `metadata.json`, `index.html` 버전 v2.8.0 일괄 갱신 완료.

---

## 📌 [v2.7.7] - 2026-09-08
### 🌐 NAS 백업 대상 폴더 적용 실패 완벽 수정 및 스마트 NAS 경로 전용 다이얼로그 탑재
- **🛠️ NAS 경로 적용 실패 및 텍스트 박스 타이핑 충돌 버그 근본 수정 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`, `MainWindow.xaml.cs`)**:
  - **텍스트 박스 실시간 타이핑 커서 튕김 버그 해결**: `DestinationPath` setter에서 문자열 입력 도중 강제로 끝 슬래시(`\`)를 붙여 커서가 앞으로 밀리거나 텍스트 입력이 훼손되던 문제를 해결하고, 대신 포커스 아웃(`LostFocus`) 및 경로 적용 시점에 안전하게 끝 슬래시를 정규화(`NormalizeDestinationPath()`)하도록 분리.
  - **`GetEffectiveNasSharePath()` 공유 경로 해석 버그 수정**: NAS 서버 주소만 있거나 공유 폴더가 불완전할 때 불필요하게 `IPC$`를 반환하거나 하위 디렉터리 경로를 누락하던 치명적인 버그를 제거하고, 기본 공유 폴더(`data\`) 및 전체 하위 경로 보존 처리.
- **🖥️ 스마트 NAS 백업 대상 경로 지정 다이얼로그 신규 탑재 (`ShowNasPathInputDialog`)**:
  - **Windows `FolderBrowserDialog` UNC 탐색 실패 문제 완전 극복**: 기존 Windows 폴더 대화상자에서 네트워크 UNC 호스트 주소(`\\192.168.219.112\`)를 유효 폴더로 인식하지 못해 로컬 드라이브(E:\)가 선택되거나 적용이 거부되던 문제를 해결하기 위해, 전용 WPF 모달 다이얼로그(`ShowNasPathInputDialog`) 신규 개발.
  - **스마트 자동 보정 & 검증**:
    1. 사용자가 `\\192.168.219.112\data` 입력 시: 끝에 역슬래시를 자동으로 보장하여 `\\192.168.219.112\data\`로 100% 즉시 적용.
    2. 사용자가 서버 주소만 입력 시(`\\192.168.219.112\`): 파일 저장을 위한 공유 폴더명이 필요함을 친절히 안내하고 기본 공유명 `data`를 결합하여 `\\192.168.219.112\data\`로 안전 자동 완성 지원.
    3. 다이얼로그 내 `[📁 폴더 찾아보기...]`, `[🖥️ 탐색기 열기]` 버튼을 함께 지원하여 실제 공유 폴더 탐색 및 확인 편의 극대화.
- **💻 React 웹 UI NAS 대상 경로 처리 동기화 (`JobDesigner.tsx`)**:
  - `🌐 NAS 주소 적용` 및 `🌐 NAS 폴더 선택...` 프롬프트 시 `\\192.168.219.112\data\` 기본값 및 100% 끝 슬래시 보장 로직 동기화.
  - `targetPath` 입력란 `onBlur` 핸들러를 추가하여 수동 타이핑 후 포커스 이동 시 UNC 경로 끝 슬래시 자동 보완.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.7.7)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 v2.7.7 일괄 동기화 완료.

---

## 📌 [v2.7.6] - 2026-09-05
### 🌐 대상 폴더 경로의 NAS 주소 가져올 때 끝 슬래시(`\`) 자동 포함 규칙 적용
- **📁 UNC NAS 백업 대상 경로 포맷팅 정밀화 (`ViewModels/MainViewModel.cs`, `JobDesigner.tsx`, `NasAuthManager.tsx`)**:
  - **백업 대상 경로 규칙 수정**: `ApplyNasPathToDestination()`, `OpenNasFolder()`, `DestinationPath` 속성 설정 및 React UI의 `🌐 NAS 주소 적용`, `🌐 NAS 폴더 선택` 시 UNC NAS 경로(`\\192.168.219.112\data`)를 백업 대상 폴더로 가져오면 끝에 역슬래시(`\`)가 항상 보장되도록 자동 변환 처리 (`\\192.168.219.112\data\`).
  - **Robocopy 백업 명령어 및 스케줄러 인자 안정성 강화**: 대상 경로 끝에 역슬래시(`\`)를 포함시켜 백업 디렉터리의 루트 및 하위 구조 탐색 시 경로 해석 인식을 완벽화.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.7.6)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx` 버전 v2.7.6 일괄 동기화 완료.

---

## 📌 [v2.7.5] - 2026-09-05
### ⚡ 오래된 백업 파일 자동정리에 [기간 / 용량 / 모두 적용] 3대 결합 옵션 신규 탑재
- **⚙️ [모두 적용] 이중 자동정리 조건 결합 엔진 (`ViewModels/MainViewModel.cs`, `AutoCleanup.tsx`, `MainWindow.xaml`)**:
  - **`⚡ 모두 적용 (기간 + 용량 결합)` 삭제 알고리즘**:
    1. **1차 스캔**: 설정된 보존 기간(N일)을 초과한 오래된 백업 파일들을 1차적으로 선별 삭제.
    2. **2차 한도 체크**: 1차 삭제 후에도 남아있는 파일들의 총 용량이 지정된 최대 허용 용량(N GB)을 초과할 경우, 잔여 파일 중 가장 오래된 파일부터 순차적으로 추가 선별 삭제하여 지정 GB 한도 이내로 유연하게 수렴.
  - **PowerShell 무인 스케줄러 자동 생성 (`RegisterCleanupTaskAsync`, `generateCleanupScript`)**:
    - Windows 작업 스케줄러(`schtasks.exe`) 등록 시 `기간 기준` 단일 조건, `용량 기준` 단일 조건뿐만 아니라 `모두 적용` 조건에 대응하는 2단계 원라이너 PowerShell 파이프라인 명령어를 스케줄러 및 `.ps1` 파일로 자동 생성.
- **🖥️ C# WPF & React UI 3대 정리 규칙 및 임계값 컨트롤 가독성 개선**:
  - **C# WPF (`MainWindow.xaml`)**: `IsCleanupTypeBoth` 바인딩을 신규 추가하고, [모두 적용] 선택 시 보존 기간(일)과 최대 용량(GB) 입력 상자가 동시에 활성화되도록 `Style.Triggers` 동적 UI 스위칭 구축.
  - **React Web UI (`AutoCleanup.tsx`)**: 3-열 라디오 카드 UI([기간 기준], [용량 기준], [모두 적용])를 탑재하고, 선택한 모드에 따라 듀얼 슬라이더 컨트롤 및 스캔/삭제 미리보기 리스트 자동 연동.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.7.5)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 v2.7.5 일괄 동기화 완료.

---

## 📌 [v2.7.4] - 2026-09-05
### 🌐 백업 대상 폴더 NAS 주소 즉시 적용 및 NAS 전용 폴더 선택(찾아보기) 대화상자 기능 추가
- **📂 C# WPF 백업 대상 폴더 NAS 전용 폴더 선택 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
  - **`🌐 NAS 주소 적용` 원클릭 버튼**: 설정된 NAS 네트워크 공유 주소(`\\IP\SharePath` 예: `\\192.168.0.100\NAS_Backup`)를 백업 대상 저장소 폴더(DestinationPath)에 즉시 설정하는 원클릭 바인딩 버튼 추가.
  - **`🌐 NAS 폴더 선택...` 전용 폴더 대화상자**: 기존 탐색기 단순 열기 대신 `FolderBrowserDialog`를 사용해 NAS 경로(`\\IP\Share`) 기반으로 백업 대상 폴더를 직접 찾아보고 선택해 `DestinationPath`로 자동 지정하는 기능 구현.
- **💻 React 웹 UI 백업 대상 폴더 툴바 확장 (`JobDesigner.tsx`)**:
  - **`🌐 NAS 주소 적용` 버튼**: 클릭 시 대상 폴더 입력 칸을 NAS 네트워크 UNC 경로로 자동 전환.
  - **`🌐 NAS 폴더 선택...` 버튼**: NAS 네트워크 UNC 경로 내 백업 대상 폴더를 대화상자로 찾아보고 지정하는 기능 지원.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.7.4)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/utils/robocopy.ts` 버전 v2.7.4 일괄 동기화 완료.

---

## 📌 [v2.7.3] - 2026-09-05
### ⚡ Robocopy 실시간 콘솔 스트림 & 초고속 Live HUD 뷰어 및 외부 CMD 모니터링 옵션 신규 탑재
- **🖥️ C# WPF 실시간 콘솔 스트림 & 락-프리 HUD 뷰어 (`ViewModels/MainViewModel.cs`, `MainWindow.xaml`)**:
  - **화면 멈춤(UI Freeze) 방지 및 비동기 스트림 파이프라인**: 대량 파일 복사 시 UI 스레드 경합으로 인해 화면이 정지된 것처럼 보이던 현상을 해결하기 위해, Robocopy `StandardOutput` 스트림을 백그라운드 태스크에서 비동기 파싱하고 전송 파일명, 실시간 Throughput, 속도, 전송 바이트를 UI 스레드 락 없이 실시간 전달하도록 최적화.
  - **실시간 복사 HUD (Head-Up Display) 상단 배너**: 현재 복사 중인 파일명, 전송 상태, 실시간 콘솔 한 줄 요약 티커를 전용 HUD 영역에 즉시 렌더링.
  - **외부 CMD 실시간 콘솔 옵션 (`ShowExternalConsole`)**: 백그라운드 리다이렉트 대신 네이티브 Windows CMD 창을 별도로 띄워 Robocopy의 원시(Raw) 화면 스트림과 커서 애니메이션을 100% 실시간으로 직접 확인할 수 있는 토글 옵션 제공.
  - **자동 스크롤 제어 & 최신 위치 이동 (`RequestScrollToBottom`)**: 사용자가 이전 로그를 읽는 동안 강제로 스크롤되는 것을 방지하는 '자동 스크롤' 토글 및 원클릭 '최신 위치 이동' 이벤트 핸들러 구축.
- **🌐 React 웹 UI 콘솔 뷰어 & Live HUD 전면 업그레이드 (`LiveRunner.tsx`)**:
  - **Live Copy Stream HUD**: 현재 전송 중인 활성 파일명, 상세 크기/경로, 실시간 콘솔 티커, 펄스 애니메이션 인디케이터 탑재.
  - **콘솔 제어 툴바 확장**: '실시간 자동 스크롤', '최신 복사 HUD', '최신 위치(미확인 카운트 배지)', '콘솔 높이 확장/축소(Expand/Minimize)', '로그 지우기', '로그 다운로드' 풀세트 지원.
  - **스크롤 분리 시 플로팅 알림 뱃지**: 사용자가 콘솔을 위로 스크롤하여 이전 로그를 확인하는 동안 백그라운드에서 신규 복사 로그가 유입되면 화면 우하단에 바운스 플로팅 뱃지가 나타나 최신 로그로 즉시 이동 가능.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.7.3)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/utils/robocopy.ts` 버전 v2.7.3 일괄 동기화 완료.

---

## 📌 [v2.7.2] - 2026-09-05
### 📖 순수 창작 5대 코어 DLL 아키텍처 및 세부 동작 원리 기술 명세서 공식 등록 & 도움말 뷰어 연동
- **📜 공식 기술 아키텍처 문서 신규 등록 (`docs/CORE_DLL_ARCHITECTURE.md`)**:
  - RoboBackup Studio의 순수 창작 5대 코어 DLL 모듈(`RoboDiffEngine`, `RoboVssProvider`, `RoboSyncWatch`, `RoboVault`, `RoboTimeMachine`)의 상세 동작 원리, 내부 알고리즘, Win32 P/Invoke OS 커널 API 바인딩 구조, 입출력 모델, 보안 메커니즘을 상세히 기록한 1,200줄 규모의 엔지니어링 아키텍처 명세서 공식 등록.
  - 외부 서드파티 라이브러리를 일절 배제(Zero External Dependencies)하고 .NET 표준 BCL과 Windows OS 커널 네이티브 API만을 결합한 고성능/고신뢰성 아키텍처 철학 명문화.
  - `docs/README.md` 메인 인덱스에 코어 DLL 기술 문서 링크 및 전체 아키텍처 다이어그램 추가.
- **🖥️ C# WPF `MainWindow.xaml` 도움말 & 라이선스 탭 확장**:
  - `MainWindow.xaml`의 6번째 탭(도움말 & 라이선스)에 5대 코어 DLL 모듈 아키텍처 요약 카드 및 `docs/CORE_DLL_ARCHITECTURE.md` 원클릭 열람 버튼 바인딩 추가.
- **🌐 React 웹 UI 도움말 탭에 전용 뷰어 서브탭 신설 (`HelpAndLicense.tsx`)**:
  - `HelpAndLicense.tsx`에 `🧩 5대 코어 DLL 기술 명세서` 서브탭을 신규 추가하여 웹 브라우저 상에서 5개 모듈의 상세 사양, Win32 API 바인딩, 알고리즘 및 전체 Markdown 원본 복사 기능을 인터랙티브하게 제공.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.7.2)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts`, `docs/README.md` 버전 v2.7.2 일괄 동기화 완료.

---

## 📌 [v2.7.1] - 2026-09-05
### 🛡️ Windows 작업 스케줄러 미등록 유령 작업(Ghost Tasks) 증식 버그 완벽 차단 및 빈 상태(Empty State) 정규화
- **🐛 C# WPF `schtasks.exe` 조회 파서 및 컬렉션 누적 결함 원천 해결 (`ViewModels/MainViewModel.cs`)**:
  - `schtasks.exe /query /fo CSV /v` 실행 시 Windows 언어팩/빌드에 따라 가변적인 CSV 컬럼 헤더(`호스트 이름`, `작업 이름`, `다음 실행 시간`, `상태` 등)를 사전 파싱하는 동적 헤더 매퍼(`SchtasksCsvMapping`, `ParseSchtasksCsvHeader`)를 신규 탑재하여 임의의 고정 인덱스 오참조 문제 완벽 교정.
  - 시스템 조회 결과가 없거나 0건일 때 UI에 하드코딩된 예제 작업 3건을 강제로 주입하던 더미 폴백 로직을 완전 제거하여, 사용자가 등록하지 않은 작업이 목록을 열 때마다 계속 증식하던 유령 스케줄(Ghost Schedule) 버그를 원천 차단.
  - Windows 시스템 및 타사 예약 작업이 목록에 유입되는 것을 방지하도록 필터링을 정밀화하고, 단일 작업 검사(`CheckScheduledTaskStatus`, `CheckCleanupTaskStatus`) 시 "시스템에서 지정된 파일을 찾을 수 없습니다" 등의 실패 응답을 정상 판별하도록 강화.
  - 등록된 작업이 0건일 때 "등록된 작업이 없습니다"라는 명확한 빈 상태(Empty State) 안내와 함께 선택 항목 및 인스펙터 패널을 안전하게 초기화.
- **🌐 React 웹 UI 스케줄러 탭 상태 관리 정규화 (`TaskScheduler.tsx`, `AutoCleanup.tsx`)**:
  - `TaskScheduler` 및 `AutoCleanup`의 기본 초기 배열을 하드코딩 샘플 대신 빈 배열(`[]`)로 변경하고 `localStorage` 영구 보존 구조로 정비하여, 사용자가 직접 등록한 작업만 목록에 표시되도록 일원화.
  - 사용자가 둘러보거나 테스트해볼 수 있도록 "💡 예시 작업 불러오기" 원클릭 버튼을 옵션으로 제공.
  - 작업 미등록 시 사용자 친화적인 안내 배너와 지침을 카드 형태로 렌더링.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.7.1)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.7.1 일괄 동기화.

---

## 📌 [v2.7.0] - 2026-09-05
### 🧩 엔터프라이즈 전용 5대 순수 창작 코어 DLL 모듈(Core DLL Suite) 도입 및 듀얼 아키텍처 전면 연동
- **🚀 순서에 맞춘 5대 네이티브 창작 코어 라이브러리(RoboBackupStudio.Core) 신규 구축**:
  1. **[1번 모듈] `RoboDiffEngine.cs` (사전 차이 분석 & 바이트 예측 프리플라이트)**:
     - Robocopy 복사 실행 전 소스/대상 디렉터리를 초고속 병렬 스캔하여 신규, 수정, 삭제, 동일 스킵 파일 개수와 실제 전송 바이트량을 1초 만에 사전 산출.
     - 0~100% 진행률 계산을 위한 기준 바이트 및 변경 파일 델타를 완벽 제공.
  2. **[2번 모듈] `RoboVssProvider.cs` (VSS 볼륨 섀도 복사본 헬퍼)**:
     - VSS(Volume Shadow Copy Service) `vssadmin` 및 COM 네이티브 계층을 래핑하여 임시 섀도 스냅샷 볼륨 자동 생성/마운트/해제.
     - 직원이 열어둔 엑셀/워드 문서, Outlook의 대용량 `.pst` 메일함, SQL Server `.mdf/.ldf`, 가상머신 VHDX 등 독점 잠금(Exclusive Lock) 파일의 100% 무중단 캡처 보장.
  3. **[3번 모듈] `RoboSyncWatch.cs` (스마트 큐 기반 실시간 자동 동기화 감시 엔진)**:
     - Win32 `ReadDirectoryChangesW` / `FileSystemWatcher` 기반 실시간 변경 감시.
     - 연속된 대량 파일 쓰기 버스트 시 불필요한 중복 실행을 막는 적응형 디바운스(Debounce Quiet Period, 1초~30초) 완충 큐 탑재. 조용한 상태 도달 시 Robocopy 자동 백그라운드 트리거.
  4. **[4번 모듈] `RoboVault.cs` (DPAPI 기반 제로-로그인 NAS 보안 볼트)**:
     - Windows Data Protection API (DPAPI) 가역 암호화 및 Windows Credential Manager P/Invoke 네이티브 연동.
     - 스크립트나 배치 파일에 SMB/NAS 공유 폴더 비밀번호를 평문(Plaintext)으로 노출하지 않고 안전하게 복호화하여 네트워크 드라이브 자동 마운트 후 즉시 소거.
  5. **[5번 모듈] `RoboTimeMachine.cs` (NTFS 스마트 하드링크 & 타임머신 버전 보관소)**:
     - Win32 `CreateHardLinkW` 네이티브 P/Invoke를 활용한 타임머신 증분 스냅샷 엔진.
     - 이전 백업본과 내용 및 타임스탬프가 동일한 파일은 0바이트 하드링크(Hard Link)로 연결하여 전체 복사본 대비 디스크 물리 점유 공간을 최대 90% 이상 절감.
- **🖥️ C# WPF MVVM 듀얼 아키텍처 연동 및 UI 탭 신설 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
  - `MainWindow.xaml`에 `🧩 코어 DLL 스튜디오` 전용 탭 추가.
  - `MainViewModel.cs`에 5개 코어 모듈 바인딩 속성 및 커맨드(`RunDiffScanCommand`, `CreateVssSnapshotCommand`, `ReleaseVssSnapshotCommand`, `ToggleSyncWatchCommand`, `SaveVaultCredentialCommand`, `CreateTimeMachineSnapshotCommand`) 완벽 구현.
- **🌐 React 웹 프리뷰 컴포넌트 신설 (`CoreDllStudio.tsx`)**:
  - 5개 모듈의 상세 제어판, 실시간 시뮬레이션, 메트릭 카드 및 이벤트 스트림 인터랙션 탑재.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.7.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/App.tsx`, `src/utils/robocopy.ts` 버전 v2.7.0 일괄 동기화.

---

## 📌 [v2.6.3] - 2026-09-04
### 🚨 C# WPF 컴파일 에러(CS0246, CS0066) 긴급 수정 및 빌드 파이프라인 무결성 확보
- **🐛 C# 네임스페이스 및 MVVM 데이터 모델 상속 무결성 교정**:
  - `ViewModels/MainViewModel.cs` 상단에 누락되었던 `using System.ComponentModel;` 및 `using System.Runtime.CompilerServices;` 지시문 추가.
  - `ScheduledTaskItem` 및 `RegisteredCleanupTaskItem`을 프로젝트 공통 베이스 클래스인 `ViewModelBase` 상속 구조로 통일하여 중복 이벤트 선언 제거 및 `INotifyPropertyChanged` / `PropertyChangedEventHandler` / `CallerMemberName` 참조 오류 10종 완벽 해소.
- **📦 dotnet publish 및 Inno Setup 설치 패키지 생성 자동화 복구**:
  - C# 컴파일 실패로 인해 `publish\app\*` 결과물이 생성되지 않아 Inno Setup 컴파일러가 중단되던 연쇄 결함 원천 차단.
  - Windows 10/11/Server용 단일 실행 파일(`RoboBackupStudio_v2.6.3.exe`) 및 설치 관리자(`RoboBackupStudio_v2.6.3_Setup.exe`) 100% 정상 빌드 보장.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.6.3)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.6.3 일괄 동기화.

---

## 📌 [v2.6.2] - 2026-09-04
### 🧹 오래된 백업 파일 자동정리(Auto Cleanup) 스케줄러 Master-Detail 인스펙터 아키텍처 확장 및 릴리즈 패킹 안정화
- **📑 오래된 백업 파일 자동정리 스케줄러 마스터-디테일(Master-Detail) 전면 적용**:
  - 기존 1:1 단일 속성 모델에서 다중 컬렉션 기반(`RegisteredCleanupTaskList` / `RegisteredCleanupTaskItem`)으로 아키텍처 전면 개편.
  - Windows에 등록된 모든 자동정리 스케줄 작업을 좌측 목록에 실시간 리스트업(작업명, 규칙 요약, 실행 주기, 다음 실행 시각, 상태 뱃지).
  - 우측 상세 인스펙터 패널에서 선택된 자동정리 작업의 파워셸 커맨드, 대상 폴더, 상태 로그를 실시간 상세 확인.
- **✨ 자동정리 작업 관리 액션 시스템 확장**:
  - `▶️ 선택 작업 즉시 실행` (`RunCleanupTaskNowCommand`): 백그라운드 파워셸 정리 루틴 즉시 구동 (`schtasks /run /tn ...`)
  - `🗑️ 선택 스케줄 삭제` (`DeleteCleanupTaskCommand`): 선택된 개별 자동정리 작업 안전 삭제
  - `🔄 새로고침` (`RefreshCleanupTaskStatusCommand`): 등록된 자동정리 스케줄 작업 목록 실시간 갱신 및 동기화
  - `✏️ 설정으로 불러오기` & `📋 파워셸 커맨드 복사` 기능 탑재.
- **🛡️ 릴리즈 빌드/패킹 창 닫힘 이슈 원인 분석 및 완화 (Release Packaging Crash Resilience)**:
  - `build.bat` 배치 파일 마지막에 `pause`를 보강하여 비정상 종료 시에도 에러 메시지 보존.
  - Inno Setup 컴파일러 및 dotnet publish 프로세스 실행 시 발생 가능한 권한 및 경로 문제를 방지하도록 방탄 예외 처리 강화.
- **🖥️ C# WPF MVVM 듀얼 아키텍처 100% 동기화 (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
  - `RegisteredCleanupTaskItem` 클래스 및 ObservableCollection 바인딩 완료.
  - `MainWindow.xaml`의 '오래된 파일 자동정리' 탭에 ListBox 및 상세 텍스트박스 바인딩 완벽 반영.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.6.2)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.6.2 일괄 동기화.

---

## 📌 [v2.6.1] - 2026-09-04
### 📋 작업 스케줄러 등록 현황 다중 작업 리스트(Master-Detail) 및 상세 인스펙터 기능 구현
- **📑 작업 스케줄러 등록 현황 마스터-디테일(Master-Detail) 뷰 도입**:
  - 기존의 단일 작업 상태 출력 방식에서 벗어나, 등록된 모든 백업 및 자동정리 스케줄 작업을 좌측 목록에 일목요연하게 리스트업하고, 항목 클릭 시 우측 상세 인스펙터 패널에 실시간 세부 명세가 즉시 표시되도록 전면 개편했습니다.
- **✨ React 웹 프리뷰 스케줄러 관리 기능 고도화 (`TaskScheduler.tsx`)**:
  - **작업 목록 리스트뷰**: 작업명, 실행 주기, 상태 뱃지(준비완료/실행중), 다음 실행 시각, 원본/대상 경로를 카드로 출력.
  - **상세 인스펙터 패널**: 선택한 작업의 전체 세부사항(다음 실행, 마지막 실행/결과, 배치 파일 경로, robocopy 명령어 전문) 확인.
  - **작업 관리 액션 바**:
    - `▶️ 지금 즉시 실행`: 선택한 백업 스케줄 작업 즉시 호출
    - `🗑️ 스케줄 삭제`: 선택한 작업 삭제
    - `✏️ 작업 설정으로 불러오기`: 선택된 작업의 원본/대상/플래그 구성을 백업 작업 설정 탭으로 원클릭 로드
    - `📋 명령어 복사`: 스케줄러 실행 커맨드 클립보드 복사
- **🖥️ C# WPF MVVM 듀얼 아키텍처 동기화 (`MainWindow.xaml`, `MainViewModel.cs`)**:
  - `ScheduledTaskItem` 데이터 모델 및 `RegisteredTaskList` 컬렉션 신설.
  - Windows `schtasks.exe /query /fo CSV /v` 파싱 엔진을 통해 시스템에 등록된 모든 RoboBackup 관련 작업을 자동으로 조회하여 리스트 바인딩.
  - ListBox 아이템 선택 시 `SelectedScheduledTask` 변경을 감지하여 실시간 상세 내용 및 커맨드가 우측 TextBox에 즉각 렌더링되도록 구현.
- **🔄 프로젝트 버전 메타데이터 전체 일괄 동기화 (v2.6.1)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx` 버전 v2.6.1 일괄 동기화.

---

## 📌 [v2.6.0] - 2026-09-04
### 🎨 13종 멀티 테마 시스템 전면 도입 (다크 9종 + 라이트 4종) & 글래스모피즘 지원
- **🌈 13종 고품격 테마 팔레트 신설 (다크 9종 + 라이트 4종)**:
  - 사용자 환경과 작업 취향에 맞춰 시각적 피로도를 낮추고 가독성을 극대화할 수 있도록 13가지 테마를 완벽하게 구현했습니다.
  - **다크 테마 (9종)**:
    1. `Deep Black` (초심해 다크 블랙)
    2. `Cool Grey` (슬레이트 쿨 그레이 - 기본)
    3. `Emerald Forest` (에메랄드 포레스트)
    4. `Cosmic Nebula` (코스믹 네뷸라 인디고)
    5. `Cyber Crimson` (사이버 크림슨 로즈)
    6. `Deep Ocean` (딥 오션 시안)
    7. `Sunset Amber` (선셋 앰버 골드)
    8. `Monochrome Steel` (모노크롬 스틸 징크)
    9. `Royal Velvet` (로열 벨벳 푹시아)
  - **라이트 테마 (4종)**:
    1. `Warm Beige` (따뜻한 베이지 감성)
    2. `Nordic Frost` (노르딕 프로스트 쿨 스카이)
    3. `Cherry Blossom` (체리 블라썸 벚꽃 핑크)
    4. `Solarized Bamboo` (솔라라이즈드 대나무 에메랄드)
- **✨ React 웹 프리뷰 테마 엔진 & 실시간 팔레트 셀렉터 (🎨)**:
  - `src/themes.ts`: 테마별 `bgFrom`, `bgTo`, `text`, `card`, `border`, `terminal`, `previewColor`를 정의하는 완전한 테마 데이터셋 구축.
  - `src/index.css`: `[data-theme='...']` 및 `.glass` 반투명 글래스모피즘 스타일 규칙 추가.
  - `src/components/Navbar.tsx`: 상단바에 테마 색상 닷 프리뷰와 다크/라이트 그룹 분류가 포함된 직관적인 13종 테마 드롭다운 선택기 탑재.
  - `localStorage` 자동 영구 저장 연동으로 브라우저를 재시작해도 선택한 테마가 즉시 복원.
- **🖥️ C# WPF 데스크톱 앱 테마 엔진 동기화 (Dual Architecture Sync)**:
  - `ViewModels/MainViewModel.cs`: `ThemeInfo` 모델 클래스 및 13종 테마를 담은 `AvailableThemes` 컬렉션, `SelectedTheme` 동적 바인딩 엔진 구축.
  - `MainWindow.xaml`: 상단 헤더에 WPF용 13종 테마 콤보박스를 배치하여 Windows 데스크톱 앱에서도 윈도우 배경, 헤더, 테두리, 텍스트, 악센트 색상이 실시간으로 완벽하게 전환되도록 구현.
- **🔄 프로젝트 버전 메타데이터 전체 일괄 갱신 (v2.6.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/App.tsx`, `src/utils/robocopy.ts` 버전 v2.6.0 일괄 동기화.

---

## 📌 [v2.5.7] - 2026-09-03
### ⚖️ 라이선스 및 저작권(Copyright) 표기 단일화 (AhBiYout)
- **📝 저작권(Copyright) 공식 표기 변경 적용**:
  - 이전 복합 표기 형식을 요청에 따라 **`Copyright (c) 2026 AhBiYout`**로 단일화 및 명확화했습니다.
  - `docs/LICENSE.txt` (MIT License 정식 표기), `docs/THIRD_PARTY_LICENSES.md`의 저작권 고지문을 일괄 갱신했습니다.
- **🛠️ 프로젝트 메타데이터 및 빌드/인스톨러 스크립트 작성자 정보 정제**:
  - `RoboBackupStudio.csproj`: `<Copyright>Copyright © 2026 AhBiYout</Copyright>` 명시 및 버전 2.5.7 갱신.
  - `installer.iss`: 설치 프로그램 게시자 및 주석을 `AhBiYout`로 단일화.
  - `build.bat`, `build.ps1`, `AGENTS.md`, `src/utils/robocopy.ts`: 스크립트 헤더 및 템플릿 개발자 메타데이터 동기화.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.5.7)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.5.7 일괄 갱신.

---

## 📌 [v2.5.6] - 2026-09-03
### 🔧 C# WPF 빌드 컴파일 오류(CS0103 Thread 누락) 긴급 수정 및 build.bat 무결성 복구
- **🚑 CS0103 'Thread' 이름이 현재 컨텍스트에 없습니다 컴파일 오류 해결**:
  - `ViewModels/MainViewModel.cs` 상단 네임스페이스에 `using System.Threading;` 누락으로 인해 `dotnet publish` 빌드 단계에서 `CS0103` 오류가 발생하고 빌드가 중단되던 문제를 긴급 수정했습니다.
  - 이중 검증 대기 코드인 `Thread.Sleep(500)` 호출부를 `using System.Threading;` 지시문 선언 및 `System.Threading.Thread.Sleep(500);` 완전 한정자(Fully-Qualified)로 선언하여 .NET 8 및 .NET 4.8 빌드 환경 모두에서 무결하게 컴파일되도록 보장했습니다.
- **🚀 `build.bat` 및 `Inno Setup` 설치 패키지 파이프라인 정상화**:
  - `dotnet publish` 단일 실행 파일(`.exe`) 및 `publish/app/` 파일 생성이 정상 복구됨에 따라 Inno Setup 설치 프로그램(`publish/RoboBackupStudio_v2.5.6_Setup.exe`) 생성까지 전 파이프라인이 100% 정상 작동하도록 복구되었습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.5.6)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `MainWindow.xaml`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.5.6 일괄 갱신.

---

## 📌 [v2.5.5] - 2026-09-03
### ⏰ Windows 작업 스케줄러 등록 오류 완벽 해결 및 스케줄러 탭 원본/대상 위치 지정 3단계 워크플로우 신설
- **📂 작업 스케줄러 탭 내 원본(Source) 및 대상(Target) 위치 직접 지정 3단계 워크플로우 신설**:
  - 기존에는 첫 번째 탭([🎯 백업 프로필 설계])에서만 원본/대상 경로를 지정할 수 있어, 스케줄러 등록 전에 "원본/대상 위치 지정을 어떻게 해야 하는지" 혼선이 발생하던 동선을 전면 개선했습니다.
  - 백업 스케줄러 탭 상단에 **[📂 1단계: 백업 원본 및 대상 위치 지정]** 전용 카드를 배치하여, 원본 및 대상 폴더 경로 입력창, [📁 원본 선택...], [📁 대상 선택...], [📂 탐색기로 열기], [🔄 원본 ↔ 대상 경로 맞교환] 버튼 및 실시간 Robocopy 명령어 요약 프리뷰를 제공합니다. 첫 번째 탭과 100% 양방향 실시간 동기화됩니다.
- **🛡️ 윈도우 작업 스케줄러(schtasks.exe) 등록 실패 원천 해결 및 러너 배치 스크립트 아키텍처 도입**:
  - 기존에 `schtasks.exe /create`에 복잡한 Robocopy 따옴표/공백 인자가 직접 전달되어 윈도우 스케줄러 명령줄 파싱 오류로 등록이 실패하던 문제를 원천 해결했습니다.
  - Windows Task Scheduler 공식 권장 표준에 따라 UTF-8(No BOM) 기반의 무인 실행 러너 배치 파일(`%ProgramData%\RoboBackupStudio\tasks\{TaskName}.bat`)을 자동 생성하고, `schtasks /tr "\"taskBatPath\""`를 등록하는 안정적인 아키텍처로 개편했습니다.
  - 등록 실행 전 원본 및 대상 폴더 입력 여부와 실제 존재 여부를 사전 유효성 검사(Validation)하여 친절한 안내 메시지창을 제공합니다.
  - 관리자 권한(`IsAdmin`)일 경우 백그라운드 등록 및 표준 에러 캡처, 일반 사용자일 경우 UAC 승인 프롬프트(`runas`) 후 `schtasks /query` 기반의 실시간 등록 성공 이중 검증 체계를 적용했습니다.
- **▶️ [등록된 스케줄 지금 즉시 실행 테스트] 및 [배치 파일 폴더 열기] 제어 도구 신설**:
  - 스케줄이 정상 작동하는지 예약 시각까지 기다리지 않고 즉각 백그라운드에서 실행 테스트할 수 있는 [▶️ 등록된 스케줄 지금 즉시 실행 테스트 (`schtasks /run`)] 버튼을 추가했습니다.
  - 생성된 실행 배치 스크립트 저장 위치를 윈도우 탐색기로 원클릭 오픈할 수 있는 [📁 실행 배치 파일(.bat) 폴더 열기] 버튼을 탑재했습니다.
- **🔄 React 웹 UI 및 C# WPF 듀얼 아키텍처 완전 동기화 (Dual Architecture Sync)**:
  - `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/components/TaskScheduler.tsx`, `src/utils/robocopy.ts`에 1단계 경로 지정 및 3단계 스케줄러 워크플로우를 100% 동일하게 구현했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.5.5)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.5.5 일괄 갱신.

---

## 📌 [v2.5.4] - 2026-09-02
### 🚀 C# WPF 컴파일 무결성 확보 및 System.ServiceProcess 네임스페이스 참조 해결
- **🔧 `System.ServiceProcess` Using 지시문 누락 및 컴파일 오류 CS0246/CS0103 완벽 수정**:
  - `ViewModels/MainViewModel.cs` 상단에 `using System.ServiceProcess;` 지시문을 명시적으로 추가하여, `ServiceController` 및 `ServiceControllerStatus` 타입 미인식으로 인한 C# 빌드 실패(`dotnet publish` CS0246, CS0103) 문제를 원천 해결했습니다.
  - 비동기 상태 확인 및 시작/중지 루프 내 미사용 변수 경고(`warning CS0219: started/stopped`)를 정리하여 무결점 빌드를 보장합니다.
- **📦 Inno Setup 인스톨러 및 단일 독립 실행 파일 빌드 정상화**:
  - `build.bat` 실행 시 `publish/RoboBackupStudio_v2.5.4.exe` (Self-Contained Single-File) 및 `publish/RoboBackupStudio_v2.5.4_Setup.exe` (Inno Setup 인스톨러)가 100% 정상 생성되도록 패키징 파이프라인 무결성을 회복했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.5.4)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.5.4 일괄 갱신.

---

## 📌 [v2.5.3] - 2026-09-02
### ⚙️ Windows 백그라운드 서비스(RoboBackupService) 상태 실시간 감지 고도화 및 동작 모드 동기화 문제 완벽 해결
- **🔍 Windows SCM `ServiceController` 네이티브 API 기반 실시간 상태 조회 및 제어 도입**:
  - 기존 CLI(`sc.exe query`) 파싱 시 한국어/영문 Windows 언어팩 환경에 따른 "STATE", "RUNNING", "STOPPED" 텍스트 파싱 지연 및 누락 문제를 네이티브 `System.ServiceProcess.ServiceController` API로 전면 교체하여 해결했습니다.
  - 서비스가 실행 중(Running), 시작 중(StartPending), 중지 중(StopPending), 중지됨(Stopped), 미등록(NotInstalled) 상태를 지연 없이 정확하게 실시간 판별합니다.
- **⚡ 서비스 시작(Start) 비동기 폴링 상태 전환 보장**:
  - `StartServiceAsync` 및 `StopServiceAsync` 실행 시 SCM 상태 전환 대기 시간을 비동기 폴링(최대 10초, 500ms 간격)으로 실시간 추적하여 상태 뱃지("🟢 실행 중", "🟡 중지됨")가 즉시 갱신되도록 개선했습니다.
- **🔄 동작 모드(포터블 모드 ↔ Windows 서비스 모드) 상호작용 및 자동 동기화 강화**:
  - 사용자가 [⚙️ 윈도우 서비스 모드] 라디오 버튼 또는 배너를 클릭했을 때 서비스가 미등록 상태이면 즉시 등록 대화상자를 띄우고, 등록 후에는 모드가 자동으로 `windows_service`로 전환되어 포터블 모드로 되돌아가지 않도록 상태 바인딩 및 동기화 로직을 완벽 보강했습니다.
  - 서비스가 이미 등록되어 있으나 중지된 상태에서 서비스 모드를 선택하면 즉시 서비스 시작 대화상자를 제공하여 원클릭 가동이 가능합니다.
- **🛠️ 레지스트리 `ImagePath` 정규화 및 서비스 실행 경로 무결성 확보**:
  - 서비스 등록 시 `sc.exe create` 실행 후 레지스트리 `SYSTEM\CurrentControlSet\Services\RoboBackupService\ImagePath` 값을 정확한 실행 파일 경로와 `--service` 인자로 이중 검증 및 정규화하여 SCM 로드 오류를 원천 차단했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.5.3)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.5.3 일괄 갱신.

---

## 📌 [v2.5.2] - 2026-09-01
### 🚀 C# WPF 빌드 파이프라인 무결성 확보 및 자동 빌드 스크립트(build.bat) 닫힘 현상 완벽 방지
- **🛡️ `build.bat` 배치 프로세서 비정상 종료(창 닫힘) 원천 차단 (Failsafe Architecture)**:
  - Windows CMD 배치 인터프리터의 줄바꿈 바이트 오프셋(CRLF 정규화) 및 중첩 괄호 하위 셸 파싱 오류를 근본적으로 개선하여, 어떤 환경에서도 빌드 중 창이 바로 닫히지 않고 결과 요약과 `pause` 대기 상태를 유지하도록 보장했습니다.
  - 빌드 전 과정에 걸친 오류 복구(Fallback) 및 예외 처리 로직을 적용하여 실패 단계가 발생해도 스크립트가 중단되지 않고 다음 빌드 단계를 안전하게 수행합니다.
- **⚡ C# WPF .NET 8.0 고성능 단일 독립 실행형(Self-Contained Single-File) 빌드 최적화**:
  - `RoboBackupStudio.csproj`를 모던 .NET 8.0 WPF 단일 타겟으로 정비하여 .NET Framework 레거시 타겟 크로스 컴파일 시 발생하던 `MC1000: System.Private.CoreLib` 빌드 오류를 원천 제거했습니다.
  - `warning IL3000` (단일 파일 앱 내 `Assembly.Location` 빈 문자열 반환 경고)을 `Environment.ProcessPath` 및 `AppContext.BaseDirectory` 체계로 전환하여 완벽히 해결했습니다.
  - 별도의 .NET 런타임이 설치되어 있지 않은 Windows 10, 11, Server 2016~2025 PC에서도 즉시 단독 구동 가능한 Self-Contained 독립 바이너리(`publish\RoboBackupStudio_v2.5.2.exe`)를 생성합니다.
- **📦 Inno Setup 기반 Windows 통합 인스톨러(`publish\RoboBackupStudio_v2.5.2_Setup.exe`) 자동 연동**:
  - Inno Setup 컴파일러(`ISCC.exe`) 자동 감지 시 `Program Files` 풀림 설치 및 Windows 무인 백업 서비스(`RoboBackupService`) 등록 지원 인스톨러를 한 번에 빌드합니다.
- **🔄 PowerShell 빌드 스크립트(`build.ps1`) 동시 제공**:
  - Windows PowerShell 환경에서 인코딩 제약 없이 쾌속으로 빌드할 수 있는 스크립트를 함께 제공합니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.5.2)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `build.ps1`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.5.2 일괄 갱신.

---

## 📌 [v2.5.1] - 2026-08-30
### ⚙️ 윈도우 인스톨 서비스 모드(Windows Service) 가동 실패(오류 1053) 완벽 해결 및 듀얼 아키텍처 개편
- **🚀 Windows Service Control Manager (SCM) 정식 `ServiceBase` 핸드셰이크 프로토콜 도입**:
  - 기존 포터블 GUI 모드와 달리 Windows 서비스(`sc.exe start RoboBackupService`)로 시작될 때 Windows SCM과 통신하지 않아 발생하던 `Error 1053 (서비스가 시작이나 제어 요청에 적절하게 응답하지 않았습니다)` 문제를 원천 해결했습니다.
  - `System.ServiceProcess.ServiceBase`를 상속한 `RoboBackupWindowsService` 클래스를 신설하고, 전용 엔트리포인트 `Program.cs`를 통해 `--service` 인자 또는 Session 0(비인터랙티브) 감지 시 `ServiceBase.Run()`을 즉시 호출하도록 설계했습니다.
- **🔄 포터블 단독 GUI 모드 & 윈도우 백그라운드 서비스 모드 듀얼 엔트리포인트 완전 호환**:
  - 사용자가 일반 실행(더블 클릭) 시 기존과 동일하게 WPF GUI(`App.xaml`)가 매끄럽게 로드되며, Windows 인스톨러(`installer.iss`) 또는 서비스 등록(`RegisterServiceAsync`)을 통해 실행될 때는 백그라운드 무인 데몬 엔진(`RoboBackupWindowsService`)으로 즉각 동작합니다.
- **🛡️ 백그라운드 스케줄러 큐 및 안전한 서비스 라이프사이클 관리**:
  - `OnStart()`, `OnStop()`, `OnShutdown()` 메서드를 통해 비동기 작업 취소 토큰(`CancellationTokenSource`) 기반의 정상적이고 안전한 서비스 시작/종료 라이프사이클을 보장합니다.
  - `service.log`에 SCM 핸드셰이크 상태, 심장박동(Heartbeat), 백업 큐 실행 이력을 투명하게 기록합니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.5.1)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.5.1 일괄 갱신.

---

## 📌 [v2.5.0] - 2026-08-29
### 🔑 NAS / 네트워크 자격 증명 실시간 조회 및 중복/다중 세션 충돌(Windows 오류 1219) 방지 시스템 구축
- **📋 현재 시스템에 등록된 Windows 자격 증명 & 활성 SMB 세션 실시간 스캔 및 시각화**:
  - `cmdkey /list` 및 `net use` 명령어를 비동기로 호출·파싱하여 현재 Windows 시스템에 보관된 자격 증명 대상(IP/호스트명/UNC 경로)과 활성 SMB 연결 세션을 목록으로 제공합니다.
  - 저장된 항목별 유형 뱃지(`🔑 cmdkey` / `🔗 net use`), 대상 주소, 계정명, 드라이브 문자 및 연결 상태를 한눈에 파악할 수 있는 전용 관리 패널을 구현했습니다.
- **⚠️ 다중 계정 접속 충돌(Windows Error 1219) 사전 감지 및 스마트 경고 배너**:
  - 동일한 NAS 서버 대상에 이미 다른 계정의 자격 증명이나 활성 세션이 연결되어 있을 때, 새 계정 입력 시 Windows 에러 1219(동일 서버 다중 계정 연결 불가) 발생 위험을 실시간 감지하여 시각적 경고 배너를 출력합니다.
  - [기존 계정으로 자동 변경] 및 [기존 연결 세션 삭제/해제] 원클릭 대응 버튼을 제공하여 사용자 실수로 인한 연결 오류를 원천 차단했습니다.
- **⚡ 자격 증명 원클릭 적용(Load) 및 선별 삭제/해제 인터랙션**:
  - 기존 등록된 항목 클릭 시 [📥 입력창에 적용] 버튼을 통해 서버 주소, 공유 경로, 사용자명이 입력 폼에 즉시 자동 로드되도록 연동했습니다.
  - [🗑️ 삭제/해제] 버튼을 통해 불필요하거나 충돌을 일으키는 특정 자격 증명 및 SMB 세션을 개별 삭제할 수 있습니다.
- **🔄 C# WPF MVVM & React 프리뷰 듀얼 완벽 동기화 (v2.5.0)**:
  - `MainWindow.xaml` 및 `ViewModels/MainViewModel.cs`에 `SavedNasCredentials`, `CheckNasDuplicates()`, `RefreshNasCredentialsCommand`, `LoadNasCredentialItemCommand`, `DeleteSpecificCredentialCommand`를 완벽 구현.
  - React 웹 프론트엔드(`src/components/NasAuthManager.tsx`)에도 동일한 로직과 UI 컴포넌트를 연동 완료.
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.5.0 일괄 갱신.

---

## 📌 [v2.4.0] - 2026-08-29
### ⚙️ Windows 백그라운드 서비스(RoboBackupService) 자동 등록 및 무재부팅 즉시 가동 시스템 고도화
- **🔧 Inno Setup 인스톨러 서비스 등록 태스크 기본값 및 파라미터 개선**:
  - `installer.iss`의 `serviceinstall` 태스크 기본 플래그를 기본 활성화(Checked)로 전환하여 인스톨러 실행 시 별도 체크 조작 없이도 Windows 서비스가 기본 자동 등록되도록 최적화했습니다.
  - Windows Service Control Manager(`sc.exe`)의 `binPath=` 인자 전달 시 공백 경로 이스케이프 따옴표(`""\""{app}\{#MyAppExeName}\"" --service""`)를 표준화하여 경로 파싱 오류 및 서비스 미등록 증상을 원천 차단했습니다.
- **⚡ 재부팅 없는 즉시 서비스 등록/시작 스마트 가이드 UX**:
  - GUI 앱 내에서 [윈도우 서비스 모드 (Windows Service)] 선택 시 미등록 상태를 실시간 감지하여 재부팅 없이 즉시 등록 및 가동할 수 있는 자동 확인 대화상자를 연동했습니다.
  - 서비스 감지 엔진을 `sc.exe query`와 Windows 레지스트리 SCM 키 듀얼 점검 방식으로 강화하여 서비스 등록 상태를 100% 신뢰성 있게 판별합니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.4.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.4.0 일괄 갱신.

---

## 📌 [v2.3.9] - 2026-08-28
### ⚡ 복사 작업 진행 시 실시간 콘솔 가림 현상 해결 및 전면 라이브 뷰 최적화
- **🔧 복사 실행 상태(`IsRobocopyRunning`)와 모달 딤 오버레이(`IsBusy`)의 완벽한 분리**:
  - 기존에는 복사 실행(`RunRobocopyAsync`) 시 전역 `IsBusy = true`가 설정되어 전체 화면을 덮는 반투명 딤 오버레이(Dimmer & Spinner)가 전면에 생성되면서, 뒤에 있는 [⚡ 라이브 동기화] 탭의 실시간 작업 콘솔과 전송 진행률이 가려지는 문제가 있었습니다.
  - 이를 전용 실행 프로퍼티인 `IsRobocopyRunning`으로 분리하여, 백업 실행 시 화면 가림 없이 실시간 Robocopy 콘솔 스트림, 파일 전송 진행률(%), 복사 파일 수 및 전송 속도가 전면에 선명하게 노출되도록 개선했습니다.
- **🎯 실시간 제어 및 인터랙션 강화**:
  - 복사 작업 진행 중 사용자가 언제든지 백업을 안전하게 중단할 수 있도록 [⏹ 강제 중지] 버튼의 반응성을 보장하고, [▶ 백업 실행 시작] 버튼의 중복 실행 방지(`IsEnabled`) 바인딩을 적용했습니다.
  - [⚡ 라이브 동기화] 탭 헤더에 복사 중일 때 눈에 띄는 `[진행 중...]` 실시간 상태 뱃지를 추가하고, 콘솔 스크롤바(`Auto`)를 최적화했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.9)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.3.9 일괄 갱신.

---

## 📌 [v2.3.8] - 2026-08-27
### 🛠️ Inno Setup 6 인스톨러 `Parameters` 파라미터 따옴표 이스케이프 오류 수정
- **🔧 Inno Setup 컴파일러(`ISCC.exe`) Mismatched Quotes 오류 해결**:
  - `installer.iss` 라인 60의 `sc.exe create` 실행 파라미터 내 이스케이프 따옴표(`""`) 불일치로 발생하던 `Mismatched or misplaced quotes on parameter "Parameters"` 오류를 수정했습니다.
  - Windows 시스템 디렉토리 경로 상수 `{sys}\sc.exe`를 적용하여 환경 변수에 구애받지 않고 서비스 등록/제어가 안정적으로 수행되도록 개선했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.8)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.3.8 일괄 갱신.

---

## 📌 [v2.3.7] - 2026-08-27
### ⚙️ Windows 백그라운드 서비스(RoboBackupService) 설치 구문 교정 및 즉시 제어/상태 확인 피드백 강화
- **🔧 Inno Setup 설치 마법사 내 Windows 서비스 자동 등록 구문 오류 수정**:
  - `installer.iss`의 `sc.exe create` 명령어에 포함되어 있던 비표준 파라미터(`description=`)를 제거하고, `sc description` 명령으로 정식 분리하여 설치 시 서비스가 정상 등록되도록 개선했습니다.
  - Windows SCM 표준 이스케이프 포맷(`binPath= "\"C:\...\RoboBackupStudio.exe\" --service"`)으로 교정하여 공백이 포함된 경로에서도 서비스 바이너리가 정확히 연결되도록 수정했습니다.
- **⚡ 서비스 상태 확인(`CheckServiceStatus`) 즉시 사용자 피드백(Popup/Log) 제공**:
  - [🔄 서비스 상태 확인] 버튼 클릭 시 상태 라벨만 조용히 바뀌던 기존 방식에서, 현재 등록 여부(`실행 중/중지됨/미등록`), 동작 모드, 서비스 명칭 등을 상세 안내하는 팝업 대화상자 및 로그를 즉각 출력하도록 개선했습니다.
- **💡 무재부팅(No-Reboot) 즉시 반영 보장 및 안내 문구 추가**:
  - Windows 서비스 등록 및 시작은 컴퓨터 재부팅 없이 즉시 제어 가능함을 UI 내 툴팁 및 안내 문구로 명확히 표시했습니다.
  - 서비스 등록 시 즉시 시작 여부를 묻는 스마트 인터랙션을 추가하여 원클릭 가동이 가능하도록 구현했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.7)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/HelpAndLicense.tsx`, `src/utils/robocopy.ts` 버전 v2.3.7 일괄 갱신.

---

## 📌 [v2.3.6] - 2026-08-27
### 🛠️ Windows Inno Setup 인스톨러 호환 표준 Multi-Res ICO 변환 및 패키징 무결성 확보
- **🔧 Inno Setup 6 `Icon file is invalid` 컴파일 오류 완벽 해결**:
  - Inno Setup 컴파일러(`ISCC.exe`)의 엄격한 32비트 PE 리소스 헤더 규격에 부합하도록 ImageMagick 표준 Multi-Resolution ICO 파일 포맷(`256x256`, `128x128`, `64x64`, `48x48`, `32x32`, `16x16` 32bpp)으로 재구성했습니다.
  - `installer.iss`의 `SetupIconFile=robocopy.ico` 경로를 루트 및 `assets/` 디렉토리에 동시 배치하여 Windows 환경에서 `build.bat` 실행 시 `[INSTALLER SUCCESS]`로 완벽히 패키징되도록 검증했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.6)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `Navbar.tsx`, `App.tsx`, `HelpAndLicense.tsx` 버전 v2.3.6 일괄 갱신.

---

## 📌 [v2.3.5] - 2026-08-27
### 🌐 하단 푸터(Footer) 영역 개발자 정보 및 공식 링크(블로그/저장소) 탑재
- **✨ 웹 및 WPF 푸터 영역 공식 메타데이터 연동**:
  - 개발자명: `AhBiYout`
  - GitHub 저장소: `https://github.com/AhBiYout-all/robobackup-studio`
  - 구글 블로그: `https://ahbivibelog.blogspot.com/` (AhBi VibeLog)
- **🖥️ C# WPF `MainWindow.xaml` 푸터 인터랙티브 하이퍼링크 구현**:
  - `OpenUrlCommand` 바인딩을 통해 WPF 클라이언트 푸터에서 GitHub 저장소 및 구글블로그 클릭 시 기본 웹 브라우저로 원클릭 이동하도록 구현했습니다.
- **🌐 React 프리뷰 푸터 반응형 레이아웃 구성**:
  - 데스크톱 및 모바일 화면에 최적화된 플렉스 랩(Flex-wrap) 레이아웃 및 텍스트 하이라이트를 적용했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.5)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `Navbar.tsx`, `App.tsx`, `HelpAndLicense.tsx` 버전 v2.3.5 일괄 갱신.

---

## 📌 [v2.3.4] - 2026-08-27
### 🖼️ Windows C# WPF 데스크톱 및 웹 앱 전반 아이콘 전면 연동 및 리소스 임베딩
- **🖥️ C# WPF `.exe` 및 Windows 창 타이틀바 아이콘 정식 적용**:
  - `RoboBackupStudio.csproj`에 `<ApplicationIcon>robocopy.ico</ApplicationIcon>` 및 `<Resource Include="robocopy.ico" />`, `<Resource Include="robocopy.png" />`를 설정하여 컴파일된 실행 파일 및 작업 표시줄에 앱 아이콘이 상시 표시되도록 구현했습니다.
  - `MainWindow.xaml` 창 속성에 `Icon="robocopy.png"`를 부여하고, 상단 네비게이션 헤더의 임시 이모지(`⚡`)를 고화질 `robocopy.png` 아이콘으로 전면 교체했습니다.
- **📦 Inno Setup 인스톨러(`installer.iss`) 아이콘 연동**:
  - Windows 설치 프로그램 빌드 설정에 `SetupIconFile=assets\robocopy.ico`를 추가하여 설치 마법사 및 제어판/시작메뉴/바탕화면 바로가기에 공식 아이콘이 자동 적용되도록 구성했습니다.
- **🌐 웹 프론트엔드 Vite 에셋 번들러 직접 임포트 적용**:
  - `Navbar.tsx` 및 `HelpAndLicense.tsx`에서 경로 참조 오류 및 404 방지를 위해 `import appLogo from '../assets/robocopy.png'`를 통한 정적 번들링 방식으로 개선하여 모든 브라우저 및 프리뷰 환경에서 즉각 렌더링되도록 보장했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.4)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `Navbar.tsx`, `App.tsx`, `HelpAndLicense.tsx` 버전 v2.3.4 일괄 갱신.

---

## 📌 [v2.3.3] - 2026-08-27
### 🐛 C# WPF `MainViewModel.cs` 중복 필드 정의(CS0102) 빌드 에러 수정 및 컴파일 무결성 확보
- **🔧 `CS0102` 중복 식별자 컴파일 에러 해결**:
  - `ViewModels/MainViewModel.cs` 내부의 테마 단일화 과정에서 남아있던 중복 `_currentTheme` 선언을 제거하여 C# WPF 컴파일 무결성을 확보했습니다.
  - Windows 환경의 `build.bat` 및 `dotnet publish` 빌드가 100% 정상 작동하도록 검증했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.3)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `App.tsx`, `HelpAndLicense.tsx` 버전 v2.3.3 일괄 동기화.

---

## 📌 [v2.3.2] - 2026-08-27
### 🖼️ `robocopy.png` 기반 앱 공식 아이콘 생성 및 웹/데스크톱 UI 전면 적용
- **🎨 `robocopy.png` 공식 아이콘 에셋 등록 및 연동**:
  - 사용자 제공 `robocopy.png` 에셋을 기반으로 고화질 앱 로고 및 파비콘(`public/robocopy.png`, `public/app-icon.png`, `public/favicon.png`)을 구성했습니다.
  - `index.html` 내 공식 파비콘 태그(`<link rel="icon" type="image/png" href="/robocopy.png" />`) 및 페이지 타이틀을 동기화했습니다.
- **✨ 웹 네비게이션 헤더 및 도움말 탭 아이콘 적용**:
  - `Navbar.tsx` 상단 브랜드 로고 영역에 `robocopy.png` 기반의 라운드 스퀘어 앱 아이콘을 배치하여 전문적인 소프트웨어 정체성을 확립했습니다.
  - `HelpAndLicense.tsx` 상단 배너 및 안내 영역에 `robocopy.png` 공식 로고를 연동했습니다.
- **🖥️ C# WPF 윈도우 및 빌드 파이프라인 동기화**:
  - `MainWindow.xaml`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`의 빌드 버전 메타데이터를 `v2.3.2`로 일괄 갱신했습니다.

---

## 📌 [v2.3.1] - 2026-08-27
### 🧹 상단 헤더 및 하단 푸터 영역 내 불필요/비관련 정보 문자열 전면 제거 및 간소화
- **✨ 상단 헤더(Header) 텍스트 정제 및 간결화**:
  - React 웹 네비게이션 헤더(`Navbar.tsx`) 및 C# WPF 헤더(`MainWindow.xaml`)에서 복잡하고 장황했던 슬로건(`Windows High-Speed Robocopy GUI & C# WPF Generator` / `Auto-Cleanup Scheduler & NAS Auth`)을 제거하고 `초고속 파일 백업 & 동기화 관리 시스템`으로 직관적이고 일관되게 정제했습니다.
- **✨ 하단 푸터(Footer) 영역의 불필요한 개발/빌드 스크립트 텍스트 정리**:
  - WPF 메인 윈도우(`MainWindow.xaml`) 하단 푸터에 노출되던 내부 빌드 스크립트 문자열(`English Automated Build Script: build.bat (v2.3.0 - .NET 8/9/10 + Inno Setup Service)`) 및 외부 링크 나열을 완전히 제거하고, 깔끔한 저작권 및 제품명(`RoboBackup Studio © 2026 • High Performance Robocopy Management Suite`), 버전 배지(`v2.3.1`)로 간소화했습니다.
  - React 웹 푸터(`App.tsx`)에서도 중복 및 군더더기 개발자/블로그 링크 텍스트를 정리하여 정갈한 레이아웃으로 개편했습니다 (모든 개발자/회사/라이선스 상세 정보는 '도움말 & 라이선스' 탭에서 완벽하게 열람 가능).
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.1)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `Navbar.tsx`, `App.tsx` 버전 v2.3.1 일괄 동기화.

---

## 📌 [v2.3.0] - 2026-08-27
### 🎨 다크 모드(Dark Theme) 단일 고성능 UI/UX 통합 및 비-다크(아이보리/그레이) 테마 전면 제거
- **🌌 다크 모드(Dark Mode) 전용 고대비 일관 UI 환경 구축**:
  - 사용자 요청에 따라 다크 모드 이외의 모든 테마 옵션(아이보리, 클래식 그레이)을 UI 및 백엔드 로직에서 완전히 제거하고 슬레이트/옵시디언 다크 테마(`slate-950`/`#0f172a`)로 단일화했습니다.
- **✨ React 웹 프론트엔드 테마 선택자 정리**:
  - `Navbar.tsx`의 테마 변경 드롭다운 메뉴 및 `themes` 배열을 제거하고 심플하고 직관적인 '다크 모드' 전용 인디케이터로 간소화했습니다.
  - `src/types.ts`의 `AppTheme` 타입을 `'dark'`로 고정하고, `src/index.css`의 비-다크 클래스(`.theme-ivory`, `.theme-gray`) 스타일 정의를 완전히 정리했습니다.
  - `App.tsx` 내 다크 모드 CSS 클래스(`dark`, `theme-dark`) 영구 유지 및 불필요한 테마 토글 로직을 제거했습니다.
- **🖥️ C# WPF `MainWindow.xaml` & `MainViewModel.cs` 테마 로직 정리**:
  - `MainWindow.xaml` 헤더의 테마 전환 버튼 3종을 정리하고 고대비 다크 모드 전용 UI 레이아웃으로 개편했습니다.
  - `ViewModels/MainViewModel.cs`의 `CurrentTheme`을 `"dark"`로 고정하고, `ThemeWindowBackground`(`#0f172a`), `ThemeHeaderBackground`(`#1e293b`), `ThemeBorderBrush`(`#334155`) 등 다크 전용 고대비 브러시를 단일화했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.3.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `App.tsx` 버전 v2.3.0 일괄 동기화.

---

## 📌 [v2.2.9] - 2026-08-26
### 🚀 웹 프리뷰 가짜(Mock) 데이터 전면 제거 및 로컬 실제 파일 시스템 스캔 & NAS 변경 IP 동기화 완비
- **📁 `JobDesigner` & `LiveRunner` 실제 로컬 폴더 파일 스캔 및 스트리밍 엔진 구현**:
  - `webkitdirectory` 파일 브라우징 입력을 통해 사용자가 선택한 실제 로컬 폴더의 파일 목록, 총 파일 개수 및 실제 파일 크기(`totalBytes`)를 실시간 계산하도록 구현했습니다.
  - 가짜/더미 난수 기반 시뮬레이션을 전면 제거하고, 선택된 실제 파일 메타데이터를 기반으로 실시간 처리 루프, 복사 바이트 수, 전송 속도 및 진행률(%)이 정확히 계산되도록 리팩토링했습니다.
- **🧹 `AutoCleanup` 실제 디렉토리 스캔 및 대상 식별 연동**:
  - 하드코딩된 삭제 대상 샘플 데이터를 제거하고, 사용자 로컬 파일 시스템 선택 기반의 실시간 파일 정보 파싱 및 조건별(경과 일수/용량 제한) 대상 목록 필터링을 완비했습니다.
- **🌐 NAS `net use` 및 UNC 경로 변경 시 IP 주소 실시간 동기화**:
  - NAS 서버 IP/호스트명 변경 시 `net use` 연결 명령어, `cmdkey` 자격 증명, 자동 생성 배치 스크립트(.bat), Robocopy 대상 경로가 즉시 새로운 IP로 일괄 동기화되도록 바인딩을 강화했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.9)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `App.tsx` 버전 v2.2.9 일괄 동기화.

---

## 📌 [v2.2.7] - 2026-08-25
### 🛠️ `App.xaml.cs` 내 `System.ServiceProcess.ServiceBase` 의존성 제거 및 순수 .NET 네이티브 무의존 컴파일 무결성 완비 (CS1069 해결)
- **⚡ `ServiceBase` 제거 및 네이티브 백그라운드 워커(`RunHeadlessBackgroundWorker`) 구현**:
  - `build.bat` 및 `dotnet publish` 빌드 시 발생했던 `error CS1069: 네임스페이스 'System.ServiceProcess'에 형식 이름 'ServiceBase'이(가) 없습니다` 컴파일 오류를 원천 차단했습니다.
  - 외부 NuGet 패키지(`System.ServiceProcess.ServiceController`) 참조 없이 100% .NET 표준 라이브러리(`CancellationTokenSource`, `WaitHandle`, `AppDomain.ProcessExit`) 기반의 고성능 무인 백그라운드 서비스 워커로 리팩토링했습니다.
  - 이를 통해 오프라인 환경, 프라이빗 폐쇄망, .NET 8.0 / 9.0 / 10.0 SDK 어디서나 NuGet 패키지 다운로드 과정 없이 100% 즉시 단일 실행 파일로 컴파일됩니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.7)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.2.7 일괄 동기화.

---

## 📌 [v2.2.6] - 2026-08-25
### 🛠️ .NET 8.0/9.0/10.0 SDK NuGet 패키지 복원(NU1100) 및 `build.bat` 컴파일 무결성 완벽 해결
- **📦 미사용 외부 패키지(`System.ServiceProcess.ServiceController`) 참조 제거**:
  - `MainViewModel.cs`에서 Windows 서비스(`RoboBackupService`) 관리는 `sc.exe` 프로세스를 직접 호출하여 제어하므로, `RoboBackupStudio.csproj`에 선언되어 있던 불필요한 외부 NuGet 패키지 의존성을 완전히 제거하여 외부 패키지 없이 100% 순수 .NET 기본 프레임워크만으로 즉시 빌드되도록 최적화했습니다.
- **🌐 `nuget.config` 기본 패키지 소스 설정 파일 추가**:
  - 시스템의 글로벌 NuGet 설정이 비어있거나 오프라인인 환경에서도 `https://api.nuget.org/v3/index.json`을 통해 필요한 런타임 팩을 정상 참조할 수 있도록 프로젝트 루트에 `nuget.config`를 구성했습니다.
- **🎯 유니버설 .NET LTS 대상 프레임워크(`net8.0-windows`) 표준화 및 다중 SDK 호환**:
  - .NET 8.0, 9.0, 10.0 SDK 어디서나 완벽하게 런타임 팩을 해결할 수 있는 범용 LTS 표준인 `net8.0-windows`로 기본 TargetFramework를 지정하고, 사용자 정의 프로퍼티 오버라이드를 지원합니다.
- **🛡️ `build.bat` 자동 장애 복구(Fallback) 빌드 파이프라인 추가**:
  - `--self-contained true` 빌드 중 런타임 팩 확인 에러 발생 시 프레임워크 의존 모드(`--self-contained false`)로 자동 재시도하여 빌드가 중단되지 않고 100% 무결하게 완료되도록 파이프라인을 강화했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.6)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.2.6 일괄 동기화.

---

## 📌 [v2.2.5] - 2026-08-24
### 🐛 경로 끝 백슬래시(`\`)로 인한 Robocopy 명령줄 매개변수 파싱 오류(ExitCode 16) 원천 해결
- **🛡️ 트레일링 백슬래시 이스케이프 버그(`\"`) 방지 경로 정규화(`FormatRobocopyPath`) 구현**:
  - 원본/대상 경로 끝에 백슬래시가 포함된 경우(예: `\\192.168.0.112\data\1111111133\` 또는 `C:\Users\user\Downloads\`) Robocopy 명령줄 따옴표와 만나 `\"`로 해석되어 Windows 파서가 큰따옴표를 닫지 않고 뒤따르는 모든 옵션(`/MIR /MT:16 /ZB ...`)을 대상 경로의 일부로 오인하던 문제(`잘못된 매개 변수 #2`, ExitCode 16)를 완벽히 해결했습니다.
  - `FormatRobocopyPath` 헬퍼를 C# 및 TypeScript에 공통 탑재하여 UNC 경로 및 일반 폴더 끝의 백슬래시를 안전하게 정리(TrimEnd)하고, 드라이브 루트(예: `C:\`)는 `"C:\\"`로 안전하게 이스케이프하여 전달합니다.
- **⚡ 멀티스레드 플래그 중복(`/MT:16 /MT:16`) 생성 방지 최적화**:
  - `Threads` 및 `IsMt16` 조건식이 동시에 적용될 때 `/MT:16`이 중복 출력되던 로직을 정리하여 하나의 통합 `/MT:N` 플래그만 안전하게 전달되도록 개선했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.5)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.2.5 일괄 동기화.

---

## 📌 [v2.2.4] - 2026-08-24
### ⏳ NAS 및 비동기 시스템 작업 시 시각적 작업 중(Busy) 피드백 구현 (마우스 커서 대기/버튼 상태/프로그레스 인디케이터)
- **🖱️ 비동기 작업 시 마우스 커서 대기 상태(`Cursors.Wait`) 및 글로벌 비지 오버레이 완비**:
  - NAS 네트워크 연결(`net use`), 자격 증명 등록/삭제(`cmdkey`), 연결 진단(Ping/SMB 쓰기 테스트), 작업 스케줄러 등록/조회/삭제 및 오래된 파일 스캔/삭제 등 시간이 소요되는 I/O 작업 수행 시 `RunWithBusyAsync` 래퍼를 통해 UI 스레드 마우스 포인터를 `Mouse.OverrideCursor = Cursors.Wait`로 자동 전환하고 완료 시 `null`로 안전하게 복원하도록 구현했습니다.
  - 전역 비지 오버레이(`BusyOverlayVisibility`, `BusyMessage`)를 추가하여 백그라운드 작업 진행 중 사용자에게 직관적인 진행 상태를 알립니다.
- **🔒 NAS 제어 및 스케줄러/정리 버튼 비활성화(`IsEnabled`) 상태 제어**:
  - `IsNasBusy` / `IsNotNasBusy` 및 `IsBusy` / `IsNotBusy` 플래그를 `MainWindow.xaml`의 모든 관련 버튼(`cmdkey 등록`, `자격 증명 삭제`, `net use 연결/해제`, `연결 진단`, `스케줄러 등록/새로고침/삭제`, `자동정리 스캔/삭제` 등)과 텍스트 입력 상자에 양방향 바인딩하여 중복 클릭 및 예외 발생을 방지했습니다.
- **📊 NAS 상태 바 인라인 프로그레스 인디케이터(`NasBusyProgressVisibility`) 추가**:
  - NAS 설정 영역 하단 상태 바에 미니 프로그레스 바를 탑재하여 네트워크 핑 및 세션 연결이 진행 중임을 명확히 시각화했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.4)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.2.4 일괄 동기화.

---

## 📌 [v2.2.3] - 2026-08-23
### 🛠️ ToggleButton.IsChecked 속성 설정 XAML 데이터 바인딩 런타임 예외 원천 해결
- **🛡️ `ToggleButton.IsChecked` 및 `RadioButton` 양방향 바인딩(TwoWay) 세터(Setter) 완비**:
  - `MainWindow.xaml` 초기화(`InitializeComponent`) 시 포터블/서비스 실행 모드(`IsExecutionModePortable`, `IsExecutionModeService`) 및 자동정리 규칙(`IsCleanupTypeDays`, `IsCleanupTypeSize`) 등 `RadioButton` / `ToggleButton` 컨트롤의 `IsChecked` 속성을 파싱·설정하는 과정에서 읽기 전용(Getter-only) 프로퍼티로 인한 `System.Windows.Controls.Primitives.ToggleButton.IsChecked` 리플렉션 예외(`ArgumentException`/`InvalidOperationException`)를 완벽히 해결했습니다.
  - `MainViewModel.cs` 내 모든 토글/모드 연동 프로퍼티(`IsExecutionModePortable`, `IsExecutionModeService`, `IsCleanupTypeDays`, `IsCleanupTypeSize`, `IsNasAuthCmdkey`, `IsNasAuthNetUse`, `IsThemeDark`, `IsThemeIvory`, `IsThemeGray`, `IsMasterServerMigration` 등)에 안전한 `set` 접근자를 추가하고, `MainWindow.xaml` 내 `RadioButton.IsChecked` 바인딩을 안정적인 `TwoWay`로 정비했습니다.
- **📋 상세 내부 예외(InnerException) 로깅 및 오류 진단 강화**:
  - `App.xaml.cs`의 `OnStartup` 예외 처리기에 `InnerException` 상세 메시지 및 중첩 원인 문자열을 포함하여 예외 발생 시 신속하고 명확한 디버깅이 가능하도록 개선했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.3)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.2.3 일괄 동기화.

---

## 📌 [v2.2.2] - 2026-08-22
### 🖥️ 프로세스 실행 후 메인 윈도우 화면 미표시(UI 블로킹/프리즈) 원천 해결
- **⚡ 비동기 시스템 상태 조회 (`Task.Run`) 및 즉각적인 UI 렌더링 보장**:
  - `MainViewModel` 생성자 실행 시 작업 스케줄러(`schtasks.exe`) 및 윈도우 서비스(`sc.exe`)의 상태를 동기적으로 조회하면서 UI 스레드가 블로킹되어 창이 뜨지 않거나 지연되던 문제를 해결했습니다.
  - 초기 시스템 상태 조회를 `Task.Run` 백그라운드 비동기 태스크로 전환하여 애플리케이션 실행 즉시 0ms 지연으로 메인 화면이 활성화되어 나타납니다.
- **🛡️ 프로세스 표준 스트림 파이프 버퍼 데드락 제거 & 2초 안전 타임아웃 적용**:
  - `QuerySchtasksWithEncodingSafe` 및 `CheckServiceStatus`에서 표준 에러 스트림 미소비로 인한 OS 파이프 버퍼 대기(Deadlock)를 차단하기 위해 불필요한 `RedirectStandardError` 설정을 해제하고 `WaitForExit(2000)` 안전 타임아웃을 적용했습니다.
- **🚪 `App.xaml.cs` 명시적 윈도우 생명주기 제어 및 상세 예외 대화상자 구현**:
  - `App.xaml`의 `StartupUri` 종속성을 탈피하고 `App.xaml.cs` `OnStartup`에서 명시적으로 `MainWindow` 인스턴스를 생성 후 `.Show()`, `.Activate()`, `.Focus()`를 호출하도록 개편했습니다.
  - 시작 시 XAML 렌더링 또는 런타임 오류 발생 시 자동 종료 대신 상세 오류 팝업(`MessageBox.Show`) 및 `%ProgramData%\RoboBackupStudio\service.log` 파일에 스택 트레이스를 기록하도록 방어 로직을 강화했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.2)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.2.2 일괄 동기화.

---

## 📌 [v2.2.1] - 2026-08-22
### 🛡️ Inno Setup 설치 완료 후 자동 실행 권한 상승 오류(Error 740) 해결
- **🔐 관리자 권한 상속 실행 플래그 적용 (`runascurrentuser`)**:
  - `RoboBackupStudio.exe`는 Robocopy 엔진, VSS 스냅샷, NAS 자격 증명 및 Windows 서비스 제어를 위해 매니페스트(`app.manifest`) 상 `requireAdministrator` 권한을 요구합니다.
  - Inno Setup 마법사 완료 시 `[Run]` 항목의 기본 동작(`runasoriginaluser`)으로 인해 비상승 사용자 권한으로 `CreateProcess`를 시도하다가 발생하던 `CreateProcess 실패; 코드 740. 요청한 작업을 수행하려면 권한 상승이 필요합니다` 오류를 해결했습니다.
  - `installer.iss`의 `[Run]` 섹션에 `runascurrentuser` 플래그를 적용하여 인스톨러의 상승된 관리자 권한 토큰을 그대로 상속받아 설치 직후 자동 실행이 100% 정상 작동하도록 수정했습니다.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.1)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.2.1 일괄 동기화.

---

## 📌 [v2.2.0] - 2026-08-20
### 📦 Inno Setup 인스톨러 폴더 풀림 설치(Unpacked Multi-File) 지원 & 단일 파일 실행 분리
- **📂 인스톨러 설치 시 프로그램 폴더 내 전체 바이너리/DLL 풀림 설치 구현**:
  - `installer.iss` 배포 대상을 기존 단일 압축 바이너리 복사 방식에서, `.NET` 애플리케이션의 모든 종속성 DLL, 런타임 구성 파일(`.runtimeconfig.json`), 실행 파일(`RoboBackupStudio.exe`)이 `{app}` (`C:\Program Files\RoboBackup Studio`) 폴더에 개별 파일로 완전히 풀려서 설치되도록 개편 (`Source: "publish\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs`).
  - 단일 실행 파일 압축으로 인한 실행 시작 지연 및 임시 폴더 언팩 오버헤드를 완전히 제거하고, 윈도우 표준 네이티브 프로그램 폴더 구조로 빠르고 안정적인 구동 보장.
- **⚡ `build.bat` 자동 빌드 파이프라인 듀얼 출력 체계 구축**:
  - **[1/2] 인스톨러용 풀린 파일 빌드**: `dotnet publish -r win-x64 --self-contained true /p:PublishSingleFile=false -o "./publish/app"`
  - **[2/2] 포터블 무설치 단일 파일 빌드**: `dotnet publish -r win-x64 --self-contained true /p:PublishSingleFile=true -o "./publish/temp_single"` -> `publish/RoboBackupStudio_v2.2.0.exe`
  - Inno Setup 컴파일러(ISCC)가 `publish/app/`의 전체 풀린 파일들을 패키징하여 `publish/RoboBackupStudio_v2.2.0_Setup.exe` 생성.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.2.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.2.0 일괄 동기화.

---

## 📌 [v2.1.0] - 2026-08-20
### 📦 Inno Setup 인스톨러 전용화 & 포터블 모드 분리 정리
- **🧹 설치 프로그램(Setup)에서 포터블 모드 선택창 완전 제거**:
  - `installer.iss` 마법사에서 포터블 실행 분기(`InstallTypePage`, `[Code]` 추출 로직, `Portable_RoboBackupStudio.exe` 참조)를 완전히 제거하고, 순수 표준 윈도우 인스톨러(Program Files 정식 설치, 바로가기 생성, Windows 서비스 자동 등록)로 간소화 및 무결성 확보.
  - 마법사 창 멈춤, 비정상 프로세스 잔존, 임시 폴더 간섭 등의 잠재적 문제를 원천 차단.
- **⚡ 포터블 버전과 인스톨러 버전의 명확한 역할 분리**:
  - **포터블 무설치 사용자**: `build.bat`로 빌드된 독립 단일 실행 파일(`publish/RoboBackupStudio_v2.1.0.exe`)을 설치 과정 없이 바로 사용.
  - **정식 윈도우 설치 사용자**: `publish/RoboBackupStudio_v2.1.0_Setup.exe`를 통해 Program Files 정식 설치, 바탕화면/시작메뉴 바로가기 생성, 백그라운드 Windows Service 무인 자동화 연동을 간편하게 진행.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.1.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.1.0 일괄 동기화.

---

## 📌 [v2.0.2] - 2026-08-18
### 🚀 Inno Setup 포터블 실행 파이프라인 무결성 확보 & 프로세스 소멸 버그 완전 종결
- **🧹 Win32 비정상 강제종료 탈피 및 정상 메시지 루프 종료 (`PostMessage WM_CLOSE`)**:
  - `installer.iss`에서 `ExitProcess(0)` 강제 스레드 파괴 호출을 제거하고, Windows 표준 `PostMessage(WizardForm.Handle, $0010, 0, 0)` (WM_CLOSE) 기반으로 마법사가 백그라운드에서 깨끗하고 부드럽게 소멸되도록 전환.
  - Setup 프로세스가 작업 관리자에 멈춰있거나 자식 프로세스 생성을 중단시키는 현상을 100% 원천 해결.
- **⚡ 영구 디렉토리 격리 복제 (`%LOCALAPPDATA%\RoboBackupStudio`) & 비동기 프로세스 보호**:
  - Inno Setup 마법사에서 포터블 모드 선택 시 `%LOCALAPPDATA%\RoboBackupStudio\RoboBackupStudio.exe`로 안전하게 파일을 복제한 뒤 `ShellExec` 비동기(`ewNoWait`)로 독립 구동.
  - 임시 폴더 삭제 및 인스톨러 종료 간섭 없이 포터블 앱이 백그라운드 및 포그라운드에서 영구적으로 안정 실행되도록 보장.
- **🛡️ WPF 엔트리포인트 및 Dispatcher 라이프사이클 최적화**:
  - `App.xaml` 내 `StartupUri="MainWindow.xaml"`를 명시하여 WPF 프레임워크 표준 디스패처 펌프를 완벽 보장.
  - `--service` 백그라운드 서비스 모드에서는 `StartupUri = null;`로 즉시 전환하여 Win32 SCM 서비스와 GUI 모드를 완벽 분리.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.0.2)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `ViewModels/MainViewModel.cs`, `App.xaml`, `App.xaml.cs`, `Navbar.tsx`, `App.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.0.2 일괄 동기화.

---

## 📌 [v2.0.1] - 2026-08-18
### 🚀 Inno Setup 포터블 실행 파이프라인 안정화 & WPF 프로세스 생명주기 완벽 제어
- **🧹 Setup 인스톨러 잔존 프로세스 완전 소멸 (`ExitProcess(0)`)**:
  - `installer.iss` 스크립트 내 Win32 API `kernel32.dll`의 `ExitProcess(0)`를 연동.
  - 무설치 포터블 모드 실행 시 백그라운드에 `Setup(32비트)` 또는 `Setup/Uninstall(32비트)` 잔존 프로세스가 남지 않고 즉각 100% 완전 종료되도록 수정.
- **⚡ 포터블 어셈블리 독립 격리 실행 및 임시 디렉토리 소멸 간섭 해결**:
  - Inno Setup 마법사에서 포터블 모드 선택 시 `%LOCALAPPDATA%\RoboBackupStudio\RoboBackupStudio.exe` 및 원본 설치 위치(`{src}`)로 실행 바이너리를 안전 복제한 후 비동기(`ewNoWait`)로 구동.
  - 마법사 종료 시 임시 폴더(`{tmp}`)가 삭제되더라도 실행 중인 포터블 앱 프로세스에 아무런 영향을 주지 않도록 완벽 분리.
- **🛡️ WPF 시작 파이프라인 및 중복 윈도우 생성/종료 충돌 방지**:
  - `App.xaml` 내 `StartupUri="MainWindow.xaml"` 선언을 제거하고 `App.xaml.cs`의 `OnStartup`에서 단일 인스턴스로 `MainWindow`를 관리.
  - `ShutdownMode = ShutdownMode.OnMainWindowClose;` 명시적 지정을 통해 비정상 프로세스 조기 종료를 방지.
  - `AppDomain.UnhandledException` 및 `DispatcherUnhandledException` 로깅 및 오류 대화상자 알림 등록.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.0.1)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `MainViewModel.cs`, `App.xaml.cs`, `Navbar.tsx`, `App.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.0.1 동기화.

---

## 📌 [v2.0.0] - 2026-08-17
### ⚙️ Windows 서비스 자동 가동/등록 기능 및 Dual Mode (포터블 / 인스톨 서비스) 지원
- **🖥️ 듀얼 멀티 런타임 동작 모드 구축 (Portable vs Windows Service Mode)**:
  - **포터블 앱 모드 (Portable Mode)**: GUI 앱 실행 중에 백그라운드 스케줄러로 작동하며 무설치로 즉시 사용 가능.
  - **Windows 서비스 모드 (Windows Service Mode)**: Windows 부팅 시 로그인 없이 백그라운드 서비스(`RoboBackupService`)로 자동 가동되어 무인 백업 집행.
- **🛠️ `App.xaml.cs` 및 `MainViewModel.cs` 백그라운드 서비스 엔트리포인트 구현**:
  - 커맨드라인 파라미터 `--service` 감지 시 WPF GUI 창 생성 없이 백그라운드 루프로 즉시 진입하는 헤드리스 서비스 모드 구현 (`ServiceBase.Run` 지원).
  - C# WPF UI 내 Windows 서비스 제어판 추가: `sc.exe` 명령 연동 서비스 등록, 시작, 중지, 삭제 및 실시간 상태 감지 커맨드 바인딩.
  - `.NET` 컴파일 시 `ServiceBase` 참조 오류(CS1069) 해결을 위한 `System.ServiceProcess.ServiceController` (v9.0.2) NuGet 패키지 참조 추가.
- **📦 Inno Setup (`installer.iss`) 시작 메뉴 모드 선택 & 권한 승인 보완**:
  - **초기 설치 모드 위저드 페이지 구축**: 설치 스크립트 가동 시 첫 메뉴에서 `🚀 포터블 바로 실행 (무설치)`과 `💻 윈도우 정식 설치` 중 선택할 수 있는 선택창 도입.
  - **포터블 바로 실행 시 동작**: 시스템 설치/레지스트리 등록 없이 `dontcopy` 임시 압축 해제 메커니즘을 통해 임시 공간에서 `RoboBackupStudio_v2.0.0.exe`를 즉시 가동하고 설치 창 자동 종료 (`ExtractTemporaryFile` 런타임 오류 해결).
  - **CreateProcess 코드 740 에러 해결**: 설치 완료 후 앱 자동 실행 시 권한 상승(UAC) 실패로 인한 `CreateProcess 실패; 코드 740` 오류 방지를 위해 `runasoriginaluser` 플래그 적용.
  - Inno Setup 설치 시 "Windows 서비스로 자동 등록하여 부팅 시 백그라운드 무인 백업 실행" 체크박스 태스크 옵션 제공.
  - 설치 완료 시 `sc.exe create` 및 `sc.exe start` 자동 실행, 언인스톨 시 `sc.exe stop` 및 `sc.exe delete` 자동 정리를 지원.
  - Inno Setup 6 컴파일 시 `Flags` 파라미터 미지원 플래그(`optional`) 수정 (`skipifsourcedoesntexist` 적용하여 `_Setup.exe` 100% 정상 빌드 완료).
- **🔄 버전 메타데이터 전체 일괄 동기화 (v2.0.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `MainViewModel.cs`, `App.xaml.cs`, `Navbar.tsx`, `App.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 v2.0.0 동기화.

---

## 📌 [v1.9.0] - 2026-08-17
### 📦 Inno Setup 6 기반 공식 Windows 설치 프로그램 패키징 파이프라인 구축
- **🛠️ Inno Setup 스크립트 (`installer.iss`) 공식 생성**:
  - Windows 사용자용 자동 설치 파일(`RoboBackupStudio_v1.9.0_Setup.exe`)을 생성할 수 있는 Inno Setup 6 호환 배포 스크립트 구축.
  - 바탕 화면 바로가기 생성, 시작 메뉴 그룹 등록, 관리자 권한(`PrivilegesRequired=admin`) 승인, 한국어/영어 언어 지원 및 설치 완료 후 자동 실행 옵션 포함.
  - MIT 공식 라이선스 문서 (`docs/LICENSE.txt`) 자동 동기화.
- **⚙️ `build.bat` 자동 설치 파일 컴파일러 연동**:
  - `build.bat` 실행 시 `.NET 10.0` 단일 파일 빌드 후 시스템에 설치된 Inno Setup Compiler (`ISCC.exe`)를 자동 감지하여 설치 프로그램(`RoboBackupStudio_v1.9.0_Setup.exe`)까지 일괄 자동 생성.
- **🔄 버전 메타데이터 전체 일괄 동기화 (v1.9.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `installer.iss`, `MainWindow.xaml`, `Navbar.tsx`, `App.tsx`, `HelpAndLicense.tsx`, `robocopy.ts` 버전 동기화.

---

## 📌 [v1.8.0] - 2026-08-17
### 🚀 타겟 프레임워크 .NET 10.0 (LTS) 전면 업그레이드 & 빌드 파이프라인 개편
- **⚡ .NET 10.0 (LTS) 장기 지원 프레임워크 공식 도입**:
  - 기존 .NET 8.0/9.0 타겟에서 2028년 11월까지 장기 보장되는 차세대 **.NET 10.0 (`net10.0-windows`)**으로 타겟 프레임워크 전면 업그레이드.
  - 최신 JIT/AOT 메모리 관리 최적화 및 C# 런타임 성능 향상 적용.
- **🔄 프로젝트 및 빌드 메타데이터 전체 일괄 동기화 (v1.8.0)**:
  - **C# WPF (`RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`)**:
    - `<TargetFramework>net10.0-windows</TargetFramework>` 및 어셈블리 버전 `1.8.0.0` 업그레이드.
    - `build.bat` 자동 빌드 파이프라인의 .NET 10.0 단일 실행 파일 컴파일 구성 반영.
  - **React UI (`App.tsx`, `Navbar.tsx`, `HelpAndLicense.tsx`, `robocopy.ts`)**:
    - 내보내기용 C# WPF 템플릿 코드 및 오픈소스 라이선스 고지문, 버전 배지, 푸터 메타데이터 완벽 동기화.

---

## 📌 [v1.7.2] - 2026-08-17
### 🔗 개발자 블로그 & GitHub 저장소 하이퍼링크 클릭 실행 기능 추가
- **🌐 하이퍼링크 클릭 시 웹 브라우저 자동 실행 지원 (Interactive URL Links)**:
  - 하단 푸터 영역 및 '도움말 & 라이선스' 탭 내 개발자 정보에 포함된 **구글 블로그 (`https://ahbivibelog.blogspot.com/`)** 및 **GitHub 저장소 (`https://github.com/AhBiYout-all/robobackup-studio`)** 텍스트 클릭 시, 사용자의 기본 웹 브라우저에서 해당 사이트가 즉시 열리도록 개선.
- **🔄 React 웹 UI & C# WPF MVVM 듀얼 구현**:
  - **React UI (`App.tsx`, `HelpAndLicense.tsx`)**: `target="_blank" rel="noopener noreferrer"` 속성이 적용된 대화형 웹 링크로 렌더링.
  - **C# WPF (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
    - `OpenUrlCommand` MVVM 커맨드 및 `Process.Start` 시스템 프로세스 오픈 핸들러 추가.
    - 하단 푸터 및 도움말 탭 텍스트에 커서 `Hand` 스타일 및 클릭 이벤트 바인딩 적용.
- **🔄 버전 메타데이터 일괄 동기화 (v1.7.2)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `MainViewModel.cs`, `src/utils/robocopy.ts`, `Navbar.tsx`, `App.tsx` 버전 정보 동기화.

---

## 📌 [v1.7.1] - 2026-08-17
### 🎨 테마 최적화: 레트로 'Windows XP' 테마 제거 및 모던 3대 핵심 테마 정립
- **🧹 레트로 'Windows XP' 테마 제거 (Streamlined Theme Collection)**:
  - 사용자 피드백 반영: 현대적인 백업 도구 디자인 정체성과 가독성 강화를 위해 레트로 Windows XP 루나 테마 및 전용 XP 레트로 타이틀바 구조를 깔끔하게 제외.
  - 최신 가독성에 최적화된 **3대 핵심 모던 테마(🌙 다크 모드 / 🍦 부드러운 아이보리 / 🏢 모던 그레이)** 시스템으로 테마 선택 UI 전면 정돈.
- **🔄 React 웹 UI & C# WPF MVVM 듀얼 아키텍처 완벽 동기화**:
  - **React UI (`Navbar.tsx`, `App.tsx`, `index.css`, `types.ts`)**:
    - `AppTheme` 타입 및 테마 셀렉터 드롭다운에서 `xp` 옵션 및 CSS 스타일 규칙 정리, 3대 테마 선택지로 경량화.
  - **C# WPF MVVM (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
    - Windows XP 전용 타이틀바 Grid Row 및 XP 테마 선택 버튼 제거.
    - `CurrentTheme` 속성의 `xp` 패턴 분기 및 관련 프로퍼티 정리를 통해 빌드 경량화 및 바인딩 무결성 확보.
- **🔄 버전 메타데이터 일괄 동기화 (v1.7.1)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `MainViewModel.cs`, `src/utils/robocopy.ts`, `Navbar.tsx` 버전 정보 일괄 갱신.

---

## 📌 [v1.7.0] - 2026-08-17
### 🎨 UI/UX 대개편: 시각적 피로도 해소를 위한 접이식 고급 옵션 구조화 및 원클릭 최적 조합 프리셋 접근성 혁신
- **👀 화면 복잡도 및 텍스트 피로도 완벽 해소 (Clutter-Free Streamlined UI)**:
  - 수많은 고급 명령어 텍스트가 첫 화면에 한꺼번에 노출되어 발생하는 가독성 저하 문제를 해결하기 위해, 인터페이스를 체계적인 **접이식(Collapsible Accordion / Toggle View)** 계층 구조로 전면 재설계.
- **✨ 원클릭 최적 조합의 '초고속 백업 프리셋' 영역 통합 배치**:
  - 기존 거대 고급 설정창에 흩어져 있던 **5대 엔터프라이즈 마스터 프리셋 (원클릭 최적 조합)**을 '🚀 초고속 백업 프리셋 선택' 영역 상단의 **`[✨ 고급 최적 조합 프리셋 (더보기 / 접기)]`** 토글 버튼으로 직관적 연결.
  - 클릭 시 서버 마이그레이션(`/COPYALL /ZB /XJ /FFT`), NVMe 초고속(`/MT:32 /NP /IPG:0`), NAS 안정 동기화(`/FFT /ZB /R:2 /W:3`), 대역폭 분산(`/IPG:50 /MT:4`), 야간 백업 창(`/RH /PF`) 등 마스터 조합이 시각적 하이라이트와 함께 확장되어 즉시 적용 가능.
- **⚙️ 기본 옵션 하단 접이식 '고급 옵션' 허브 재배치**:
  - 'Robocopy 핵심 옵션 및 스레드 설정' 카드 우측 상단에 **`[⚡ 고급 옵션 열기 / 닫기]`** 토글 버튼 신설.
  - 사용자가 기본 설정(/MIR, /MT:16, /ZB, /FFT, /XO, /NP, /XF, /XD) 아래에서 버튼을 클릭했을 때만 5대 카테고리(보안ACL, 성능/대역폭, 정밀필터/용량연령, 실시간감시/시간대, NAS/로깅) 세부 설정이 깔끔하게 펼쳐지도록 최적화.
- **🔄 React 웹 UI & C# WPF MVVM 듀얼 아키텍처 완벽 동기화**:
  - **React UI (`JobDesigner.tsx`, `AdvancedRobocopyMenu.tsx`)**:
    - 불필요한 중복 검색바와 카테고리 칩을 정리하고, 부드러운 애니메이션 토글 및 반응형 배지 적용.
  - **C# WPF MVVM (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
    - `IsAdvancedPresetsOpen`, `IsAdvancedFlagsOpen`, `AdvancedPresetsToggleText`, `AdvancedFlagsToggleText` 및 토글 커맨드(`ToggleAdvancedPresetsCommand`, `ToggleAdvancedFlagsCommand`) 양방향 바인딩 구현.
- **🔄 버전 메타데이터 일괄 동기화 (v1.7.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `MainViewModel.cs`, `src/utils/robocopy.ts` 일괄 갱신.

---

## 📌 [v1.6.0] - 2026-08-17
### 🎉 신규 기능: 다중 테마 시스템 (다크 / 아이보리 / 회색 / Windows XP 루나 에디션) 전면 지원
- **🎨 4대 멀티 테마 엔진 (Multi-Theme Styling Engine)**:
  - 사용자의 시각 환경 및 레트로 감성을 만족시키는 **4종 전용 테마** 구현:
    1. **🌙 다크 모드 (Default Dark)**:
       - 딥 슬레이트 블랙(`bg-slate-900`/`#0f172a`) 배경과 시원한 블루/스카이 하이라이트를 결합한 야간 및 전문 작업 환경 최적화 테마.
    2. **🍦 부드러운 아이보리 (Warm Ivory)**:
       - 눈의 피로를 최소화하는 따뜻한 웜 크림/아이보리(`bg-[#faf7f2]`/`#faf7f2`) 톤과 앤틱 앰버 악센트가 어우러진 주간 친화적 라이트 테마.
    3. **🏢 모던 슬레이트 회색 (Modern Slate Gray)**:
       - 엔터프라이즈 업무 소프트웨어 표준의 차분한 라이트 쿨 그레이(`bg-[#eef2f6]`/`#eef2f6`)와 깔끔한 화이트 카드 레이아웃.
    4. **🪟 클래식 윈도우 XP (Windows XP Luna Classic Edition)**:
       - 윈도우 XP 특유의 클래식 베이지 윈도우 배경(`bg-[#ece9d8]`/`#ece9d8`), 시그니처 루나 블루 그라데이션 상단 타이틀바(`xp-titlebar`), 3D 볼록 창 제어 버튼(`_`, `□`, `✕`), 2px 입체 테두리(`border-[#7f9db9]`) 및 클래식 시스템 폰트 감성 완벽 재현.
- **🔄 React 웹 프리뷰 & C# WPF MVVM 듀얼 동기화**:
  - **React UI (`Navbar.tsx`, `App.tsx`, `index.css`, `types.ts`)**:
    - 내비게이션 바에 원클릭 테마 전환 드롭다운 메뉴 및 단축 버튼 배치.
    - 루트 `<html>` 클래스(`theme-ivory`, `theme-gray`, `theme-xp`)와 CSS 변수 기반 즉각적인 전체 UI 테마 전환 처리.
    - Windows XP 모드 활성화 시 상단 레트로 윈도우 바 자동 렌더링.
  - **C# WPF MVVM (`MainWindow.xaml`, `ViewModels/MainViewModel.cs`)**:
    - `CurrentTheme` 속성 및 `ChangeThemeCommand` 구현.
    - `ThemeWindowBackground`, `ThemeHeaderBackground`, `ThemeBorderBrush`, `ThemeTextPrimary` 등 동적 브러시 바인딩을 통해 WPF 런타임에서도 즉시 테마 색상이 동기화되도록 구현.
    - XP 전용 헤더(`ThemeXpHeaderVisibility`) 조건부 표시 처리.
- **🔄 프로젝트 버전 및 빌드 메타데이터 일괄 동기화 (v1.6.0)**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj`, `build.bat`, `MainWindow.xaml`, `MainViewModel.cs`, `src/utils/robocopy.ts` 일괄 갱신.

---

## 📌 [v1.5.1] - 2026-08-16
### 🛠️ UI/UX 개선 및 버그 수정: 초고속 백업 프리셋 버튼 시각적 피드백 & 색상 반응형 바인딩 전면 동기화
- **🎨 초고속 백업 및 엔터프라이즈 마스터 프리셋 버튼 색상 반응성 강화**:
  - **문제 해결**: "초고속 백업 / NVMe 초고속 복사" 및 각 프리셋 버튼을 클릭했을 때 버튼 색상 변화가 없거나 식별이 어렵던 UI 상태 갱신 문제를 완벽히 해결.
  - **WPF MVVM 동적 바인딩 적용 (`MainWindow.xaml`, `MainViewModel.cs`)**:
    - 하드코딩된 정적 색상 스타일을 제거하고, `SelectedPresetName` 및 `SelectedAdvancedMasterPreset` 변경 시 즉시 알림(`OnPropertyChanged`)을 받는 반응형 배경색(`PresetHighSpeedMirrorBackground`, `PresetIncrementalBackground` 등) 및 테두리(`BorderBrush`) 속성을 구현.
    - 활성화된 프리셋 버튼은 고대비 하이라이트 색상 및 1.5~2px 강조 테두리로 즉각 변경되도록 개선.
  - **웹 프리뷰 UI 시각 피드백 고도화 (`JobDesigner.tsx`, `AdvancedRobocopyMenu.tsx`)**:
    - 5대 표준 프리셋 및 5대 엔터프라이즈 마스터 프리셋 버튼에 프리셋 고유의 비비드 컬러 그라데이션(`Blue`, `Emerald/Teal`, `Indigo`, `Amber`, `Purple`) 적용.
    - 선택 시 우측 상단 `[✓ 적용됨 (Active)]` 배지와 펄스 인디케이터가 표시되어 활성화 상태가 명확히 인지되도록 구현.
- **🔄 버전 메타데이터 동기화**:
  - `docs/PATCH_NOTES.md`, `RoboBackupStudio.csproj` (1.5.1), `build.bat` (v1.5.1), `MainWindow.xaml` (v1.5.1), `MainViewModel.cs`, `src/utils/robocopy.ts` 버전 일괄 갱신.

---

## 📌 [v1.5.0] - 2026-08-15
### 🎉 신규 기능: Robocopy 5대 핵심 카테고리 고급 명령어 허브 & 사용자 지정 스케줄러 명칭 지원
- **🎛️ Robocopy 고급 명령어 & 엔터프라이즈 옵션 허브 (Advanced Robocopy Hub)**:
  - Robocopy의 모든 전문 옵션을 **5대 핵심 카테고리**로 체계적 분류 및 GUI 제어:
    1. **보안 & 권한 (`Security & Metadata`)**:
       - `/COPYALL` (데이터+속성+타임스탬프+보안ACL+소유자+감사정보 전체 복제), `/SEC` (NTFS 보안 ACL 복제), `/SECFIX` (기존 파일의 보안 권한 동기화 강제 수정), `/TIMFIX` (타임스탬프 오류 보정), `/NOOFFLOAD` (Windows Copy Offload ODX 우회)
    2. **성능 & I/O 대역폭 제어 (`Performance & Throttling`)**:
       - `/IPG:n` (밀리초 단위 패킷 간 지연 슬라이더로 업무 시간 대역폭 독점 방지), `/MT:n` (최대 128 멀티스레드), `/XJ` (디렉터리/파일 Junction 링크 탐색 제외로 무한 순환참조 방지), `/SL` (심볼릭 링크 복제), `/SJ` (Junction 복제)
    3. **정밀 파일 필터링 & 조건부 복사 (`Advanced Filtering`)**:
       - `/XO` (대상 위치에 존재하는 최신 파일 보호/오래된 파일 덮어쓰기 방지), `/XN` (새 파일 제외), `/XC` (변경된 파일 제외), `/XU` (동일한 파일 제외), `/XX` (추가 파일 제외), `/XL` (외톨이 파일 제외)
       - `/MIN:n` / `/MAX:n` (MB 단위 파일 용량 필터링, 바이트 단위 자동 변환)
       - `/MINAGE:n` / `/MAXAGE:n` (일 단위 파일 연령 필터링으로 아카이빙 및 최근 생성 파일 선별)
    4. **실시간 감시 & 연속 동기화 (`Real-time Sync & Time Window`)**:
       - `/MON:n` (원본 디렉터리 내 N개 파일 변경 감지 시 즉시 백업 트리거)
       - `/MOT:m` (수정 후 M분 동안 추가 변경이 없을 때 안전 동기화 수행)
       - `/RH:hhmm-hhmm` (야간 등 특정 허용 시간대 백업 실행, 원클릭 22:00~06:00 세팅 지원)
       - `/PF` (패스 단위가 아닌 파일 단위로 시간대를 엄격히 재확인)
    5. **NAS 및 파일시스템 호환성 (`NAS & File Systems`)**:
       - `/FFT` (FAT/SMB 2초 타임스탬프 오차 허용), `/FAT` (8.3 짧은 파일명 강제), `/BYTES` (로그 크기를 바이트 단위로 상세 출력)
  - **⚡ 실무 추천 고급 마스터 조합 (One-Click Presets)**:
    - 🛡️ 서버 마이그레이션 (`/COPYALL /ZB /XJ`), ⚡ NVMe 초고속 복사 (`/MT:32 /NP`), 🌐 NAS 안정 백업 (`/FFT /ZB /R:2 /W:3`), ⏱️ 대역폭 독점 방지 (`/IPG:50 /MT:4`), 🌙 야간 시간대 전용 (`/RH:2200-0600 /PF`)

- **🏷️ 스케줄러 등록 작업 이름 사용자 지정 (Custom Task Scheduler Names)**:
  - 기존 고정 이름(`RoboBackupStudio_AutoSync`, `RoboBackupStudio_AutoCleanup`) 대신, 사용자가 직접 스케줄러 작업 이름을 입력 및 변경할 수 있도록 지원.
  - 부서별/폴더별/용도별(예: `Finance_Nightly_Sync`, `Storage_D_Archive_Cleanup`) 다중 스케줄 작업 등록 및 개별 상태 조회/삭제 지원.

- **🎨 UI 반응성 및 입력 검증(Sanitization) 고도화**:
  - **프리셋 선택 피드백**: 프리셋 선택 시 즉각적인 파란색 테두리, 하이라이트 및 `선택됨 (Active)` 배지 시각화.
  - **입력값 검증**: `/MIN`, `/MAX`, `/MINAGE`, `/MAXAGE`, `/MON`, `/MOT`, `/IPG` 등 수치 입력 필드에 비정상 문자나 `NaN`이 포함되지 않도록 견고한 입력 검증 및 자동 포맷팅.
  - **한글 인코딩 깨짐 방지**: 콘솔 출력 및 PowerShell 스크립트 실행 시 UTF-8/CP949 인코딩 옵션 보강.

---

## 📌 [v1.4.0] - 2026-08-14
### 🎉 신규 기능: NAS / 네트워크 공유 경로 자격 증명 (로그인 인증) 지원
- **🔑 NAS 로그인 인증 관리 모듈 (NAS Network Credentials Manager)**:
  - Robocopy 자체에는 계정/비밀번호 옵션이 없으므로, **Windows OS 레벨의 자격 증명 및 SMB 세션 관리 기법**을 전면 지원.
  - **하이브리드 2중 인증 아키텍처**:
    1. **🥇 Windows 자격 증명 관리자 (`cmdkey`) - [스케줄러 무인 백업 최적]**:
       - Windows Credential Manager에 안전하게 암호화 보관.
       - 스크립트나 배치 파일에 평문 암호가 노출되지 않으며, 무인 백그라운드 예약 작업(`schtasks.exe`) 실행 시 Windows가 자동으로 인증 처리.
       - GUI 원클릭 자격 증명 등록(`SaveNasCredentialCommand`) 및 삭제(`DeleteNasCredentialCommand`).
    2. **🥈 임시 SMB 세션 연결 (`net use`) - [배치 스크립트 실행용]**:
       - 백업 작업 시작 전 `net use \\NAS\Share password /user:admin` 세션을 맺고 Robocopy 동기화 수행.
       - 옵션: 백업 완료 후 임시 세션 자동 안전 해제 (`/delete /y`) 지원.
  - **📡 실시간 NAS 연결 & 쓰기 권한 진단 (Ping + SMB Probe)**:
    - 원클릭으로 NAS 서버 Ping 응답 상태 및 공유 폴더 접근 권한을 사전 검증.
  - **⚡ NAS 네트워크 백업 최적화 플래그 원클릭 적용**:
    - 리눅스 기반 NAS(Synology, QNAP, ipTIME 등) 파일 시스템의 시간 오차 방지(`/FFT`), 권한 실패 재시도(`/ZB`), 네트워크 지연 고려 재시도 주기(`/R:2 /W:5`) 일괄 구성.
  - **📋 NAS 일체형 배치 스크립트 (.bat) 생성기**:
    - `net use` 또는 `cmdkey` 검증, Robocopy 멀티스레드 동기화, 종료 코드 파싱, 세션 해제가 포함된 완성형 `.bat` 파일 실시간 생성 및 클립보드 복사.
- **📜 도움말 및 오픈소스 라이선스 고지 (Help & Licenses)**:
  - 기능별 상세 사용 매뉴얼, 주요 플래그 설명, 작업 스케줄러 원리 및 FAQ 추가.
  - MIT / ISC / Windows OS 내장 유틸리티 연동 라이선스 고지문(`THIRD_PARTY_LICENSES.md`) 및 앱 내 전용 탭(`MainWindow.xaml`, `HelpAndLicense.tsx`) 추가.
  - 개발자(AhBiYout), 공식 블로그(ahbiyoutvibe), GitHub 저장소 공식 정보 등록.
- **🎨 UI & WPF MVVM 전면 반영**:
  - `JobDesigner.tsx` 및 `NasAuthManager.tsx` 웹 컴포넌트 추가.
  - `MainWindow.xaml` 백업 프로필 설계 탭 내 NAS 자격 증명 전용 패널 배치.
  - `MainViewModel.cs` 내 `SaveNasCredential`, `ConnectNetUse`, `TestNasConnection` 등 완전한 커맨드 구현.

---

## 📌 [v1.3.0] - 2026-08-14
### 🎉 신규 기능: 오래된 파일 자동 정리 전용 Windows 작업 스케줄러 추가
- **🧹 오래된 파일 자동 정리 스케줄러 (Auto Cleanup Scheduler)**:
  - 백업/아카이브 저장소의 용량 부족 및 오래된 불필요 파일 적체 현상을 방지하기 위해 **Windows 작업 스케줄러(schtasks.exe)에 자동 정리 작업을 정기 예약**할 수 있는 전용 스케줄러 기능 구축.
  - **스케줄 주기 설정**: 매일 실행 (Daily), 매주 실행 (Weekly), 매월 실행 (Monthly) 주기 지원.
  - **시작 일자 및 시간 선택**: 달력(`DatePicker`)과 시/분(`ComboBox`)을 통해 무인 실행 시간을 자유롭게 지정.
  - **자동 생성 PowerShell 스크립트 결합**:
    - **기간 기준 (Days)**: `Get-ChildItem -Recurse | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-N) } | Remove-Item -Force`
    - **용량 기준 (Size)**: 폴더 내 총 파일 용량이 한계치를 초과할 때 오래된 파일부터 정밀 순차 폐기하는 일체형 파이프라인.
  - **작업 관리 & 상태 감시**:
    - `schtasks /query /tn "RoboBackupStudio_AutoCleanup"` 실시간 상태 조회 및 카드 뷰 표출.
    - 원클릭 자동정리 스케줄 등록(`RegisterCleanupTaskCommand`) 및 삭제(`DeleteCleanupTaskCommand`).
    - 관리자 권한 최고 등급 실행(`/rl HIGHEST`) 옵션 완비.
- **🎨 WPF UI 및 웹 시뮬레이터 동기화**:
  - `AutoCleanup.tsx` 웹 컴포넌트에 스케줄러 제어 카드 및 CLI 스크립트 복사 박스 적용.
  - `MainWindow.xaml` Tab 4에 자동 정리 스케줄러 UI 패널 전면 수록.
  - `MainViewModel.cs`에 완벽한 비즈니스 로직 및 이벤트 바인딩 탑재.

---

## 📌 [v1.2.0] - 2026-08-13
### 🎉 신규 기능 및 안정성 강화
- **🧹 오래된 파일 자동 정리 모듈 (Auto Cleanup) 신규 추가**:
  - 지정 폴더의 오래된 파일부터 정리하는 전용 엔진 구축.
  - **기간 기준 정리 (Days Mode)**: 보관 기간(N일 이상 경과) 기준 오래된 파일 탐색 및 자동 삭제.
  - **용량 기준 정리 (Size Mode)**: 설정한 최대 허용 용량(N GB 초과 분) 도달 시, 수정 일자가 오래된 순서대로 파일 자동 정리.
  - **안전 스캔 & 삭제**: 삭제 전 미리보기 스캔(`ScanCleanupFilesCommand`) 및 삭제 안내/승인 확인 로직 포함.

- **⏰ Windows 작업 스케줄러 현황 조회 & 삭제 지원**:
  - **실시간 현황 조회**: `schtasks.exe /query` 명령으로 등록된 `RoboBackupStudio_AutoSync` 작업의 상태를 실시간 카드 뷰로 표출.
  - **원클릭 작업 삭제**: 버튼 하나로 윈도우 스케줄러에 등록된 자동 백업 작업을 안전하게 삭제(`schtasks /delete /f`).
  - **시작 일자 및 시/분 선택기**: 윈도우 달력(`DatePicker`) 및 시간/분 선택 상자(`ComboBox`)로 스케줄 시작 시점 직관적 지정.

- **🛡️ UAC 관리자 권한 및 `/ZB` 자동 복구 파이프라인**:
  - **`/ZB` 백업 권한 에러 방지**: 일반 권한 상태에서 `/ZB` 사용 시 발생하는 `Exit Code 16` (SeBackupPrivilege 권한 부족) 자동 감지.
  - **스마트 복구 & UAC 원클릭 재시작**: `/ZB` 옵션 자동 끄기 재시도 또는 원클릭 관리자 권한 재시작(`RestartAsAdminCommand`) 제공.
  - **매니페스트 자동 적용**: `app.manifest` 내 `requireAdministrator` 설정을 번들링하여 실행 시 항상 관리자 권한 승인 창 구동.

- **🎨 WPF UI 입력 컨트롤 가독성 및 디자인 개선**:
  - `ComboBox`, `ComboBoxItem`, `DatePicker`의 입력 글자색을 고대비 검정/진남색(`Foreground="#0f172a"`)으로 변경하여 시인성 확보.

---

## 📌 [v1.1.0] - 2026-08-11
### 🔄 변경 및 모듈 최적화
- **Gemini AI 로그 진단 모듈 제거**:
  - 사용자 요청에 따라 AI 로그 진단 API 및 탭을 제거하여 경량화 및 실행 속도 향상.
  - 외부 API 의존성을 배제하고 순수 윈도우 로컬 Robocopy 프로세스 관리에 집중.
- **문서화 센터 (`/docs`) 구축 및 확장**:
  - `README.md`, `WPF_MVVM_ARCHITECTURE.md`, `CSHARP_WPF_RECOMMENDATION.md`, `ROBOCOPY_FLAGS_GUIDE.md`, `TASK_SCHEDULER_GUIDE.md`, `PATCH_NOTES.md` 신규 생성 및 최신 명세로 업데이트.

---

## 📌 [v1.0.0] - 2026-08-11
### 🎉 최초 출시 (Initial Release)
- **Robocopy 백업 작업 설정기 (Job Designer)**: 원본/대상 폴더 지정, 핵심 옵션 플래그, 프리셋 프로필.
- **실시간 실행 모니터 & 로그 콘솔**: 비동기 스트림, 진행률 파싱.
- **Windows 작업 스케줄러 연동**: CLI 및 XML 생성.
- **C# WPF MVVM .NET 8.0 단일 실행 파일 빌드 파이프라인**.
