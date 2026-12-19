# [v2.21.0] RoboBackup Studio - Windows 최강 성능 Robocopy GUI & C# WPF 자동 생성 도구

## 🚀 고성능 Robocopy 엔진과 모던 UI의 만남
RoboBackup Studio는 Windows 내장 최강 복사 엔진인 **Robocopy**를 기반으로 한 하이 퍼포먼스 백업 관리 솔루션입니다. 복잡한 명령줄 대신 직관적인 GUI를 통해 서버급 백업 인프라를 구축하고, 클릭 한 번으로 실제 작동하는 **C# WPF MVVM 소스 코드**까지 생성해주는 독보적인 개발 도구입니다.

---

## 💎 핵심 주요 기능
- **고성능 Robocopy 엔진**: 수백만 개의 파일도 멀티스레드로 초고속 전송
- **성능 분석 센터 (Recharts)**: 전송 속도(Mbps) 및 처리 파일 수 시계열 추이 실시간 시각화
- **C# WPF 소스 생성**: 설계한 백업 로직을 실제 윈도우 앱 소스로 즉시 변환
- **실시간 모니터링**: 전송 속도, 진행률, ETA, 오류 현황을 6열 대시보드로 시각화
- **스마트 스케줄러**: Windows 작업 스케줄러와 연동되는 무인 자동 백업 및 자동 정리
- **실시간 알림 시스템**: 시스템 트레이 백그라운드 구동 및 작업 실패 시 즉시 알림
- **이지 백업 마법사**: 초보자도 5단계만 따라가면 전문가급 백업 설정 완료
- **멀티 테마 지원**: 다크 모드, 모던 그레이, 부드러운 아이보리 등 눈이 편안한 UI

---

## 📢 최신 업데이트 내용 (v2.21.0)
- **사용자 확인형 셀프 업데이트(`SelfUpdateService`) & 듀얼 동기화**: GitHub Releases 새 버전 감지 후 **1차 사용자 확인 → 스트리밍 다운로드 + PE(`MZ`)·`SHA-256` 무결성 검증 → 2차 최종 확인** 시 `RequestGracefulShutdown`으로 트레이 최소화 가드를 우회·안전 종료하고 Inno Setup `/SILENT`(또는 `.bak` 롤백 보호 포터블 교체) 및 자동 재시작을 수행합니다. (`AutoUpdateModal.tsx` 웹 프리뷰 100% 동시 반영)
- **Windows .NET Release 빌드 무결성 & `IsTee` 지원**: `NasDiscoveryService.CollectCmdkeyTargets` 람다 폐기 변수(`CS1503`), `RobocopyCommandOptions.IsTee`(`/TEE`), `ParseSummaryReport` `RawExitCode` 검증을 반영해 .NET 8 Release 빌드 무결성을 확보했습니다.
- **자아성찰(Deep Audit) 코어·파이프·필터·NAS 진입 순서 최적화**: `NasDiscoveryService` 물리·게이트웨이 어댑터 우선 탐색, `Path.GetRelativePath` 특수문자 경로 안전화, `cmdkey`/`net use`/`schtasks` 병렬 파이프 읽기, NAS 백업 진입 시 **① ID/PW·LAN 탐색 → ② 대상 NAS 공유폴더 → ③ PC 원본 폴더** 순서 자동 적용
- **초보자 안심 마법사 NAS 사전 인증 & 안전 가드레일**: 마법사/실행 직전 SMB 세션 자동 선행 연결(1219 충돌 정리), `RunRobocopyAsync()` 재진입 가드, `/MIR` 실행 전 `/L` 드라이런 `*EXTRA` 삭제 확인 모달, 5-비트 종료코드 정밀 분석 및 `Auto-save settings` 지원

---

