#!/usr/bin/env python3
"""Turn a flat-colour picture into a full-size applique pattern.

  applique.py init  IMAGE --height-mm 1000 [--colors 5] [--out DIR]   -> draft config + palette preview
  applique.py build DIR/config.json                                   -> PDFs, SVGs, preview, report

Needs: numpy opencv-python-headless shapely reportlab
"""
import argparse, json, math, os, sys
import cv2
import numpy as np
from shapely import affinity as af
from shapely.geometry import LineString, Polygon, box
from shapely.ops import polylabel, unary_union
from reportlab.lib.colors import HexColor
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

PAPER = {"A4": (210, 297), "A3": (297, 420), "LETTER": (215.9, 279.4)}
PINK = "#C01060"


def die(msg):
    sys.exit("error: " + msg)


# ---------------------------------------------------------------- image helpers
def load(path):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if im is None:
        die(f"cannot read image {path}")
    if im.dtype != np.uint8:
        im = cv2.normalize(im, None, 0, 255, cv2.NORM_MINMAX).astype("uint8")
    if im.ndim == 2:
        return cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
    if im.shape[2] == 4:  # flatten transparency onto white
        a = im[:, :, 3:] / 255.0
        im = (im[:, :, :3] * a + 255 * (1 - a)).round().astype("uint8")
    return im


def hex2bgr(h):
    h = h.lstrip("#")
    return [int(h[i:i + 2], 16) for i in (4, 2, 0)]


def lab(bgr):
    return cv2.cvtColor(np.float32(bgr) / 255, cv2.COLOR_BGR2LAB)


