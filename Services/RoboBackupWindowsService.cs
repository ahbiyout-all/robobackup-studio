using System;
using System.Diagnostics;
using System.IO;
using System.ServiceProcess;
using System.Threading;
using System.Threading.Tasks;

namespace RoboBackupStudio
{
    public class RoboBackupWindowsService : ServiceBase
    {
        private CancellationTokenSource? _cts;
        private Task? _workerTask;

        public RoboBackupWindowsService()
        {
            ServiceName = "RoboBackupService";
            CanStop = true;
            CanShutdown = true;
            CanPauseAndContinue = false;
            AutoLog = true;
        }

        protected override void OnStart(string[] args)
        {
            App.LogServiceEvent("=== [RoboBackupService] Windows Service Started Successfully (SCM Handshake OK) ===");
            _cts = new CancellationTokenSource();
            _workerTask = Task.Run(() => WorkerLoopAsync(_cts.Token));
        }

        protected override void OnStop()
        {
            App.LogServiceEvent("=== [RoboBackupService] Windows Service Stopping... ===");
            try
            {
                _cts?.Cancel();
                _workerTask?.Wait(TimeSpan.FromSeconds(5));
            }
            catch (Exception ex)
            {
                App.LogServiceEvent($"[RoboBackupService Stop Exception] {ex.Message}");
            }
            finally
            {
                App.LogServiceEvent("=== [RoboBackupService] Windows Service Stopped ===");
            }
        }

        protected override void OnShutdown()
        {
            App.LogServiceEvent("=== [RoboBackupService] System Shutdown Detected. Terminating Service Cleanly ===");
            OnStop();
        }

        private async Task WorkerLoopAsync(CancellationToken token)
        {
            App.LogServiceEvent("[RoboBackupService] Background Worker Engine Active (Monitoring Schedules, Tasks & NAS Connectivity).");

            while (!token.IsCancellationRequested)
            {
                try
                {
                    // Log periodic heartbeat
                    App.LogServiceEvent($"[RoboBackupService Heartbeat] Service running normally at {DateTime.Now:yyyy-MM-dd HH:mm:ss}");

                    // Check and execute queued backup tasks or scheduled triggers
                    await CheckAndExecuteQueuedTasksAsync(token);
                }
                catch (Exception ex)
                {
                    App.LogServiceEvent($"[RoboBackupService Worker Loop Error] {ex.Message}");
                }

                try
                {
                    // Sleep for 60 seconds (cancelable)
                    await Task.Delay(TimeSpan.FromMinutes(1), token);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }

        private async Task CheckAndExecuteQueuedTasksAsync(CancellationToken token)
        {
            try
            {
                string baseDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "RoboBackupStudio");
                string queueDir = Path.Combine(baseDir, "Queue");
                if (!Directory.Exists(queueDir)) return;

                string failedDir = Path.Combine(queueDir, "Failed");
                var scriptFiles = Directory.GetFiles(queueDir, "*.bat");

                foreach (var file in scriptFiles)
                {
                    if (token.IsCancellationRequested) break;

                    string fileName = Path.GetFileName(file);
                    try
                    {
                        App.LogServiceEvent($"[RoboBackupService] Executing queued backup batch: {fileName}");

                        var psi = new ProcessStartInfo
                        {
                            FileName = "cmd.exe",
                            CreateNoWindow = true,
                            UseShellExecute = false,
                            RedirectStandardOutput = true,
                            RedirectStandardError = true
                        };
                        psi.ArgumentList.Add("/c");
                        psi.ArgumentList.Add(file);

                        using var proc = Process.Start(psi);
                        if (proc == null)
                        {
                            App.LogServiceEvent($"[RoboBackupService Task Error] Unable to launch cmd.exe for {fileName}");
                            continue;
                        }

                        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(token);
                        timeoutCts.CancelAfter(TimeSpan.FromMinutes(30));

                        string stdOut = string.Empty;
                        string stdErr = string.Empty;
                        var outTask = proc.StandardOutput.ReadToEndAsync(timeoutCts.Token);
                        var errTask = proc.StandardError.ReadToEndAsync(timeoutCts.Token);

                        try
                        {
                            await proc.WaitForExitAsync(timeoutCts.Token);
                            stdOut = await outTask;
                            stdErr = await errTask;
                        }
                        catch (OperationCanceledException)
                        {
                            try { if (!proc.HasExited) proc.Kill(true); } catch { }
                            App.LogServiceEvent($"[RoboBackupService Task Cancelled/Timeout] {fileName} terminated safely.");
                            QuarantineFailedTask(file, failedDir, -1, "작업 시간 초과 또는 서비스 중지로 인해 중단되었습니다.", stdErr);
                            continue;
                        }

                        var analysis = RoboBackupStudio.Core.RobocopyExitCodeAnalyzer.Analyze(proc.ExitCode);
                        if (analysis.IsSuccess)
                        {
                            App.LogServiceEvent($"[RoboBackupService] Task '{fileName}' succeeded: {analysis.Title} ({analysis.BitmaskSummary})");
                            try { File.Delete(file); } catch { }
                        }
                        else
                        {
                            App.LogServiceEvent($"[RoboBackupService Task Failure] Task '{fileName}' failed: {analysis.Title} ({analysis.BitmaskSummary})");
                            QuarantineFailedTask(file, failedDir, proc.ExitCode, analysis.Description + "\n" + analysis.RecommendedAction, string.IsNullOrWhiteSpace(stdErr) ? stdOut : stdErr);
                        }
                    }
                    catch (Exception ex)
                    {
                        App.LogServiceEvent($"[RoboBackupService Task Error] Failed to execute {fileName}: {ex.Message}");
                        QuarantineFailedTask(file, failedDir, -99, ex.Message, string.Empty);
                    }
                }
            }
            catch (Exception ex)
            {
                App.LogServiceEvent($"[RoboBackupService Queue Scan Error] {ex.Message}");
            }
        }

        private static void QuarantineFailedTask(string scriptPath, string failedDir, int exitCode, string reason, string outputTail)
        {
            try
            {
                Directory.CreateDirectory(failedDir);
                string stamp = DateTime.Now.ToString("yyyyMMdd_HHmmss");
                string baseName = Path.GetFileNameWithoutExtension(scriptPath);
                string targetBat = Path.Combine(failedDir, $"{baseName}_{stamp}.bat");
                string targetLog = Path.Combine(failedDir, $"{baseName}_{stamp}.error.log");

                if (File.Exists(scriptPath))
                {
                    File.Move(scriptPath, targetBat, overwrite: true);
                }

                string tail = outputTail.Length > 4000 ? outputTail.Substring(outputTail.Length - 4000) : outputTail;
                File.WriteAllText(targetLog,
                    $"Timestamp: {DateTime.Now:yyyy-MM-dd HH:mm:ss}\r\nExitCode: {exitCode}\r\nReason: {reason}\r\n\r\n--- Output ---\r\n{tail}");
            }
            catch { }
        }
    }
}
