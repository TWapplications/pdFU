"""Light and dark themes, made at build time from the one stylesheet in src/template.html.

pdFU's look has two kinds of surface: the chrome (toolbars, menus, side panels: dark) and the sheets (dialogs:
light). Every grey in the stylesheet becomes a CSS variable, named for its surface, its role (background, text or
border) and its colour. :root keeps today's value. html.light turns the chrome's greys light; html.dark turns the
sheets' greys dark. Colours (the accent blue, reds, greens), shadows and the document itself (pages, previews,
the magnifier) are left alone. Because each value is replaced where it stands, the cascade is unchanged.
"""
import colorsys
import re

KEEP = re.compile(r"\.page\b|\.textLayer|\.qp-field|\.editor\b|\.thumb \.pv|\.org-pv|#loupe\b|#loupe |#ttip|#note-pop|#np-|\.np-|"
                  r"\.cmp-page|#sig-pad|preview|\.fp-sample|\.pick\b|canvas|#toast|#busy|::selection|\.swatch|#sn-colors|#sn-dcolors|"
                  r"#wm-colors|#sig-inks|#sig-fonts button|#tb-logo|\.cmp-m\b|\.cmp-t\b|html\.(light|dark)")
HEX = re.compile(r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b")


def _rgb(h):
    if len(h) in (3, 4):
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)), (h[6:8] if len(h) == 8 else "")


def _hex(rgb, alpha):
    return "#" + "".join(f"{round(max(0, min(1, c)) * 255):02x}" for c in rgb) + alpha


def neutral(h):
    (r, g, b), _ = _rgb(h)
    _, l, s = colorsys.rgb_to_hls(r, g, b)
    return max(r, g, b) - min(r, g, b) < 0.12 or s < 0.12


def shift(h, fn, sat=0.85):
    (r, g, b), a = _rgb(h)
    hh, l, s = colorsys.rgb_to_hls(r, g, b)
    return _hex(colorsys.hls_to_rgb(hh, max(0, min(1, fn(l))), s * sat), a)


def light_chrome(h, role):           # dark chrome → light chrome
    (r, g, b), a = _rgb(h)
    if role == "fg" and not neutral(h):        # light coloured text (a pale blue link) → the same colour, darker
        l = colorsys.rgb_to_hls(r, g, b)[1]
        return shift(h, lambda l: 1.0 - l * 0.85, 1) if l > 0.6 else None
    if a and max(r, g, b) < 0.05:
        return None                  # see-through black (edges, shadows): works on light too
    if a and min(r, g, b) > 0.95:
        return "#000000" + a         # see-through white (a hover on dark) → see-through black
    l = colorsys.rgb_to_hls(r, g, b)[1]
    if role == "fg":
        return None if l < 0.45 else shift(h, lambda l: 1.02 - l * 0.98)
    return None if l > 0.6 else shift(h, lambda l: 1.063 - 0.8 * l)


def dark_sheet(h, role):             # light dialogs → dark dialogs
    (r, g, b), a = _rgb(h)
    if role == "fg" and not neutral(h):        # dark coloured text (navy, dark red) → the same colour, lighter
        l = colorsys.rgb_to_hls(r, g, b)[1]
        return shift(h, lambda l: max(0.68, 1.0 - l * 0.9), 1) if l < 0.56 else None
    if a and max(r, g, b) < 0.05:
        return "#ffffff" + a         # see-through black (a hover on light) → see-through white
    if a and min(r, g, b) > 0.95:
        return None
    l = colorsys.rgb_to_hls(r, g, b)[1]
    if role == "fg":
        return None if l > 0.64 else shift(h, lambda l: max(0.64, 1 - l * 0.9))
    if l < 0.4:
        return None
    return _hex(colorsys.hls_to_rgb(0.6, 0.95 - 0.8 * l, 0.14), a) if neutral(h) else shift(h, lambda l: 0.95 - 0.8 * l, 0.6)   # greys with the panels' touch of blue


def role_of(prop):
    prop = prop.strip().lower()
    if prop.startswith("background"):
        return "bg"
    if prop in ("color", "caret-color", "-webkit-text-fill-color", "fill", "accent-color"):
        return "fg"
    if prop.startswith(("border", "outline", "scrollbar-color", "text-decoration", "column-rule")):
        return "bd"
    return None


