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

## Add a tool

1. Make a folder for it with its own `index.html` and a cover picture.
2. Add an entry to `tools.js`. The menu picks it up from there.
3. Add a row to the table above.
