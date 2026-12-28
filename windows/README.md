# pdFU for Windows

pdFU in its own window. It shows the same page as https://twapplications.github.io/pdFU/, so an update there reaches both;
this folder only does what a browser can't: PDF files with pdFU's icon, several files opening as tabs, saving in place in
any folder, a new email with the PDF attached, printing with one click, pdFU's own title bar, Combine / Print / Turn into a PDF on a right-click in a folder, the recent
files on the taskbar icon, and dragging the PDF out into an email or a folder.

- Build: `dotnet build -c Release` here (needs only the .NET SDK, also on Linux). It runs on Windows 10 and 11 as they come.
- `bridge.js` runs in the page before pdFU and gives it `window.pdfuShell`; `MainWindow.cs` answers. Only pdFU's own address is listened to.
- Tests: `test/run.ps1` runs the real app on Windows (the "Windows app" workflow); `tests/workflows/shell.js` checks the page's side anywhere.
- `pdFU.exe --unregister` takes a test copy out of Windows' list of PDF apps.
