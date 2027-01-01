using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Threading;

namespace RoboBackupStudio.Core
{
    /// <summary>
    /// [Core DLL 3/5] RoboSyncWatch [v2.27.4 Hardened]
    /// 스마트 큐 기반 실시간 자동 동기화 감시 엔진.
    /// FileSystemWatcher.Error 구독, 이벤트 핸들러 안전 해제, 네트워크(UNC) 경로 경고 및 Dispose 경합 차단을 포함합니다.
    /// </summary>
    public class RoboSyncWatch : IDisposable
    {
        public class WatchEventItem
        {
            public DateTime Timestamp { get; set; } = DateTime.Now;
            public string ChangeType { get; set; } = string.Empty; // Created, Changed, Deleted, Renamed
            public string FullPath { get; set; } = string.Empty;
            public string RelativePath { get; set; } = string.Empty;
        }

        private FileSystemWatcher? _watcher;
        private Timer? _debounceTimer;
        private readonly ConcurrentDictionary<string, WatchEventItem> _pendingChanges = new(StringComparer.OrdinalIgnoreCase);
        private readonly object _lock = new();
        private volatile bool _isStopped = true;

        public bool IsRunning
        {
            get
            {
                lock (_lock)
                {
                    if (_isStopped || _watcher == null) return false;
                    try { return _watcher.EnableRaisingEvents; }
                    catch (ObjectDisposedException) { return false; }
                }
            }
        }
        public string WatchedPath { get; private set; } = string.Empty;
        public bool IsNetworkPath => WatchedPath.StartsWith(@"\\", StringComparison.Ordinal);
        public int DebounceSeconds { get; set; } = 5;

        public event EventHandler<WatchEventItem>? FileActivityDetected;
        public event EventHandler<IReadOnlyList<WatchEventItem>>? SyncTriggered;
        public event EventHandler<string>? WatcherError;

        /// <summary>
        /// 지정한 폴더에 대한 실시간 변경 감시를 시작합니다.
        /// </summary>
        public void Start(string directoryPath, int debounceSeconds = 5)
        {
            if (!Directory.Exists(directoryPath))
                throw new DirectoryNotFoundException($"감시 대상 폴더를 찾을 수 없습니다: {directoryPath}");

            Stop();

            WatchedPath = directoryPath;
            DebounceSeconds = Math.Max(1, debounceSeconds);

            var watcher = new FileSystemWatcher(directoryPath)
            {
                IncludeSubdirectories = true,
                NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName |
                               NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.CreationTime,
                InternalBufferSize = 65536 // 64KB 버퍼로 대량 변경 누락 방지
            };

            watcher.Created += OnFileSystemEvent;
            watcher.Changed += OnFileSystemEvent;
            watcher.Deleted += OnFileSystemEvent;
            watcher.Renamed += OnRenamedEvent;
            watcher.Error += OnWatcherError;

            lock (_lock)
            {
                _watcher = watcher;
                _isStopped = false;
            }

            try
            {
                watcher.EnableRaisingEvents = true;
            }
            catch
            {
                Stop();
                throw;
            }

            if (IsNetworkPath)
            {
                WatcherError?.Invoke(this, "UNC 네트워크 경로는 SMB 이벤트 누락 가능성이 있습니다. 정기 작업 스케줄러 병행을 권장합니다.");
            }
        }

        private void OnFileSystemEvent(object sender, FileSystemEventArgs e)
        {
            RecordChange(e.ChangeType.ToString(), e.FullPath, WatchedPath);
        }

        private void OnRenamedEvent(object sender, RenamedEventArgs e)
        {
            RecordChange("Renamed", e.FullPath, WatchedPath);
        }

        private void OnWatcherError(object sender, ErrorEventArgs e)
        {
            string msg = e.GetException()?.Message ?? "알 수 없는 FileSystemWatcher 오류";
            WatcherError?.Invoke(this, $"감시 버퍼/연결 오류 감지: {msg}");
        }

        private void RecordChange(string changeType, string fullPath, string rootPath)
        {
            if (_isStopped) return;

            // 임시 파일 무시
            string fileName = Path.GetFileName(fullPath);
            if (fileName.StartsWith("~$") ||
                fileName.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase) ||
                fileName.EndsWith(".crdownload", StringComparison.OrdinalIgnoreCase))
                return;

            string relative;
            try { relative = Path.GetRelativePath(rootPath, fullPath); }
            catch { relative = fileName; }

            var item = new WatchEventItem
            {
                Timestamp = DateTime.Now,
                ChangeType = changeType,
                FullPath = fullPath,
                RelativePath = relative
            };

            _pendingChanges[fullPath] = item;
            FileActivityDetected?.Invoke(this, item);

            // 디바운스 타이머 리셋
            lock (_lock)
            {
                if (_isStopped) return;
                _debounceTimer?.Dispose();
                _debounceTimer = new Timer(OnDebounceTimeout, null, TimeSpan.FromSeconds(DebounceSeconds), Timeout.InfiniteTimeSpan);
            }
        }

        private void OnDebounceTimeout(object? state)
        {
            List<WatchEventItem> batch;
            lock (_lock)
            {
                if (_isStopped || _pendingChanges.IsEmpty) return;
                batch = new List<WatchEventItem>(_pendingChanges.Values);
                _pendingChanges.Clear();
            }

            try
            {
                SyncTriggered?.Invoke(this, batch);
            }
            catch (ObjectDisposedException)
            {
                // Window/watcher already torn down
            }
            catch (Exception ex)
            {
                WatcherError?.Invoke(this, $"자동 동기화 트리거 오류: {ex.Message}");
            }
        }

        /// <summary>
        /// 실시간 감시를 중지합니다.
        /// </summary>
        public void Stop()
        {
            FileSystemWatcher? watcherToDispose;
            lock (_lock)
            {
                _isStopped = true;
                _debounceTimer?.Dispose();
                _debounceTimer = null;
                _pendingChanges.Clear();
                watcherToDispose = _watcher;
                _watcher = null;
            }

            if (watcherToDispose != null)
            {
                try
                {
                    watcherToDispose.EnableRaisingEvents = false;
                    watcherToDispose.Created -= OnFileSystemEvent;
                    watcherToDispose.Changed -= OnFileSystemEvent;
                    watcherToDispose.Deleted -= OnFileSystemEvent;
                    watcherToDispose.Renamed -= OnRenamedEvent;
                    watcherToDispose.Error -= OnWatcherError;
                    watcherToDispose.Dispose();
                }
                catch { }
            }
        }

        public void Dispose()
        {
            Stop();
        }
    }
}
