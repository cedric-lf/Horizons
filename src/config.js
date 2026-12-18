// Everything that describes the content: activities, destinations, the living room.
// Positions are normalised (u, v) coordinates on the panorama (u: 0..1 left to right, v: 0..1 top to bottom).

export const ACTIVITIES = [
  ["hiking", "Hiking"], ["cycling", "Cycling"], ["diving", "Diving"], ["food", "Food"], ["relax", "Relax"],
];

export const ROOM = {
  id: "living-room",
  u0: 0.0846,               // column of the panorama the viewer faces (the TV wall; the bay window is behind)
  sun: [0.615, 0.475],      // the low sun in the bay window
  card: { w: .94, h: 1.5, y: 1.68, r: 2.5, slots: [-54, -18, 18, 54] },
  beams: { depth: 4.3, alpha: 0.035, panes: [[.368, .428, .315, .555], [.437, .547, .30, .56], [.556, .666, .30, .56], [.676, .79, .315, .555]] },
  dust: { count: 380 },
};

export const DESTINATIONS = [
  {
    id: "dolomites", name: "Dolomites", country: "Italy", price: 840,
    scores: { hiking: .95, cycling: .8, food: .5, relax: .4, diving: 0 },
    u0: 0.5, sun: [0.275, 0.375], drift: 0.0009, sway: 0, glow: 0.4, stars: 0,
    effects: {
      grass: { count: 7000, rMin: 0.9, rMax: 9, hMin: 0.14, hMax: 0.42, flowers: 0.06, select: "meadow" },
      birds: { count: 7, kind: "chough", arcs: [[-40, 40, 90, 150], [60, 120, 70, 120]] },
      motes: { count: 220, color: [1, 0.85, 0.55], near: 6 },
      smoke: { at: [0.5275, 0.415], color: [0.85, 0.82, 0.8], rate: 1.2 },
      glare: { size: 1.0 },
    },
    poi: [
      { kind: "Hiking", t: "Tre Cime Loop", s: "3 h 40 · +420 m · Moderate", col: "#7dffb4",
        path: [[.697, .817], [.749, .733], [.802, .676], [.838, .626], [.838, .569], [.821, .519], [.824, .473], [.841, .434], [.852, .408], [.866, .378], [.883, .347]] },
      { kind: "Cycling path", t: "Lago di Braies", s: "18 km · 2 h · Easy", col: "#ffd166",
        path: [[.006, .665], [.113, .631], [.225, .592], [.349, .539]] },
      { kind: "Food", t: "Rifugio Auronzo", s: "Polenta & strudel · €12", col: "#ff9fb1", at: [.527, .426] },
    ],
  },
  {
    id: "algarve", name: "Algarve", country: "Portugal", price: 690,
    scores: { diving: .9, relax: .85, food: .8, cycling: .4, hiking: .5 },
    u0: 0.535, sun: [0.32, 0.375], drift: 0.0006, sway: 0.006, glow: 0.3, stars: 0,
    effects: {
      grass: { count: 2600, rMin: 1.2, rMax: 8, hMin: 0.12, hMax: 0.34, flowers: 0, select: "scrub", dry: true },
      birds: { count: 6, kind: "gull", arcs: [[-120, -10, 60, 110], [-60, 20, 90, 160]] },
      motes: { count: 120, color: [1, 0.8, 0.5], near: 5 },
      glare: { size: 1.1 },
    },
    poi: [
      { kind: "Diving", t: "Benagil Caves", s: "Snorkelling · 2 h · €45", col: "#6fd3ff", at: [.068, .462] },
      { kind: "Hiking", t: "Seven Hanging Valleys Trail", s: "5.7 km · 2 h · +80 m", col: "#7dffb4",
        path: [[.857, .705], [.859, .63], [.861, .56], [.861, .505], [.858, .465], [.856, .44], [.868, .42], [.895, .40], [.93, .385], [.97, .372]] },
      { kind: "Food", t: "Cataplana in Lagos", s: "Harbour table · €28", col: "#ff9fb1", at: [.66, .432] },
    ],
  },
  {
    id: "arashiyama", name: "Arashiyama", country: "Japan", price: 1290,
    scores: { food: .9, relax: .85, hiking: .7, cycling: .5, diving: 0 },
    u0: 0.535, sun: [0.83, 0.22], drift: 0, sway: 0.007, glow: 1, stars: 0,
    effects: {
      leaves: { count: 200, area: [[0.0, 0.43], [0.55, 0.76]], color: [[0.86, 0.22, 0.1], [0.95, 0.45, 0.12], [0.75, 0.12, 0.08]] },
      steam: { at: [[0.535, 0.525], [0.595, 0.53]], rate: 3 },
      mist: { from: 0.2, to: 0.58, el: [21, 35], r: [70, 100], alpha: 0.28 },
      motes: { count: 160, color: [1, 0.9, 0.65], near: 7 },
      glare: { size: 0.7 },
      birds: { count: 2, kind: "crow", arcs: [[-20, 30, 120, 200]] },
    },
    poi: [
      { kind: "Hiking", t: "Bamboo Grove", s: "2.5 km · 50 min · Easy", col: "#7dffb4",
        path: [[.885, .86], [.895, .74], [.9, .66], [.902, .61], [.904, .58], [.905, .56], [.906, .55]] },
      { kind: "Food", t: "Kaiseki Dinner", s: "6 courses · €85", col: "#ff9fb1", at: [.1, .45] },
      { kind: "Relax", t: "Private Onsen", s: "2 h soak · €18", col: "#c9a7ff", at: [.565, .535] },
    ],
  },
  {
    id: "merzouga", name: "Merzouga", country: "Morocco", price: 520,
    scores: { relax: .6, food: .7, cycling: .55, hiking: .6, diving: 0 },
    u0: 0.5, sun: [0.24, 0.45], drift: 0.0005, sway: 0, glow: 1.2, stars: 1,
    effects: {
      caravan: { count: 5, from: [0.062, 0.42], to: [0.175, 0.447], speed: .9 },
      embers: { at: [0.502, 0.545], count: 70 },
      sand: { count: 260 },
      glare: { size: 1.2 },
    },
    poi: [
      { kind: "Ride", t: "Camel Caravan", s: "Sunset · 1 h 30 · €40", col: "#ffd166", at: [.115, .43], up: 2.6 },
      { kind: "Cycling", t: "Fat Bike in the Dunes", s: "12 km · 2 h · Moderate", col: "#6fd3ff",
        path: [[.80, .62], [.86, .585], [.905, .55], [.94, .51], [.965, .48], [.985, .462], [.999, .452]] },
      { kind: "Relax", t: "Night in a Berber Tent", s: "From €95 / night", col: "#c9a7ff", at: [.55, .515] },
    ],
  },
];
