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
# in a folder of the site, as the real one is
$served = Join-Path $env:TEMP 'pdfu-site'; Remove-Item $served -Recurse -Force -ErrorAction SilentlyContinue; New-Item -ItemType Directory -Force $served | Out-Null; Copy-Item "$root\site" "$served\pdFU" -Recurse
$env:PDFU_TEST_PAGE = 'http://127.0.0.1:8125/pdFU/'
$env:PDFU_TEST_DATA = Join-Path $env:TEMP 'pdfu-data'
$bad = 0
function Site { Start-Process python -ArgumentList '-m http.server 8125 --bind 127.0.0.1 --directory .' -WorkingDirectory $served -PassThru -WindowStyle Hidden }
$site = Site
Start-Sleep 2
# as in a downloaded zip: marked by Windows as coming from the internet
Get-ChildItem (Split-Path $Exe) -Recurse -Filter *.dll | ForEach-Object { Set-Content -Path $_.FullName -Stream Zone.Identifier -Value "[ZoneTransfer]`r`nZoneId=3" }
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
function Enter-Files($names, $verb = 'open') {                      # what Explorer does for Enter on a selection
  $f = $shell.NameSpace($folder); $items = $f.Items(); $items.Filter(0x40, ($names -join ';')); "selected: $($items.Count)"
  $items.InvokeVerbEx($verb)
}
# choose pdFU for PDFs the way a person does: open one, click pdFU, click Always
Add-Type @'
using System.Runtime.InteropServices;
public static class Mouse { [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, System.UIntPtr e);
  public static void Click(double x, double y) { SetCursorPos((int)x, (int)y); System.Threading.Thread.Sleep(150); mouse_event(2, 0, 0, 0, System.UIntPtr.Zero); System.Threading.Thread.Sleep(60); mouse_event(4, 0, 0, 0, System.UIntPtr.Zero); }
  public static void Drag(double x, double y, int dx, int dy) { SetCursorPos((int)x, (int)y); System.Threading.Thread.Sleep(200); mouse_event(2, 0, 0, 0, System.UIntPtr.Zero);
    for (int i = 1; i <= 10; i++) { System.Threading.Thread.Sleep(40); SetCursorPos((int)x + dx * i / 10, (int)y + dy * i / 10); } System.Threading.Thread.Sleep(100); mouse_event(4, 0, 0, 0, System.UIntPtr.Zero); } }
