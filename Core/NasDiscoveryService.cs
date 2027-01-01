using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// 로컬 네트워크상의 NAS(SMB/445, WS-Discovery, 매핑 드라이브, 활성 세션)를 탐지하고
    /// Win32 NetShareEnum으로 정확한 공유 폴더(\\Host\Share) 목록을 조회하는 순수 C# 엔진 (v2.20.8)
    /// </summary>
    public static class NasDiscoveryService
    {
        private const uint STYPE_DISKTREE = 0x00000000;
        private const uint STYPE_MASK = 0x0FFFFFFF;
        private const uint MAX_PREFERRED_LENGTH = 0xFFFFFFFF;
        private const int NERR_Success = 0;
        private const int ERROR_MORE_DATA = 234;
        private const int ERROR_ACCESS_DENIED = 5;
        private const int ERROR_LOGON_FAILURE = 1326;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct SHARE_INFO_1
        {
            [MarshalAs(UnmanagedType.LPWStr)]
            public string shi1_netname;
            public uint shi1_type;
            [MarshalAs(UnmanagedType.LPWStr)]
            public string shi1_remark;
        }

        [DllImport("netapi32.dll", CharSet = CharSet.Unicode)]
        private static extern int NetShareEnum(
            string servername,
            int level,
            out IntPtr bufptr,
            uint prefmaxlen,
            out int entriesread,
            out int totalentries,
            ref int resume_handle);

        [DllImport("netapi32.dll")]
        private static extern int NetApiBufferFree(IntPtr Buffer);

        [DllImport("mpr.dll", CharSet = CharSet.Unicode)]
        private static extern int WNetGetConnection(
            string localName,
            StringBuilder remoteName,
            ref int length);

        public class DiscoveredNasHost
        {
            public string IpAddress { get; set; } = "";
            public string HostName { get; set; } = "";
            public string DiscoverySource { get; set; } = "";
            public long ResponseMs { get; set; }
            public bool IsPort445Open { get; set; }
            public bool AuthRequiredForShares { get; set; }
            public List<DiscoveredNasShare> Shares { get; set; } = new();

            public string PrimaryAddress => !string.IsNullOrWhiteSpace(IpAddress) ? IpAddress : HostName;
            public string DisplayLabel =>
                !string.IsNullOrWhiteSpace(HostName) && !string.Equals(HostName, IpAddress, StringComparison.OrdinalIgnoreCase)
                    ? $"{HostName} ({IpAddress})"
                    : PrimaryAddress;

            public string ShareSummaryText =>
                Shares.Count > 0 ? $"공유 폴더 {Shares.Count}개 확인" :
                AuthRequiredForShares ? "공유 목록 조회 시 인증 필요" :
                "공유 폴더 조회 가능";
        }

        public class DiscoveredNasShare
        {
            public string ServerHost { get; set; } = "";
            public string ShareName { get; set; } = "";
            public string FullUncPath { get; set; } = "";
            public string Remark { get; set; } = "";
            public string SourceBadge { get; set; } = "";

            public string DisplayText =>
                string.IsNullOrWhiteSpace(Remark)
                    ? $"{FullUncPath}  [{SourceBadge}]"
                    : $"{FullUncPath}  ({Remark})  [{SourceBadge}]";
        }

        public class NasHostScanResult
        {
            public List<DiscoveredNasHost> Hosts { get; set; } = new();
            public List<DiscoveredNasShare> Shares { get; set; } = new();
            public int ScannedIpCount { get; set; }
            public string DiagnosticSummary { get; set; } = "";
        }

        public class NasShareEnumResult
        {
            public bool Success { get; set; }
            public bool AuthRequired { get; set; }
            public List<DiscoveredNasShare> Shares { get; set; } = new();
            public string Message { get; set; } = "";
        }

        /// <summary>
        /// 로컬 PC의 네트워크 드라이브, 활성 SMB 세션, WS-Discovery, ARP + TCP 445 서브넷 스캔을 통합해 NAS 장비와 공유 폴더를 탐색합니다.
        /// </summary>
        public static async Task<NasHostScanResult> DiscoverLanNasAsync(
            string? username = null,
            string? password = null,
            CancellationToken cancellationToken = default)
        {
            var hostMap = new ConcurrentDictionary<string, DiscoveredNasHost>(StringComparer.OrdinalIgnoreCase);
            var shareMap = new ConcurrentDictionary<string, DiscoveredNasShare>(StringComparer.OrdinalIgnoreCase);

            // 1. 매핑된 네트워크 드라이브 즉시 수집 (Z:\ -> \\NAS\Share)
            await Task.Run(() => CollectMappedNetworkDrives(hostMap, shareMap), cancellationToken);

            // 2. 활성 net use 세션 및 cmdkey 저장 목록 수집
            await Task.Run(() =>
            {
                CollectNetUseSessions(hostMap, shareMap);
                CollectCmdkeyTargets(hostMap);
            }, cancellationToken);

            // 3. 로컬 활성 IPv4 인터페이스/서브넷 및 현재 PC IP 파악
            var (localIps, subnetPrefixes) = GetLocalSubnets();

            // 4. WS-Discovery (UDP 3702) + ARP 테이블 병렬 수집
            var wsTask = ProbeWsDiscoveryAsync(localIps, cancellationToken);
            var arpTask = Task.Run(CollectArpIps, cancellationToken);
            await Task.WhenAll(wsTask, arpTask);

            var wsDiscoveredIps = wsTask.Result;
            var arpIps = arpTask.Result;

            // 스캔 대상 후보 IP 집합 구성 (ARP IP + 로컬 /24 서브넷 .1~.254)
            var candidateIps = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (string ip in wsDiscoveredIps)
            {
                if (!localIps.Contains(ip)) candidateIps.Add(ip);
            }
            foreach (string ip in arpIps)
            {
                if (!localIps.Contains(ip)) candidateIps.Add(ip);
            }
            foreach (string prefix in subnetPrefixes.Take(3))
            {
                for (int octet = 1; octet <= 254; octet++)
                {
                    string ip = $"{prefix}.{octet}";
                    if (!localIps.Contains(ip))
                        candidateIps.Add(ip);
                }
            }

            // 5. SMB 포트(TCP 445) 병렬 프로브
            using var gate = new SemaphoreSlim(64);
            var probeTasks = candidateIps.Select(async ip =>
            {
                await gate.WaitAsync(cancellationToken);
                try
                {
                    var sw = Stopwatch.StartNew();
                    bool open = await ProbeTcpPortAsync(ip, 445, 320, cancellationToken);
                    sw.Stop();
                    if (open)
                    {
                        string src = wsDiscoveredIps.Contains(ip) ? "WS-Discovery + SMB(445)" : "LAN SMB(445) 탐지";
                        var host = hostMap.AddOrUpdate(
                            ip,
                            _ => new DiscoveredNasHost
                            {
                                IpAddress = ip,
                                DiscoverySource = src,
                                ResponseMs = Math.Max(1, sw.ElapsedMilliseconds),
                                IsPort445Open = true
                            },
                            (_, existing) =>
                            {
                                existing.IsPort445Open = true;
                                existing.ResponseMs = Math.Max(1, sw.ElapsedMilliseconds);
                                if (string.IsNullOrEmpty(existing.DiscoverySource))
                                    existing.DiscoverySource = src;
                                else if (!existing.DiscoverySource.Contains("SMB"))
                                    existing.DiscoverySource = $"{existing.DiscoverySource} + SMB(445)";
                                return existing;
                            });
                    }
                }
                finally
                {
                    gate.Release();
                }
            }).ToList();

            await Task.WhenAll(probeTasks);

            // 6. 이미 등록된 호스트명(예: SYNOLOGY-NAS)이 IP 없이 들어있다면 DNS로 IP 보완
            foreach (var kv in hostMap.ToArray())
            {
                if (string.IsNullOrWhiteSpace(kv.Value.IpAddress) && !string.IsNullOrWhiteSpace(kv.Value.HostName))
                {
                    try
                    {
                        var addrs = await ResolveHostIpv4Async(kv.Value.HostName, 500);
                        if (!string.IsNullOrEmpty(addrs))
                        {
                            if (hostMap.TryGetValue(addrs, out var sameIpHost))
                            {
                                sameIpHost.HostName = kv.Value.HostName;
                                sameIpHost.DiscoverySource = $"{kv.Value.DiscoverySource} + {sameIpHost.DiscoverySource}".Trim(' ', '+');
                                foreach (var sh in kv.Value.Shares)
                                    AddUniqueShare(sameIpHost.Shares, sh);
                                hostMap.TryRemove(kv.Key, out _);
                            }
                            else
                            {
                                kv.Value.IpAddress = addrs;
                            }
                        }
                    }
                    catch { }
                }
            }

            // 7. 탐지된 호스트의 호스트명 역조회 & 공유 폴더 자동 1차 조회
            var discoveredList = hostMap.Values.ToList();
            using var enrichGate = new SemaphoreSlim(8);
            var enrichTasks = discoveredList.Select(async host =>
            {
                await enrichGate.WaitAsync(cancellationToken);
                try
                {
                    if (string.IsNullOrWhiteSpace(host.HostName) && !string.IsNullOrWhiteSpace(host.IpAddress))
                    {
                        host.HostName = await ReverseResolveHostNameAsync(host.IpAddress, 450);
                    }

                    string targetAddr = host.PrimaryAddress;
                    if (!string.IsNullOrWhiteSpace(targetAddr))
                    {
                        var shareRes = await EnumerateSharesAsync(targetAddr, username, password, cancellationToken);
                        if (shareRes.Success)
                        {
                            foreach (var sh in shareRes.Shares)
                            {
                                AddUniqueShare(host.Shares, sh);
                                shareMap.TryAdd(sh.FullUncPath, sh);
                            }
                        }
                        else if (shareRes.AuthRequired)
                        {
                            host.AuthRequiredForShares = true;
                        }
                    }
                }
                finally
                {
                    enrichGate.Release();
                }
            }).ToList();

            await Task.WhenAll(enrichTasks);

            // 정렬: 공유폴더 확인된 호스트 -> 매핑/세션 -> WS-Discovery -> IP 순
            var orderedHosts = hostMap.Values
                .OrderByDescending(h => h.Shares.Count > 0)
                .ThenByDescending(h => h.DiscoverySource.Contains("매핑") || h.DiscoverySource.Contains("세션") || h.DiscoverySource.Contains("cmdkey"))
                .ThenByDescending(h => h.IsPort445Open)
                .ThenBy(h => h.PrimaryAddress, StringComparer.OrdinalIgnoreCase)
                .ToList();

            var orderedShares = shareMap.Values
                .OrderBy(s => s.FullUncPath, StringComparer.OrdinalIgnoreCase)
                .ToList();

            string summary = orderedHosts.Count == 0
                ? $"로컬 네트워크({candidateIps.Count}개 IP) 스캔 완료 — 활성 SMB(445) NAS 장비가 감지되지 않았습니다."
                : $"탐지 완료: NAS 후보 {orderedHosts.Count}대, 확인된 공유 폴더 {orderedShares.Count}개 (스캔 IP {candidateIps.Count}개)";

            return new NasHostScanResult
            {
                Hosts = orderedHosts,
                Shares = orderedShares,
                ScannedIpCount = candidateIps.Count,
                DiagnosticSummary = summary
            };
        }

        /// <summary>
        /// 특정 NAS 호스트/IP의 공유 폴더 목록을 Win32 NetShareEnum(필요 시 IPC$ 인증 후 재조회 + net view 폴백)으로 정확히 조회합니다.
        /// </summary>
        public static async Task<NasShareEnumResult> EnumerateSharesAsync(
            string hostOrIp,
            string? username = null,
            string? password = null,
            CancellationToken cancellationToken = default)
        {
            string cleanHost = (hostOrIp ?? "").Trim().TrimStart('\\').Split('\\')[0];
            if (string.IsNullOrWhiteSpace(cleanHost))
            {
                return new NasShareEnumResult
                {
                    Success = false,
                    Message = "조회할 NAS IP 주소 또는 호스트명을 입력해 주세요."
                };
            }

            return await Task.Run(() =>
            {
                var (code, shares) = CallWin32NetShareEnum(cleanHost);

                // 게스트 공유 목록 조회 차단(Access Denied / Logon Failure)이고 계정 정보가 있다면 IPC$ 인증 후 재시도
                if ((code == ERROR_ACCESS_DENIED || code == ERROR_LOGON_FAILURE || (code != NERR_Success && shares.Count == 0)) &&
                    !string.IsNullOrWhiteSpace(username))
                {
                    TryAuthenticateIpcShare(cleanHost, username.Trim(), password ?? string.Empty);
                    (code, shares) = CallWin32NetShareEnum(cleanHost);
                }

                if ((code == NERR_Success || code == ERROR_MORE_DATA) && shares.Count > 0)
                {
                    return new NasShareEnumResult
                    {
                        Success = true,
                        Shares = shares,
                        Message = $"[{cleanHost}] 공유 폴더 {shares.Count}개를 확인했습니다."
                    };
                }

                // 보조 폴백: net view \\host 실행 파싱
                var netViewShares = TryNetViewFallback(cleanHost);
                if (netViewShares.Count > 0)
                {
                    return new NasShareEnumResult
                    {
                        Success = true,
                        Shares = netViewShares,
                        Message = $"[{cleanHost}] 공유 폴더 {netViewShares.Count}개를 확인했습니다. (net view)"
                    };
                }

                if (code == ERROR_ACCESS_DENIED || code == ERROR_LOGON_FAILURE)
                {
                    return new NasShareEnumResult
                    {
                        Success = false,
                        AuthRequired = true,
                        Message = $"[{cleanHost}] 공유 폴더 목록을 보려면 NAS 접속 아이디와 비밀번호 인증이 필요합니다. (Code {code})"
                    };
                }

                if (code == NERR_Success || code == ERROR_MORE_DATA)
                {
                    return new NasShareEnumResult
                    {
                        Success = true,
                        Shares = shares,
                        Message = $"[{cleanHost}] 연결은 확인되었으나 공개된 공유 폴더가 없습니다."
                    };
                }

                return new NasShareEnumResult
                {
                    Success = false,
                    AuthRequired = code == 5 || code == 1326,
                    Message = $"[{cleanHost}] 공유 폴더 조회 실패 (Win32 Code {code}). 방화벽/SMB 상태나 계정 정보를 확인해 주세요."
                };
            }, cancellationToken);
        }

        private static (int Code, List<DiscoveredNasShare> Shares) CallWin32NetShareEnum(string cleanHost)
        {
            var results = new List<DiscoveredNasShare>();
            IntPtr bufPtr = IntPtr.Zero;
            int resumeHandle = 0;

            try
            {
                int ret = NetShareEnum(
                    $@"\\{cleanHost}",
                    1,
                    out bufPtr,
                    MAX_PREFERRED_LENGTH,
                    out int entriesRead,
                    out _,
                    ref resumeHandle);

                if (ret != NERR_Success && ret != ERROR_MORE_DATA)
                {
                    return (ret, results);
                }

                int structSize = Marshal.SizeOf<SHARE_INFO_1>();
                for (int i = 0; i < entriesRead; i++)
                {
                    IntPtr itemPtr = IntPtr.Add(bufPtr, i * structSize);
                    var info = Marshal.PtrToStructure<SHARE_INFO_1>(itemPtr);
                    uint baseType = info.shi1_type & STYPE_MASK;
                    string name = (info.shi1_netname ?? "").Trim();

                    if (baseType == STYPE_DISKTREE &&
                        !string.IsNullOrWhiteSpace(name) &&
                        !name.EndsWith("$", StringComparison.Ordinal))
                    {
                        results.Add(new DiscoveredNasShare
                        {
                            ServerHost = cleanHost,
                            ShareName = name,
                            FullUncPath = $@"\\{cleanHost}\{name}",
                            Remark = (info.shi1_remark ?? "").Trim(),
                            SourceBadge = "공유 폴더"
                        });
                    }
                }

                return (ret, results);
            }
            catch
            {
                return (-1, results);
            }
            finally
            {
                if (bufPtr != IntPtr.Zero)
                {
                    NetApiBufferFree(bufPtr);
                }
            }
        }

        private static void TryAuthenticateIpcShare(string cleanHost, string username, string password)
        {
            string ipcTarget = $@"\\{cleanHost}\IPC$";

            int RunNetUseConnect()
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "net.exe",
                    CreateNoWindow = true,
                    UseShellExecute = false
                };
                psi.ArgumentList.Add("use");
                psi.ArgumentList.Add(ipcTarget);
                psi.ArgumentList.Add(password);
                psi.ArgumentList.Add($"/user:{username}");
                psi.ArgumentList.Add("/persistent:no");

                using var p = Process.Start(psi);
                if (p == null) return -1;
                if (!p.WaitForExit(7000))
                {
                    try { p.Kill(entireProcessTree: true); } catch { }
                    return -1;
                }
                return p.ExitCode;
            }

            try
            {
                int exitCode = RunNetUseConnect();
                if (exitCode != 0)
                {
                    var delPsi = new ProcessStartInfo
                    {
                        FileName = "net.exe",
                        CreateNoWindow = true,
                        UseShellExecute = false
                    };
                    delPsi.ArgumentList.Add("use");
                    delPsi.ArgumentList.Add(ipcTarget);
                    delPsi.ArgumentList.Add("/delete");
                    delPsi.ArgumentList.Add("/y");
                    using var dp = Process.Start(delPsi);
                    if (dp != null && !dp.WaitForExit(3000))
                    {
                        try { dp.Kill(entireProcessTree: true); } catch { }
                    }

                    RunNetUseConnect();
                }
            }
            catch { }
        }

        private static List<DiscoveredNasShare> TryNetViewFallback(string cleanHost)
        {
            var list = new List<DiscoveredNasShare>();
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "net.exe",
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    StandardOutputEncoding = RobocopyCommandBuilder.GetSafeOemEncoding()
                };
                psi.ArgumentList.Add("view");
                psi.ArgumentList.Add($@"\\{cleanHost}");

                using var p = Process.Start(psi);
                if (p == null) return list;
                var outTask = Task.Run(() => p.StandardOutput.ReadToEnd());
                if (!p.WaitForExit(5000))
                {
                    try { p.Kill(); } catch { }
                    return list;
                }
                string output = outTask.GetAwaiter().GetResult();

                if (p.ExitCode != 0 || string.IsNullOrWhiteSpace(output))
                    return list;

                bool pastSeparator = false;
                foreach (string rawLine in output.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    string line = rawLine.TrimEnd();
                    if (line.StartsWith("---"))
                    {
                        pastSeparator = true;
                        continue;
                    }
                    if (!pastSeparator) continue;
                    if (line.StartsWith("명령을 잘 실행") || line.StartsWith("The command completed")) break;

                    // 형식: "<공유명>   Disk / 디스크   <설명>"
                    var match = Regex.Match(line, @"^(.+?)\s{2,}(?:Disk|디스크)\b(.*)$", RegexOptions.IgnoreCase);
                    if (match.Success)
                    {
                        string shareName = match.Groups[1].Value.Trim();
                        string remark = match.Groups[2].Value.Trim();
                        if (!string.IsNullOrEmpty(shareName) && !shareName.EndsWith("$", StringComparison.Ordinal))
                        {
                            list.Add(new DiscoveredNasShare
                            {
                                ServerHost = cleanHost,
                                ShareName = shareName,
                                FullUncPath = $@"\\{cleanHost}\{shareName}",
                                Remark = remark,
                                SourceBadge = "SMB 공유"
                            });
                        }
                    }
                }
            }
            catch { }

            return list;
        }

        private static void CollectMappedNetworkDrives(
            ConcurrentDictionary<string, DiscoveredNasHost> hostMap,
            ConcurrentDictionary<string, DiscoveredNasShare> shareMap)
        {
            try
            {
                foreach (var drive in DriveInfo.GetDrives())
                {
                    if (drive.DriveType != DriveType.Network) continue;
                    string localName = drive.Name.TrimEnd('\\');
                    var sb = new StringBuilder(512);
                    int len = sb.Capacity;
                    if (WNetGetConnection(localName, sb, ref len) == 0)
                    {
                        string unc = sb.ToString().Trim();
                        if (unc.StartsWith(@"\\"))
                        {
                            var parts = unc.TrimStart('\\').Split(new[] { '\\' }, StringSplitOptions.RemoveEmptyEntries);
                            if (parts.Length >= 2)
                            {
                                string server = parts[0];
                                string shareName = parts[1];
                                string rootUnc = $@"\\{server}\{shareName}";
                                string resolvedIp = TryQuickResolveIp(server);
                                string key = !string.IsNullOrEmpty(resolvedIp) ? resolvedIp : server;

                                var host = hostMap.GetOrAdd(key, _ => new DiscoveredNasHost
                                {
                                    IpAddress = resolvedIp,
                                    HostName = string.Equals(server, resolvedIp, StringComparison.OrdinalIgnoreCase) ? "" : server,
                                    DiscoverySource = $"네트워크 드라이브 ({localName})",
                                    IsPort445Open = true
                                });

                                var share = new DiscoveredNasShare
                                {
                                    ServerHost = server,
                                    ShareName = shareName,
                                    FullUncPath = rootUnc,
                                    Remark = $"{localName} 드라이브 연결됨",
                                    SourceBadge = $"드라이브 {localName}"
                                };
                                AddUniqueShare(host.Shares, share);
                                shareMap.TryAdd(rootUnc, share);
                            }
                        }
                    }
                }
            }
            catch { }
        }

        private static void CollectNetUseSessions(
            ConcurrentDictionary<string, DiscoveredNasHost> hostMap,
            ConcurrentDictionary<string, DiscoveredNasShare> shareMap)
        {
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "net.exe",
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    StandardOutputEncoding = RobocopyCommandBuilder.GetSafeOemEncoding()
                };
                psi.ArgumentList.Add("use");

                using var proc = Process.Start(psi);
                if (proc == null) return;
                var outTask = Task.Run(() => proc.StandardOutput.ReadToEnd());
                if (!proc.WaitForExit(3500))
                {
                    try { proc.Kill(); } catch { }
                    return;
                }
                string output = outTask.GetAwaiter().GetResult();

                foreach (Match m in Regex.Matches(output, @"\\\\([^\s\\]+)\\([^\s\\]+)"))
                {
                    string server = m.Groups[1].Value.Trim();
                    string shareName = m.Groups[2].Value.Trim();
                    if (string.IsNullOrWhiteSpace(server) || shareName.Equals("IPC$", StringComparison.OrdinalIgnoreCase))
                        continue;

                    string unc = $@"\\{server}\{shareName}";
                    string resolvedIp = TryQuickResolveIp(server);
                    string key = !string.IsNullOrEmpty(resolvedIp) ? resolvedIp : server;

                    var host = hostMap.GetOrAdd(key, _ => new DiscoveredNasHost
                    {
                        IpAddress = resolvedIp,
                        HostName = string.Equals(server, resolvedIp, StringComparison.OrdinalIgnoreCase) ? "" : server,
                        DiscoverySource = "활성 SMB 세션 (net use)",
                        IsPort445Open = true
                    });

                    if (!shareName.EndsWith("$", StringComparison.Ordinal))
                    {
                        var share = new DiscoveredNasShare
                        {
                            ServerHost = server,
                            ShareName = shareName,
                            FullUncPath = unc,
                            Remark = "현재 SMB 연결 활성",
                            SourceBadge = "활성 세션"
                        };
                        AddUniqueShare(host.Shares, share);
                        shareMap.TryAdd(unc, share);
                    }
                }
            }
            catch { }
        }

        private static void CollectCmdkeyTargets(ConcurrentDictionary<string, DiscoveredNasHost> hostMap)
        {
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "cmdkey.exe",
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    StandardOutputEncoding = RobocopyCommandBuilder.GetSafeOemEncoding()
                };
                psi.ArgumentList.Add("/list");

                using var proc = Process.Start(psi);
                if (proc == null) return;
                var outTask = Task.Run(() => proc.StandardOutput.ReadToEnd());
                if (!proc.WaitForExit(3500))
                {
                    try { proc.Kill(); } catch { }
                    return;
                }
                string output = outTask.GetAwaiter().GetResult();

                foreach (string rawLine in output.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                {
                    string line = rawLine.Trim();
                    if (line.StartsWith("대상:") || line.StartsWith("Target:", StringComparison.OrdinalIgnoreCase))
                    {
                        int idx = line.IndexOf(':');
                        if (idx < 0) continue;
                        string rawTarget = line[(idx + 1)..].Trim();
                        string server = rawTarget.Replace("Domain:target=", "").Replace("LegacyGeneric:target=", "").Trim().TrimStart('\\').Split('\\')[0];
                        if (string.IsNullOrWhiteSpace(server) ||
                            server.Contains("MicrosoftAccount", StringComparison.OrdinalIgnoreCase) ||
                            server.Contains("WindowsLive", StringComparison.OrdinalIgnoreCase) ||
                            server.Contains("virtualapp", StringComparison.OrdinalIgnoreCase) ||
                            server.Contains("SSO_", StringComparison.OrdinalIgnoreCase))
                            continue;

                        bool isIpAddress = IPAddress.TryParse(server, out _);
                        string resolvedIp = isIpAddress ? server : TryQuickResolveIp(server);
                        string key = !string.IsNullOrEmpty(resolvedIp) ? resolvedIp : server;

                        hostMap.GetOrAdd(key, _key => new DiscoveredNasHost
                        {
                            IpAddress = resolvedIp,
                            HostName = isIpAddress ? "" : server,
                            DiscoverySource = "Windows 자격 증명 (cmdkey)"
                        });
                    }
                }
            }
            catch { }
        }

        private static (HashSet<string> LocalIps, List<string> SubnetPrefixes) GetLocalSubnets()
        {
            var localIps = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var prioritized = new List<(int Score, string Prefix)>();

            try
            {
                foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback ||
                        ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel)
                        continue;

                    string nameDesc = $"{ni.Name} {ni.Description}".ToLowerInvariant();
                    bool isVirtual = nameDesc.Contains("vethernet") || nameDesc.Contains("wsl") ||
                                     nameDesc.Contains("hyper-v") || nameDesc.Contains("virtualbox") ||
                                     nameDesc.Contains("vmware") || nameDesc.Contains("docker") ||
                                     nameDesc.Contains("virtual");

                    var props = ni.GetIPProperties();
                    bool hasGateway = props.GatewayAddresses.Any(g =>
                        g.Address.AddressFamily == AddressFamily.InterNetwork &&
                        !IPAddress.Any.Equals(g.Address));

                    foreach (var ua in props.UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                        string ip = ua.Address.ToString();
                        if (ip.StartsWith("169.254.") || ip == "127.0.0.1") continue;
                        localIps.Add(ip);

                        var octets = ip.Split('.');
                        if (octets.Length == 4)
                        {
                            string prefix = $"{octets[0]}.{octets[1]}.{octets[2]}";
                            bool isPrivate = octets[0] == "192" || octets[0] == "10" || octets[0] == "172";
                            int score = (hasGateway ? 100 : 0) + (isPrivate ? 20 : 0) + (isVirtual ? -50 : 10);
                            prioritized.Add((score, prefix));
                        }
                    }
                }
            }
            catch { }

            var prefixes = prioritized
                .GroupBy(x => x.Prefix, StringComparer.OrdinalIgnoreCase)
                .Select(g => (Prefix: g.Key, BestScore: g.Max(x => x.Score)))
                .OrderByDescending(x => x.BestScore)
                .Select(x => x.Prefix)
                .ToList();

            return (localIps, prefixes);
        }

        private static HashSet<string> CollectArpIps()
        {
            var ips = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "arp.exe",
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardOutput = true
                };
                psi.ArgumentList.Add("-a");

                using var proc = Process.Start(psi);
                if (proc == null) return ips;
                var outTask = Task.Run(() => proc.StandardOutput.ReadToEnd());
                if (!proc.WaitForExit(3000))
                {
                    try { proc.Kill(); } catch { }
                    return ips;
                }
                string output = outTask.GetAwaiter().GetResult();

                foreach (Match m in Regex.Matches(output, @"\b((?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3})\b"))
                {
                    string ip = m.Groups[1].Value;
                    if (!ip.EndsWith(".255") && !ip.EndsWith(".0"))
                        ips.Add(ip);
                }
            }
            catch { }
            return ips;
        }

        private static async Task<HashSet<string>> ProbeWsDiscoveryAsync(HashSet<string> localIps, CancellationToken ct)
        {
            var found = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                string msgId = $"urn:uuid:{Guid.NewGuid()}";
                string soap =
                    "<?xml version=\"1.0\" encoding=\"utf-8\"?>" +
                    "<soap:Envelope xmlns:soap=\"http://www.w3.org/2003/05/soap-envelope\" " +
                    "xmlns:wsa=\"http://schemas.xmlsoap.org/ws/2004/08/addressing\" " +
                    "xmlns:wsd=\"http://schemas.xmlsoap.org/ws/2005/04/discovery\">" +
                    "<soap:Header>" +
                    "<wsa:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</wsa:To>" +
                    "<wsa:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</wsa:Action>" +
                    $"<wsa:MessageID>{msgId}</wsa:MessageID>" +
                    "</soap:Header>" +
                    "<soap:Body><wsd:Probe/></soap:Body></soap:Envelope>";

                byte[] payload = Encoding.UTF8.GetBytes(soap);
                using var udp = new UdpClient(AddressFamily.InterNetwork);
                udp.Client.ReceiveTimeout = 900;
                udp.EnableBroadcast = true;

                var multicastEp = new IPEndPoint(IPAddress.Parse("239.255.255.250"), 3702);
                await udp.SendAsync(payload, payload.Length, multicastEp);

                var deadline = DateTime.UtcNow.AddMilliseconds(900);
                while (DateTime.UtcNow < deadline && !ct.IsCancellationRequested)
                {
                    int remainingMs = (int)(deadline - DateTime.UtcNow).TotalMilliseconds;
                    if (remainingMs <= 0) break;

                    using var rxCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    rxCts.CancelAfter(remainingMs);
                    UdpReceiveResult res;
                    try
                    {
                        res = await udp.ReceiveAsync(rxCts.Token);
                    }
                    catch (OperationCanceledException)
                    {
                        break;
                    }
                    string senderIp = res.RemoteEndPoint.Address.ToString();
                    if (!localIps.Contains(senderIp))
                        found.Add(senderIp);
                }
            }
            catch { }

            return found;
        }

        private static async Task<bool> ProbeTcpPortAsync(string ip, int port, int timeoutMs, CancellationToken ct)
        {
            try
            {
                using var client = new TcpClient(AddressFamily.InterNetwork);
                using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeoutCts.CancelAfter(timeoutMs);
                await client.ConnectAsync(ip, port, timeoutCts.Token);
                return client.Connected;
            }
            catch
            {
                return false;
            }
        }

        private static async Task<string> ReverseResolveHostNameAsync(string ip, int timeoutMs)
        {
            try
            {
                var task = Dns.GetHostEntryAsync(ip);
                var completed = await Task.WhenAny(task, Task.Delay(timeoutMs));
                if (completed == task)
                {
                    var entry = await task;
                    string host = (entry.HostName ?? "").Split('.')[0].Trim();
                    return string.Equals(host, ip, StringComparison.OrdinalIgnoreCase) ? "" : host;
                }
            }
            catch { }
            return "";
        }

        private static async Task<string> ResolveHostIpv4Async(string hostName, int timeoutMs)
        {
            try
            {
                var task = Dns.GetHostAddressesAsync(hostName);
                var completed = await Task.WhenAny(task, Task.Delay(timeoutMs));
                if (completed == task)
                {
                    var addrs = await task;
                    var v4 = addrs.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork);
                    return v4?.ToString() ?? "";
                }
            }
            catch { }
            return "";
        }

        private static string TryQuickResolveIp(string server)
        {
            if (IPAddress.TryParse(server, out _)) return server;
            try
            {
                var addrs = Dns.GetHostAddresses(server);
                var v4 = addrs.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork);
                return v4?.ToString() ?? "";
            }
            catch
            {
                return "";
            }
        }

        public static bool TryParseUncRoot(
            string? inputPath,
            out string serverHost,
            out string shareName,
            out string normalizedShareRoot)
        {
            serverHost = string.Empty;
            shareName = string.Empty;
            normalizedShareRoot = string.Empty;

            if (string.IsNullOrWhiteSpace(inputPath))
                return false;

            string clean = inputPath.Trim().Trim('"').Replace('/', '\\');
            if (!clean.StartsWith(@"\\", StringComparison.Ordinal))
                return false;

            string[] parts = clean.TrimStart('\\').Split('\\', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2)
                return false;

            serverHost = parts[0].Trim();
            shareName = parts[1].Trim();
            if (string.IsNullOrWhiteSpace(serverHost) || string.IsNullOrWhiteSpace(shareName))
                return false;

            normalizedShareRoot = $@"\\{serverHost}\{shareName}";
            return true;
        }

        private static void AddUniqueShare(List<DiscoveredNasShare> list, DiscoveredNasShare item)
        {
            if (!list.Any(x => string.Equals(x.FullUncPath, item.FullUncPath, StringComparison.OrdinalIgnoreCase)))
                list.Add(item);
        }
    }
}
