# Tools

A library of small creative tools that run in the browser. Open `index.html` for the menu.
There is nothing to install or build.

| Tool | What it does |
| --- | --- |
| [Pixel to knit](pixel-to-knit) | Turns pixel art into a 3D knitted or crocheted piece. Brush the fibres out by hand, recolour the yarn, save a PNG. |
| [Image to pixel art](image-to-pixel-art) | Turns a PNG, JPG or HEIC photo into pixel art, with a set resolution and number of colours. Sends it straight to Pixel to knit. |

HEIC photos are read by the browser itself in Safari. Other browsers load [heic-to](https://github.com/hoppergee/heic-to) (LGPL-3.0) from a CDN when it's needed.
Photos stay on your device.

## Add a tool

1. Make a folder for it with its own `index.html` and a cover picture.
2. Add an entry to `tools.js`. The menu picks it up from there.
3. Add a row to the table above.
