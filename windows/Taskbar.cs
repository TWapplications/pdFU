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
        // Off: Windows is set to keep no recent files, so it shows no list (Settings in pdFU says so)
        public static bool Off;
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
            if (put > 0) Off = list.AppendCategory("Recent", (IObjectArray)some) == unchecked((int)0x80070005);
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
                var hand = new Hand { Plain = true }; IntPtr source = Marshal.GetComInterfaceForObject(hand, typeof(IDropSource)); int r; uint did;
                try { r = SHDoDragDrop(window, d, source, 1, out did); } finally { Marshal.Release(source); }       // 1: a copy, never a move
                if (r < 0) Marshal.ThrowExceptionForHR(r);
                return r == 0x40100 && did != 0 ? "dropped" : "cancelled";
            } finally { Marshal.Release(d); }
        }
        // A tab pulled out of the row. Over a program that takes files: a copy goes there, as with the button. Let go anywhere else, the
        // desktop too: that is for a window of its own, so nothing is dropped there. With no file (it isn't ready, or there is something
        // to ask first) nothing can take it, but where it was let go is known all the same
        public class End { public string What; public MainWindow To; public System.Drawing.Point At; }
        public static End Tab(MainWindow from, string file) {
            var hand = new Hand { From = from, Bare = file == null }; System.Windows.Forms.Application.OleRequired();
            if (GetAsyncKeyState(Native.GetSystemMetricsForDpi(23, 96) != 0 ? 2 : 1) >= 0) { hand.LetGo(); if (hand.What == "") hand.What = "app"; return hand.Result(); }
            Guid item = new Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), handler = new Guid("B8C0BD9F-ED24-455c-83E6-D5390C4FE8C4"), data = new Guid("0000010e-0000-0000-C000-000000000046");
            IntPtr d = IntPtr.Zero, source = Marshal.GetComInterfaceForObject(hand, typeof(IDropSource));
            try {
                uint did = 0; int r;
                if (file != null) {
                    SHCreateItemFromParsingName(file, IntPtr.Zero, ref item, out IItem it); it.BindToHandler(IntPtr.Zero, ref handler, ref data, out d);
                    hand.Data = (System.Runtime.InteropServices.ComTypes.IDataObject)Marshal.GetObjectForIUnknown(d);
                    r = SHDoDragDrop(from.Handle, d, source, 1, out did);
                } else {
                    var none = new System.Windows.Forms.DataObject("pdFU tab", "tab");
                    d = Marshal.GetComInterfaceForObject(none, typeof(System.Runtime.InteropServices.ComTypes.IDataObject));
                    r = DoDragDrop(d, source, 1, out did);
                }
                if (r < 0) Marshal.ThrowExceptionForHR(r);
                if (hand.What == "") hand.What = did != 0 ? "dropped" : file == null ? "app" : "none";
                return hand.Result();
            } finally { if (d != IntPtr.Zero) Marshal.Release(d); Marshal.Release(source); }
        }

        [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
        class Hand : IDropSource {
            public MainWindow From; public bool Bare, Plain; public string What = ""; MainWindow to; System.Drawing.Point at;
            public System.Runtime.InteropServices.ComTypes.IDataObject Data;
            public End Result() => new End { What = What, To = to, At = at };
            // what is under the mouse → 'own': the tab's window, 'window': another of pdFU's, 'desktop', or '' for anything else
            string Under() {
                GetCursorPos(out var p); at = p; var w = GetAncestor(WindowFromPoint(p), 2);
                to = MainWindow.All.FirstOrDefault((x) => x.Handle == w); if (to != null) return to == From ? "own" : "window";
                var n = new StringBuilder(64); GetClassName(w, n, 64); var c = n.ToString();
                return c == "Progman" || c == "WorkerW" ? "desktop" : "";
            }
            public void LetGo() { What = Under(); }
            // the keyboard is with the web part, so Windows doesn't notice Esc here by itself
            public Hand() { GetAsyncKeyState(27); }
            public int QueryContinueDrag(int esc, uint keys) {
                if (esc != 0 || GetAsyncKeyState(27) != 0) { What = "cancelled"; return 0x40101; }
                if ((keys & 3) != 0) return 0;
                if (Plain) return 0x40100;
                LetGo(); return What == "" ? 0x40100 : 0x40101;                // only another program gets the file
            }
            public int GiveFeedback(uint effect) {
                if (Plain) return 0x40102;
                var under = Under(); if (under == "" && effect != 0) return 0x40102;        // Windows' own cursor for a copy
                Say(under == "own" ? null : under == "window" ? "Move to this window" : Bare && under == "" ? null : "Open in its own window");
                SetCursor(LoadCursor(IntPtr.Zero, (IntPtr)32512)); return 0;
            }
            // the words beside the picture being dragged; where Windows doesn't take them there are none
            void Say(string words) {
                if (Data == null) return;
                try {
                    var f = new System.Runtime.InteropServices.ComTypes.FORMATETC { cfFormat = (short)RegisterClipboardFormat("DropDescription"), dwAspect = System.Runtime.InteropServices.ComTypes.DVASPECT.DVASPECT_CONTENT, lindex = -1, tymed = System.Runtime.InteropServices.ComTypes.TYMED.TYMED_HGLOBAL };
                    var m = new System.Runtime.InteropServices.ComTypes.STGMEDIUM { tymed = System.Runtime.InteropServices.ComTypes.TYMED.TYMED_HGLOBAL, unionmember = Marshal.AllocHGlobal(1044) };
                    Marshal.Copy(new byte[1044], 0, m.unionmember, 1044); Marshal.WriteInt32(m.unionmember, words == null ? -1 : 2);        // -1: none, 2: an arrow
                    if (words != null) Marshal.Copy(words.ToCharArray(), 0, m.unionmember + 4, words.Length);
                    Data.SetData(ref f, ref m, true);
                    var w = new System.Runtime.InteropServices.ComTypes.FORMATETC { cfFormat = (short)RegisterClipboardFormat("DragWindow"), dwAspect = System.Runtime.InteropServices.ComTypes.DVASPECT.DVASPECT_CONTENT, lindex = -1, tymed = System.Runtime.InteropServices.ComTypes.TYMED.TYMED_HGLOBAL };
                    Data.GetData(ref w, out var got); var l = GlobalLock(got.unionmember); var h = (IntPtr)Marshal.ReadInt32(l); GlobalUnlock(got.unionmember); ReleaseStgMedium(ref got);
                    SendMessage(h, 0x403, IntPtr.Zero, IntPtr.Zero);
                } catch (Exception) { /* no picture to write beside */ }
            }
        }
        [ComImport, Guid("00000121-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComVisible(true)]
        interface IDropSource { [PreserveSig] int QueryContinueDrag(int esc, uint keys); [PreserveSig] int GiveFeedback(uint effect); }
        [DllImport("ole32.dll")] static extern int DoDragDrop(IntPtr data, IntPtr source, uint may, out uint did);
        [DllImport("ole32.dll")] static extern void ReleaseStgMedium(ref System.Runtime.InteropServices.ComTypes.STGMEDIUM m);
        [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr h);
        [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr h);
        [DllImport("user32.dll")] static extern bool GetCursorPos(out System.Drawing.Point p);
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(System.Drawing.Point p);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr w, uint which);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterClipboardFormat(string name);
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr w, int m, IntPtr a, IntPtr b);
        [DllImport("user32.dll")] static extern IntPtr SetCursor(IntPtr c);
        [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr module, IntPtr name);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("shell32.dll")] static extern int SHDoDragDrop(IntPtr w, IntPtr data, IntPtr source, uint may, out uint did);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string path, IntPtr bc, ref Guid iid, out IItem item);
        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IItem { void BindToHandler(IntPtr bc, ref Guid h, ref Guid iid, out IntPtr v); }
    }
}
