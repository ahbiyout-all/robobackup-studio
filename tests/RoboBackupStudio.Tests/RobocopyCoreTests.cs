using System;
using System.IO;
using RoboBackupStudio.Core;
using Xunit;

namespace RoboBackupStudio.Tests
{
    /// <summary>
    /// Phase 1 C# Core Unit Tests (TS-01 ~ TS-10)
    /// </summary>
    public class RobocopyCoreTests
    {
        [Theory]
        [InlineData(@"C:\My Folder\", "\"C:\\My Folder\"")]
        [InlineData(@"D:/Backup/Sub///", "\"D:/Backup/Sub\"")]
        [InlineData(@"C:\", "\"C:\\\\\"")]
        [InlineData("D:/", "\"D:\\\\\"")]
        [InlineData("\"E:\\Quoted\\\"", "\"E:\\Quoted\"")]
        public void TS01_FormatRobocopyPath_NormalizesTrailingSlashesAndRoots(string input, string expected)
        {
            string actual = RobocopyCommandBuilder.FormatRobocopyPath(input);
            Assert.Equal(expected, actual);
        }

        [Fact]
        public void TS02_FormatFilterToken_QuotesSpacesAndPreservesWildcards()
        {
            Assert.Equal("*.tmp", RobocopyCommandBuilder.FormatFilterToken("*.tmp", isDirectory: false));
            Assert.Equal("\"System Volume Information\"", RobocopyCommandBuilder.FormatFilterToken(" \"System Volume Information\\\" ", isDirectory: true));
            Assert.Equal("cache", RobocopyCommandBuilder.FormatFilterToken("cache/", isDirectory: true));
            Assert.Equal("\"D:\\\\\"", RobocopyCommandBuilder.FormatFilterToken("D:\\", isDirectory: true));
            Assert.Equal(string.Empty, RobocopyCommandBuilder.FormatFilterToken("   ", isDirectory: false));
        }

        [Fact]
        public void TS03_BuildFullCommand_HandlesModesThreadsSizesAndFilters()
        {
            var opts = new RobocopyCommandBuilder.RobocopyCommandOptions
            {
                SourcePath = @"C:\Data\Work\",
                DestinationPath = @"E:\Archive\Work\",
                IsMir = true,
                IsE = true,
                Threads = 16,
                IsMt16 = true,
                IsZb = true,
                Ipg = 25,
                MinFileSizeMb = 2,
                MaxFileSizeMb = 50,
                ExcludedFiles = "*.tmp, desktop.ini",
                ExcludedDirs = "node_modules; System Volume Information",
                RetryCount = 2,
                WaitTime = 5
            };

            string cmd = RobocopyCommandBuilder.BuildFullCommand(opts);

            Assert.StartsWith("robocopy \"C:\\Data\\Work\" \"E:\\Archive\\Work\"", cmd);
            Assert.Contains(" /MIR ", cmd);
            Assert.DoesNotContain(" /E ", cmd);
            Assert.DoesNotContain(" /S ", cmd);
            Assert.Contains(" /MT:16 ", cmd);
            Assert.Contains(" /IPG:25 ", cmd);
            Assert.Contains($" /MIN:{2L * 1024 * 1024} ", cmd);
            Assert.Contains($" /MAX:{50L * 1024 * 1024} ", cmd);
            Assert.Contains("/XF *.tmp desktop.ini", cmd);
            Assert.Contains("/XD node_modules \"System Volume Information\"", cmd);
        }

        [Fact]
        public void TS10_BackupSafetyValidator_BlocksDangerousPathsAndMirrorNesting()
        {
            string tempRoot = Path.Combine(Path.GetTempPath(), "RoboBackupUnitTest_" + Guid.NewGuid().ToString("N"));
            string subSrc = Path.Combine(tempRoot, "Source");
            string subDstNested = Path.Combine(subSrc, "InnerDest");
            Directory.CreateDirectory(subSrc);

            try
            {
                var emptySrc = BackupSafetyValidator.ValidatePaths("", @"D:\Dst", isMirrorMode: true);
                Assert.False(emptySrc.IsValid);

                var identical = BackupSafetyValidator.ValidatePaths(subSrc, subSrc, isMirrorMode: false);
                Assert.False(identical.IsValid);

                var nestedDest = BackupSafetyValidator.ValidatePaths(subSrc, subDstNested, isMirrorMode: false);
                Assert.False(nestedDest.IsValid);

                var mirrorSourceInsideDest = BackupSafetyValidator.ValidatePaths(subSrc, tempRoot, isMirrorMode: true);
                Assert.False(mirrorSourceInsideDest.IsValid);

                var driveRootMirror = BackupSafetyValidator.ValidatePaths(subSrc, @"D:\", isMirrorMode: true);
                Assert.False(driveRootMirror.IsValid);

                var safeDest = Path.Combine(Path.GetTempPath(), "RoboBackupSafeDest_" + Guid.NewGuid().ToString("N"));
                var safe = BackupSafetyValidator.ValidatePaths(subSrc, safeDest, isMirrorMode: true);
                Assert.True(safe.IsValid);
            }
            finally
            {
                if (Directory.Exists(tempRoot))
                    Directory.Delete(tempRoot, recursive: true);
            }
        }

        [Theory]
        [InlineData(0, true, false, false)]
        [InlineData(1, true, false, false)]
        [InlineData(2, true, false, false)]
        [InlineData(4, true, false, false)]
        [InlineData(8, false, true, false)]
        [InlineData(11, false, true, false)]
        [InlineData(16, false, true, true)]
        [InlineData(-1, false, false, false)]
        public void TS10_RobocopyExitCodeAnalyzer_DecomposesBitmasksAccurately(
            int exitCode,
            bool expectedSuccess,
            bool expectedFailures,
            bool expectedFatal)
        {
            var analysis = RobocopyExitCodeAnalyzer.Analyze(exitCode);

            Assert.Equal(expectedSuccess, analysis.IsSuccess);
            Assert.Equal(expectedFailures, analysis.HasFailures);
            Assert.Equal(expectedFatal, analysis.IsFatal);

            if (exitCode == 11)
            {
                Assert.True(analysis.Flags.HasFlag(RobocopyExitCodeAnalyzer.RobocopyBitFlags.FilesCopied));
                Assert.True(analysis.Flags.HasFlag(RobocopyExitCodeAnalyzer.RobocopyBitFlags.ExtraFilesDetected));
                Assert.True(analysis.Flags.HasFlag(RobocopyExitCodeAnalyzer.RobocopyBitFlags.CopyFailures));
                Assert.False(analysis.Flags.HasFlag(RobocopyExitCodeAnalyzer.RobocopyBitFlags.FatalError));
            }
            else if (exitCode == -1)
            {
                Assert.True(analysis.IsCancelled);
            }
        }
    }
}
