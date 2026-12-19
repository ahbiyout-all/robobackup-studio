using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    /// <summary>
    /// Phase 2 Expanded C# Core Unit Tests (TS-11, TS-14, TS-21, TS-22)
    /// </summary>
    public class ExpandedSafetyAndSelfUpdateTests
    {
        [Fact]
        public void TS11_CommandBuilder_EscapesBatchAndPowerShellMetacharacters()
        {
            string batchEcho = RobocopyCommandBuilder.EscapeBatchEchoText("nas01&whoami|calc<in>out^%PATH%(x)\r\n");
            Assert.Contains("^&", batchEcho);
            Assert.Contains("^|", batchEcho);
            Assert.Contains("^<", batchEcho);
            Assert.Contains("^>", batchEcho);
            Assert.Contains("^^", batchEcho);
            Assert.Contains("%%PATH%%", batchEcho);
            Assert.Contains("^(x^)", batchEcho);
            Assert.DoesNotContain("\r", batchEcho);
            Assert.DoesNotContain("\n", batchEcho);

            string batchLine = RobocopyCommandBuilder.EscapeBatchCommandLine("D:\\100%_Data\r\n");
            Assert.Equal("D:\\100%%_Data", batchLine);

            string psQuoted = RobocopyCommandBuilder.EscapePowerShellSingleQuoted("C:\\It's\r\nDir\0");
            Assert.Equal("C:\\It''sDir", psQuoted);
        }

        [Fact]
        public void TS14_BuildArguments_EnforcesRunHoursRegexAndSwitchPrecedence()
        {
            var opts = new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = @"C:\Src" + "\"Quote\\",
                DestinationPath = @"D:\Dst\",
                IsMir = false,
                IsE = true,
                IsCopyAll = true,
                IsCopySec = true,
                Threads = 1,
                IsMt16 = false,
                RunHoursWindow = "not-valid",
                IsTee = true,
                IsListOnly = true
            };

            string args = RobocopyCommandBuilder.BuildArguments(opts);
            Assert.StartsWith("\"C:\\SrcQuote\" \"D:\\Dst\"", args);
            Assert.Contains(" /COPYALL", args);
            Assert.DoesNotContain(" /SEC ", args);
            Assert.DoesNotContain("/MT:", args);
            Assert.DoesNotContain("/RH:", args);
            Assert.Contains(" /TEE", args);
            Assert.Contains(" /L", args);

            var validRhOpts = new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = @"C:\Src",
                DestinationPath = @"D:\Dst",
                RunHoursWindow = "2200-0600"
            };
            Assert.Contains(" /RH:2200-0600", RobocopyCommandBuilder.BuildArguments(validRhOpts));
        }

        [Theory]
        [InlineData("https://github.com/AhBiYout-all/robobackup-studio/releases", true)]
        [InlineData("https://objects.githubusercontent.com/pkg/setup.exe", true)]
        [InlineData("http://github.com/AhBiYout-all/robobackup-studio", false)]
        [InlineData("https://evil-github.com/setup.exe", false)]
        [InlineData("javascript:alert(1)", false)]
        [InlineData("", false)]
        public void TS21_SelfUpdateService_ValidatesOfficialGitHubHttpsUrls(string url, bool expected)
        {
            Assert.Equal(expected, SelfUpdateService.IsAllowedGitHubDownloadUrl(url));
        }

        [Fact]
        public void TS21_SelfUpdateService_ParsesAssetsComparesVersionsAndValidatesBinaryIntegrity()
        {
            Assert.Equal(1, SelfUpdateService.CompareVersions("v2.20.11", "v2.20.9"));
            Assert.Equal(1, SelfUpdateService.CompareVersions("v2.20.11", "v2.20.11-beta.1"));
            Assert.Equal(0, SelfUpdateService.CompareVersions("v2.20.11", "2.20.11"));

            string validHash = new string('a', 64);
            string json = $@"{{
                ""assets"": [
                    {{ ""name"": ""notes.zip"", ""browser_download_url"": ""https://github.com/a/b/notes.zip"", ""size"": 512 }},
                    {{ ""name"": ""bad.exe"", ""browser_download_url"": ""https://evil.example/bad.exe"", ""size"": 90000 }},
                    {{ ""name"": ""RoboBackupStudio_v2.20.11_Setup.exe"", ""browser_download_url"": ""https://objects.githubusercontent.com/a/b/setup.exe"", ""size"": 10485760, ""digest"": ""sha256:{validHash}"" }},
                    {{ ""name"": ""RoboBackupStudio_v2.20.11_Portable.exe"", ""browser_download_url"": ""https://github.com/a/b/portable.exe"", ""size"": 5242880 }}
                ]
            }}";

            using var doc = JsonDocument.Parse(json);
            var assets = SelfUpdateService.ParseReleaseAssets(doc.RootElement);
            Assert.Equal(2, assets.Count);
            Assert.Contains(assets, a => a.PackageType == SelfUpdateService.UpdatePackageType.SetupInstaller && a.ExpectedSha256 == validHash);
            Assert.NotNull(SelfUpdateService.SelectPreferredAsset(assets));

            string tempFile = Path.Combine(Path.GetTempPath(), $"RoboUpdateTest_{Guid.NewGuid():N}.exe");
            try
            {
                byte[] badPayload = new byte[70000];
                File.WriteAllBytes(tempFile, badPayload);
                Assert.False(SelfUpdateService.ValidateDownloadedBinaryFile(tempFile, null, out _, out _));

                byte[] validPayload = new byte[70000];
                validPayload[0] = 0x4D;
                validPayload[1] = 0x5A;
                File.WriteAllBytes(tempFile, validPayload);

                Assert.True(SelfUpdateService.ValidateDownloadedBinaryFile(tempFile, null, out string actualSha, out _));
                Assert.Equal(64, actualSha.Length);
                Assert.False(SelfUpdateService.ValidateDownloadedBinaryFile(tempFile, new string('f', 64), out _, out _));
                Assert.True(SelfUpdateService.ValidateDownloadedBinaryFile(tempFile, actualSha, out _, out _));
            }
            finally
            {
                if (File.Exists(tempFile)) File.Delete(tempFile);
            }
        }

        [Fact]
        public async Task TS22_NasDiscoveryService_And_RoboDiffEngine_HandleSpecialCharsAndUncRoots()
        {
            Assert.True(NasDiscoveryService.TryParseUncRoot(@"\\192.168.1.50\Backup\Docs", out string host, out string share, out string root));
            Assert.Equal("192.168.1.50", host);
            Assert.Equal("Backup", share);
            Assert.Equal(@"\\192.168.1.50\Backup", root);

            Assert.True(NasDiscoveryService.TryParseUncRoot("//nas.local/Media/Photos", out host, out share, out root));
            Assert.Equal("nas.local", host);
            Assert.Equal("Media", share);
            Assert.Equal(@"\\nas.local\Media", root);

            Assert.False(NasDiscoveryService.TryParseUncRoot(@"D:\Local", out _, out _, out _));
            Assert.False(NasDiscoveryService.TryParseUncRoot(@"\\OnlyHost", out _, out _, out _));

            string baseDir = Path.Combine(Path.GetTempPath(), $"RoboDiffTest_{Guid.NewGuid():N}");
            string srcDir = Path.Combine(baseDir, "src #1 + %");
            string dstDir = Path.Combine(baseDir, "dst #1 + %");
            Directory.CreateDirectory(srcDir);
            Directory.CreateDirectory(dstDir);

            try
            {
                string specialName = "report_#1_%20_+plus.txt";
                File.WriteAllText(Path.Combine(srcDir, specialName), "hello world");
                File.WriteAllText(Path.Combine(srcDir, "new.txt"), "brand new");
                File.WriteAllText(Path.Combine(dstDir, specialName), "hello world");
                File.WriteAllText(Path.Combine(dstDir, "extra.txt"), "only target");

                var engine = new RoboDiffEngine();
                var report = await engine.AnalyzeDiffAsync(srcDir, dstDir);

                Assert.Equal(2, report.TotalSourceFiles);
                Assert.Equal(2, report.TotalTargetFiles);
                Assert.Equal(1, report.NewFilesCount);
                Assert.Equal(1, report.IdenticalFilesCount);
                Assert.Equal(1, report.ExtraFilesCount);
            }
            finally
            {
                if (Directory.Exists(baseDir))
                    Directory.Delete(baseDir, recursive: true);
            }
        }
    }
}
