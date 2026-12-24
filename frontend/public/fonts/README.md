# Self-hosted fonts

Served from this folder and declared in `src/index.css`. All five families are
licensed under the **SIL Open Font License 1.1** (`OFL.txt` beside this file),
which permits embedding and redistribution with the licence attached.

| File | Family | Axes / weight | Source |
| --- | --- | --- | --- |
| `fraunces-latin-normal.woff2` | Fraunces | opsz 9–144, wght 400–700, WONK | Google Fonts, `family=Fraunces:ital,opsz,wght,WONK@0,9..144,400..700,0..1;1,9..144,400..700,0..1`, latin subset |
| `fraunces-latin-italic.woff2` | Fraunces italic | opsz 9–144, wght 400–700, WONK | same request, italic latin file |
| `inter-tight-latin.woff2` | Inter Tight | wght 400–600 | `@fontsource-variable/inter-tight` 5.3.0, `files/inter-tight-latin-wght-normal.woff2` |
| `jetbrains-mono-latin-400.woff2` | JetBrains Mono | 400 (static) | `@fontsource/jetbrains-mono` 5.3.0, `files/jetbrains-mono-latin-400-normal.woff2` |
| `geist-latin.woff2` | Geist (the signed-in app only) | wght 400–800 | `@fontsource-variable/geist` 5.3.1, `files/geist-latin-wght-normal.woff2`, narrowed from 100–900 |
| `bricolage-grotesque-latin.woff2` | Bricolage Grotesque (the signed-in app only) | opsz 12–96, wght 500–800 | `@fontsource-variable/bricolage-grotesque` 5.3.2, `files/bricolage-grotesque-latin-opsz-normal.woff2`, narrowed from 200–800 |
| `geist-rupee.woff2`, `bricolage-grotesque-rupee.woff2` | the rupee sign for each | as above | the `latin-ext` file of the same package, subset to U+20B9 |

**Why Fraunces comes from Google and not fontsource:** no
`@fontsource-variable/fraunces` file carries exactly the axes the site uses.
`wonk` has WONK but no opsz; `opsz`/`standard` have opsz but no WONK; `full` has
all of them plus SOFT, which the site deliberately does not load. Google's
CSS API subsets axes to the request, so asking for `ital,opsz,wght,WONK`
returns files with no SOFT axis at all.

`scripts/build-fonts.py` narrows each weight axis to the range the site uses
(lossless inside it) and prints the metric overrides for the fallback faces in
`index.css`. Re-run it if a file here changes:

    python3 scripts/build-fonts.py <folder of the source files> frontend/public/fonts

**Geist and Bricolage Grotesque are the app's, and only the app's.** They are
declared beside the other three but nothing on a public page sets text in
them, so a visitor to the marketing site, the sign-in screens or the 404 never
downloads them. Inside `[data-surface="app"]` (written on `<html>` for every
signed-in screen) Geist is the one sans and Bricolage Grotesque draws the
screen's title and its big figures. The pre-paint script in
`public/index.html` preloads Geist on those paths only. The fallback faces
(`Geist Fallback` and `Bricolage Fallback`, metric-matched to Arial/Liberation
Sans, and an `Android` one of each, to Roboto) come out of the same script run.
