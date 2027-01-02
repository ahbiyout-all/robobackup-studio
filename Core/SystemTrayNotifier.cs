using System;
using System.Drawing;
using System.IO;
using System.Windows;
using System.Windows.Forms;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [Core DLL / System Tray] SystemTrayNotifier
    /// 시스템 트레이 백그라운드 구동 및 실시간/예약 백업 알림(Balloon Tooltip / Toast) 관리 엔진
    /// </summary>
    public class SystemTrayNotifier : IDisposable
    {
        private NotifyIcon? _notifyIcon;
        private ContextMenuStrip? _contextMenu;
        private Font? _openItemFont;
        private Icon? _customIcon;
        private readonly Action? _onOpenWindow;
        private readonly Action? _onStartBackupNow;
        private readonly Action? _onExitApplication;

        public bool IsTrayEnabled { get; set; } = true;
        public bool ShowStartNotifications { get; set; } = true;
        public bool ShowCompletionNotifications { get; set; } = true;
        public bool ShowScheduledNotifications { get; set; } = true;

        public SystemTrayNotifier(Action onOpenWindow, Action onStartBackupNow, Action onExitApplication)
        {
            _onOpenWindow = onOpenWindow;
            _onStartBackupNow = onStartBackupNow;
            _onExitApplication = onExitApplication;

            InitializeNotifyIcon();
        }

        private void InitializeNotifyIcon()
        {
            try
            {
                _notifyIcon = new NotifyIcon();
                string trayText = $"RoboBackup Studio ({RoboBackupStudio.ViewModels.MainViewModel.CurrentAppVersion}) - 백업 스튜디오";
                _notifyIcon.Text = trayText.Length > 63 ? trayText.Substring(0, 63) : trayText;

                // Load Icon from local executable directory
                try
                {
                    string iconPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "robocopy.ico");
                    if (File.Exists(iconPath))
                    {
                        _customIcon = new Icon(iconPath);
                        _notifyIcon.Icon = _customIcon;
                    }
                    else
                    {
                        _notifyIcon.Icon = SystemIcons.Application;
                    }
                }
                catch
                {
                    _notifyIcon.Icon = SystemIcons.Application;
                }

                _contextMenu = new ContextMenuStrip();
                
                var titleItem = new ToolStripMenuItem($"RoboBackup Studio ({RoboBackupStudio.ViewModels.MainViewModel.CurrentAppVersion})")
                {
                    Enabled = false
                };
                _contextMenu.Items.Add(titleItem);
                _contextMenu.Items.Add(new ToolStripSeparator());

                var openItem = new ToolStripMenuItem("💻 RoboBackup Studio 열기", null, (s, e) => _onOpenWindow?.Invoke());
                _openItemFont = new Font(openItem.Font, System.Drawing.FontStyle.Bold);
                openItem.Font = _openItemFont;
                _contextMenu.Items.Add(openItem);

                _contextMenu.Items.Add(new ToolStripMenuItem("⚡ 즉시 백업 실행", null, (s, e) => _onStartBackupNow?.Invoke()));
                _contextMenu.Items.Add(new ToolStripSeparator());
                _contextMenu.Items.Add(new ToolStripMenuItem("❌ 완전히 종료", null, (s, e) => _onExitApplication?.Invoke()));

                _notifyIcon.ContextMenuStrip = _contextMenu;
                _notifyIcon.DoubleClick += (s, e) => _onOpenWindow?.Invoke();
                _notifyIcon.Visible = true;
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine($"[SystemTrayNotifier Init Error] {ex.Message}");
            }
        }

        public void ShowNotification(string title, string message, ToolTipIcon icon = ToolTipIcon.Info, int timeoutMs = 3500)
        {
            try
            {
                if (_notifyIcon != null && IsTrayEnabled)
                {
                    _notifyIcon.ShowBalloonTip(timeoutMs, title, message, icon);
                }
            }
            catch { }
        }

        public void NotifyBackupStarted(string source, string destination, bool isScheduled = false)
        {
            if (isScheduled && !ShowScheduledNotifications) return;
            if (!ShowStartNotifications) return;
            string prefix = isScheduled ? "⏰ [예약 백업 시작]" : "⚡ [백업 작업 시작]";
            string shortSource = GetShortPath(source);
            string shortDest = GetShortPath(destination);
            ShowNotification(
                $"{prefix} RoboBackup Studio",
                $"백업 작업이 시작되었습니다.\n원본: {shortSource}\n대상: {shortDest}",
                ToolTipIcon.Info,
                3500
            );
        }

        public void NotifyBackupCompleted(string source, string destination, int exitCode, int copiedFiles, TimeSpan elapsed, bool isScheduled = false)
        {
            if (isScheduled && !ShowScheduledNotifications) return;
            if (!ShowCompletionNotifications) return;
            bool isSuccess = RobocopyExitCodeAnalyzer.Analyze(exitCode).IsSuccess;
            string prefix = isScheduled 
                ? (isSuccess ? "⏰ [예약 백업 완료]" : "❌ [예약 백업 오류]")
                : (isSuccess ? "✅ [백업 완료]" : "❌ [백업 실패]");

            ToolTipIcon icon = isSuccess ? ToolTipIcon.Info : ToolTipIcon.Error;
            string shortSource = GetShortPath(source);
            string shortDest = GetShortPath(destination);
            string timeStr = elapsed.TotalHours >= 1
                ? $"{(int)elapsed.TotalHours}시간 {elapsed.Minutes}분 {elapsed.Seconds}초"
                : $"{elapsed.Minutes}분 {elapsed.Seconds}초";

            string message = isSuccess
                ? $"백업이 성공적으로 완료되었습니다 ({timeStr}).\n복사 완료: {copiedFiles:N0}개 파일\n경로: {shortSource} ➔ {shortDest}"
                : $"백업 처리 중 오류가 발생하였습니다 (ExitCode: {exitCode}).\n로그에서 세부 내용을 확인하세요.";

            ShowNotification($"{prefix} RoboBackup Studio", message, icon, 4500);
        }

        public void NotifyMinimizedToTray()
        {
            ShowNotification(
                "🛡️ RoboBackup Studio 백그라운드 구동 중",
                "프로그램이 시스템 트레이로 이동하였습니다. 작업 스케줄 및 실시간 동기화가 백그라운드에서 계속 실행됩니다.",
                ToolTipIcon.Info,
                2500
            );
        }

        private string GetShortPath(string path, int maxLength = 35)
        {
            if (string.IsNullOrWhiteSpace(path)) return string.Empty;
            if (path.Length <= maxLength) return path;
            return path.Substring(0, 15) + "..." + path.Substring(path.Length - 15);
        }

        public void Dispose()
        {
            if (_notifyIcon != null)
            {
                _notifyIcon.Visible = false;
                _notifyIcon.ContextMenuStrip = null;
                _notifyIcon.Dispose();
                _notifyIcon = null;
            }
            if (_contextMenu != null)
            {
                _contextMenu.Dispose();
                _contextMenu = null;
            }
            if (_openItemFont != null)
            {
                _openItemFont.Dispose();
                _openItemFont = null;
            }
            if (_customIcon != null)
            {
                _customIcon.Dispose();
                _customIcon = null;
            }
        }
    }
}
