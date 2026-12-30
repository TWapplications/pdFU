using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PdFU {
    // pdFU's window: the same pdFU as on the web, filling all of it (title bar included), with Windows doing files and email.
    // A tab can have a window of its own: they are all this program's, and share one pdFU (settings, recent files, open files).
    class MainWindow : Form {
        public static readonly List<MainWindow> All = new List<MainWindow>();       // the one used last comes first; other threads look too: lock it
        static int count; readonly int number = ++count;
        string tab, tabFile;                                  // the tab this window was opened for (pdFU's name for it), and its file
        const string Home = "https://twapplications.github.io/pdFU/";
        readonly string page;                                 // pdFU's address; the tests use a copy on this computer
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        readonly List<string> waiting = new List<string>();   // files for pdFU, until it is ready for them
        readonly List<string> gone = new List<string>();      // asked for (on the taskbar, say) but not there any more
        // "Combine", "Print" and "Turn into a PDF" in Explorer: Windows starts pdFU once per file, so wait until no more come
        readonly Dictionary<string, List<string>> jobs = new Dictionary<string, List<string>>();
        readonly Timer together = new Timer { Interval = 200 }, wholeJob = new Timer { Interval = 1000 };
        readonly Timer hourly = new Timer { Interval = 3600 * 1000 };        // copies for email go after a day, also when pdFU stays open
        readonly Timer noAnswer = new Timer { Interval = 4000 };
        bool ready, mayClose, asked;

        public MainWindow(MainWindow from = null, Point? at = null) {
            var test = Environment.GetEnvironmentVariable("PDFU_TEST_PAGE");
            page = test != null && test.StartsWith("http://127.0.0.1:") ? test : Home;
            Text = "pdFU"; Icon = Icon.ExtractAssociatedIcon(Setup.Exe);
            MinimumSize = new Size(480, 360); StartPosition = FormStartPosition.Manual;
            Recall(); if (from != null) Beside(from, at);
            lock (All) All.Insert(0, this);
            Activated += (s, e) => { lock (All) if (All.Remove(this)) All.Insert(0, this); };
            Controls.Add(web);
            together.Tick += (s, e) => { together.Stop(); Hand(); };
            wholeJob.Tick += (s, e) => { wholeJob.Stop(); Do(); };
            hourly.Tick += (s, e) => Mail.CleanUp(); hourly.Start();
            noAnswer.Tick += (s, e) => { noAnswer.Stop(); if (asked) Unanswered(); };
            Shown += async (s, e) => { try { await Begin(); } catch (Exception x) { Trouble(x); } };
        }

        static Task<CoreWebView2Environment> shared;
        async Task Begin() {
            if (shared == null || shared.IsFaulted) {
                var o = new CoreWebView2EnvironmentOptions { AreBrowserExtensionsEnabled = false };
                if (page != Home) o.AdditionalBrowserArguments = "--remote-debugging-port=9333";      // the tests look inside
                shared = CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Data, "Web"), o);
            }
            await web.EnsureCoreWebView2Async(await shared);
            var w = web.CoreWebView2; var s = w.Settings;
            s.IsNonClientRegionSupportEnabled = true;          // the page's title bar drags the window; its buttons are real ones
            s.IsStatusBarEnabled = false; s.IsSwipeNavigationEnabled = false;
            s.IsGeneralAutofillEnabled = false; s.IsPasswordAutosaveEnabled = false;
            s.AreDevToolsEnabled = page != Home; s.AreHostObjectsAllowed = false;
            w.WebMessageReceived += Asked;
            w.PermissionRequested += (x, e) => {
                bool ours = OurSite(e.Uri) && (e.PermissionKind == CoreWebView2PermissionKind.FileReadWrite || e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead);
                e.State = ours ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny; e.Handled = true;
                e.SavesInProfile = false;                       // asked each time: a no is never remembered
            };
            w.NewWindowRequested += (x, e) => { e.Handled = true; Outside(e.Uri); };
            w.NavigationStarting += (x, e) => { if (!Ours(e.Uri)) { e.Cancel = true; Outside(e.Uri); } else ready = false; };
            w.NavigationCompleted += (x, e) => {
                if (e.IsSuccess && e.HttpStatusCode < 400) Offline(false);
                else if (!ready && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) Offline(true);
            };
            NetworkChange.NetworkAvailabilityChanged += (x, e) => { if (e.IsAvailable) try { BeginInvoke((Action)(() => { if (offline != null) Again(); })); } catch (InvalidOperationException) { /* closing */ } };
            w.ContainsFullScreenElementChanged += (x, e) => FullScreen(w.ContainsFullScreenElement);
            w.WindowCloseRequested += (x, e) => { mayClose = true; Close(); };
            w.ProcessFailed += (x, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) w.Reload(); };   // pdFU then offers the unsaved work back
            w.DocumentTitleChanged += (x, e) => Text = string.IsNullOrEmpty(w.DocumentTitle) ? "pdFU" : w.DocumentTitle;
            using (var r = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("bridge.js")))
                await w.AddScriptToExecuteOnDocumentCreatedAsync(r.ReadToEnd());
            // an early test copy said no to files by mistake, and Windows' web part keeps such an answer for good: put it right
            try { await w.Profile.SetPermissionStateAsync(CoreWebView2PermissionKind.FileReadWrite, page, page != Home && Environment.GetEnvironmentVariable("PDFU_TEST_NO") != null ? CoreWebView2PermissionState.Deny : CoreWebView2PermissionState.Allow); } catch (Exception) { /* an old web part: it asks */ }
            w.Navigate(page);
            web.Focus();
            if (!Native.FromStore() && Environment.GetEnvironmentVariable("PDFU_TEST_PAGE") == null) { FirstTime(); try { Setup.Refresh(); } catch (Exception) { /* next time */ } }
        }

        bool Ours(string uri) => uri != null && uri.StartsWith(page, StringComparison.Ordinal);
        // a question about permission names the site only, without the folder pdFU is in (…github.io/, not …github.io/pdFU/)
        bool OurSite(string uri) => Uri.TryCreate(uri, UriKind.Absolute, out Uri u) && u.GetLeftPart(UriPartial.Authority) == new Uri(page).GetLeftPart(UriPartial.Authority);
        static void Outside(string uri) {                      // a link in a document: in the person's own browser
            if (Uri.TryCreate(uri, UriKind.Absolute, out Uri u) && (u.Scheme == "https" || u.Scheme == "http" || u.Scheme == "mailto"))
                try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception) { }
        }

        // pdFU is downloaded the first time it opens and kept on the computer after that. No connection that first time: say so
        TableLayoutPanel offline;
        void Again() { web.CoreWebView2.Navigate(page); }
        void Offline(bool on) {
            if (!on) { if (offline != null) { Controls.Remove(offline); offline.Dispose(); offline = null; web.Visible = true; web.Focus(); } return; }
            if (offline != null) return;
            var ink = BackColor.GetBrightness() < 0.5 ? Color.White : Color.FromArgb(42, 49, 64);
            Label Words(string t, float size, FontStyle style) => new Label { Text = t, AutoSize = true, Anchor = AnchorStyles.None, TextAlign = ContentAlignment.MiddleCenter, ForeColor = ink, Font = new Font("Segoe UI", size, style), Margin = new Padding(12, 0, 12, 12) };
            Button Press(string t, Action f) { var b = new Button { Text = t, AutoSize = true, Padding = new Padding(14, 4, 14, 4), Margin = new Padding(6), FlatStyle = FlatStyle.System, Font = new Font("Segoe UI", 10) }; b.Click += (s, e) => f(); return b; }
            var row = new FlowLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Anchor = AnchorStyles.None, WrapContents = false };
            var again = Press("Try again", Again); row.Controls.Add(again); row.Controls.Add(Press("Close", () => { mayClose = true; Close(); }));
            offline = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, BackColor = BackColor, Name = "offline" };
            offline.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            offline.RowStyles.Add(new RowStyle(SizeType.Percent, 45)); for (int i = 0; i < 3; i++) offline.RowStyles.Add(new RowStyle(SizeType.AutoSize)); offline.RowStyles.Add(new RowStyle(SizeType.Percent, 55));
            offline.Controls.Add(Words("pdFU needs the internet this once", 17, FontStyle.Bold), 0, 1);
            offline.Controls.Add(Words("The first time it opens, pdFU downloads itself. After that it also works offline.\nCheck your connection, then try again.", 11, FontStyle.Regular), 0, 2);
            offline.Controls.Add(row, 0, 3);
            web.Visible = false; Controls.Add(offline); offline.BringToFront(); ActiveControl = again; again.Focus();
        }

        void Trouble(Exception x) {
            if (x is WebView2RuntimeNotFoundException) {
                if (MessageBox.Show(this, "pdFU needs Microsoft Edge WebView2, a free part of Windows that is missing on this computer.\n\nOpen Microsoft's download page?", "pdFU", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                    Outside("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
            } else MessageBox.Show(this, "pdFU could not start:\n" + x.Message, "pdFU", MessageBoxButtons.OK, MessageBoxIcon.Error);
            mayClose = true; Close();
        }

        void FirstTime() {                                      // the test copy only
            if (Setup.Registered) return;
            if (MessageBox.Show(this, "This is a test copy of pdFU.\n\nLet it open your PDFs? Windows' settings will open next: choose pdFU for .pdf there.\n\n(Keep this folder where it is: Windows looks for pdFU here.)",
                "pdFU", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes) { Setup.Register(); Setup.ChooseDefault(); }
        }

        /* ---------- files from Windows ---------- */
        public void Take(string job, List<string> files) {
            lock (waiting) {
                if (job == "") { foreach (var f in files) (File.Exists(f) ? waiting : gone).Add(f); return; }
                if (!jobs.TryGetValue(job, out var l)) jobs[job] = l = new List<string>();
                l.AddRange(files.Where(File.Exists));
            }
        }
        public static void Arrived(string job, List<string> files) {   // from another start of pdFU (any thread): for the window used last
            MainWindow w; lock (All) w = All.FirstOrDefault(); w?.Got(job, files);
        }
        void Front() {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate(); Native.SetForegroundWindow(Handle);
        }
        void Got(string job, List<string> files) {
            Take(job, files);
            try {
                BeginInvoke((Action)(() => {
                    Front();
                    if (job != "") { wholeJob.Stop(); wholeJob.Start(); }
                    else { together.Stop(); together.Start(); }  // the files selected together arrive moments apart
                }));
            } catch (InvalidOperationException) { /* the window isn't there yet: they are waiting for it */ }
        }
        // they arrive in any order: the tabs go by name, as in the folder (2 before 10)
        static List<string> InOrder(List<string> files) => files.Distinct(StringComparer.OrdinalIgnoreCase).OrderBy((f) => f, Comparer<string>.Create(Native.StrCmpLogicalW)).ToList();
        void Hand() {
            if (!ready) return;
            if (tab != null) { var t = tab; tab = null; Bring(t, tabFile, true); }
            List<string> h, no;
            lock (waiting) { h = InOrder(waiting); waiting.Clear(); no = gone.ToList(); gone.Clear(); }
            if (h.Count > 0) no.AddRange(Tell(new { @event = "files" }, h));
            if (no.Count > 0) Tell(new { @event = "gone", names = no.Select(Path.GetFileName).ToList(), paths = no });
        }
        void Bring(string token, string file, bool fresh = false) => Tell(new { @event = "tab", token, fresh }, file == null ? null : new List<string> { file });
        void Do() {
            if (!ready) return;                                  // it is done once pdFU is there
            List<KeyValuePair<string, List<string>>> all;
            lock (waiting) { all = jobs.Where((j) => j.Value.Count > 0).ToList(); jobs.Clear(); }
            foreach (var j in all) lock (waiting) gone.AddRange(Tell(new { @event = "job", job = j.Key.TrimStart('-') }, InOrder(j.Value)));
            if (gone.Count > 0) Hand();
        }
        object Handle_(string path, bool folder) {
            var env = web.CoreWebView2.Environment; var rw = CoreWebView2FileSystemHandlePermission.ReadWrite;
            return folder ? env.CreateWebFileSystemDirectoryHandle(path, rw) : env.CreateWebFileSystemFileHandle(path, rw);
        }
        // Each file given to pdFU gets a key, and pdFU sends the key back with it: Windows' web part does not say reliably
        // which file on disk a handle from the page is
        readonly Dictionary<string, string> given = new Dictionary<string, string>();
        // Files opened with pdFU before, newest last: one of them opened again from the recent files may be read and saved without
        // Windows' web part being asked, which now and then says no. Only files the person opened or saved themselves get in here
        static readonly string KnownNote = Path.Combine(Program.Data, "files.txt");
        static List<string> known;
        static List<string> Known() { if (known == null) try { known = File.ReadAllLines(KnownNote).ToList(); } catch (Exception) { known = new List<string>(); } return known; }
        static void Know(IEnumerable<string> files) {
            var add = files.Where((f) => !Mail.Ours(f) && !Paper.Ours(f)).ToList();
            if (add.Count == 0) return;
            Known().RemoveAll((k) => add.Contains(k, StringComparer.OrdinalIgnoreCase)); known.AddRange(add);
            if (known.Count > 1000) known.RemoveRange(0, known.Count - 1000);
            try { File.WriteAllLines(KnownNote, known); } catch (Exception) { /* only for this start then */ }
        }
        // the ones with these names that are still there; a server that is gone doesn't hold pdFU up
        async Task<List<string>> KnownAs(List<string> names) {
            var some = Known().Where((k) => names.Contains(Path.GetFileName(k), StringComparer.OrdinalIgnoreCase)).Reverse().Take(20).ToList();
            var look = some.Select((f) => Task.Run(() => File.Exists(f) || Directory.Exists(f))).ToList();
            await Task.WhenAny(Task.WhenAll(look), Task.Delay(2000));
            return some.Where((f, i) => look[i].Status == TaskStatus.RanToCompletion && look[i].Result).ToList();
        }
        // returns the files that couldn't be handed over (just deleted, a drive that went away): the others still arrive
        List<string> Tell(object what, List<string> files = null, bool folder = false) {
            var m = json.Serialize(what); var lost = new List<string>(); var handles = new List<object>(); var keys = new List<string>();
            foreach (var f in files ?? new List<string>())
                try { handles.Add(Handle_(f, folder || Directory.Exists(f))); var k = "f" + given.Count; given[k] = f; keys.Add(k); }
                catch (Exception) when (files.Count > 1 || m.StartsWith("{\"event\"")) { lost.Add(f); }      // a single file pdFU asked for: it is told why
            if (handles.Count == 0) { if (lost.Count == 0 || !m.StartsWith("{\"event\"") || m.StartsWith("{\"event\":\"tab\"")) web.CoreWebView2.PostWebMessageAsJson(m); return lost; }
            Know(files.Except(lost));
            web.CoreWebView2.PostWebMessageAsJson(m.Substring(0, m.Length - 1) + ",\"keys\":" + json.Serialize(keys) + "}", handles);
            return lost;
        }

        /* ---------- what pdFU asks for ---------- */
        async void Asked(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            if (!Ours(e.Source)) return;
            var m = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
            string S(string k) => m.TryGetValue(k, out object v) ? v as string : null;
            bool B(string k) => m.TryGetValue(k, out object v) && v is bool b && b;
            object id = m.TryGetValue("id", out object n) ? n : null;
            var paths = (m.TryGetValue("keys", out object ks) ? ks as IEnumerable : null)?.OfType<string>().Where(given.ContainsKey).Select((k) => given[k]).ToList() ?? new List<string>();
            var at = paths.FirstOrDefault();
            await Task.Yield();                                  // a window opened from inside the message would hold pdFU up
            try {
                switch (S("what")) {
                    case "ready": ready = true; asked = false; Hand(); wholeJob.Stop(); wholeJob.Start(); break;
                    case "open": Answer(id, Pick.Open(Handle, B("multiple"), Kinds(m), at)); break;
                    case "folder": { var f = Pick.Folder(Handle, at); Answer(id, f == null ? null : new List<string> { f }, true); break; }
                    case "save": {
                        var f = Pick.Save(Handle, S("name"), Kinds(m), at);
                        if (f != null && !File.Exists(f)) File.WriteAllBytes(f, new byte[0]);     // as a browser does: the file is there, then filled
                        Answer(id, f == null ? null : new List<string> { f }); break;
                    }
                    case "grant": {
                        if (paths.Count == 0) paths = await KnownAs((m.TryGetValue("names", out object ns) ? ns as IEnumerable : null)?.OfType<string>().ToList() ?? new List<string>());
                        Tell(new { id }, paths); break;
                    }
                    case "mailfile": Answer(id, new List<string> { Mail.NewFile(S("name") ?? "document.pdf") }); break;
                    case "mail": {
                        if (at == null || !Mail.Ours(at)) throw new InvalidOperationException("no file");
                        int r = await Mail.Send(Handle, at, S("subject") ?? ""), said = r;
                        if (r > 1 && Mail.WithOutlook(at)) r = 0;
                        // no program takes it (the new Outlook, email in a browser): it is ready to paste
                        Tell(new { id, result = r, said, copied = r > 1 && Mail.Copy(at) }); break;
                    }
                    case "copy": {
                        if (at == null || !Mail.Ours(at)) throw new InvalidOperationException("no file");
                        Tell(new { id, copied = Mail.Copy(at) }); break;
                    }
                    case "newmail": Tell(new { id, opened = Mail.Blank(S("subject") ?? "") }); break;
                    case "where": Tell(new { id, path = at ?? "" }); break;
                    case "showfile": {                            // in its folder, picked out
                        var f = S("path");
                        if (f == null || !f.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) || !File.Exists(f)) throw new FileNotFoundException();
                        Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + Path.GetFullPath(f) + "\"") { UseShellExecute = false }); Tell(new { id }); break;
                    }
                    case "forgetfiles": known = new List<string>(); try { File.Delete(KnownNote); } catch (Exception) { } try { Taskbar.Show(new List<string>()); } catch (Exception) { } Tell(new { id }); break;
                    case "recent": {                              // pdFU's recent files, for the taskbar icon: only ones opened with pdFU
                        var want = (m.TryGetValue("paths", out object ps) ? ps as IEnumerable : null)?.OfType<string>().Where((f) => Known().Contains(f, StringComparer.OrdinalIgnoreCase)).Take(12).ToList() ?? new List<string>();
                        var off = Taskbar.Show(want); Tell(new { id, gone = off, off = Taskbar.Off }); break;
                    }
                    case "dragtab": {                             // the mouse button is still down on the tab: where it is let go decides
                        var end = DragOut.Tab(this, at != null && File.Exists(at) ? at : null);
                        Tell(new { id, result = end.What, to = end.To?.number ?? 0, x = end.At.X, y = end.At.Y }); break;
                    }
                    case "window": {                              // a tab for another window: that one asks this one for it
                        int N(string k) => m.TryGetValue(k, out object v) && v is int i ? i : 0;
                        var token = S("token"); var there = All.FirstOrDefault((w) => w.number == N("to") && w != this && w.ready);
                        if (string.IsNullOrEmpty(token)) throw new InvalidOperationException("no tab");
                        if (there != null) { there.Bring(token, at); there.Front(); }
                        else if (N("to") != 0) throw new InvalidOperationException("that window is closed");
                        else new MainWindow(this, B("placed") ? new Point(N("x"), N("y")) : (Point?)null) { tab = token, tabFile = at }.Show();
                        Tell(new { id }); break;
                    }
                    case "place": {                               // the only tab: the window itself goes there
                        var to = new Point((int)m["x"], (int)m["y"]); bool max = WindowState == FormWindowState.Maximized, same = Screen.FromPoint(to).Equals(Screen.FromControl(this));
                        if (!(max && same)) { if (max) WindowState = FormWindowState.Normal; Beside(this, to); if (max) WindowState = FormWindowState.Maximized; }
                        Tell(new { id }); break;
                    }
                    case "front": Front(); Tell(new { id }); break;
                    case "forget": Tell(new { id, left = Mail.Forget() }); break;
                    case "printers": Tell(new { id, usual = Paper.Usual(), names = Paper.Names() }); break;
                    case "printpage": Answer(id, new List<string> { Paper.NewFile() }); break;
                    case "print": {
                        if (paths.Count == 0 || paths.Any((f) => !Paper.Ours(f))) throw new InvalidOperationException("no pages");
                        var sizes = ((IEnumerable)m["sizes"]).OfType<IEnumerable>().Select((z) => z.Cast<object>().Select(Convert.ToDouble).ToArray()).ToList();
                        try {
                            var to = await Paper.Print(paths.Select((f, i) => new Paper.Page { File = f, W = sizes[i][0], H = sizes[i][1] }).ToList(), S("printer"), S("name") ?? "pdFU");
                            if (to == null) Answer(id, null); else Tell(new { id, printer = to });
                        } finally { foreach (var f in paths) try { File.Delete(f); } catch (Exception) { /* goes at the next start */ } }
                        break;
                    }
                    case "colour": Colour(S("bar"), B("dark")); Tell(new { id }); break;
                    case "closing": noAnswer.Stop(); break;       // pdFU is asking about unsaved work
                    case "stay": noAnswer.Stop(); asked = false; break;
                    case "minimize": WindowState = FormWindowState.Minimized; break;
                    case "maximize": WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; break;
                    case "x": Close(); break;                     // as the X does: pdFU is asked first
                    case "close": mayClose = true; Close(); break;
                }
            } catch (Exception x) {
                if (id != null) Tell(new { id, error = x is UnauthorizedAccessException ? "NoModificationAllowedError" : "UnknownError", message = x.Message });
            }
        }
        void Answer(object id, List<string> paths, bool folder = false) {
            if (paths == null || paths.Count == 0) Tell(new { id, error = "AbortError", message = "cancelled" });
            else Tell(new { id }, paths, folder);
        }
        static List<Pick.Kind> Kinds(Dictionary<string, object> m) => (m.TryGetValue("types", out object t) ? t as IEnumerable : null)?.OfType<Dictionary<string, object>>()
            .Select((k) => new Pick.Kind { Name = k["name"] as string, Ext = ((IEnumerable)k["ext"]).OfType<string>().Where((x) => x.StartsWith(".") && x.Skip(1).All(char.IsLetterOrDigit)).ToArray() })
            .Where((k) => k.Ext.Length > 0).ToList() ?? new List<Pick.Kind>();

        /* ---------- closing ---------- */
        protected override void OnFormClosing(FormClosingEventArgs e) {
            // pdFU asks about unsaved work itself. When Windows is shutting down there is no time: the work is kept and offered back
            if (!mayClose && ready && e.CloseReason == CloseReason.UserClosing) {
                e.Cancel = true;
                if (!asked) { asked = true; noAnswer.Start(); Tell(new { @event = "closing" }); }
                return;
            }
            if (All.Count == 1) Remember();
            base.OnFormClosing(e);
        }
        protected override void OnFormClosed(FormClosedEventArgs e) {
            MainWindow next; lock (All) { All.Remove(this); next = All.FirstOrDefault(); }
            together.Dispose(); wholeJob.Dispose(); hourly.Dispose(); noAnswer.Dispose();
            base.OnFormClosed(e);
            if (next == null) { Application.ExitThread(); return; }
            List<string> left; lock (waiting) { left = waiting.ToList(); waiting.Clear(); }        // files that came just now
            if (left.Count > 0) next.Got("", left);
        }
        void Unanswered() {
            asked = false;
            if (MessageBox.Show(this, "pdFU isn't answering. Close it anyway?\n\nUnsaved work is offered back next time.", "pdFU", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes) { mayClose = true; Close(); }
        }

        /* ---------- full screen (F11): pdFU's page asks for it, as a video on a website does ---------- */
        bool full, wasMax; Rectangle was;
        void FullScreen(bool on) {
            if (on == full) return;
            if (on) {
                wasMax = WindowState == FormWindowState.Maximized; was = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                var all = Screen.FromControl(this).Bounds;
                full = true;
                if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None; Frame(); Bounds = all;
            } else {
                full = false; FormBorderStyle = FormBorderStyle.Sizable; Bounds = was; Frame();
                if (wasMax) WindowState = FormWindowState.Maximized;
            }
            Edge(); web.Focus();
        }

        /* ---------- the window: no strip of its own, pdFU draws the title bar ---------- */
        int Strip => Math.Max(3, 4 * DeviceDpi / 96);
        protected override void OnHandleCreated(EventArgs e) {
            base.OnHandleCreated(e);
            Frame(); Edge();
        }
        void Frame() {
            var m = new Native.MARGINS { Top = full ? 0 : 1 }; Native.DwmExtendFrameIntoClientArea(Handle, ref m);      // keeps the shadow and round corners
            Native.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x1 | 0x2 | 0x4 | 0x20);
        }
        void Edge() => Padding = new Padding(0, full || WindowState == FormWindowState.Maximized ? 0 : Strip, 0, 0);       // a thin edge at the top to resize by
        protected override void OnResize(EventArgs e) { Edge(); base.OnResize(e); }
        protected override void WndProc(ref Message m) {
            if (m.Msg == Native.WM_NCCALCSIZE && !full && m.WParam != IntPtr.Zero) {
                var had = (Native.RECT)System.Runtime.InteropServices.Marshal.PtrToStructure(m.LParam, typeof(Native.RECT));
                base.WndProc(ref m);
                var r = (Native.RECT)System.Runtime.InteropServices.Marshal.PtrToStructure(m.LParam, typeof(Native.RECT));
                uint dpi = (uint)DeviceDpi;
                r.Top = had.Top + (Zoomed ? Native.GetSystemMetricsForDpi(33, dpi) + Native.GetSystemMetricsForDpi(92, dpi) : 0);
                System.Runtime.InteropServices.Marshal.StructureToPtr(r, m.LParam, false);
                m.Result = IntPtr.Zero;
                return;
            }
            if (m.Msg == Native.WM_NCHITTEST && !full) {
                base.WndProc(ref m);
                if ((int)m.Result == 1 && !Zoomed) {              // HTCLIENT: only the thin edge at the top is ours
                    long l = m.LParam.ToInt64(); var p = PointToClient(new Point((short)(l & 0xffff), (short)((l >> 16) & 0xffff)));
                    if (p.Y < Strip) m.Result = (IntPtr)(p.X < Strip * 3 ? Native.HTTOPLEFT : p.X > ClientSize.Width - Strip * 3 ? Native.HTTOPRIGHT : Native.HTTOP);
                }
                return;
            }
            base.WndProc(ref m);
        }
        bool Zoomed => IsHandleCreated && IsZoomed(Handle);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsZoomed(IntPtr w);

        /* ---------- size, place and colour, as you left them ---------- */
        static string Note => Path.Combine(Program.Data, "window.json");
        void Colour(string bar, bool dark) {
            try { BackColor = ColorTranslator.FromHtml(bar); } catch (Exception) { return; }
            web.DefaultBackgroundColor = BackColor;
            int on = dark ? 1 : 0; Native.DwmSetWindowAttribute(Handle, 20, ref on, 4);
        }
        void Recall() {
            var area = Screen.PrimaryScreen.WorkingArea;
            Bounds = new Rectangle(area.X + area.Width / 12, area.Y + area.Height / 16, area.Width * 5 / 6, area.Height * 7 / 8);
            BackColor = ColorTranslator.FromHtml("#23272e");
            try {
                var d = json.Deserialize<Dictionary<string, object>>(File.ReadAllText(Note));
                var b = new Rectangle((int)d["x"], (int)d["y"], (int)d["w"], (int)d["h"]);
                if (b.Width > 200 && b.Height > 150 && Screen.AllScreens.Any((s) => { var i = Rectangle.Intersect(s.WorkingArea, b); return i.Width > 100 && i.Height > 50; })) Bounds = b;
                BackColor = ColorTranslator.FromHtml((string)d["colour"]);
                if ((bool)d["max"]) WindowState = FormWindowState.Maximized;
            } catch (Exception) { /* the first time */ }
            web.DefaultBackgroundColor = BackColor;
        }
        // Another window: where the tab was let go, its title bar under the mouse; from a menu, on the other screen if there is one
        void Beside(MainWindow from, Point? at) {
            var size = (from.full ? from.was : from.WindowState == FormWindowState.Normal ? from.Bounds : from.RestoreBounds).Size;
            var here = Screen.FromControl(from); var other = Screen.AllScreens.FirstOrDefault((x) => !x.Equals(here));
            var room = (at != null ? Screen.FromPoint(at.Value) : other ?? here).WorkingArea;
            size = new Size(Math.Max(MinimumSize.Width, Math.Min(size.Width, room.Width * 19 / 20)), Math.Max(MinimumSize.Height, Math.Min(size.Height, room.Height * 19 / 20)));
            var p = at != null ? new Point(at.Value.X - 260, at.Value.Y - 20) : other != null ? new Point(room.X + (room.Width - size.Width) / 2, room.Y + (room.Height - size.Height) / 2) : new Point(from.Left + 48, from.Top + 48);
            WindowState = FormWindowState.Normal;
            Bounds = new Rectangle(Math.Max(room.X, Math.Min(p.X, room.Right - size.Width)), Math.Max(room.Y, Math.Min(p.Y, room.Bottom - size.Height)), size.Width, size.Height);
        }
        void Remember() {
            var b = full ? was : WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            try { Directory.CreateDirectory(Program.Data); File.WriteAllText(Note, json.Serialize(new { x = b.X, y = b.Y, w = b.Width, h = b.Height, max = full ? wasMax : WindowState == FormWindowState.Maximized, colour = ColorTranslator.ToHtml(BackColor) })); } catch (Exception) { }
        }
    }
}
