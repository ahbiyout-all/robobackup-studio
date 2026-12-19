# RoboBackup Studio 단위 테스트 시나리오 명세서 (Unit Test Scenarios)

> **문서 버전**: v2.21.0  
> **최종 작성/갱신일**: 2026-12-18  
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

