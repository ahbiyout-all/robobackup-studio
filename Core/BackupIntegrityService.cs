using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    public sealed class FileIntegrityMismatch
    {
        public string RelativePath { get; set; } = string.Empty;
        public string Reason { get; set; } = string.Empty; // missing | size_mismatch | hash_mismatch | error
        public string Detail { get; set; } = string.Empty;
    }

    public sealed class IntegrityVerificationResult
    {
        public int CheckedFiles { get; set; }
        public int MatchedFiles { get; set; }
        public int SkippedExcludedFiles { get; set; }
        public int SkippedExcludedDirs { get; set; }
        public int TotalCandidates { get; set; }
        public int PrioritizedCount { get; set; }
        public bool WasSampled { get; set; }
        public List<FileIntegrityMismatch> Mismatches { get; set; } = new List<FileIntegrityMismatch>();
        public bool Passed => Mismatches.Count == 0;
        public string SummaryMessage { get; set; } = string.Empty;
    }

    public sealed class FailedLogAnalysis
    {
        public List<string> FilePaths { get; set; } = new List<string>();
        public int ErrorLineCount { get; set; }
        public bool HasDirectoryError { get; set; }
        public bool HasUnparsedError { get; set; }
        public bool AllErrorsRetryable =>
            FilePaths.Count > 0 && !HasDirectoryError && !HasUnparsedError;
    }

    public sealed class PostBackupIntegritySummary
    {
        public string Status { get; set; } = "skipped"; // passed | recovered | warning | failed | skipped
        public int CheckedFiles { get; set; }
        public int MatchedFiles { get; set; }
        public int SkippedExcludedFiles { get; set; }
        public int SkippedExcludedDirs { get; set; }
        public int PrioritizedCount { get; set; }
        public int MismatchCount { get; set; }
        public int RecoveredFiles { get; set; }
        public int RemainingFailedFiles { get; set; }
        public bool WasSampled { get; set; }
        public bool NeedsAttention => Status == "warning" || Status == "failed";
        public bool CanRetryFailed => RemainingFailedFiles > 0;
        public string Headline { get; set; } = string.Empty;
        public string AlertMessage { get; set; } = string.Empty;
        public string CompletedAtUtc { get; set; } = DateTime.UtcNow.ToString("O");
        public List<FileIntegrityMismatch> TopMismatches { get; set; } = new List<FileIntegrityMismatch>();
    }

    /// <summary>
    /// [v2.28.0] 백업 후 SHA-256 무결성 검증(복사·변경 파일 우선 → 최신 수정일순, /XF·/XD 제외 규칙 준수), 요약/경보 생성 및 한/영 Robocopy 로그 분석기.
    /// </summary>
    public static class BackupIntegrityService
    {
        public static string ComputeFileSha256(string filePath)
        {
            using var stream = File.OpenRead(filePath);
            using var sha = SHA256.Create();
            return Convert.ToHexString(sha.ComputeHash(stream)).ToLowerInvariant();
        }

        public static bool IsExcludedByPatterns(
            string relativePath,
            string? excludedFiles,
            string? excludedDirs,
            string? fullPath = null)
        {
            if (string.IsNullOrWhiteSpace(relativePath) && string.IsNullOrWhiteSpace(fullPath)) return false;
            string normRel = (relativePath ?? string.Empty).Replace('/', '\\').TrimStart('\\');
            var segments = normRel.Split('\\', StringSplitOptions.RemoveEmptyEntries);
            string fileName = segments.Length > 0
                ? segments[^1]
                : Path.GetFileName(fullPath ?? string.Empty);

            var dirPatterns = RobocopyCommandBuilder.SplitFilterPatterns(excludedDirs);
            if (dirPatterns.Count > 0 && segments.Length > 1)
            {
                for (int i = 0; i < segments.Length - 1; i++)
                {
                    string ancestorRel = string.Join('\\', segments.Take(i + 1));
                    string ancestorFull = string.Empty;
                    if (!string.IsNullOrWhiteSpace(fullPath))
                    {
                        string suffix = string.Join('\\', segments.Skip(i + 1));
                        string normFull = fullPath.Replace('/', '\\');
                        if (normFull.Length > suffix.Length + 1)
                        {
                            ancestorFull = normFull[..(normFull.Length - suffix.Length - 1)];
                        }
                    }
                    if (RoboDirectoryCrawler.IsExcludedDirectory(ancestorFull, segments[i], ancestorRel, dirPatterns))
                        return true;
                }
            }

            var filePatterns = RobocopyCommandBuilder.SplitFilterPatterns(excludedFiles);
            if (filePatterns.Count > 0 && !string.IsNullOrWhiteSpace(fileName))
            {
                if (RoboDirectoryCrawler.IsExcludedFile(fullPath ?? string.Empty, fileName, normRel, filePatterns))
                    return true;
            }

            return false;
        }

        public static Task<IntegrityVerificationResult> VerifyBackupIntegrityAsync(
            string sourceDir,
            string destinationDir,
            int maxSampleFiles = 50,
            CancellationToken cancellationToken = default,
            string? excludedFiles = null,
            string? excludedDirs = null,
            IEnumerable<string>? priorityFiles = null)
        {
            return Task.Run(
                () => VerifyBackupIntegrity(sourceDir, destinationDir, maxSampleFiles, cancellationToken, excludedFiles, excludedDirs, priorityFiles),
                cancellationToken);
        }

        public static IntegrityVerificationResult VerifyBackupIntegrity(
            string sourceDir,
            string destinationDir,
            int maxSampleFiles = 50,
            CancellationToken cancellationToken = default,
            string? excludedFiles = null,
            string? excludedDirs = null,
            IEnumerable<string>? priorityFiles = null)
        {
            var result = new IntegrityVerificationResult();
            if (string.IsNullOrWhiteSpace(sourceDir) || !Directory.Exists(sourceDir))
            {
                result.Mismatches.Add(new FileIntegrityMismatch { RelativePath = sourceDir, Reason = "error", Detail = "원본 폴더를 찾을 수 없습니다." });
                result.SummaryMessage = "무결성 검증 실패: 원본 폴더 없음";
                return result;
            }
            if (string.IsNullOrWhiteSpace(destinationDir) || !Directory.Exists(destinationDir))
            {
                result.Mismatches.Add(new FileIntegrityMismatch { RelativePath = destinationDir, Reason = "error", Detail = "대상 폴더를 찾을 수 없습니다." });
                result.SummaryMessage = "무결성 검증 실패: 대상 폴더 없음";
                return result;
            }

            var filePatterns = RobocopyCommandBuilder.SplitFilterPatterns(excludedFiles);
            var dirPatterns = RobocopyCommandBuilder.SplitFilterPatterns(excludedDirs);
            int skippedExcludedFiles = 0;
            int skippedExcludedDirs = 0;

            string normalizedSrc = Path.GetFullPath(sourceDir);
            var sourceFiles = EnumerateFilesSafely(normalizedSrc, filePatterns, dirPatterns, ref skippedExcludedFiles, ref skippedExcludedDirs, cancellationToken).ToList();
            result.TotalCandidates = sourceFiles.Count;
            result.SkippedExcludedFiles = skippedExcludedFiles;
            result.SkippedExcludedDirs = skippedExcludedDirs;

            var (priorityPaths, priorityBareNames) = BuildPriorityLookup(normalizedSrc, priorityFiles);
            var ordered = sourceFiles
                .Select(f =>
                {
                    string full = Path.GetFullPath(f);
                    string rel = Path.GetRelativePath(normalizedSrc, full).Replace('/', '\\');
                    bool isPriority = priorityPaths.Contains(full) || priorityPaths.Contains(rel) || priorityBareNames.Contains(Path.GetFileName(full));
                    DateTime mtime = DateTime.MinValue;
                    try { mtime = File.GetLastWriteTimeUtc(full); } catch { }
                    return (Path: f, IsPriority: isPriority, LastWriteUtc: mtime);
                })
                .OrderByDescending(x => x.IsPriority)
                .ThenByDescending(x => x.LastWriteUtc)
                .ThenBy(x => x.Path, StringComparer.OrdinalIgnoreCase)
                .ToList();

            IEnumerable<(string Path, bool IsPriority, DateTime LastWriteUtc)> selectedItems = ordered;
            if (maxSampleFiles > 0 && ordered.Count > maxSampleFiles)
            {
                selectedItems = ordered.Take(maxSampleFiles);
                result.WasSampled = true;
            }

            var selectedList = selectedItems.ToList();
            result.PrioritizedCount = selectedList.Count(x => x.IsPriority);
            var selected = selectedList.Select(x => x.Path);

            foreach (string srcFile in selected)
            {
                cancellationToken.ThrowIfCancellationRequested();
                string rel = Path.GetRelativePath(normalizedSrc, Path.GetFullPath(srcFile));
                string dstFile = Path.Combine(destinationDir, rel);
                result.CheckedFiles++;

                try
                {
                    if (!File.Exists(dstFile))
                    {
                        result.Mismatches.Add(new FileIntegrityMismatch
                        {
                            RelativePath = rel,
                            Reason = "missing",
                            Detail = "대상에 파일 없음"
                        });
                        continue;
                    }

                    long srcLen = new FileInfo(srcFile).Length;
                    long dstLen = new FileInfo(dstFile).Length;
                    if (srcLen != dstLen)
                    {
                        result.Mismatches.Add(new FileIntegrityMismatch
                        {
                            RelativePath = rel,
                            Reason = "size_mismatch",
                            Detail = $"크기 불일치 ({srcLen} B vs {dstLen} B)"
                        });
                        continue;
                    }

                    string srcHash = ComputeFileSha256(srcFile);
                    string dstHash = ComputeFileSha256(dstFile);
                    if (!string.Equals(srcHash, dstHash, StringComparison.OrdinalIgnoreCase))
                    {
                        result.Mismatches.Add(new FileIntegrityMismatch
                        {
                            RelativePath = rel,
                            Reason = "hash_mismatch",
                            Detail = $"SHA-256 불일치 ({srcHash[..12]} ≠ {dstHash[..12]})"
                        });
                        continue;
                    }

                    result.MatchedFiles++;
                }
                catch (Exception ex)
                {
                    result.Mismatches.Add(new FileIntegrityMismatch
                    {
                        RelativePath = rel,
                        Reason = "error",
                        Detail = ex.Message
                    });
                }
            }

            string scope = result.WasSampled ? $"샘플 {result.CheckedFiles}/{result.TotalCandidates}개" : $"전체 {result.CheckedFiles}개";
            string prioNote = result.PrioritizedCount > 0 ? $", 변경 우선 {result.PrioritizedCount}개" : string.Empty;
            string skipFileNote = result.SkippedExcludedFiles > 0 ? $", 제외 파일 {result.SkippedExcludedFiles}개" : string.Empty;
            string skipDirNote = result.SkippedExcludedDirs > 0 ? $", 제외 폴더 {result.SkippedExcludedDirs}개" : string.Empty;
            result.SummaryMessage = result.Passed
                ? $"SHA-256 무결성 검증 통과 ({scope}{prioNote}{skipFileNote}{skipDirNote}, 불일치 0건)"
                : $"SHA-256 무결성 경고 ({scope}{prioNote}{skipFileNote}{skipDirNote}, 일치 {result.MatchedFiles}건 / 불일치 {result.Mismatches.Count}건)";
            return result;
        }

        private static (HashSet<string> Paths, HashSet<string> BareNames) BuildPriorityLookup(string normalizedSrc, IEnumerable<string>? priorityFiles)
        {
            var paths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var bareNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (priorityFiles == null) return (paths, bareNames);

            string srcPrefix = normalizedSrc.TrimEnd('\\') + "\\";
            foreach (var raw in priorityFiles)
            {
                if (string.IsNullOrWhiteSpace(raw)) continue;
                string cleaned = raw.Trim().Trim('"').Replace('/', '\\');
                if (cleaned.Contains('\\'))
                {
                    paths.Add(cleaned);
                    if (cleaned.StartsWith(srcPrefix, StringComparison.OrdinalIgnoreCase))
                    {
                        paths.Add(cleaned[srcPrefix.Length..]);
                    }
                }
                else
                {
                    bareNames.Add(cleaned);
                }
            }
            return (paths, bareNames);
        }

        private static List<string> EnumerateFilesSafely(
            string rootDir,
            List<string> filePatterns,
            List<string> dirPatterns,
            ref int skippedExcludedFiles,
            ref int skippedExcludedDirs,
            CancellationToken ct)
        {
            var collected = new List<string>();
            var stack = new Stack<string>();
            stack.Push(rootDir);
            while (stack.Count > 0)
            {
                ct.ThrowIfCancellationRequested();
                string dir = stack.Pop();
                string[] files = Array.Empty<string>();
                try { files = Directory.GetFiles(dir); } catch { }
                foreach (var f in files)
                {
                    bool isReparse = false;
                    try { isReparse = (File.GetAttributes(f) & FileAttributes.ReparsePoint) != 0; } catch { continue; }
                    if (isReparse) continue;

                    if (filePatterns.Count > 0)
                    {
                        string rel = Path.GetRelativePath(rootDir, f).Replace('/', '\\');
                        string name = Path.GetFileName(f);
                        if (RoboDirectoryCrawler.IsExcludedFile(f, name, rel, filePatterns))
                        {
                            skippedExcludedFiles++;
                            continue;
                        }
                    }

                    collected.Add(f);
                }

                string[] subDirs = Array.Empty<string>();
                try { subDirs = Directory.GetDirectories(dir); } catch { }
                foreach (var sub in subDirs)
                {
                    try
                    {
                        var attrs = File.GetAttributes(sub);
                        if ((attrs & FileAttributes.ReparsePoint) != 0) continue;

                        if (dirPatterns.Count > 0)
                        {
                            string relDir = Path.GetRelativePath(rootDir, sub);
                            string dirName = Path.GetFileName(sub);
                            if (RoboDirectoryCrawler.IsExcludedDirectory(sub, dirName, relDir, dirPatterns))
                            {
                                skippedExcludedDirs++;
                                continue;
                            }
                        }

                        stack.Push(sub);
                    }
                    catch { }
                }
            }
            return collected;
        }

        /// <summary>
        /// [v2.27.4] 한/영 Robocopy 로그에서 ERROR / 오류 / RETRY LIMIT / 재시도 제한 초과 줄을 분석합니다.
        /// 디렉터리 오류 또는 경로 추출 실패 오류가 하나라도 있으면 AllErrorsRetryable=false 를 반환합니다.
        /// </summary>
        public static FailedLogAnalysis AnalyzeFailedLogs(IEnumerable<string>? logLines)
        {
            var analysis = new FailedLogAnalysis();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (logLines == null) return analysis;

            var errorFileRegex = new Regex(
                @"(?:(?:ERROR|오류)\s+\d+\s+\(0x[0-9a-fA-F]+\).*?(?:Copying|Deleting|Accessing)\s+File\s+|(?:ERROR|오류):\s*(?:RETRY LIMIT EXCEEDED|재시도\s*제한\s*초과).*?:\s+)([^\r\n]+)$",
                RegexOptions.IgnoreCase);
            var errorDirRegex = new Regex(
                @"(?:(?:ERROR|오류)\s+\d+\s+\(0x[0-9a-fA-F]+\).*?(?:(?:Copying|Deleting|Accessing|Creating|Scanning)\s+(?:Directory|디렉터리)|디렉터리(?:를|에|\s+만들기|\s+복사|\s+삭제|\s+액세스|\s+검사)))",
                RegexOptions.IgnoreCase);
            var koreanFileActionRegex = new Regex(
                @"오류\s+\d+\s+\(0x[0-9a-fA-F]+\).*?파일.*?\s((?:[a-zA-Z]:\\|\\\\[^\\]+\\[^\\]+\\)[^\r\n\""<>|]+)$",
                RegexOptions.IgnoreCase);
            var winPathRegex = new Regex(@"((?:[a-zA-Z]:\\|\\\\[^\\]+\\[^\\]+\\)[^\r\n\""<>|]+)");

            foreach (var raw in logLines)
            {
                if (string.IsNullOrWhiteSpace(raw)) continue;
                var line = raw.Trim();
                bool isErrorLine =
                    Regex.IsMatch(line, @"(?:\bERROR\s+\d+\s+\(0x[0-9a-fA-F]+\)|ERROR:\s*RETRY LIMIT EXCEEDED|오류\s+\d+\s+\(0x[0-9a-fA-F]+\)|재시도\s*제한\s*초과|RETRY LIMIT EXCEEDED)", RegexOptions.IgnoreCase);
                if (!isErrorLine)
                    continue;

                analysis.ErrorLineCount++;

                if (errorDirRegex.IsMatch(line))
                {
                    analysis.HasDirectoryError = true;
                    continue;
                }

                var m = errorFileRegex.Match(line);
                string candidate = m.Success ? m.Groups[1].Value.Trim() : string.Empty;
                if (string.IsNullOrWhiteSpace(candidate))
                {
                    var km = koreanFileActionRegex.Match(line);
                    if (km.Success) candidate = km.Groups[1].Value.Trim();
                }
                if (string.IsNullOrWhiteSpace(candidate))
                {
                    var pm = winPathRegex.Match(line);
                    if (pm.Success) candidate = pm.Groups[1].Value.Trim();
                }

                if (!string.IsNullOrWhiteSpace(candidate))
                {
                    if (seen.Add(candidate))
                        analysis.FilePaths.Add(candidate);
                }
                else
                {
                    analysis.HasUnparsedError = true;
                }
            }

            return analysis;
        }

        /// <summary>
        /// Robocopy 로그 줄에서 ERROR / 오류 / RETRY LIMIT EXCEEDED 로 실패한 파일 경로를 중복 없이 추출합니다.
        /// </summary>
        public static List<string> ExtractFailedFilesFromLogs(IEnumerable<string>? logLines)
        {
            return AnalyzeFailedLogs(logLines).FilePaths;
        }

        /// <summary>
        /// [v2.27.4] 한/영 Robocopy 로그에서 이번 세션에 실제로 복사/갱신된 파일 목록(New File/Newer/Changed/새 파일/최신/변경됨)을 추출합니다.
        /// 무결성 샘플링 시 알파벳순 대신 변경된 파일을 최우선 검증하기 위해 사용됩니다.
        /// </summary>
        public static List<string> ExtractCopiedFilesFromLogs(IEnumerable<string>? logLines)
        {
            var copied = new List<string>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (logLines == null) return copied;

            var copiedRegex = new Regex(
                @"^\s*(?:\[#\d+\]\s+)?(?:New File|Newer|Changed|Modified|새\s*파일|최신|변경됨|수정됨)\s+(?:(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*[kmgtbKMGTB]{0,2}\s+)?(?:\d{4}[/-]\d{2}[/-]\d{2}\s+\d{2}:\d{2}:\d{2}\s+)?(.+?)\s*$",
                RegexOptions.IgnoreCase);

            foreach (var raw in logLines)
            {
                if (string.IsNullOrWhiteSpace(raw)) continue;
                var m = copiedRegex.Match(raw);
                if (!m.Success) continue;

                string candidate = m.Groups[1].Value.Trim().Trim('"');
                if (string.IsNullOrWhiteSpace(candidate)) continue;
                if (candidate.EndsWith('\\') || candidate.EndsWith('/')) continue;
                if (seen.Add(candidate)) copied.Add(candidate);
            }

            return copied;
        }

        /// <summary>
        /// [v2.28.0] 백업 후 SHA-256 검증 결과와 자동 재시도 결과를 통합하여 요약/경보 상태 모델을 생성합니다.
        /// </summary>
        public static PostBackupIntegritySummary BuildPostBackupSummary(
            bool enabled,
            bool isDryRun,
            int exitCode,
            IntegrityVerificationResult? verifyResult,
            int recoveredFiles = 0,
            int remainingFailedFiles = 0,
            bool isEnglish = false)
        {
            var mismatches = verifyResult?.Mismatches ?? new List<FileIntegrityMismatch>();
            int checkedFiles = Math.Max(0, verifyResult?.CheckedFiles ?? 0);
            int matchedFiles = Math.Max(0, verifyResult?.MatchedFiles ?? 0);
            int skippedFiles = Math.Max(0, verifyResult?.SkippedExcludedFiles ?? 0);
            int skippedDirs = Math.Max(0, verifyResult?.SkippedExcludedDirs ?? 0);
            int prioritized = Math.Max(0, verifyResult?.PrioritizedCount ?? 0);
            int safeRecovered = Math.Max(0, recoveredFiles);
            int safeRemaining = Math.Max(0, remainingFailedFiles);
            bool wasSampled = verifyResult?.WasSampled ?? false;

            string status;
            string headline;
            string alertMessage;

            if (isDryRun || !enabled)
            {
                status = "skipped";
                headline = isEnglish
                    ? (isDryRun ? "Integrity check skipped (dry-run preview)" : "Post-backup integrity check disabled")
                    : (isDryRun ? "무결성 검증 건너뜀 (사전 시뮬레이션)" : "백업 후 자동 무결성 검증 비활성화");
                alertMessage = isEnglish
                    ? "Enable auto-verify to validate copied files with SHA-256 after each backup."
                    : "백업 완료 후 자동 SHA-256 검증을 켜면 결과 요약 및 경보를 즉시 표시합니다.";
            }
            else if (exitCode >= 16)
            {
                status = "failed";
                headline = isEnglish
                    ? $"Backup failed before integrity check (Exit {exitCode})"
                    : $"심각한 오류로 검증 중단 (Exit {exitCode})";
                alertMessage = isEnglish
                    ? "Fix source/destination access errors and re-run the backup job."
                    : "원본/대상 경로 접근 오류를 해결한 뒤 백업을 다시 실행하세요.";
            }
            else if (safeRemaining > 0)
            {
                status = mismatches.Count > 0 && exitCode < 16 ? "warning" : "failed";
                headline = isEnglish
                    ? $"Attention needed: {safeRemaining} file(s) failed verification"
                    : $"무결성 경고: {safeRemaining}개 파일 확인 필요";
                alertMessage = isEnglish
                    ? $"Matched {matchedFiles}/{checkedFiles} checked file(s). Retry failed files or inspect mismatches."
                    : $"검사 {checkedFiles}개 중 {matchedFiles}개 일치했습니다. 실패 파일 재시도 또는 불일치 목록을 확인하세요.";
            }
            else if (safeRecovered > 0)
            {
                status = "recovered";
                headline = isEnglish
                    ? $"Auto-recovered {safeRecovered} file(s) & verified"
                    : $"자동 재시도로 {safeRecovered}개 복구 및 검증 완료";
                alertMessage = isEnglish
                    ? $"All {checkedFiles} checked file(s) now match with 0 remaining failures."
                    : $"검사한 {checkedFiles}개 파일이 모두 정상 일치하며 남은 오류가 없습니다.";
            }
            else if (exitCode >= 8 && mismatches.Count == 0)
            {
                status = "failed";
                headline = isEnglish
                    ? $"Backup finished with errors (Exit {exitCode})"
                    : $"백업 오류 감지 (Exit {exitCode})";
                alertMessage = isEnglish
                    ? "Check the run log for unrecovered directory or file copy errors."
                    : "실행 로그에서 미복구 디렉터리 또는 파일 복사 오류를 확인하세요.";
            }
            else
            {
                status = "passed";
                headline = isEnglish
                    ? $"Integrity verified ({matchedFiles}/{checkedFiles} matched)"
                    : $"무결성 검증 통과 ({matchedFiles}/{checkedFiles} 일치)";
                alertMessage = isEnglish
                    ? (wasSampled
                        ? $"Sampled {checkedFiles} prioritized file(s) with 0 mismatches."
                        : $"All {checkedFiles} file(s) verified with 0 mismatches.")
                    : (wasSampled
                        ? $"변경 우선 샘플 {checkedFiles}개 검사 완료, 불일치 0건입니다."
                        : $"전체 {checkedFiles}개 파일 검사 완료, 불일치 0건입니다.");
            }

            return new PostBackupIntegritySummary
            {
                Status = status,
                CheckedFiles = checkedFiles,
                MatchedFiles = matchedFiles,
                SkippedExcludedFiles = skippedFiles,
                SkippedExcludedDirs = skippedDirs,
                PrioritizedCount = prioritized,
                MismatchCount = mismatches.Count,
                RecoveredFiles = safeRecovered,
                RemainingFailedFiles = safeRemaining,
                WasSampled = wasSampled,
                Headline = headline,
                AlertMessage = alertMessage,
                CompletedAtUtc = DateTime.UtcNow.ToString("O"),
                TopMismatches = mismatches.Take(5).ToList()
            };
        }
    }
}
