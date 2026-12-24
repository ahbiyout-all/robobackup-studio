# RoboBackup Studio 순수 창작 코어 DLL & 안전성·보안 엔진 아키텍처 기술 명세서

> **문서 버전**: v2.23.4  
> **작성자 / 총괄 개발**: AhBiYout (블로그: [ahbiyoutvibe.blogspot.com](https://ahbiyoutvibe.blogspot.com/) | GitHub: [github.com/AhBiYout-all](https://github.com/AhBiYout-all))  
> **네임스페이스**: `RoboBackupStudio.Core`  
> **대상 플랫폼**: Windows 10 / 11 / Windows Server 2016~2025 (x64 / ARM64, .NET 8.0 `net8.0-windows`)

---

## 📌 1. 아키텍처 개요 및 창작 배경

RoboBackup Studio는 Windows 표준 CLI인 `Robocopy.exe`의 막강한 전송 엔진을 기반으로 동작하지만, 전통적인 Robocopy 단독 실행 환경에서는 다음과 같은 한계가 존재했습니다:
1. **사전 전송 바이트 및 시간 예측 불가**: 수백만 개의 파일 중 변경된 파일 수와 복사해야 할 총 바이트 수를 미리 알 수 없어, GUI의 0~100% 진행률 계산이 부정확함.
2. **독점 잠금 파일(Locked Files) 복제 실패**: 사용 중인 Office 문서, Outlook 메일함(`.pst`), 대용량 SQL DB(`.mdf/.ldf`), 가상 머신 디스크 파일 등이 Robocopy 실행 중 공유 위반(Sharing Violation, Error 32)으로 복사 누락됨.
3. **실시간 변경 감시의 이벤트 폭풍(Event Storm)**: 파일이 연속해서 쓰여지는 도중에 백업이 트리거되어 손상된 파일이 백업되거나 반복 실행으로 I/O가 고갈됨.
4. **네트워크 인증 자격 증명의 보안 취약성**: 배치 파일(`.bat`)이나 스케줄러 스크립트에 NAS 패스워드가 평문(Plaintext)으로 노출되어 보안 감사에 지적됨.
5. **다중 시점 백업 시 스토리지 용량 고갈**: 매일 전체 백업(Full Backup)을 유지할 경우 테라바이트급 스토리지가 수일 만에 고갈됨.
6. **네트워크 대역폭 독점 및 전송 지연**: 원격 NAS 백업 시 사내 네트워크 대역폭을 100% 점유하여 다른 업무용 트래픽이 마비됨.

이를 해결하기 위해 **외부 서드파티 상용 라이브러리에 일절 의존하지 않고, Windows OS 네이티브 커널 API(Win32 P/Invoke, VSS, DPAPI, NTFS File System)를 직접 바인딩하여 100% 순수 창작된 6대 코어 DLL 모듈(Core DLL Suite)**을 독자 구축하였습니다.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│                           RoboBackup Studio Architecture                          │
├───────────────────────────────────────────────────────────────────────────────────┤
│  [UI Layer]                                                                       │
│    ├─ C# WPF MVVM Presentation (MainWindow.xaml / MainViewModel.cs)              │
│    └─ React 19 TypeScript Preview Studio (CoreDllStudio.tsx / App.tsx)            │
├───────────────────────────────────────────────────────────────────────────────────┤
│  [안전·탐색·업데이트 & 타임머신/큐/알림 코어 엔진 (v2.20.0~v2.23.4)]              │
│    ├─ RobocopyCommandBuilder.cs      : 중앙 명령줄 빌더, 후행 \ 보호 & 셸 이스케이프  │
│    ├─ BackupSafetyValidator.cs       : 경로 가드레일(루트/시스템/재귀) & /L 드라이런  │
│    ├─ RobocopyExitCodeAnalyzer.cs    : 5-비트 종료코드 분해, 음수(-1) 차단 & 권장 조치│
│    ├─ NasDiscoveryService.cs         : LAN SMB/445·WS-Discovery·NetShareEnum NAS 탐지│
│    ├─ SelfUpdateService.cs           : 사용자 확인형 GitHub SHA-256·MZ 셀프업데이트  │
│    ├─ RoboProfileQueueService.cs     : 다중 프로필·비밀번호 제외 JSON·순차 큐 실행   │
│    ├─ LocalizationService.cs         : KO/EN 다국어 사전 및 정규화 엔진              │
│    ├─ RoboTimeMachineRestoreService.cs: 스냅샷 복원·/L 비트마스크 게이트·A⇄B 트리 비교│
│    ├─ RoboSnapshotRetentionService.cs: GFS 보존 정책·리파스 포인트 차단·안전 자동 정리│
│    └─ WebhookNotificationService.cs  : 메모리 전용 시크릿 및 HTTPS 외부 웹훅 알림    │
├───────────────────────────────────────────────────────────────────────────────────┤
│  [6대 순수 창작 코어 DLL 엔진 (RoboBackupStudio.Core)]                               │
│    ├─ [1] RoboDiffEngine.cs        : 초고속 파일 차이 사전 분석 & 바이트 예측 프리플라이트    │
│    ├─ [2] RoboVssProvider.cs       : VSS 섀도 복사본 잠금 파일 무중단 복제 엔진         │
│    ├─ [3] RoboSyncWatch.cs         : 스마트 디바운스 큐 기반 실시간 자동 동기화 엔진      │
│    ├─ [4] RoboVault.cs             : Windows DPAPI & Credential Manager 제로-로그인 볼트   │
│    ├─ [5] RoboTimeMachine.cs       : NTFS 스마트 하드링크 기반 스냅샷 버전 보관소          │
│    └─ [6] RoboBandwidthThrottler.cs: 네트워크 대역폭 스로틀링 및 패킷 간격 조절(/IPG) 엔진  │
├───────────────────────────────────────────────────────────────────────────────────┤
│  [Windows OS Native Subsystem]                                                    │
│    ├─ Win32 Kernel32 / Advapi32 P/Invoke (CreateHardLinkW, CredReadW, CredWriteW) │
│    ├─ Windows Volume Shadow Copy Service (VSS / vssadmin.exe / WMI Win32_Shadow)  │
│    ├─ Win32 FileSystemWatcher & ReadDirectoryChangesW Event Kernel                │
│    └─ Windows Data Protection API (DPAPI / CryptProtectData)                      │
└───────────────────────────────────────────────────────────────────────────────────┘
```

---

## 📌 2. 6대 코어 DLL 모듈별 상세 동작 원리 및 명세

---

### [1] RoboDiffEngine.cs — 초고속 파일 차이 사전 분석 & 바이트 예측 엔진
- **역할**: Robocopy 실행 전 원본(Source) 디렉터리를 재귀 스캔하여 총 파일 수, 총 바이트 크기, 변경 여부를 미리 분석하고 GUI 진행률 바 및 ETA(남은 예상 시간) 산출의 기준 데이터를 제공합니다.
- **동작 원리**:
  1. `Directory.GetFiles` 및 다중 스레드 병렬 순회를 통해 파일 메타데이터(`FileInfo`, `Length`, `LastWriteTimeUtc`)를 고속 수집하고 `Path.GetRelativePath()`로 특수문자 포함 경로에서도 안전하게 상대 경로를 계산합니다.
  2. Robocopy 플래그 규칙(`/XF`, `/XD`, `/MIN`, `/MAX`, `/XO`, `/XN`)을 자체 내장된 필터 엔진(`RoboDirectoryCrawler` 포함 `FileSystemName.MatchesSimpleExpression` 및 대소문자 무시 정확 일치)으로 사전 평가하여 제외될 파일을 미리 걸러냅니다.
  3. 스캔 완료 즉시 `EffectiveTotalBytes`와 `EffectiveTotalFiles`를 산출하여 MainViewModel에 바인딩합니다.

---

### [2] RoboVssProvider.cs — VSS 섀도 복사본 잠금 파일 무중단 복제 엔진
- **역할**: 운영 체제나 다른 프로세스(SQL Server, Outlook, Excel 등)가 독점 잠금(Exclusive Lock)하고 있는 파일을 원본 중단 없이 백업합니다.
- **동작 원리**:
  1. 드라이브 문자(`^[A-Za-z]:$`) 화이트리스트 검증 후 `vssadmin.exe` 또는 WMI `Win32_ShadowCopy`를 `ProcessStartInfo.ArgumentList` 기반으로 안전 실행하여 스냅샷을 생성합니다.
  2. 생성된 디바이스 경로(`\\?\GLOBALROOT\Device\HarddiskVolumeShadowCopyX`)를 `%TEMP%\RoboVss_<GUID>` 임시 디렉터리 심볼릭 링크(`mklink /d`)로 마운트하여 Robocopy 소스 경로로 치환합니다.
  3. 백업 완료 또는 `DisposeAsync()` 호출 시 `Guid.TryParse` 검증 및 `%TEMP%\RoboVss_` prefix 확인 후 임시 마운트(`rmdir`)와 VSS 스냅샷을 안전하게 자동 해제합니다.

---

### [3] RoboSyncWatch.cs — 스마트 디바운스 큐 기반 실시간 자동 동기화 엔진
- **역할**: 지정된 폴더의 파일 생성, 수정, 삭제 이벤트를 실시간 모니터링하되, 연속적인 디스크 쓰기(예: 대용량 압축 해제, 파일 대량 복사)로 인한 **이벤트 폭풍(Event Storm)**을 디바운스(Debounce) 알고리즘으로 흡수합니다.
- **동작 원리**:
  1. 표준 `FileSystemWatcher`를 기반으로 하되, 파일 변경 이벤트 발생 시 타이머를 재설정(Reset Timer)합니다.
  2. 지정된 안정화 시간(예: 2,000ms) 동안 추가 변경 이벤트가 발생하지 않을 때만 최종 동기화 트리거를 호출합니다.
  3. 중복 트리거를 방지하고 `MainViewModel`에서 `!IsBusy && !IsRobocopyRunning` 이중 가드로 실행 중 재진입을 차단하여 시스템 리소스 낭비를 원천 예방합니다.

---

### [4] RoboVault.cs — Windows DPAPI & Credential Manager 제로-로그인 볼트
- **역할**: 네트워크 공유 폴더(NAS, SMB) 접속에 필요한 계정 ID와 비밀번호를 디스크에 평문 저장하지 않고 Windows 자격 증명 관리자 및 DPAPI(Data Protection API)에 안전하게 암호화 보관합니다.
- **동작 원리**:
  1. `CredWriteW` Win32 API를 호출하여 Windows OS 고유의 자격 증명 저장소에 제네릭 자격 증명으로 등록합니다.
  2. 민감한 문자열은 `ProtectedData.Protect` (DPAPI)를 통해 현재 윈도우 로그인 사용자 자격 증명으로 암호화하여 메모리 및 설정 파일에 보호합니다.
  3. 백업 실행 시 `CredReadW`를 통해 안전하게 복호화하여 임시 세션 인증을 수행합니다.

---

### [5] RoboTimeMachine.cs — NTFS 스마트 하드링크 기반 스냅샷 버전 보관소
- **역할**: 매일 백업을 수행할 때 변경되지 않은 파일은 실제 용량을 중복 차지하지 않고 NTFS 하드링크(Hard Link)로 연결하고, 변경된 파일만 새로 복사하여 **테라바이트급 백업 스토리지 용량을 90% 이상 절감**합니다.
- **동작 원리**:
  1. `Path.GetRelativePath()` 기반의 안전한 상대 경로 정규화 후 이전 백업본과 현재 백업본 간의 파일 해시/수정 시각을 비교합니다.
  2. 동일한 파일은 추가 디스크 공간을 소비하는 대신 `CreateHardLinkW` Win32 API를 호출하여 동일한 NTFS 클러스터를 가리키는 하드링크를 생성합니다.
  3. 사용자는 탐색기에서 마치 매일 전체 백업이 수행된 것처럼 완벽한 독립 폴더 구조를 조회할 수 있으면서도 실제 디스크 용량은 변경된 부분만 점유합니다.

---

### [6] RoboBandwidthThrottler.cs — 네트워크 대역폭 스로틀링 및 패킷 간격 조절 엔진 (New v2.13.0)
- **역할**: 원격 NAS 및 SMB 공유 폴더 백업 시 사내 네트워크 대역폭을 독점하여 다른 업무용 네트워크를 마비시키는 현상을 방지합니다.
- **동작 원리**:
  1. 최대 허용 대역폭(Mbps) 및 패킷 간격 밀리초(`/IPG:ms`)를 설정하여 전송 패킷의 흐름을 부드럽게 스로틀링합니다.
  2. 1초 단위 윈도우 버퍼를 모니터링하여 설정된 대역폭 초과 시 가벼운 비동기 지연(`Task.Delay` / `Thread.Sleep`)을 적용합니다.
  3. Robocopy 명령어 인자에 `/IPG:n` 옵션을 자동으로 조합하여 안정적인 네트워크 전송을 보장합니다.

---

## 📌 3. 안전·보안·탐색·업데이트 & 타임머신/큐/알림 코어 엔진 (v2.20.0~v2.23.4)

1. **`RobocopyCommandBuilder.cs`**:
   - UI(`UpdateCommand`)와 실행(`RunRobocopyAsync`), 시뮬레이션(`/L`), 배치 내보내기 전체가 동일한 중앙 명령 생성 로직을 공유합니다.
   - `/MT:{Threads}` 중복 방지, `/XF`/`/XD` 후행 역슬래시(`\"`) 깨짐 방지, `IsTee`(`/TEE`) 지원, `/RH:HHMM-HHMM` 정규식 검증, 배치/PowerShell 인젝션 이스케이프 및 `GetSafeOemEncoding()`(`CodePagesEncodingProvider`)을 제공합니다.
2. **`BackupSafetyValidator.cs`**:
   - `ValidatePaths()` 및 `IsDriveRootOrSystemFolder()`로 동일 경로, 자기 포함 재귀 루프, 드라이브 루트(`C:\`), OS 시스템 폴더에 대한 `/MIR` 및 자동정리 등록을 차단합니다.
   - `RunDryRunAsync()`로 실제 `robocopy.exe ... /L` 드라이런을 수행하여 `*EXTRA` 삭제 대상 수량·용량·미리보기 경로를 사전 산출합니다.
3. **`RobocopyExitCodeAnalyzer.cs`**:
   - `0~7` 정상 완료와 `-1`(강제 중지/오류) 및 `8+` 오류를 5-비트 플래그(`1`, `2`, `4`, `8`, `16`)로 분해하여 `SystemTrayNotifier`와 요약 HUD 모두 일관된 진단 결과를 제공합니다(`RawExitCode` 속성 및 24시간 이상 `(int)elapsed.TotalHours` 포맷 지원).
4. **`NasDiscoveryService.cs` (`v2.20.6~v2.20.9`)**:
   - `WNetGetConnection`(`mpr.dll`), 활성 `net use` 세션, `cmdkey /list`, WS-Discovery UDP(`239.255.255.250:3702`, `CancellationTokenSource` 타임아웃 적용), ARP + 물리/기본 게이트웨이 어댑터 우선순위 기반 상위 3개 `/24` 서브넷 TCP 포트 `445` 병렬 스캔으로 LAN 내 NAS 장비를 자동 탐지합니다. Win32 `NetShareEnum`(`netapi32.dll`, `IPC$` 사전 인증 및 `net view` 폴백 포함)으로 정확한 `\\Host\Share` 목록을 반환하며, 메인 화면과 이지 마법사 모두 **계정 입력 → 자동 탐색/연결 → NAS 대상 지정 → PC 원본 확인** 순으로 진입합니다.
5. **`SelfUpdateService.cs` (`v2.20.10~v2.23.4`)**:
   - GitHub Releases `assets`에서 설치형(`SetupInstaller`) 또는 포터블(`PortableExecutable`) 바이너리를 실행 환경에 맞게 자동 선별하고 `github.com`/`githubusercontent.com` HTTPS 리다이렉트만 허용합니다.
   - 1차 사용자 확인 후 스트리밍 다운로드·Windows PE(`MZ`) 헤더·`SHA-256` 해시 검증을 완료하며, 2차 최종 사용자 확인 시 `RequestGracefulShutdown`으로 트레이 최소화 가드를 우회 종료한 뒤 `%TEMP%\RoboBackupStudio_SelfUpdate_<pid>.cmd` 스크립트가 `/SILENT` Inno Setup 설치 또는 `.bak` 롤백 보호 포터블 교체·자동 재실행을 수행합니다.
6. **`RoboProfileQueueService.cs` & `LocalizationService.cs` (`v2.21.0~v2.23.4`)**:
   - 다중 백업 프로필 관리(마지막 프로필 삭제 차단, 순서 이동), 평문 NAS 비밀번호를 제외한 JSON 내보내기/검증 기반 가져오기(`00:00~23:59` 시각·범위 클램핑·오염 키 차단) 및 `continue-on-error` 순차 큐 실행 엔진을 제공합니다.
   - `LocalizationService`는 KO/EN 전체 UI 및 Core 상태 메시지 키(`retention.*`, `restore.*`, `webhook.*`, `queue.*`)를 관리하고 `en-US`·`ko-KR` 등 로케일 코드를 안전 정규화합니다.
7. **`RoboTimeMachineRestoreService.cs` (`v2.22.0~v2.23.4`)**:
   - `yyyy-MM-dd_HHmmss` 스냅샷의 역검증 파싱(달력 이월 차단) 및 유효 타임스탬프 우선 정렬, `LastWriteTimeUtc` 기반 파일 차이 분석(`RestorePlanItem` `INotifyPropertyChanged`), `/L` 드라이런 + 5-비트 비트마스크 커밋 게이트(`CanCommitRestore`), 선택적 `.bak_*` 자동 보존 복원 및 계층형 이중 스냅샷 트리 비교(`BuildSnapshotTreeDiff` / `CompareSnapshotFoldersAsync`)를 수행합니다.
8. **`RoboSnapshotRetentionService.cs` (`v2.23.0~v2.23.4`)**:
   - `minKeepLatest >= 1`·일간/주간(ISO-Week)/월간 GFS 보존, `MaxAgeDays`(최대 보존 일수), `MaxSnapshots`(최대 스냅샷 수), `MaxTotalSizeMb`(최대 용량 예산) 복합 평가를 수행하며, `FilterDecisions` 필터·검색, 가독성 사유/연령 라벨(`ReasonsDisplay`, `AgeDaysLabel`), 미인식 폴더 보호, 드라이브 루트·경로 이탈·공유 없는 UNC 서버 루트·Windows 시스템 루트 및 NTFS `ReparsePoint` 순회/삭제 차단, 명시적 동의 확인 게이트, 수식 인젝션 방어 UTF-8 BOM CSV 및 JSON 리포트 내보내기를 제공합니다.
9. **`WebhookNotificationService.cs` (`v2.22.0~v2.23.4`)**:
   - Discord, Slack, Telegram, Generic HTTPS 4종 채널을 지원하며, 비HTTPS·`localhost`·자격증명 포함 URL 차단, `both`/`failure_only`/테스트 발송 정책 및 디스크에 웹훅 URL/토큰 평문을 남기지 않는 메모리 전용 시크릿 관리·마스킹을 강제합니다.

---

## 📌 4. 빌드 및 배포 무결성 검증

1. **최소 외부 종속성 (BCL 중심 설계)**:
   - .NET 8.0 (`net8.0-windows`) 표준 BCL, Windows Native Win32 P/Invoke 및 공식 `System.ServiceProcess.ServiceController` 패키지만 사용하여 빌드 호환성을 보장합니다.
2. **`build.bat` 자동 빌드 지원**:
   - `build.bat` 실행 시 `docs/PATCH_NOTES.md` 최신 버전을 자동 파싱하여 단일 실행 파일(`publish/RoboBackupStudio_v2.23.4_Portable.exe`), 언팩 앱(`publish/app/`), Inno Setup 설치 패키지(`publish/RoboBackupStudio_v2.23.4_Setup.exe`)를 빌드합니다.
3. **최소 실행 권한**:
   - VSS 스냅샷 생성(`RoboVssProvider`), 방화벽 등록(`netsh`), 작업 스케줄러(`schtasks`) 및 NTFS 하드링크(`RoboTimeMachine`) 구동 시 관리자 권한(UAC 승인)이 권장되며 `app.manifest`에 `<requestedExecutionLevel level="requireAdministrator" />`로 선언되어 있습니다.
