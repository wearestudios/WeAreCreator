"""The look of the public pages this server renders itself.

`/c/{id}`, `/brands/{id}`, `/work`, `/influencer-marketing/{slug}` and
`/survey` are HTML the backend writes, because the crawlers that build a
WhatsApp preview run no JavaScript. The rest of the public site is React. This
module is what makes the two read as one site: the same colours, type, menu and
footer as `components/marketing/` in the frontend, written once instead of once
per page.

Pure functions over strings. Nothing here reads the database or the request.

**Every asset is a path on the site's own origin** (`/fonts`, `/brand`,
`/img`), which the forwarder in `frontend/api/index.js` puts these pages
behind. No page here asks a third party for anything.
"""

from html import escape

# The palette, from `html[data-surface="app"]` in `index.css`. Red
# is a fill with ink on it, never white: white on this red is 3.76:1.
PAGE = "#FFFFFF"
CARD = "#FFFFFF"
LINE = "#E0E0E4"
INK = "#17171A"
GREY = "#63636B"
QUIET = "#EFEFF1"
WASH = "#F5F5F6"
RED = "#FF2731"

_LATIN = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,"
    "U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,"
    "U+FEFF,U+FFFD"
)


def _face(family: str, file: str, weights: str, chars: str) -> str:
    return (
        f'@font-face{{font-family:"{family}";font-weight:{weights};font-display:swap;'
        f'src:url("/fonts/{file}.woff2") format("woff2");unicode-range:{chars}}}'
    )


_FONTS = "\n".join(
    (
        _face("Instrument Sans", "instrument-sans-latin", "400 700", _LATIN),
        _face("Instrument Sans", "instrument-sans-rupee", "400 700", "U+20B9"),
    )
)

