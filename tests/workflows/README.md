# Workflow tests

Longer tests that use pdFU the way a person does, several features on one file, and then check the saved
files with independent tools (qpdf through pikepdf, pypdf, pdftotext, pdffonts) rather than with pdFU itself.

| Test | What it does |
|---|---|
| `chain.js` | Password-protected file with a scan → OCR → text box → comment → form fields → insert and reorder pages → bookmark → header & footer → save → check → reopen → fill the fields → shrink → save → check again |
| `chain_forms.js` | Build a form with calculated totals → fill → save → check → reopen and change a value → move the form page, add a bookmark and comment → save → check the maths still works in a third opening |
| `chain_edit.js` | Edit existing words → redact a number → save (old words must be gone, not just covered) → save redacted copy → export and copy text (edits in, redacted words out, reading order kept) → export a picture; the redacted copy asks first and its OCR tick box makes the visible words searchable without the covered ones |
| `hostile.js`, `hostile2.js` | Twelve hostile or broken PDFs (endless loops, memory bomb, pop-up and print floods, attempts to send data out, damaged files). None may freeze pdFU, harm another window, reach the network or open windows |
| `interrupt.js` | Disk full and locked file while saving, disk full while exporting, the window closing mid-save and mid-shrink. Nothing lost or half-written; plain messages |
| `autodetect.js` | Find the fields for me on four kinds of form (typed ____ and ☐, drawn lines, boxed government-style, Word table), their scans and OCR'd scans: scored against the fields a person would expect. Also Ctrl+Z, no fields on documents that aren't forms, and a row of letter boxes becoming one comb field |
| `dates.js` | Date fields refuse dates that don't exist (month 13, 30 February) with the form's scripts on and off: the box stays to fix it, the saved PDF keeps the last real date, Esc puts it back, 29 February in a leap year is fine |
| `loupe.js` | The magnifier keeps up with forms: text typed and boxes ticked under the lens show in it straight away; the mouse wheel scrolls the page with the lens on, and + / − (keys or the pill at the top right) set its power |
| `checklist.js` | Redact boxes and a normal save (asks first, once per set of boxes; Save redacted copy removes the words), Whiteout's warning, a watermark applied twice, a digitally signed file (signed.pdf), U / Q and the magnifier bar |
| `chosen.js` | Whatever is chosen (tools, menus, bookmarks, Pages, Make form, Settings, Help) is blue with white words and a white icon, in light and dark |
| `cutoff.js` | The browser stops reading pdFU's page part way (it can, when several files arrive from Windows at once): pdFU still starts and opens every file |
| `sigline.js` | New signature on a sample line: size by the corners, up and down onto the line; the page, stamps and My signatures use it |
| `editslist.js` | The Edits list and its marks on the pages (never saved), the ⋯ button beside an item and beside the box being typed in |
| `missfields.js` | Make form's "Missing one? Click it": one click per field on the test forms, scans and a form the usual search can't read; look-alikes, groups, Esc |
| `shell.js` | pdFU inside its own Windows app, with a stand-in for Windows: files as tabs, Open and Save, email, title bar, unsaved work when closing |
| `desktop.js` | What the Windows app adds, from the page's side: Combine / Print / Turn into a PDF from a folder, the taskbar's recent files; and for everyone full screen (F11), Fit page, and an open file changed by another program |
| `windows.js` | Several pdFU windows (the Windows app): a tab moves with its unsaved work, Undo, page and zoom; a window dying or being too slow on the way loses and doubles nothing; both saving at once; a tab let go in another program: a copy goes there, and words under a box are asked about first; a file open in the other window is shown there; stamps, signatures and the look stay in step |
| `launch.js` | PDFs opened from Windows one launch at a time: ten become ten tabs in one window with the first showing, one already open shows its own tab, and nothing takes over while a window, Pages or Make form is open |
| `radius.js` | Corner radius: a small live picture of the box (the picked box's own shape) while the number changes, gone after 2 seconds or a click elsewhere |
| `stylebar.js` | The Style box with 14 files open, at six widths: there only with a tool or picked item that has a colour, never over the tabs, the page never moves, the current tab stays in view; arrows at each end when the tabs don't fit; round colours with a ring |
| `tabs.js` | Several documents at once: each tab keeps its unsaved markups, undo and password when you switch; opening files while work is unsaved adds tabs; after a crash every unsaved tab is offered back |
| `fmtkeys.js` | Ctrl+B / I / U work like a word processor: the next words typed or just the selected words; mixed styles show on the page, save with real bold / italic fonts and come back on reopening; a selected box changes as a whole; with no text box, Ctrl+B still adds a bookmark |
| `titlebar.js` | The installed app's title bar: Undo / Redo and the file name move up beside the window buttons (Edit group leaves the toolbar); a browser tab keeps them in the toolbar |
| `opentyping.js` | Words still being typed count as unsaved work: Open (with Edge's file picker) or clicking another tab while a text box is open keeps them in their own tab, with no save-or-lose question |
| `print.js` | Print hands the browser's PDF viewer the finished PDF (real text, not pictures); where the viewer is off, the picture fallback turns each sheet to suit its page (mixed landscape / portrait) on A4 and Letter, with no spill-over sheets |
| `editspaces.js` | Edit text keeps runs of spaces ("Name:   Taylor" stays three spaces; single spaces stay single) |
| `selmenu.js` | The font and line style boxes open pdFU's own list: mouse (also while typing in a text box), keyboard (Enter, a letter, Esc), fonts shown in themselves |
| `autofilled.js` | Find the fields for me on a filled-in report: a field over each value (table values by column heading, an empty box under a heading counted as part of it, underlined values, Label: value lines, an empty Label: among them), keeping the value at the page's size; no slivers or note sentence; saved fields drawn at that size |
| `fitlong.js` | Shrink long text to fit: on for new fields; a long value drawn smaller in the form builder and the saved file (readers type at the set size), marked so pdFU shrinks it again as it's filled in; off keeps the set size |
| `cornerlabels.js` | Find the fields for me on boxes with a tiny label in the corner (a bill of lading's signature strip): a field beside each label at the box's full height; a label under a label is not a filled-in value |
| `orgplus.js` | Pages: a + before each page and after the last; it adds a blank page or pages from a PDF right there; Esc closes its menu, not the Pages view |
| `crashundo.js` | After a crash, the recovered work keeps its Undo and Redo history (back to the last page change) |
| `recent.js` | Recent files on the start screen: newest first, no repeats; one click opens one again; × and Clear; a file that has gone is taken off with a message; Settings → Start screen: on/off and how many (1–10) |
| `splashfolders.js` | Settings → show quick saving folders on the start screen: off by default; on, only the ticked folders show; remembered; order by dragging, nicknames, three rows at most |
| `help.js` | The ? window: Shortcuts, How to and Features pages; search finds matches across all three; features open with a click; X, Esc and ? work |
| `untrusted.js` | What comes from a file someone else could have changed: every value in pdFU's own list of markups and in a backup is swapped for bad ones, and nothing may reach the app's page; no script but pdFU's own runs. The author's limits (copying, low quality printing), bookmarks with odd links, a password changed while the recovery copy is written |
| `correctness.js` | What must come out right in the saved file: sums in fields with a decimal comma (scripts on and off, opened again, numbers that were there already), dates that don't exist or aren't finished, links into a page that was scaled, new fields with Polish, Greek, Russian and Japanese starting text, and new fields on turned pages. |
| `fieldkept.js` | The field picked in the Form fields panel stays picked while another tool is used, and from Fill in to Edit fields and back |
| `fields.js` | The Form fields panel: finds or places fields, lists them by page, marks the empty ones, goes to one on a click, follows Tab, counts signatures, leaves tick boxes out of the count |
| `review312.js` | What the independent review of build 312 found: leftovers in redacted copies (background, attached files, link addresses, spots on flat pages), attachments taken out for good, touching pictures, slow attaching, copied links, cropped pictures, unsigned fields |
| `review315.js` | What the review of build 315 found: a sliced photo next to another picture, redacted pages from several PDFs, pasting while switching tabs, logos on signature fields, paperclips, one-way link spots, which links are left out and said so |
| `review316.js` | What the review of build 316 found: a covered scan in one PDF when pages of two are saved together, an attachment tied to a page by its own copy, Ctrl+Z while pictures are being pasted |
| `stamphover.js` | The hover card under a stamp or numbered marker on the page: a double-click changes it; when it shows, where, and when it goes |
| `wmangle.js` | Watermark direction: Diagonal, Straight or any angle typed in, on the page, in the saved file and when opened again |
| `rail.js` | The strip of icons down the right: opens and closes the panels, Settings and Help at the bottom, hover cards beside it, small windows, and what the next file opens with |
| `bookmarks.js` | Bookmarks go to the words you selected or the view as it was, also at the end of a page; the how-to finds the buttons, also with the side panel hidden |
| `textboxes.js` | Edit text's button for a thin box round every piece of text that can be changed: off to begin with, remembered, also on pages scrolled to and round text already changed |
| `background.js` | A colour or a picture behind the pages: on screen, saved, reopened, in a redacted copy |
| `links.js` | Links on words, a line or a box; followed, changed, saved, reopened, after pages move, in a redacted copy |
| `pictures.js` | Edit: the pictures already in a PDF, moved, resized, turned, flipped, doubled, replaced, saved and deleted, however the page draws them (cut to a frame or a circle, in a drawing, in slices, see-through, on a turned page): only that picture changes, what is taken out leaves the file, scans and masked pictures are left alone, undo step by step |
| `properties.js` | Properties (details, edits, password) and attached files: kept, saved, taken out, undo |
| `updated.js` | A new version while files are open: Save and restart saves every one and restarts, also when the browser asks, refuses at first or wants another click; Restart without saving and Cancel do what they say |
| `everyday.js` | Everyday use: Undo and Redo for form answers, saving with a field still in use (totals up to date, a date that doesn't exist stops it), Space and Enter on the button the keyboard is on, Find in added text and form answers, what tabs and tools tell screen readers, moving pages with the keyboard. With slow or hanging form scripts, nothing typed is lost when saving or changing tabs |
| `formorder.js` | Forms whose scripts start late, answer slowly or hang: typing, Esc, Undo, lists, ticks and tabs always count whole and in order. Random visits to a form are done slowly and as fast as possible; both must save the same (`QP_SEEDS=25-60` tries others) |
| `redactleaks.js` | What a redacted copy, a deleted page and "Save as new PDF" leave behind: a picture, drawing or drawing code shared between pages of which another page shows only a part, other programs' comments, comments on a scan, one list of pictures for all pages, pages with Redact boxes saved as a new PDF. Every object of the saved files is searched (PyMuPDF) |
| `redactsharp.js` | Save redacted copy: the pages that become pictures are 400 dpi and lossless, so they stay sharp |
| `ocrbars.js` | OCR beside a Redact box: the code in the next table cell is read (bars and table lines are painted out of what the reader sees), nothing under the bar comes back |
| `backup.js` | Settings → Backup: saved to one file and restored, with and without a password, on a new computer or beside what's there; wrong password, wrong file, tampered file, storage full; the reminder |
| `menukeys.js` | Every drop-down menu by keyboard: Esc closes it and nothing else, arrows, Home / End, Tab, Enter and Space |
| `letters.js` | Letters the PDF's own fonts lack (Ł Ω ≤ ✓ 日, Hebrew, emoji) are saved as they look on screen, never as "?": text boxes, bubbles, stamps, header, watermark; still editable after reopening |
| `ocrseparators.js` | OCR keeps real separators (`LOT \| HEAT`, `+0.002 / -0.000`, `PASS / FAIL`, `12/21/2026`) but no dust or table borders, and never doubles a word the two readings split differently |
| `ocrtables.js` | OCR in tables: the sides of short cells aren't read as `[`, `\|` or a 1 (`148.00` must not become `1148.00`), in separate rows, thick borders, tight cells and a tilted scan; letters that nearly fill a cell stay whole; real brackets and bars stay; weights read `40 lb`, not `40 Ib` |
| `extract.js` | Pages: Extract, Save as new PDF… saves the selected pages (order shown, markups, turning) as a PDF of their own, named after the file and pages; the open file is unchanged |
| `extracttab.js` | Pages: a tick box on every page, Select all / Clear, and Extract, Open in new tab: the ticked pages as a new, not yet saved PDF; the open file is unchanged |
| `locked.js` | More → Save a non-editable copy…: answers and markups become part of the page; no fields, annotations or editable markups left; comments left out; no "Sign here"; the working file unchanged |
| `neverlose.js` | Work never goes missing on the way: a file that doesn't open (password cancelled, damaged, gone) leaves your tab unsaved as it was; a text box or comment still being typed survives switching and closing tabs, a crash and closing the window; a file saved as a download shows what was saved; a file changed by someone else with the same size and time still asks |
| `locksafe.js` | A protected PDF keeps both its passwords and its limits: opened with either password, saved, saved again, and brought back after a crash; no password is written in the recovery copy (checked with PyMuPDF) |
| `namedlinks.js` | Links that name their place in the file go to the right page after combining, in a redacted copy and in pages saved as a new PDF (checked with pypdf) |
| `saveall.js` | Save all: the button shows with 2+ files changed; Ctrl+Alt+S saves each in turn, leaves unchanged files alone, and comes back to the tab you were on |
| `share.js` | File ▾ → Share: the PDF with its changes goes to the browser's Share window (a stand-in in the test); hidden where files can't be shared; anything still under a Redact or Whiteout box is asked about every time, and the redacted copy is clean; a slow build gets a one-click Share card; Help finds it |
| `pagemenu.js` | The Pages side panel: Edit pages opens the Pages view, ⋯ on a page turns, duplicates, adds after, saves or deletes just that page |
| `undoclean.js` | Everything undone or deleted again: no "Unsaved changes" left; anything still different (or not certain) stays unsaved |
| `findscope.js` | Find the fields for me: This page or All pages, in Make form and in the Form fields panel |
| `shapelook.js` | Background (none, solid, any colour) of numbered markers, boxes and circles, and a marker's outline, shape, number colour and words around the number: style bar, screen, saved PDF, remembered |
| `underline.js` | Underline text and Cross out text: placed on the words, saved, still editable; own shortcut keys stay |
| `manyfiles.js` | Split, and Compress multiple PDFs: right pages and names, nothing overwritten, protected and signed files handled, originals unchanged |
| `center.js` | Center on page and top to bottom, in the ⋯ menu: one thing, two as one, a moved line of the PDF, not for highlights |
| `textsize.js` | A text box's corners change the size of its letters (Select, Edit, while typing), the other corner stays; moving never changes the size |
| `scalepages.js` | Measure: the scale for this page, all pages or some pages; it says so where a page has its own, and what is measured there follows |
| `measurecolour.js` | Measure: the dot of a row changes that measurement's colour, Colour at the top all of them and new ones (remembered); undo, Esc, any other colour, the saved PDF |
| `ocrsize.js` | Editing a line that OCR read keeps the size its words have on the picture; words that show keep theirs |
| `tocline.js` | A line of a contents page, edited or moved: grey dots stay grey, page numbers stay lined up |
| `leader.js` | A marker's line to what it is about: pressed and dragged, every shape, moved, turned, the page turned, its end, taken off, the saved PDF |
| `balloons.js` | The Balloons panel: names, dragging a row to another number, only sorting, counts apart, copy for Excel, kept in the PDF |
| `markcount.js` | Numbered markers: a card for a number that is there already, one count for the PDF or one per page |
| `movelines.js` | Edit: Ctrl+click multiple lines or paragraphs and move them together by dragging or with the arrow keys: nothing changes until they move, one step of undo, no cover hides a moved line, the saved PDF agrees |
| `paragraph.js` | Edit by paragraph: which lines belong together, lines breaking where they did, wrapping while typing, the warning when it runs into other text, saved, opened again, undone, searched, exported, on a turned page; the Line / Paragraph switch; no letters lost from fonts on the computer |
| `listarrow.js` | A drop-down list shows a small arrow while filling in, on screen only, never in the saved PDF |
| `tables.js` | Actions > Tables to Excel: every table of tables.pdf comes out row for row (tables.json), pages without one give none; the .xlsx holds real numbers, dates and merged cells; draw a box, copy, added and hidden words, a scan read in the window; tick boxes (ticks.pdf, ticks_scan.pdf) as ☐ and ☑ |
| `measure.js` | Measure: scale from the title block, a known length or typed; distances, paths and areas that hold on to the drawing's own points; ticked ones added up, list dragged into order, Copy for Excel; off the page with Done and remembered, or kept and saved. Fixtures: `measure_fixture.py` |
| `listorder.js` | Edits, comments and attached files dragged into an order of your own, kept in the PDF; + Add a comment in the Comments panel |
| `quicksign.js` | Quick sign: sign a form once, J remembers it (signature, today's date, own words), J signs the next one like it: other data, lower line, scan, several in one PDF, another page number, two signers. Mill test reports (mtr_*.pdf, from mtr_fixture.py): onto the line without a question. Several signatures on a page, check marks, answers in fields (Quick fill), one undo. Another form gets nothing, a changed one or a line already signed asks; Settings, menu, backup |
| `twopages.js` | Two pages side by side: pairs, sharp, stepping by two, the clicked page is current, remembered, back to the old zoom |
| `pagebar.js` | The page bar in the status bar: never over the page, at six widths and while making a form; page number, zoom menu, hover cards |
| `pagelists.js` | "Only these pages" (2-3, 5) in Header & footer, Watermark, Export and stamps; a page that isn't there; two messages one after another |
| `themes.js` | Settings → Appearance: Automatic follows Windows and changes with it; Light / Dark stay put and are remembered; light toolbar, dark dialogs, the page stays white |
| `heavy.js` | Six A1 drawing sheets with 40,000 lines each: open, page through, zoom, 300 markups, find, save (timings) |

## Running

```bash
pip install pikepdf pypdf cryptography reportlab pillow
python3 tests/workflows/make_fixtures.py
python3 tests/workflows/make_hostile.py
python3 tests/workflows/make_autodetect.py   # needs PyMuPDF for the scanned copies
python3 build.py
python3 -m http.server 8125 --bind 127.0.0.1 --directory site &
node tests/workflows/chain.js
```

To run them all, a few at a time (this also makes the test files and starts the server):

```bash
tests/workflows/run_all.sh
```

GitHub runs all of them on every change to main, split over six machines, and only publishes pdFU if they pass. A change of wording or colours only, with `[wording]` in its commit message, is published after the short set (`quick` in publish.yml); the full set still runs.
A test that fails is run once more on its own first, because a busy machine can trip a timing.

`QP_URL` sets the address (default `http://127.0.0.1:8125`), `QP_FIXTURES` the test files folder (default
`fixtures/`) and `QP_OUT` where saved files go (default `out/`). Each test ends with `ALL PASSED` or a list of
what failed (`heavy.js` prints timings).
