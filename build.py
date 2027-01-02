"""Builds pdFU: the app plus pdf.js, pdf-lib, fonts, character maps and decoders, all embedded
(gzip + base64) so the page never fetches anything else.

  dist/pdFU.html   single file you can double-click
  site/                the installable app for the web address (index.html, manifest, offline worker, icons)

Run ./get_libs.sh once first. The version is VERSION, or the QUICKPDF_VERSION environment variable.
The light and dark themes are made from the stylesheet by themes.py."""
import base64
import themes
import gzip
import hashlib
import json
import re
import io
import os
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).parent
LIBS = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "libs"
RELEASE = (HERE / "VERSION").read_text().strip()          # what people see, e.g. 1.0
VERSION = os.environ.get("QUICKPDF_VERSION") or RELEASE     # full number, e.g. 1.0.7, used for updates
BUILD = VERSION[len(RELEASE) + 1:] if VERSION.startswith(RELEASE + ".") else ""
PDFJS = LIBS / "pdfjs" / "package"
PDFLIB = LIBS / "pdflib" / "package"


def fontkit_js():
    """fontkit cuts a font down to the letters used, but keeps where each letter starts divided by two, so letters
    of an odd length came out missing in the saved file (Carlito, many free fonts): each is now filled up to 4 bytes."""
    js = (LIBS / "fontkit" / "package" / "dist" / "fontkit.umd.min.js").read_text("utf-8")
    was = "return this.glyf.push(o),this.loca.offsets.push(this.offset)"
    assert js.count(was) == 1, "fontkit changed: look at the letter-length fix again"
    return js.replace(was, "o.length%4&&(o=b.concat([o,b.alloc(4-o.length%4)]));" + was).encode("utf-8")


def pack(data: bytes) -> str:
    return base64.b64encode(gzip.compress(data, 9, mtime=0)).decode()


def sealed(html: str) -> str:
    """Only pdFU's own scripts may run: the page's rules name each one by its fingerprint. Script that got into the
    page any other way (through a tampered PDF, say) is refused by the browser."""
    own = re.findall(r"<script>(.*?)</script>", html, re.S)
    assert len(own) == 3, "inline scripts changed"
    marks = " ".join("'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'" for s in own)
    assert html.count("{{SCRIPT_HASHES}}") == 1
    return html.replace("{{SCRIPT_HASHES}}", marks)


def classic_worker(src: str) -> bytes:
    """Chromium won't start module workers on file:// pages, so turn pdf.js's worker into a classic script.
    Its only module syntax is the final export line and import.meta.url (used just to compute a base URL)."""
    tail = "export{WorkerMessageHandler};"
    assert src.rstrip().endswith(tail), "pdf.js worker layout changed"
    src = src.rstrip()[: -len(tail)]
    assert src.count("import.meta.url") == 2
    src = src.replace("import.meta.url", "self.location.href")
    assert "import.meta" not in src and "export{" not in src
    return src.encode()


