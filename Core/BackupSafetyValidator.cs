using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [v2.20.0 Safety Engine] BackupSafetyValidator
    /// 1) 원본/대상 경로 루프(자기 포함), 드라이브 루트·시스템 디렉터리 /MIR 덮어쓰기 차단 가드레일
    /// 2) 실제 robocopy.exe /L (Dry-Run) 실행 및 삭제 예정(*EXTRA) 파일·용량 정밀 파서
    /// </summary>
    public static class BackupSafetyValidator
    {
        public sealed class PathValidationResult
        {
            public bool IsValid => BlockingErrors.Count == 0;
            public bool HasWarnings => Warnings.Count > 0;
            public List<string> BlockingErrors { get; } = new();
            public List<string> Warnings { get; } = new();

            public string GetSummaryMessage()
            {
                var lines = new List<string>();
                lines.AddRange(BlockingErrors.Select(e => $"⛔ {e}"));
                lines.AddRange(Warnings.Select(w => $"⚠️ {w}"));
                return string.Join(Environment.NewLine, lines);
            }
        }

        public sealed class DryRunResult
        {
            public bool Succeeded { get; set; }
            public int ExitCode { get; set; }
            public RobocopyExitCodeAnalyzer.ExitCodeAnalysis? ExitAnalysis { get; set; }
            public int DirsToCopy { get; set; }
            public int FilesToCopy { get; set; }
            public int ExtraDirsToDelete { get; set; }
            public int ExtraFilesToDelete { get; set; }
            public int SkippedFiles { get; set; }
            public long EstimatedCopyBytes { get; set; }
            public long EstimatedExtraDeleteBytes { get; set; }
            public TimeSpan Elapsed { get; set; }
            public List<string> SampleCopyPaths { get; } = new();
            public List<string> SampleExtraDeletePaths { get; } = new();
            public List<string> RawLogLines { get; } = new();
            public string ErrorMessage { get; set; } = string.Empty;

            public bool WillDeleteInDestination => ExtraFilesToDelete > 0 || ExtraDirsToDelete > 0;
            public int TotalExtraDeleteCount => ExtraFilesToDelete + ExtraDirsToDelete;
        }

        public sealed class MassDeleteGuardEvaluation
        {
            public bool Blocked { get; set; }
            public int TotalDeletes { get; set; }
            public double DeletePercent { get; set; }
            public string Reason { get; set; } = string.Empty;
        }

        /// <summary>
        /// [v2.27.4] /MIR 사전 검증(/L) 결과에서 비정상 대량 삭제(랜섬웨어·원본 마운트 해제·경로 오지정 등) 여부를 판정합니다.
        /// </summary>
        public static MassDeleteGuardEvaluation EvaluateMassDeleteGuard(
            bool isMirror,
            int extraFilesToDelete,
            int extraDirsToDelete,
            int totalSourceFiles,
            GlobalAutomationPolicy? policy)
        {
            var p = (policy ?? new GlobalAutomationPolicy()).Normalized();
            int totalDeletes = Math.Max(0, extraFilesToDelete) + Math.Max(0, extraDirsToDelete);
            int baseline = Math.Max(0, totalSourceFiles) + Math.Max(0, extraFilesToDelete);
            double deletePercent = baseline > 0
                ? Math.Round((Math.Max(0, extraFilesToDelete) * 100.0) / baseline, 1)
                : 0.0;

            if (!isMirror || !p.EnableMassDeleteGuard || totalDeletes == 0)
            {
                return new MassDeleteGuardEvaluation
                {
                    Blocked = false,
                    TotalDeletes = totalDeletes,
                    DeletePercent = deletePercent
                };
            }

            bool overCount = p.MaxMirrorDeleteCount > 0 && totalDeletes > p.MaxMirrorDeleteCount;
            bool overPercent = baseline >= 5 && deletePercent > p.MaxMirrorDeletePercent;

            if (overCount)
            {
                return new MassDeleteGuardEvaluation
                {
                    Blocked = true,
                    TotalDeletes = totalDeletes,
                    DeletePercent = deletePercent,
                    Reason = $"/MIR 대량 삭제 차단: 삭제 예정 {totalDeletes:N0}건이 허용 한도({p.MaxMirrorDeleteCount:N0}건)를 초과했습니다."
                };
            }

            if (overPercent)
            {
                return new MassDeleteGuardEvaluation
                {
                    Blocked = true,
                    TotalDeletes = totalDeletes,
                    DeletePercent = deletePercent,
                    Reason = $"/MIR 대량 삭제 차단: 삭제 비율 {deletePercent:F1}%가 허용 한도({p.MaxMirrorDeletePercent}%)를 초과했습니다."
                };
            }

            return new MassDeleteGuardEvaluation
            {
                Blocked = false,
                TotalDeletes = totalDeletes,
                DeletePercent = deletePercent
            };
        }

        /// <summary>
        /// 실행 전 원본 및 대상 경로의 안전성을 다단계로 검증합니다.
        /// </summary>
        public static PathValidationResult ValidatePaths(string? sourcePath, string? destinationPath, bool isMirrorMode)
        {
            var result = new PathValidationResult();

            if (string.IsNullOrWhiteSpace(sourcePath))
            {
                result.BlockingErrors.Add("원본(Source) 폴더 경로가 비어 있습니다.");
                return result;
            }

            if (string.IsNullOrWhiteSpace(destinationPath))
            {
                result.BlockingErrors.Add("대상(Destination) 폴더 경로가 비어 있습니다.");
                return result;
            }

            string cleanSrc = sourcePath.Trim().Trim('"');
            string cleanDst = destinationPath.Trim().Trim('"');

            if (cleanSrc.IndexOfAny(new[] { '\r', '\n', '\0' }) >= 0 || cleanDst.IndexOfAny(new[] { '\r', '\n', '\0' }) >= 0)
            {
                result.BlockingErrors.Add("경로에 허용되지 않는 제어 문자(줄바꿈 등)가 포함되어 있습니다.");
                return result;
            }

            bool isSourceUnc = cleanSrc.StartsWith(@"\\", StringComparison.Ordinal);
            if (!isSourceUnc && !Directory.Exists(cleanSrc))
            {
                result.BlockingErrors.Add($"원본 폴더가 실제로 존재하지 않습니다: {cleanSrc}");
            }

            try
            {
                string fullSrc = Path.GetFullPath(cleanSrc).TrimEnd('\\', '/');
                string fullDst = Path.GetFullPath(cleanDst).TrimEnd('\\', '/');

                // 1. 동일 경로 차단
                if (string.Equals(fullSrc, fullDst, StringComparison.OrdinalIgnoreCase))
                {
                    result.BlockingErrors.Add("원본 폴더와 대상 폴더가 동일합니다. 데이터 손상 방지를 위해 차단되었습니다.");
                }

                // 2. 대상이 원본의 하위 폴더인 경우 차단 (무한 재귀 복사 방지)
                if (fullDst.StartsWith(fullSrc + "\\", StringComparison.OrdinalIgnoreCase))
                {
                    result.BlockingErrors.Add("대상 폴더가 원본 폴더의 내부 하위 경로입니다. 무한 복사 루프 위험으로 차단되었습니다.");
                }

                // 3. 원본이 대상의 하위 폴더인 경우 (/MIR 시 원본 자체를 삭제할 치명적 위험!)
                if (fullSrc.StartsWith(fullDst + "\\", StringComparison.OrdinalIgnoreCase))
                {
                    if (isMirrorMode)
                    {
                        result.BlockingErrors.Add("원본 폴더가 대상 폴더의 내부에 있는 상태에서 /MIR 미러링을 실행하면 원본 데이터 자체가 영구 삭제됩니다!");
                    }
                    else
                    {
                        result.Warnings.Add("원본 폴더가 대상 폴더의 하위 경로입니다. 의도한 백업 구조인지 확인하세요.");
                    }
                }

                // 4. 드라이브 루트 또는 OS 시스템 디렉터리에 대한 /MIR 실행 차단
                if (isMirrorMode)
                {
                    if (IsDriveRoot(fullDst))
                    {
                        result.BlockingErrors.Add($"드라이브 루트({fullDst}\\)를 직접 대상으로 /MIR 미러링을 실행하면 드라이브 내 모든 기존 파일이 삭제될 위험이 있어 차단되었습니다. 하위 백업 전용 폴더를 지정하세요.");
                    }
                    else if (IsProtectedSystemDirectory(fullDst))
                    {
                        result.BlockingErrors.Add($"Windows 시스템 중요 디렉터리({fullDst})에는 /MIR 미러링을 실행할 수 없습니다.");
                    }
                }
            }
            catch (Exception ex)
            {
                result.BlockingErrors.Add($"경로 정규화 중 유효하지 않은 형식이 감지되었습니다: {ex.Message}");
            }

            return result;
        }

        /// <summary>
        /// 실제 robocopy.exe ... /L 명령을 실행하여 복사 예정 파일, 삭제 예정(*EXTRA) 파일 및 예상 용량을 시뮬레이션합니다.
        /// </summary>
        public static async Task<DryRunResult> RunDryRunAsync(
            RobocopyCommandBuilder.RobocopyCommandOptions options,
            CancellationToken cancellationToken = default,
            Action<string>? onLineReceived = null,
            int timeoutMs = 0)
        {
            var dryResult = new DryRunResult();
            var sw = Stopwatch.StartNew();
            using var timeoutCts = timeoutMs > 0 ? new CancellationTokenSource(timeoutMs) : null;
            using var linkedCts = timeoutCts != null
                ? CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, timeoutCts.Token)
                : null;
            var effectiveToken = linkedCts?.Token ?? cancellationToken;

            var dryOptions = new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = options.SourcePath,
                DestinationPath = options.DestinationPath,
                IsMir = options.IsMir,
                IsE = options.IsE,
                IsS = options.IsS,
                Threads = options.Threads,
                IsMt16 = options.IsMt16,
                IsZb = false, // Dry-Run에서는 백업 권한 우회 불필요 (속도 및 안정성 확보)
                IsFft = options.IsFft,
                IsXo = options.IsXo,
                IsNp = true,
                IsCopyAll = false,
                IsCopySec = false,
                IsExcludeJunctions = options.IsExcludeJunctions,
                IsExcludeNewer = options.IsExcludeNewer,
                IsExcludeChanged = options.IsExcludeChanged,
                IsExcludeSame = options.IsExcludeSame,
                IsExcludeExtra = options.IsExcludeExtra,
                IsExcludeLonely = options.IsExcludeLonely,
                MinFileSizeMb = options.MinFileSizeMb,
                MaxFileSizeMb = options.MaxFileSizeMb,
                MinFileAgeDays = options.MinFileAgeDays,
                MaxFileAgeDays = options.MaxFileAgeDays,
                RetryCount = 0, // 시뮬레이션은 즉시 결과 반환하도록 재시도 0
                WaitTime = 0,
                ExcludedFiles = options.ExcludedFiles,
                ExcludedDirs = options.ExcludedDirs,
                CustomFlags = options.CustomFlags,
                IsIncludeTimestamps = true,
                IsFullPathNames = true,
                IsBytesLogging = true,
                IsListOnly = true // 핵심: 강제 /L List-Only 모드
            };

            string arguments = RobocopyCommandBuilder.BuildArguments(dryOptions);

            try
            {
                var oemEncoding = RobocopyCommandBuilder.GetSafeOemEncoding();
                var psi = new ProcessStartInfo
                {
                    FileName = "robocopy.exe",
                    Arguments = arguments,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    CreateNoWindow = true,
                    StandardOutputEncoding = oemEncoding,
                    StandardErrorEncoding = oemEncoding
                };

                using var proc = new Process { StartInfo = psi, EnableRaisingEvents = true };
                var outputLines = new List<string>();
                var outputClosed = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                var errorClosed = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                var syncLock = new object();

                proc.OutputDataReceived += (_, e) =>
                {
                    if (e.Data == null)
                    {
                        outputClosed.TrySetResult(true);
                        return;
                    }
                    lock (syncLock)
                    {
                        outputLines.Add(e.Data);
                    }
                    onLineReceived?.Invoke(e.Data);
                };

                proc.ErrorDataReceived += (_, e) =>
                {
                    if (e.Data == null)
                    {
                        errorClosed.TrySetResult(true);
                        return;
                    }
                    lock (syncLock)
                    {
                        outputLines.Add($"[ERROR] {e.Data}");
                    }
                    onLineReceived?.Invoke($"[ERROR] {e.Data}");
                };

                if (!proc.Start())
                {
                    dryResult.Succeeded = false;
                    dryResult.ErrorMessage = "robocopy.exe 프로세스를 시작할 수 없습니다.";
                    return dryResult;
                }

                proc.BeginOutputReadLine();
                proc.BeginErrorReadLine();

                using var reg = effectiveToken.Register(() =>
                {
                    try
                    {
                        if (!proc.HasExited) proc.Kill(true);
                    }
                    catch { }
                });

                await proc.WaitForExitAsync(effectiveToken).ConfigureAwait(false);
                await Task.WhenAll(outputClosed.Task, errorClosed.Task).ConfigureAwait(false);

                dryResult.ExitCode = proc.ExitCode;
                dryResult.ExitAnalysis = RobocopyExitCodeAnalyzer.Analyze(proc.ExitCode, isCancelled: false);
                dryResult.Succeeded = proc.ExitCode >= 0 && proc.ExitCode <= 7;

                lock (syncLock)
                {
                    dryResult.RawLogLines.AddRange(outputLines);
                }

                ParseDryRunLines(dryResult);
            }
            catch (OperationCanceledException)
            {
                bool timedOut = timeoutCts?.IsCancellationRequested == true && !cancellationToken.IsCancellationRequested;
                dryResult.Succeeded = false;
                dryResult.ExitCode = timedOut ? -2 : -1;
                dryResult.ExitAnalysis = RobocopyExitCodeAnalyzer.Analyze(dryResult.ExitCode, isCancelled: !timedOut);
                dryResult.ErrorMessage = timedOut
                    ? $"사전 시뮬레이션(/L) 제한 시간({Math.Max(1, timeoutMs / 1000)}초)을 초과했습니다."
                    : "사용자에 의해 사전 시뮬레이션(/L)이 취소되었습니다.";
            }
            catch (Exception ex)
            {
                dryResult.Succeeded = false;
                dryResult.ExitCode = -99;
                dryResult.ErrorMessage = ex.Message;
            }
            finally
            {
                sw.Stop();
                dryResult.Elapsed = sw.Elapsed;
            }

            return dryResult;
        }

        private static readonly Regex ExtraDirLineRegex = new(@"^(?:\[#\d+\]\s+)?(?:\*EXTRA Dir|\*추가\s*디렉터리)(?:\s|$)", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex ExtraFileLineRegex = new(@"^(?:\[#\d+\]\s+)?(?:\*EXTRA File|\*추가\s*파일|\*EXTRA)(?:\s|$)", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex NewDirLineRegex = new(@"^(?:\[#\d+\]\s+)?(?:New Dir|새\s*디렉터리)(?:\s|$)", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex CopyFileLineRegex = new(@"^(?:\[#\d+\]\s+)?(?:New File|새\s*파일|Newer|최신|Older|이전|Modified|변경됨|Tweaked|조정됨)(?:\s|$)", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        public static void ParseDryRunLines(DryRunResult result)
        {
            int lineExtraFiles = 0;
            int lineExtraDirs = 0;
            int lineCopyFiles = 0;
            int lineCopyDirs = 0;
            long lineCopyBytes = 0;
            long lineExtraBytes = 0;
            bool parsedSummaryFiles = false;
            bool parsedSummaryDirs = false;

            foreach (string raw in result.RawLogLines)
            {
                if (string.IsNullOrWhiteSpace(raw)) continue;
                string line = raw.Trim();

                // Summary table lines take precedence when available
                if (line.StartsWith("Dirs :", StringComparison.OrdinalIgnoreCase) || line.StartsWith("Dirs:") ||
                    line.StartsWith("디렉터리 :") || line.StartsWith("디렉터리:"))
                {
                    var cols = ExtractSummaryNumbers(line);
                    if (cols.Count >= 6)
                    {
                        result.DirsToCopy = cols[1];
                        result.ExtraDirsToDelete = cols[5];
                        parsedSummaryDirs = true;
                    }
                    continue;
                }

                if (line.StartsWith("Files :", StringComparison.OrdinalIgnoreCase) || line.StartsWith("Files:") ||
                    line.StartsWith("파일 :") || line.StartsWith("파일:"))
                {
                    var cols = ExtractSummaryNumbers(line);
                    if (cols.Count >= 6)
                    {
                        result.FilesToCopy = cols[1];
                        result.SkippedFiles = cols[2];
                        result.ExtraFilesToDelete = cols[5];
                        parsedSummaryFiles = true;
                    }
                    continue;
                }

                if (line.StartsWith("Bytes :", StringComparison.OrdinalIgnoreCase) || line.StartsWith("Bytes:") ||
                    line.StartsWith("바이트 :") || line.StartsWith("바이트:"))
                {
                    var byteTokens = ExtractSummaryByteTokens(line);
                    if (byteTokens.Count >= 6)
                    {
                        if (TryParseRobocopySizeToken(byteTokens[1], out long bCopy)) lineCopyBytes = bCopy;
                        if (TryParseRobocopySizeToken(byteTokens[5], out long bExtra)) lineExtraBytes = bExtra;
                    }
                    continue;
                }

                if (ExtraDirLineRegex.IsMatch(line))
                {
                    lineExtraDirs++;
                    if (result.SampleExtraDeletePaths.Count < 30)
                        result.SampleExtraDeletePaths.Add($"[DIR] {ExtractTrailingPath(line)}");
                }
                else if (ExtraFileLineRegex.IsMatch(line))
                {
                    lineExtraFiles++;
                    if (TryExtractInlineBytes(line, out long eb)) lineExtraBytes += eb;
                    if (result.SampleExtraDeletePaths.Count < 30)
                        result.SampleExtraDeletePaths.Add($"[FILE] {ExtractTrailingPath(line)}");
                }
                else if (NewDirLineRegex.IsMatch(line))
                {
                    lineCopyDirs++;
                }
                else if (CopyFileLineRegex.IsMatch(line))
                {
                    lineCopyFiles++;
                    if (TryExtractInlineBytes(line, out long cb)) lineCopyBytes += cb;
                    if (result.SampleCopyPaths.Count < 20)
                        result.SampleCopyPaths.Add(ExtractTrailingPath(line));
                }
            }

            if (!parsedSummaryFiles)
            {
                result.FilesToCopy = lineCopyFiles;
                result.ExtraFilesToDelete = lineExtraFiles;
            }
            if (!parsedSummaryDirs)
            {
                result.DirsToCopy = lineCopyDirs;
                result.ExtraDirsToDelete = lineExtraDirs;
            }

            result.EstimatedCopyBytes = lineCopyBytes;
            result.EstimatedExtraDeleteBytes = lineExtraBytes;
        }

        public static bool IsDriveRootOrSystemFolder(string? path)
        {
            if (string.IsNullOrWhiteSpace(path)) return false;
            try
            {
                string clean = path.Trim().Trim('"');
                string fullPath = Path.GetFullPath(clean).TrimEnd('\\', '/');
                return IsDriveRoot(fullPath) || IsProtectedSystemDirectory(fullPath);
            }
            catch
            {
                return false;
            }
        }

        private static bool IsDriveRoot(string fullPath)
        {
            string normalized = fullPath.TrimEnd('\\', '/');
            return normalized.Length == 2 && char.IsLetter(normalized[0]) && normalized[1] == ':';
        }

        private static bool IsProtectedSystemDirectory(string fullPath)
        {
            string norm = fullPath.TrimEnd('\\', '/');
            string[] protectedRoots =
            {
                Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                Environment.GetFolderPath(Environment.SpecialFolder.System),
                @"C:\Users"
            };

            foreach (string sys in protectedRoots)
            {
                if (!string.IsNullOrWhiteSpace(sys) &&
                    string.Equals(norm, sys.TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            return false;
        }

        private static List<int> ExtractSummaryNumbers(string line)
        {
            var result = new List<int>();
            int idx = line.IndexOf(':');
            if (idx < 0) return result;
            string right = line.Substring(idx + 1).Trim();
            foreach (string token in right.Split(new[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries))
            {
                string clean = token.Replace(",", string.Empty);
                if (int.TryParse(clean, NumberStyles.Integer, CultureInfo.InvariantCulture, out int val))
                {
                    result.Add(val);
                }
            }
            return result;
        }

        private static List<string> ExtractSummaryByteTokens(string line)
        {
            var tokens = new List<string>();
            int idx = line.IndexOf(':');
            if (idx < 0) return tokens;
            string right = line.Substring(idx + 1).Trim();
            var matches = Regex.Matches(right, @"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*(?:[kmgtbKMGTB]{1,2})?");
            foreach (Match m in matches)
            {
                tokens.Add(m.Value.Trim());
            }
            return tokens;
        }

        private static bool TryParseRobocopySizeToken(string token, out long bytes)
        {
            bytes = 0;
            string clean = (token ?? string.Empty).Replace(",", string.Empty).Trim();
            var m = Regex.Match(clean, @"^(\d+(?:\.\d+)?)\s*([kmgtbKMGTB]{0,2})$");
            if (!m.Success) return false;
            if (!double.TryParse(m.Groups[1].Value, NumberStyles.Any, CultureInfo.InvariantCulture, out double val))
                return false;

            string unit = m.Groups[2].Value.ToLowerInvariant();
            bytes = unit switch
            {
                "k" or "kb" => (long)(val * 1024),
                "m" or "mb" => (long)(val * 1024 * 1024),
                "g" or "gb" => (long)(val * 1024 * 1024 * 1024),
                "t" or "tb" => (long)(val * 1024L * 1024 * 1024 * 1024),
                _ => (long)val
            };
            return true;
        }

        private static bool TryExtractInlineBytes(string line, out long bytes)
        {
            bytes = 0;
            var m = Regex.Match(line, @"(?:^|\s)(\d{1,3}(?:,\d{3})+|\d{1,15})\s+(?:[a-zA-Z]:\\|\\\\|[^\s]+)");
            if (m.Success)
            {
                string clean = m.Groups[1].Value.Replace(",", string.Empty);
                if (long.TryParse(clean, NumberStyles.Integer, CultureInfo.InvariantCulture, out long b))
                {
                    bytes = b;
                    return true;
                }
            }
            return false;
        }

        private static string ExtractTrailingPath(string line)
        {
            int pathIdx = line.IndexOf(":\\", StringComparison.Ordinal);
            if (pathIdx > 0) return line.Substring(pathIdx - 1).Trim();
            int uncIdx = line.IndexOf(@"\\", StringComparison.Ordinal);
            if (uncIdx >= 0) return line.Substring(uncIdx).Trim();
            string[] parts = line.Split(new[] { '\t', ' ' }, StringSplitOptions.RemoveEmptyEntries);
            return parts.Length > 0 ? parts[^1] : line.Trim();
        }
    }
}
