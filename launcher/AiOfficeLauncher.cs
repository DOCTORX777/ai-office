// AI OFFICE.exe: opens the app. A real program (unlike a script shortcut) can be pinned to the taskbar.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("AI OFFICE")]
[assembly: AssemblyProduct("AI OFFICE")]

internal static class AiOfficeLauncher
{
    [STAThread]
    private static void Main()
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string app = Path.Combine(root, "AionUi");
        string electron = Path.Combine(app, @"node_modules\electron\dist\electron.exe");
        string backend = Path.Combine(root, @"AionCore\target\release\aioncore.exe");
        if (!File.Exists(backend)) backend = Path.Combine(root, @"AionCore\target\debug\aioncore.exe");

        if (!File.Exists(electron) || !File.Exists(backend) || !File.Exists(Path.Combine(app, @"out\main\index.js")))
        {
            MessageBox.Show("Nao encontrei os arquivos do AI OFFICE em " + root + ". O app precisa ser compilado novamente.",
                "AI OFFICE", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        var start = new ProcessStartInfo(electron, ".") { WorkingDirectory = app, UseShellExecute = false };
        start.EnvironmentVariables["AIONUI_BACKEND_BIN"] = backend;
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
        Process.Start(start);
    }
}
