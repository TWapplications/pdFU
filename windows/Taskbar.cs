using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

namespace PdFU {
    // Right-click on pdFU's taskbar icon: the recent files, as pdFU's own list has them. A click starts pdFU with the file, and
    // the pdFU that is open takes it as a new tab. A file can be pinned there; Windows keeps those itself
    static class Taskbar {
        // → the ones the person took off the list there: Windows refuses to have them back, and they leave pdFU's list too
        public static List<string> Show(List<string> files) {
            var list = (ICustomDestinationList)new DestinationList(); var arrays = typeof(IObjectArray).GUID; var gone = new List<string>();
            list.BeginList(out uint _, ref arrays, out object removed);
            if (removed is IObjectArray r) {
                r.GetCount(out uint n); var links = typeof(IShellLinkW).GUID;
                for (uint i = 0; i < n; i++) { r.GetAt(i, ref links, out object o); if (o is IShellLinkW l) { var a = new StringBuilder(2048); l.GetArguments(a, a.Capacity); gone.Add(a.ToString().Trim('"')); } }
            }
            var some = (IObjectCollection)new ObjectCollection(); int put = 0;
            foreach (var f in files.Where((f) => !gone.Contains(f, StringComparer.OrdinalIgnoreCase))) { some.AddObject(Link(f)); put++; }
            // refused when Windows is set to show no recent files at all: then there is no list
            if (put > 0) list.AppendCategory("Recent", (IObjectArray)some);
            list.CommitList();                                   // none: an empty list of our own, or Windows shows one it kept itself
            if (files.Count == 0) try { ((IApplicationDestinations)new Destinations()).RemoveAllDestinations(); } catch (Exception) { /* it kept none */ }
            return gone;
        }
        static object Link(string file) {
            var l = (IShellLinkW)new ShellLink(); var pdf = file.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase);
            l.SetPath(Setup.Exe); l.SetArguments("\"" + file + "\""); l.SetIconLocation(Setup.Exe, 0);
            l.SetDescription(file.Length > 250 ? "…" + file.Substring(file.Length - 249) : file);
            var title = new PropVariant { Kind = 31, Text = Marshal.StringToCoTaskMemUni(pdf ? Path.GetFileNameWithoutExtension(file) : Path.GetFileName(file)) };
            var key = new PropertyKey { Set = new Guid("F29F85E0-4FF9-1068-AB91-08002B27B3D9"), Id = 2 };
            try { var s = (IPropertyStore)l; s.SetValue(ref key, ref title); s.Commit(); } finally { Marshal.FreeCoTaskMem(title.Text); }
            return l;
        }

        [StructLayout(LayoutKind.Sequential, Pack = 4)] struct PropertyKey { public Guid Set; public uint Id; }
        [StructLayout(LayoutKind.Explicit, Size = 24)] struct PropVariant { [FieldOffset(0)] public ushort Kind; [FieldOffset(8)] public IntPtr Text; }
        [ComImport, Guid("77f10cf0-3db5-4966-b520-b7c54fd35ed6")] class DestinationList { }
        [ComImport, Guid("2d3468c1-36a7-43b6-ac24-d3f02fd9607a")] class ObjectCollection { }
        [ComImport, Guid("86c14003-4d6b-4ef3-a7b4-0506663b2e68")] class Destinations { }
        [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
        [ComImport, Guid("6332debf-87b5-4670-90c0-5e57b408a49e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface ICustomDestinationList {
            void SetAppID([MarshalAs(UnmanagedType.LPWStr)] string id);
            void BeginList(out uint slots, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object removed);
            [PreserveSig] int AppendCategory([MarshalAs(UnmanagedType.LPWStr)] string name, IObjectArray items);
            void AppendKnownCategory(int which); void AddUserTasks(IObjectArray items); void CommitList();
            void GetRemovedDestinations(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object removed);
            void DeleteList([MarshalAs(UnmanagedType.LPWStr)] string id); void AbortList();
        }
        [ComImport, Guid("92CA9DCD-5622-4bba-A805-5E9F541BD8C9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IObjectArray { void GetCount(out uint n); void GetAt(uint i, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object item); }
        [ComImport, Guid("5632b1a4-e38a-400a-928a-d4cd63230295"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IObjectCollection {
            void GetCount(out uint n); void GetAt(uint i, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object item);
            void AddObject([MarshalAs(UnmanagedType.IUnknown)] object item); void AddFromArray(IObjectArray all); void RemoveObjectAt(uint i); void Clear();
        }
        [ComImport, Guid("12337d35-94c6-48a0-bce7-6a9c69d4d600"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IApplicationDestinations { void SetAppID([MarshalAs(UnmanagedType.LPWStr)] string id); void RemoveDestination([MarshalAs(UnmanagedType.IUnknown)] object item); void RemoveAllDestinations(); }
        [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IPropertyStore { void GetCount(out uint n); void GetAt(uint i, out PropertyKey k); void GetValue(ref PropertyKey k, out PropVariant v); void SetValue(ref PropertyKey k, ref PropVariant v); void Commit(); }
        [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellLinkW {
            void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, IntPtr found, uint flags); void GetIDList(out IntPtr l); void SetIDList(IntPtr l);
            void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
            void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
            void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
            void GetHotkey(out ushort k); void SetHotkey(ushort k); void GetShowCmd(out int c); void SetShowCmd(int c);
            void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder s, int n, out int i); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
            void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r); void Resolve(IntPtr w, uint flags); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
        }
    }

    // The PDF dragged out of pdFU into an email, a folder or a website: the same thing Explorer hands over for a file
    static class DragOut {
        // → 'dropped', 'cancelled', or 'late': the mouse button was let go before the file was there
        public static string Go(IntPtr window, string file) {
            if (GetAsyncKeyState(Native.GetSystemMetricsForDpi(23, 96) != 0 ? 2 : 1) >= 0) return "late";
            System.Windows.Forms.Application.OleRequired();
            Guid item = new Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), handler = new Guid("B8C0BD9F-ED24-455c-83E6-D5390C4FE8C4"), data = new Guid("0000010e-0000-0000-C000-000000000046");
            SHCreateItemFromParsingName(file, IntPtr.Zero, ref item, out IItem it); it.BindToHandler(IntPtr.Zero, ref handler, ref data, out IntPtr d);
            try {
                int r = SHDoDragDrop(window, d, IntPtr.Zero, 1, out uint did);       // 1: a copy, never a move
                if (r < 0) Marshal.ThrowExceptionForHR(r);
                return r == 0x40100 && did != 0 ? "dropped" : "cancelled";
            } finally { Marshal.Release(d); }
        }
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("shell32.dll")] static extern int SHDoDragDrop(IntPtr w, IntPtr data, IntPtr source, uint may, out uint did);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string path, IntPtr bc, ref Guid iid, out IItem item);
        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IItem { void BindToHandler(IntPtr bc, ref Guid h, ref Guid iid, out IntPtr v); }
    }
}