def fit_text(src: str) -> str:
    """A text field marked /QPFit (pdFU's "Shrink long text to fit") keeps its set size, made smaller only as
    far as needed for its text to fit the box, when pdf.js draws it as it's filled in."""
    old = "_computeFontSize(e,t,a,n,s,r){"
    assert src.count(old) == 1, "pdf.js worker changed: update fit_text()"
    src = src.replace(old, "_computeFontSize(e,t,a,n,s,r){const res=this._qpComputeFontSize(e,t,a,n,s,r),m=this.data.defaultAppearanceData.fontSize;"
        "if(!this._qpFit||!m||!a)return res;let z=m;"
        "if(-1===s){const w=this._getTextWidth(a,n)*m;if(w>t&&w>0)z=Math.floor(t/w*m*100)/100}"
        "else{const L=a.split(/\\r\\n?|\\n/).map(x=>{const c=n.encodeString(x).join(\"\");return{line:c,glyphs:n.charsToGlyphs(c),positions:n.getCharPositions(c)}});"
        "const big=f=>{let h=0;for(const c of L){h+=this._splitLine(null,n,f,t,r,c).length*f*1.35;if(h-.13*f>e+1)return!0}return!1};"
        "for(;z>4&&big(z);)z=Math.max(4,z-0.5)}"
        "if(z>=m)return res;z=Math.max(4,z);return[res[0].replace(/[\\d.]+(\\s+Tf)/,z+\"$1\"),z,-1===s?res[2]:1.35*z]}"
        "_qpComputeFontSize(e,t,a,n,s,r){")
    old = 'if(" "===r.unicode)if(d+g>n){f.push(e.substring(m,a));m=a;d=g;c=-1;u=-1}'      # a line that breaks at a space: the next one doesn't start with it
    assert src.count(old) == 1, "pdf.js worker changed: update fit_text()"
    src = src.replace(old, old.replace("m=a;d=g;", "m=s;d=0;"))
    old = 'class TextWidgetAnnotation extends WidgetAnnotation{constructor(e){super(e);const{annotationGlobals:t,dict:a}=e;'
    assert src.count(old) == 1, "pdf.js worker changed: update fit_text()"
    src = src.replace(old, old + 'this._qpFit=(a.get("QPFit")??a.get("Parent")?.get?.("QPFit"))===!0;this._qpWrap=(a.get("QPWrap")??a.get("Parent")?.get?.("QPWrap"))===!0;this._qpV=a.get("QPV")??-1;')
    # line breaks typed for a one-line field: only the first was taken out, and the rest made the text fall back to another
    # font at a size of its own. They are lines here, and blank ones above and below don't count
    old = 'else c=[i.replace(/\\r\\n?|\\n/,"").normalize("NFC")];'
    assert src.count(old) == 1, "pdf.js worker changed: update fit_text()"
    src = src.replace(old, 'else c=this._qpFit&&!this.data.comb&&/[\\r\\n]/.test(i)?i.trim().split(/\\r\\n?|\\n/).map(e=>e.normalize("NFC")):[i.replace(/[\\r\\n]+/g," ").normalize("NFC")];')
    old = "m=h;t=u+1;c=-1;d=0"        # where a line wraps, pdf.js skips the first letter of the next one when it adds up its width: that line could lose its last letter
    assert src.count(old) == 1, "pdf.js worker changed: update fit_text()"
    src = src.replace(old, "m=h;t=u;c=-1;d=0")
    # /QPWrap (Easy forms): a one-line field whose text is too long for it goes onto more lines when that prints
    # clearly bigger than shrinking it to one line; between words only, and centred in the height of the box
    old = '[d,g,b]=this._computeFontSize(m-2,u-4,i,w,h,u-2)}let y=w.descent;'
    assert src.count(old) == 1, "pdf.js worker changed: update fit_text()"
    src = src.replace(old, '[d,g,b]=this._computeFontSize(m-2,u-4,i,w,h,u-2);const W=this._qpFit&&!this.data.comb&&(this._qpV>=0||-1===h&&j.length>1?this._qpLay(m-1,u-4,j,w,g,h):this._qpWrap&&-1===h&&this._qpLines(m-1,u-4,j[0],w,g));'
        'if(W){const A=w.ascent||.72,D=Math.abs(w.descent||.21),z=W.z,L=1.12*z,B=(W.l.length-1)*L+(A+D)*z,T={shift:0};'
        'return`/Tx BMC q ${l}BT ${d.replace(/[\\d.]+(\\s+Tf)/,z+"$1")} 1 0 0 1 0 0 Tm ${W.l.map((e,t)=>this._renderText(e,w,z,u,this.data.textAlignment,T,2,t?-L:(0===this._qpV&&B<m-4?m-2:2===this._qpV&&B<m-4?B+2:(m+B)/2)-A*z)).join("\\n")} ET Q EMC`}}let y=w.descent;')
    old = "_qpComputeFontSize(e,t,a,n,s,r){"
    src = src.replace(old, "_qpLay(e,t,a,n,g,h){let l=a.slice();for(;l.length>1&&!l[0].trim();)l.shift();for(;l.length>1&&!l.at(-1).trim();)l.pop();"
        "if(1===l.length&&-1===h)return this._qpWrap&&this._qpLines(e,t,l[0],n,g)||{l,z:g};const W=x=>this._getTextWidth(x,n);"
        "for(let z=this.data.defaultAppearanceData.fontSize||Math.min(12,e/1.35);;z-=.25){const end=z<=4;"
        "if(!end&&l.some(x=>(this._qpWrap||h>0?x.split(/\\s+/):[x]).some(y=>W(y)*z>t)))continue;const o=this._qpWrap||h>0?l.flatMap(x=>x.trim()?this._splitLine(x,n,z,t,t).map(y=>y.trim()):['']):l;if(end||o.length*1.12*z<=e)return{l:o,z}}}"
        "_qpLines(e,t,a,n,g){const base=this.data.defaultAppearanceData.fontSize||Math.min(12,e/1.35);if(g>=base-.01||!/\\S\\s+\\S/.test(a))return null;"
        "const big=Math.max(...a.split(/\\s+/).map(x=>this._getTextWidth(x,n)));for(let z=base;z>=5&&z>1.08*g;z-=.25){if(big*z>t)continue;"
        "const l=this._splitLine(a,n,z,t,t).map(x=>x.trim());if(l.length*1.12*z<=e)return{l,z}}return null}" + old, 1)
    return src


