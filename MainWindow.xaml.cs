using System;
using System.ComponentModel;
using System.Windows;
using RoboBackupStudio.Core;
using RoboBackupStudio.ViewModels;

namespace RoboBackupStudio
{
    public partial class MainWindow : Window
    {
        private bool _isExitingFromTray = false;
        private bool _isSyncingNasPassword = false;
        private bool _isSyncingEasyWizardNasPassword = false;

        public MainWindow()
        {
            InitializeComponent();
            Loaded += MainWindow_Loaded;
            StateChanged += MainWindow_StateChanged;
            Closing += MainWindow_Closing;
        }

        private void MainWindow_Loaded(object sender, RoutedEventArgs e)
        {
            if (DataContext is MainViewModel vm)
            {
                vm.RequestScrollToBottom -= HandleRequestScrollToBottom;
                vm.RequestScrollToBottom += HandleRequestScrollToBottom;

                // Initialize System Tray Notifier
                vm.InitializeTrayNotifier(
                    onOpenWindow: RestoreFromTray,
                    onExitApp: ExitApplicationFromTray
                );

                // Allow user-confirmed self-updater to exit cleanly without minimize-to-tray cancellation
                vm.RequestGracefulShutdown -= ExitApplicationFromTray;
                vm.RequestGracefulShutdown += ExitApplicationFromTray;

                // Keep masked NasPasswordBox & EasyWizardNasPasswordBox synchronized with ViewModel
                if (NasPasswordBox != null && NasPasswordBox.Password != (vm.NasPassword ?? string.Empty))
                {
                    _isSyncingNasPassword = true;
                    NasPasswordBox.Password = vm.NasPassword ?? string.Empty;
                    _isSyncingNasPassword = false;
                }
                if (EasyWizardNasPasswordBox != null && EasyWizardNasPasswordBox.Password != (vm.EasyWizardNasPassword ?? string.Empty))
                {
                    _isSyncingEasyWizardNasPassword = true;
                    EasyWizardNasPasswordBox.Password = vm.EasyWizardNasPassword ?? string.Empty;
                    _isSyncingEasyWizardNasPassword = false;
                }
                vm.PropertyChanged -= MainViewModel_PropertyChanged;
                vm.PropertyChanged += MainViewModel_PropertyChanged;
            }
        }

        private void HandleRequestScrollToBottom()
        {
            Dispatcher.InvokeAsync(() =>
            {
                if (RobocopyLogListBox != null && RobocopyLogListBox.Items.Count > 0)
                {
                    RobocopyLogListBox.ScrollIntoView(RobocopyLogListBox.Items[RobocopyLogListBox.Items.Count - 1]);
                }
            });
        }

        private void MainViewModel_PropertyChanged(object? sender, PropertyChangedEventArgs e)
        {
            if (sender is not MainViewModel vm) return;

            if (e.PropertyName == nameof(MainViewModel.NasPassword) && NasPasswordBox != null)
            {
                if (_isSyncingNasPassword) return;
                string next = vm.NasPassword ?? string.Empty;
                if (NasPasswordBox.Password != next)
                {
                    _isSyncingNasPassword = true;
                    NasPasswordBox.Password = next;
                    _isSyncingNasPassword = false;
                }
            }
            else if (e.PropertyName == nameof(MainViewModel.EasyWizardNasPassword) && EasyWizardNasPasswordBox != null)
            {
                if (_isSyncingEasyWizardNasPassword) return;
                string next = vm.EasyWizardNasPassword ?? string.Empty;
                if (EasyWizardNasPasswordBox.Password != next)
                {
                    _isSyncingEasyWizardNasPassword = true;
                    EasyWizardNasPasswordBox.Password = next;
                    _isSyncingEasyWizardNasPassword = false;
                }
            }
        }

        private void MainWindow_StateChanged(object? sender, EventArgs e)
        {
            if (WindowState == WindowState.Minimized && DataContext is MainViewModel vm && vm.IsMinimizeToTrayEnabled)
            {
                HideToTray(vm);
            }
        }

        private void MainWindow_Closing(object? sender, CancelEventArgs e)
        {
            if (!_isExitingFromTray && DataContext is MainViewModel vm && vm.IsMinimizeToTrayEnabled)
            {
                e.Cancel = true;
                HideToTray(vm);
            }
            else
            {
                if (DataContext is MainViewModel mainVm)
                {
                    mainVm.CleanupResourcesOnShutdown();
                }
            }
        }

        public void HideToTray(MainViewModel vm)
        {
            vm.FlushAutoSaveIfPending(stopTimer: false);
            Hide();
            vm.TrayNotifier?.NotifyMinimizedToTray();
        }

        public void RestoreFromTray()
        {
            Show();
            WindowState = WindowState.Normal;
            Activate();
            Focus();
        }

        public void ExitApplicationFromTray()
        {
            _isExitingFromTray = true;
            if (DataContext is MainViewModel vm)
            {
                vm.CleanupResourcesOnShutdown();
            }
            Application.Current.Shutdown();
        }

        private void DestinationTextBox_LostFocus(object sender, RoutedEventArgs e)
        {
            if (DataContext is MainViewModel vm)
            {
                vm.NormalizeDestinationPath();
            }
        }

        private void NasPasswordBox_PasswordChanged(object sender, RoutedEventArgs e)
        {
            if (_isSyncingNasPassword) return;
            if (DataContext is MainViewModel vm && sender is System.Windows.Controls.PasswordBox pb)
            {
                _isSyncingNasPassword = true;
                vm.NasPassword = pb.Password;
                _isSyncingNasPassword = false;
            }
        }

        private void EasyWizardNasPasswordBox_PasswordChanged(object sender, RoutedEventArgs e)
        {
            if (_isSyncingEasyWizardNasPassword) return;
            if (DataContext is MainViewModel vm && sender is System.Windows.Controls.PasswordBox pb)
            {
                _isSyncingEasyWizardNasPassword = true;
                vm.EasyWizardNasPassword = pb.Password;
                _isSyncingEasyWizardNasPassword = false;
            }
        }
    }
}
