# [v2.23.4] RoboBackup Studio - Windows 최강 성능 Robocopy GUI & C# WPF 자동 생성 도구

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

## 📢 최신 업데이트 내용 (v2.23.1)
- **🔍 자아성찰(Deep Audit) 결함 일괄 수정 & 안전 가드레일 강화 (`v2.23.1`)**:
  - 존재하지 않는 달력 날짜(`2026-02-31`) 자동 이월 차단 및 유효 스냅샷 최신순 정렬 규칙 TS·C# 100% 통일
  - 보존 정책 정리(Prune) 대상에서 공유 폴더 누락 UNC 서버 루트(`\\server`), Windows 보호 폴더(`C:\Windows` 등) 및 NTFS 심볼릭 링크/정션(`ReparsePoint`) 순회·삭제 차단
  - WPF 개별 복원 파일 체크 변경 즉시 `/L` 드라이런 검증 자동 무효화, `LastWriteTimeUtc` 타임스탬프 비교 통일, UTF-8 BOM 적용으로 Excel 한글 CSV 깨짐 해결 및 전체 KO/EN XAML 라벨 바인딩 완비
- **🧹 GFS 스냅샷 보존 정책 & 안전 자동 정리 (`v2.23.0`)**: 일간/주간/월간 GFS 규칙과 최대 용량 예산으로 오래된 스냅샷을 정리하되 미인식 수동 폴더와 최신 스냅샷을 보호하고, 드라이런 미리보기 및 동의 체크 전까지 삭제를 잠금 처리하며 수식 인젝션 방어 CSV/JSON 리포트를 제공합니다.
- **🕰️ 타임머신 안전 복원 마법사 & A ⇄ B 트리 비교 뷰 (`v2.22.0~v2.22.4`)**: 3단계 안전 복원 마법사, `/L` 드라이런 + 5-비트 종료코드 비트마스크 승인 게이트, 차이 하이라이트 배지/진입 애니메이션, `.bak_*` 자동 백업 및 좌우 나란히(Side-by-Side) 파일 트리 비교를 작업 설정과 실행 화면에 통합했습니다.
- **🔀 다중 백업 프로필 · 순차 큐 · 실패 재시도 · KO/EN 전환 & 메모리 전용 웹훅 (`v2.21.0~v2.22.0`)**: 프로필별 NAS/스케줄 분리, 오류 건너뛰기 순차 큐·실패 작업 원클릭 재실행, Discord/Slack/Telegram/Generic HTTPS 웹훅(URL/토큰 디스크 미저장) 및 KO/EN 실시간 전환을 지원합니다.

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
- **최신 버전**: v2.26.0 Stable
- **출시 일자**: 2026-12-30
- **권장 사양**: Windows 10/11, Windows Server 2016 이상 (x64)
- **필수 환경**: .NET 8.0 / 포터블 단일 실행 파일 지원

---

## 👨‍💻 제작자 및 공식 채널 안내
- **개발자**: AhBiYout
- **공식 지원**: GitHub Issues 및 공식 블로그 댓글
- **기술 제휴**: ahbiyoutvibe.blogspot.com

---

## 📜 전체 업데이트 히스토리 (기능 개선 중심)
- **[v2.26.0]** 운영 안정화 허브(스냅샷 자동 생성·디스크 여유 점검·로그 로테이션·SHA-256 무결성 검증·영구 실행 이력/CSV), 헤드리스 CLI 무인 실행, 무의존성 DPAPI 웹훅 저장소 및 GitHub Actions Windows CI 추가
- **[v2.24.0]** 5-탭 아키텍처 통합(Tab 1 Diff+VSS · Tab 3 RoboSyncWatch · Tab 4 스냅샷 복원/비교+GFS 보존+자동정리 단일화), 저가치·미동작 모듈 제거 및 WPF 주력 최적화
- **[v2.23.4]** 자아성찰(Deep Audit) 서브 패널 게이지·WPF 모달 가독 사유/연령/빈 상태·`maxSnapshots`/`maxAgeDays` 양 탭 동기화, 회귀 테스트(`TS-55`) 및 `docs/` 전면 최신화
- **[v2.23.3]** 자동정리 탭 전용 스냅샷 보존 정책 설정 서브 패널(최대 스냅샷 수·보존 일수·프리셋·접이식 GFS) 및 단위 테스트(`TS-53 ~ TS-54`) 구현
- **[v2.23.2]** 자동정리 탭 타임머신 스냅샷 보존 정책 드라이런 미리보기 모달(KPI·필터·검색·CSV/JSON·동의 게이트) 및 단위 테스트(`TS-51 ~ TS-52`) 구현
- **[v2.23.1]** 자아성찰(Deep Audit) 달력 이월 날짜·UNC/시스템 루트·NTFS 리파스 포인트 차단, WPF 복원 선택 `/L` 재검증 및 UTF-8 BOM CSV 보강, 회귀 테스트(`TS-49 ~ TS-50`) & `docs/` 전면 최신화
- **[v2.23.0]** 스냅샷 보존 정책(GFS) & 안전 자동 정리, 드라이런 동의 게이트, 수식 방어 CSV/JSON 리포트 및 단위 테스트(`TS-45 ~ TS-48`) 구현
- **[v2.22.4]** 이중 스냅샷 파일 트리 좌우 나란히(A ⇄ B Side-by-Side) 비교 뷰 및 WPF/React 듀얼 동기화 (`TS-43 ~ TS-44`)
- **[v2.22.3]** 타임머신 스냅샷 브라우저 컴포지터 진입 애니메이션 & 파일 차이 하이라이트/용량 변화 배지 강화 (`TS-42`)
- **[v2.22.2]** 안전 복원 마법사 `/L` 드라이런 사전 검증 및 5-비트 종료코드 비트마스크 커밋 게이트 구현 (`TS-39 ~ TS-41`)
- **[v2.22.1]** 타임머신 스냅샷 브라우저 & 3단계 안전 복원 마법사 Job Designer / Live Runner 통합 (`TS-38`)
- **[v2.22.0]** 타임머신 스냅샷 안전 복원 엔진(`.bak_*` 보호), 메모리 전용 HTTPS 웹훅 알림 4종 및 실패 작업 원클릭 큐 재시도 (`TS-32 ~ TS-37`)
- **[v2.21.1]** 자아성찰(Deep Audit) 프로필/큐/세션 비밀번호/다국어 결함 수정 및 `TS-31` 회귀 테스트 추가
- **[v2.21.0]** 다중 백업 프로필, 오류 건너뛰기(`continue-on-error`) 순차 실행 큐, 무비밀번호 JSON 백업 및 KO/EN 다국어 전환 (`TS-23 ~ TS-30`)
- **[v2.20.11]** 자아성찰(Deep Audit) 코어 버그 수정(SelfUpdate SemVer·RoboTimeMachine 자기포함 가드·비동기 Throttler·중첩 `/XD`), 2단계 단위 테스트(`TS-01 ~ TS-22`) 및 CI 자동 검증 추가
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
