using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Printing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;

namespace PdFU {
    // Quick print: straight to the printer, without a print window. pdFU draws the pages (it draws them on screen too, so
    // they look the same) and leaves them here as pictures; Windows' own printing puts each on a sheet.
    static class Paper {
        public class Page { public string File; public double W, H; }                 // the page's size in points (72 to the inch)
        static readonly string Temp = Path.Combine(Native.LongName(Program.Data), "Print");
        public static string NewFile() { Directory.CreateDirectory(Temp); var f = Path.Combine(Temp, Guid.NewGuid().ToString("N") + ".png"); File.WriteAllBytes(f, new byte[0]); return f; }
        public static bool Ours(string path) => Path.GetFullPath(path).StartsWith(Temp + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
        public static void CleanUp() { try { Directory.Delete(Temp, true); } catch (Exception) { /* none */ } }

        public static List<string> Names() { try { return PrinterSettings.InstalledPrinters.Cast<string>().OrderBy((n) => n, StringComparer.CurrentCultureIgnoreCase).ToList(); } catch (Exception) { return new List<string>(); } }
        public static string Usual() { try { var s = new PrinterSettings(); return s.IsValid ? s.PrinterName : null; } catch (Exception) { return null; } }

        // → the printer's name once Windows has every page; null when it was cancelled (a printer that makes files asks for a name)
        public static Task<string> Print(List<Page> pages, string printer, string title) => Task.Run(() => {
            using (var d = new PrintDocument()) {
                if (!string.IsNullOrEmpty(printer)) d.PrinterSettings.PrinterName = printer;
                if (!d.PrinterSettings.IsValid) throw new InvalidOperationException("no printer");
                d.PrintController = new StandardPrintController();                     // no "Printing page 1" window
                d.DocumentName = title.Length > 60 ? title.Substring(0, 60) : title;
                int at = 0;
                d.QueryPageSettings += (s, e) => e.PageSettings.Landscape = pages[at].W > pages[at].H;      // wide pages lie down, each by itself
                d.PrintPage += (s, e) => {
                    var p = pages[at]; var sheet = e.PageBounds; var area = e.PageSettings.PrintableArea; var g = e.Graphics;     // all in 1/100 inch
                    if (e.PageSettings.Landscape) area = new RectangleF(area.Y, area.X, area.Height, area.Width);
                    float w = (float)(p.W * 100 / 72), h = (float)(p.H * 100 / 72), k = 1;
                    var into = new RectangleF(0, 0, sheet.Width, sheet.Height);
                    if (w > sheet.Width + 2 || h > sheet.Height + 2) {                  // too big for the paper: made to fit what the printer reaches
                        into = area; k = Math.Min(area.Width / w, area.Height / h);
                    }
                    g.TranslateTransform(-e.PageSettings.HardMarginX, -e.PageSettings.HardMarginY);      // count from the paper's corner
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    using (var i = Image.FromFile(p.File)) g.DrawImage(i, new RectangleF(into.X + (into.Width - w * k) / 2, into.Y + (into.Height - h * k) / 2, w * k, h * k));
                    e.HasMorePages = ++at < pages.Count;
                };
                try { d.Print(); }
                catch (System.ComponentModel.Win32Exception x) when (x.NativeErrorCode == 1223 || x.NativeErrorCode == 63) { return null; }
                return d.PrinterSettings.PrinterName;
            }
        });
    }
}
