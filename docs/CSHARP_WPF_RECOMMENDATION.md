# C# WPF MVVM 개발 언어 및 프레임워크 추천서

윈도우(Windows) 환경에서 Robocopy 기반 전용 백업 앱을 구축할 때 **C#과 WPF(MVVM 패턴)**를 추천하는 기술적 이유와 아키텍처 분석 문서입니다.

---

## 1. 프레임워크 비교 분석

| 평가 항목 | C# .NET 8 + WPF (권장) | Electron (Web-Tech) | Python + PyQt |
| :--- | :--- | :--- | :--- |
| **RAM 메모리 사용량** | **~ 35 MB** | ~ 200 MB+ | ~ 70 MB |
| **앱 초기 실행 속도** | **< 0.1 초 (즉시 실행)** | 1.5 ~ 2.5 초 | ~ 0.8 초 |
| **실행 파일 크기** | **~ 15 MB (SingleFile)** | ~ 80 MB+ | ~ 35 MB |
| **Windows API/COM 연동**| **완벽 (Native Interop)** | 제한적 (Node.js IPC) | 중간 (pywin32 필요) |
| **프로세스 스트림 캡처** | **Native Async Pipeline** | ChildProcess Event | subprocess.Popen |

---

## 2. C# + WPF 선정이 최적인 5가지 이유

### ① 초경량 메모리 및 0.1초 즉시 구동 (.NET 8 Native Single-File)
- `net8.0-windows` 기반 단일 파일(`PublishSingleFile=true`)로 빌드하면 실행 메모리가 약 **35MB**에 불과합니다.
- 백그라운드 트레이 모드로 상시 대기하더라도 시스템 리소스(CPU/RAM) 점유율이 거의 없습니다.

### ② Robocopy.exe 프로세스 스트림 직결 & 안전 파싱 (Native Process Piping)
- `System.Diagnostics.Process`의 `OutputDataReceived`/`ErrorDataReceived` 비동기 파이프라인과 `Task.Run` 병렬 stdout/stderr 읽기(버퍼 데드락 방지), `CodePagesEncodingProvider`(다국어 OEM 인코딩), `DispatcherPriority.Background` 동기화로 프레임 드랍이나 통계 표 누락 없이 실시간 파싱합니다.
- `ProcessStartInfo.ArgumentList` 분리 실행과 `RobocopyExitCodeAnalyzer` 5-비트 진단으로 보안성과 정확도를 동시에 확보합니다.

### ③ 윈도우 작업 스케줄러(`schtasks.exe`) & `RoboSyncWatch` 완벽 연동
- Windows OS 내부의 `schtasks.exe` 및 `FileSystemWatcher`(`RoboSyncWatch`)를 직접 제어하여, 정기 무인 예약 백업과 디바운스 기반 실시간 폴더 감시를 안정적으로 수행합니다.

### ④ MVVM 패턴을 통한 UI와 비즈니스 로직의 완벽 분리 (`v2.24.0` 5-탭 통합 & 안정성 강화)
- **View (XAML)**: 5-탭 통합 워크플로우, 4종 멀티 테마 UI, 드래그 앤 드롭, `/MIR` `/L` 삭제 사전검증 승인 모달, 설정 자동 저장 상태 배지, 2단계 사용자 확인형 GitHub 셀프 업데이트 센터.
- **ViewModel (C#)**: `MainViewModel`·`ProfilesAndLanguage`·`RestoreAndAlerts`의 `INotifyPropertyChanged`, `RelayCommand`, `IsRobocopyRunning` 재진입 차단 가드, `try/catch` 비동기 예외 경계(`EasyWizardApplyAndStartAsync`), `RequestGracefulShutdown` 트레이 우회 안전 종료 및 `%LocalAppData%` JSON 프로필·테마 영구 자동 저장(`FlushAutoSaveIfPending`).
- **Core (`RoboBackupStudio.Core`)**: `RobocopyCommandBuilder`, `BackupSafetyValidator`, `RobocopyExitCodeAnalyzer`, `NasDiscoveryService`, `SelfUpdateService` 및 `Path.GetRelativePath` 기반 5대 활성 코어 엔진(`RoboDiffEngine`, `RoboVssProvider`, `RoboSyncWatch`, `RoboTimeMachineRestoreService`, `RoboSnapshotRetentionService`).

### ⑤ 드래그 앤 드롭 및 윈도우 탐색기 통합
- WPF XAML의 `AllowDrop="True"` 이벤트 핸들러를 통해 탐색기 폴더를 UI로 직접 드래그하여 원본/대상 경로를 설정할 수 있습니다.
