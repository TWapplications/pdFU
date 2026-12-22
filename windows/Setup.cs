using System;
using System.Diagnostics;
using Microsoft.Win32;

namespace PdFU {
    // The test copy (a plain folder, not from the Store) tells Windows it can open PDFs, for this person only. From the
    // Store, Windows does all of this itself and none of it runs. Undo: pdFU.exe --unregister
    static class Setup {
        const string Id = "pdFU.Document";
        public static string Exe => Process.GetCurrentProcess().MainModule.FileName;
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
            Native.SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
        }
        public static void Unregister() {
            Registry.CurrentUser.DeleteSubKeyTree($@"Software\Classes\{Id}", false);
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\.pdf\OpenWithProgids", true)) k?.DeleteValue(Id, false);
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\pdFU\Capabilities", false);
            using (var k = Registry.CurrentUser.OpenSubKey(@"Software\RegisteredApplications", true)) k?.DeleteValue("pdFU", false);
            Native.SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
        }
        public static void ChooseDefault() { try { Process.Start(new ProcessStartInfo("ms-settings:defaultapps?registeredAppUser=pdFU") { UseShellExecute = true }); } catch (Exception) { } }
    }
}
