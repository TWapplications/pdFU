using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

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
        // 0 = the message was made (or sent), 1 = closed without sending, anything else = no email program could take it
        public static Task<int> Send(IntPtr owner, string file, string subject) {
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
