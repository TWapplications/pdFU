using System;
using System.Diagnostics;
using Microsoft.Win32;

namespace PdFU {
    // The test copy (a plain folder, not from the Store) tells Windows it can open PDFs, for this person only. From the
    // Store, Windows does all of this itself and none of it runs. Undo: pdFU.exe --unregister
    static class Setup {
        const string Id = "pdFU.Document";
        public static string Exe => Process.GetCurrentProcess().MainModule.FileName;
        // Right-click on files in Explorer: words, the switch pdFU starts with, for which files
        static readonly string[] Pdf = { ".pdf" }, Pictures = { ".jpg", ".jpeg", ".jfif", ".png", ".bmp", ".gif", ".webp" };
        static readonly (string Id, string Words, string Switch, string[] For)[] Verbs = {
            ("pdFU.combine", "Combine in pdFU", "--combine", Pdf), ("pdFU.print", "Print with pdFU", "--print", Pdf), ("pdFU.topdf", "Turn into a PDF with pdFU", "--topdf", Pictures) };
        const string Kinds = @"Software\Classes\SystemFileAssociations";
        // a newer test copy in the folder of an older one: what is new gets added
        public static void Refresh() { using (var k = Registry.CurrentUser.OpenSubKey($@"{Kinds}\.pdf\shell\pdFU.combine\command")) if (Registered && (k?.GetValue("") as string) != $"\"{Exe}\" --combine \"%1\"") Register(); }
        public static bool Registered { get { using (var k = Registry.CurrentUser.OpenSubKey($@"Software\Classes\{Id}\shell\open\command")) return (k?.GetValue("") as string) == Command; } }
        static string Command => $"\"{Exe}\" \"%1\"";
        static void Set(string key, string name, object value) { using (var k = Registry.CurrentUser.CreateSubKey(key)) k.SetValue(name, value); }
        public static void Register() {
            string c = $@"Software\Classes\{Id}";
            Set(c, "", "PDF document"); Set(c + @"\DefaultIcon", "", $"\"{Exe}\",0");
            Set(c + @"\Application", "ApplicationName", "pdFU"); Set(c + @"\Application", "ApplicationIcon", $"\"{Exe}\",0");
            Set(c + @"\shell\open", "MultiSelectModel", "Player");              // more than 15 files at a time too
            Set(c + @"\shell\open\command", "", Command);
            Set(@"Software\Classes\.pdf\OpenWithProgids", Id, "");
            Set(@"Software\pdFU\Capabilities", "ApplicationName", "pdFU"); Set(@"Software\pdFU\Capabilities", "ApplicationDescription", "PDF editing. Fast. Free. For U.");
            Set(@"Software\pdFU\Capabilities\FileAssociations", ".pdf", Id);
            Set(@"Software\RegisteredApplications", "pdFU", @"Software\pdFU\Capabilities");
            foreach (var v in Verbs) foreach (var x in v.For) {
                var k = $@"{Kinds}\{x}\shell\{v.Id}";
                Set(k, "MUIVerb", v.Words); Set(k, "Icon", $"\"{Exe}\",0"); Set(k, "MultiSelectModel", "Player"); Set(k + @"\command", "", $"\"{Exe}\" {v.Switch} \"%1\"");
            }
            Native.SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
        }
        public static void Unregister() {
            foreach (var v in Verbs) foreach (var x in v.For) Registry.CurrentUser.DeleteSubKeyTree($@"{Kinds}\{x}\shell\{v.Id}", false);
            Registry.CurrentUser.DeleteSubKeyTree($@"Software\Classes\{Id}", false);
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\.pdf\OpenWithProgids", true)) k?.DeleteValue(Id, false);
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\pdFU\Capabilities", false);
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\RegisteredApplications", true)) k?.DeleteValue("pdFU", false);
            Native.SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
        }
        public static void ChooseDefault() { try { Process.Start(new ProcessStartInfo("ms-settings:defaultapps?registeredAppUser=pdFU") { UseShellExecute = true }); } catch (Exception) { } }
    }
}
