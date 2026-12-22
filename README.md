# Traycer RTL add-on

[עברית](README.he.md)

Makes Hebrew, Arabic and other right-to-left text display correctly in the [Traycer](https://traycer.ai) desktop app.

> **Unofficial.** This is a community add-on, not made by or affiliated with Traycer. It changes files inside your installed Traycer folder (a few lines and two small files, all listed below) and is fully reversible.

## What it fixes

Traycer lays every chat reply out left-to-right. With Hebrew that puts list bullets, quote bars and table columns on the wrong side, and mixed Hebrew/English lines read out of order. With the add-on, each block follows its own language.

| Before | After |
| --- | --- |
| ![Before: everything on the left](docs/before.png) | ![After: Hebrew on the right, English and code on the left](docs/after.png) |

- Hebrew paragraphs, headings, lists, quotes and tables are laid out right-to-left.
- English text next to them stays left-to-right.
- Code blocks always stay left-to-right.
- The box you type in follows the language you type, and your sent messages and the suggested next-step buttons are laid out the same way.
- It works on replies that are still streaming in, and on old messages too.

## Requirements

- Windows 10 or 11 with PowerShell 5.1 or newer (already included)
- The Traycer desktop app (tested on **1.5.4**)

macOS and Linux are not supported by the scripts. See [Manual install](#manual-install-other-systems).

## Install

```powershell
git clone https://github.com/AmitRevivo/traycer-rtl-addon.git
cd traycer-rtl-addon
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

Then reload the Traycer window (**Ctrl+R**), or close and reopen Traycer.

The script finds Traycer by itself (the running app first, then the usual install folders). If it cannot, point it at the folder that holds `Traycer.exe`:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 -TraycerDir "C:\path\to\Traycer"
```

`-DryRun` shows what would change and changes nothing.

## After a Traycer update

An update replaces the app's files, which removes the add-on, and Hebrew goes back to the left. To check and fix:

```powershell
powershell -ExecutionPolicy Bypass -File .\status.ps1     # ACTIVE, WIPED, NOT INSTALLED, ...
powershell -ExecutionPolicy Bypass -File .\install.ps1    # put it back (safe to repeat)
```

Then reload the window. `git pull` first if you want the newest version of the add-on.

## Uninstall

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

This removes the link, deletes the two files and forgets the install (`last-install.json`). Traycer's `index.html` is left byte-for-byte as it was originally.

## What it changes on your machine

All inside `<Traycer folder>\resources\renderer\`:

| File | Change |
| --- | --- |
| `index.html` | Four lines added, between `<!-- rtl-addon:begin -->` and `<!-- rtl-addon:end -->`, that load the two files below |
| `rtl-addon.js` | New file (from `src/rtl-addon.js`) |
| `rtl-addon.css` | New file (from `src/rtl-addon.css`) |
| `index.html.rtl-addon.bak` | A copy of the clean `index.html`, made before the first change |

The scripts make no network connections and read nothing outside Traycer's folder and this repository. They are short, so read them before you run them. The add-on also writes `last-install.json` in this folder to remember what it installed.

## How it works

Traycer's screen is a web page. The add-on runs inside it and sets the HTML `dir` attribute, by the same rules everywhere it can:

- **Every block** (paragraph, heading, table cell, list, quote, table) gets `rtl` or `ltr` from most of its words, written out explicitly. Not from its first letter, which is what the browser's `dir="auto"` does: a Hebrew paragraph that opens with an English word, like **Bun:**, would turn left-to-right. A tie goes to the first word, and words inside code are not counted.
- **List items** are left alone so they follow their list. An item that opens with an English word does not jump out of a Hebrew list.
- **Code** is never touched.

Where they apply:

| Part of the screen | What the add-on does |
| --- | --- |
| Replies, plans, reasoning (rendered markdown) | The rules above |
| Your sent messages | The rules above, and the whole message takes a direction the same way |
| The box you type in (and editable artifacts) | `dir="auto"` on the editor itself only, plus a CSS rule (`unicode-bidi: plaintext`) that orders each line by its own first letter. Nothing inside the editor is marked: the editor rebuilds a line whenever something inside it changes, which makes typing stutter |
| Suggested next-step buttons | Each button gets `rtl` or `ltr` the same way |

The stylesheet moves the places where Traycer hard-codes the left side to the start or end of the writing direction: table header alignment and cell dividers, list and quote indents in the message box and in sent messages, and the next-step button layout (alignment, copy button, arrow). Left-to-right content looks exactly as before.

It works on a short timer and only watches for added content and text changes, so it keeps up with streaming replies and cannot loop on its own edits. Any error inside it is swallowed so it cannot break the app.

## Known limits

- **Not covered yet:** tool rows and titles.
- The box you type in takes its alignment from its first letter (unlike the rest), and each line is ordered by its own first letter, so an English line under a Hebrew one is right-aligned (but reads in the right order). The grey hint shown in an empty box stays on the left.
- A list written in English with one Hebrew item stays left-to-right (the Hebrew item reads correctly but is left-aligned).
- A Traycer update removes it (see above). There is no automatic re-apply.
- Tested on Traycer 1.5.4 only. Another version works as long as the names below (Troubleshooting step 3) are still there.

## Troubleshooting

1. Run `status.ps1`:
   - `WIPED`: a Traycer update removed the add-on. Run `install.ps1` and reload.
   - `MISSING`: same, but on the same Traycer version (a repair or reinstall). Run `install.ps1`.
   - `DAMAGED`: `index.html` has only half of the add-on block (edited by hand?). Delete the lines between `<!-- rtl-addon:begin -->` and `<!-- rtl-addon:end -->` (whichever is there) and run `install.ps1`, or reinstall Traycer.
2. If `install.ps1` says it found no `</head>`, Traycer's `index.html` changed shape. Nothing was changed. Open `<Traycer folder>\resources\renderer\index.html`, find where `<head>` ends, and adjust `Find-HeadCloseLineStart` in `lib.ps1`.
3. If the block is present but some text is still wrong, Traycer may have renamed things. Search the files in `resources\renderer\assets\` for the name the broken part relies on:

   | Part | Names |
   | --- | --- |
   | Replies, plans, reasoning | `md-prose`; tables: `traycer-md-th`, `traycer-md-td` |
   | The box you type in | `data-composer-editor` |
   | Your sent messages | `data-user-message-display`, `data-chat-find-unit` |
   | Next-step buttons | `traycer-next-steps`, `right-1.5`, `data-icon` `inline-start` |

4. If Traycer starts marking blocks with its own `dir`, the add-on keeps anyone else's explicit `dir` and does nothing, which is correct. Run `uninstall.ps1`.
5. Run the tests: `npm install` then `npm test`.

Open an issue with your Traycer version and a description of what you see.

## Manual install (other systems)

The scripts are Windows-only and untested elsewhere, but the add-on is two plain files. In your Traycer installation, find the `resources/renderer` folder (it holds `index.html` and an `assets` folder). Copy `src/rtl-addon.js` and `src/rtl-addon.css` into it, and add these lines just before `</head>` in `index.html`:

```html
<link rel="stylesheet" href="./rtl-addon.css">
<script src="./rtl-addon.js" defer></script>
```

Then reload the window. Traycer's page allows scripts and styles from its own folder, which is why this loads. Keep a backup of `index.html` first.

## Development

```
src/rtl-addon.js     the behaviour (sets dir attributes)
src/rtl-addon.css    the left-side fixes (tables, lists, quotes, next steps)
install.ps1          install / re-install
uninstall.ps1        remove
status.ps1           read-only check
lib.ps1              helpers shared by the scripts
test/run-tests.mjs   DOM tests (jsdom)
test/lib.tests.ps1   tests for lib.ps1 (PowerShell 5.1)
```

`npm install` then `npm test` runs both. The version lives in `package.json`; `src/rtl-addon.js` reports the same one as `window.__traycerRtlAddon.version`.

## Credit and license

MIT, see [LICENSE](LICENSE). Traycer itself is open source ([traycerai/traycer](https://github.com/traycerai/traycer)); this add-on exists because the same fix is not in the app yet.
