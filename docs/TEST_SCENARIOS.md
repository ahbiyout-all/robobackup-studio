# RoboBackup Studio 단위 테스트 시나리오 명세서 (Unit Test Scenarios)

> **문서 버전**: v2.23.4  
> **최종 작성/갱신일**: 2026-12-24  
> **실행 환경**:
> - **TypeScript / Web Engine Suite**: Node.js `v22+` (`node --import tsx --test tests/*.test.ts`)
> - **C# .NET 8 WPF / Core Suite**: `.NET 8 SDK` xUnit (`dotnet test tests/RoboBackupStudio.Tests/RoboBackupStudio.Tests.csproj`)

---

## 📌 1단계: 기본 핵심 단위 테스트 시나리오 (Phase 1 — Core Suite, TS-01 ~ TS-10)

| ID | 대상 모듈 / 함수 | 테스트 목적 및 시나리오 | 기대 결과 (Expected Assertion) |
| :--- | :--- | :--- | :--- |
| **TS-01** | `formatRobocopyPath`<br>(`RobocopyCommandBuilder.FormatRobocopyPath`) | 공백 포함 경로, 후행 백슬래시(`\`/`/`), 드라이브 루트(`C:\`, `D:/`), 빈 입력 처리 검증 | 일반 경로 후행 `\` 제거 (`"D:\Backup"`), 드라이브 루트는 `"C:\\"` 유지로 CLI `\"` 깨짐 방지 |
| **TS-02** | `formatRobocopyFilterToken`<br>(`RobocopyCommandBuilder.FormatFilterToken`) | `/XF`/`/XD` 필터 토큰의 따옴표 제거, 공백·특수문자 인용, 디렉터리 후행 `\` 제거 검증 | 공백 포함 폴더 `"System Volume Information"` 인용, 단순 패턴 `*.tmp` 유지 |
| **TS-03** | `buildRobocopyCommand`<br>(`RobocopyCommandBuilder.BuildFullCommand`) | 기본 `/MIR`·`/E`·`/S`·`/PURGE` 상호 배타 조합, `/MT:n`, `/ZB`, `/R:n`, `/W:n`, `/IPG`, `/XF`, `/XD` 명령어 생성 검증 | `/MIR` 시 `/E`/`/S` 중복 미포함, `/MT:16` 1회 출력, `/MIN`/`/MAX` MB→Byte 변환 확인 |
| **TS-04** | `evaluateFileExclusions` | `/XF` 오피스 임시(`~$*`), 와일드카드(`*.tmp`), 정확 일치 파일명 및 `/XD` 디렉터리 제외 평가 검증 | `totalFiles = includedFiles.length + excludedFiles.length`, 바이트 합계 및 `exclusionReason` 일치 |
| **TS-05** | `evaluateFileExclusions` (크기/연령) | `/MIN`, `/MAX`, `/MINAGE`, `/MAXAGE` 경계 조건 파일 포함·제외 필터링 검증 | 최소 크기 미만, 최대 크기 초과, 기준 연령 미달/초과 파일 정확 제외 |
| **TS-06** | `isUncPath`, `extractUncServer`, `extractUncShare` | Windows UNC(`\\192.168.1.50\Backup\Docs`) 및 슬래시(`//nas.local/share/sub`) 파싱 검증 | 서버(`192.168.1.50`, `nas.local`) 및 공유 루트(`\\nas.local\share`) 정확 추출 |
| **TS-07** | `buildCmdkeyAddCommand`, `buildNetUseConnectCommand`, `generateNasBatchScript` | `cmdkey` / `net use` NAS 자격 증명 명령 및 배치 스크립트 생성 검증 | 공백·빈값 폴백 처리, 배치 내 `if %ROBO_EXIT% geq 0 if %ROBO_EXIT% leq 7` 종료코드 가드 포함 |
| **TS-08** | `resolveScheduleTaskName`, `generateSchtasksCommand` | 작업 이름 공백/특수문자 정규화 및 `DAILY`·`WEEKLY`·`HOURLY`·`ONLOGON` CLI 생성 검증 | 유효한 `schtasks /create /tn "..." /tr "cmd.exe /c ..."` 및 `/rl HIGHEST` 포함 |
| **TS-09** | `calculateNextScheduleRun` | 비활성화, `hourly`, `logon`, `interval`, `daily`, `weekly` 다음 실행 시간 산출 검증 | 비활성화 시 `'-'`, `hourly` `'약 1시간 후'`, `interval` `'약 N분 후'` 반환 |
| **TS-10** | `BackupSafetyValidator` / `RobocopyExitCodeAnalyzer` (C# Core) | 동일·자기포함·루트(`C:\`)·시스템 경로(`/MIR`) 차단 및 5-비트 종료코드(`0, 1, 2, 4, 8, 11, 16, -1`) 분해 검증 | 위험 경로 `IsValid == false`, ExitCode `11` → `FilesCopied \| ExtraFilesDetected \| CopyFailures` 정확 분해 |

---

## 📌 2단계: 확장 단위 테스트 시나리오 (Phase 2 — Edge, Security, Self-Update & Dual Parity, TS-11 ~ TS-22)

| ID | 대상 모듈 / 함수 | 테스트 목적 및 확장 시나리오 | 기대 결과 (Expected Assertion) |
| :--- | :--- | :--- | :--- |
| **TS-11** | `escapeBatchEcho` & `generateNasBatchScript`<br>(`RobocopyCommandBuilder.EscapeBatchEchoText`) | 서버/경로 문자열에 CMD 메타문자(`&`, `\|`, `<`, `>`, `^`, `%`, 개행 `\r\n`) 주입 시 배치 인젝션 방어 검증 | `^&`, `^\|`, `^<`, `^>`, `^^`, `%%`로 무력화되고 비밀번호 미입력 시 `net use` `*` 프롬프트 사용 |
| **TS-12** | `escapeXml` & `generateTaskSchedulerXml` | 작업 설명·경로에 XML 특수문자(`< > & " '`) 포함 시 Task Scheduler XML v1.2 무결성 및 트리거/권한 매핑 검증 | `<Description>`, `<Arguments>` XML 엔티티 이스케이프 및 `PT1H`/`PT{M}M`/`DaysOfWeek`/`LeastPrivilege` 분기 정확 생성 |
| **TS-13** | `evaluateFileExclusions` (정규식/경로 엣지) | 파일명·폴더명에 정규식 메타문자(`a+b[1].log`, `c++.(v1)`, `build.out`) 및 중첩 서브경로(`/XD sub\cache`) 포함 시 오탐/예외 방지 검증 | 정규식 예외 없이 정확 일치만 제외, 상위/타 폴더 동명 오탐 차단 |
| **TS-14** | `buildRobocopyCommand` (보안/스위치 경계) | `/RH` 잘못된 시간 형식(`"abc"`, `"123-456"`) 무시, 유효한 `"2200-0600"` 반영, `/COPYALL` 우선순위(`/SEC` 억제), `/ZB`>`/B`>`/Z` 상호 배타, `/MT:1` 생략 검증 | 유효하지 않은 `/RH` 제외, 상호 배타 스위치 1개만 출력, 내부 큰따옴표(`"`) 제거 |
| **TS-15** | `calculateEstimatedRemainingTime` (`LiveRunner`) | `0 bytes`, `NaN`/`Infinity`/`0 speed`, 초 단위(`<60s`), 분 단위(`<1h`), 시간 단위(`<1d`), 일 단위(`>=1d`) ETA 포맷 검증 | 모든 경계 조건에서 NaN 없이 한국어 포맷 및 `seconds >= 1` 정확 반환 |
| **TS-16** | `isAllowedGitHubUrl`<br>(`SelfUpdateService.IsAllowedGitHubDownloadUrl`) | `https://github.com/...`, `https://objects.githubusercontent.com/...` 허용 vs `http://`, `evil-github.com`, `javascript:`, 잘못된 URL 차단 검증 | 오직 공식 GitHub HTTPS 호스트만 `true`, 비HTTPS·유사 도메인·스크립트 URL 전량 `false` |
| **TS-17** | `selectPreferredReleaseAsset`<br>(`SelfUpdateService.ParseReleaseAssets` / `SelectPreferredAsset`) | 릴리스 에셋 배열에서 비-`.exe` / 비허용 URL 필터링, `Setup` 우선 vs `Portable` 폴백, GitHub `digest` `"sha256:..."` 파싱 및 크기 포맷(`KB`/`MB`) 검증 | 설치형 우선 선택(`SetupInstaller`), 비신뢰 링크 제외, `expectedSha256` 소문자 정규화 |
| **TS-18** | `verifyDownloadedBinary` (`SelfUpdateService`) | 64KB 미만 손상 파일, PE `'MZ'` 매직 바이트 누락 파일, SHA-256 해시 불일치, 정상 PE+SHA-256 일치 패키지 판별 검증 | 위변조·손상 바이너리 즉시 거부, 정상 바이너리만 `VerifiedPeHeader && VerifiedSha256Match` 통과 |
| **TS-19** | `compareVersions` | `"v2.20.10"` vs `"v2.20.9"`, 프리릴리스 접미사(`"-beta.1"`), 자릿수 불균등(`"v2.21"` vs `"v2.20.10"`) 의미적 버전 비교 검증 | `"v2.20.10" > "v2.20.9"` 정확 판정 (`10 > 9`, 문자열 사전순 오판 방지) |
| **TS-20** | `PRESET_PROFILES` & `CSHARP_MVVM_TEMPLATES` | 5대 프리셋 필수 필드/유효 플래그 조합 및 C# 템플릿 버전(`v2.20.11`)·`.csproj`·`installer.iss`·`build.bat` 정합성 검증 | 모든 프리셋 명령어 생성 성공, 템플릿 메타데이터와 실제 데스크탑 프로젝트 버전 100% 일치 |
| **TS-21** | `SelfUpdateService` (C# Core) | Windows 환경 `ParseReleaseAssets`, `SelectPreferredAsset`, `IsAllowedGitHubDownloadUrl`, `CleanupOldUpdateArtifacts` 임시 폴더/잔여 `.part`/오래된 `.exe` 정리 검증 | `github.com`·`githubusercontent.com` 검증 일치, `.part` 임시 파일 안전 제거 및 최근 파일 보존 |
| **TS-22** | `RoboDiffEngine` & `NasDiscoveryService` (C# Core) | 특수문자(`#`, `%`, `+`) 포함 경로 상대경로 계산(`Path.GetRelativePath`) 및 `NasDiscoveryService.ParseUncRoot`/`NormalizeShare` 경계 입력 검증 | 특수문자 경로 크래시/오인코딩 없이 정확한 차이 보고서 및 UNC 루트 정규화 반환 |

---

## 📌 3단계: v2.21.0 다중 프로필 · 순차 큐 · JSON 백업 · 다국어 단위 테스트 시나리오 (Phase 3 — TS-23 ~ TS-30)

| ID | 대상 모듈 / 함수 | 테스트 목적 및 시나리오 | 기대 결과 (Expected Assertion) |
| :--- | :--- | :--- | :--- |
| **TS-23** | `deleteProfileSafe` | 마지막 1개 프로필 삭제 방지 가드 및 중간 프로필 삭제 후 활성 ID 안전 전환 검증 | 단일 프로필 삭제 거부(`deleted: false`), 다중 시 다음 인접 프로필로 이동 |
| **TS-24** | `moveProfileOrder`<br>(`RoboProfileQueueService.MoveProfile`) | 큐 순서 위(`-1`)/아래(`+1`) 이동 및 경계값(`0`에서 `-1`, 끝에서 `+1`) 안전 무시 검증 | 범위 외 이동 시 원본 유지, 유효 이동 시 정확 재배열 |
| **TS-25** | `exportProfilesToJson`<br>(`RoboProfileQueueService.ExportToJson`) | `v2.21.0` 스키마 내보내기 시 평문 NAS 비밀번호 자동 제거 및 연결 상태 초기화 검증 | 결과 JSON 내 비밀번호 문자열 미포함(`password === ""`), `appVersion === "v2.21.0"` |
| **TS-26** | `importProfilesFromJson`<br>(`RoboProfileQueueService.TryImportFromJson`) | 빈 문자열, 손상 JSON, null(`\0`) 제어문자, 빈 배열, 이름 누락 항목 거부 검증 | 모든 비정상 입력에 대해 `ok === false` 및 오류 메시지 반환 |
| **TS-27** | `importProfilesFromJson` (병합 모드) | 기존 ID 충돌 자동 해소 및 프로필별 개별 NAS 인증·스케줄 보존(비밀번호 재제거) 검증 | 신규 고유 ID 발급, `username`/`authMode`/`schedule` 보존 및 `password === ""` |
| **TS-28** | `executeSequentialQueue`<br>(`ExecuteSequentialQueueAsync`) | `continueOnError: true`에서 일반 실패 및 예외 발생 작업 건너뛰기 후 후속 작업 완주 및 요약 보고서 검증 | 전체 4건 중 성공 2 / 실패 2 / 건너뜀 0, 각 오류 사유 정확 보존 |
| **TS-29** | `executeSequentialQueue` (중단 모드) | `continueOnError: false` 시 실패 직후 후속 작업 `skipped` 전환 및 소요시간 포맷(`1m 5s`)·고유 ID 생성 검증 | 성공 1 / 실패 1 / 건너뜀 1, 후속 작업 미실행 |
| **TS-30** | `i18n` (`src/utils/i18n.ts`)<br>(`LocalizationService`) | KO/EN 사전 키 100% 동등성, 언어 정규화(`en-US`→`en`, `ko-KR`→`ko`, `null`→`ko`) 및 빈 문자열 없음 검증 | `koKeys`와 `enKeys` 완전 일치, 모든 번역값 비공백 |
| **TS-31** | `importProfilesFromJson`<br>(`RoboProfileQueueService.NormalizeDailyTime` / `NormalizeScheduleFrequency`) | 비정상 시각(`"99:99"`, `"24:00"`), 미허용 빈도(`"every_century"`), 범위 초과 플래그(`threads: 9999`, 음수 재시도/대기/IPG), 비배열 필터, `__proto__` 오염 키 정화 검증 | `dailyTime === "03:00"`, `frequency === "daily"`, `threads === 128`, 음수 `0` 클램핑, 오염 차단 |

---

## 📌 4단계: v2.22.0 스냅샷 안전 복원 · 외부 알림(Webhook) · 실패 작업 재실행 테스트 시나리오 (Phase 4 — TS-32 ~ TS-37)

| ID | 대상 모듈 / 함수 | 테스트 목적 및 시나리오 | 기대 결과 (Expected Assertion) |
| :--- | :--- | :--- | :--- |
| **TS-32** | `parseSnapshotFolderTimestamp`, `sortSnapshotNamesDesc`<br>(`RoboTimeMachineRestoreService.ParseSnapshotTimestamp`) | `yyyy-MM-dd_HHmmss` 유효/비정상 스냅샷 폴더명 파싱 및 최신순 정렬 검증 | 유효 시각 정확 파싱, 월 `13`·시 `25`·문자열 오류는 `null`, 내림차순 정렬 |
| **TS-33** | `isSafeRelativeRestorePath`, `validateRestoreTarget`<br>(`RoboTimeMachineRestoreService.IsSafeRelativePath` / `ValidateRestoreTarget`) | 경로 이탈(`..\`, `../../`), 절대경로, null 바이트, 드라이브 루트(`D:\`), 스냅샷 자기덮어쓰기·상위 포함 차단 검증 | 안전 상대경로/복원대상만 통과, 모든 위험 경로 즉시 차단 |
| **TS-34** | `buildRestorePlan`<br>(`AnalyzeRestorePlanAsync` / `RestoreSelectedFilesAsync`) | `신규`/`덮어쓰기`/`동일` 차이 분류, 위험 상대경로 제외 및 실제 임시 폴더 복원 시 `.bak_*` 백업 생성 검증 | C# 실제 파일시스템 복원 시 기존 파일 `.bak_*` 보관 및 `..\outside.txt` 실패 차단 |
| **TS-35** | `isValidWebhookUrl`, `maskSecret`, `sanitizeWebhookConfigForStorage`<br>(`WebhookNotificationService.IsValidHttpsWebhookUrl` / `MaskSecret`) | HTTPS 강제, HTTP·localhost·`127.0.0.1`·자격증명 URL·공백 차단, 마스킹 및 저장용 시크릿 완전 제거 검증 | `webhookUrl === ""`, `telegramBotToken === ""`, 개행 제거 및 HTTPS 외 차단 |
| **TS-36** | `buildWebhookPayload`, `resolveWebhookEndpoint`, `shouldSendWebhook`<br>(`WebhookNotificationService.BuildPayloadJson` / `ShouldSend`) | Discord/Slack/Telegram/Generic 페이로드 구조, Telegram 토큰 인젝션 차단, `both`/`failure_only`/테스트 발송 정책 검증 | 채널별 규격 일치, 테스트는 비활성 상태에서도 발송, Generic `version === "v2.22.0"` |
| **TS-37** | `getFailedProfileIds` & v2.22.0 `i18n`<br>(`WebhookNotificationService.GetFailedProfileIds` / `LocalizationService`) | `failed`/`skipped` 고유 프로필 ID 추출 및 `queue.retry_failed`·`restore.*`·`webhook.*` KO/EN 번역 키 존재 검증 | 중복 제거된 실패/건너뜀 ID 반환 및 양 언어 비공백 번역값 일치 |
| **TS-38** | `filterRestorePlanItems`, `computeSelectedRestoreStats` (`src/utils/snapshotRestore.ts`) | 상태 필터(`all`/`new`/`overwrite`/`identical`), 경로 검색어 필터, 선택 항목별 건수/덮어쓰기/총 용량 집계 및 3단계 마법사 KO/EN 번역 키 검증 | 필터 결과·선택 용량 합계 정확 일치 및 모든 마법사 키 비공백 반환 |
| **TS-39** | `analyzeRobocopyExitCodeBitmask`<br>(`RobocopyExitCodeAnalyzer.Analyze`) | 5-비트 종료코드(`0, 1, 2, 3, 4, 8, 11, 16, 32, -1, -2`) 분해 및 `isSafeToCommit` 안전 게이트 판정 검증 | `0~4` 허용, `8/11/16/32/-1/-2` 차단, `11` → `0b01011` (`1\|2\|8`) 정확 분해 |
| **TS-40** | `buildRestoreDryRunCommand`<br>(`RoboTimeMachineRestoreService.BuildRestoreDryRunCommand`) | `/L` 플래그 강제 포함, 공백 경로 인용, 드라이브 루트(`"E:\\"`) 보존, 제어문자 제거 및 `..\` 경로 이탈 토큰 제외 검증 | 유효한 `robocopy.exe ... /L` 명령어 생성, 안전 토큰 없을 시 `*` 폴백 |
| **TS-41** | `evaluateRestoreDryRunSimulation`<br>(`VerifyRestoreDryRunAsync` / `CanCommitRestore`) | 정상 계획 통과, 위험 대상(`D:\`)/경로이탈/누락 원본(Exit `8`)/결함 시뮬레이션(`8, 11, 16`) 차단 및 `restore.dryrun_*` KO/EN 키 검증 | 정상 계획만 커밋 허용, 모든 위험·실패 시나리오 및 `null` 검증 차단 |
| **TS-42** | `formatRestoreSizeDelta`<br>(`RestorePlanItem.SizeDeltaLabel` / `StatusGlyph`) | 신규/증가/감소/동일 용량 차이 부호 포맷(`+`, `−`, `Δ0 B`) 및 C# diff 하이라이트 배지 글리프·테두리 색상 매핑 검증 | 양쪽 모두 동일한 부호·단위 포맷 및 상태별 글리프/색상 정확 반환 |
| **TS-43** | `buildSnapshotTreeDiff`<br>(`RoboTimeMachineRestoreService.BuildSnapshotTreeDiff`) | 이중 스냅샷 계층형 트리 병합, 상위 폴더 상태/변경 수 롤업, 총 용량 변화량 및 경로 이탈(`..\`) 제외 검증 | `added/removed/modified/unchanged` 건수, 폴더 롤업 및 바이트 델타 정확 일치 |
| **TS-44** | `filterVisibleTreeRows`<br>(`CompareSnapshotFoldersAsync`) | 폴더 접기/펼치기, 변경분 전용 필터, 경로 검색어 필터, 실제 임시 폴더 비교 및 비교 뷰 KO/EN 번역 키 검증 | 필터/검색/접힘 표시 결과 정확 일치 및 모든 비교 키 비공백 반환 |

---

## 📌 5단계: v2.23.0~v2.23.4 스냅샷 보존 정책(GFS) · 서브 패널 · 드라이런 모달 테스트 시나리오 (Phase 5 — TS-45 ~ TS-55)

| ID | 대상 모듈 / 함수 | 테스트 목적 및 시나리오 | 기대 결과 (Expected Assertion) |
| :--- | :--- | :--- | :--- |
| **TS-45** | `evaluateRetentionPlan`<br>(`RoboSnapshotRetentionService.EvaluatePlan`) | `minKeepLatest >= 1` 클램핑, 일간/주간(ISO-Week)/월간 GFS 대표 스냅샷 유지, 미인식 폴더 보호(`unrecognized_name`) 및 만료 항목 `prune` 판정 검증 | 보호 대상 유지(`keep`), 만료 항목만 `expired_gfs` 삭제 예정(`prune`) 및 회수 용량 정확 일치 |
| **TS-46** | `validateRetentionRepoPath`, `maxTotalSizeMb`<br>(`ValidateRepoPath` / `EvaluatePlan`) | 빈 경로·드라이브 루트(`D:\`)·경로 이탈(`..`) 차단 및 최대 용량 예산 초과 시 보호 항목 제외 오래된 순 정리 검증 | 위험 경로 차단, 예산 초과 시 `minKeepLatest` 보존 및 오래된 비보호 항목만 `size_budget_exceeded` 삭제 |
| **TS-47** | `computeRetentionSignature`, `sanitizeCsvCell`, `exportRetentionReportToCsv`/`Json`<br>(`ExecutePruneAsync` / `ExportReportToCsv`/`Json`) | 시그니처 무효화, CSV 수식 인젝션(`= + - @`) 방어, JSON `v2.23.4` 스키마 및 C# 실제 임시 폴더 미동의 삭제 차단/동의 삭제 검증 | 미동의 실행 실패 차단, 동의 시 만료 비보호 폴더만 삭제, CSV 수식 무해화 및 JSON 스키마 일치 |
| **TS-48** | `i18n` (`retention.*`, `restore.mode_retention`)<br>(`LocalizationService`) | React 및 C# WPF 양측 보존 정책/안전 정리 KO/EN 번역 키 완전 동등성 및 비공백 검증 | KO/EN 키 100% 일치 및 모든 번역값 비공백 반환 |
| **TS-49** | `parseSnapshotFolderTimestamp`, `sortSnapshotNamesDesc`, `validateRetentionRepoPath`, `computeRetentionSignature`<br>(`RoboSnapshotRetentionService`, `RoboTimeMachineRestoreService`, `RestorePlanItem`) | 달력 이월 날짜(`2026-02-31_120000`) 거부 및 `unrecognized_name` 보호, UNC 서버 루트(`\\server`)·`C:\Windows`·`C:\Program Files` 차단, `fileCount` 시그니처 무효화, 유효 타임스탬프 우선 정렬 및 `RestorePlanItem.IsSelected` `PropertyChanged` 발생 검증 | 이월 날짜 `null` 및 보호 유지, 위험 경로 차단, `fileCount` 변화 시 시그니처 불일치, 유효 타임스탬프 우선 정렬 및 알림 발생 |
| **TS-50** | `i18n` (`retention.subtitle`, `min_latest`, `keep_daily`, `keep_weekly`, `keep_monthly`, `max_size_mb`)<br>(`LocalizationService`) | WPF XAML에 새로 바인딩된 보존 정책 입력 필드 라벨/부제목 6종 KO/EN 번역 누락 및 공백 없음 검증 | React 및 C# 양측 모두 유효한 KO/EN 번역 문자열 반환 |
| **TS-51** | `filterRetentionDecisions`, `extractSnapshotsFromFiles`<br>(`RoboSnapshotRetentionService.FilterDecisions`) | 자동정리 드라이런 모달의 상태 필터(`all`/`prune`/`keep`/`protected`), 검색어 매칭 및 로컬 스냅샷 하위 폴더별 파일 수/용량 집계 검증 | 각 필터 결과가 KPI 건수와 정확히 일치하고 하위 폴더만 안전 집계됨 |
| **TS-52** | `i18n` (`retention.modal_*` 15종)<br>(`LocalizationService`) | React 및 C# WPF 양측 드라이런 미리보기 모달 전용 번역 키 15종 KO/EN 누락 및 공백 없음 검증 | 모든 모달 키가 KO/EN 모두 비공백 문자열로 반환 |
| **TS-53** | `evaluateRetentionPlan` (`maxAgeDays`, `maxSnapshots`)<br>(`RoboSnapshotRetentionService.EvaluatePlan`) | 최대 보존 일수(`maxAgeDays`) 및 최대 스냅샷 수(`maxSnapshots`) 임계값, 범위 클램핑(`0..1000`, `0..3650`), 결정론적 `referenceDate` 기준 연령(`ageDays`) 및 보호 항목(`minKeepLatest`/미인식 폴더) 절대 보존 불변식 검증 | 기간 초과(`max_age_exceeded`)·개수 초과(`max_count_exceeded`) 오래된 비보호 항목만 삭제 예정, `maxSnapshots < minKeepLatest`에서도 보호 항목 유지 |
| **TS-54** | `i18n` (`retention.max_snapshots`, `retention.max_age_days`, `retention.subpanel_*` 11종)<br>(`LocalizationService`) | 전용 보존 정책 설정 서브 패널 번역 키 11종 KO/EN 누락 및 공백 없음 검증 | 모든 서브 패널 키가 KO/EN 모두 비공백 문자열로 반환 |
| **TS-55** | `evaluateRetentionPlan`, `filterRetentionDecisions`<br>(`RoboSnapshotRetentionService`, `SnapshotRetentionDecision`) | 복합 한도(`maxAgeDays` → `maxSnapshots` → `maxTotalSizeMb`) 우선순위 적용 시 보호 대상 절대 유지, 빈 필터/검색 결과 처리 및 C# `ReasonsDisplay`·`AgeDaysLabel` 가독 라벨·JSON `v2.23.4` 스키마 검증 | 각 한도별 정확한 사유(`max_age_exceeded`/`max_count_exceeded`/`size_budget_exceeded`) 부여, 보호 항목 보존, 미일치 검색 시 빈 목록 안전 반환 |
