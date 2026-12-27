using System;
using System.Collections.Specialized;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace PdFU {
    // A new message in the person's own email program with the PDF attached. Nothing is sent until they press Send there.
    static class Mail {
        static readonly string Temp = Path.Combine(Native.LongName(Program.Data), "Mail");
        // a place for the copy that is attached; the email program needs it a while, so it goes a day later
        public static string NewFile(string name) {
            foreach (var c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '_');
            if (name.Length > 120) name = name.Substring(0, 110) + Path.GetExtension(name);
            var dir = Path.Combine(Temp, Guid.NewGuid().ToString("N")); Directory.CreateDirectory(dir);
            var f = Path.Combine(dir, name); File.WriteAllBytes(f, new byte[0]);
            return f;
        }
        public static bool Ours(string path) => Path.GetFullPath(path).StartsWith(Temp + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
        public static void CleanUp() {
            try { foreach (var d in new DirectoryInfo(Temp).GetDirectories()) if (d.CreationTimeUtc < DateTime.UtcNow.AddDays(-1)) d.Delete(true); } catch (Exception) { /* in use, or none */ }
        }
        // Settings, Privacy, Clear: all of them now → how many are still in use by the email program
        public static int Forget() {
            int left = 0;
            try { foreach (var d in new DirectoryInfo(Temp).GetDirectories()) try { d.Delete(true); } catch (Exception) { left++; } } catch (DirectoryNotFoundException) { /* none */ }
            return left;
        }
        // Outlook (classic) can be asked itself: it attaches the file also when Windows' own way (below) finds no program for it
        static string Outlook() {
            foreach (var hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
                foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
                    try {
                        using (var k = RegistryKey.OpenBaseKey(hive, view))
                        using (var o = k.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\OUTLOOK.EXE")) {
                            var exe = (o?.GetValue(null) as string)?.Trim('"');
                            if (!string.IsNullOrEmpty(exe) && File.Exists(exe)) return exe;
                        }
                    } catch (Exception) { /* not allowed to look: as if it isn't there */ }
            return null;
        }
        public static bool WithOutlook(string file) {
            var exe = Outlook(); if (exe == null) return false;
            try { using (Process.Start(new ProcessStartInfo(exe, "/c ipm.note /a \"" + file + "\"") { UseShellExecute = false })) return true; } catch (Exception) { return false; }
        }
        // the file itself on the clipboard, as Copy in Explorer does: to paste into an email, a chat or a folder (on the window's own thread)
        public static bool Copy(string file) {
            try { Clipboard.SetFileDropList(new StringCollection { file }); return true; } catch (ExternalException) { return false; }      // another program is holding it
        }
        // an empty message in whatever does the person's email, the web page of one too
        public static bool Blank(string subject) {
            try { using (Process.Start(new ProcessStartInfo("mailto:?subject=" + Uri.EscapeDataString(subject)) { UseShellExecute = true })) return true; } catch (Exception) { return false; }
        }
        // 0 = the message was made (or sent), 1 = closed without sending, anything else = no email program could take it
        // Is there a program that takes messages this way? Without one Windows shows a notice of its own and waits for it to be closed
        static bool Taker() {
            foreach (var hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
                try {
                    using (var k = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64))
                    using (var mail = k.OpenSubKey(@"SOFTWARE\Clients\Mail")) {
                        var name = mail?.GetValue(null) as string; if (string.IsNullOrEmpty(name)) continue;
                        foreach (var at in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
                            using (var h = RegistryKey.OpenBaseKey(at, RegistryView.Registry64))
                            using (var c = h.OpenSubKey(@"SOFTWARE\Clients\Mail\" + name))
                                if (c?.GetValue("DLLPathEx") != null || c?.GetValue("DLLPath") != null) return true;
                        return false;
                    }
                } catch (Exception) { /* can't look: let Windows try */ return true; }
            return false;
        }
        public static Task<int> Send(IntPtr owner, string file, string subject) {
            if (!Taker()) return Task.FromResult(2);
            var done = new TaskCompletionSource<int>();
            var t = new System.Threading.Thread(() => {
                IntPtr f = IntPtr.Zero;
                try {
                    var d = new FileDesc { position = -1, path = file, name = Path.GetFileName(file) };
                    f = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(FileDesc)));
                    Marshal.StructureToPtr(d, f, false);
                    var m = new Message { subject = subject, fileCount = 1, files = f };
                    done.SetResult(MAPISendMailW(IntPtr.Zero, owner, ref m, 0x1 | 0x8, 0));      // sign in if needed, show the message
                } catch (Exception) { done.TrySetResult(2); }
                finally { if (f != IntPtr.Zero) { Marshal.DestroyStructure(f, typeof(FileDesc)); Marshal.FreeHGlobal(f); } }
            }) { IsBackground = true };
            t.SetApartmentState(System.Threading.ApartmentState.STA); t.Start();
            return done.Task;
        }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Message {
            public int reserved; public string subject, text, type, date, conversation; public int flags; public IntPtr from; public int toCount; public IntPtr to; public int fileCount; public IntPtr files;
        }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct FileDesc { public int reserved, flags, position; public string path, name; public IntPtr type; }
        [DllImport("mapi32.dll", CharSet = CharSet.Unicode)] static extern int MAPISendMailW(IntPtr session, IntPtr owner, ref Message m, int flags, int reserved);
    }
}