SITE_CSS = f"""{_FONTS}
*{{box-sizing:border-box}}
html{{-webkit-text-size-adjust:100%;font-variant-numeric:tabular-nums}}
body{{margin:0;background:{PAGE};color:{INK};font:15px/1.55 "Instrument Sans",system-ui,-apple-system,sans-serif}}
a{{color:inherit}}
p,h1,h2,h3,ul,dl,dd,figure,blockquote{{margin:0}}
a:focus-visible,button:focus-visible,summary:focus-visible{{outline:2px solid {INK};outline-offset:2px}}
h1,h2,h3,.title{{font-weight:600;text-wrap:balance;overflow-wrap:anywhere}}
h1{{font-size:clamp(2.375rem,4.8vw,4.25rem);line-height:1.04;letter-spacing:-.03em}}
h2{{font-size:clamp(1.5rem,2vw,1.875rem);line-height:1.12;letter-spacing:-.02em}}
h3{{font-size:1.25rem;line-height:1.2;letter-spacing:-.015em}}
.wide{{width:100%;max-width:96rem;margin:0 auto;padding:0 1rem}}
.stack{{display:grid;gap:1.75rem}}
.stack>*,.row2>*,.row3>*{{min-width:0}}
.logo{{display:block;aspect-ratio:4.226;height:34px;background:{RED};-webkit-mask:url(/brand/lockup-horizontal.svg) center/contain no-repeat;mask:url(/brand/lockup-horizontal.svg) center/contain no-repeat}}
.white{{background:#fff}}
.bar{{position:sticky;top:0;z-index:10;background:{PAGE};border-bottom:1px solid {LINE}}}
.bar .wide{{display:flex;align-items:center;justify-content:space-between;min-height:4.25rem;padding:0 1rem}}
.bar nav a,.bar .side a{{text-decoration:none;font-weight:500}}
.bar nav,.bar .side{{display:none;align-items:center}}
.menu{{position:relative}}
.menu summary{{list-style:none;cursor:pointer;display:flex;align-items:center;min-height:2.75rem;padding:0 1.25rem;border:1px solid #C9C9CF;border-radius:10px;background:{CARD};font-weight:500}}
.menu summary::-webkit-details-marker{{display:none}}
.menu ul{{position:absolute;right:0;top:3.25rem;width:15rem;list-style:none;padding:.5rem 1.25rem;background:{CARD};border-radius:12px;border:1px solid {LINE}}}
.menu .ask{{display:flex;margin:.5rem 0}}
.menu li a:not(.btn){{display:flex;align-items:center;min-height:3.25rem;text-decoration:none;font-weight:600;font-size:1.05rem}}
.btn{{display:inline-flex;align-items:center;justify-content:center;min-height:3rem;padding:0 1.5rem;border-radius:10px;border:0;background:{INK};color:#fff;font:600 1rem/1.2 "Instrument Sans",system-ui,sans-serif;text-decoration:none;cursor:pointer}}
.btn.primary{{background:{RED};color:{INK}}}
.btn.quiet{{background:{PAGE};border:1px solid #C9C9CF;color:{INK}}}
.actions{{display:flex;flex-wrap:wrap;gap:.75rem}}
/* A section is a heading under a rule. Nothing on these pages is boxed but the
   grey panel that holds the one thing to do. */
.part{{border-top:1px solid {LINE};padding-top:1.35rem}}
.part>h2+*,.part>h3+*{{margin-top:.75rem}}
.part>p+p{{margin-top:.75rem}}.part>.actions{{margin-top:1.25rem}}
.part p,.part .pre{{max-width:68ch}}
.panel{{background:{WASH};border-radius:14px;padding:1.25rem}}
.panel>h2+*,.panel>p+*{{margin-top:1rem}}
.stack>h2{{margin-bottom:0}}
[hidden]{{display:none!important}}
.photo{{position:relative;isolation:isolate;overflow:hidden;border-radius:14px;background:{INK};color:#fff;display:flex;flex-direction:column;justify-content:flex-end;gap:.6rem;padding:1.25rem;text-decoration:none}}
.photo>img{{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover}}
.photo::before{{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(to top,rgb(10 10 12/.92),rgb(10 10 12/.72) 35%,rgb(10 10 12/.3) 68%,rgb(10 10 12/.12))}}
/* No picture is a plain grey panel in ink, as `BriefPhoto` is in the app. */
.photo.plain{{background:{WASH};color:{INK}}}.photo.plain::before{{display:none}}
.photo.bare{{padding:0}}.photo.bare::before{{display:none}}
.hero{{min-height:25.5rem}}.hero.plain{{min-height:15rem}}
.tile{{min-height:17rem}}
.tile .title{{font-size:1.6rem;line-height:1.08;letter-spacing:-.025em}}
.over{{position:absolute;top:1rem;left:1rem;right:1rem;display:flex;justify-content:space-between;gap:.5rem}}
.tag{{display:inline-flex;align-items:center;min-height:2rem;padding:.2rem .7rem;border-radius:6px;background:#fff;color:{INK};font-size:.9rem;font-weight:500}}
.tag.dark{{background:rgb(10 10 12/.72);color:#fff}}
.tags{{display:flex;flex-wrap:wrap;gap:.5rem}}
.quiet-tag{{background:{QUIET}}}
/* Figures on one strip. The rule between two is the container's own ground
   showing through, so it is right however they wrap. */
.facts{{display:flex;flex-wrap:wrap;gap:1px;overflow:hidden;background:{LINE};border:1px solid {LINE};border-radius:14px}}
.fact{{flex:1 1 9.5rem;background:{PAGE};padding:1.1rem 1.25rem}}
.fact b{{display:block;font-weight:600;font-size:1.625rem;line-height:1.1;letter-spacing:-.025em;overflow-wrap:anywhere}}
.fact span{{display:block;margin-top:.3rem;color:{GREY}}}
.muted{{color:{GREY}}}
.lines{{list-style:none;padding:0}}
.lines>*{{padding:.85rem 0;border-top:1px solid {LINE}}}
.lines>*:first-child{{border-top:0}}
.pre{{white-space:pre-line;overflow-wrap:anywhere}}
.lead-text{{font-size:1.125rem;line-height:1.45;text-wrap:pretty}}
.intro-head{{display:grid;gap:1rem;padding-top:1.75rem}}.intro-head .lead-text{{max-width:44ch;color:{GREY}}}
.foot{{margin-top:2.5rem;padding-bottom:1.5rem}}
.foot .in{{border-top:1px solid {LINE};padding:2.25rem 0 0;display:flex;flex-wrap:wrap;justify-content:space-between;gap:2.5rem}}
.foot nav{{display:flex;flex-wrap:wrap;gap:2rem 3.5rem}}
.foot nav a{{display:flex;align-items:center;min-height:2.75rem;text-decoration:none;font-weight:500}}
.foot .logo{{height:46px}}
.foot .note{{max-width:44ch;margin-top:1rem;color:{GREY}}}
@media(min-width:48rem){{
.wide{{padding:0 2rem}}.stack{{gap:2.5rem}}
.bar .wide{{min-height:4.25rem;padding:0 2rem;justify-content:flex-start}}
.bar nav{{display:flex;gap:.25rem;margin-left:auto}}.bar .side{{display:flex;gap:.25rem}}.bar .side .btn{{margin-left:.75rem}}
.bar nav a,.bar .side a:not(.btn){{display:inline-flex;align-items:center;min-height:2.75rem;padding:0 .875rem;border-radius:10px}}.bar nav a:hover,.bar .side a:not(.btn):hover{{background:{QUIET}}}
.bar .side .btn{{min-height:2.75rem;padding:0 1.25rem;font-size:.9375rem}}.menu{{display:none}}
.panel{{padding:2rem}}.photo{{padding:1.5rem}}
.panel.ask-row{{display:flex;align-items:center;justify-content:space-between;gap:2rem}}.panel.ask-row>*{{margin-top:0}}
.hero{{min-height:34rem;padding:2.25rem}}.hero.plain{{min-height:20rem}}.intro-head{{padding-top:3rem}}.tile{{min-height:23rem}}
.row2{{display:grid;grid-template-columns:repeat(2,1fr);gap:2.5rem}}
.row3{{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem}}
.tiles{{gap:1rem}}
.split{{display:grid;grid-template-columns:1.6fr 1fr;gap:2.5rem}}
}}
@media(max-width:47.99rem){{.row2,.row3,.split{{display:grid;gap:1.75rem}}.tiles{{gap:.75rem}}}}
@media(prefers-reduced-motion:no-preference){{a,button,summary{{transition:background-color .15s ease}}}}
"""

