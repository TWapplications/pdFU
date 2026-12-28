using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace PdFU {
    static class Program {
        public static readonly string Data = Environment.GetEnvironmentVariable("PDFU_TEST_DATA")
            ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "pdFU");
        // one window per Windows sign-in (and per data folder, so a test never talks to the real one)
        static readonly string Me = "pdFU." + WindowsIdentity.GetCurrent().User.Value + "." + System.Diagnostics.Process.GetCurrentProcess().SessionId
            + (Environment.GetEnvironmentVariable("PDFU_TEST_DATA") == null ? "" : ".test");

        [STAThread]
        static int Main(string[] args) {
            if (args.Contains("--unregister")) { Setup.Unregister(); return 0; }
            if (args.Contains("--register")) { Setup.Register(); return 0; }
            var files = args.Where((a) => !a.StartsWith("--")).Select(Full).Where((f) => f != null).ToList();
            var job = Jobs.FirstOrDefault(args.Contains) ?? "";       // from the right-click menu in Explorer
            using (var first = new Mutex(true, Me, out bool mine)) {
                // Windows starts pdFU once for each file selected: the later ones hand their file to the first and leave
                if (!mine && Send(job, files)) return 0;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Directory.CreateDirectory(Data); Mail.CleanUp(); if (mine) Paper.CleanUp();
                var w = new MainWindow(); w.Take(job, files); w.Show();
                if (mine) Listen();
                if (MainWindow.All.Count > 0) Application.Run();          // until the last window is closed
                GC.KeepAlive(first);
            }
            return 0;
        }

        static readonly string[] Jobs = { "--combine", "--print", "--topdf" };
        static string Full(string f) { try { return Native.LongName(Path.GetFullPath(f)); } catch { return null; } }

        static bool Send(string job, List<string> files) {
            for (int i = 0; i < 20; i++) {
                try {
                    using (var p = new NamedPipeClientStream(".", Me, PipeDirection.Out)) {
                        p.Connect(500);
                        if (Native.GetNamedPipeServerProcessId(p.SafePipeHandle, out uint id)) Native.AllowSetForegroundWindow(id);
                        var b = Encoding.UTF8.GetBytes(job + "\n" + string.Join("\n", files) + "\n");
                        p.Write(b, 0, b.Length); p.Flush();
                        return true;
                    }
                } catch (Exception e) when (e is TimeoutException || e is IOException || e is UnauthorizedAccessException) { Thread.Sleep(100); }
            }
            return false;                               // the first window isn't answering: open one of our own
        }

        static void Listen() {
            var onlyMe = new PipeSecurity();
            onlyMe.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User, PipeAccessRights.FullControl, AccessControlType.Allow));
            for (int k = 0; k < 4; k++) {               // several can arrive in the same instant
                new Thread(() => {
                    for (; ; ) {
                        try {
                            using (var p = new NamedPipeServerStream(Me, PipeDirection.In, 16, PipeTransmissionMode.Byte, PipeOptions.None, 0, 0, onlyMe)) {
                                p.WaitForConnection();
                                string text;
                                using (var r = new StreamReader(p, Encoding.UTF8)) text = r.ReadToEnd();
                                var lines = text.Split('\n');         // first what to do with them, then the files
                                MainWindow.Arrived(Jobs.Contains(lines[0]) ? lines[0] : "", lines.Skip(1).Where((f) => f.Length > 0).ToList());
                            }
                        } catch (Exception) { Thread.Sleep(50); }
                    }
                }) { IsBackground = true }.Start();
            }
        }
    }
}