def sheet_names(html):
    """ids and classes found only inside <dialog> elements"""
    inside, outside = set(), set()
    pos = 0
    for m in re.finditer(r"<dialog\b.*?</dialog>", html, re.S):
        for part, bucket in ((html[pos:m.start()], outside), (m.group(0), inside)):
            for a in re.finditer(r'\b(id|class)="([^"]+)"', part):
                for n in a.group(2).split():
                    bucket.add(("#" if a.group(1) == "id" else ".") + n)
        pos = m.end()
    for a in re.finditer(r'\b(id|class)="([^"]+)"', html[pos:]):
        for n in a.group(2).split():
            outside.add(("#" if a.group(1) == "id" else ".") + n)
    return inside - outside


def build(template):
    m = re.search(r"<style>(.*?)</style>", template, re.S)
    css, body_html = m.group(1), template[m.end():]
    sheets = sheet_names(body_html)
    defs = {}                                # var name → (default, light, dark)

    def surface(sel):
        if KEEP.search(sel):
            return None
        toks = set(re.findall(r"[#.][A-Za-z][\w-]*", sel))
        return "s" if re.search(r"\bdialog\b", sel) or toks & sheets else "c"

    def rule(sel, body):
        decls = body.split(";")
        bgs = [d.split(":", 1)[1] for d in decls if ":" in d and role_of(d.split(":", 1)[0]) == "bg"]
        coloured = any("var(--accent" in v or any(not neutral(x) for x in HEX.findall(v)) for v in bgs)
        sels = [s.strip() for s in sel.split(",")]
        surf = {surface(s) for s in sels}
        if None in surf or len(surf) != 1:
            return body                      # mixed or kept: leave as it is
        surf = surf.pop()
        out = []
        for d in decls:
            if ":" not in d:
                out.append(d); continue
            prop, val = d.split(":", 1)
            if prop.strip() == "color-scheme" and surf == "c" and "dark" in val:
                defs["--th-scheme-c"] = ("dark", "light", "dark")
                out.append(f"{prop}: var(--th-scheme-c)"); continue
            role = role_of(prop)
            if not role or (coloured and role == "fg"):
                out.append(d); continue

            def sub(mm):
                h = mm.group(1)
                if not neutral(h) and role != "fg":
                    return mm.group(0)          # coloured fills and borders stay; coloured text is kept readable below
                lt = light_chrome(h, role) if surf == "c" else None
                dk = dark_sheet(h, role) if surf == "s" else None
                if not lt and not dk:
                    return mm.group(0)
                name = f"--th-{surf}{role}-{h.lower()}"
                defs[name] = ("#" + h, lt or "#" + h, dk or "#" + h)
                return f"var({name})"
            out.append(prop + ":" + HEX.sub(sub, val))
        return ";".join(out)

    def walk(text):
        res, i = [], 0
        while i < len(text):
            j = text.find("{", i)
            if j < 0:
                res.append(text[i:]); break
            sel = text[i:j]
            depth, k = 1, j + 1
            while depth and k < len(text):
                depth += {"{": 1, "}": -1}.get(text[k], 0); k += 1
            inner = text[j + 1:k - 1]
            s = sel.strip()
            if s.startswith("@media") or s.startswith("@supports"):
                res.append(sel + "{" + walk(inner) + "}")
            elif s.startswith("@") or s.startswith(":root"):
                res.append(sel + "{" + inner + "}")
            else:
                head = re.sub(r"/\*.*?\*/", "", sel, flags=re.S)
                res.append(sel + "{" + rule(head, inner) + "}")
            i = k
        return "".join(res)

    new_css = walk(css)
    root = ":root {" + "".join(f" {n}: {v[0]};" for n, v in sorted(defs.items()) if not n.startswith("__")) + " }\n"
    # the stylesheet's own variables for the chrome (--bar, --bg, ...)
    first = css[:css.find("}")]
    for name, val in re.findall(r"(--bar|--bar2|--bar-fg|--bar-dim|--bg|--line):\s*#([0-9a-fA-F]{3,8})", first):
        lt = light_chrome(val, {"--bar-fg": "fg", "--bar-dim": "fg", "--line": "bd"}.get(name, "bg"))
        if lt:
            defs["__" + name] = ("#" + val, lt, "#" + val)
    light = "html.light {" + "".join(f" {n.lstrip('_') if n.startswith('__') else n}: {v[1]};" for n, v in sorted(defs.items()) if v[1] != v[0]) + " }\n"
    dark = "html.dark {" + "".join(f" {n}: {v[2]};" for n, v in sorted(defs.items()) if v[2] != v[0]) + " }\n"
    return template[:m.start()] + "<style>\n" + root + light + dark + new_css + "</style>" + template[m.end():], len(defs)