def ell(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def opening(m, r):
    return cv2.morphologyEx(m.astype("uint8"), cv2.MORPH_OPEN, ell(r)) > 0 if r else m


def drop_small(m, px):
    n, l, st, _ = cv2.connectedComponentsWithStats(m.astype("uint8"), connectivity=4)
    keep = st[:, cv2.CC_STAT_AREA] >= px
    keep[0] = False
    return keep[l]


def fill_holes(m, max_px):
    n, l, st, _ = cv2.connectedComponentsWithStats((~m).astype("uint8"), connectivity=4)
    H, W = m.shape
    out = m.copy()
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a <= max_px and x > 0 and y > 0 and x + w < W and y + h < H:
            out[l == i] = True
    return out


def ring_smooth(q, sigma):
    """Gaussian smoothing of a closed contour, wrapping round the ends."""
    if sigma <= 0:
        return q
    r = min(int(4 * sigma) + 1, len(q) // 2)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    p = np.concatenate([q[-r:], q, q[:r]])
    return np.stack([np.convolve(p[:, i], k, "valid") for i in (0, 1)], 1)


def vectorise(mask, S, smooth_mm, min_mm2):
    """Mask (px) -> list of smooth shapely polygons in mm."""
    up = max(1, min(4, math.ceil(5000 / max(mask.shape))))
    pad = 4
    m = np.pad(mask, pad)
    g = cv2.resize(m.astype("float32"), None, fx=up, fy=up, interpolation=cv2.INTER_LINEAR)
    g = cv2.GaussianBlur(g, (0, 0), max(0.6, min(3.0, 1.5 * smooth_mm / S)) * up)
    cs, h = cv2.findContours((g > .5).astype("uint8"), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    conv = lambda q: ring_smooth(((q[:, 0, :] + .5) / up - pad) * S, smooth_mm / (S / up))
    for i, q in enumerate(cs):
        if h[0][i][3] >= 0 or len(q) < 20:
            continue
        holes, j = [], h[0][i][2]
        while j >= 0:
            if len(cs[j]) > 12 and cv2.contourArea(cs[j]) * (S / up) ** 2 > min_mm2 / 2:
                holes.append(conv(cs[j]))
            j = h[0][j][0]
        out += [p.simplify(.08) for p in parts(Polygon(conv(q), holes).buffer(0)) if p.area >= min_mm2]
    return out


def parts(g):
    if g.is_empty:
        return []
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and not p.is_empty]


# ---------------------------------------------------------------- init
def cmd_init(a):
    im = load(a.image)
    H, W = im.shape[:2]
    small = cv2.resize(im, None, fx=min(1, 500 / max(H, W)), fy=min(1, 500 / max(H, W)), interpolation=cv2.INTER_AREA)
    small = cv2.medianBlur(small, 5)
    X = lab(small).reshape(-1, 3)
    cv2.setRNGSeed(1)
    _, l, cen = cv2.kmeans(X, a.colors, None, (3, 60, .1), 8, cv2.KMEANS_PP_CENTERS)
    # medians are truer to the print than means, which are pulled by blurred edges
    col = [np.median(small.reshape(-1, 3)[l[:, 0] == i], 0) for i in range(a.colors)]
    n = np.bincount(l[:, 0], minlength=a.colors)
    order = np.argsort(-n)
    os.makedirs(a.out, exist_ok=True)
    colors = {f"c{k + 1}": "#%02X%02X%02X" % tuple(int(v) for v in col[i][::-1]) for k, i in enumerate(order)}
    names = list(colors)
    cfg = {
        "title": os.path.splitext(os.path.basename(a.image))[0],
        "image": os.path.relpath(os.path.abspath(a.image), a.out),
        "height_mm": a.height_mm,
        "method": a.method,
        "paper": "A4",
        "colors": colors,
        "background": names[0],
        "panel_px": [0, 0, W, H],
        "layers": [{"name": f"layer_{c}", "prefix": "ABCDEFGHIJ"[i % 10], "color": c, "covers": names[i + 2:]}
                   for i, c in enumerate(names[1:])],
    }
    p = os.path.join(a.out, "config.json")
    json.dump(cfg, open(p, "w"), indent=2)
    lb = lab(im).reshape(-1, 3)
    pal = lab(np.uint8([[hex2bgr(c) for c in colors.values()]]))[0]
    lab_i = np.argmin([((lb - q) ** 2).sum(1) for q in pal], 0).reshape(H, W)
    flat = np.uint8([hex2bgr(c) for c in colors.values()])[lab_i]
    k = 1000 / H
    bar = np.full((1000, 260, 3), 255, "uint8")
    for i, (nme, hx) in enumerate(colors.items()):
        cv2.rectangle(bar, (15, 20 + i * 70), (75, 70 + i * 70), hex2bgr(hx), -1)
        cv2.putText(bar, f"{nme} {hx}", (85, 52 + i * 70), 0, .6, (0, 0, 0), 1, cv2.LINE_AA)
    rs = lambda x: cv2.resize(x, (int(W * k), 1000), interpolation=cv2.INTER_AREA)
    cv2.imwrite(os.path.join(a.out, "palette.png"), np.hstack([rs(im), rs(flat), bar]))
    print(f"image {W}x{H}px, 1px = {a.height_mm / H:.3f}mm, panel {W * a.height_mm / H:.0f}x{a.height_mm:.0f}mm")
    for i, (nme, hx) in zip(order, colors.items()):
        print(f"  {nme} {hx}  {100 * n[i] / n.sum():.1f}%")
    print(f"wrote {p} and palette.png")


# ---------------------------------------------------------------- shapes
def build_shapes(cfg, base):
    im = cv2.medianBlur(load(os.path.join(base, cfg["image"])), 3)
    H, W = im.shape[:2]
    S = cfg["height_mm"] / H
    names = list(cfg["colors"])
    pal = lab(np.uint8([[hex2bgr(cfg["colors"][n]) for n in names]]))[0]
    lb = lab(im)
    # Only colours the pattern uses compete for pixels. Otherwise blurred edges get
    # claimed by e.g. the border colour, which breaks thin fingers and toes apart.
    used = {cfg["background"]} | {c for L in cfg["layers"] for c in [L["color"], *L.get("covers", [])]} | set(cfg.get("ignore", []))
    dist = [((lb - q) ** 2).sum(2) if n in used else np.full(lb.shape[:2], np.inf, "float32") for n, q in zip(names, pal)]
    idx = np.argmin(dist, 0)
    x0, y0, x1, y1 = cfg["panel_px"]
    inside = np.zeros((H, W), bool)
    inside[max(0, y0):y1, max(0, x0):x1] = True
    is_c = {n: (idx == i) & inside for i, n in enumerate(names)}

    spec = {L["name"]: L for L in cfg["layers"]}
    if len(spec) != len(cfg["layers"]):
        die("layer names must be unique")
    masks, busy = {}, set()

    def mask(name):
        """Pixel mask of a layer; inside/outside may point at any other layer."""
        if name in masks:
            return masks[name]
        if name in busy:
            die(f"layers refer to each other in a circle at {name!r}")
        busy.add(name)
        L = spec[name]
        for c in [L["color"], *L.get("covers", [])]:
            if c not in is_c:
                die(f"layer {name}: unknown color {c!r}")
        m = is_c[L["color"]].copy()
        for c in L.get("covers", []):
            m |= is_c[c]
        for key in ("inside", "outside"):
            ref = L.get(key)
            if ref:
                if ref not in spec:
                    die(f"layer {name}: '{key}' names unknown layer {ref!r}")
                m &= mask(ref) if key == "inside" else ~mask(ref)
        if L.get("region_px"):
            rx0, ry0, rx1, ry1 = L["region_px"]
            r = np.zeros_like(m)
            r[max(0, ry0):ry1, max(0, rx0):rx1] = True
            m &= r
        m = opening(m, int(L.get("clean_px", 2)))
        for poly in L.get("add_px", []):
            q = np.zeros((H, W), "uint8")
            if isinstance(poly, dict):  # {"ellipse": [cx, cy, rx, ry, angle]}
                cx, cy, rx, ry, *ang = poly["ellipse"]
                cv2.ellipse(q, ((cx, cy), (2 * rx, 2 * ry), ang[0] if ang else 0), 1, -1)
            else:
                cv2.fillPoly(q, [np.int32(poly)], 1)
            m |= q > 0
        if L.get("fill_holes_mm2"):
            m = fill_holes(m, L["fill_holes_mm2"] / S / S)
        for cut in L.get("cut_px", []):
            q = np.zeros((H, W), "uint8")
            cv2.polylines(q, [np.int32(cut["line"])], False, 1, max(1, round(cut.get("width_mm", 3) / S)))
            m &= q == 0
        m = drop_small(m, L.get("min_mm2", 40) / S / S)
        if L.get("largest_only") and m.any():
            _, l, st, _ = cv2.connectedComponentsWithStats(m.astype("uint8"), connectivity=4)
            m = l == 1 + st[1:, cv2.CC_STAT_AREA].argmax()
        masks[name] = m
        return m

    layers = []
    for L in cfg["layers"]:
        layers.append(dict(L, shapes=vectorise(mask(L["name"]), S, L.get("smooth_mm", 1.2), L.get("min_mm2", 40))))
        if not layers[-1]["shapes"]:
            print(f"warning: layer {L['name']} is empty; check its colour and filters")

    method = cfg["method"]
    tuck = cfg.get("tuck_mm", 6)
    over = cfg.get("overhang_mm", 3.5) if method == "fusible" else 0
    seam = cfg.get("seam_mm", 6) if method == "turned" else 0
    union = {L["name"]: unary_union(L["shapes"]) for L in layers}
    pieces = []
    for i, L in enumerate(layers):
        above = unary_union([union[M["name"]] for M in layers[i + 1:]])
        shapes = L["shapes"]
        br = L.get("bridge_mm", 0)
        if br and not above.is_empty:  # rejoin fragments that continue underneath a higher layer
            u = union[L["name"]]
            hid = u.buffer(br).buffer(-br).intersection(above.buffer(.6))
            seen = above.union(u).buffer(.6)  # beyond this the background shows, so stay out
            g = u.union(hid).buffer(5).buffer(-5).intersection(seen)
            g = g.buffer(-4).buffer(4).union(u).buffer(.4).buffer(-.4)
            shapes = [Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 60]) for p in parts(g)]
        # tucking only makes sense where a higher piece really hides the edge
        shapes = sorted(shapes, key=lambda p: (round(p.centroid.y / 25), p.centroid.x))
        bed = union.get(L["base"]) if L.get("base") else None
        if L.get("base") and bed is None:
            die(f"layer {L['name']}: unknown base {L['base']!r}")
        for n, s in enumerate(shapes, 1):
            fin = s
            if not above.is_empty and tuck:
                rest = unary_union([q for q in shapes if q is not s])
                t = s.buffer(tuck).intersection(above).difference(rest.buffer(1))
                s = max(parts(s.union(t).buffer(.4).buffer(-.4)), key=lambda q: q.area)
            cut, trim = s, None
            if bed is not None and over and not s.buffer(1).within(bed):
                u = s.union(s.buffer(over).difference(bed.buffer(-.9)))
                u = u.buffer(over / 2).buffer(-over / 2).difference(bed.buffer(-.9).difference(s.buffer(.01)))
                u = u.buffer(-over * .54).buffer(over * .54).union(s).buffer(.3).buffer(-.3)
                cut = max(parts(u), key=lambda q: q.area)
                trim = bed.boundary.intersection(cut.buffer(-.4))
            if seam:
                trim, cut = s.boundary, max(parts(s.buffer(seam)), key=lambda q: q.area)
            pieces.append(dict(id=f"{L['prefix']}{n}", layer=L["name"], color=cfg["colors"][L["color"]],
                               fin=fin, cut=cut.simplify(.05), trim=trim, shape=s))
    ids = [p["id"] for p in pieces]
    if len(set(ids)) != len(ids):
        die("two layers share a prefix; give each layer its own")
    panel = box(x0 * S, y0 * S, x1 * S, y1 * S)
    return dict(im=im, S=S, W=W * S, H=H * S, panel=panel, pieces=pieces)