def sandbox_module():
    """pdf.js's form-script sandbox and its QuickJS engine as one module: the engine is handed its .wasm
    (embedded) instead of fetching it, so the page still loads nothing from anywhere."""
    qjs = (PDFJS / "wasm" / "quickjs-eval.js").read_text()
    assert qjs.count("export default QuickJS;") == 1
    qjs = qjs.replace("export default QuickJS;", "")
    sb = (PDFJS / "build" / "pdf.sandbox.min.mjs").read_text()
    old = "const{default:e}=await(import(\n/*webpackIgnore: true*/\n/*@vite-ignore*/\n`${t}quickjs-eval.js`)),r=await e();"
    assert sb.count(old) == 1, "pdf.sandbox.min.mjs changed: update sandbox_module()"
    sb = sb.replace(old, "const e=QuickJS,r=await e({wasmBinary:globalThis.__quickpdfQuickJSWasm,locateFile:()=>\"quickpdf-embedded:quickjs.wasm\"});")
    # its number rules: a box written 1.234,56 refused the results of its own sums (3.5), and 1,234.56 was read as 1.234
    for old, new in (("l=l.trim();o=e>1?", 'l=l.trim();a.willCommit&&e>1&&/^[+-]?[0-9]*[.][0-9]+$/.test(l)&&(l=l.replace(".",","));o=e>1?'),
                     ('t=t.trim().replace(",",".");', 't=t.trim();/[.].*,/.test(t)?t=t.replace(/[.]/g,""):/,.*[.]/.test(t)&&(t=t.replace(/,/g,""));t=t.replace(",",".");')):
        assert sb.count(old) == 1, "pdf.sandbox.min.mjs changed: update sandbox_module()"
        if new:
            sb = sb.replace(old, new)
    return (qjs + "\n" + sb).encode()


def sandbox_worker():
    """The same sandbox as a module worker, with pdFU's glue (src/sandbox-worker.js): a form script that never
    finishes then can't freeze the page, which ends the worker."""
    return sandbox_module() + (HERE / "src" / "sandbox-worker.js").read_bytes()


resources = {
    "sandbox-worker.mjs": sandbox_worker(),
    "quickjs.wasm": (PDFJS / "wasm" / "quickjs-eval.wasm").read_bytes(),
    "pdf.mjs": (PDFJS / "build" / "pdf.min.mjs").read_bytes(),
    "pdf.worker.js": classic_worker(fit_text((PDFJS / "build" / "pdf.worker.min.mjs").read_text())),
    "pdf-lib.js": (PDFLIB / "dist" / "pdf-lib.min.js").read_bytes(),
    "fontkit.js": fontkit_js(),
    "qpdf.js": (LIBS / "qpdf" / "package" / "dist" / "qpdf.js").read_bytes(),
    "qpdf.wasm": (LIBS / "qpdf" / "package" / "dist" / "qpdf.wasm").read_bytes(),
    "ocr-worker.js": ((LIBS / "tesseract" / "package" / "tesseract-core-simd-lstm.js").read_text() + "\n" +
                      (HERE / "src" / "ocr-worker.js").read_text()).encode(),
    "ocr.wasm": (LIBS / "tesseract" / "package" / "tesseract-core-simd-lstm.wasm").read_bytes(),
    "eng.traineddata": gzip.decompress((LIBS / "tessdata" / "package" / "4.0.0_best_int" / "eng.traineddata.gz").read_bytes()),
}
# Easy forms: a part of its own, only unpacked when its button is clicked
forms_src = HERE / "src" / "forms"
resources["forms.js"] = ("(() => { 'use strict';\n" + "\n".join(p.read_text() for p in sorted(forms_src.glob("*.js"))) + "\n})();\n").encode()
resources["forms.css"] = (forms_src / "forms.css").read_bytes()
for f in sorted((PDFJS / "standard_fonts").iterdir()):
    if f.suffix.lower() in (".pfb", ".ttf"):
        resources["fonts/" + f.name] = f.read_bytes()
