/* Deterministic world layout shared by the browser game and the Node server.
   Usage (browser): <script src="js/layout.js"></script> -> window.BABI_WORLD
   Usage (node):    const BABI_WORLD = require('../js/layout.js'); */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BABI_WORLD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LEVELS = ['Gang Pertama', 'Kampung Sebelah', 'Malam Jumat', 'Ronda Ganda', 'Pasar Lama', 'Dusun Gelap', 'Rumah Juragan', 'Purnama'].map(function (name, i) {
    return { name: name, quota: 3 + i, guards: 2 + Math.floor(i * 0.9), cols: i < 3 ? 3 : 4, rows: 2 + Math.floor(i / 2), par: 80 + i * 30 };
  });

  function generate(index) {
    index = Math.max(0, Math.min(LEVELS.length - 1, index | 0));
    var L = LEVELS[index], seed = 1234 + index * 7919;
    var rnd = function () { return (seed = (seed * 16807) % 2147483647) / 2147483647; };
    var bounds = { x: L.cols * 7, z: -24 - L.rows * 14 };
    var solids = [], houses = [], features = [], boundary = [], grass = [];
    function addHouse(worldX, worldZ, rot, mat, markY) {
      // house.glb is rendered at 6.5x: walls + veranda footprint is ~5.1 m square (centered), roof overhang ~6.5 m.
      solids.push({ x: worldX, z: worldZ, w: 5.1, d: 5.1 });
      // Steal mark just in front of the veranda / roof drip line (house-local offset x=-1.15, z=+3.75).
      var offX = -1.15, offZ = 3.75;
      var mx = worldX + Math.sin(rot) * offZ + Math.cos(rot) * offX;
      var mz = worldZ + Math.cos(rot) * offZ - Math.sin(rot) * offX;
      houses.push({ x: mx, z: mz, markX: mx, markY: markY, markZ: mz, hx: worldX, hz: worldZ, rot: rot, mat: mat });
    }
    function addGarden(ox, oz) {
      solids.push({ x: ox - 2.9, z: oz - 0.1, w: 0.3, d: 4 });
      features.push({ t: 'garden', ox: ox, oz: oz });
    }
    function addPorch(ox, oz, mat) {
      // porchHouse(): cream house (7.2, -4, -PI/2) using the real house GLB (it has its own veranda);
      // the steal mark sits just in front of the veranda on the ground.
      addHouse(ox + 7.2, oz - 4, -Math.PI / 2, mat || 'cream', 0.06);
      features.push({ t: 'porchHouse', ox: ox, oz: oz });
    }

    // fixed landmarks
    addPorch(0, 0);
    addHouse(-1.6, -14, 0, 'wall', 0.06); features.push({ t: 'shedHouse', ox: 0, oz: 0 });
    addGarden(0, 0);
    features.push({ t: 'clothes', ox: 0, oz: 0 });
    for (var si = 0; si < 2; si++) {
      var sx = [-15, 16][si], srot = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      addHouse(sx, -10, srot, 'wall', 0.06);
      features.push({ t: 'house', ox: sx, oz: -10, x: 0, z: 0, rot: srot, mat: 'wall' });
    }

    // shuffled grid cells (deterministic Fisher-Yates)
    var cells = [];
    for (var r = 0; r < L.rows; r++) for (var c = 0; c < L.cols; c++) cells.push([(c - (L.cols - 1) / 2) * 14, -31 - r * 14]);
    for (var i = cells.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), tmp = cells[i]; cells[i] = cells[j]; cells[j] = tmp;
    }

    cells.forEach(function (cell, ci) {
      var x = cell[0], z = cell[1], k = rnd();
      if (ci >= L.quota && k < 0.6) {
        if (k < 0.3) addGarden(x + 3, z);
        else features.push({ t: 'clothes', ox: x - 5, oz: z + 14 });
      } else if (k < 0.25) {
        addPorch(x - 6, z + 4);
      } else {
        var rot = [0, Math.PI / 2, -Math.PI / 2][Math.floor(rnd() * 3)];
        var mat = rnd() < 0.5 ? 'wall' : 'cream';
        addHouse(x, z, rot, mat, 0.06);
        features.push({ t: 'house', ox: x, oz: z, x: 0, z: 0, rot: rot, mat: mat });
      }
      var side = rnd() < 0.5 ? -4.5 : 4.5;
      var len = 0.9 + rnd();
      features.push({ t: 'leaves', ox: x + side, oz: z + 4, len: len });
    });

    // boundary trees + grass (same RNG order as the original renderer)
    var X = bounds.x + 2, Z = bounds.z - 2;
    for (var bz = 6; bz > Z; bz -= 6) for (var bi = 0; bi < 2; bi++) {
      boundary.push({ x: [-X - 1, X + 1][bi], z: bz, len: 2.5 + rnd() });
    }
    for (var bx = -X; bx <= X; bx += 6) boundary.push({ x: bx, z: Z, len: 2.5 + rnd() });
    for (var gi = 0; gi < 90 * L.rows; gi++) {
      var gx = (rnd() - 0.5) * X * 2, gz = 4 + rnd() * (Z - 4), gr = rnd() - 0.5;
      grass.push({ x: gx, z: gz, r: gr });
    }

    return {
      index: index, name: L.name, quota: L.quota, guards: L.guards, cols: L.cols, rows: L.rows, par: L.par,
      bounds: bounds, solids: solids, houses: houses, features: features, boundary: boundary, grass: grass, cells: cells
    };
  }

  // shared multiplayer world positions / tuning used by both server and client
  var MP = {
    candle: { x: 0, z: 0.8 },
    keeperSpawn: { x: 0, z: 3 },
    oilSpots: [{ x: -10, z: -9 }, { x: 10, z: -9 }, { x: -10, z: -20 }, { x: 10, z: -20 }],
    candleRadius: 1.9,
    oilRadius: 1.25,
    trapRadius: 0.9
  };
  return { LEVELS: LEVELS, generate: generate, MP: MP };
});