# ---------------------------------------------------------------- drawing
def tint(h, t=.8):
    r, g, b = hex2bgr(h)[::-1]
    return "#%02X%02X%02X" % tuple(int(v + (255 - v) * t) for v in (r, g, b))


class Page:
    """reportlab canvas in mm with the origin at the top left."""

    def __init__(self, path, title):
        self.c = canvas.Canvas(path, pagesize=(100, 100))
        self.c.setTitle(title)

    def size(self, w, h):
        self.w, self.h = w, h
        self.c.setPageSize((w * mm, h * mm))

    def lines(self, coords, close):
        t = self.c.beginPath()
        for co in coords:
            co = list(co)
            t.moveTo(co[0][0] * mm, (self.h - co[0][1]) * mm)
            for x, y in co[1:]:
                t.lineTo(x * mm, (self.h - y) * mm)
            if close:
                t.close()
        return t

    def poly(self, g, fill=None, stroke="#000000", lw=.8, dash=None):
        c = self.c
        if fill:
            c.setFillColor(HexColor(fill))
        if stroke:
            c.setStrokeColor(HexColor(stroke))
            c.setLineWidth(lw)
        c.setDash(*(dash or ([],)))
        for p in parts(g):
            c.drawPath(self.lines([r.coords for r in [p.exterior, *p.interiors]], True),
                       stroke=1 if stroke else 0, fill=1 if fill else 0, fillMode=0)
        c.setDash([])

    def line(self, g, stroke=PINK, lw=.6, dash=(2, 2)):
        self.c.setStrokeColor(HexColor(stroke))
        self.c.setLineWidth(lw)
        self.c.setDash(list(dash) if dash else [])
        ls = [l.coords for l in getattr(g, "geoms", [g]) if l.geom_type in ("LineString", "LinearRing") and not l.is_empty]
        if ls:
            self.c.drawPath(self.lines(ls, False), stroke=1, fill=0)
        self.c.setDash([])

    def text(self, x, y, s, size=10, bold=False, center=False, color="#000000"):
        self.c.setFillColor(HexColor(color))
        self.c.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        if center:
            self.c.drawCentredString(x * mm, (self.h - y) * mm - size * .35, s)
        else:
            self.c.drawString(x * mm, (self.h - y) * mm, s)


