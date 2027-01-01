# 🚀 RoboBackup Studio (v2.28.1)

> **High-Performance Windows C# WPF Robocopy Desktop App, Time Machine Restore & Retention Studio (with React Layout Preview)**  
> **개발자**: AhBiYout | **공식 블로그**: [ahbiyoutvibe.blogspot.com](https://ahbiyoutvibe.blogspot.com/) | **GitHub**: [github.com/AhBiYout-all](https://github.com/AhBiYout-all)

[![Latest Release](https://img.shields.io/github/v/release/AhBiYout-all/robobackup-studio?color=emerald&label=Release&style=flat-sqlite)](https://github.com/AhBiYout-all/robobackup-studio/releases)
[![Build Status](https://img.shields.io/github/actions/workflow/status/AhBiYout-all/robobackup-studio/build.yml?branch=main&label=CI%20Build)](https://github.com/AhBiYout-all/robobackup-studio/actions)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20.NET%208%20WPF-blue)](https://github.com/AhBiYout-all/robobackup-studio)
[![License](https://img.shields.io/badge/License-MIT-purple.svg)](docs/LICENSE.txt)

---

## 💖 후원 및 스폰서십 / 광고 안내 (Sponsors & Advertisers)

RoboBackup Studio 오픈소스 프로젝트는 개인 및 기업 사용자를 위해 무료로 제공됩니다.  
프로젝트의 지속적인 발전과 고성능 엔진 개발을 후원하고 싶으시거나 **README / 앱 내 광고 및 제휴 문의**가 있으신 경우 아래 링크를 확인해 주세요.

* **📢 배너 / 스폰서십 광고 문의**: `https://ahbiyoutvibe.blogspot.com/` (공식 블로그 문의)
* **💻 공식 GitHub 저장소**: [github.com/AhBiYout-all/robobackup-studio](https://github.com/AhBiYout-all/robobackup-studio)
* **☕ 개발자 후원 (GitHub Sponsors)**: 상단의 `💖 Sponsor` 버튼 클릭

---

## ✨ 핵심 주요 기능 (Key Features)

1. **⚡ 초고속 Robocopy 멀티스레드 병렬 백업 엔진 & 프로필 자동 저장**:
   - `/MIR` (1:1 미러링), `/E` (하위 폴더 복사), `/MT:16` (16병렬 스레드), `/ZB` (권한 우회 백업) 완벽 제어 및 **Auto-save settings** 토글을 통한 변경 사항 주기적 자동 저장/복원.
2. **⚡ 5-탭 통합 워크플로우 (C# WPF 주력 데스크탑 앱 & React 레이아웃 프리뷰)**:
   - **Tab 1 백업 프로필 설계**: 다중 프로필/순차 큐, 프리셋, NAS 자동 탐색·인증(`cmdkey`/`net use`), 사전 차이 분석(`RoboDiffEngine`), 자동 VSS(`RoboVssProvider`), 메모리 전용 웹훅, 5단계 이지 마법사.
   - **Tab 2 라이브 동기화**: 순차 큐 모니터, `/L` 사전 검증 및 `/MIR` 삭제 가드, 실시간 스트림 로그 HUD, 요약 대시보드.
   - **Tab 3 백업 스케줄러**: Windows 작업 스케줄러(`schtasks.exe`·배치/XML·실시간 오류 감지), 시스템 트레이 알림, **`RoboSyncWatch` 실시간 폴더 감시**.
   - **Tab 4 스냅샷 복원 & 자동정리**: 타임머신 스냅샷 브라우저 & `/L` 안전 복원 마법사 + A⇄B 이중 트리 비교 + 전용 GFS 보존 정책 서브 패널·드라이런 모달(CSV/JSON) + 오래된 파일 자동 정리.
   - **Tab 5 도움말 & 라이선스**: 5대 활성 코어 엔진(`RoboDiffEngine`, `RoboVssProvider`, `RoboSyncWatch`, `RoboTimeMachineRestoreService`, `RoboSnapshotRetentionService`) 아키텍처 및 MIT 라이선스 안내.
3. **🌳 엔터프라이즈급 재귀 디렉터리 크롤러 (`RoboDirectoryCrawler`)**:
   - BFS 비동기 큐 기반으로 윈도우 깊은 트리, 권한 보호 폴더(`System Volume Information`, `$RECYCLE.BIN`), 정션(Junction) 예외 없이 정밀 사전 집계.
4. **🔄 GitHub Releases 실시간 자동 확인 & 사용자 확인형 셀프 업데이트 (`SelfUpdateService`)**:
   - GitHub API 연동으로 새 릴리스 감지 시 팝업 알림, **1차 사용자 승인 후 스트리밍 다운로드 + Windows PE(`MZ`)·SHA-256 무결성 검증**, **2차 최종 확인 후 무인 `/SILENT` 설치(또는 롤백 `.bak` 보호 포터블 교체) 및 안전 종료·자동 재시작** 지원.
5. **🧙‍♂️ 초보자 안심 백업 마법사 (5단계 가이드 & NAS 진입 순서 최적화)**:
   - USB/외장하드, NAS, 1:1 미러링, 누적 보관 등 목적별 최적 옵션 자동 세팅, NAS 선택 시 **① 계정(ID/PW) 입력 및 로컬 네트워크 NAS·공유폴더 자동 탐색/사전 연결 → ② 대상 NAS 공유폴더 지정 → ③ PC 원본 폴더 확인** 순서로 공유 폴더 미연결 오류 원천 차단.
6. **🧩 순수 C# 5대 활성 코어 엔진 & 안전/탐색/업데이트 스위트 (`Core/`)**:
   - **RoboDiffEngine / RoboVssProvider / RoboSyncWatch / RoboTimeMachineRestoreService / RoboSnapshotRetentionService**: 사전 차이 분석, VSS 잠금 파일 스냅샷, 실시간 디바운스 감시, `/L` 안전 복원 & A⇄B 트리 비교, GFS/최대 개수·일수 스냅샷 보존 정리.
   - **RobocopyCommandBuilder / BackupSafetyValidator / RobocopyExitCodeAnalyzer / NasDiscoveryService / SelfUpdateService**: 중앙 명령줄 이스케이프·`ArgumentList` 인젝션 방어, `/L` 사전 시뮬레이션 & `/MIR` 삭제 가드, 5-비트 종료코드 분석, LAN NAS·공유폴더 탐색, SHA-256 검증 셀프 업데이트.
7. **📅 Windows 작업 스케줄러 무인 자동화 (`schtasks.exe`)**:
   - 매시간/매일/매주/매월 자동 백업, XML 임포트/배치 내보내기, 지정 기간/용량 초과 오래된 파일 자동 정리(시스템/루트 보호 포함).

---

## 🖥️ 실행 화면 및 아키텍처

* **데스크탑 C# WPF MVVM 앱 (`RoboBackupStudio.exe`) [주력]**: 100% 네이티브 Windows .NET 8 WPF 앱으로 5-탭 통합 작업 및 실제 `robocopy.exe`/`vssadmin`/`schtasks`/`cmdkey` 제어 지원.
* **React Web Preview [레이아웃 검증]**: 브라우저에서 동일한 5-탭 레이아웃과 명령어/스냅샷/보존 정책 로직을 즉시 시뮬레이션하고 검증할 수 있는 프리뷰 UI 제공.

---

## 🚀 빠른 시작 (Quick Start)

[GitHub Releases 페이지](https://github.com/AhBiYout-all/robobackup-studio/releases/latest)에서 최신 `RoboBackupStudio_v2.28.1_Setup.exe` 설치 관리자를 다운로드하여 즉시 설치할 수 있습니다. Windows 10/11 및 Windows Server 환경(PC 전용)에서 안정적으로 작동하며, 모바일 OS(Android APK / iOS)는 Robocopy 유틸리티 미지원으로 제외됩니다.

---

## 📝 릴리스 패치 노트 (Patch Notes)

상세 버전별 변경 내역은 [docs/PATCH_NOTES.md](docs/PATCH_NOTES.md) 파일에서 확인하실 수 있습니다.

---

## 📄 라이선스 (License)

Copyright © 2026 AhBiYout. All rights reserved.  
본 프로젝트는 MIT 라이선스에 따라 자유롭게 이용 가능합니다.
