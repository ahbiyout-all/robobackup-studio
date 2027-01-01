# WPF + MVVM Robocopy 백업 애플리케이션 아키텍처 및 구현 가이드

Windows 환경에서 Robocopy 유틸리티를 GUI 기반으로 래핑하고, **WPF + MVVM (Model-View-ViewModel)** 패턴으로 구축하는 전체 시스템 구조 및 핵심 코드 설계 문서입니다.

---

## 1. Robocopy 기반 백업 솔루션의 핵심 장점

1. **고성능 멀티스레드 복사**
   - Windows 내장 `robocopy.exe`는 `/MT:n` (1~128 스레드) 옵션을 지원하여, 일반 탐색기 파일 복사보다 대용량 및 다수 소형 파일 전송 속도가 최대 몇 배 이상 빠릅니다.
2. **정확하고 완벽한 1:1 동기화 (`/MIR`)**
   - 원본 변경 사항을 대상 폴더에 완벽 반영하며, 원본에서 삭제된 파일도 안전하게 정리하여 동기화 유지가 용이합니다.
3. **네트워크 및 오류 복원력 (`/ZB`, `/R`, `/W`)**
   - 네트워크 NAS 단락 시 자동 재시도 및 재개 가능 백업 모드(`/ZB`)를 지원하여 안정적인 파일 복사를 보장합니다.
4. **C# `System.Diagnostics.Process` 프로세스 자동화**
   - 백그라운드 콘솔 프로세스 비동기 파이프라인으로 백업 작업을 제어하여 UI 응답성을 유지합니다.

---

## 2. WPF + MVVM 구현 시 구조 및 역할 분담

| 구성 요소 | 역할 | 상세 설명 |
| :--- | :--- | :--- |
| **Model** | 데이터 및 설정을 표현하는 클래스 | `BackupJob`, `RobocopySummaryReport`, `BackupTelemetryPoint`, `ScheduledTaskItem` 등 상태 관리 |
| **View (XAML)** | 사용자 인터페이스 | `MainWindow.xaml` — 테마 aware 바인딩, 읽기 전용 속성은 반드시 `Mode=OneWay` 명시 |
| **ViewModel** | UI와 백엔드 로직 연결 | `MainViewModel` — `ICommand` (RelayCommand), `/MIR` `/L` 사전 검증 모달, 텔레메트리 관리 |
| **Core** | 안전성 검증 · 스냅샷 · 자동 복구 & 프로세스 제어 | `RobocopyCommandBuilder`, `BackupSafetyValidator`, `RobocopyExitCodeAnalyzer`, `RoboTimeMachineRestoreService`, `RoboSnapshotRetentionService`, `GlobalAutomationPolicyService`, `FailedFileRetryService`, `RoboHeadlessCliRunner` |

### 🧩 메커니즘 상세
- **명령 바인딩 (Command Binding)**: 실행, `/L` 시뮬레이션, 중지, 로그 저장, 스케줄러 제어, 전역 정책 저장(`SaveGlobalPolicyCommand`), 추출 실패 파일 재시도(`RetryExtractedFailedFilesCommand`) 등 버튼 동작을 `RelayCommand`로 연결합니다.
- **비동기 stdout/stderr EOF 동기화 및 사후 자동 복구 (`v2.26.0`)**: `OutputDataReceived`/`ErrorDataReceived` 이벤트를 `TaskCompletionSource`로 완료 대기(`await Task.WhenAll(outputTcs.Task, errorTcs.Task)`)하고, 단일 GUI 백업 종료 후 UI 디스패처 외부 `Task.Run` 컨텍스트에서 `RunPostBackupVerifyAndRetryAsync()`를 순차 실행하여 교착 없이 SHA-256 자동 검증과 제한 재시도를 수행합니다.
- **중앙 명령 빌더 & 안전 가드레일**: `BackupSafetyValidator.ValidatePaths()`와 `/MIR` 실행 전 `/L` 드라이런 게이트 통과 후 `RobocopyCommandBuilder.BuildArguments()`로 실행 인수를 조립합니다.

---

## 3. C# WPF MVVM 구현 예시 코드

