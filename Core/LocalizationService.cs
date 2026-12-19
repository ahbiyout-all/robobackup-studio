using System;
using System.Collections.Generic;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [v2.21.0] 한국어/영어(KO/EN) 다국어 전환 서비스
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