def label_at(g):
    """A roomy spot inside the visible part of a piece."""
    p = max(parts(g), key=lambda q: q.area)
    pt = polylabel(p, .5)
    return pt.x, pt.y, p.boundary.distance(pt)


def draw_guide(pg, D, ox, oy):
    T = lambda g: af.translate(g, ox, oy)
    pg.poly(T(D["panel"]))
    for p in D["pieces"]:
        pg.poly(T(p["fin"]), fill=tint(p["color"]))
    for i, p in enumerate(D["pieces"]):
        hidden = p["shape"].boundary.intersection(D["above"][i])
        if not hidden.is_empty:
            pg.line(T(hidden), "#666666", .5, (3, 3))
    for i, p in enumerate(D["pieces"]):
        vis = p["fin"].difference(D["above"][i])
        if parts(vis):
            x, y, r = label_at(vis)
            pg.text(x + ox, y + oy, p["id"], max(5, min(16, r * 1.5)), True, True)


def templates(D, mirror):
    out = []
    for p in D["pieces"]:
        f = (lambda g: af.scale(g, -1, 1, origin=(0, 0))) if mirror else (lambda g: g)
        g, t = f(p["cut"]), None if p["trim"] is None or p["trim"].is_empty else f(p["trim"])
        x0, y0, x1, y1 = g.bounds
        out.append(dict(id=p["id"], layer=p["layer"], color=p["color"], w=x1 - x0, h=y1 - y0,
                        g=af.translate(g, -x0, -y0), t=None if t is None else af.translate(t, -x0, -y0)))
    return out


