# Runs the real pdFU.exe on Windows with the built site from this computer, and opens files the way a person does:
# select several in a folder, press Enter. Then drive.js looks inside the window.
param([string]$Exe, [string]$Out)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$root = Resolve-Path "$PSScriptRoot\..\.."
$desk = [Environment]::GetFolderPath('Desktop'); $docs = [Environment]::GetFolderPath('MyDocuments')
New-Item -ItemType Directory -Force $desk, $docs | Out-Null
$folder = Join-Path $desk 'pdfu test'; New-Item -ItemType Directory -Force $folder | Out-Null
1..4 | ForEach-Object { Copy-Item "$root\tests\workflows\fixtures\five.pdf" (Join-Path $folder "PO $_.pdf") }
Copy-Item "$root\tests\workflows\fixtures\five.pdf" (Join-Path $desk 'On the Desktop.pdf')
$env:PDFU_TEST_PAGE = 'http://127.0.0.1:8125/'
$env:PDFU_TEST_DATA = Join-Path $env:TEMP 'pdfu-data'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333'
$site = Start-Process python -ArgumentList '-m http.server 8125 --bind 127.0.0.1 --directory site' -WorkingDirectory $root -PassThru -WindowStyle Hidden
Start-Sleep 2
& $Exe --register | Out-Null; Start-Sleep 1
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Sh {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct Info { public IntPtr hIcon; public int iIcon; public uint attr; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string type; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SHGetFileInfo(string p, uint a, ref Info i, uint n, uint f);
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] public static extern int AssocQueryString(uint f, uint s, string a, string e, StringBuilder o, ref uint n);
}
'@
Add-Type -AssemblyName System.Drawing
function Picture($name, $bmp) {                      # into the log too, small
  $m = New-Object IO.MemoryStream; $bmp.Save($m, [Drawing.Imaging.ImageFormat]::Jpeg); $t = [Convert]::ToBase64String($m.ToArray())
  "PIC $name begin"; for ($i = 0; $i -lt $t.Length; $i += 4000) { 'PIC ' + $t.Substring($i, [Math]::Min(4000, $t.Length - $i)) }; "PIC $name end"
}
function Shot($name) {
  Add-Type -AssemblyName System.Windows.Forms
  $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
  [Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $bmp.Save("$Out\$name.png")
  Picture $name $bmp
}
$shell = New-Object -ComObject Shell.Application
function Enter-Files($names) {                      # what Explorer does for Enter on a selection
  $f = $shell.NameSpace($folder); $items = $f.Items(); $items.Filter(0x40, ($names -join ';')); "selected: $($items.Count)"
  $items.InvokeVerbEx('open')
}
# choose pdFU for PDFs the way a person does: open one, click pdFU, click Always
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System.Runtime.InteropServices;
public static class Mouse { [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, System.UIntPtr e);
  public static void Click(double x, double y) { SetCursorPos((int)x, (int)y); System.Threading.Thread.Sleep(150); mouse_event(2, 0, 0, 0, System.UIntPtr.Zero); System.Threading.Thread.Sleep(60); mouse_event(4, 0, 0, 0, System.UIntPtr.Zero); } }
'@
function Click-Name($name) {
  $c = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::NameProperty), $name
  for ($t = 0; $t -lt 20; $t++) {
    foreach ($w in [Windows.Automation.AutomationElement]::RootElement.FindAll('Children', [Windows.Automation.Condition]::TrueCondition)) {
      if ($w.Current.ClassName -match 'Console|Progman|Shell_TrayWnd|CASCADIA') { continue }
      $f = $w.FindFirst('Descendants', $c); if ($f) { $r = $f.Current.BoundingRectangle; if ($r.Width -gt 0) { [Mouse]::Click($r.X + $r.Width / 2, $r.Y + $r.Height / 2); "clicked $name"; return } }
    }
    Start-Sleep -Milliseconds 500
  }
  "FAIL no $name to click"
}
Enter-Files @('PO 1.pdf'); Start-Sleep 3
Click-Name 'pdFU'; Start-Sleep 1; Click-Name 'Always'; Start-Sleep 6
Shot 'chosen'
Get-Process pdFU -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2
$sb = New-Object Text.StringBuilder 600; [uint32]$n = 600
[void][Sh]::AssocQueryString(0, 2, '.pdf', 'open', $sb, [ref]$n); "opens with: $sb"
$n = 600; [void]$sb.Clear(); [void][Sh]::AssocQueryString(0, 15, '.pdf', $null, $sb, [ref]$n); "icon: $sb"
$i = New-Object Sh+Info; [void][Sh]::SHGetFileInfo((Join-Path $folder 'PO 1.pdf'), 0, [ref]$i, [Runtime.InteropServices.Marshal]::SizeOf($i), 0x100)
$iconPic = ([Drawing.Icon]::FromHandle($i.hIcon)).ToBitmap(); $iconPic.Save("$Out\file-icon.png")
Picture 'icon' $iconPic
if ("$sb" -notmatch 'pdFU') { 'FAIL the pdFU icon is not on PDF files' }
Enter-Files @('PO 1.pdf', 'PO 2.pdf', 'PO 3.pdf')      # pdFU closed
$env:PDFU_FOLDER = $folder; $env:PDFU_DESK = $desk; $env:PDFU_DOCS = $docs; $env:PDFU_OUT = $Out
node "$PSScriptRoot\drive.js" closed; $bad = $LASTEXITCODE
Shot 'window'
Enter-Files @('PO 2.pdf', 'PO 4.pdf')                   # pdFU already open: one that is open, one that isn't
node "$PSScriptRoot\drive.js" open; $bad += $LASTEXITCODE
"processes: $((Get-Process pdFU).Count)"; if ((Get-Process pdFU).Count -ne 1) { $bad++; 'FAIL more than one pdFU' }
Start-Process $Exe -ArgumentList ('"' + (Join-Path $desk 'On the Desktop.pdf') + '"')
node "$PSScriptRoot\drive.js" desktop; $bad += $LASTEXITCODE
Shot 'after'
# close it as the X does; open again: the size is kept and a file from before opens without a question
$p = Get-Process pdFU; [void]$p.CloseMainWindow(); if (-not $p.WaitForExit(8000)) { 'FAIL did not close'; $bad++; $p.Kill() } else { 'ok   closes with the X' }
Start-Sleep 2; Start-Process $Exe
node "$PSScriptRoot\drive.js" again; $bad += $LASTEXITCODE
Shot 'again'
Get-Process pdFU -ErrorAction SilentlyContinue | Stop-Process -Force
Stop-Process $site -Force
if ($bad) { "$bad FAILED"; exit 1 } else { 'ALL PASSED' }
