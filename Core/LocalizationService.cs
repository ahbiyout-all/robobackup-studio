using System;
using System.Collections.Generic;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [v2.23.4] 한국어/영어(KO/EN) 다국어 전환 서비스
    /// React 프리뷰(src/utils/i18n.ts)와 동일한 키 체계를 공유합니다.
    /// </summary>
    public static class LocalizationService
    {
        public static string NormalizeLanguage(string? raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return "ko";
            return raw.Trim().StartsWith("en", StringComparison.OrdinalIgnoreCase) ? "en" : "ko";
        }

        private static readonly Dictionary<string, (string Ko, string En)> Messages =
            new Dictionary<string, (string Ko, string En)>(StringComparer.OrdinalIgnoreCase)
            {
                ["tab.designer"] = ("🎯 백업 프로필 설계", "🎯 Job Designer"),
                ["tab.runner"] = ("⚡ 실시간 실행 & 로그", "⚡ Live Runner & Logs"),
                ["tab.analytics"] = ("📈 성능 분석 (Analytics)", "📈 Analytics"),
                ["tab.scheduler"] = ("⏰ 백업 스케줄러", "⏰ Scheduler"),
                ["tab.cleanup"] = ("🧹 오래된 파일 자동정리", "🧹 Auto Cleanup"),
                ["tab.core_dlls"] = ("🧩 코어 DLL 스튜디오", "🧩 Core DLL Studio"),
                ["tab.help"] = ("📜 도움말 & 라이선스", "📜 Help & License"),
                ["header.subtitle"] = ("초고속 파일 백업 & 동기화 관리 시스템", "High-Speed File Backup & Sync Studio"),
                ["header.easy_wizard"] = ("✨ 초보자 마법사", "✨ Easy Wizard"),
                ["header.lang"] = ("언어", "Lang"),
                ["profile.panel_title"] = ("다중 백업 프로필 & 순차 큐", "Multi-Profile Manager & Sequential Queue"),
                ["profile.add"] = ("+ 새 프로필", "+ New"),
                ["profile.duplicate"] = ("복제", "Duplicate"),
                ["profile.delete"] = ("삭제", "Delete"),
                ["profile.export_json"] = ("JSON 내보내기", "Export JSON"),
                ["profile.import_json"] = ("JSON 가져오기", "Import JSON"),
                ["profile.run_queue"] = ("▶ 순차 큐 실행", "▶ Run Queue"),
                ["profile.delete_last_warn"] = ("최소 1개의 백업 프로필은 유지해야 합니다.", "At least one backup profile must remain."),
                ["profile.empty_queue_warn"] = ("순차 큐에 포함할 백업 프로필을 하나 이상 선택하세요.", "Select at least one backup profile to run in the queue."),
                ["queue.title"] = ("순차 큐 실행 모니터", "Sequential Queue Monitor"),
                ["queue.summary_title"] = ("순차 큐 실행 요약 보고서", "Queue Execution Summary Report"),
                ["queue.continue_on_error"] = ("오류 시 건너뛰고 계속 실행", "Skip failed jobs and continue"),
                ["queue.status_pending"] = ("대기 중", "Pending"),
                ["queue.status_running"] = ("실행 중", "Running"),
                ["queue.status_success"] = ("성공", "Success"),
                ["queue.status_failed"] = ("실패(건너뜀)", "Failed (Skipped)"),
                ["queue.status_skipped"] = ("건너뜀", "Skipped"),
                ["queue.stop"] = ("⏹ 큐 중단", "⏹ Stop Queue"),
                ["queue.retry_failed"] = ("🔁 실패 작업만 재실행", "🔁 Retry Failed Jobs"),
                ["restore.title"] = ("타임머신 스냅샷 브라우저 & 안전 복원 마법사", "Time Machine Snapshot Browser & Safe Restore"),
                ["restore.subtitle"] = ("날짜별 스냅샷의 변경/덮어쓰기 위험을 미리 비교하고 선택한 파일만 안전하게 복원합니다.", "Compare dated snapshots against the target folder and selectively restore files with overwrite safety."),
                ["restore.scan_btn"] = ("스냅샷 조회", "Scan Snapshots"),
                ["restore.preview_btn"] = ("복원 미리보기", "Preview Diff"),
                ["restore.execute_btn"] = ("선택 파일 안전 복원", "Restore Selected"),
                ["restore.bak_option"] = ("덮어쓰기 전 기존 파일 .bak 백업 생성", "Create .bak backup before overwriting"),
                ["restore.step_browse"] = ("1. 스냅샷 선택", "1. Browse Snapshots"),
                ["restore.step_compare"] = ("2. 차이 비교 & 선택", "2. Compare & Select"),
                ["restore.step_restore"] = ("3. 안전 검증 & 복원", "3. Verify & Restore"),
                ["restore.search_placeholder"] = ("파일 경로/이름 필터...", "Filter file path/name..."),
                ["restore.select_changed"] = ("변경분 선택", "Select Changed"),
                ["restore.select_all"] = ("전체 선택", "Select All"),
                ["restore.clear_all"] = ("선택 해제", "Clear All"),
                ["restore.safety_ok"] = ("경로 안전 검증 통과", "Path safety check passed"),
                ["restore.dryrun_btn"] = ("🧪 /L 드라이런 검증", "🧪 /L Dry-Run Check"),
                ["restore.dryrun_required"] = ("복원 커밋 전에 [/L 드라이런 검증]을 먼저 통과하세요.", "Pass [/L Dry-Run Check] before committing restore."),
                ["restore.commit_btn"] = ("선택 파일 복원 확정", "Commit Restore"),
                ["restore.compare_title"] = ("이중 스냅샷 파일 트리 비교 (A ⇄ B)", "Side-by-Side Snapshot Tree Comparison (A ⇄ B)"),
                ["restore.compare_swap"] = ("A ⇄ B 교대", "Swap A ⇄ B"),
                ["restore.compare_btn"] = ("트리 비교 실행", "Compare Trees"),
                ["restore.compare_changed_only"] = ("변경분만 표시", "Changed Only"),
                ["retention.title"] = ("스냅샷 보존 정책 (GFS) & 안전 자동 정리", "Snapshot Retention Policy (GFS) & Safe Pruning"),
                ["retention.subtitle"] = (" · 드라이런 검증 후 삭제", " · Dry-Run Verified Prune"),
                ["retention.min_latest"] = ("최소 최신 보존", "Min Latest"),
                ["retention.keep_daily"] = ("일간 보존 (일)", "Daily (Days)"),
                ["retention.keep_weekly"] = ("주간 보존 (주)", "Weekly (Wks)"),
                ["retention.keep_monthly"] = ("월간 보존 (월)", "Monthly (Mos)"),
                ["retention.max_size_mb"] = ("최대 용량 (MB)", "Max Size (MB)"),
                ["retention.preview_btn"] = ("드라이런 미리보기", "Dry-Run Preview"),
                ["retention.execute_btn"] = ("안전 정리 실행", "Execute Safe Prune"),
                ["retention.confirm_label"] = ("삭제 예정 스냅샷 영구 삭제에 동의합니다", "Confirm deleting pruned snapshots"),
                ["retention.export_csv"] = ("CSV 내보내기", "Export CSV"),
                ["retention.export_json"] = ("JSON 내보내기", "Export JSON"),
                ["retention.modal_badge"] = ("드라이런 · 파일 삭제 없음", "DRY-RUN · NO FILES DELETED"),
                ["retention.modal_title"] = ("타임머신 스냅샷 보존 정책 드라이런 미리보기", "Time Machine Snapshot Retention Dry-Run Preview"),
                ["retention.modal_subtitle"] = ("보존 한도를 적용하기 전에 영구 삭제될 오래된 스냅샷과 보호 대상을 정확히 확인하세요.", "Review exactly which old snapshots will be pruned and which stay protected before applying retention limits."),
                ["retention.modal_filter_all"] = ("전체", "All"),
                ["retention.modal_filter_prune"] = ("삭제 예정", "Will Prune"),
                ["retention.modal_filter_keep"] = ("보존됨", "Kept"),
                ["retention.modal_filter_protected"] = ("보호됨", "Protected"),
                ["retention.modal_search_placeholder"] = ("스냅샷 이름 또는 보존 사유 검색...", "Search snapshot name or reason..."),
                ["retention.modal_cancel_btn"] = ("취소 (모두 유지)", "Cancel (Keep All)"),
                ["retention.modal_apply_btn"] = ("보존 한도 적용 및 삭제 실행", "Apply Limits & Prune"),
                ["retention.modal_empty_prune"] = ("현재 보존 정책에서는 삭제될 오래된 스냅샷이 없습니다.", "No old snapshots will be pruned under the current retention limits."),
                ["retention.modal_empty_filter"] = ("선택한 필터와 일치하는 스냅샷이 없습니다.", "No snapshots match the active filter or search query."),
                ["retention.modal_open_btn"] = ("스냅샷 드라이런 미리보기 모달 열기", "Preview Time Machine Prune"),
                ["retention.modal_load_repo"] = ("스냅샷 보관소 폴더 불러오기", "Load Snapshot Repo Folder"),
                ["retention.modal_sample_notice"] = ("로컬 폴더를 불러오기 전에는 타임머신 GFS 시뮬레이션용 기본 스냅샷 목록을 표시합니다.", "Showing sample Time Machine snapshots until a local snapshot repository folder is loaded."),
                ["retention.max_snapshots"] = ("최대 스냅샷 수 (0=무제한)", "Max Snapshots (0=Unlimited)"),
                ["retention.max_age_days"] = ("최대 보존 일수 (일, 0=무제한)", "Days to Keep (0=Unlimited)"),
                ["retention.subpanel_badge"] = ("보존 정책 설정", "POLICY CONFIG"),
                ["retention.subpanel_title"] = ("스냅샷 보존 한도 & 기간 정책 설정", "Snapshot Count & Days-to-Keep Policy"),
                ["retention.subpanel_subtitle"] = ("최대 스냅샷 수와 보존 일수(Days-to-Keep) 임계값을 조정하면 실시간으로 정리 예상 결과가 계산됩니다.", "Adjust maximum snapshot count limits and days-to-keep thresholds with live impact preview."),
                ["retention.subpanel_toggle_advanced"] = ("고급 GFS 버킷 & 용량 한도", "Advanced GFS Buckets & Size Cap"),
                ["retention.subpanel_reset_btn"] = ("기본값 복원", "Reset Defaults"),
                ["retention.subpanel_save_notice"] = ("변경된 보존 정책이 자동 적용되었습니다.", "Retention policy changes are saved automatically."),
                ["retention.subpanel_limit_unlimited"] = ("무제한", "Unlimited"),
                ["retention.subpanel_count_summary"] = ("예상 보존 / 삭제", "Keep / Prune"),
                ["retention.subpanel_protected_note"] = ("최신 보호 개수 및 미인식 수동 폴더는 어떤 한도에서도 자동 삭제되지 않습니다.", "Protected latest backups and unrecognized manual folders are never auto-pruned."),
                ["webhook.title"] = ("외부 알림 연동 (메모리 전용 보안)", "External Alerts (Memory-Only Security)"),
                ["webhook.subtitle"] = ("웹훅 URL과 토큰은 보안상 메모리에서만 유지되며 디스크·JSON·브라우저 저장소에 평문 저장되지 않습니다.", "Webhook URLs and tokens stay in memory only and are never saved in plaintext to disk, JSON, or storage."),
                ["webhook.enable"] = ("백업 완료·실패 알림 활성화", "Enable completion & failure alerts"),
                ["webhook.test_btn"] = ("테스트 알림 전송", "Send Test Alert"),
                ["webhook.secret_notice"] = ("보안: URL·토큰은 창을 닫으면 즉시 메모리에서 폐기됩니다.", "Security: secrets are cleared from memory when closed."),
            };

        public static string Translate(string language, string key)
        {
            var lang = NormalizeLanguage(language);
            if (Messages.TryGetValue(key, out var pair))
            {
                return lang == "en" ? pair.En : pair.Ko;
            }
            return key;
        }
    }
}
