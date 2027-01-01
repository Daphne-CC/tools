# Tools

A library of small creative tools that run in the browser. Open `index.html` for the menu.
There is nothing to install or build.

| Tool | What it does |
| --- | --- |
| [Pixel to knit](pixel-to-knit) | Turns pixel art into a 3D knitted or crocheted piece. Brush the fibres out by hand, recolour the yarn, save a PNG. |
| [Image to pixel art](image-to-pixel-art) | Turns a PNG, JPG or HEIC photo into pixel art, with a set resolution and number of colours. Sends it straight to Pixel to knit. |
| [Light beam](light-beam) | Works out the 3D shapes and flat planes in a picture, then lets you move a flashlight over it with your cursor. |
| [Tile shuffle](tile-shuffle) | Crops a picture if you like, then cuts it into a grid of squares, with the rows and columns you set. Shuffle all or part of it in many styles, swap pieces by hand, play it as a loop or spin it like a slot machine, at the pace you set. The grid lines can be solid, dashed, dotted or off. Saves a PNG at full size. |
| [Applique pattern](applique-pattern) | Makes a full-size applique sewing pattern from any picture, in four steps. First it turns the picture into clean vector shapes that stack in whole pieces, so there is less to cut. Each colour starts as its own layer, and single shapes can move to another. Then you can move, copy, brush, redraw and smooth them. Next, set the finished size, sewing method and thread for each fabric, and save numbered templates, a placement guide and how much of each fabric to get as PDFs, or an SVG for cutting machines. Last, preview how it should look sewn, with fabric, padding and stitches. |

HEIC photos are read by the browser itself in Safari. Other browsers load [heic-to](https://github.com/hoppergee/heic-to) (LGPL-3.0) from a CDN when it's needed.
Light beam estimates depth with [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) (Apache-2.0), run in the browser by [Transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0). Both are downloaded the first time you open a picture, about 30 to 50 MB.
Applique pattern also comes as a [Claude skill](applique-pattern/SKILL.md) with its own Python script. The browser tool doesn't need it.
Photos stay on your device.

## Projects

Opening a picture in any tool starts a project. It keeps the picture, your settings and edits, and every PNG, SVG or PDF you save, and it saves itself as you work. [Projects](projects) lists them all, to open and carry on, copy, rename, back up or delete.

Projects are stored by the browser on your device, not in this repository. Each browser and device has its own, and clearing site data deletes them. **Back up** makes a normal zip with the input, output and working files in folders. **Open a backup** brings it back, on any device.

## Add a tool

1. Make a folder for it with its own `index.html` and a cover picture. Copying `image-to-pixel-art/index.html` is the quickest start.
2. Add an entry to `tools.js`, with a 16 × 16 sprite drawn in letters. The menu and the top bar pick it up from there.
3. Add a row to the table above.
4. To keep projects, load `ui/projects.js` and call these:
   - `Projects.tool({ state, restore, thumb })` once at the start. `state()` gives everything needed to carry on as plain JSON, or null if nothing is open. `restore(state, file)` puts it back. `thumb()` gives a canvas for the preview. `UI.controls()` reads all the settings, and `UI.controls(saved)` puts them back.
   - `Projects.leave()` before another picture is opened, and `Projects.begin(file)` once it is open.
   - `Projects.output(blob, name)` to save a file. It downloads it and keeps it in the project.

## The look

Every page shares `ui/ui.css` and `ui/ui.js`. Write plain HTML and it gets styled:

- A page is `<nav id="nav">`, then `<main>` with an `<h1>`, `<div id="stage">` for the picture and `<div id="strip">` for the main actions, then `<aside id="panel">` for the settings. On phones the picture stays on top and the actions stay at the bottom.
- `<label>Name<output id="xOut"></output><input type="range" id="x"></label>` is a slider row. The tool writes the output. The row turns lilac once you change it, double-clicking its name resets it, and you can type over the value.
- `<label>Name<select></select></label>` is a menu row, and `<label class="check">Name<input type="checkbox" role="switch"></label>` is a switch.
- `class="seg"` joins buttons that have one answer, `class="set"` gives text and buttons their space, `class="main"` marks the main button and `class="danger"` one that deletes.
- `data-icon="save"` puts an icon in a button. The icons are drawn in letters at the top of `ui/ui.js`.

The fonts are Jacquard 24, Jacquard 12, Oxanium, Space Grotesk and JetBrains Mono, all under the [SIL Open Font License](https://openfontlicense.org). They are kept in `ui/fonts`, with Latin letters only.
