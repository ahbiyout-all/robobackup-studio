using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [v2.20.0 Safety Engine] RobocopyCommandBuilder
    /// 경로 트레일링 백슬래시(\" 이스케이프) 결함, /XF·/XD 공백·특수문자 누락, /MT 중복 출력,
    /// /RH 형식 검증, 배치 스크립트(.bat) 메타문자 인젝션 및 평문 비밀번호 노출을 원천 차단하는 중앙 명령어 빌더입니다.
    /// </summary>
    public static class RobocopyCommandBuilder
    {
        private static readonly Regex RunHoursRegex = new(@"^\d{4}-\d{4}$", RegexOptions.Compiled);
        private static readonly char[] ControlChars = { '\r', '\n', '\0' };

        public sealed class RobocopyCommandOptions
        {
            public string SourcePath { get; init; } = string.Empty;
            public string DestinationPath { get; init; } = string.Empty;
            public bool IsMir { get; init; }
            public bool IsE { get; init; }
            public bool IsS { get; init; }
            public int Threads { get; init; } = 16;
            public bool IsMt16 { get; init; } = true;
            public bool IsZb { get; init; }
            public bool IsFft { get; init; }
            public bool IsXo { get; init; }
            public bool IsNp { get; init; }
            public bool IsCopyAll { get; init; }
            public bool IsCopySec { get; init; }
            public bool IsSecFix { get; init; }
            public bool IsTimFix { get; init; }
            public bool IsNoOffload { get; init; }
            public int Ipg { get; init; }
            public bool IsExcludeJunctions { get; init; }
            public bool IsCopySymlink { get; init; }
            public bool IsCopyJunction { get; init; }
            public bool IsExcludeNewer { get; init; }
            public bool IsExcludeChanged { get; init; }
            public bool IsExcludeSame { get; init; }
            public bool IsExcludeExtra { get; init; }
            public bool IsExcludeLonely { get; init; }
            public long MinFileSizeMb { get; init; }
            public long MaxFileSizeMb { get; init; }
            public int MinFileAgeDays { get; init; }
            public int MaxFileAgeDays { get; init; }
            public int MonitorCount { get; init; }
            public int MonitorMinutes { get; init; }
            public string RunHoursWindow { get; init; } = string.Empty;
            public bool IsPerFileTimeCheck { get; init; }
            public bool IsFatNames { get; init; }
            public bool IsIncludeTimestamps { get; init; }
            public bool IsFullPathNames { get; init; }
            public bool IsBytesLogging { get; init; }
            public int RetryCount { get; init; } = 2;
            public int WaitTime { get; init; } = 5;
            public string ExcludedFiles { get; init; } = string.Empty;
            public string ExcludedDirs { get; init; } = string.Empty;
            public string CustomFlags { get; init; } = string.Empty;
            public bool IsListOnly { get; init; }
            public bool IsTee { get; init; }
        }

        /// <summary>
        /// Windows CLI / Robocopy 파서의 \" 이스케이프 오류를 방지하며 경로를 안전하게 인용합니다.
        /// - 드라이브 루트(예: C:\) -> "C:\\"
        /// - 일반 폴더 / UNC 경로 끝 백슬래시 제거 -> "D:\My Folder"
        /// - 내부 큰따옴표/제어문자 제거
        /// </summary>
        public static string FormatRobocopyPath(string? path, string defaultFallback = "")
        {
            if (string.IsNullOrWhiteSpace(path))
            {
                return string.IsNullOrEmpty(defaultFallback) ? "\"\"" : $"\"{SanitizePathToken(defaultFallback)}\"";
            }

            string clean = SanitizePathToken(path);
            if (clean.StartsWith("\"") && clean.EndsWith("\"") && clean.Length >= 2)
            {
                clean = clean.Substring(1, clean.Length - 2).Trim();
            }

            // 내부 잔여 큰따옴표 제거 (인수 경계 이탈 방지)
            clean = clean.Replace("\"", string.Empty);

            if (clean.EndsWith("\\") || clean.EndsWith("/"))
            {
                if (clean.Length == 3 && char.IsLetter(clean[0]) && clean[1] == ':')
                {
                    return $"\"{clean[0]}:\\\\\"";
                }
                clean = clean.TrimEnd('\\', '/');
            }

            // 드라이브 문자만 입력된 경우 ("C:" -> "C:")
            return $"\"{clean}\"";
        }

        /// <summary>
        /// /XF 또는 /XD 패턴 토큰을 안전하게 정규화 및 인용합니다.
        /// </summary>
        public static string FormatFilterToken(string token, bool isDirectory)
        {
            string clean = SanitizePathToken(token).Replace("\"", string.Empty);
            if (isDirectory)
            {
                // 드라이브 루트 외의 디렉터리 끝 백슬래시 제거 (\" 이스케이프 파괴 방지)
                if (!(clean.Length == 3 && char.IsLetter(clean[0]) && clean[1] == ':' && (clean[2] == '\\' || clean[2] == '/')))
                {
                    clean = clean.TrimEnd('\\', '/');
                }
                else
                {
                    return $"\"{clean[0]}:\\\\\"";
                }
            }

            if (string.IsNullOrEmpty(clean))
                return string.Empty;

            bool needsQuotes = clean.Any(c => char.IsWhiteSpace(c) || c == '&' || c == '|' || c == '^' || c == '<' || c == '>' || c == '(' || c == ')' || c == '%');
            return needsQuotes ? $"\"{clean}\"" : clean;
        }

        /// <summary>
        /// CustomFlags 문자열에 따옴표 밖의 /MIR 또는 /PURGE(또는 -MIR/-PURGE) 스위치가 포함되어 있는지 검사합니다.
        /// /XF·/XD 인자 내부 문자열 오탐을 방지합니다.
        /// </summary>
        public static bool ContainsMirrorOrPurgeFlag(string? customFlags)
        {
            if (string.IsNullOrWhiteSpace(customFlags))
                return false;

            string withoutQuoted = Regex.Replace(customFlags, "\"[^\"]*\"", " ");
            return Regex.IsMatch(withoutQuoted, @"(?:^|\s)[/-](?:MIR|PURGE)(?=\s|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        }

        /// <summary>
        /// 정규화된 전체 Robocopy 명령줄(선행 "robocopy " 포함)을 생성합니다.
        /// /MT 중복 출력 결함을 제거하고, /L(Dry-Run) 모드를 일관되게 지원합니다.
        /// </summary>
        public static string BuildFullCommand(RobocopyCommandOptions options, string? overrideSourcePath = null)
        {
            string effectiveSource = string.IsNullOrWhiteSpace(overrideSourcePath) ? options.SourcePath : overrideSourcePath;
            return $"robocopy {BuildArguments(options, effectiveSource)}";
        }

        /// <summary>
        /// robocopy.exe ProcessStartInfo.Arguments에 직접 전달할 안전한 인수 문자열을 조립합니다.
        /// </summary>
        public static string BuildArguments(RobocopyCommandOptions options, string? overrideSourcePath = null, string? overrideDestinationPath = null)
        {
            var sb = new StringBuilder();
            string srcPath = string.IsNullOrWhiteSpace(overrideSourcePath) ? options.SourcePath : overrideSourcePath;
            string dstPath = string.IsNullOrWhiteSpace(overrideDestinationPath) ? options.DestinationPath : overrideDestinationPath;

            sb.Append(FormatRobocopyPath(srcPath, @"C:\SourcePath"));
            sb.Append(' ');
            sb.Append(FormatRobocopyPath(dstPath, @"D:\BackupPath"));

            if (options.IsMir) sb.Append(" /MIR");
            else if (options.IsE) sb.Append(" /E");
            else if (options.IsS) sb.Append(" /S");

            // [Fix v2.20.0] /MT 플래그 중복 출력 차단: Threads 우선, 1 이하일 때만 IsMt16 폴백
            int effectiveThreads = options.Threads > 1
                ? Math.Clamp(options.Threads, 1, 128)
                : (options.IsMt16 ? 16 : 0);

            if (effectiveThreads > 1)
            {
                sb.Append($" /MT:{effectiveThreads}");
            }

            if (options.IsZb) sb.Append(" /ZB");
            if (options.IsFft) sb.Append(" /FFT");
            if (options.IsXo) sb.Append(" /XO");
            if (options.IsNp) sb.Append(" /NP");

            if (options.IsCopyAll) sb.Append(" /COPYALL");
            else if (options.IsCopySec) sb.Append(" /SEC");
            if (options.IsSecFix) sb.Append(" /SECFIX");
            if (options.IsTimFix) sb.Append(" /TIMFIX");
            if (options.IsNoOffload) sb.Append(" /NOOFFLOAD");

            if (options.Ipg > 0) sb.Append($" /IPG:{options.Ipg}");

            if (options.IsExcludeJunctions) sb.Append(" /XJ");
            if (options.IsCopySymlink) sb.Append(" /SL");
            if (options.IsCopyJunction) sb.Append(" /SJ");

            if (options.IsExcludeNewer) sb.Append(" /XN");
            if (options.IsExcludeChanged) sb.Append(" /XC");
            // [Fix v2.27.10] /XU 스위치는 Windows robocopy.exe에 존재하지 않음(ExitCode 16 유발). 동일 파일은 기본으로 건너뜀.
            if (options.IsExcludeExtra) sb.Append(" /XX");
            if (options.IsExcludeLonely) sb.Append(" /XL");

            if (options.MinFileSizeMb > 0) sb.Append($" /MIN:{options.MinFileSizeMb * 1024L * 1024L}");
            if (options.MaxFileSizeMb > 0) sb.Append($" /MAX:{options.MaxFileSizeMb * 1024L * 1024L}");
            if (options.MinFileAgeDays > 0) sb.Append($" /MINAGE:{options.MinFileAgeDays}");
            if (options.MaxFileAgeDays > 0) sb.Append($" /MAXAGE:{options.MaxFileAgeDays}");

            if (options.MonitorCount > 0) sb.Append($" /MON:{options.MonitorCount}");
            if (options.MonitorMinutes > 0) sb.Append($" /MOT:{options.MonitorMinutes}");

            if (!string.IsNullOrWhiteSpace(options.RunHoursWindow))
            {
                string rh = SanitizePathToken(options.RunHoursWindow);
                if (RunHoursRegex.IsMatch(rh))
                {
                    sb.Append($" /RH:{rh}");
                }
            }
            if (options.IsPerFileTimeCheck) sb.Append(" /PF");

            if (options.IsFatNames) sb.Append(" /FAT");
            if (options.IsIncludeTimestamps) sb.Append(" /TS");
            if (options.IsFullPathNames) sb.Append(" /FP");
            if (options.IsBytesLogging) sb.Append(" /BYTES");

            if (options.RetryCount >= 0) sb.Append($" /R:{options.RetryCount}");
            if (options.WaitTime >= 0) sb.Append($" /W:{options.WaitTime}");

            if (!string.IsNullOrWhiteSpace(options.ExcludedFiles))
            {
                var files = SplitPatterns(options.ExcludedFiles)
                    .Select(f => FormatFilterToken(f, isDirectory: false))
                    .Where(f => !string.IsNullOrEmpty(f))
                    .ToList();
                if (files.Count > 0)
                {
                    sb.Append(" /XF ").Append(string.Join(" ", files));
                }
            }

            if (!string.IsNullOrWhiteSpace(options.ExcludedDirs))
            {
                var dirs = SplitPatterns(options.ExcludedDirs)
                    .Select(d => FormatFilterToken(d, isDirectory: true))
                    .Where(d => !string.IsNullOrEmpty(d))
                    .ToList();
                if (dirs.Count > 0)
                {
                    sb.Append(" /XD ").Append(string.Join(" ", dirs));
                }
            }

            if (options.IsTee)
            {
                sb.Append(" /TEE");
            }

            if (!string.IsNullOrWhiteSpace(options.CustomFlags))
            {
                string safeCustom = options.CustomFlags
                    .Replace("\r", string.Empty)
                    .Replace("\n", string.Empty)
                    .Replace("\0", string.Empty)
                    .Trim();
                if (!string.IsNullOrEmpty(safeCustom))
                {
                    sb.Append(' ').Append(safeCustom);
                }
            }

            if (options.IsListOnly)
            {
                sb.Append(" /L");
            }

            return sb.ToString();
        }

        /// <summary>
        /// Windows CMD 배치 파일(.bat)의 echo 문 또는 리터럴 출력 시 메타문자(&, |, <, >, ^, %) 인젝션을 차단합니다.
        /// </summary>
        public static string EscapeBatchEchoText(string? input)
        {
            if (string.IsNullOrEmpty(input)) return string.Empty;
            string cleaned = SanitizePathToken(input);
            return cleaned
                .Replace("^", "^^")
                .Replace("%", "%%")
                .Replace("&", "^&")
                .Replace("|", "^|")
                .Replace("<", "^<")
                .Replace(">", "^>")
                .Replace("(", "^(")
                .Replace(")", "^)");
        }

        /// <summary>
        /// 배치 파일 내 set "VAR=VALUE" 또는 명령 인자 내부의 % 변수 확장(및 지연 확장 활성 시 ! 확장)을 차단합니다.
        /// </summary>
        public static string EscapeBatchCommandLine(string? commandLine, bool escapeDelayedExpansion = false)
        {
            if (string.IsNullOrEmpty(commandLine)) return string.Empty;
            // 배치 파일에서는 리터럴 % 문자가 환경 변수로 오인식되므로 %%로 이스케이프
            string escaped = commandLine.Replace("\r", "").Replace("\n", "").Replace("%", "%%");
            if (escapeDelayedExpansion)
            {
                // setlocal enabledelayedexpansion 환경에서 경로/패턴의 ! 손실 및 변수 확장 차단
                escaped = escaped.Replace("!", "^!");
            }
            return escaped;
        }

        /// <summary>
        /// PowerShell 단일 따옴표('...') 리터럴 내부의 작은따옴표 및 제어문자를 안전하게 이스케이프합니다.
        /// </summary>
        public static string EscapePowerShellSingleQuoted(string? value)
        {
            if (string.IsNullOrEmpty(value)) return string.Empty;
            return value.Replace("\r", "").Replace("\n", "").Replace("\0", "").Replace("'", "''");
        }

        /// <summary>
        /// 시스템 현재 OEM 코드페이지 인코딩을 안전하게 조회합니다 (영문/한글/다국어 Windows 공용).
        /// </summary>
        public static Encoding GetSafeOemEncoding()
        {
            try
            {
                Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
                int oemCodePage = CultureInfo.CurrentCulture.TextInfo.OEMCodePage;
                if (oemCodePage > 0)
                {
                    return Encoding.GetEncoding(oemCodePage);
                }
            }
            catch { }

            try
            {
                return Encoding.GetEncoding(949);
            }
            catch
            {
                return Encoding.UTF8;
            }
        }

        /// <summary>
        /// [v2.27.4] 쉼표/세미콜론 목록 및 따옴표 포함 공백 구분(/XF, /XD 기본 프로필 형식) 패턴을 안전하게 분리합니다.
        /// </summary>
        public static List<string> SplitFilterPatterns(string? raw)
        {
            var result = new List<string>();
            if (string.IsNullOrWhiteSpace(raw)) return result;

            bool hasDelimiter = raw.IndexOf(',') >= 0 || raw.IndexOf(';') >= 0;
            if (hasDelimiter)
            {
                foreach (var part in raw.Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    var trimmed = part.Trim().Trim('"');
                    if (!string.IsNullOrEmpty(trimmed)) result.Add(trimmed);
                }
                return result;
            }

            var current = new StringBuilder();
            bool inQuotes = false;
            foreach (char ch in raw)
            {
                if (ch == '"')
                {
                    inQuotes = !inQuotes;
                    continue;
                }
                if (char.IsWhiteSpace(ch) && !inQuotes)
                {
                    var token = current.ToString().Trim();
                    if (!string.IsNullOrEmpty(token)) result.Add(token);
                    current.Clear();
                }
                else
                {
                    current.Append(ch);
                }
            }
            var tail = current.ToString().Trim();
            if (!string.IsNullOrEmpty(tail)) result.Add(tail);
            return result;
        }

        /// <summary>
        /// [v2.27.4] 프로필 JSON 저장 시 43개 전체 Robocopy 옵션을 무손실 직렬화/역직렬화합니다.
        /// </summary>
        public static string SerializeOptions(RobocopyCommandOptions options)
        {
            if (options == null) return string.Empty;
            return JsonSerializer.Serialize(options);
        }

        public static RobocopyCommandOptions? DeserializeOptions(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return null;
            try
            {
                return JsonSerializer.Deserialize<RobocopyCommandOptions>(json);
            }
            catch
            {
                return null;
            }
        }

        private static IEnumerable<string> SplitPatterns(string raw)
        {
            return SplitFilterPatterns(raw);
        }

        private static string SanitizePathToken(string? input)
        {
            if (string.IsNullOrEmpty(input)) return string.Empty;
            string s = input.Trim();
            foreach (char c in ControlChars)
            {
                s = s.Replace(c.ToString(), string.Empty);
            }
            return s;
        }
    }
}