```csharp
using System;
using System.Collections.ObjectModel;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Threading;
using RoboBackupStudio.Core;

namespace RoboBackupStudio.ViewModels
{
    public class RobocopyViewModel : ViewModelBase
    {
        private string _sourcePath = @"C:\Source";
        private string _destinationPath = @"D:\Target";
        private bool _isMir = true;
        private bool _isBusy;

        public string SourcePath { get => _sourcePath; set { _sourcePath = value; OnPropertyChanged(); } }
        public string DestinationPath { get => _destinationPath; set { _destinationPath = value; OnPropertyChanged(); } }
        public bool IsMir { get => _isMir; set { _isMir = value; OnPropertyChanged(); } }
        public bool IsBusy { get => _isBusy; set { _isBusy = value; OnPropertyChanged(); } }

        public ObservableCollection<string> Logs { get; } = new();
        public ICommand RunCommand { get; }

        public RobocopyViewModel()
        {
            RunCommand = new RelayCommand(async () => await RunRobocopyAsync(), () => !IsBusy);
        }

        private async Task RunRobocopyAsync()
        {
            // 1. 경로 안전성(자기포함/드라이브 루트/시스템 폴더) 사전 검증
            var validation = BackupSafetyValidator.ValidatePaths(SourcePath, DestinationPath, IsMir);
            if (!validation.IsValid)
            {
                Logs.Add($"[안전 차단] {validation.GetSummaryMessage()}");
                return;
            }

            var options = new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = SourcePath,
                DestinationPath = DestinationPath,
                IsMir = IsMir,
                Threads = 16,
                IsZb = true,
                IsFft = true,
                RetryCount = 2,
                WaitTime = 5
            };

            // 2. 중앙 빌더로 후행 역슬래시(\") 깨짐 및 중복 플래그 없이 인수 생성
            string arguments = RobocopyCommandBuilder.BuildArguments(options);
            var oemEncoding = RobocopyCommandBuilder.GetSafeOemEncoding();

            IsBusy = true;
            try
            {
                var processInfo = new ProcessStartInfo
                {
                    FileName = "robocopy.exe",
                    Arguments = arguments,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    StandardOutputEncoding = oemEncoding,
                    StandardErrorEncoding = oemEncoding
                };

                using var process = new Process { StartInfo = processInfo, EnableRaisingEvents = true };
                var outputClosed = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                var errorClosed = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);

                process.OutputDataReceived += (_, e) =>
                {
                    if (e.Data == null) { outputClosed.TrySetResult(true); return; }
                    Application.Current?.Dispatcher?.BeginInvoke(new Action(() =>
                    {
                        Logs.Add(e.Data);
                        if (Logs.Count > 2000) Logs.RemoveAt(0);
                    }), DispatcherPriority.Background);
                };

                process.ErrorDataReceived += (_, e) =>
                {
                    if (e.Data == null) { errorClosed.TrySetResult(true); return; }
                    Application.Current?.Dispatcher?.BeginInvoke(new Action(() => Logs.Add($"[ERR] {e.Data}")), DispatcherPriority.Background);
                };

                process.Start();
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();

                await Task.WhenAll(process.WaitForExitAsync(), outputClosed.Task, errorClosed.Task);
                await Application.Current!.Dispatcher.InvokeAsync(() => { }, DispatcherPriority.Background);

                // 3. 5-비트 종료코드 정밀 분석 (음수 -1 오판 방지)
                var analysis = RobocopyExitCodeAnalyzer.Analyze(process.ExitCode);
                Logs.Add($"[{DateTime.Now:HH:mm:ss}] {analysis.Title} (Code: {analysis.ExitCode} | {analysis.BitmaskSummary})");
            }
            finally
            {
                IsBusy = false;
            }
        }
    }
}
```

---

## 4. 구현 완료된 고급 기능 및 안전 아키텍처 (v2.25.0)

1. **사용자 확인형 셀프 업데이트 & 트레이 무결 종료 (`v2.20.10~v2.24.0`, `Core/SelfUpdateService.cs`, `MainWindow.xaml.cs`)**:
   - GitHub Releases 자산 분류(`SetupInstaller`/`PortableExecutable`)와 공식 HTTPS 리다이렉트 검증 후, **1차 사용자 확인**을 거쳐 스트리밍 다운로드·진행률 보고·PE(`MZ`) 헤더·`SHA-256` 해시 검증을 수행합니다.
   - **2차 최종 사용자 확인** 승인 시 `FlushAutoSaveIfPending(stopTimer: true)`로 설정을 저장하고 `RequestGracefulShutdown` → `ExitApplicationFromTray`로 트레이 최소화 가드(`_isExitingFromTray`)를 안전 우회 종료한 뒤 `%TEMP%\RoboBackupStudio_SelfUpdate_<pid>.cmd`가 `/SILENT` Inno Setup 설치 또는 `.bak` 롤백 포터블 교체 후 자동 재실행합니다.
