"""Draws 'Chip', an original cartoon preppy golfer, as four PNG frames."""
import subprocess, sys

INK = "#2b1d14"
SKIN = "#f4bc94"
NOSE = "#ee9876"
BROWN = "#6e4426"
S = f'stroke="{INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"'

DEFS = f"""
<defs>
  <pattern id="argyle" width="64" height="84" patternUnits="userSpaceOnUse" x="12" y="0">
    <rect width="64" height="84" fill="#f6a3bb"/>
    <path d="M32 0 L64 42 L32 84 L0 42 Z" fill="#3f9a63"/>
    <path d="M0 0 L64 84 M64 0 L0 84" stroke="#fff" stroke-width="2.5" stroke-dasharray="7 6"/>
  </pattern>
  <pattern id="tartan" width="56" height="56" patternUnits="userSpaceOnUse">
    <rect width="56" height="56" fill="#2f7d52"/>
    <rect y="18" width="56" height="16" fill="#1f2f5c" opacity=".55"/>
    <rect x="18" width="16" height="56" fill="#1f2f5c" opacity=".55"/>
    <rect y="44" width="56" height="3" fill="#f2d25c"/>
    <rect x="44" width="3" height="56" fill="#f2d25c"/>
  </pattern>
  <pattern id="socks" width="32" height="40" patternUnits="userSpaceOnUse">
    <rect width="32" height="40" fill="#ffffff"/>
    <path d="M16 0 L32 20 L16 40 L0 20 Z" fill="#f6a3bb"/>
  </pattern>
  <pattern id="tweed" width="10" height="10" patternUnits="userSpaceOnUse">
    <rect width="10" height="10" fill="#2a3d6b"/>
    <path d="M0 10 L10 0" stroke="#3b5288" stroke-width="2"/>
  </pattern>
</defs>"""


def arm(points, sleeve_to):
    """A thick arm: white polo sleeve to the first joint, skin after."""
    p = points
    sleeve = f'<path d="M{p[0][0]} {p[0][1]} L{sleeve_to[0]} {sleeve_to[1]}" stroke="{INK}" stroke-width="58" stroke-linecap="round"/>' \
             f'<path d="M{p[0][0]} {p[0][1]} L{sleeve_to[0]} {sleeve_to[1]}" stroke="#ffffff" stroke-width="48" stroke-linecap="round"/>'
    d = "M" + " L".join(f"{x} {y}" for x, y in [sleeve_to] + p[1:])
    skin = f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>' \
           f'<path d="{d}" fill="none" stroke="{SKIN}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>'
    return skin + sleeve


def club():
    return f"""
  <path d="M206 560 L162 1032" stroke="#9aa3ad" stroke-width="9" stroke-linecap="round"/>
  <path d="M206 560 L162 1032" stroke="#d9dee3" stroke-width="4" stroke-linecap="round"/>
  <path d="M210 520 L203 590" stroke="{INK}" stroke-width="18" stroke-linecap="round"/>
  <path d="M136 1030 C140 1012 178 1010 184 1028 C186 1046 140 1052 136 1030 Z" fill="#30343a" {S}/>"""


def face(mouth_open):
    if mouth_open:
        mouth = f"""
  <path d="M258 318 Q300 312 342 318 Q338 372 300 374 Q262 372 258 318 Z" fill="#6a1d24" {S}/>
  <path d="M266 322 Q300 318 334 322 L332 334 Q300 330 268 334 Z" fill="#fff"/>
  <ellipse cx="300" cy="358" rx="22" ry="10" fill="#e5707e"/>"""
    else:
        mouth = f'<path d="M256 318 Q300 356 344 318" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>'
    return f"""
  <ellipse cx="196" cy="250" rx="20" ry="28" fill="{SKIN}" {S}/>
  <ellipse cx="404" cy="250" rx="20" ry="28" fill="{SKIN}" {S}/>
  <ellipse cx="300" cy="238" rx="106" ry="118" fill="{SKIN}" {S}/>
  <path d="M196 196 Q188 230 204 246 Q206 220 214 204 Z" fill="{BROWN}" {S}/>
  <path d="M404 196 Q412 230 396 246 Q394 220 386 204 Z" fill="{BROWN}" {S}/>
  <circle cx="234" cy="290" r="16" fill="#f59a9a" opacity=".55"/>
  <circle cx="366" cy="290" r="16" fill="#f59a9a" opacity=".55"/>
  <ellipse cx="262" cy="222" rx="27" ry="34" fill="#fff" {S}/>
  <ellipse cx="338" cy="222" rx="27" ry="34" fill="#fff" {S}/>
  <circle cx="270" cy="216" r="11" fill="{INK}"/><circle cx="273" cy="212" r="3.5" fill="#fff"/>
  <circle cx="346" cy="216" r="11" fill="{INK}"/><circle cx="349" cy="212" r="3.5" fill="#fff"/>
  <circle cx="262" cy="222" r="38" fill="none" stroke="#c9a227" stroke-width="5"/>
  <circle cx="338" cy="222" r="38" fill="none" stroke="#c9a227" stroke-width="5"/>
  <path d="M300 222 L300 222" stroke="#c9a227" stroke-width="5"/>
  <path d="M224 170 Q256 150 288 168" fill="none" stroke="{BROWN}" stroke-width="10" stroke-linecap="round"/>
  <path d="M312 168 Q344 150 376 170" fill="none" stroke="{BROWN}" stroke-width="10" stroke-linecap="round"/>
  {mouth}
  <path d="M300 300 C276 292 244 300 236 322 C252 314 270 316 300 312 C330 316 348 314 364 322 C356 300 324 292 300 300 Z" fill="{BROWN}" {S}/>
  <ellipse cx="300" cy="270" rx="30" ry="27" fill="{NOSE}" {S}/>
  <ellipse cx="290" cy="261" rx="8" ry="5" fill="#fff" opacity=".6"/>"""