'@
# the very first start, with no connection: pdFU says so, and Try again works once there is one
Stop-Process $site -Force; Start-Sleep 1
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$data = $env:PDFU_TEST_DATA; $env:PDFU_TEST_DATA = Join-Path $env:TEMP 'pdfu-offline'
$app = Start-Process $Exe -PassThru; $again = $null
for ($t = 0; $t -lt 40 -and -not $again; $t++) {
  Start-Sleep 1; $app.Refresh(); if ($app.MainWindowHandle -eq 0) { continue }
  $again = [Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle).FindFirst('Descendants', (New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::NameProperty), 'Try again'))
}
Start-Sleep 1; Shot 'offline'
if ($again) { 'ok   first start without a connection: it says so' } else { 'FAIL first start without a connection: it says so'; $bad++ }
$site = Site; Start-Sleep 2
if ($again) { $at = $again.Current.BoundingRectangle; [Mouse]::Click($at.X + $at.Width / 2, $at.Y + $at.Height / 2); Start-Sleep 5; $env:PDFU_OUT = $Out; node "$PSScriptRoot\drive.js" online; $bad += $LASTEXITCODE; Shot 'online' }
Stop-Process $app -Force; Start-Sleep 2; $env:PDFU_TEST_DATA = $data
function Light($x, $y) { $b = New-Object Drawing.Bitmap 1, 1; [Drawing.Graphics]::FromImage($b).CopyFromScreen($x, $y, 0, 0, $b.Size); $c = $b.GetPixel(0, 0); ($c.R + $c.G + $c.B) -gt 700 }
Enter-Files @('PO 1.pdf')
for ($t = 0; $t -lt 60 -and -not ((Light 700 110) -and (Light 330 690)); $t++) { Start-Sleep -Milliseconds 500 }
"picker after $($t / 2) s"; Start-Sleep 2; Shot 'picker'
# Windows' own window for this, on this machine's 1024x768 screen (it keeps its button names from scripts)
[Mouse]::Click(400, 297); Start-Sleep 1; Shot 'choosing'; [Mouse]::Click(411, 666); Start-Sleep 6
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
Start-Sleep 3; "inside: $((Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe'" | Where-Object CommandLine -notmatch '--type=').CommandLine)"
"port: $((Get-NetTCPConnection -LocalPort 9333 -ErrorAction SilentlyContinue | Select-Object -First 1).State)"
node "$PSScriptRoot\drive.js" closed; $bad += $LASTEXITCODE
Shot 'window'
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Win { [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rr, B; } [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w, out R r); [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr w); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr w); }
'@
function Where-Is { $h = (Get-Process pdFU | Where-Object MainWindowHandle -ne 0).MainWindowHandle; $r = New-Object Win+R; [void][Win]::GetWindowRect($h, [ref]$r); $h, $r }
function Press($fromRight) { $h, $r = Where-Is; $edge = if ([Win]::IsZoomed($h)) { 8 } else { 8 }; [Mouse]::Click($r.Rr - $edge - $fromRight, $r.T + 22); Start-Sleep 1; (Where-Is)[0] }
$h = Press 69; if ([Win]::IsZoomed($h)) { 'ok   the maximize button' } else { 'FAIL the maximize button'; $bad++ }
Shot 'maximized'
$h = Press 69; if (-not [Win]::IsZoomed($h)) { 'ok   and back to a window' } else { 'FAIL back to a window'; $bad++ }
$h, $a = Where-Is; [Mouse]::Drag($a.Rr - 170, $a.T + 24, 60, 24); Start-Sleep 1; $h, $b = Where-Is
if ($b.L - $a.L -ge 50 -and $b.T -gt $a.T) { 'ok   dragging the empty end of the title bar moves the window' } else { "FAIL dragging the empty end of the title bar moves the window $($a.L),$($a.T) $($b.L),$($b.T)"; $bad++ }
[Mouse]::Drag(($b.L + $b.Rr) / 2, $b.T + 1, 0, 40); Start-Sleep 1; $h, $c = Where-Is
if ($c.T - $b.T -ge 30 -and $c.B -eq $b.B) { 'ok   the top edge resizes it' } else { "FAIL the top edge resizes it $($b.T),$($b.B) $($c.T),$($c.B)"; $bad++ }
$h, $a = Where-Is; [Mouse]::Drag($a.Rr - 175, $a.T + 64, -50, 24); Start-Sleep 1; $h, $b = Where-Is
if ($a.L - $b.L -ge 40 -and $b.T -gt $a.T) { 'ok   so does dragging the empty part of the toolbar' } else { "FAIL so does dragging the empty part of the toolbar $($a.L),$($a.T) $($b.L),$($b.T)"; $bad++ }
$h = Press 115; if ([Win]::IsIconic($h)) { 'ok   the minimize button' } else { 'FAIL the minimize button'; $bad++ }
Enter-Files @('PO 2.pdf', 'PO 4.pdf')                   # pdFU already open: one that is open, one that isn't
node "$PSScriptRoot\drive.js" open; $bad += $LASTEXITCODE
"processes: $((Get-Process pdFU).Count)"; if ((Get-Process pdFU).Count -ne 1) { $bad++; 'FAIL more than one pdFU' }
Start-Sleep 2                                     # files within a moment of each other count as one lot
Start-Process $Exe -ArgumentList ('"' + (Join-Path $desk 'On the Desktop.pdf') + '"')
node "$PSScriptRoot\drive.js" desktop; $bad += $LASTEXITCODE
Shot 'after'
# right-click on files in the folder: Combine, and with only one
Enter-Files @('PO 1.pdf', 'PO 2.pdf') 'pdFU.combine'
node "$PSScriptRoot\drive.js" combine; $bad += $LASTEXITCODE
Enter-Files @('PO 4.pdf') 'pdFU.combine'; Start-Sleep 4; Shot 'single'
node "$PSScriptRoot\drive.js" single; $bad += $LASTEXITCODE
# the menu itself: a right-click on pdFU's icon on the taskbar
Add-Type @'
public static class Right { [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y); [System.Runtime.InteropServices.DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, System.UIntPtr e);
  public static void Click(double x, double y) { SetCursorPos((int)x, (int)y); System.Threading.Thread.Sleep(300); mouse_event(8, 0, 0, 0, System.UIntPtr.Zero); System.Threading.Thread.Sleep(80); mouse_event(16, 0, 0, 0, System.UIntPtr.Zero); } }
