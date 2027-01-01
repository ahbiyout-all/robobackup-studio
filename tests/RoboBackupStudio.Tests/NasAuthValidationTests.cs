using System.Collections.Generic;
using System.Linq;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    public class NasAuthValidationTests
    {
        [Fact]
        public void TS56_BuildCmdkeyAddWrapper_MasksByDefaultAndNeverEmbedsPlaintextInWrappers()
        {
            var cliMasked = NasAuthHelper.BuildCmdkeyAddWrapper("192.168.0.100", "backupuser", "S3cr3t!Pw");
            Assert.Equal("cli", cliMasked.Format);
            Assert.True(cliMasked.IsPasswordMasked);
            Assert.Equal("cmdkey /add:\"192.168.0.100\" /user:\"backupuser\" /pass:\"********\"", cliMasked.DirectCommand);
            Assert.Equal("cmdkey /add:\"192.168.0.100\" /user:\"backupuser\" /pass", cliMasked.SafeCopyText);
            Assert.Equal("cmdkey /delete:\"192.168.0.100\"", cliMasked.DeleteCommand);
            Assert.DoesNotContain("S3cr3t!Pw", cliMasked.PreviewText);
            Assert.DoesNotContain("S3cr3t!Pw", cliMasked.SafeCopyText);

            var cliRevealed = NasAuthHelper.BuildCmdkeyAddWrapper("192.168.0.100", "backupuser", "S3cr3t!Pw", revealPassword: true, format: "cli");
            Assert.False(cliRevealed.IsPasswordMasked);
            Assert.Contains("S3cr3t!Pw", cliRevealed.PreviewText);
            Assert.DoesNotContain("S3cr3t!Pw", cliRevealed.SafeCopyText);

            var batch = NasAuthHelper.BuildCmdkeyAddWrapper("nas.local", "o'admin", "MyPlainPass", revealPassword: true, format: "batch");
            Assert.True(batch.IsPasswordMasked);
            Assert.Contains("setlocal", batch.PreviewText);
            Assert.DoesNotContain("enabledelayedexpansion", batch.PreviewText);
            Assert.Contains("-AsSecureString", batch.PreviewText);
            Assert.DoesNotContain("MyPlainPass", batch.PreviewText);
            Assert.Contains("set \"NAS_PASS=\"", batch.PreviewText);

            var ps = NasAuthHelper.BuildCmdkeyAddWrapper("nas.local", "o'admin", "MyPlainPass", revealPassword: true, format: "powershell");
            Assert.True(ps.IsPasswordMasked);
            Assert.Contains("$user   = 'o''admin'", ps.PreviewText);
            Assert.Contains("ZeroFreeBSTR", ps.PreviewText);
            Assert.DoesNotContain("MyPlainPass", ps.PreviewText);
        }

        [Fact]
        public void TS57_ValidateNetworkSharePath_ChecksUncSyntaxSecurityTraversalAndConflicts()
        {
            Assert.True(NasAuthHelper.ContainsUnsafeShellChars(@"\\nas\share & calc"));
            Assert.False(NasAuthHelper.ContainsUnsafeShellChars(@"\\192.168.0.100\Backup"));
            Assert.True(NasAuthHelper.IsValidHostOrIpv4("192.168.0.100"));
            Assert.False(NasAuthHelper.IsValidHostOrIpv4("999.0.0.1"));
            Assert.True(NasAuthHelper.IsValidHostOrIpv4("synology.local"));

            var valid = NasAuthHelper.ValidateNetworkSharePath(
                "//192.168.0.100/Backup/Docs",
                serverOverride: "192.168.0.100",
                username: "nasuser",
                hasPassword: true,
                existingTargets: new List<(string Target, string Username)> { ("192.168.0.100", "nasuser") });

            Assert.True(valid.IsValid);
            Assert.False(valid.HasErrors);
            Assert.False(valid.HasWarnings);
            Assert.Equal(@"\\192.168.0.100\Backup\Docs", valid.NormalizedSharePath);

            Assert.True(NasAuthHelper.ValidateNetworkSharePath(@"D:\Backup\Docs").HasErrors);
            Assert.True(NasAuthHelper.ValidateNetworkSharePath(@"\\192.168.0.100").HasErrors);

            var traversal = NasAuthHelper.ValidateNetworkSharePath(@"\\192.168.0.100\Backup\..\Secret");
            Assert.True(traversal.HasErrors);
            Assert.Equal("fail", traversal.Steps.First(s => s.Key == "traversal").Status);

            var injection = NasAuthHelper.ValidateNetworkSharePath(@"\\192.168.0.100\Backup & whoami");
            Assert.True(injection.HasErrors);
            Assert.Equal("fail", injection.Steps.First(s => s.Key == "safety_chars").Status);

            var adminWarn = NasAuthHelper.ValidateNetworkSharePath(
                @"\\192.168.0.100\C$",
                serverOverride: "192.168.0.200",
                username: "newuser",
                hasPassword: false,
                existingTargets: new List<(string Target, string Username)> { ("192.168.0.100", "olduser") });

            Assert.True(adminWarn.IsValid);
            Assert.True(adminWarn.HasWarnings);
            Assert.Equal("warn", adminWarn.Steps.First(s => s.Key == "share_name").Status);
            Assert.Equal("warn", adminWarn.Steps.First(s => s.Key == "server_consistency").Status);
            Assert.Equal("warn", adminWarn.Steps.First(s => s.Key == "credential_conflict").Status);
            Assert.Equal("info", adminWarn.Steps.First(s => s.Key == "auth_readiness").Status);
        }
    }
}