def turn(it):
    r = lambda g: None if g is None else af.translate(af.rotate(g, 90, origin=(0, 0)), it["h"], 0)
    return dict(it, g=r(it["g"]), t=r(it["t"]), w=it["h"], h=it["w"])


def draw_template(pg, it, x, y, tinted=True):
    pg.poly(af.translate(it["g"], x, y), fill=tint(it["color"]) if tinted else None)
    if it["t"] is not None:
        pg.line(af.translate(it["t"], x, y))
    a, b, r = label_at(it["g"])
    pg.text(a + x, b + y, it["id"], max(5, min(18, r * 1.5)), True, True)


def shelves(items, W, H, gap=5):
    """Simple shelf packing. Returns pages of (item, x, y) and the used height per page."""
    pages, sh = [], []
    for it in sorted(items, key=lambda i: -i["h"]):
        for pi, pg in enumerate(sh):
            hit = next((s for s in pg if it["h"] <= s[1] + .01 and s[2] + it["w"] <= W), None)
            if hit is None:
                y = pg[-1][0] + pg[-1][1] + gap
                if y + it["h"] > H:
                    continue
                hit = [y, it["h"], 0]
                pg.append(hit)
            pages[pi].append((it, hit[2], hit[0]))
            hit[2] += it["w"] + gap
            break
        else:
            sh.append([[0, it["h"], it["w"] + gap]])
            pages.append([(it, 0, 0)])
    return pages, [p[-1][0] + p[-1][1] for p in sh]


STEPS = {
    "fusible": [
        "Print one page and measure the test square. If it is wrong, turn off \"fit to page\".",
        "Tape tiled pages so the crosses line up (1 cm overlap). Blank pages are left out.",
        "Trace each template onto the PAPER side of fusible web. They are already mirrored.",
        "Cut the web roughly, iron it to the WRONG side of the fabric, then cut on the solid line.",
        "Put the placement guide under a see-through non-stick pressing sheet and build from the bottom layer up.",
        "Pink dashes show the edge of the shape below. After fusing, trim the extra fabric flush there.",
        "Fuse to the background, add stabiliser behind it, then stitch every edge.",
    ],
    "turned": [
        "Print one page and measure the test square. If it is wrong, turn off \"fit to page\".",
        "Tape tiled pages so the crosses line up (1 cm overlap). Blank pages are left out.",
        "Templates are face up, NOT mirrored. Trace onto the RIGHT side of the fabric.",
        "Cut on the solid line. The pink dashes are the fold line.",
        "Clip inner curves almost to the fold line. Turn the edges under, except where a higher piece covers them.",
        "Position with the placement guide, bottom layer first, and stitch down each folded edge.",
    ],
    "laser": [
        "Use the cut-*.svg files, one per layer, in real millimetres. Test on scrap fabric first.",
        "Files are face up, NOT mirrored. Fuse web to the back of the fabric before cutting, right side up.",
        "Kerf is not compensated. Add an offset in the machine software if the pieces come out small.",
        "Paper templates are included for checking sizes and labelling pieces.",
        "Position with the placement guide, bottom layer first, then fuse and stitch.",
    ],
}


