# 🌐 NAS / 네트워크 공유 폴더 인증 및 Robocopy 가이드

이 문서는 Synology, QNAP, ipTIME, Windows Server 등 **로그인 아이디/비밀번호가 필요한 NAS 네트워크 공유 경로(`\\NAS\Backup`)로 Robocopy 백업을 수행할 때의 동작 원리와 해결 방안**을 설명합니다.

---

## 1. Robocopy와 네트워크 인증의 핵심 원리

`robocopy.exe`는 Windows 내장 초고속 파일 복사 도구이지만, **자체적인 사용자명/비밀번호 전달 인자(Argument)가 존재하지 않습니다.**

따라서 Robocopy가 NAS 네트워크 경로(`\\192.168.0.100\Backup` 등)에 접근하려면 **Windows 운영체제(OS) 레벨에서 사전에 SMB 네트워크 세션 또는 자격 증명이 인증되어 있어야 합니다.**

---

## 2. RoboBackup Studio의 하이브리드 지원 방식

RoboBackup Studio는 상황에 따라 가장 최적화된 2가지 인증 방식을 완벽하게 제공합니다.

| 비교 항목 | 🥇 1. Windows 자격 증명 (`cmdkey`) | 🥈 2. 임시 SMB 세션 (`net use`) |
| :--- | :--- | :--- |
| **추천 시나리오** | **스케줄러 무인 백업 (추천 ⭐⭐⭐⭐⭐)** | 일회성 수동 실행 및 독립형 배치 스크립트 |
| **비밀번호 저장소** | Windows Credential Manager (OS 암호화 보관) | 스크립트 실행 시 메모리/세션에 전달 |
| **보안성** | **매우 높음** (스크립트에 평문 암호 미노출) | 보통 (스크립트 파일 내 암호 포함 가능) |
| **무인 스케줄러 호환** | **완벽 지원** (재부팅 후에도 자동 유지) | 스크립트 상단에 `net use` 명령 포함 필요 |
| **세션 수명** | 영구 보관 (수동 삭제 전까지) | 로그오프 시 또는 명시적 해제 시 종료 |

---

## 3. 상세 사용법 및 CLI 명령어

### 🥇 방법 A: Windows 자격 증명 관리자 (`cmdkey`) - [무인 스케줄러 최적]

Windows 운영체제의 보안 자격 증명 저장소에 NAS 계정을 미리 등록해두는 방식입니다. 한 번 등록해두면 이후 사용자가 로그인하지 않은 상태(무인 스케줄러)에서도 Robocopy가 자유롭게 통신합니다.

```cmd
:: 1. NAS 자격 증명 영구 등록 (IP 또는 호스트명 기준)
cmdkey /add:192.168.0.100 /user:admin /pass:MyNasPassword123!

:: 2. 등록된 자격 증명 확인
cmdkey /list

:: 3. Robocopy 실행 (자격 증명이 자동 사용됨)
robocopy "C:\MyData" "\\192.168.0.100\Backup" /MIR /MT:16 /ZB /FFT /R:2 /W:5

:: 4. 필요 시 자격 증명 삭제
cmdkey /delete:192.168.0.100
```

---

### 🥈 방법 B: `net use` 임시 세션 연결 - [배치 스크립트 실행용]

백업 직전에 세션을 연결하고, 백업 종료 후 세션을 안전하게 해제하는 방식입니다.

```cmd
:: 1. NAS 공유 폴더 세션 임시 연결 (대화형 * 프롬프트로 평문 비밀번호 노출 차단)
net use "\\192.168.0.100\Backup" * /user:"admin" /persistent:no

:: 2. Robocopy 고속 동기화 수행 (/ZB 배제로 SMB 권한 행 방지)
robocopy "C:\MyData" "\\192.168.0.100\Backup" /MIR /FFT /R:2 /W:5

:: 3. 백업 완료 후 임시 세션 해제
net use "\\192.168.0.100\Backup" /delete /y
```

> **🔒 보안 안내 (v2.20.0+)**: RoboBackup Studio 앱 내부에서 실행할 때는 `ProcessStartInfo.ArgumentList`로 자격 증명이 안전하게 전달되며, 클립보드 복사/배치 파일 출력 시 비밀번호는 자동으로 마스킹(`<NAS_PASSWORD_입력>` 또는 `*`)되어 디스크나 클립보드에 평문이 남지 않습니다.

---

## 4. NAS 백업 필수 추천 Robocopy 옵션

리눅스 기반 파일 시스템(EXT4, Btrfs 등)을 사용하는 시놀로지/큐냅 NAS와 Windows 간 복사 시 아래 옵션이 반드시 필요합니다.

1. **/FFT (FAT File Times)**:
   - Linux SMB 파일 시스템과 Windows NTFS 간의 **2초 타임스탬프 오차**를 허용하여, 변경되지 않은 파일이 계속해서 불필요하게 다시 복사되는 현상을 완벽 방지합니다.
2. **/ZB (Restartable Backup Mode) & NAS 호환성**:
   - 일반 로컬 디스크에서는 중단 지점 이어받기를 지원하지만, **일부 Samba/Synology NAS에서는 `SeBackupPrivilege` 권한 협상 중 지연/행(Hang)이 발생할 수 있으므로** RoboBackup Studio 이지 마법사는 UNC(`\\`) 경로 감지 시 `/ZB`를 자동 배제합니다.