'@
$A = [Windows.Automation.AutomationElement]; $bar = $A::RootElement.FindFirst('Children', (New-Object Windows.Automation.PropertyCondition ($A::ClassNameProperty, 'Shell_TrayWnd')))
$icon = $bar.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.Name -match 'pdFU' } | Select-Object -First 1
if ($icon) {
  $r = $icon.Current.BoundingRectangle; "taskbar icon: $($icon.Current.Name) $($r.X),$($r.Y)"; [Right]::Click($r.X + $r.Width / 2, $r.Y + $r.Height / 2); Start-Sleep 3; Shot 'taskbar'
  Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1
} else { 'FAIL no pdFU icon on the taskbar'; $bad++ }
# F11, from a window and from a maximized one
Add-Type -AssemblyName System.Windows.Forms
foreach ($big in 0, 1) {
  if ($big) { [void](Press 69) }
  $h, $a = Where-Is; [Mouse]::Click($a.L + 200, $a.B - 120); Start-Sleep 1
  [Windows.Forms.SendKeys]::SendWait('{F11}'); Start-Sleep 2; Shot "full$big"
  node "$PSScriptRoot\drive.js" full; $bad += $LASTEXITCODE
  $s = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $h, $f = Where-Is
  if ($f.L -eq 0 -and $f.T -eq 0 -and $f.Rr -eq $s.Width -and $f.B -eq $s.Height) { 'ok   the window covers the screen' } else { "FAIL the window covers the screen $($f.L),$($f.T),$($f.Rr),$($f.B)"; $bad++ }
  [Windows.Forms.SendKeys]::SendWait($(if ($big) { '{ESC}' } else { '{F11}' })); Start-Sleep 2; Shot "notfull$big"
  node "$PSScriptRoot\drive.js" notfull; $bad += $LASTEXITCODE
  $h, $b = Where-Is; if ("$($a.L),$($a.T),$($a.Rr),$($a.B)" -eq "$($b.L),$($b.T),$($b.Rr),$($b.B)" -and [Win]::IsZoomed($h) -eq [bool]$big) { 'ok   where and as it was' } else { "FAIL where and as it was $($a.L),$($a.T),$($a.Rr),$($a.B) $($b.L),$($b.T),$($b.Rr),$($b.B)"; $bad++ }
}
[void](Press 69)
# drag the PDF out, into another program's window
$target = Join-Path $Out 'target.ps1'; Remove-Item "$Out\dropped.txt" -ErrorAction SilentlyContinue
@"
Add-Type -AssemblyName System.Windows.Forms
`$f = New-Object Windows.Forms.Form; `$f.StartPosition = 'Manual'; `$f.Left = 700; `$f.Top = 480; `$f.Width = 280; `$f.Height = 220; `$f.TopMost = `$true; `$f.AllowDrop = `$true
`$f.Add_DragEnter({ if (`$_.Data.GetDataPresent('FileDrop')) { `$_.Effect = 'Copy' } }); `$f.Add_DragDrop({ `$_.Data.GetData('FileDrop')[0] | Set-Content -Encoding UTF8 '$Out\dropped.txt' }); [void]`$f.ShowDialog()
"@ | Set-Content $target
$t = Start-Process powershell -ArgumentList '-STA', '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$target`"" -PassThru; Start-Sleep 5
node "$PSScriptRoot\drive.js" dragfrom; $x, $y = (Get-Content "$Out\from.txt") -split ' ' | ForEach-Object { [int]$_ }
Add-Type @'
using System.Runtime.InteropServices;
public static class Slow { [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, System.UIntPtr e); [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  static void Z(int t) { System.Threading.Thread.Sleep(t); }
  public static void Down(int x, int y) { SetCursorPos(x, y); Z(300); mouse_event(2, 0, 0, 0, System.UIntPtr.Zero); Z(150); for (int i = 1; i <= 8; i++) { SetCursorPos(x + i, y + 3 * i); Z(40); } }
  public static void Over(int a, int b, int x, int y) { for (int i = 1; i <= 25; i++) { SetCursorPos(a + (x - a) * i / 25, b + (y - b) * i / 25); mouse_event(1, 1, 0, 0, System.UIntPtr.Zero); Z(50); } Z(500); }
  public static void Up() { mouse_event(4, 0, 0, 0, System.UIntPtr.Zero); } }
'@
[Slow]::Down($x, $y); Start-Sleep 2; [Slow]::Over($x + 8, $y + 24, 840, 590); Shot 'dragging'; [Slow]::Up(); Start-Sleep 2
node "$PSScriptRoot\drive.js" dragged; $bad += $LASTEXITCODE
# and onto the desktop itself, as into any folder
$was = Get-ChildItem $desk -Filter *.pdf; [Slow]::Down($x, $y); Start-Sleep 2; [Slow]::Over($x + 8, $y + 24, 560, 22); Shot 'dragging2'; [Slow]::Up(); Start-Sleep 4
$new = Get-ChildItem $desk -Filter *.pdf | Where-Object { $was.Name -notcontains $_.Name }
if ($new -and $new.Length -gt 500) { "ok   dropped on the desktop: the PDF is there  [$($new.Name) $($new.Length)]"; Remove-Item $new.FullName } else { 'FAIL dropped on the desktop: the PDF is there'; $bad++ }
Shot 'desktop'
# the tab itself, pulled out of the row: into the other program, then onto the desktop (a window of its own), then onto the first window
function Tab-At($which) { node "$PSScriptRoot\drive.js" $which | Out-Host; (Get-Content "$Out\from.txt") -split ' ' | ForEach-Object { [int]$_ } }
Remove-Item "$Out\dropped.txt" -ErrorAction SilentlyContinue; $x, $y = Tab-At 'tabfrom'
[Slow]::Down($x, $y); [Slow]::Over($x + 8, $y + 24, $x + 20, $y + 90); Start-Sleep 2; [Slow]::Over($x + 20, $y + 90, 840, 590); Shot 'tabdrag'; [Slow]::Up(); Start-Sleep 2
node "$PSScriptRoot\drive.js" tabdropped; $bad += $LASTEXITCODE
[Slow]::Down($x, $y); [Slow]::Over($x + 8, $y + 24, $x + 20, $y + 90); Start-Sleep 2; [Slow]::Over($x + 20, $y + 90, 560, 60); [Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1; [Slow]::Up(); Start-Sleep 3
node "$PSScriptRoot\drive.js" tabesc; $bad += $LASTEXITCODE
$was = Get-ChildItem $desk -Filter *.pdf; [Slow]::Down($x, $y); [Slow]::Over($x + 8, $y + 24, $x + 20, $y + 90); Start-Sleep 2; [Slow]::Over($x + 20, $y + 90, 300, 400); [Slow]::Over(300, 400, $x + 30, $y); [Slow]::Up(); Start-Sleep 3
node "$PSScriptRoot\drive.js" tabesc; $bad += $LASTEXITCODE            # let go back on the row: the same as Esc
[Slow]::Down($x, $y); [Slow]::Over($x + 8, $y + 24, $x + 20, $y + 90); Start-Sleep 2; [Slow]::Over($x + 20, $y + 90, 400, 400); Shot 'tabown'; [Slow]::Over(400, 400, 560, 60); Shot 'tabdesk'; [Slow]::Up(); Start-Sleep 7; Shot 'two'
node "$PSScriptRoot\drive.js" two; $bad += $LASTEXITCODE
$new = Get-ChildItem $desk -Filter *.pdf | Where-Object { $was.Name -notcontains $_.Name }; if ($new) { "FAIL the tab let go on the desktop left a file there: $($new.Name)"; $bad++ } else { 'ok   and no file is left on the desktop' }
Enter-Files @('PO 1.pdf'); Start-Sleep 3; Shot 'elsewhere'
node "$PSScriptRoot\drive.js" elsewhere; $bad += $LASTEXITCODE
Add-Type 'public static class Fg { [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); }'
$r = New-Object Win+R; [void][Win]::GetWindowRect([Fg]::GetForegroundWindow(), [ref]$r); if ($r.L -lt 150 -and $r.T -gt 90) { 'ok   and that window is in front' } else { "FAIL and that window is in front $($r.L),$($r.T)"; $bad++ }
$x, $y = Tab-At 'tabfrom2'
[Slow]::Down($x, $y); [Slow]::Over($x + 8, $y + 24, $x + 20, $y + 90); Start-Sleep 2; [Slow]::Over($x + 20, $y + 90, 150, 560); Shot 'tabback'; [Slow]::Up(); Start-Sleep 5; Shot 'one'
node "$PSScriptRoot\drive.js" one; $bad += $LASTEXITCODE
Stop-Process $t -Force -ErrorAction SilentlyContinue
# maximized: a tab let go over the page of its own window gets its own window too; then back again, over what shows of the first one
Add-Type 'public static class Sw { [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr w, int how); }'
$big, $r = Where-Is; [void][Sw]::ShowWindow($big, 3); Start-Sleep 2; $x, $y = Tab-At 'tabready'
[Slow]::Down($x, $y); [Slow]::Over($x + 8, $y + 24, $x + 20, $y + 90); Start-Sleep 2; [Slow]::Over($x + 20, $y + 90, 400, 400); Shot 'maxown'; [Slow]::Up(); Start-Sleep 7; Shot 'maxtwo'
node "$PSScriptRoot\drive.js" ownpage; $bad += $LASTEXITCODE
$x, $y = Tab-At 'tabfrom2'
[Slow]::Down($x, $y); [Slow]::Over($x + 8, $y + 24, $x + 20, $y + 90); Start-Sleep 2; [Slow]::Over($x + 20, $y + 90, 1005, 400); Shot 'maxback'; [Slow]::Up(); Start-Sleep 5
node "$PSScriptRoot\drive.js" one; $bad += $LASTEXITCODE
[void][Sw]::ShowWindow($big, 9); Start-Sleep 2
node "$PSScriptRoot\drive.js" changed; $bad += $LASTEXITCODE
Shot 'changed'
# quick print, on a printer that writes a PDF to a file without asking for a name
$paper = Join-Path $Out 'printed.pdf'
Add-PrinterPort -Name $paper; Add-Printer -Name 'pdFU test printer' -DriverName 'Microsoft Print To PDF' -PortName $paper
$env:PDFU_PAPER = $paper
node "$PSScriptRoot\drive.js" print; $bad += $LASTEXITCODE
Shot 'printed'
Enter-Files @('PO 1.pdf', 'PO 2.pdf') 'pdFU.print'
node "$PSScriptRoot\drive.js" printverb; $bad += $LASTEXITCODE
# close it as the X does; open again: the size is kept and a file from before opens without a question
function PressX { $h, $r = Where-Is; [Mouse]::Click($r.Rr - 31, $r.T + 22) }
node "$PSScriptRoot\drive.js" windows; $bad += $LASTEXITCODE
Shot 'saved-as'
PressX; Start-Sleep 1; Shot 'unsaved'
node "$PSScriptRoot\drive.js" unsaved; $bad += $LASTEXITCODE
$p = Get-Process pdFU; PressX; if (-not $p.WaitForExit(8000)) { 'FAIL did not close'; $bad++; $p.Kill() } else { 'ok   closes with the X' }
Start-Sleep 2; Start-Process $Exe
node "$PSScriptRoot\drive.js" again; $bad += $LASTEXITCODE
Shot 'again'
node "$PSScriptRoot\drive.js" update; $bad += $LASTEXITCODE
Shot 'update'
Enter-Files @('PO 3.pdf'); Start-Sleep 4; $env:PDFU_TWO = $Exe
node "$PSScriptRoot\drive.js" update; $bad += $LASTEXITCODE
Shot 'update2'
node "$PSScriptRoot\drive.js" mail; $bad += $LASTEXITCODE
Shot 'mail'
Get-Process pdFU -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2
$env:PDFU_TEST_DATA = Join-Path $env:TEMP 'pdfu-no'; $env:PDFU_TEST_NO = '1'; $one = '"' + (Join-Path $folder 'PO 1.pdf') + '"'
$app = Start-Process $Exe -ArgumentList $one -PassThru; node "$PSScriptRoot\drive.js" no; $bad += $LASTEXITCODE
if (-not $app.WaitForExit(8000)) { $app.Kill() }; Start-Sleep 2; $env:PDFU_TEST_NO = $null
Start-Process $Exe -ArgumentList $one; node "$PSScriptRoot\drive.js" yes; $bad += $LASTEXITCODE
Get-Process pdFU -ErrorAction SilentlyContinue | Stop-Process -Force
& $Exe --unregister | Out-Null; Start-Sleep 1
if (Test-Path 'HKCU:\Software\Classes\SystemFileAssociations\.pdf\shell\pdFU.combine') { 'FAIL --unregister leaves the right-click menu'; $bad++ } else { 'ok   --unregister takes the right-click menu away' }
Stop-Process $site -Force
if ($bad) { "$bad FAILED"; exit 1 } else { 'ALL PASSED' }
