using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace PdFU {
    static class Native {
        public const int WM_NCCALCSIZE = 0x83, WM_NCHITTEST = 0x84, HTTOP = 12, HTTOPLEFT = 13, HTTOPRIGHT = 14;
        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] public struct MARGINS { public int Left, Right, Top, Bottom; }
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
        [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(uint process);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int index, uint dpi);
        [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] public static extern int StrCmpLogicalW(string a, string b);
        [DllImport("dwmapi.dll")] public static extern int DwmExtendFrameIntoClientArea(IntPtr w, ref MARGINS m);
        [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr w, int attribute, ref int value, int size);
        [DllImport("shell32.dll")] public static extern void SHChangeNotify(int what, uint flags, IntPtr a, IntPtr b);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SetCurrentProcessExplicitAppUserModelID(string id);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetNamedPipeServerProcessId(SafePipeHandle pipe, out uint id);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetCurrentPackageFullName(ref int length, IntPtr name);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetLongPathName(string shorter, System.Text.StringBuilder longer, int size);
        // C:\\Users\\RUNNER~1 → its real name (the browser part refuses the short ones)
        public static string LongName(string path) { var b = new System.Text.StringBuilder(4096); int n = GetLongPathName(path, b, 4096); return n > 0 && n < 4096 ? b.ToString() : path; }
        public static bool FromStore() { int n = 0; try { return GetCurrentPackageFullName(ref n, IntPtr.Zero) != 15700; } catch (EntryPointNotFoundException) { return false; } }
    }

    // Windows' own Open, Save and Choose folder windows
    static class Pick {
        public class Kind { public string Name; public string[] Ext; }
        const uint FOLDERS = 0x20, FILESYSTEM = 0x40, MANY = 0x200, MUST_EXIST = 0x1000, PATH_EXISTS = 0x800, OVERWRITE = 0x2, NO_CHANGE_DIR = 0x8;

        public static List<string> Open(IntPtr owner, bool many, List<Kind> kinds, string start) => Show(new FileOpenDialog(), owner, FILESYSTEM | MUST_EXIST | NO_CHANGE_DIR | (many ? MANY : 0), kinds, start, null);
        public static string Folder(IntPtr owner, string start) => Show(new FileOpenDialog(), owner, FOLDERS | FILESYSTEM | PATH_EXISTS | NO_CHANGE_DIR, null, start, null).FirstOrDefault();
        public static string Save(IntPtr owner, string name, List<Kind> kinds, string start) => Show(new FileSaveDialog(), owner, FILESYSTEM | OVERWRITE | PATH_EXISTS | NO_CHANGE_DIR, kinds, start, name).FirstOrDefault();

        static List<string> Show(object made, IntPtr owner, uint options, List<Kind> kinds, string start, string name) {
            var d = (IFileDialog)made; var got = new List<string>();
            d.GetOptions(out uint had); d.SetOptions(had | options);
            if (kinds != null && kinds.Count > 0) {
                var specs = kinds.Select((k) => { var p = string.Join(";", k.Ext.Select((e) => "*" + e)); return new Spec { Name = $"{k.Name} ({p})", Pattern = p }; }).ToArray();
                d.SetFileTypes((uint)specs.Length, specs);
                var ext = kinds[0].Ext.FirstOrDefault();
                if (name != null && ext != null) d.SetDefaultExtension(ext.TrimStart('.'));
            }
            if (!string.IsNullOrEmpty(name)) d.SetFileName(name);
            if (start != null) {
                var folder = System.IO.Directory.Exists(start) ? start : System.IO.Path.GetDirectoryName(start);
                var iid = typeof(IShellItem).GUID;
                if (folder != null && SHCreateItemFromParsingName(folder, IntPtr.Zero, ref iid, out IShellItem at) == 0) d.SetFolder(at);
            }
            if (d.Show(owner) != 0) return got;                       // cancelled
            if (d is IFileOpenDialog o && (options & MANY) != 0) {
                o.GetResults(out IShellItemArray all); all.GetCount(out uint n);
                for (uint i = 0; i < n; i++) { all.GetItemAt(i, out IShellItem it); it.GetDisplayName(0x80058000, out string p); got.Add(p); }
            } else { d.GetResult(out IShellItem it); it.GetDisplayName(0x80058000, out string p); got.Add(p); }
            return got;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Spec { [MarshalAs(UnmanagedType.LPWStr)] public string Name; [MarshalAs(UnmanagedType.LPWStr)] public string Pattern; }
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string path, IntPtr bc, ref Guid iid, out IShellItem item);
        [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class FileOpenDialog { }
        [ComImport, Guid("C0B4E2F3-BA21-4773-8DBA-335EC946EB8B")] class FileSaveDialog { }
        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItem {
            void BindToHandler(IntPtr bc, ref Guid h, ref Guid iid, out IntPtr v); void GetParent(out IShellItem p);
            void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name); void GetAttributes(uint mask, out uint a); void Compare(IShellItem o, uint hint, out int order);
        }
        [ComImport, Guid("B63EA76D-1F85-456F-A19C-48159EFA858B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItemArray {
            void BindToHandler(IntPtr bc, ref Guid h, ref Guid iid, out IntPtr v); void GetPropertyStore(int f, ref Guid iid, out IntPtr v);
            void GetPropertyDescriptionList(IntPtr key, ref Guid iid, out IntPtr v); void GetAttributes(int f, uint mask, out uint a);
            void GetCount(out uint n); void GetItemAt(uint i, out IShellItem item);
        }
        [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFileDialog {
            [PreserveSig] int Show(IntPtr owner);
            void SetFileTypes(uint n, [MarshalAs(UnmanagedType.LPArray)] Spec[] specs); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i);
            void Advise(IntPtr e, out uint c); void Unadvise(uint c); void SetOptions(uint o); void GetOptions(out uint o);
            void SetDefaultFolder(IShellItem i); void SetFolder(IShellItem i); void GetFolder(out IShellItem i); void GetCurrentSelection(out IShellItem i);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
            void GetResult(out IShellItem i); void AddPlace(IShellItem i, int where); void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string e);
            void Close(int hr); void SetClientGuid(ref Guid g); void ClearClientData(); void SetFilter(IntPtr f);
        }
        [ComImport, Guid("d57c7288-d4ad-4768-be02-9d969532d960"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFileOpenDialog {
            [PreserveSig] int Show(IntPtr owner);
            void SetFileTypes(uint n, IntPtr specs); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i);
            void Advise(IntPtr e, out uint c); void Unadvise(uint c); void SetOptions(uint o); void GetOptions(out uint o);
            void SetDefaultFolder(IShellItem i); void SetFolder(IShellItem i); void GetFolder(out IShellItem i); void GetCurrentSelection(out IShellItem i);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
            void GetResult(out IShellItem i); void AddPlace(IShellItem i, int where); void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string e);
            void Close(int hr); void SetClientGuid(ref Guid g); void ClearClientData(); void SetFilter(IntPtr f);
            void GetResults(out IShellItemArray all); void GetSelectedItems(out IShellItemArray all);
        }
    }
}
