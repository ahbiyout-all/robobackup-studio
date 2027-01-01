using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    public sealed class TargetedRetryCommand
    {
        public string RelativePath { get; set; } = string.Empty;
        public string Arguments { get; set; } = string.Empty;
    }

    public sealed class FailedFileRetryResult
    {
        public int RoundsExecuted { get; set; }
        public int AttemptedFiles { get; set; }
        public int RecoveredFiles { get; set; }
        public List<string> StillFailedFiles { get; set; } = new List<string>();
        public string SummaryMessage { get; set; } = string.Empty;
    }

    /// <summary>
    /// [v2.26.0] 백업 실패/해시 불일치 파일 대상 안전·제한적 자동 재시도 엔진.
    /// 경로 이탈(..), 제어문자, 소스 루트 외부 경로 및 NTFS ReparsePoint를 엄격히 차단합니다.
    /// </summary>
    public static class FailedFileRetryService
    {
        public static List<TargetedRetryCommand> BuildTargetedRetryCommands(
            string sourceRoot,
            string destinationRoot,
            IEnumerable<string>? failedPathsOrRelatives,
            int retryCount = 1,
            int waitSeconds = 2,
            bool useFft = true)
        {
            var commands = new List<TargetedRetryCommand>();
            if (string.IsNullOrWhiteSpace(sourceRoot) || string.IsNullOrWhiteSpace(destinationRoot) || failedPathsOrRelatives == null)
                return commands;

            string normSrc;
            string normSrcBase;
            try
            {
                string fullSrc = Path.GetFullPath(sourceRoot);
                normSrcBase = EnsureTrailingSeparatorForDriveRoot(fullSrc);
                normSrc = fullSrc.TrimEnd('\\', '/');
            }
            catch
            {
                return commands;
            }

            int safeRetry = Math.Clamp(retryCount, 0, 5);
            int safeWait = Math.Clamp(waitSeconds, 0, 30);
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (var raw in failedPathsOrRelatives)
            {
                if (string.IsNullOrWhiteSpace(raw)) continue;
                string cleaned = raw.Trim().Trim('"');
                if (cleaned.IndexOfAny(new[] { '\r', '\n', '\0' }) >= 0) continue;

                string rel;
                try
                {
                    if (Path.IsPathRooted(cleaned))
                    {
                        string fullCandidate = Path.GetFullPath(cleaned);
                        if (!fullCandidate.StartsWith(normSrc + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) &&
                            !string.Equals(fullCandidate, normSrc, StringComparison.OrdinalIgnoreCase) &&
                            !string.Equals(fullCandidate, normSrcBase, StringComparison.OrdinalIgnoreCase))
                        {
                            continue; // Outside source root -> skip safely
                        }
                        rel = Path.GetRelativePath(normSrcBase, fullCandidate);
                    }
                    else
                    {
                        rel = cleaned.TrimStart('\\', '/');
                    }
                }
                catch
                {
                    continue;
                }

                if (string.IsNullOrWhiteSpace(rel) || rel == "." || rel.StartsWith("..") || rel.Contains("..\\") || rel.Contains("../"))
                    continue;

                if (!seen.Add(rel)) continue;

                string? relDir = Path.GetDirectoryName(rel);
                string fileName = Path.GetFileName(rel);
                if (string.IsNullOrWhiteSpace(fileName)) continue;

                string srcDir = string.IsNullOrWhiteSpace(relDir) ? sourceRoot : Path.Combine(sourceRoot, relDir);
                string dstDir = string.IsNullOrWhiteSpace(relDir) ? destinationRoot : Path.Combine(destinationRoot, relDir);
                string safeFileToken = fileName.Replace("\"", "");
                string fftFlag = useFft ? " /FFT" : "";
                string args = $"{RobocopyCommandBuilder.FormatRobocopyPath(srcDir)} {RobocopyCommandBuilder.FormatRobocopyPath(dstDir)} \"{safeFileToken}\" /R:{safeRetry} /W:{safeWait} /NP{fftFlag}";

                commands.Add(new TargetedRetryCommand
                {
                    RelativePath = rel,
                    Arguments = args
                });
            }

            return commands;
        }

        public static Task<FailedFileRetryResult> ExecuteBoundedRetryAsync(
            string sourceRoot,
            string destinationRoot,
            IEnumerable<string> initialFailedPaths,
            int maxRounds = 1,
            CancellationToken cancellationToken = default,
            string? excludedFiles = null,
            string? excludedDirs = null)
        {
            return Task.Run(
                () => ExecuteBoundedRetry(sourceRoot, destinationRoot, initialFailedPaths, maxRounds, cancellationToken, excludedFiles, excludedDirs),
                cancellationToken);
        }

        public static FailedFileRetryResult ExecuteBoundedRetry(
            string sourceRoot,
            string destinationRoot,
            IEnumerable<string> initialFailedPaths,
            int maxRounds = 1,
            CancellationToken cancellationToken = default,
            string? excludedFiles = null,
            string? excludedDirs = null)
        {
            var result = new FailedFileRetryResult();
            int safeRounds = Math.Clamp(maxRounds, 0, 2);
            if (safeRounds == 0)
            {
                result.SummaryMessage = "자동 재시도가 비활성화되어 있습니다 (MaxRounds=0).";
                return result;
            }

            var filteredPaths = (initialFailedPaths ?? Enumerable.Empty<string>())
                .Where(p => !ShouldSkipExcluded(sourceRoot, p, excludedFiles, excludedDirs))
                .ToList();

            var pending = BuildTargetedRetryCommands(sourceRoot, destinationRoot, filteredPaths);
            if (pending.Count == 0)
            {
                result.SummaryMessage = "자동 재시도할 안전한 실패 파일 경로가 없습니다.";
                return result;
            }

            result.AttemptedFiles = pending.Count;

            var permanentFailures = new List<string>();
            for (int round = 1; round <= safeRounds && pending.Count > 0; round++)
            {
                cancellationToken.ThrowIfCancellationRequested();
                result.RoundsExecuted = round;
                var nextPending = new List<TargetedRetryCommand>();

                foreach (var cmd in pending)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    string srcFile = Path.Combine(sourceRoot, cmd.RelativePath);
                    string dstFile = Path.Combine(destinationRoot, cmd.RelativePath);

                    if (BackupIntegrityService.IsExcludedByPatterns(cmd.RelativePath, excludedFiles, excludedDirs))
                        continue;

                    // Skip missing or reparse point/symlink files immediately without repeating further rounds
                    try
                    {
                        if (!File.Exists(srcFile) || (File.GetAttributes(srcFile) & FileAttributes.ReparsePoint) != 0)
                        {
                            permanentFailures.Add(cmd.RelativePath);
                            continue;
                        }
                    }
                    catch
                    {
                        permanentFailures.Add(cmd.RelativePath);
                        continue;
                    }

                    int code = RunSingleRobocopyRetry(cmd.Arguments);
                    bool ok = code >= 0 && code <= 7 && File.Exists(srcFile) && File.Exists(dstFile);
                    if (ok)
                    {
                        try
                        {
                            ok = string.Equals(
                                BackupIntegrityService.ComputeFileSha256(srcFile),
                                BackupIntegrityService.ComputeFileSha256(dstFile),
                                StringComparison.OrdinalIgnoreCase);
                        }
                        catch
                        {
                            ok = false;
                        }
                    }

                    if (ok)
                        result.RecoveredFiles++;
                    else
                        nextPending.Add(cmd);
                }

                pending = nextPending;
            }

            result.StillFailedFiles = permanentFailures
                .Concat(pending.Select(p => p.RelativePath))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
            result.SummaryMessage = result.StillFailedFiles.Count == 0
                ? $"자동 재시도 복구 완료 ({result.RoundsExecuted}회 · 복구 {result.RecoveredFiles}/{result.AttemptedFiles}건)"
                : $"자동 재시도 부분 완료 ({result.RoundsExecuted}회 · 복구 {result.RecoveredFiles}/{result.AttemptedFiles}건 · 미복구 {result.StillFailedFiles.Count}건)";
            return result;
        }

        private static bool ShouldSkipExcluded(string sourceRoot, string rawPath, string? excludedFiles, string? excludedDirs)
        {
            if (string.IsNullOrWhiteSpace(excludedFiles) && string.IsNullOrWhiteSpace(excludedDirs)) return false;
            if (string.IsNullOrWhiteSpace(rawPath)) return false;
            try
            {
                string cleaned = rawPath.Trim().Trim('"');
                string rel;
                if (Path.IsPathRooted(cleaned) && !string.IsNullOrWhiteSpace(sourceRoot))
                {
                    string fullSrc = Path.GetFullPath(sourceRoot);
                    string normSrcBase = EnsureTrailingSeparatorForDriveRoot(fullSrc);
                    string normSrc = fullSrc.TrimEnd('\\', '/');
                    string full = Path.GetFullPath(cleaned);
                    if (!full.StartsWith(normSrc + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                        return false;
                    rel = Path.GetRelativePath(normSrcBase, full);
                }
                else
                {
                    rel = cleaned.TrimStart('\\', '/');
                }
                return BackupIntegrityService.IsExcludedByPatterns(rel, excludedFiles, excludedDirs);
            }
            catch
            {
                return false;
            }
        }

        private static string EnsureTrailingSeparatorForDriveRoot(string fullPath)
        {
            string trimmed = fullPath.TrimEnd('\\', '/');
            if (trimmed.Length == 2 && char.IsLetter(trimmed[0]) && trimmed[1] == ':')
            {
                return trimmed + Path.DirectorySeparatorChar;
            }
            return trimmed;
        }

        private static int RunSingleRobocopyRetry(string arguments)
        {
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "robocopy.exe",
                    Arguments = arguments,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                using var proc = Process.Start(psi);
                if (proc == null) return 16;

                var outTask = Task.Run(() => proc.StandardOutput.ReadToEnd());
                var errTask = Task.Run(() => proc.StandardError.ReadToEnd());
                if (!proc.WaitForExit(60_000))
                {
                    try { proc.Kill(entireProcessTree: true); } catch { }
                    return 16;
                }
                _ = outTask.GetAwaiter().GetResult();
                _ = errTask.GetAwaiter().GetResult();
                return proc.ExitCode;
            }
            catch
            {
                return 16;
            }
        }
    }
}
