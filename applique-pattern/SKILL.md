---
name: applique-pattern
description: Turn a flat-colour picture or print into a full-size applique sewing pattern (numbered templates, placement guide, tiled and print-shop PDFs, SVG cut files). Use when someone wants to applique, quilt or fabric-cut an image.
---

# Applique pattern

`scripts/applique.py` does the geometry. Your job is to look at the picture, decide the layers, and check the result.

To adjust a pattern by hand in the browser instead, open `index.html`. It needs no Python and no config file.

Setup: `pip install -r requirements.txt` (use a virtual environment if system pip refuses).

## 1. Ask only what is missing
- Finished height (the picture's full height, border included).
- Method. Default to `fusible` and say so.
  - `fusible`: mirrored templates, no seam allowance, black-on-blue style overlaps run past the edge and get trimmed.
  - `turned`: face up, 6 mm seam allowance.
  - `laser`: face up, one `cut-<layer>.svg` per layer, plus paper templates.

## 2. Draft
    python3 scripts/applique.py init print.png --height-mm 1000 --colors 5 --method fusible --out work

Open `work/palette.png`: original, flattened version, detected colours. Rerun with another `--colors` if two real colours merged or one split. The drafted layers are only a guess; rewrite them.

## 3. Edit work/config.json
See `examples/frog.json` for a complete one. Rename colours, then list layers from the bottom up.

Top level: `title`, `height_mm`, `method`, `paper` (A4, A3, Letter), `background` colour, optional `border` colour, `panel_px` [x0,y0,x1,y1] of the area inside the border. Optional: `tuck_mm` (6), `overhang_mm` (3.5), `seam_mm` (6), `roll_mm` (900, print shop paper width), `bed_mm` (600, laser bed width), `ignore` (colours to recognise but not use).

Each layer: `name`, `prefix` (unique letter for piece numbers), `color`, plus any of:
- `covers`: colours sitting on top of this shape. This makes one solid base piece, e.g. a blue frog that covers its black spots. Prefer this to piecing colours side by side.
- `base`: layer these pieces are trimmed against (fusible overhang).
- `inside` / `outside`: keep only pixels inside or outside another layer. Use it when one colour has two jobs, e.g. lime stars and lime eyes.
- `bridge_mm`: rejoin fragments that pass under a higher layer. Start near half the width of the gap.
- `smooth_mm` (1.2): higher is easier to cut, lower keeps sharp points (0.7 for stars).
- `min_mm2` (40): drop specks. `clean_px` (2): remove thin halos. `fill_holes_mm2`, `largest_only`, `region_px`.
- `add_px`: list of polygons, or `{"ellipse":[cx,cy,rx,ry,angle]}`, to paint in.
- `cut_px`: list of `{"line":[[x,y],...],"width_mm":3}` to separate merged pieces.

All `_px` values are pixels of the original image.

## 4. Build and check
    python3 scripts/applique.py build work/config.json

- View `work/check.png` (original, result, differences in red). Fix missing fingers, merged shapes and lost gaps, then rebuild. Aim for under 0.5% mismatch with nothing important in red.
- Read the warnings. Tiny pieces are better stitched than cut; tell the person which. Separate thin necks with `cut_px`.
- Render `work/pattern/pattern-print-shop.pdf` and look at both pages: hidden star arms, trim lines and labels should make sense.

## 5. Hand over
`work/pattern/` holds `pattern-home.pdf` (instructions, templates, tiled guide), `pattern-print-shop.pdf` (two big sheets), `design.svg`, and the `cut-*.svg` files for laser. Give the finished size, the fabric amounts, the method, and a reminder to print at 100% and measure the test box.

Photos and gradients do not work directly. Reduce them to flat colours first.
