using System;

namespace RoboBackupStudio
{
    public static class Program
    {
        [STAThread]
        public static void Main(string[] args)
        {
            try
            {
                System.Text.Encoding.RegisterProvider(System.Text.CodePagesEncodingProvider.Instance);
            }
            catch { }

            AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            {
                var ex = e.ExceptionObject as Exception;
                App.LogAppEvent($"[Process Unhandled Exception] {ex}");
            };

            try
            {
                var cliOptions = Core.RoboHeadlessCliRunner.ParseArgs(args);
                if (cliOptions.IsCliMode)
                {
                    Environment.ExitCode = Core.RoboHeadlessCliRunner.Run(cliOptions);
                    return;
                }

                var app = new App();
                app.Run();
            }
            catch (Exception ex)
            {
                App.LogAppEvent($"[WPF Application Startup Error] {ex}");
            }
        }
    }
}