HEAD = f"""<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="{PAGE}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/instrument-sans-latin.woff2" as="font" type="font/woff2" crossorigin>"""


def logo(white: bool = False) -> str:
    """The lockup, painted by a mask so one file serves both colours."""
    return (
        f'<span class="logo{" white" if white else ""}" role="img" '
        f'aria-label="WeAre Creators"></span>'
    )


def header(base: str, links, ask) -> str:
    """The site's menu. `links` are `(label, path)`, the React bar's own list, and
    `ask` is the one button, for whoever the page being read is written for.

    A `<details>` on a phone, because these pages have to work with no script.
    """
    b = escape(base)
    items = [f'<a href="{b}{escape(path)}">{escape(label)}</a>' for label, path in links]

    def button(classes: str) -> str:
        label, path = ask
        return f'<a class="{classes}" href="{b}{escape(path)}">{escape(label)}</a>'

    phone = "".join(
        f"<li>{a}</li>"
        for a in (*items, f'<a href="{b}/login">Sign in</a>', button("btn primary ask"))
    )
    return (
        f'<header class="bar"><div class="wide"><a href="{b}/">{logo()}</a>'
        f'<nav aria-label="Main">{"".join(items)}</nav>'
        f'<div class="side"><a href="{b}/login">Sign in</a>'
        f'{button("btn primary")}</div>'
        f'<details class="menu"><summary>Menu</summary><ul>{phone}</ul></details>'
        f"</div></header>"
    )


def footer(base: str, columns, year: int, note: str = "") -> str:
    """The site's footer. `columns` is `FOOTER_COLUMNS`, so no link is typed twice."""
    b = escape(base)
    cols = "".join(
        f'<div><p class="muted">{escape(heading)}</p>'
        + "".join(f'<a href="{b}{escape(path)}">{escape(label)}</a>' for label, path in links)
        + "</div>"
        for heading, links in columns
    )
    return (
        f'<footer class="wide foot"><div class="in"><div>{logo()}'
        + (f'<p class="note">{escape(note)}</p>' if note else "")
        + f'<p class="note">© {year} WeAre Studios</p></div>'
        f'<nav aria-label="Footer">{cols}</nav></div></footer>'
    )


def photo(slot: str, small: int, large: int, sizes: str) -> str:
    """One of the site's own photographs, by its slot. Decorative, so no alt."""
    return (
        f'<img src="/img/photos/{slot}-{small}.webp" '
        f'srcset="/img/photos/{slot}-{small}.webp {small}w, '
        f'/img/photos/{slot}-{large}.webp {large}w" sizes="{sizes}" alt="">'
    )