SIG_FONTS = ("great-vibes", "dancing-script", "allura", "mr-dafoe")
for f in SIG_FONTS:
    resources[f"sigfont/{f}.woff2"] = (LIBS / "fonts" / f / "package" / "files" / f"{f}-latin-400-normal.woff2").read_bytes()
resources["stampfont/oswald-700.woff"] = (LIBS / "fonts" / "oswald" / "package" / "files" / "oswald-latin-700-normal.woff").read_bytes()   # the narrow stamp font
for name in ("openjpeg.wasm", "jbig2.wasm", "qcms_bg.wasm"):
    resources["wasm/" + name] = (PDFJS / "wasm" / name).read_bytes()
for f in sorted((PDFJS / "cmaps").iterdir()):
    if f.suffix == ".bcmap":
        resources["cmaps/" + f.name] = f.read_bytes()

# The free parts pdFU is made of, with their licences: the Credits window (About)
def licence(*names):
    return "\n\n".join((HERE / "src" / "licences" / n[4:] if n.startswith("src:") else LIBS / n).read_text(errors="replace").strip() for n in names)


APACHE = "pdfjs/package/LICENSE"
credits_list = [
    ("PDF.js", "Mozilla and contributors", "Shows PDF pages, and runs forms' own scripts", "Apache 2.0", licence(APACHE)),
    ("pdf-lib", "Andrew Dillon", "Writes your changes into the PDF", "MIT", licence("pdflib/package/LICENSE.md")),
    ("fontkit", "Devon Govett and the pdf-lib project", "Keeps the original fonts when you edit text", "MIT", licence("src:fontkit.txt")),
    ("qpdf", "Jay Berkenbilt, Manfred Holger and contributors", "Opens and saves PDFs with a password", "Apache 2.0",
     licence("src:qpdf-notice.txt", APACHE)),
    ("qpdf-wasm", "neslinesli93", "Lets qpdf run inside pdFU", "ISC", licence("qpdf/package/LICENSE")),
    ("zlib", "Jean-loup Gailly and Mark Adler", "Packs and unpacks data for qpdf", "zlib", licence("src:zlib.txt")),
    ("libjpeg-turbo", "The libjpeg-turbo Project and the Independent JPEG Group", "Reads JPEG pictures for qpdf", "IJG and BSD",
     "This software is based in part on the work of the Independent JPEG Group.\n\n" + licence("src:libjpeg-turbo.txt")),
    ("Tesseract OCR", "Ray Smith, Google and contributors", "Reads the words on scanned pages, with its English data", "Apache 2.0", licence(APACHE)),
    ("tesseract.js-core", "The Tesseract.js project", "Lets Tesseract run inside pdFU", "Apache 2.0", licence("tesseract/package/LICENSE")),
    ("Leptonica", "Dan Bloomberg", "Prepares pictures for Tesseract", "BSD", licence("src:leptonica.txt")),
    ("OpenJPEG", "UCLouvain and contributors", "Reads JPEG 2000 pictures", "BSD", licence("pdfjs/package/wasm/LICENSE_OPENJPEG", "pdfjs/package/wasm/LICENSE_PDFJS_OPENJPEG")),
    ("PDFium JBIG2", "The PDFium authors", "Reads black and white scans", "BSD and Apache 2.0", licence("pdfjs/package/wasm/LICENSE_JBIG2", "pdfjs/package/wasm/LICENSE_PDFJS_JBIG2")),
    ("qcms", "Mozilla and contributors", "Shows colours the way they were meant", "MIT", licence("pdfjs/package/wasm/LICENSE_QCMS", "pdfjs/package/wasm/LICENSE_PDFJS_QCMS")),
    ("QuickJS", "Fabrice Bellard, Charlie Gordon and contributors", "Runs forms' own scripts, sealed off", "MIT", licence("pdfjs/package/wasm/LICENSE_QUICKJS", "pdfjs/package/wasm/LICENSE_PDFJS_QUICKJS")),
    ("Adobe CMap files", "Adobe", "Reads Chinese, Japanese and Korean text", "BSD", licence("pdfjs/package/cmaps/LICENSE")),
    ("Foxit fonts", "The PDFium authors", "Stand in for common PDF fonts", "BSD", licence("pdfjs/package/standard_fonts/LICENSE_FOXIT")),
    ("Liberation fonts", "Red Hat and Google", "Stand in for common PDF fonts", "Open Font License", licence("pdfjs/package/standard_fonts/LICENSE_LIBERATION")),
] + [(f.replace("-", " ").title(), "Its authors, through Fontsource", "The narrow font on stamps" if f == "oswald" else "Handwriting for typed signatures", "Open Font License",
      licence(f"fonts/{f}/package/LICENSE")) for f in SIG_FONTS + ("oswald",)]