def cover(pg, D, cfg, foot):
    k = min(85 / D["W"], 112 / D["H"])
    T = lambda g: af.translate(af.scale(g, k, k, origin=(0, 0)), 12, 12)
    pg.poly(T(box(0, 0, D["W"], D["H"])), fill=cfg["colors"].get(cfg.get("border"), "#FFFFFF"), lw=.4)
    pg.poly(T(D["panel"]), fill=cfg["colors"][cfg["background"]], stroke=None)
    for p in D["pieces"]:
        pg.poly(T(p["fin"]), fill=p["color"], stroke=None)
    x, y = 104, 20
    title = cfg["title"].encode("latin-1", "replace").decode("latin-1")
    size = min(20, 20 * 95 * mm / max(1, pg.c.stringWidth(title, "Helvetica-Bold", 20)))
    pg.text(x, y, title, size, True)
    pg.text(x, y + 9, f"Finished size {D['W'] / 10:.1f} x {D['H'] / 10:.1f} cm", 11)
    pg.text(x, y + 15, f"Method: {cfg['method']}, {len(D['pieces'])} pieces", 11)
    pg.text(x, y + 26, "Fabric, bottom layer first", 11, True)
    y += 32
    pg.text(x, y, f"background: {math.ceil(D['W'] / 50) * 5 + 5} x {math.ceil(D['H'] / 50) * 5 + 5} cm", 9.5)
    for name, (w, h) in D["fabric"].items():
        y += 5.2
        n = sum(p["layer"] == name for p in D["pieces"])
        pg.text(x, y, f"{name}: {w} x {h} cm, {n} piece{'s' * (n != 1)}".encode("latin-1", "replace").decode("latin-1"), 9.5)
    y = max(y + 6, 92)
    pg.poly(box(x, y, x + 30, y + 30))
    pg.text(x + 15, y + 15, "3 x 3 cm", 9, True, True)
    y = max(138, y + 42)
    pg.text(12, y, "How to use it", 14, True)
    for i, s in enumerate(STEPS[cfg["method"]], 1):
        y += 8
        pg.text(12, y, f"{i}.", 10, True)
        line = ""
        for w in s.split():
            if pg.c.stringWidth(line + " " + w, "Helvetica", 10) > (pg.w - 34) * mm:
                pg.text(19, y, line, 10)
                y, line = y + 5, w
            else:
                line = (line + " " + w).strip()
        pg.text(19, y, line, 10)
    foot("Overview")


def write_home(path, D, cfg, items, mirror):
    if cfg.get("paper", "A4").upper() not in PAPER:
        die(f"paper must be one of {', '.join(PAPER)}")
    A, B = PAPER[cfg.get("paper", "A4").upper()]
    uw, uh, M = A - 20, B - 20, 10  # printable window
    pg = Page(path, cfg["title"])
    pg.size(A, B)
    n = [0]

    def foot(s):
        n[0] += 1
        s = s.encode("latin-1", "replace").decode("latin-1")
        pg.text(A / 2, B - 5, f"{s}   |   page {n[0]}   |   print at 100%, no scaling", 7.5, center=True, color="#333333")
        pg.c.showPage()

    def cross(x, y):
        pg.line(LineString([(x - 3, y), (x + 3, y)]), dash=None)
        pg.line(LineString([(x, y - 3), (x, y + 3)]), dash=None)

    def tiles(name, w, h, geo, draw):
        sx, sy = uw - 10, uh - 10
        nc, nr = max(1, math.ceil((w - 10) / sx)), max(1, math.ceil((h - 10) / sy))
        for r in range(nr):
            for q in range(nc):
                if not geo.intersects(box(q * sx, r * sy, q * sx + uw, r * sy + uh)):
                    continue
                pg.c.saveState()
                p = pg.c.beginPath()
                p.rect(M * mm, M * mm, uw * mm, uh * mm)
                pg.c.clipPath(p, stroke=0)
                draw(M - q * sx, M - r * sy)
                pg.c.restoreState()
                pg.poly(box(M, M, M + uw, M + uh), stroke="#AAAAAA", lw=.3)
                for x in ([M + 5] if q else []) + ([M + uw - 5] if q < nc - 1 else []):
                    for f in (.2, .5, .8):
                        cross(x, M + uh * f)
                for y in ([M + 5] if r else []) + ([M + uh - 5] if r < nr - 1 else []):
                    for f in (.2, .5, .8):
                        cross(M + uw * f, y)
                foot(f"{name}: row {r + 1} of {nr}, column {q + 1} of {nc}")

    cover(pg, D, cfg, foot)
    note = "mirrored" if mirror else "face up"
    big = []
    for layer in dict.fromkeys(i["layer"] for i in items):
        small = []
        for it in (i for i in items if i["layer"] == layer):
            fits = lambda i: i["w"] <= uw and i["h"] <= uh
            if it["w"] > it["h"] and fits(turn(it)):
                it = turn(it)
            (small if fits(it) else big).append(it)
        for page in shelves(small, uw, uh)[0]:
            for it, x, y in page:
                draw_template(pg, it, M + x, M + y)
            foot(f"{layer} templates, {note}")
    for it in big:
        tiles(f"{it['id']} ({it['layer']}), {note}", it["w"], it["h"], it["g"],
              lambda x, y, it=it: draw_template(pg, it, x, y))
    x0, y0, x1, y1 = D["panel"].bounds
    allp = af.translate(unary_union([p["fin"] for p in D["pieces"]]), .5 - x0, .5 - y0)
    tiles("Placement guide, face up", x1 - x0 + 1, y1 - y0 + 1, allp,
          lambda x, y: draw_guide(pg, D, x - x0 + .5, y - y0 + .5))
    pg.c.save()
    return n[0]