3. **/R:2 /W:5 (재시도 횟수 및 대기시간)**:
   - 기본값(`/R:1,000,000 /W:30`)은 네트워크 불안정 시 프로세스가 멈춘 것처럼 보일 수 있습니다. NAS 백업 시에는 **2회 재시도, 5초 대기**로 설정하는 것이 안전합니다.
4. **`cmdkey`/`net use` 세션 관리, NAS 자동 탐색(`NasDiscoveryService`) & 진입 순서 최적화 (`v2.20.7~v2.24.0`)**:
   - Windows 자격 증명 관리자(`cmdkey /add`)와 `net use` 세션 관리를 결합해 평문 비밀번호 없이 안전하게 SMB 공유 폴더에 인증하며, UNC 경로 감지 시 `/ZB`를 자동 해제합니다. (`v2.24.0`에서 중복 `RoboVault` 및 수동 방화벽 등록 UI를 제거하고 `cmdkey`/`net use` 2중 인증으로 단일화했습니다.)
   - **NAS 백업 권장 진입 순서 (`v2.20.7+`)**: 메인 화면에서 `🌐 사내망 / NAS 백업`·`🛡️ NAS 안전 정밀 백업` 프리셋을 선택하거나 이지 백업 마법사 2단계(`2️⃣ NAS 연결·폴더`)에 진입하면, 먼저 **① NAS 접속 아이디·비밀번호 입력 → LAN NAS·공유폴더 자동 탐색 → 사전 연결 테스트** 패널이 상단에 자동 확장·실행되며, 그다음 **② 백업 대상 NAS 공유폴더(`\\Host\Share`)**, **③ PC 원본 폴더** 순으로 설정해 공유폴더 조회/연결 실패를 원천 차단합니다(`v2.20.8`에서는 미연결 상태에서 가짜 예시 IP를 강제 주입하지 않도록 완전 정비했습니다).
   - **로컬 네트워크 NAS 자동 탐색 & 공유 폴더 조회 (`v2.20.6~v2.20.8`, `Core/NasDiscoveryService.cs`)**: 메인 NAS 패널, 이지 마법사 2단계, `[NAS 폴더 선택]` 대화상자에서 매핑 드라이브(`WNetGetConnection`), 활성 `net use` 세션, WS-Discovery(UDP 3702, 타임아웃 제어), 물리/게이트웨이 어댑터 우선순위 기반 로컬 `/24` 서브넷 TCP 445 스캔으로 NAS 장비를 자동 탐지하고 Win32 `NetShareEnum`(필요 시 입력 계정으로 `IPC$` 인증 후 재조회)으로 정확한 `\\Host\Share` 경로를 표시합니다.
   - **초보자 안심 마법사 NAS 사전 인증 (`v2.20.5~v2.20.8`)**: 마법사 2단계에서 NAS 아이디/비밀번호(`cmdkey` / `net use`)를 미리 입력·테스트하면 `[폴더 찾기]`, `/L` 시뮬레이션, 본 백업 실행 전 SMB 세션이 자동 연결되어 접속 폴더 미연결 오류를 방지합니다(오류 1219 기존 세션 충돌 자동 정리 및 병렬 `Task.Run` stdout/stderr 파이프 읽기로 멈춤 현상 방지).
   - `cmdkey` / `net use` NAS 배치 스크립트(`.bat`) 또한 평문 비밀번호 없이 `dir "\\server\share" >nul 2>&1 || net use ... *` 및 `if %ROBO_EXIT% geq 0 if %ROBO_EXIT% leq 7` 조건을 사용하여 안전하게 작동합니다.
5. **보안 `cmdkey /add` 래퍼 미리보기 & 공유 경로 자동 검증 테스트 (`v2.24.1`, `Core/NasAuthHelper.cs`, `NasAuthManager.tsx`)**:
   - **래퍼 미리보기 (`CLI` / `CMD 래퍼` / `PowerShell`)**: `/pass` 값은 기본적으로 마스킹(`"********"`)되며, `[안전 복사]` 버튼은 평문 비밀번호를 제외하고 대화형 `/pass` 명령 또는 `Read-Host -AsSecureString`(메모리 해제 `ZeroFreeBSTR` 포함) 래퍼만 클립보드에 복사합니다. `cmdkey /delete:"<server>"` 삭제 명령 미리보기와 복사도 함께 제공합니다.
   - **네트워크 공유 경로 자동 검증 테스트**: 제어/셸 특수문자 차단, UNC 구문 정규화, 상위 경로 이탈(`..`) 차단, IPv4/호스트명 검증, 공유 폴더명 규칙(`$` 관리자 숨김 공유 주의), 서버 주소 일치 여부, 중복/Windows 오류 1219 계정 충돌 검사, 자격 증명 준비 상태를 단계별로 검증합니다.
   - **실시간 SMB 프로브 (Windows WPF 데스크탑 앱 전용)**: 정적 검사를 통과한 경우 TCP 445 포트 응답, ICMP Ping, `Directory.Exists` 접근 검증, 선택형 임시 쓰기/삭제 프로브(`.robo_probe_*.tmp`)를 연속 실행합니다. React 웹 레이아웃 프리뷰는 동일한 정적 검증만 수행하고 실시간 SMB 프로브는 PC 앱에서 실행됨을 안내합니다.
