# RoboBackup Studio 순수 C# 코어 & 안전성·보안 엔진 아키텍처 기술 명세서

> **문서 버전**: v2.26.0  
> **작성자 / 총괄 개발**: AhBiYout (블로그: [ahbiyoutvibe.blogspot.com](https://ahbiyoutvibe.blogspot.com/) | GitHub: [github.com/AhBiYout-all](https://github.com/AhBiYout-all))  
> **네임스페이스**: `RoboBackupStudio.Core`  
> **대상 플랫폼**: Windows 10 / 11 / Windows Server 2016~2025 (x64 / ARM64, .NET 8.0 `net8.0-windows`)

---

## 📌 1. 아키텍처 개요 및 설계 방향

RoboBackup Studio는 Windows 표준 CLI인 `Robocopy.exe`의 전송 엔진을 중심으로 **C# .NET 8 WPF 데스크탑 앱**에서 실질적으로 동작하는 기능만 엄선해 통합했습니다 (`v2.24.0`에서 중복·미동작 모듈이던 `RoboVault`, `RoboTimeMachine`, `RoboBandwidthThrottler`, `RoboBackupWindowsService`를 정리하고 5-탭 구조로 통합했으며, `v2.26.0`에서 전역 정책·CLI 기본 등록·자동 검증/재시도 엔진을 추가했습니다).

1. **사전 전송 바이트 및 파일 차이 예측 (`RoboDiffEngine`)**: 실행 전 변경 파일 수와 복사 바이트를 계산해 GUI 진행률·ETA 산출 및 Pre-flight 점검을 수행합니다.
2. **독점 잠금 파일(Locked Files) 무중단 복제 (`RoboVssProvider`)**: 사용 중인 Office 문서, Outlook(`.pst`), SQL DB(`.mdf/.ldf`)의 Sharing Violation(Error 32)을 VSS 섀도 복사본 임시 마운트로 우회합니다.
3. **실시간 변경 감시 이벤트 폭풍 억제 (`RoboSyncWatch`)**: `FileSystemWatcher` 변경 이벤트를 디바운스(Quiet Period)로 흡수해 안전한 시점에만 백업을 트리거합니다.
4. **시점별 스냅샷 복원 및 좌우 비교 (`RoboTimeMachineRestoreService`)**: `yyyy-MM-dd_HHmmss` 스냅샷 탐색, `/L` 드라이런 + 5-비트 비트마스크 승인 게이트, `.bak_*` 자동 보존 복원 및 A ⇄ B 이중 트리 비교를 제공합니다.
5. **GFS·최대 개수/일수 보존 정책 & 안전 정리 (`RoboSnapshotRetentionService`)**: 드라이런 미리보기 모달과 동의 게이트를 통해 오래된 비보호 스냅샷만 안전 정리하고 UTF-8 BOM CSV/JSON 리포트를 내보냅니다.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│                           RoboBackup Studio Architecture                          │
├───────────────────────────────────────────────────────────────────────────────────┤
│  [UI Layer — 5-Tab Consolidated Workflow (v2.26.0)]                               │
│    ├─ C# WPF MVVM Primary Desktop App (MainWindow.xaml / MainViewModel*.cs)       │
│    └─ React 19 TypeScript Layout Preview (src/App.tsx / src/components/*.tsx)     │
├───────────────────────────────────────────────────────────────────────────────────┤
│  [안전·탐색·운영·무인 자동화 & 복구 코어 엔진 (v2.20.0~v2.26.0)]                 │
│    ├─ RobocopyCommandBuilder.cs       : 중앙 명령줄 빌더, 후행 \ 보호 & 셸 이스케이프│
│    ├─ BackupSafetyValidator.cs        : 경로 가드레일(루트/시스템/재귀) & /L 드라이런│
│    ├─ RobocopyExitCodeAnalyzer.cs     : 5-비트 종료코드 분해, 음수(-1) 차단 & 조치 │
│    ├─ NasDiscoveryService.cs          : LAN SMB/445·WS-Discovery·NetShareEnum 탐지 │
│    ├─ SelfUpdateService.cs            : 사용자 확인형 GitHub SHA-256·MZ 셀프업데이트│
│    ├─ RoboProfileQueueService.cs      : 다중 프로필·비밀번호 제외 JSON·순차 큐     │
│    ├─ LocalizationService.cs          : KO/EN 다국어 사전 및 정규화 엔진           │
│    ├─ WebhookNotificationService.cs   : 메모리 전용/DPAPI HTTPS 외부 웹훅 알림     │
│    ├─ DpapiSecretStore.cs             : crypt32.dll DPAPI 암호화 저장소 (v2.25.0)  │
│    ├─ BackupHistoryService.cs         : 최대 500건 원자적 이력 원장/CSV (v2.25.0)  │
│    ├─ DiskSpaceAndLogService.cs       : DriveInfo 점검 & 활성 로그 보호 로테이션   │
│    ├─ BackupIntegrityService.cs       : ReparsePoint 차단 SHA-256 검증/오류 추출   │
│    ├─ RoboTimeMachineSnapshotCreator  : YYYYMMDD_HHMMSS 스냅샷 생성기 (v2.25.0)    │
│    ├─ RoboHeadlessCliRunner.cs        : 무인 CLI 실행기 & .bat 폴백 결정 (v2.26.0) │
│    ├─ GlobalAutomationPolicyService   : GUI/CLI 공유 전역 정책 저장소 (v2.26.0)    │
│    └─ FailedFileRetryService.cs       : 안전 타깃 robocopy 재시도·검증 (v2.26.0)   │
├───────────────────────────────────────────────────────────────────────────────────┤
│  [5대 활성 순수 C# 코어 엔진 (RoboBackupStudio.Core)]                            │
│    ├─ [1] RoboDiffEngine.cs             : 초고속 파일 차이 사전 분석 & 프리플라이트│
│    ├─ [2] RoboVssProvider.cs            : VSS 섀도 복사본 잠금 파일 무중단 복제   │
│    ├─ [3] RoboSyncWatch.cs              : 스마트 디바운스 큐 기반 실시간 폴더 감시│
│    ├─ [4] RoboTimeMachineRestoreService : 스냅샷 복원·/L 게이트·A⇄B 트리 비교    │
│    └─ [5] RoboSnapshotRetentionService  : GFS·개수/일수 보존 정책 & 안전 자동정리 │
├───────────────────────────────────────────────────────────────────────────────────┤
│  [Windows OS Native Subsystem]                                                    │
│    ├─ robocopy.exe / schtasks.exe / cmdkey.exe / net.exe                          │
│    ├─ Windows Volume Shadow Copy Service (VSS / vssadmin.exe / mklink /d)         │
│    └─ Win32 FileSystemWatcher & NetShareEnum (netapi32.dll) / WNetGetConnection   │
└───────────────────────────────────────────────────────────────────────────────────┘
```

---

## 📌 2. 5대 활성 코어 엔진 상세 명세

### [1] RoboDiffEngine.cs — 초고속 파일 차이 사전 분석 & 바이트 예측 (Tab 1 통합)
- `Directory.GetFiles` 병렬 순회 및 `Path.GetRelativePath()`로 특수문자 경로에서도 안전하게 상대 경로를 계산합니다.
- `RoboDirectoryCrawler` (`FileSystemName.MatchesSimpleExpression`)와 `/XF`, `/XD`, `/MIN`, `/MAX`, `/XO`, `/XN` 규칙을 사전 평가하여 `EffectiveTotalBytes`·`EffectiveTotalFiles`를 산출합니다.

### [2] RoboVssProvider.cs — VSS 섀도 복사본 잠금 파일 무중단 복제 (Tab 1 통합)
- 드라이브 문자(`^[A-Za-z]:$`) 화이트리스트 검증 후 `vssadmin.exe` / `ProcessStartInfo.ArgumentList`로 스냅샷을 생성합니다.
- `%TEMP%\RoboVss_<GUID>` 심볼릭 링크(`mklink /d`)를 마운트해 Robocopy 소스로 치환하며, `DisposeAsync()`에서 `Guid.TryParse` 확인 후 안전 해제합니다.

### [3] RoboSyncWatch.cs — 스마트 디바운스 큐 기반 실시간 폴더 감시 (Tab 3 통합)
- `FileSystemWatcher` 변경 이벤트를 수집해 안정화 시간(Quiet Period) 이후 최종 동기화 트리거를 호출합니다.
- `MainViewModel`에서 `!IsBusy && !IsRobocopyRunning` 이중 가드로 실행 중 중복 재진입을 차단합니다.

### [4] RoboTimeMachineRestoreService.cs — 안전 복원 마법사 & A ⇄ B 이중 트리 비교 (Tab 4 통합)
- `yyyy-MM-dd_HHmmss` 타임스탬프 역검증 파싱(달력 이월 차단), `LastWriteTimeUtc` 기반 차이 분석, `RestorePlanItem` `INotifyPropertyChanged` 실시간 `/L` 재검증, 5-비트 종료코드 승인 게이트(`CanCommitRestore`), `.bak_*` 자동 백업 복원 및 `BuildSnapshotTreeDiff` / `CompareSnapshotFoldersAsync` 좌우 트리 비교를 수행합니다.

### [5] RoboSnapshotRetentionService.cs — GFS·최대 개수/일수 보존 정책 & 안전 정리 (Tab 4 통합)
- `minKeepLatest >= 1`·일간/주간(ISO-Week)/월간 GFS 규칙과 `MaxAgeDays`·`MaxSnapshots`·`MaxTotalSizeMb` 복합 한도를 평가합니다.
- `FilterDecisions`, 가독 사유(`ReasonsDisplay`)·연령(`AgeDaysLabel`), 미인식 폴더 보호, UNC 서버 루트/Windows 시스템 루트/NTFS `ReparsePoint` 차단, 동의 게이트 및 UTF-8 BOM CSV/JSON 리포트 내보내기를 지원합니다.

---

## 📌 3. 안전·보안·탐색·업데이트 & 프로필/알림 코어 엔진 (v2.20.0~v2.24.0)

1. **`RobocopyCommandBuilder.cs`**: UI(`UpdateCommand`), 실행(`RunRobocopyAsync`), `/L` 시뮬레이션, 배치/스케줄러 전체가 단일 빌더를 공유하며 `/XF`/`/XD` 후행 역슬래시(`\"`) 깨짐 방지, `IsTee`(`/TEE`), `/RH:HHMM-HHMM` 검증, 배치/PowerShell 이스케이프 및 `GetSafeOemEncoding()`을 제공합니다.
2. **`BackupSafetyValidator.cs`**: 동일·자기포함·드라이브 루트(`C:\`)·OS 시스템 폴더에 대한 `/MIR` 및 자동정리 등록을 차단하고 `/L` 사전 시뮬레이션으로 `*EXTRA` 삭제 대상을 확인합니다.
3. **`RobocopyExitCodeAnalyzer.cs`**: `0~7` 정상 완료, `-1` 중단, `8+` 오류를 5-비트 플래그(`1`, `2`, `4`, `8`, `16`)로 분해해 트레이·요약 HUD에 바인딩합니다.
4. **`NasDiscoveryService.cs`**: `WNetGetConnection`, 활성 `net use`, `cmdkey /list`, WS-Discovery UDP 3702, ARP + 물리/게이트웨이 우선순위 `/24` TCP 445 스캔 및 Win32 `NetShareEnum`으로 LAN NAS와 공유 폴더를 탐색합니다.
5. **`SelfUpdateService.cs`**: GitHub HTTPS 공식 도메인 검증, 1차 확인 후 다운로드·PE(`MZ`)·`SHA-256` 검증, 2차 확인 후 `RequestGracefulShutdown` + `%TEMP%\RoboBackupStudio_SelfUpdate_<pid>.cmd` `/SILENT` 설치 또는 `.bak` 롤백 포터블 교체를 수행합니다.
6. **`RoboProfileQueueService.cs` & `LocalizationService.cs`**: 다중 프로필 관리, 평문 비밀번호 제외 JSON 내보내기/가져오기, `continue-on-error` 순차 큐 및 KO/EN 사전(`tab.*`, `retention.*`, `restore.*`, `webhook.*`, `queue.*`)을 제공합니다.
7. **`WebhookNotificationService.cs`**: Discord/Slack/Telegram/Generic HTTPS 4종 웹훅을 지원하며 기본 메모리 전용 및 명시적 선택형 DPAPI 암호화 저장을 지원합니다.
8. **`v2.25.0` 운영 안정화 Core 6종 (`DpapiSecretStore`, `BackupHistoryService`, `DiskSpaceAndLogService`, `BackupIntegrityService`, `RoboTimeMachineSnapshotCreator`, `RoboHeadlessCliRunner`)**:
   - `DpapiSecretStore.cs`: NuGet 무의존성 `crypt32.dll` P/Invoke 기반 현재 사용자 암호화 및 `.tmp` 원자적 저장.
   - `BackupHistoryService.cs`: `_ioLock` + 원자적 저장 + 손상 JSON `.corrupt_*` 백업 + 최대 500건 원장 + 수식 인젝션 방어 CSV 내보내기.
   - `DiskSpaceAndLogService.cs`: `DriveInfo` 여유 공간 점검 및 활성 로그 절대 보호 로테이션.
   - `BackupIntegrityService.cs`: 파일/디렉터리 `ReparsePoint` 제외 SHA-256 검증(전체/샘플) 및 Robocopy 오류 경로 추출.
   - `RoboTimeMachineSnapshotCreator.cs` & `RoboHeadlessCliRunner.cs`: `YYYYMMDD_HHMMSS` 폴더 생성기 및 `Program.cs` 연동 헤드리스 CLI 무인 백업 실행기.

---

## 📌 4. 빌드 및 배포 무결성 검증

1. **최소 외부 종속성 (BCL 중심 설계)**: `.NET 8.0 (net8.0-windows)` 표준 BCL 및 Windows Native P/Invoke(`mpr.dll`, `netapi32.dll`, `crypt32.dll`, `kernel32.dll`)만 사용하여 별도 서드파티 DLL 충돌 없이 컴파일됩니다.
2. **`build.bat` 자동 빌드 및 GitHub Actions Windows CI**: `docs/PATCH_NOTES.md` 최상단 버전을 파싱하여 단일 실행 파일(`publish/RoboBackupStudio_v2.25.0_Portable.exe`), 언팩 앱(`publish/app/`), Inno Setup 설치 패키지(`publish/RoboBackupStudio_v2.25.0_Setup.exe`)를 생성하며, `.github/workflows/windows-ci.yml`에서 웹 검증(Ubuntu)과 WPF 빌드/xUnit 테스트(`windows-latest`)를 자동 수행합니다.
3. **권한 정책**: VSS 스냅샷 생성(`RoboVssProvider`), 작업 스케줄러(`schtasks`) 등록 및 NTFS 시스템 보호 경로 점검을 위해 `app.manifest`에 `<requestedExecutionLevel level="requireAdministrator" />`가 선언되어 있습니다.
