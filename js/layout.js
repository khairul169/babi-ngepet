/* Procedural world layout shared by the browser game and the Node server.
   Each call with no seed picks a random seed (fresh map per single-player start / MP round);
   passing the same seed reproduces the exact same layout (MP server sends the round seed to clients).
   Houses, landmarks, props and concrete walls are placed procedurally with jittered positions,
   random orientations/props and collision + reachability checks so every steal mark stays reachable.
   Usage (browser): <script src="js/layout.js"></script> -> window.BABI_WORLD
   Usage (node):    const BABI_WORLD = require('../js/layout.js'); */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BABI_WORLD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LEVELS = ['Gang Pertama', 'Kampung Sebelah', 'Malam Jumat', 'Ronda Ganda', 'Pasar Lama', 'Dusun Gelap', 'Rumah Juragan', 'Purnama'].map(function (name, i) {
    return { name: name, quota: 3 + i, guards: 2 + Math.floor(i * 0.9), cols: i < 4 ? 4 : 5, rows: i < 4 ? 3 : 4, par: 80 + i * 30 };
  });

  function randomSeed() { return Math.floor(Math.random() * 2147483646) + 1; }

  function generate(index, seedIn) {
    index = Math.max(0, Math.min(LEVELS.length - 1, index | 0));
    var L = LEVELS[index];
    // Random map every spawn/round unless an explicit seed is given (same seed => identical layout).
    var worldSeed;
    if (seedIn === undefined || seedIn === null) worldSeed = randomSeed();
    else {
      var ns = Math.floor(Number(seedIn));
      // canonical seed range is 1..2147483646 (passing an already-canonical seed is idempotent)
      worldSeed = !isFinite(ns) ? randomSeed() : (ns >= 1 && ns <= 2147483646) ? ns : (Math.abs(ns) % 2147483646) + 1;
    }
    var seed = worldSeed;
    var rnd = function () { return (seed = (seed * 16807) % 2147483647) / 2147483647; };
    var rr = function (a, b) { return a + rnd() * (b - a); };

    // Dense kampung area: lots every 10.5 m starting behind the entrance landmarks; positions inside each
    // lot are jittered and the whole village is re-rolled every spawn/round.
    var S = 10.5, Z0 = -25;
    var bounds = { x: L.cols * S / 2, z: Z0 - (L.rows - 1) * S - 6 };
    var solids = [], houses = [], features = [], boundary = [], grass = [], walls = [];
    // Keep-clear zones for ritual / spawn areas (nearest point of any solid must stay outside these radii).
    var OIL_SPOTS = [[-10, -9], [10, -9], [-10, -20], [10, -20]];
    var keeps = [
      { x: 0, z: 0.8, r: 1.5 },   // candle altar area
      { x: 0, z: 3, r: 0.9 },     // keeper spawn / MP entrance
      { x: 0, z: 0, r: 1.1 },     // single-player pig spawn
      { x: 2.2, z: -8.5, r: 0.8 }, { x: -2.2, z: -8.5, r: 0.8 } // single-player first guard path
    ];
    for (var oi = 0; oi < OIL_SPOTS.length; oi++) keeps.push({ x: OIL_SPOTS[oi][0], z: OIL_SPOTS[oi][1], r: 1.15 });

    function houseHalf(kind, rot) {
      var dims = kind === 'cabin' ? [5.2, 3.8] : kind === 'shed' ? [6.0, 4.0] : [5.1, 5.1];
      var side = Math.abs(Math.sin(rot)) > 0.5; // 90/270 deg swap x/z extents; 0/180 deg keep them
      return [(side ? dims[1] : dims[0]) / 2, (side ? dims[0] : dims[1]) / 2];
    }
    function houseMark(kind, rot, hx, hz) {
      var offX = -1.15, offZ = kind === 'shed' ? 3.15 : kind === 'cabin' ? 2.95 : 3.75;
      return [hx + Math.sin(rot) * offZ + Math.cos(rot) * offX, hz + Math.cos(rot) * offZ - Math.sin(rot) * offX];
    }
    function rectFree(x, z, w, d, gap) {
      var i, s, h, k, clx, clz;
      for (i = 0; i < solids.length; i++) {
        s = solids[i];
        if (Math.abs(x - s.x) < (w + s.w) / 2 + gap && Math.abs(z - s.z) < (d + s.d) / 2 + gap) return false;
      }
      for (i = 0; i < houses.length; i++) {
        h = houses[i];
        clx = Math.max(x - w / 2, Math.min(h.x, x + w / 2));
        clz = Math.max(z - d / 2, Math.min(h.z, z + d / 2));
        if (Math.hypot(clx - h.x, clz - h.z) < 0.95) return false; // never build on/next to a steal mark
      }
      for (i = 0; i < keeps.length; i++) {
        k = keeps[i];
        clx = Math.max(x - w / 2, Math.min(k.x, x + w / 2));
        clz = Math.max(z - d / 2, Math.min(k.z, z + d / 2));
        if (Math.hypot(clx - k.x, clz - k.z) < k.r) return false;
      }
      return true;
    }
    function markFree(mx, mz) {
      if (Math.abs(mx) > bounds.x - 1.0 || mz > 4.8 || mz < bounds.z + 2.0) return false;
      var i, s, k, a, ax, az, free;
      for (i = 0; i < solids.length; i++) {
        s = solids[i];
        if (Math.abs(mx - s.x) < s.w / 2 + 0.72 && Math.abs(mz - s.z) < s.d / 2 + 0.72) return false;
      }
      for (i = 0; i < houses.length; i++) if (Math.hypot(houses[i].x - mx, houses[i].z - mz) < 2.0) return false;
      for (i = 0; i < keeps.length; i++) {
        k = keeps[i];
        if (Math.hypot(mx - k.x, mz - k.z) < k.r + 0.35) return false; // keep marks clear of the ritual/spawn/oil areas
      }
      // make sure the pig has a free standing spot within the steal radius of the mark
      for (a = 0; a < 12; a++) {
        ax = mx + Math.cos(a / 12 * 6.283) * 0.75; az = mz + Math.sin(a / 12 * 6.283) * 0.75;
        if (Math.abs(ax) > bounds.x - 0.8 || az > 5.0 || az < bounds.z + 1.8) continue;
        free = true;
        for (i = 0; i < solids.length; i++) {
          s = solids[i];
          if (Math.abs(ax - s.x) < s.w / 2 + 0.45 && Math.abs(az - s.z) < s.d / 2 + 0.45) { free = false; break; }
        }
        if (free) return true;
      }
      return false;
    }
    function addHouseAt(hx, hz, rot, mat, markY, kind) {
      kind = kind || 'house';
      var half = houseHalf(kind, rot);
      solids.push({ x: hx, z: hz, w: half[0] * 2, d: half[1] * 2 });
      var m = houseMark(kind, rot, hx, hz);
      houses.push({ x: m[0], z: m[1], markX: m[0], markY: markY, markZ: m[1], hx: hx, hz: hz, rot: rot, mat: mat, kind: kind });
    }
    function canPlaceHouseAt(hx, hz, rot, kind, gap) {
      var half = houseHalf(kind, rot);
      if (Math.abs(hx) + half[0] > bounds.x - 0.85) return false;
      if (hz - half[1] < bounds.z + 1.9) return false;
      if (hz + half[1] > 4.8) return false;
      if (!rectFree(hx, hz, half[0] * 2, half[1] * 2, gap || 0.45)) return false;
      var m = houseMark(kind, rot, hx, hz);
      return markFree(m[0], m[1]);
    }
    function canAddGarden(ox, oz) {
      var fx = ox - 2.9, fz = oz - 0.3;
      if (Math.abs(ox - 4) > bounds.x - 1.5) return false; // keeps the garden tree inside the playable area
      if (Math.abs(fx) + 0.2 > bounds.x - 0.8 || fz - 2.3 < bounds.z + 1.5 || fz + 2.3 > 4.5) return false;
      return rectFree(fx, fz, 0.35, 4.6, 0.4);
    }
    function addGarden(ox, oz) {
      solids.push({ x: ox - 2.9, z: oz - 0.3, w: 0.35, d: 4.6 });
      features.push({ t: 'garden', ox: ox, oz: oz });
    }
    function canPlaceClothes(lineX, lineZ) {
      // clothes() renders the cloth-line model rotated 90 deg: footprint ~3.8 m (X) x 2.0 m (Z) + ferns
      if (Math.abs(lineX) + 2.0 > bounds.x - 0.8 || lineZ - 1.3 < bounds.z + 1.6 || lineZ + 1.3 > 4.4) return false;
      return rectFree(lineX, lineZ, 4.0, 2.6, 0.35);
    }
    function addClothes(lineX, lineZ) { features.push({ t: 'clothes', ox: lineX - 4.8, oz: lineZ + 14 }); }

    // Concrete compound walls (wall.glb at 0.85x: 4.25 m long, 0.4 m collider thick). Perimeter segments
    // are laid out around the bounds; free-standing inner walls are placed randomly later.
    var WL = 4.25, WT = 0.4;
    function addWall(x, z, rot, pillar) {
      walls.push({ x: x, z: z, rot: rot, pillar: !!pillar });
      if (pillar) solids.push({ x: x, z: z, w: 0.7, d: 0.7 });
      else if (Math.abs(Math.sin(rot)) > 0.5) solids.push({ x: x, z: z, w: WT, d: WL });
      else solids.push({ x: x, z: z, w: WL, d: WT });
    }
    var wx = bounds.x - 0.5, wzBack = bounds.z + 1.2, zStart = 5.4;
    for (var sideX = -1; sideX <= 1; sideX += 2) {
      var xline = sideX * wx;
      var nSeg = Math.max(1, Math.round((zStart - wzBack) / (WL + 0.06)));
      var segLen = (zStart - wzBack) / nSeg;
      for (var ks = 0; ks < nSeg; ks++) addWall(xline, zStart - (ks + 0.5) * segLen, Math.PI / 2, false);
      addWall(xline, zStart + 0.35, 0, true);
      addWall(xline, wzBack, 0, true);
    }
    var nBack = Math.max(1, Math.round((2 * wx) / (WL + 0.06)));
    var backLen = (2 * wx) / nBack;
    for (var kb = 0; kb < nBack; kb++) addWall(-wx + (kb + 0.5) * backLen, wzBack, 0, false);

    // Reachability check (coarse walk grid, then BFS from the entrance) so random walls never seal off a
    // capture mark, the candle altar, the keeper spawn or an oil spot.
    function layoutReachable() {
      var step = 0.55;
      var minX = -bounds.x + 0.7, maxX = bounds.x - 0.7;
      var minZ = bounds.z + 1.5, maxZ = 5.2;
      var nx = Math.ceil((maxX - minX) / step) + 1, nz = Math.ceil((maxZ - minZ) / step) + 1;
      var walk = new Uint8Array(nx * nz), seen = new Uint8Array(nx * nz);
      var xi, zi, i, s, x, z, free;
      for (zi = 0; zi < nz; zi++) {
        z = minZ + zi * step;
        for (xi = 0; xi < nx; xi++) {
          x = minX + xi * step;
          free = 1;
          for (i = 0; i < solids.length; i++) {
            s = solids[i];
            if (Math.abs(x - s.x) < s.w / 2 + 0.42 && Math.abs(z - s.z) < s.d / 2 + 0.42) { free = 0; break; }
          }
          walk[zi * nx + xi] = free;
        }
      }
      function nearestIndex(tx, tz) {
        var ix = Math.round((tx - minX) / step), iz = Math.round((tz - minZ) / step);
        return [Math.max(0, Math.min(nx - 1, ix)), Math.max(0, Math.min(nz - 1, iz))];
      }
      var start = nearestIndex(0, 0.2);
      if (!walk[start[1] * nx + start[0]]) start = nearestIndex(0, 2.8);
      if (!walk[start[1] * nx + start[0]]) return false;
      var qx = [start[0]], qz = [start[1]], head = 0;
      seen[start[1] * nx + start[0]] = 1;
      while (head < qx.length) {
        var ax = qx[head], az = qz[head]; head++;
        if (ax > 0 && !seen[az * nx + ax - 1] && walk[az * nx + ax - 1]) { seen[az * nx + ax - 1] = 1; qx.push(ax - 1); qz.push(az); }
        if (ax < nx - 1 && !seen[az * nx + ax + 1] && walk[az * nx + ax + 1]) { seen[az * nx + ax + 1] = 1; qx.push(ax + 1); qz.push(az); }
        if (az > 0 && !seen[(az - 1) * nx + ax] && walk[(az - 1) * nx + ax]) { seen[(az - 1) * nx + ax] = 1; qx.push(ax); qz.push(az - 1); }
        if (az < nz - 1 && !seen[(az + 1) * nx + ax] && walk[(az + 1) * nx + ax]) { seen[(az + 1) * nx + ax] = 1; qx.push(ax); qz.push(az + 1); }
      }
      function reachableNear(tx, tz, radius) {
        var c = nearestIndex(tx, tz), rCells = Math.ceil(radius / step), dx, dz, gx, gz;
        for (dz = -rCells; dz <= rCells; dz++) for (dx = -rCells; dx <= rCells; dx++) {
          gx = c[0] + dx; gz = c[1] + dz;
          if (gx < 0 || gx >= nx || gz < 0 || gz >= nz) continue;
          if (!seen[gz * nx + gx]) continue;
          if (Math.hypot(minX + gx * step - tx, minZ + gz * step - tz) <= radius) return true;
        }
        return false;
      }
      for (i = 0; i < houses.length; i++) if (!reachableNear(houses[i].x, houses[i].z, 1.15)) return false;
      if (!reachableNear(0, 0.8, 1.7)) return false; // candle altar (keeper interaction radius 1.9)
      if (!reachableNear(0, 3, 0.9)) return false;   // keeper spawn
      for (i = 0; i < OIL_SPOTS.length; i++) if (!reachableNear(OIL_SPOTS[i][0], OIL_SPOTS[i][1], 1.15)) return false;
      return true;
    }

    // ---- entrance landmarks: positions are jittered per seed, colliders + features move together ----
    var porch = null;
    for (var pa = 0; pa < 12 && !porch; pa++) {
      var phx = 7.2 + (pa < 9 ? rr(-1.25, 1.25) : 0), phz = -4 + (pa < 9 ? rr(-1.0, 1.0) : 0);
      if (canPlaceHouseAt(phx, phz, -Math.PI / 2, 'house', 0.45)) porch = [phx, phz];
    }
    if (!porch) porch = [7.2, -4];
    addHouseAt(porch[0], porch[1], -Math.PI / 2, 'cream', 0.06, 'house');
    features.push({ t: 'porchHouse', ox: porch[0] - 7.2, oz: porch[1] + 4 });

    var shed = null;
    for (var sa = 0; sa < 12 && !shed; sa++) {
      var sox = sa < 9 ? rr(-1.3, 1.3) : 0, soz = sa < 9 ? rr(-0.9, 0.9) : 0;
      var shx = -1.6 + sox, shz = -14 + soz;
      if (canPlaceHouseAt(shx, shz, 0, 'shed', 0.45)) shed = [sox, soz];
    }
    if (!shed) shed = [0, 0];
    addHouseAt(-1.6 + shed[0], -14 + shed[1], 0, 'wall', 0.06, 'shed');
    features.push({ t: 'shedHouse', ox: shed[0], oz: shed[1] });

    var sideDefs = [[-15, -10, Math.PI / 2], [16, -10, -Math.PI / 2]];
    for (var si = 0; si < sideDefs.length; si++) {
      var sb = sideDefs[si], sideAt = null;
      for (var ts = 0; ts < 12 && !sideAt; ts++) {
        var sjx = ts < 8 ? rr(-1.7, 1.7) : (ts < 11 ? rr(-0.5, 0.5) : 0);
        var sjz = ts < 8 ? rr(-1.5, 1.5) : (ts < 11 ? rr(-0.5, 0.5) : 0);
        if (canPlaceHouseAt(sb[0] + sjx, sb[1] + sjz, sb[2], 'house', 0.45)) sideAt = [sb[0] + sjx, sb[1] + sjz];
      }
      if (!sideAt) sideAt = [sb[0], sb[1]];
      addHouseAt(sideAt[0], sideAt[1], sb[2], 'wall', 0.06, 'house');
      features.push({ t: 'house', ox: sideAt[0], oz: sideAt[1], x: 0, z: 0, rot: sb[2], mat: 'wall', kind: 'house' });
    }

    var gardenOrigin = null;
    for (var ga = 0; ga < 12 && !gardenOrigin; ga++) {
      var gox = ga < 9 ? rr(-0.9, 0.9) : 0, goz = ga < 9 ? rr(-0.9, 0.9) : 0;
      if (canAddGarden(gox, goz)) gardenOrigin = [gox, goz];
    }
    if (!gardenOrigin) gardenOrigin = [0, 0];
    addGarden(gardenOrigin[0], gardenOrigin[1]);

    var baseClothes = null;
    for (var ca = 0; ca < 18 && !baseClothes; ca++) {
      var clx = 4.8 + (ca < 14 ? rr(-1.5, 1.5) : 0), clz = -14 + (ca < 14 ? rr(-1.4, 1.4) : 0);
      if (canPlaceClothes(clx, clz)) baseClothes = [clx, clz];
    }
    if (!baseClothes) baseClothes = [4.8, -14];
    addClothes(baseClothes[0], baseClothes[1]);

    // ---- shuffled lots; every house gets a jittered position + random orientation/kind ----
    var cells = [];
    for (var r = 0; r < L.rows; r++) for (var c = 0; c < L.cols; c++) cells.push([(c - (L.cols - 1) / 2) * S, Z0 - r * S]);
    for (var ci0 = cells.length - 1; ci0 > 0; ci0--) {
      var j = Math.floor(rnd() * (ci0 + 1)), tmp = cells[ci0]; cells[ci0] = cells[j]; cells[j] = tmp;
    }
    var rotChoices = [0, Math.PI / 2, -Math.PI / 2, Math.PI];
    cells.forEach(function (cell, ci) {
      var lotX = cell[0], lotZ = cell[1], k = rnd();
      var content;
      if (ci >= L.quota && k < 0.6) content = k < 0.3 ? 'garden' : 'clothes';
      else if (k < 0.25) content = 'porch';
      else content = 'house';
      if (content === 'house' || content === 'porch') {
        var housePlaced = false;
        for (var attempt = 0; attempt < 16 && !housePlaced; attempt++) {
          var ampX = attempt < 8 ? 2.0 : (attempt < 12 ? 0.8 : 0);
          var ampZ = attempt < 8 ? 1.7 : (attempt < 12 ? 0.7 : 0);
          var hx = lotX + rr(-ampX, ampX), hz = lotZ + rr(-ampZ, ampZ);
          if (content === 'porch') {
            if (canPlaceHouseAt(hx, hz, -Math.PI / 2, 'house', 0.45)) {
              addHouseAt(hx, hz, -Math.PI / 2, 'cream', 0.06, 'house');
              features.push({ t: 'porchHouse', ox: hx - 7.2, oz: hz + 4 });
              housePlaced = true;
            }
          } else {
            var rot = rotChoices[Math.floor(rnd() * rotChoices.length)];
            var mat = rnd() < 0.5 ? 'wall' : 'cream';
            var kind = mat === 'cream' ? 'cabin' : 'house';
            if (canPlaceHouseAt(hx, hz, rot, kind, 0.45)) {
              addHouseAt(hx, hz, rot, mat, 0.06, kind);
              features.push({ t: 'house', ox: hx, oz: hz, x: 0, z: 0, rot: rot, mat: mat, kind: kind });
              housePlaced = true;
            }
          }
        }
      } else if (content === 'garden') {
        for (var ag = 0; ag < 12; ag++) {
          var gox2 = lotX + rr(-2.2, 2.2) + 2.9, goz2 = lotZ + rr(-1.6, 1.6) + 0.3;
          if (canAddGarden(gox2, goz2)) { addGarden(gox2, goz2); break; }
        }
      } else if (content === 'clothes') {
        for (var ac = 0; ac < 12; ac++) {
          var lx2 = lotX + rr(-2.4, 2.4), lz2 = lotZ + rr(-2.2, 2.2);
          if (canPlaceClothes(lx2, lz2)) { addClothes(lx2, lz2); break; }
        }
      }
      // house-side tree / ferns next to every lot (position, side and size randomized)
      var side = rnd() < 0.5 ? -1 : 1;
      var sideAmt = 4.1 + rnd() * 0.9;
      var len = 0.9 + rnd();
      features.push({ t: 'leaves', ox: lotX + side * sideAmt + rr(-0.4, 0.4), oz: lotZ + rr(2.8, 4.4), len: len });
    });

    // ---- random free-standing concrete walls (backyard/compound segments) with reachability checks ----
    var innerTarget = 3 + Math.floor(rnd() * 4); // 3..6 inner wall segments per map
    var addedWalls = 0, wallTries = 0;
    while (addedWalls < innerTarget && wallTries < 90) {
      wallTries++;
      var wc = cells[Math.floor(rnd() * cells.length)];
      var wHoriz = rnd() < 0.55;
      var wcx, wcz;
      if (wHoriz) { wcx = wc[0] + rr(-2.2, 2.2); wcz = wc[1] - S * 0.5 + rr(-1.0, 1.0); }
      else { wcx = wc[0] + (rnd() < 0.5 ? -1 : 1) * (S * 0.5) + rr(-1.0, 1.0); wcz = wc[1] + rr(-2.2, 2.2); }
      if (wcz > -17.5) continue; // keep the entrance / landmark area open
      var ww = wHoriz ? WL : WT, wd = wHoriz ? WT : WL;
      if (Math.abs(wcx) + ww / 2 > bounds.x - 0.85) continue;
      if (wcz - wd / 2 < bounds.z + 1.9) continue;
      if (!rectFree(wcx, wcz, ww, wd, 0.4)) continue;
      walls.push({ x: wcx, z: wcz, rot: wHoriz ? 0 : Math.PI / 2, pillar: false });
      solids.push({ x: wcx, z: wcz, w: ww, d: wd });
      if (!layoutReachable()) { walls.pop(); solids.pop(); continue; }
      addedWalls++;
      // optional pillar on one end of the segment
      if (rnd() < 0.45) {
        var endOff = (ww > wd ? ww : wd) / 2 + 0.36;
        var ppx = wcx + (wHoriz ? (rnd() < 0.5 ? -endOff : endOff) : 0);
        var ppz = wcz + (wHoriz ? 0 : (rnd() < 0.5 ? -endOff : endOff));
        if (Math.abs(ppx) < bounds.x - 0.7 && ppz > bounds.z + 2.2 && rectFree(ppx, ppz, 0.7, 0.7, 0.3)) {
          walls.push({ x: ppx, z: ppz, rot: 0, pillar: true });
          solids.push({ x: ppx, z: ppz, w: 0.7, d: 0.7 });
          if (!layoutReachable()) { walls.pop(); solids.pop(); }
        }
      }
    }

    // boundary trees + grass (randomized positions/sizes per seed)
    var X = bounds.x + 2, Z = bounds.z - 2;
    for (var bz = 6; bz > Z; bz -= 6) for (var bi = 0; bi < 2; bi++) {
      boundary.push({ x: [-X - 1, X + 1][bi], z: bz + (rnd() - 0.5) * 1.6, len: 2.5 + rnd() });
    }
    for (var bx = -X; bx <= X; bx += 6) boundary.push({ x: bx + (rnd() - 0.5) * 1.6, z: Z, len: 2.5 + rnd() });
    for (var gi = 0; gi < 640 * L.rows; gi++) {
      var gx = (rnd() - 0.5) * X * 2, gz = 4 + rnd() * (Z - 4), gr = rnd() - 0.5;
      grass.push({ x: gx, z: gz, r: gr });
    }

    return {
      index: index, name: L.name, quota: L.quota, guards: L.guards, cols: L.cols, rows: L.rows, par: L.par, seed: worldSeed,
      bounds: bounds, cellSize: S, solids: solids, houses: houses, features: features, walls: walls, boundary: boundary, grass: grass, cells: cells
    };
  }

  // shared multiplayer world positions / tuning used by both server and client
  var MP = {
    candle: { x: 0, z: 0.8 },
    keeperSpawn: { x: 0, z: 3 },
    oilSpots: [{ x: -10, z: -9 }, { x: 10, z: -9 }, { x: -10, z: -20 }, { x: 10, z: -20 }],
    candleRadius: 1.9,
    oilRadius: 1.25,
    trapRadius: 0.9,
    trapSiteClearance: 2.2
  };
  return { LEVELS: LEVELS, generate: generate, randomSeed: randomSeed, MP: MP };
});
