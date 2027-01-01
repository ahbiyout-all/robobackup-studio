# Windows 작업 스케줄러 · 헤드리스 CLI & 실시간 폴더 감시 자동화 가이드 (v2.26.0)

RoboBackup Studio는 Windows OS 내장 **작업 스케줄러 (`schtasks.exe`)**, **앱 내장 헤드리스 CLI (`RoboBackupStudio.exe --run-profile/--run-queue`)**, **`RoboSyncWatch` 실시간 폴더 감시**를 활용하여 백업 및 아카이브 정리 작업을 안정적으로 자동 실행합니다. (`v2.24.0`에서 비실용 Windows 서비스 모드를 정리하고 작업 스케줄러 중심으로 단일화했습니다.)
사용자 지정 작업 이름(Task Name) 다중 관리, 매시간(`HOURLY`)·매일·매주·매월 스케줄링, 로케일 안전 시작일(`/sd`), XML 임포트/내보내기를 모두 지원합니다.

---

## 1. 정기 백업 스케줄러 CLI 자동 등록 (`schtasks.exe`)

관리자 권한의 CMD/PowerShell에서 생성되는 정기 백업 등록 명령어 구문입니다.

```cmd
schtasks /create /tn "RoboBackupStudio_AutoSync" /tr "cmd.exe /c robocopy \"C:\Source\" \"D:\Target\" /MIR /MT:16 /ZB /FFT /R:2 /W:5" /sc DAILY /st 03:00 /rl HIGHEST /f
```

- `/tn`: 작업 스케줄러 이름 (**사용자 지정 가능**, 예: `Finance_Nightly_Backup`)
- `/sc DAILY`: 반복 주기 (`HOURLY`, `DAILY`, `WEEKLY`, `MONTHLY` 지원)
- `/st 03:00`: 실행 기준 시각 (`HOURLY` 시에도 시작 시각 지정 가능)
- `/rl HIGHEST`: 최고 관리자 권한으로 실행 (UAC 프롬프트 무인 통과 및 SeBackupPrivilege 권한 획득)
- `/sd`: 시작 날짜 지정 (미래 날짜일 때만 Windows 현재 로케일 형식 `CultureInfo.CurrentCulture`의 `"d"` 포맷으로 안전 전달)
- `/f`: 기존 동일 이름 작업 덮어쓰기

---

## 2. 배치(`.bat`) 생성 규격 · VSS 연동 · 실시간 감시 (`v2.24.0`)

1. **음수 종료코드 오판 방지**:
   - 생성되는 모든 `.bat` 스크립트(이지 마법사/스케줄러/NAS 배치 포함)는 `buildRobocopyCommand` 및 `if %RC_EXIT% GEQ 0 if %RC_EXIT% LEQ 7` 조건을 사용하여 `-1`(실행 실패/중단)이 정상 완료(`exit /b 0`)로 처리되지 않도록 차단합니다.
2. **작업명 안전 정규화·따옴표 이스케이프 & 사후 검증 (`RoboBackup_AutoSync`)**:
   - `resolveScheduleTaskName()` 중앙 헬퍼 및 `generateSchtasksCommand()` 내부 따옴표·작업명 이스케이프를 적용하며, `RegisterCleanupTaskAsync`는 등록 직후 `QuerySchtasksWithEncodingSafe` 조회로 실제 스케줄러 등록 성공 여부와 진단 메시지를 확인합니다.
3. **VSS 자동 스냅샷 연동 (`RoboVssProvider` / `setlocal enabledelayedexpansion`)**:
   - `Tab 1`에서 **자동 VSS 스냅샷 사용**을 활성화하면 `vssadmin create shadow` 출력을 한국어(`섀도 복사본 ID`)·영문(`Shadow Copy ID`) 모두 파싱한 뒤 임시 심볼릭 링크(`mklink /d`)를 통해 잠금 파일 복사를 수행하고 종료 시 즉시 `rmdir` 및 `vssadmin delete shadows`로 자원을 회수합니다.
4. **실시간 폴더 감시 (`RoboSyncWatch`, Tab 3)**:
   - `Tab 3 (백업 스케줄러)`의 실시간 감시 카드를 활성화하면 디바운스 안정화 시간(Quiet Period) 이후 자동으로 백업을 트리거하며 실행 중 중복 재진입을 차단합니다.
5. **헤드리스 CLI 무인 실행 모드 & `.bat` 자동 폴백 (`v2.25.0~v2.26.0`, `Program.cs`, `Core/RoboHeadlessCliRunner.cs`)**:
   - 작업 스케줄러 등록 시 `BuildScheduledTaskAction()` / `resolveScheduledTaskAction()`이 **헤드리스 CLI 무인 모드**를 기본(`/tr`)으로 선택하며, 사용자가 비활성화했거나 실행 파일이 없으면 안전하게 `.bat` 배치 스크립트로 자동 폴백합니다. (폴백 `.bat` 파일은 항상 디스크에 함께 생성됩니다.)
   - 전역 정책(`automation_policy_v1.json`)에 정의된 자동 SHA-256 검증, 실패 파일 제한 재시도(최대 0~2 라운드), 공유 GFS 보존 한도(`--prune`)를 GUI와 CLI가 동일하게 적용합니다.
   - 예: `"C:\Program Files\RoboBackupStudio\RoboBackupStudio.exe" --run-profile "Daily Docs" --snapshot --verify-hash --prune`
   - 지원 인수: `--run-profile "<이름>"`, `--run-queue`, `--snapshot`, `--verify-hash`, `--prune`, `--dry-run`, `--help`.

