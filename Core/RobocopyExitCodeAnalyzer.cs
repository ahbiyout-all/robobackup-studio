using System;
using System.Collections.Generic;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [v2.20.0 Safety Engine] RobocopyExitCodeAnalyzer
    /// Robocopy 표준 종료 코드(0~16+ 비트마스크)를 5개 비트 플래그(1, 2, 4, 8, 16)로 정확히 분해하여
    /// 복합 결과(예: ExitCode 11 = 복사됨(1) + 추가감지(2) + 일부실패(8))와 권장 조치를 제공합니다.
    /// </summary>
    public static class RobocopyExitCodeAnalyzer
    {
        [Flags]
        public enum RobocopyBitFlags
        {
            None = 0,
            FilesCopied = 1,          // Bit 0 (1): 1개 이상의 파일 복사됨
            ExtraFilesDetected = 2,   // Bit 1 (2): 대상에 원본에 없는 추가 파일/폴더 감지됨
            MismatchesDetected = 4,   // Bit 2 (4): 일부 파일/디렉터리 유형 불일치 감지
            CopyFailures = 8,         // Bit 3 (8): 재시도 한도 초과로 일부 파일 복사 실패
            FatalError = 16           // Bit 4 (16): 치명적 오류 (사용법 오류, 경로 없음, 권한 거부 등)
        }

        public sealed class ExitCodeAnalysis
        {
            public int RawExitCode { get; init; }
            public RobocopyBitFlags Flags { get; init; }
            public bool IsCancelled { get; init; }
            public bool IsSuccess { get; init; }
            public bool HasWarnings { get; init; }
            public bool HasFailures { get; init; }
            public bool IsFatal { get; init; }
            public string Title { get; init; } = string.Empty;
            public string Description { get; init; } = string.Empty;
            public string RecommendedAction { get; init; } = string.Empty;
            public string BadgeColor { get; init; } = "#64748b";
            public string BitmaskSummary { get; init; } = string.Empty;
            public List<string> ActiveFlagLabels { get; } = new();
        }

        public static ExitCodeAnalysis Analyze(int exitCode, bool isCancelled = false)
        {
            if (isCancelled || exitCode == -1)
            {
                return new ExitCodeAnalysis
                {
                    RawExitCode = -1,
                    Flags = RobocopyBitFlags.None,
                    IsCancelled = true,
                    IsSuccess = false,
                    HasWarnings = true,
                    HasFailures = false,
                    IsFatal = false,
                    Title = "⏹️ 사용자 강제 중지 (중단됨)",
                    Description = "동기화 작업이 사용자 요청 또는 타임아웃으로 도중에 중지되었습니다. 중지 시점까지 처리된 통계가 표시됩니다.",
                    RecommendedAction = "필요한 경우 다시 실행하여 중단된 지점부터 증분 동기화를 이어서 수행하세요.",
                    BadgeColor = "#f59e0b",
                    BitmaskSummary = "CANCELLED (-1)"
                };
            }

            if (exitCode < 0)
            {
                return new ExitCodeAnalysis
                {
                    RawExitCode = exitCode,
                    Flags = RobocopyBitFlags.FatalError,
                    IsSuccess = false,
                    HasWarnings = false,
                    HasFailures = true,
                    IsFatal = true,
                    Title = $"⛔ 프로세스 비정상 종료 (코드: {exitCode})",
                    Description = "Robocopy 프로세스가 OS 예외 또는 예기치 않은 상태로 종료되어 종료 코드를 읽지 못했습니다.",
                    RecommendedAction = "실행 로그와 이벤트 뷰어를 확인하고 관리자 권한으로 재시도하세요.",
                    BadgeColor = "#dc2626",
                    BitmaskSummary = $"PROCESS_ERROR ({exitCode})"
                };
            }

            var flags = (RobocopyBitFlags)exitCode;
            bool copied = flags.HasFlag(RobocopyBitFlags.FilesCopied);
            bool extra = flags.HasFlag(RobocopyBitFlags.ExtraFilesDetected);
            bool mismatch = flags.HasFlag(RobocopyBitFlags.MismatchesDetected);
            bool failed = flags.HasFlag(RobocopyBitFlags.CopyFailures);
            bool fatal = flags.HasFlag(RobocopyBitFlags.FatalError);

            var labels = new List<string>();
            if (exitCode == 0) labels.Add("변경 없음(0)");
            if (copied) labels.Add("파일 복사(1)");
            if (extra) labels.Add("대상 추가감지(2)");
            if (mismatch) labels.Add("불일치 감지(4)");
            if (failed) labels.Add("복사 실패(8)");
            if (fatal) labels.Add("치명적 오류(16)");
            if ((exitCode & ~31) != 0) labels.Add($"확장 비트({exitCode & ~31})");

            string bitSummary = string.Join(" + ", labels);

            if (fatal || (exitCode & ~31) != 0)
            {
                var result = new ExitCodeAnalysis
                {
                    RawExitCode = exitCode,
                    Flags = flags,
                    IsSuccess = false,
                    HasWarnings = true,
                    HasFailures = true,
                    IsFatal = true,
                    Title = $"⛔ 치명적 오류 (ExitCode: {exitCode})",
                    Description = "Robocopy가 잘못된 매개변수, 경로 접근 불가 또는 치명적 권한 오류로 작업을 완료하지 못했습니다.",
                    RecommendedAction = "원본/대상 경로 존재 여부, 특수문자 인용 상태 및 관리자 권한/NAS 세션을 점검하세요.",
                    BadgeColor = "#dc2626",
                    BitmaskSummary = bitSummary
                };
                result.ActiveFlagLabels.AddRange(labels);
                return result;
            }

            if (failed)
            {
                string prefix = copied ? "일부 파일은 복사되었으나" : "파일 복사 중";
                var result = new ExitCodeAnalysis
                {
                    RawExitCode = exitCode,
                    Flags = flags,
                    IsSuccess = false,
                    HasWarnings = true,
                    HasFailures = true,
                    IsFatal = false,
                    Title = $"❌ 일부 복사 실패 (ExitCode: {exitCode})",
                    Description = $"{prefix} 재시도 한도(/R)를 초과하여 하나 이상의 파일/폴더 복사에 실패했습니다.",
                    RecommendedAction = "실행 중인 앱에 의해 파일이 잠겨 있다면 [VSS 스냅샷] 옵션을 켜고 다시 실행하세요.",
                    BadgeColor = "#ef4444",
                    BitmaskSummary = bitSummary
                };
                result.ActiveFlagLabels.AddRange(labels);
                return result;
            }

            if (mismatch)
            {
                var result = new ExitCodeAnalysis
                {
                    RawExitCode = exitCode,
                    Flags = flags,
                    IsSuccess = true,
                    HasWarnings = true,
                    HasFailures = false,
                    IsFatal = false,
                    Title = $"⚠️ 동기화 완료 - 불일치 감지 (ExitCode: {exitCode})",
                    Description = "파일 복사는 성공(<=7)했으나 원본의 파일과 대상의 디렉터리(또는 심볼릭 링크) 간 이름 충돌/유형 불일치가 있습니다.",
                    RecommendedAction = "로그에서 *MISMATCH 항목을 확인해 충돌 경로를 정리하세요.",
                    BadgeColor = "#f59e0b",
                    BitmaskSummary = bitSummary
                };
                result.ActiveFlagLabels.AddRange(labels);
                return result;
            }

            if (extra && !copied)
            {
                var result = new ExitCodeAnalysis
                {
                    RawExitCode = exitCode,
                    Flags = flags,
                    IsSuccess = true,
                    HasWarnings = false,
                    HasFailures = false,
                    IsFatal = false,
                    Title = "ℹ️ 동기화 완료 - 대상 추가 파일 감지 (ExitCode: 2)",
                    Description = "신규 복사할 파일은 없으나, 대상 폴더에 원본에 없는 *EXTRA 파일/폴더가 존재합니다.",
                    RecommendedAction = "증분 백업에서는 정상 상태입니다. 완전 일치가 필요하면 /MIR 전에 /L 시뮬레이션으로 삭제 대상을 먼저 확인하세요.",
                    BadgeColor = "#3b82f6",
                    BitmaskSummary = bitSummary
                };
                result.ActiveFlagLabels.AddRange(labels);
                return result;
            }

            if (copied)
            {
                string extraNote = extra ? " (대상에 추가 파일도 함께 감지/정리됨)" : "";
                var result = new ExitCodeAnalysis
                {
                    RawExitCode = exitCode,
                    Flags = flags,
                    IsSuccess = true,
                    HasWarnings = false,
                    HasFailures = false,
                    IsFatal = false,
                    Title = $"✅ 복사 및 동기화 완료 (ExitCode: {exitCode})",
                    Description = $"1개 이상의 파일 및 디렉터리가 정상적으로 복사되었습니다.{extraNote}",
                    RecommendedAction = "백업 작업이 무결하게 완료되었습니다.",
                    BadgeColor = "#10b981",
                    BitmaskSummary = bitSummary
                };
                result.ActiveFlagLabels.AddRange(labels);
                return result;
            }

            // ExitCode == 0
            var zeroResult = new ExitCodeAnalysis
            {
                RawExitCode = 0,
                Flags = RobocopyBitFlags.None,
                IsSuccess = true,
                HasWarnings = false,
                HasFailures = false,
                IsFatal = false,
                Title = "🟢 완벽 동기화 (최신 상태, ExitCode: 0)",
                Description = "원본과 대상이 이미 100% 동일하여 추가로 복사할 변경 사항이 없습니다.",
                RecommendedAction = "모든 파일이 최신 상태입니다.",
                BadgeColor = "#10b981",
                BitmaskSummary = bitSummary
            };
            zeroResult.ActiveFlagLabels.AddRange(labels);
            return zeroResult;
        }
    }
}