def cap():
    return f"""
  <path d="M188 200 C180 126 252 92 314 94 C386 98 430 146 414 198 C356 172 250 176 188 196 Z" fill="url(#tweed)" {S}/>
  <path d="M292 180 C342 166 412 168 442 186 C432 200 374 202 302 194 Z" fill="#1d2b4f" {S}/>
  <circle cx="306" cy="98" r="9" fill="#1d2b4f" {S}/>"""


def wave_hand(x, y):
    fingers = "".join(
        f'<rect x="{x+dx-8}" y="{y-58}" width="16" height="46" rx="8" fill="{SKIN}" {S} transform="rotate({a} {x+dx} {y-12})"/>'
        for dx, a in [(-18, -14), (-6, -4), (6, 4), (18, 14)])
    return fingers + f"""
  <rect x="{x-44}" y="{y-6}" width="40" height="16" rx="8" fill="{SKIN}" {S} transform="rotate(-35 {x-24} {y+2})"/>
  <ellipse cx="{x}" cy="{y}" rx="28" ry="26" fill="{SKIN}" {S}/>"""


def chip(mouth_open, cheer):
    if cheer:
        right = arm([(382, 386), (448, 300), (438, 196)], (420, 340)) + wave_hand(440, 188)
    else:
        right = arm([(382, 386), (446, 478), (382, 560)], (414, 432)) + f'<circle cx="382" cy="560" r="22" fill="{SKIN}" {S}/>'
    left = arm([(218, 386), (178, 470), (206, 548)], (198, 430)) + f'<circle cx="206" cy="552" r="24" fill="{SKIN}" {S}/>'

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1100" viewBox="0 0 600 1100">
{DEFS}
  <ellipse cx="300" cy="1052" rx="170" ry="22" fill="#000" opacity=".18"/>
  {club()}
  <path d="M244 960 L244 830 L290 830 L290 960 Z" fill="url(#socks)" {S}/>
  <path d="M310 960 L310 830 L356 830 L356 960 Z" fill="url(#socks)" {S}/>
  <path d="M226 958 C218 996 222 1022 260 1026 C292 1028 300 1010 292 958 Z" fill="#fff" {S}/>
  <path d="M236 970 C252 966 276 966 290 972 L292 1000 C272 994 250 996 232 1002 Z" fill="#7a4a26"/>
  <path d="M374 958 C382 996 378 1022 340 1026 C308 1028 300 1010 308 958 Z" fill="#fff" {S}/>
  <path d="M364 970 C348 966 324 966 310 972 L308 1000 C328 994 350 996 368 1002 Z" fill="#7a4a26"/>
  <path d="M232 604 C188 680 186 780 236 836 L292 836 C300 790 300 740 300 700 C300 740 300 790 308 836 L364 836 C414 780 412 680 368 604 Z" fill="url(#tartan)" {S}/>
  <rect x="234" y="822" width="60" height="18" rx="6" fill="#1f2f5c" {S}/>
  <rect x="306" y="822" width="60" height="18" rx="6" fill="#1f2f5c" {S}/>
  <path d="M212 392 C214 372 250 360 300 360 C350 360 386 372 388 392 L374 600 L226 600 Z" fill="url(#argyle)" {S}/>
  <path d="M262 362 L300 430 L338 362 Z" fill="#fff" {S}/>
  <path d="M262 362 L300 400 L338 362" fill="none" {S}/>
  <path d="M226 594 L374 594 L376 618 L224 618 Z" fill="#1f2f5c" {S}/>
  <rect x="288" y="592" width="24" height="28" rx="3" fill="#d8b44a" {S}/>
  <path d="M300 372 L248 330 L262 382 Z" fill="#fff" {S}/>
  <path d="M300 372 L352 330 L338 382 Z" fill="#fff" {S}/>
  {left}
  {right}
  {face(mouth_open)}
  {cap()}
</svg>"""


if __name__ == "__main__":
    out = sys.argv[1]
    for name, mo, ch in [("chip_idle", False, False), ("chip_talk", True, False),
                         ("chip_cheer", False, True), ("chip_cheer_talk", True, True)]:
        svg = f"{out}/{name}.svg"
        open(svg, "w").write(chip(mo, ch))
        subprocess.run(["rsvg-convert", "-w", "512", svg, "-o", f"{out}/{name}.png"], check=True)
