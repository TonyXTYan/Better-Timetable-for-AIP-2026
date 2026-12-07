# Page source

`build_program.py` builds hosted `index.html` (plus `program-assets/` and `sw.js`) and the self-contained `aip-2026-program.html` from these files:

- `page.html`: the HTML, from `<!DOCTYPE html>` to `</html>`, with the small scripts and
  styles in `<head>` that must run before the first paint. Its include markers stand for the other files.
- `styles.css`: the page's main `<style>`.
- `js/`: the page's main JavaScript, in parts by area (see `js/README.md`).
- `program-loading.html`: the hosted edition's loading and error messages.
- `service-worker.js`: the offline worker template, versioned at build time.

`page_template()` in `build_program.py` replaces each `@@INCLUDE name@@` line with that file's
text exactly as written, or for a pattern (`js/*.js`) with the text of every file it matches,
in name order (not names that start with a dot), joined with nothing between them (each file
must end with a newline, which becomes the end of its last line; the build stops if one does
not), then `main()` fills the other `@@...@@` placeholders (data, dates, fonts, dark-theme
tokens), in the CSS and JS as in the HTML.

When code is only moved between these files and `build_program.py`, the built page must stay
byte-for-byte the same: build before and after and compare with `cmp`.