2. **프로세스 파이프 데드락 차단·비동기 예외 안전화·NAS 가짜 IP 제거 (`v2.20.8~v2.20.9`, `MainViewModel.cs`)**:
   - `SaveNasCredentialAsync`, `ConnectNetUseAsync`, `AuthenticateSmbShareAsync`, `RegisterCleanupTaskAsync` 등 모든 외부 CLI 실행에서 `WaitForExit` 전 `Task.Run` 병렬 stdout/stderr 읽기 및 미사용 파이프 제거를 적용해 버퍼 가득 참으로 인한 멈춤 현상을 예방합니다.
   - `EasyWizardApplyAndStartAsync()`를 `async Task` + `try/catch`로 전환하고, `RunRobocopyAsync()` 시작 시 `TotalFiles`/`TotalDirs` 초기화 및 `(int)elapsed.TotalHours` 장기 경과 시간 포맷을 적용했으며, `ShowNasPathInputDialog`·`SetSampleNasPath`의 가짜 IP 강제 주입을 제거했습니다.
3. **NAS 백업 진입 순서 최적화 (`v2.20.7`, `MainWindow.xaml`, `MainViewModel.cs`)**:
   - 메인 화면 NAS 확장 패널을 프리셋 직후·원본/대상 폴더 카드 상단에 배치하여 `lan_nas`/`nas_safe` 프리셋 선택 시 자동 확장(`IsNasExpanderOpen = true`) 및 LAN 탐색을 자동 트리거하고, 이지 백업 마법사 2단계(`EasyStep2Title` = `"2️⃣ NAS 연결·폴더"`)에서는 `IsEasyWizardNasSectionVisible` 전용 뷰로 **① 1-1. ID/PW → 1-2. 자동 탐색/공유폴더 → 1-3. 연결 테스트 ➔ ② 대상 NAS 폴더 ➔ ③ PC 원본 폴더** 순서를 강제합니다.
4. **로컬 네트워크 NAS 자동 탐색 & Win32 `NetShareEnum` 공유 폴더 조회 (`v2.20.6~v2.20.8`, `Core/NasDiscoveryService.cs`)**:
   - `WNetGetConnection`, `net use`, `cmdkey /list`, WS-Discovery(UDP 3702, `CancellationTokenSource` 타임아웃), ARP + 물리/기본 게이트웨이 어댑터 우선순위 기반 로컬 서브넷 TCP `445` 병렬 스캔과 Win32 `NetShareEnum`(`netapi32.dll`)으로 NAS 장비 및 정확한 `\\Host\Share` 공유 경로를 탐지하며, 메인 NAS 확장 패널·이지 백업 마법사 2단계·`ShowNasPathInputDialog`에서 클릭 한 번으로 대상 경로에 적용합니다.
5. **초보자 안심 마법사 NAS 사전 접속 인증 & SMB 선행 연결 (`v2.20.5`)**:
   - 이지 백업 마법사 2단계에서 NAS 아이디/비밀번호(`EasyWizardNasUsername`/`EasyWizardNasPassword`, `cmdkey`/`net use`)를 미리 입력·테스트하며, `[폴더 찾기]`, 단계 이동, `/L` 시뮬레이션 및 `RunRobocopyAsync()` 실행 직전 `AuthenticateSmbShareAsync()`로 SMB 세션을 자동 연결(오류 1219 충돌 세션 정리 후 재시도 포함)해 공유 폴더 미연결 오류를 차단합니다.
6. **`/L` Dry-Run 시뮬레이션, `/MIR` 삭제 사전검증 & 동시 실행 재진입 가드 (`v2.20.4`)**:
   - `/MIR` 실행 시 `BackupSafetyValidator.RunDryRunAsync()`로 삭제 예정(`*EXTRA`) 파일/폴더와 용량을 먼저 계산하고, 취소(`_dryRunCts.Cancel()`) 시 실제 백업으로 넘어가지 않도록 즉시 차단합니다.
   - `RunRobocopyAsync()` 진입부 `if (IsRobocopyRunning) return;` 및 `RoboSyncWatch.SyncTriggered`의 `!IsBusy && !IsRobocopyRunning` 이중 검사로 백업 실행 중 중복 트리거·경합을 원천 차단합니다.
7. **영구 설정 자동 저장 (`Auto-save settings`) & 테마·종료 플러시 (`v2.20.2~v2.20.3`)**:
   - `AutoSaveProfileSnapshot` DTO를 `%LocalAppData%\RoboBackupStudio\autosave_profile.json`에 주기적(5초 `DispatcherTimer` + 변경 디바운스) 저장 및 재시작 시 자동 복원(`ApplyLoadedAutoSaveTheme()` 포함)하며, 창 종료(`MainWindow_Closing`) 및 트레이 최소화 시 `FlushAutoSaveIfPending()`으로 보류 중인 변경 사항을 즉시 플러시합니다.