def write_large(path, D, cfg, items, mirror):
    pg = Page(path, cfg["title"] + ", full size")
    pg.size(max(D["W"] + 40, 260), D["H"] + 60)
    pg.poly(af.translate(box(0, 0, D["W"], D["H"]), 20, 40), stroke="#888888")
    draw_guide(pg, D, 20, 40)
    pg.text(20, 20, "Placement guide, full size, face up", 18, True)
    pg.text(20, 29, f"Print at 100%. Outer line = {D['W'] / 10:.1f} x {D['H'] / 10:.1f} cm. Grey dashes = hidden under a higher piece.", 11)
    pg.c.showPage()
    W = max(cfg.get("roll_mm", 900) - 40, max(i["w"] for i in items), 260)
    page, used = shelves(items, W, 1e9)
    pg.size(W + 40, used[0] + 70)
    for it, x, y in page[0]:
        draw_template(pg, it, 20 + x, 50 + y)
    pg.text(20, 20, "Templates, full size, " + ("mirrored for fusible web" if mirror else "face up"), 18, True)
    pg.text(20, 29, "Cut on solid lines. See the home PDF, page 1, for the steps.", 11)
    pg.poly(box(W - 80, 34, W + 20, 44))
    pg.text(W - 30, 39, "this box is 10 x 1 cm", 11, True, True)
    pg.c.showPage()
    pg.c.save()


def path_d(g):
    return " ".join("M" + " L".join(f"{x:.2f},{y:.2f}" for x, y in list(r.coords)[:-1]) + " Z"
                    for p in parts(g) for r in [p.exterior, *p.interiors])


def svg(path, w, h, body):
    with open(path, "w") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w:.2f}mm" height="{h:.2f}mm" '
                f'viewBox="0 0 {w:.2f} {h:.2f}">\n' + "\n".join(body) + "\n</svg>\n")


def write_svgs(out, D, cfg, items):
    esc = lambda s: "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in s)
    body = [f'<path id="background" d="{path_d(D["panel"])}" fill="{cfg["colors"][cfg["background"]]}"/>']
    for layer in dict.fromkeys(p["layer"] for p in D["pieces"]):
        body.append(f'<g id="{esc(layer)}">' + "".join(
            f'<path id="{p["id"]}" d="{path_d(p["fin"])}" fill="{p["color"]}" fill-rule="evenodd"/>'
            for p in D["pieces"] if p["layer"] == layer) + "</g>")
    svg(os.path.join(out, "design.svg"), D["W"], D["H"], body)
    for f in os.listdir(out):  # clear cut files from an earlier run
        if f.startswith("cut-") and f.endswith(".svg"):
            os.remove(os.path.join(out, f))
    if cfg["method"] == "laser":
        for layer in dict.fromkeys(i["layer"] for i in items):
            its = [i for i in items if i["layer"] == layer]
            W = max(cfg.get("bed_mm", 600), max(i["w"] for i in its))
            pg, used = shelves(its, W, 1e9, 4)
            svg(os.path.join(out, f"cut-{esc(layer)}.svg"), W, used[0], [
                f'<path id="{it["id"]}" d="{path_d(af.translate(it["g"], x, y))}" fill="none" stroke="#FF0000" stroke-width="0.1"/>'
                for it, x, y in pg[0]])


def raster(D, cfg):
    H, W = D["im"].shape[:2]
    a = np.full((H, W, 3), 255, "uint8")
    if cfg.get("border"):
        a[:] = hex2bgr(cfg["colors"][cfg["border"]])

    def put(g, col):
        for p in parts(g):
            cv2.fillPoly(a, [np.int32(np.round(np.array(r.coords) / D["S"] * 16)) for r in [p.exterior, *p.interiors]],
                         hex2bgr(col), cv2.LINE_AA, 4)
    put(D["panel"], cfg["colors"][cfg["background"]])
    for p in D["pieces"]:
        put(p["fin"], p["color"])
    return a


