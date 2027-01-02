using System;
using System.IO;
using System.Text;
using System.Text.Json;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [v2.27.4] GUI(Tab 3/4)와 헤드리스 CLI가 공유하는 단일 전역 자동화 · 복구 · 대량삭제 가드 · GFS 보존 정책 모델.
    /// </summary>
    public sealed class GlobalAutomationPolicy
    {
        // Task Scheduler & Headless CLI defaults
        public bool UseHeadlessCliDefault { get; set; } = true;
        public bool CliRunQueue { get; set; }
        public bool CliCreateSnapshot { get; set; }
        public bool CliVerifyHash { get; set; } = true;
        public bool CliAutoPrune { get; set; }
        public bool CliDryRun { get; set; }

        // Post-backup verification & bounded automatic retry defaults
        public bool AutoVerifyHashAfterBackup { get; set; } = true;
        public int VerifySampleCount { get; set; } = 50;
        public bool AutoRetryFailedFilesAfterBackup { get; set; } = true;
        public int MaxAutoRetryRounds { get; set; } = 1;

        // [v2.27.4] /MIR Mass-Delete / Ransomware Safety Guard
        public bool EnableMassDeleteGuard { get; set; } = true;
        public int MaxMirrorDeletePercent { get; set; } = 20;
        public int MaxMirrorDeleteCount { get; set; } = 500;

        // Shared GFS Snapshot Retention Policy
        public int RetentionMinKeepLatest { get; set; } = 2;
        public int RetentionKeepDaily { get; set; } = 7;
        public int RetentionKeepWeekly { get; set; } = 4;
        public int RetentionKeepMonthly { get; set; } = 6;
        public int RetentionMaxSnapshots { get; set; }
        public int RetentionMaxAgeDays { get; set; }
        public int RetentionMaxTotalSizeMb { get; set; }

        // [v2.28.0] Progressive Disclosure UI Mode (false = Simple Mode default, true = Expert Mode)
        public bool PreferExpertMode { get; set; }

        // [v2.28.3] System Tray & Background Notification preferences
        public bool IsMinimizeToTrayEnabled { get; set; } = true;
        public bool IsTrayNotificationEnabled { get; set; } = true;
        public bool IsBackupTriggerNotifyEnabled { get; set; } = true;
        public bool IsBackupCompleteNotifyEnabled { get; set; } = true;
        public bool IsScheduledBackupNotifyEnabled { get; set; } = true;

        public string UpdatedAtUtc { get; set; } = DateTime.UtcNow.ToString("O");

        public GlobalAutomationPolicy Normalized()
        {
            return new GlobalAutomationPolicy
            {
                UseHeadlessCliDefault = UseHeadlessCliDefault,
                CliRunQueue = CliRunQueue,
                CliCreateSnapshot = CliCreateSnapshot,
                CliVerifyHash = CliVerifyHash,
                CliAutoPrune = CliAutoPrune,
                CliDryRun = CliDryRun,
                AutoVerifyHashAfterBackup = AutoVerifyHashAfterBackup,
                VerifySampleCount = Math.Clamp(VerifySampleCount, 0, 5000),
                AutoRetryFailedFilesAfterBackup = AutoRetryFailedFilesAfterBackup,
                MaxAutoRetryRounds = Math.Clamp(MaxAutoRetryRounds, 0, 2),
                EnableMassDeleteGuard = EnableMassDeleteGuard,
                MaxMirrorDeletePercent = Math.Clamp(MaxMirrorDeletePercent, 1, 100),
                MaxMirrorDeleteCount = Math.Clamp(MaxMirrorDeleteCount, 0, 1_000_000),
                RetentionMinKeepLatest = Math.Clamp(RetentionMinKeepLatest, 1, 50),
                RetentionKeepDaily = Math.Clamp(RetentionKeepDaily, 0, 365),
                RetentionKeepWeekly = Math.Clamp(RetentionKeepWeekly, 0, 104),
                RetentionKeepMonthly = Math.Clamp(RetentionKeepMonthly, 0, 120),
                RetentionMaxSnapshots = Math.Clamp(RetentionMaxSnapshots, 0, 1000),
                RetentionMaxAgeDays = Math.Clamp(RetentionMaxAgeDays, 0, 3650),
                RetentionMaxTotalSizeMb = Math.Clamp(RetentionMaxTotalSizeMb, 0, 10_000_000),
                PreferExpertMode = PreferExpertMode,
                IsMinimizeToTrayEnabled = IsMinimizeToTrayEnabled,
                IsTrayNotificationEnabled = IsTrayNotificationEnabled,
                IsBackupTriggerNotifyEnabled = IsBackupTriggerNotifyEnabled,
                IsBackupCompleteNotifyEnabled = IsBackupCompleteNotifyEnabled,
                IsScheduledBackupNotifyEnabled = IsScheduledBackupNotifyEnabled,
                UpdatedAtUtc = string.IsNullOrWhiteSpace(UpdatedAtUtc) ? DateTime.UtcNow.ToString("O") : UpdatedAtUtc
            };
        }

        public RetentionPolicyConfig ToRetentionPolicyConfig()
        {
            var n = Normalized();
            return new RetentionPolicyConfig
            {
                MinKeepLatest = n.RetentionMinKeepLatest,
                KeepDaily = n.RetentionKeepDaily,
                KeepWeekly = n.RetentionKeepWeekly,
                KeepMonthly = n.RetentionKeepMonthly,
                MaxSnapshots = n.RetentionMaxSnapshots,
                MaxAgeDays = n.RetentionMaxAgeDays,
                MaxTotalSizeMb = n.RetentionMaxTotalSizeMb
            };
        }
    }

    /// <summary>
    /// [v2.26.0] 전역 자동화 정책 원자적 JSON 저장소 (%LOCALAPPDATA%\RoboBackupStudio\automation_policy_v1.json).
    /// </summary>
    public static class GlobalAutomationPolicyService
    {
        private static readonly object _ioLock = new object();

        public static string DefaultPolicyFilePath =>
            Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "RoboBackupStudio",
                "automation_policy_v1.json");

        public static GlobalAutomationPolicy Load(string? filePath = null)
        {
            lock (_ioLock)
            {
                string target = string.IsNullOrWhiteSpace(filePath) ? DefaultPolicyFilePath : filePath;
                if (!File.Exists(target))
                    return new GlobalAutomationPolicy();

                try
                {
                    string json = File.ReadAllText(target, Encoding.UTF8);
                    var loaded = JsonSerializer.Deserialize<GlobalAutomationPolicy>(json);
                    return (loaded ?? new GlobalAutomationPolicy()).Normalized();
                }
                catch
                {
                    try
                    {
                        string backup = $"{target}.corrupt_{DateTime.UtcNow:yyyyMMdd_HHmmss}";
                        if (!File.Exists(backup)) File.Copy(target, backup);
                    }
                    catch { }
                    return new GlobalAutomationPolicy();
                }
            }
        }

        public static bool Save(GlobalAutomationPolicy policy, out string error, string? filePath = null)
        {
            lock (_ioLock)
            {
                error = string.Empty;
                string target = string.IsNullOrWhiteSpace(filePath) ? DefaultPolicyFilePath : filePath;
                string tempPath = $"{target}.{Environment.ProcessId}.{Guid.NewGuid():N}.tmp";
                try
                {
                    string? dir = Path.GetDirectoryName(target);
                    if (!string.IsNullOrWhiteSpace(dir)) Directory.CreateDirectory(dir);

                    var normalized = (policy ?? new GlobalAutomationPolicy()).Normalized();
                    normalized.UpdatedAtUtc = DateTime.UtcNow.ToString("O");

                    string json = JsonSerializer.Serialize(normalized, new JsonSerializerOptions { WriteIndented = true });
                    File.WriteAllText(tempPath, json, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
                    File.Move(tempPath, target, overwrite: true);
                    return true;
                }
                catch (Exception ex)
                {
                    try { if (File.Exists(tempPath)) File.Delete(tempPath); } catch { }
                    error = ex.Message;
                    return false;
                }
            }
        }
    }
}
