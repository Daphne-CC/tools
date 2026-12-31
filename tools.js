// The menu. To add a tool: put it in its own folder with a cover picture, then add an entry here.
// The sprite is a 16 x 16 drawing, one letter per pixel: a white, b lilac, c lime, d grey, r orange, X black, . see-through.
// Add negative: true if the cover is dark on light. The menu then shows it light on dark.
window.TOOLS = [
  {
    folder: 'pixel-to-knit',
    name: 'Pixel to knit',
    about: 'Turn pixel art into a 3D knitted or crocheted piece, then brush the fibres out by hand.',
    negative: true,
    cover: 'cover.webp',
    alt: 'A light blue knitted piece with a leaping red hare outlined in white, its head and back brushed into soft fur',
    sprite: [
      '.......bb.......',
      '....bbbabbbb....',
      '...bbbabbbabb...',
      '..bbbabbbabbbb..',
      '..bdabbbabbbab..',
      '..bddbbabbbabb..',
      '.badddabbbabbbb.',
      '.bdadddbbabbbab.',
      '..bdadddabbbab..',
      '..bddadddbbabb..',
      '..bbddadddabbb..',
      '...bbddadddbb...',
      '....bbbdabbb....',
      '.......bb.....a.',
      '.....aaaaaaaaaa.',
      '................'
    ]
  },
  {
    folder: 'image-to-pixel-art',
    name: 'Image to pixel art',
    about: 'Turn a PNG, JPG or HEIC photo into pixel art that’s ready to knit.',
    cover: 'cover.webp',
    alt: 'A painted pear, smooth on the left half and turned into chunky pixels on the right',
    sprite: [
      '.......d..cc....',
      '.......d.cccc...',
      '.......dcc......',
      '......bb........',
      '.....bbbdd......',
      '.....babdd......',
      '....bbabaaaa....',
      '....babbaaaa....',
      '...bbabbddaadd..',
      '...babbbddaadd..',
      '..bbabbbaaddaa..',
      '..bbbbbbaaddaa..',
      '..bbbbbbddaadd..',
      '...bbbbbddaadd..',
      '....bbbbaadd....',
      '.....bbbaadd....'
    ]
  },
  {
    folder: 'light-beam',
    name: 'Light beam',
    about: 'Shine a flashlight over a photo. Its 3D shapes catch the light and cast shadows.',
    cover: 'cover.webp',
    alt: 'A flashlight beam crossing a dark room, lighting an orange ball, a box and a pink ring that cast long shadows',
    sprite: [
      '................',
      '...............a',
      '............a.a.',
      '...........a.a.a',
      '......d...a.a.a.',
      '.....dd.aa.a.a.a',
      'dddddddaa.aaa.a.',
      'dbbbdddaaaaaaa.a',
      'dbbbdddaaaaaa.a.',
      'dddddddaaaaaaa.a',
      '.....dd.a.a.a.a.',
      '......d..a.a.a.a',
      '............a.a.',
      '.............a.a',
      '..............a.',
      '...............a'
    ]
  },
  {
    folder: 'tile-shuffle',
    name: 'Tile shuffle',
    about: 'Cut a picture into squares and shuffle them by hand, in a loop, or with a slot machine button.',
    cover: 'cover.webp',
    alt: 'A sunflower cut into squares, whole on the left and scrambled towards the right',
    sprite: [
      'bbbb..aaaa..dddd',
      'bbbb..aaaa..dddd',
      'bbbb..aaaa..dddd',
      'bbbb..aaaa..dddd',
      '................',
      '................',
      'dddd........bbbb',
      'dddd...cccc.bbbb',
      'dddd...cccc.bbbb',
      'dddd...cccc.bbbb',
      '.......cccc.....',
      '................',
      'aaaa..bbbb.adad.',
      'aaaa..bbbb.dada.',
      'aaaa..bbbb.adad.',
      'aaaa..bbbb.dada.'
    ]
  },
  {
    folder: 'applique-pattern',
    name: 'Applique pattern',
    about: 'Turn any picture into vector shapes, edit them, then save a full-size sewing pattern to cut and sew.',
    cover: 'cover.webp',
    alt: 'A blue and black frog, printed on the left half and drawn as numbered pattern pieces on the right',
    sprite: [
      '................',
      '.............aac',
      '............aa.c',
      '.bbbbbbbbbbaa..c',
      'bbbbbbbbbbaab.c.',
      'bbXXbXXbXaabb.c.',
      'bbXbbbbbaaXbb..c',
      'bbbbbbbaabXbb..c',
      'bbXbbbbabbbbb.c.',
      'bbXbbbbbbbXbb.c.',
      'bbbbbbbbbbXbb...',
      'bbXbbbbbbbbbb...',
      'bbXbbbbbbbXbb...',
      'bbbXXbXXbXXbb...',
      'bbbbbbbbbbbbb...',
      '.bbbbbbbbbbb....'
    ]
  }
];
