# Self-hosted fonts

Served from this folder and declared in `src/index.css`. Both families are
licensed under the **SIL Open Font License 1.1** (`OFL.txt` beside this file),
which permits embedding and redistribution with the licence attached.

| File | Family | Axes / weight | Source |
| --- | --- | --- | --- |
| `geist-latin.woff2` | Geist | wght 400–800 | `@fontsource-variable/geist` 5.3.1, `files/geist-latin-wght-normal.woff2`, narrowed from 100–900 |
| `bricolage-grotesque-latin.woff2` | Bricolage Grotesque | opsz 12–96, wght 500–800 | `@fontsource-variable/bricolage-grotesque` 5.3.2, `files/bricolage-grotesque-latin-opsz-normal.woff2`, narrowed from 200–800 |
| `geist-rupee.woff2`, `bricolage-grotesque-rupee.woff2` | the rupee sign for each | as above | the `latin-ext` file of the same package, subset to U+20B9 |

`scripts/build-fonts.py` narrows each weight axis to the range the site uses
(lossless inside it) and prints the metric overrides for the fallback faces in
`index.css`. Re-run it if a file here changes:

    python3 scripts/build-fonts.py <folder of the source files> frontend/public/fonts

Geist is every word on every page and Bricolage Grotesque draws titles and big
figures. `public/index.html` preloads both latin files, and
`backend/public_pages.py` declares them for the pages the backend renders. The
fallback faces (`Geist Fallback` and `Bricolage Fallback`, metric-matched to
Arial/Liberation Sans, and an `Android` one of each, to Roboto) come out of the
same script run.