def cmd_build(a):
    try:
        cfg = json.load(open(a.config))
    except (OSError, ValueError) as e:
        die(f"cannot read config: {e}")
    if cfg.get("method") not in STEPS:
        die(f"method must be one of {', '.join(STEPS)}")
    for k in ("background", "border"):
        if cfg.get(k) and cfg[k] not in cfg["colors"]:
            die(f"{k}: unknown color {cfg[k]!r}")
    base = os.path.dirname(os.path.abspath(a.config))
    out = os.path.join(base, "pattern")
    os.makedirs(out, exist_ok=True)
    D = build_shapes(cfg, base)
    if not D["pieces"]:
        die("no pieces found; check colours and layers")
    # everything lying on top of each piece
    D["above"], acc = [], Polygon()
    for p in reversed(D["pieces"]):
        D["above"].append(acc)
        acc = acc.union(p["fin"])
    D["above"].reverse()
    mirror = cfg["method"] == "fusible"
    items = templates(D, mirror)
    D["fabric"] = {}
    for layer in dict.fromkeys(i["layer"] for i in items):
        its = [i for i in items if i["layer"] == layer]
        W = max(max(i["w"] for i in its), min(500, 1.3 * math.sqrt(sum(i["w"] * i["h"] for i in its))))
        pg, used = shelves(its, W, 1e9, 10)
        w = max(x + i["w"] for i, x, _ in pg[0])
        D["fabric"][layer] = tuple(math.ceil((v + 20) / 50) * 5 for v in (w, used[0]))
    n = write_home(os.path.join(out, "pattern-home.pdf"), D, cfg, items, mirror)
    write_large(os.path.join(out, "pattern-print-shop.pdf"), D, cfg, items, mirror)
    write_svgs(out, D, cfg, items)

    r = raster(D, cfg)
    diff = np.sqrt(((lab(D["im"]) - lab(r)) ** 2).sum(2)) > 30
    bad = opening(diff, 3)
    heat = (D["im"] * .35 + 160).astype("uint8")
    heat[bad] = (40, 0, 230)
    k = 1100 / r.shape[0]
    prev = np.hstack([cv2.resize(x, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) for x in (D["im"], r, heat)])
    cv2.imwrite(os.path.join(base, "check.png"), prev)

    print(f"panel {D['W']:.0f} x {D['H']:.0f} mm, {len(D['pieces'])} pieces, home PDF {n} pages")
    print(f"mismatch with the original: {100 * bad.mean():.2f}% (red in check.png)")
    ny, l, st, _ = cv2.connectedComponentsWithStats(bad.astype("uint8"))
    for i in sorted(range(1, ny), key=lambda i: -st[i][4])[:6]:
        x, y, w, h, ar = st[i]
        if ar * D["S"] ** 2 > 25:
            print(f"  look at px x{x}-{x + w} y{y}-{y + h} ({ar * D['S'] ** 2:.0f} mm2)")
    for layer in dict.fromkeys(p["layer"] for p in D["pieces"]):
        ps = [p for p in D["pieces"] if p["layer"] == layer]
        print(f"{layer}: {len(ps)} pieces, fabric {D['fabric'][layer][0]}x{D['fabric'][layer][1]} cm")
        for p in ps:
            f = p["fin"]
            w = f.bounds[2] - f.bounds[0], f.bounds[3] - f.bounds[1]
            c = tuple(round(v / D["S"]) for v in f.representative_point().coords[0])
            if min(w) < 12:
                print(f"  {p['id']} is tiny ({w[0]:.0f}x{w[1]:.0f} mm) near px {c}: stitch it, merge it or drop it")
            blobs = [q for q in parts(f.buffer(-2)) if q.area > 60]
            if len(blobs) > 1:
                print(f"  {p['id']} has a neck under 4 mm near px {c}: cut it apart or thicken it")
    print("wrote", out)


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
sub = ap.add_subparsers(dest="cmd", required=True)
p = sub.add_parser("init")
p.add_argument("image")
p.add_argument("--height-mm", type=float, required=True)
p.add_argument("--colors", type=int, default=5)
p.add_argument("--method", choices=list(STEPS), default="fusible")
p.add_argument("--out", default="applique")
p.set_defaults(f=cmd_init)
p = sub.add_parser("build")
p.add_argument("config")
p.set_defaults(f=cmd_build)
if __name__ == "__main__":
    a = ap.parse_args()
    a.f(a)
