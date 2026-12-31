# pdFU

**PDF editing. Fast. Free. For <u>U</u>.**

A fast PDF viewer and editor that runs in Edge or Chrome. It can also be installed as an app.

Web address: https://twapplications.github.io/pdFU/

Tools: text, highlight, box and circle outlines, line, underline, arrow, signatures that you draw, type in a handwriting font, or upload from a picture (Space places your ★ favourite; Quick sign, once turned on in Settings, remembers where a form is signed and signs the next one like it with one key), whiteout and redact boxes, and a "Redacted copy" that really removes what's under those boxes.

Pictures (PNG, JPG, GIF, WebP, BMP) open as PDFs, one page each. OCR reads the words on scanned pages (English, using Tesseract inside the page) and adds them as hidden text, so you can find, select and copy them.

Actions ▾ → Header & footer adds page numbers, dates or text to every page. Edit changes the PDF's own words, and moves, resizes, turns, flips, replaces, saves or deletes the pictures already in it. Actions ▾ → Link makes words, or a box, open a web page, an email or a page of the PDF; links that came with a file can be clicked. Actions ▾ → Background puts a colour or a picture behind the pages, as if they were printed on it (scans too). Properties, at the bottom, shows the file's size, dates and page size, your edits and the password, and changes or clears its title, author, subject and keywords. The side panel's Attached tab holds files that travel inside the PDF. Actions ▾ → Watermark puts DRAFT, COPY, CONFIDENTIAL, your own words or a logo across the pages as see-through ink, and stays editable when the file is reopened. File ▾ → Compress reduces the file size: big scans and photos are saved at less detail (four levels), and the file is packed tightly.

Form → Find the fields for me turns a blank form into a fillable one: it adds a field at each empty box, table cell, write-on line, typed ____ and ☐ square, names each from the words beside it, and spots dates and signatures. A row of little letter boxes becomes one field with a letter in each. It works on scanned forms too (better after OCR). The fields are ordinary ones, to check and change.

Actions ▾ → Compare shows two versions side by side with the changes in the text highlighted; Pages to pictures saves or copies pages as PNG/JPG pictures or text.

Your PDFs never leave your computer. The page opens and saves files locally and sends nothing anywhere. Signatures are kept in the browser's storage on your PC.

## Install as an app (Edge)

1. Open the pdFU web address in Edge.
2. Click the "App available" icon in the address bar (or **⋯ → Apps → Install pdFU**).
3. pdFU now has its own window, Start menu entry and taskbar icon, and it works offline.
4. To open PDFs with it, right-click a PDF → **Open with → pdFU**. To make it the default, go to **Settings → Apps → Default apps**, search for `.pdf`, and pick pdFU. The first time, Edge asks you to allow pdFU to open PDF files.

When a new version is published, the app shows **"A new version of pdFU is ready. Restart now"**. The version number is in the **?** window.

## Making changes

- `src/app.js`: the app's code. `src/template.html`: the layout and styles.
- Push to `main`, and GitHub Actions builds the app and publishes it to GitHub Pages within a couple of minutes.
- `VERSION` holds the major.minor number; the build number is added automatically.
- To undo a bad change, revert its commit and push.

Building locally:

```bash
./get_libs.sh
python3 build.py
```

This creates `dist/pdFU.html` (a single file you can double-click) and `site/` (the installable version).

## Third-party code

pdf.js (Apache-2.0), pdf-lib (MIT) and four handwriting fonts (Great Vibes, Dancing Script, Allura, Mr Dafoe; SIL Open Font License) are bundled. Their licences are embedded in the built page.