---

## 3. 사용자 지정 스케줄러 명칭(Task Name) 다중 관리

기존에는 `RoboBackupStudio_AutoSync` 단일 이름으로만 등록되었으나, v1.5.0부터는 사용자가 원하는 작업 명칭을 자유롭게 지정할 수 있습니다.

### 활용 예시:
- **업무용 문서 백업**: `/tn "OfficeDocs_AutoSync"`
- **서버 야간 마이그레이션**: `/tn "Server_Migration_Nightly"`
- **D드라이브 아카이브 정리**: `/tn "DriveD_Monthly_Purge"`

스케줄러 탭에서 작업 명칭을 변경하면 현황 조회(`/query`) 및 작업 삭제(`/delete`)도 해당 작업 이름을 기준으로 정확하게 연동됩니다.

---

## 4. 오래된 파일 자동정리 스케줄러 등록 (Auto Cleanup Scheduler)

지정된 보관 기간(N일), 용량 한계치(N GB) 또는 복합(`Both`) 조건을 초과하는 백업/아카이브 파일을 Windows 작업 스케줄러가 정기적으로 무인 삭제하도록 예약합니다. (드라이브 루트 `C:\` 및 Windows 시스템 폴더는 C# `BackupSafetyValidator.IsDriveRootOrSystemFolder()`와 React `isDangerousCleanupPath()` 양쪽에서 자동정리 스캔·내보내기·등록이 원천 차단되며, 쉼표/세미콜론 다중 와일드카드 필터 및 `-LiteralPath`·작은따옴표/XML 이스케이프가 적용됩니다.)

### 1) 기간 기준 자동정리 (예: 30일 경과 파일 매주 일요일 새벽 4시 자동 삭제):
```cmd
schtasks /create /tn "RoboBackupStudio_AutoCleanup" /tr "powershell.exe -NoProfile -ExecutionPolicy Bypass -Command \"Get-ChildItem -LiteralPath 'D:\Backup_Storage\Public_Documents' -Recurse -File | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force\"" /sc WEEKLY /sd 2026/12/01 /st 04:00 /rl HIGHEST /f
```

### 2) 용량 기준 자동정리 (예: 총 50GB 초과 시 오래된 파일부터 자동 정리):
```cmd
schtasks /create /tn "RoboBackupStudio_AutoCleanup" /tr "powershell.exe -NoProfile -ExecutionPolicy Bypass -Command \"$maxBytes=50GB; $files=Get-ChildItem -LiteralPath 'D:\Backup_Storage\Public_Documents' -Recurse -File | Sort-Object LastWriteTime; $total=($files | Measure-Object -Property Length -Sum).Sum; if($total -gt $maxBytes){ $purge=$total-$maxBytes; $acc=0; foreach($f in $files){ if($acc -ge $purge){break}; Remove-Item -LiteralPath $f.FullName -Force; $acc+=$f.Length } }\"" /sc WEEKLY /sd 2026/12/01 /st 04:00 /rl HIGHEST /f
```

---

## 5. 작업 스케줄러 현황 조회 (`schtasks /query`)

등록된 스케줄 작업의 상태 및 실행 이력을 CLI로 즉시 조회할 수 있습니다.

```cmd
REM 백업 동기화 작업 조회 (지정한 이름으로 조회)
schtasks /query /tn "RoboBackupStudio_AutoSync" /fo LIST

REM 자동정리 작업 조회
schtasks /query /tn "RoboBackupStudio_AutoCleanup" /fo LIST
```

RoboBackup Studio 앱 내 **⏰ 백업 스케줄러(Tab 3)** 및 **🕰️ 스냅샷 복원 & 자동정리(Tab 4)** 탭에서 **`📋 작업 스케줄러 등록 현황`** 카드 뷰를 통해 다음 실행 시간, 마지막 실행 결과, 활성 상태를 실시간으로 직접 확인하실 수 있습니다.

---

## 6. 작업 스케줄러 원클릭 삭제 (`schtasks /delete`)

스케줄 작업을 삭제하고자 할 때는 아래 명령어를 통해 강제 삭제할 수 있습니다.

```cmd
REM 백업 동기화 작업 삭제
schtasks /delete /tn "RoboBackupStudio_AutoSync" /f

REM 자동정리 작업 삭제
schtasks /delete /tn "RoboBackupStudio_AutoCleanup" /f
```

RoboBackup Studio UI에서 **`🗑️ 작업 스케줄 삭제`** 버튼을 누르면 지정된 작업 이름에 맞는 삭제 명령어가 백그라운드에서 즉시 수행됩니다.

---

## 7. XML 스키마 임포트 방법

1. RoboBackup Studio의 **예약 백업 관리** 탭에서 **Task Scheduler XML**을 복사합니다.
2. `RoboTask.xml` 파일로 저장합니다.
3. 윈도우 실행창(`Win + R`) ➔ `taskschd.msc` 입력 후 실행.
4. 작업 스케줄러 오른쪽 메뉴에서 **'작업 가져오기(Import Task...)'** 선택 후 XML 파일 등록.
