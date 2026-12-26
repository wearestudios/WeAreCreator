# Self-hosted fonts

Served from this folder and declared in `src/index.css`. Both sources are
licensed under the **SIL Open Font License 1.1** (`OFL.txt` beside this file),
which permits embedding and redistribution with the licence attached.

| File | Family | Axes / weight | Source |
| --- | --- | --- | --- |
| `instrument-sans-latin.woff2` | Instrument Sans | wght 400–700 | `@fontsource-variable/instrument-sans` 6.0.0, `files/instrument-sans-latin-wght-normal.woff2` |
| `instrument-sans-rupee.woff2` | the rupee sign for it | wght 400–700 | Geist's, from `@fontsource-variable/geist` 5.3.1, `files/geist-latin-ext-wght-normal.woff2`, subset to U+20B9 |

Instrument Sans has no rupee sign in any of its files. Geist's stands at the
same height as Instrument's figures (0.71 of an em against 0.72), so it is the
one declared under the family's name for that character.

`scripts/build-fonts.py` writes both files and prints the metric overrides for
the fallback faces in `index.css`. Re-run it if a file here changes:

    python3 scripts/build-fonts.py <folder of the source files> frontend/public/fonts

`public/index.html` preloads the latin file, and `backend/public_pages.py`
declares both for the pages the backend renders. The fallback faces
(`Instrument Sans Fallback`, metric-matched to Arial/Liberation Sans, and an
`Android` one, to Roboto) come out of the same script run.