credits_json = json.dumps([dict(zip(("name", "by", "does", "lic", "text"), c)) for c in credits_list], ensure_ascii=False).replace("<", "\\u003c")
DRAFT_DAYS = re.search(r"\bDRAFT_DAYS = (\d+)", (HERE / "src" / "app.js").read_text()).group(1)
privacy = (HERE / "src" / "privacy.html").read_text().replace("{{DRAFT_DAYS}}", DRAFT_DAYS)

res_html = "\n".join(f'<script type="application/x-quickpdf" data-res="{k}">{pack(v)}</script>'
                     for k, v in resources.items())
res_html += f'\n<script type="application/json" id="credits-data">{credits_json}</script>'

icon_b64 = base64.b64encode((HERE / "src" / "icon.png").read_bytes()).decode()
logo_b64 = base64.b64encode((HERE / "src" / "icon-192.png").read_bytes()).decode()   # the start screen's logo: sharp on any screen
app_js = (HERE / "src" / "app.js").read_text()
assert "</script" not in app_js
template = (HERE / "src" / "template.html").read_text()
template, n_theme = themes.build(template)          # light / dark themes from the one stylesheet
template = (template.replace("{{PRIVACY}}", privacy).replace("{{RESOURCES}}", res_html).replace("{{APP_JS}}", app_js)
            .replace("{{ICON_B64}}", icon_b64).replace("{{LOGO_B64}}", logo_b64).replace("{{VERSION}}", VERSION)
            .replace("{{RELEASE}}", RELEASE).replace("{{BUILD}}", f" (build {BUILD})" if BUILD else ""))

# 1) single file
out = HERE / "dist" / "pdFU.html"
out.parent.mkdir(exist_ok=True)
out.write_text(sealed(template.replace("{{PWA_HEAD}}", "")), encoding="utf-8")
print(f"wrote {out} ({out.stat().st_size / 1e6:.1f} MB, {len(resources)} embedded resources)")

# 2) installable app
site = HERE / "site"
shutil.rmtree(site, ignore_errors=True)
site.mkdir()
pwa_head = ('<link rel="manifest" href="manifest.webmanifest">\n'
            '<meta name="theme-color" content="#23272e">\n'
            '<link rel="apple-touch-icon" href="icon-192.png">')
(site / "index.html").write_text(sealed(template.replace("{{PWA_HEAD}}", pwa_head)), encoding="utf-8")
(site / "sw.js").write_text((HERE / "src" / "web" / "sw.js").read_text().replace("{{VERSION}}", VERSION), encoding="utf-8")
shutil.copy(HERE / "src" / "web" / "manifest.webmanifest", site)
for name in ("icon-192.png", "icon-512.png", "icon-maskable-512.png"):
    shutil.copy(HERE / "src" / name, site)
(site / "privacy.html").write_text((HERE / "src" / "web" / "privacy-page.html").read_text().replace("{{PRIVACY}}", privacy), encoding="utf-8")
(site / ".nojekyll").write_text("")
print(f"wrote {site}/ (version {VERSION})")