## 🖼️ 앱 스크린샷 및 구동 화면
![RoboBackup Studio 메인 화면](https://raw.githubusercontent.com/AhBiYout-all/robobackup-studio/main/assets/logo.png)
*(실제 앱의 세련된 다크 테마 대시보드와 실시간 로그 콘솔을 확인하세요)*

---

## 📥 공식 다운로드 및 채널
- **공식 다운로드 (GitHub)**: [최신 릴리스 다운로드 바로가기](https://github.com/AhBiYout-all/robobackup-studio/releases/latest)
- **공식 블로그**: [AhBiYout Vibe Blog](https://ahbiyoutvibe.blogspot.com/)
- **GitHub 저장소**: [AhBiYout-all/robobackup-studio](https://github.com/AhBiYout-all/robobackup-studio)

---

## 📋 버전 및 시스템 정보
- **최신 버전**: v2.21.0 Stable
- **출시 일자**: 2026-12-02
- **권장 사양**: Windows 10/11, Windows Server 2016 이상 (x64)
- **필수 환경**: .NET 8.0 / .NET 10.0 (인스톨러에 포함되어 자동 설치)

---

## 👨‍💻 제작자 및 공식 채널 안내
- **개발자**: AhBiYout
- **공식 지원**: GitHub Issues 및 공식 블로그 댓글
- **기술 제휴**: ahbiyoutvibe.blogspot.com

---

## 📜 전체 업데이트 히스토리 (기능 개선 중심)
- **[v2.21.0]** 자아성찰(Deep Audit) 코어 버그 수정(SelfUpdate SemVer·RoboTimeMachine 자기포함 가드·비동기 Throttler·중첩 `/XD`), 2단계 단위 테스트(`TS-01 ~ TS-22`) 및 CI 자동 검증 추가
- **[v2.20.10]** 사용자 확인형 GitHub 셀프 업데이트(`SelfUpdateService` — PE/SHA-256 검증, `/SILENT`·포터블 롤백 교체, 트레이 안전 종료) 및 React 프리뷰 동기화
- **[v2.20.9]** Windows .NET Release 빌드 컴파일 오류(`CS1503`, `CS1061`, `CS0117`) 핫픽스 및 `IsTee` 지원 보강
- **[v2.20.8]** 자아성찰(Deep Audit) 코어 어댑터 우선순위·`Path.GetRelativePath`·프로세스 파이프 병렬 읽기·`/XF`/`/XD`/다중패턴 정밀화 및 `docs/` 전면 최신화
- **[v2.20.7]** NAS 백업 진입 순서 최적화 (① 계정(ID/PW)·NAS 위치 자동 탐색·사전 연결 → ② 대상 NAS 공유폴더 → ③ PC 원본 폴더) 및 메인/마법사 동선 동기화
- **[v2.20.6]** 로컬 LAN NAS 자동 탐색(SMB/445 · WS-Discovery · 매핑 드라이브) 및 Win32 `NetShareEnum` 공유 폴더 자동 조회·원클릭 적용 구현 (`Core/NasDiscoveryService.cs`)
- **[v2.20.5]** 초보자 안심 마법사 NAS 사전 접속 인증(아이디/패스워드, `cmdkey`/`net use` 자동 연결, 무평문 `.bat` SMB 프리앰블) 구현 및 공유 폴더 미연결 오류 방지
- **[v2.20.4]** 자아성찰(Deep Audit) 동시성 재진입(`IsRobocopyRunning`)·이지 마법사 `.bat`/UNC·자동정리 `-LiteralPath`/루트 차단·리포트 `H:MM:SS`/제외 바이트 수정 및 `docs/` 최신화
- **[v2.20.3]** 자아성찰(Deep Audit) 결함 일괄 수정 (`IsMt16`/`Threads`·프리셋 플래그 동기화, 테마 저장/종료 플러시, NAS `.bat` `geq 0 leq 7`, 한글 작업명 폴백) 및 `docs/` 전면 최신화
- **[v2.20.2]** 백업 프로필 자동 저장(`Auto-save settings`) 영구 토글 구현 (`localStorage` + C# WPF `%LocalAppData%` JSON & `DispatcherTimer`)
- **[v2.20.1]** 자아성찰(Deep Audit) 결함 일괄 수정 (XAML 바인딩/트레이/배치 `GEQ 0`/VSS 마운트/자동정리 루트 차단) 및 `docs/` 전면 갱신
- **[v2.20.0]** 데스크탑 앱 안전성/보안 아키텍처 강화 (`/L` 드라이런 & `/MIR` 삭제 가드, `RobocopyCommandBuilder`, 5-비트 종료코드 분석기, `ArgumentList` 인젝션 차단)
- **[v2.19.3]** 코드베이스 자가 점검 버그 일괄 수정 (`schtasks` 로케일/XML 이스케이프, 요일 선택 UI, 인앱 알림 전환)
- **[v2.19.2]** 작업 스케줄러 매시간 실행(Hourly) 옵션 탑재 및 C# WPF 듀얼 동기화
- **[v2.19.1]** WPF 런타임 프로그레스바 바인딩 예외(RangeBase.Value) 긴급 패치 및 듀얼 동기화 안정화
- **[v2.19.0]** Recharts 기반 실시간 성능 분석(Performance Analytics) 센터 신설 및 텔레메트리 히스토리 보관
- **[v2.18.1]** 백업 상세 분석 텍스트 리포트(.txt) 자동 생성 및 다운로드 기능 탑재
- **[v2.17.8]** 실시간 작업 스케줄러 오류 감지 및 로즈 테마 알림 시스템 탑재
- **[v2.17.7]** 자동정리 스케줄러 고도화 (DAILY, WEEKLY, MONTHLY, HOURLY 트리거 확장)
- **[v2.17.0]** 시스템 트레이 백그라운드 구동 및 풍선 알림(Balloon Notification) 지원
- **[v2.16.9]** GitHub Releases 실시간 자동 업데이트 팝업 및 업데이트 센터 구축
- **[v2.15.0]** 엔터프라이즈급 재귀 디렉터리 크롤러(RoboDirectoryCrawler) 탑재
- **[v2.13.0]** 실시간 전송 속도 및 ETA(예상 남은 시간) 자동 계산 HUD 구현
- **[v2.12.0]** 초보자를 위한 5단계 이지 백업 마법사(Easy Wizard) 기능 추가
- **[v2.11.0]** 엘리트 멀티 테마 시스템 (다크/아이보리/그레이/베이지) 정립
- **[v2.10.0]** VSS (Volume Shadow Copy) 스냅샷 백업 지원 (잠긴 파일 복사)
- **[v2.7.0]** 5대 핵심 DLL 스위트 (Diff, VSS, SyncWatch, Vault, TimeMachine) 아키텍처 도입
- **[v2.0.0]** Dual Mode 지원 (Portable GUI vs Windows Service 정식 등록 모드)
- **[v1.7.0]** 접이식 고급 옵션 구조화 및 최적 조합 프리셋 UI 대개편
- **[v1.4.0]** NAS/네트워크 공유 경로 자격 증명(로그인 인증) 관리 모듈 신설
- **[v1.3.0]** 오래된 파일 자동 정리 전용 Windows 작업 스케줄러 기능 추가
- **[v1.0.0]** RoboBackup Studio 최초 출시 (Core 엔진 및 C# WPF 생성기)

---

## 🏷️ 추천 태그 (Blogger 라벨)
RoboBackup, RobocopyGUI, WindowsBackup, BackupSoftware, CsharpWPF, OpenSource, 백업프로그램, 윈도우백업, 로보카피, 무료백업, 데이터복사, AhBiYout, 로보백업스튜디오, SaaS, Utility, Automation, ITAdmin, TechTools