8. **프로필 모드·스레드·프리셋 양방향 동기화 정합성 (`v2.20.3`, `v2.20.8`)**:
   - `IsMt16` setter가 `_threads = value ? 16 : 1`을 즉시 동기화하고 `ApplyWizardSettingsToMainJob`/`ApplyWizardSettingsToMain`에서 `Threads`가 `IsMt16`에 의해 덮어쓰이지 않도록 순서를 고정하여 `RobocopyCommandBuilder`의 `/MT:` 우선순위와 UI 체크박스를 일치시키며, `IsMir`/`IsE`/`IsS` 상호 배타 및 `ApplyPreset()` 플래그 구성을 XAML 버튼 레이블과 100% 일치시킵니다.
9. **오래된 파일 자동 정리 엔진 (Auto Cleanup Engine - `v2.20.8`)**:
   - 기간 기준(`Days`), 용량 기준(`Size`), 복합 기준(`Both`) 및 쉼표/세미콜론(`,`, `;`) 다중 와일드카드 패턴(`FileSystemName.MatchesSimpleExpression`) 자동정리를 지원하며, `BackupSafetyValidator.IsDriveRootOrSystemFolder()`(및 React `isDangerousCleanupPath()`)로 드라이브 루트(`C:\`)나 시스템 폴더에 `Remove-Item` 스케줄이 등록되는 것을 방지합니다.
10. **윈도우 작업 스케줄러(`schtasks.exe`) & 실시간 폴더 감시(`RoboSyncWatch`)**:
    - Tab 3(백업 스케줄러)에서 `ArgumentList` 분리 실행, 로케일 안전 `/sd` 날짜 포맷, `RegisterCleanupTaskAsync` 사후 조회 검증(`QuerySchtasksWithEncodingSafe`), Batch/XML 내보내기 및 `RoboSyncWatch` 실시간 감시 구동을 통합 제어합니다. (`v2.24.0`에서 비실용 Windows 서비스 모드 및 방화벽 카드는 정리됨)
11. **UAC Elevation & `/ZB` 백업 권한 에러 자동 감지**:
    - `/ZB` 사용 시 `SeBackupPrivilege` 권한이 없으면 Robocopy Exit Code 16을 감지해 `/ZB` 해제 재시도 또는 UAC 관리자 재시작(`RestartAsAdminCommand`)을 안내합니다.
12. **모듈형 Partial ViewModel 아키텍처 (`MainViewModel.ProfilesAndLanguage.cs`, `MainViewModel.RestoreAndAlerts.cs`, `v2.21.0~v2.24.0`)**:
    - 다중 프로필/순차 큐/KO-EN 다국어 상태와 타임머신 복원·트리 비교·GFS 보존 정리·전용 보존 정책 서브 패널·웹훅 알림 상태를 독립 partial 클래스로 분리해 유지보수성과 바인딩 명확성을 높였습니다.
    - 프로필 전환 시 `_sessionNasPasswords` 메모리 전용 딕셔너리에서 안전하게 비밀번호를 분리 보관하고, `ui_prefs.json`으로 선택 언어를 영구 복원합니다.
13. **타임머신 스냅샷 안전 복원 마법사 & `/L` 비트마스크 게이트 (`v2.22.0~v2.24.0`)**:
    - `RestorePlanItem`의 `INotifyPropertyChanged`와 `MainViewModel.RestoreAndAlerts`의 `PropertyChanged` 구독을 통해 개별 파일 체크 변경 시 즉시 `/L` 사전 검증(`InvalidateRestoreDryRun`)을 무효화합니다.
    - `LastWriteTimeUtc` 기반 차이 분석, `0~7` 종료코드 비트마스크 승인 게이트(`CanCommitRestore`), `.bak_*` 자동 백업 및 Tab 4(`스냅샷 복원 & 자동정리`)에 통합된 A ⇄ B 이중 스냅샷 트리 비교를 지원합니다.
14. **전용 스냅샷 보존 정책 서브 패널 · 드라이런 미리보기 모달 & 리포트 (`v2.23.0~v2.24.0`)**:
    - Tab 4(`스냅샷 복원 & 자동정리`)에 타임머신 복원 마법사, 전용 보존 정책 서브 패널(`MaxSnapshots`, `MaxAgeDays`, 프리셋/초기화, 접이식 GFS/용량 한도), 오래된 파일 자동 정리를 통합 배치하고 `Panel.ZIndex="9998"` 드라이런 미리보기 모달을 제공하며, 필터/검색/빈 상태(`IsRetentionModalEmpty`), 가독 사유(`ReasonsDisplay`)·연령(`AgeDaysLabel`), 명시적 동의 게이트, UNC/시스템 루트/NTFS `ReparsePoint` 차단을 강제합니다.
    - CSV 내보내기는 수식 인젝션 무해화(`SanitizeCsvCell`)와 함께 UTF-8 BOM(`encoderShouldEmitUTF8Identifier: true`)으로 저장되어 Excel 한글 깨짐을 방지하며, JSON 리포트는 표준 비-BOM UTF-8(`v2.24.0`)로 저장됩니다.
15. **외부 웹훅 알림 & 선택형 DPAPI 암호화 저장 (`v2.22.0~v2.25.0`, `Core/DpapiSecretStore.cs`)**:
    - 기본적으로 Discord/Slack/Telegram/Generic HTTPS 웹훅 URL과 봇 토큰은 세션 메모리에만 유지되며, 사용자가 원할 때 NuGet 무의존성 `crypt32.dll` DPAPI(현재 사용자 계정) 암호화 파일(`secrets_dpapi.json`)로 원자적 저장·복원·삭제할 수 있습니다.
    - 순차 큐 실행 실패 시 `RetryFailedQueueCommand`로 실패·건너뜀 작업만 즉시 선별 재실행할 수 있습니다.
16. **운영 안정화 허브 Partial ViewModel (`ViewModels/MainViewModel.V225Features.cs`, `v2.25.0`)**:
    - 스냅샷 폴더 자동 생성(옵트인, `RobocopyCommandBuilder.BuildArguments` `overrideDestinationPath` 및 실패 시 `autoVss` 해제 가드 포함), `DriveInfo` 백업 전 여유 공간 점검, 활성 로그 보호 로테이션, `ReparsePoint` 안전 SHA-256 무결성 검증/실패 파일 추출, 영구 실행 이력(`history_v1.json`, 원자적 저장·락·손상 백업·CSV 내보내기)을 독립 partial 클래스로 관리합니다.
17. **헤드리스 CLI 라우팅 & GitHub Actions Windows CI (`Program.cs`, `.github/workflows/windows-ci.yml`, `v2.25.0`)**:
    - CLI 인수(`--run-profile`, `--run-queue`, `--snapshot`, `--verify-hash`, `--prune`, `--dry-run`, `--help`) 전달 시 WPF 창 없이 `RoboHeadlessCliRunner`로 즉시 무인 실행하며, Ubuntu 웹 검증 및 `windows-latest` .NET 8 WPF 빌드/xUnit 테스트 파이프라인을 제공합니다.

---

## 5. ⚠️ 주요 주의사항 및 해결 방안

### ① XAML 바인딩 `Mode` 및 `ThemeCardHeaderForeground` 규약
- 읽기 전용(Getter-only) 속성(`LiveTotalFilesText`, `LiveSpeedDisplay`, `RetentionPolicySummaryLineText` 등)을 `ProgressBar.Value`나 읽기 전용 바인딩에 연결할 때는 반드시 `Mode=OneWay`를 명시하여 `RangeBase.Value` `TwoWay` 런타임 예외를 방지합니다.
- 카드 제목 전경색은 반드시 `MainViewModel`에 실존하는 `ThemeCardHeaderForeground` 또는 `ThemeTextPrimary`를 사용합니다.

### ② 경로 따옴표 및 후행 역슬래시 (`\"`) 이스케이프 방지
- 경로 끝이 `\`인 상태로 큰따옴표(`"C:\Backup\"`)로 감싸면 Windows CLI 파서가 `\"`를 리터럴 따옴표로 오인해 인수가 망가집니다.
- **해결책**: `RobocopyCommandBuilder.FormatRobocopyPath()` 및 `FormatFilterToken()`으로 후행 역슬래시를 안전 정규화(`C:\Backup`)합니다(드라이브 루트 `C:\`는 `C:\.` 또는 `"C:\\"` 처리).

### ③ 다국어 OEM 콘솔 인코딩 & 비동기 EOF 플러시
- `Program.cs` 진입점에 `Encoding.RegisterProvider(CodePagesEncodingProvider.Instance)`를 등록하고 `RobocopyCommandBuilder.GetSafeOemEncoding()`을 사용하여 한국어(CP949) 및 영문 Windows 모두 로그 깨짐을 방지합니다.
