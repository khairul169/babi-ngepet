"use strict";
// URL WebSocket server multiplayer untuk produksi (frontend di GitHub Pages, server game di domain ini).
// Bisa di-override lewat ?ws=wss://... atau localStorage (lihat mpUrlValue).
const MP_PROD_WS_URL = 'wss://babi-ngepet-game.rul.sh/ws';
// ---- graphics quality tier: Pengaturan → Kualitas grafis (default: High on desktop, Low on mobile) ----
// Persisted as localStorage 'babi-quality' ('high' | 'low'); legacy 'babi-lowfx'=1 and ?lowfx=1 force Low.
let QS_PARAMS = null;
try {
    QS_PARAMS = new URLSearchParams(location.search);
}
catch (_) { }
const IS_COARSE = typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || (matchMedia('(hover: none)').matches && (navigator.maxTouchPoints || 0) > 0));
document.body.classList.add(IS_COARSE ? 'touch' : 'desktop'); // desktop = smaller HUD + no touch controllers
const CORES = navigator.hardwareConcurrency || 8;
const MEM = navigator.deviceMemory || 8;
const LOWFX_URL = !!(QS_PARAMS && QS_PARAMS.get('lowfx') === '1');
let QUALITY = IS_COARSE ? 'low' : 'high';
try {
    const savedQ = localStorage.getItem('babi-quality');
    if (savedQ === 'high' || savedQ === 'low')
        QUALITY = savedQ;
    else if (localStorage.getItem('babi-lowfx') === '1')
        QUALITY = 'low';
}
catch (_) { }
if (LOWFX_URL)
    QUALITY = 'low';
const LOW_POWER = QUALITY === 'low';
const VERY_LOW = LOWFX_URL || (LOW_POWER && IS_COARSE && (CORES <= 4 || MEM <= 4));
const R = new THREE.WebGLRenderer({ antialias: !LOW_POWER });
// High-DPI phones have 3x screens: Low caps DPR at 1x (0.85x on low-end), High at 2x.
R.setPixelRatio(Math.min(devicePixelRatio, VERY_LOW ? 0.85 : LOW_POWER ? 1 : 2));
R.shadowMap.enabled = !LOW_POWER; // shadows disabled on mobile/low-power (big GPU/fill-rate saving)
R.shadowMap.type = THREE.PCFSoftShadowMap;
R.shadowMap.autoUpdate = false; // throttled shadow updates on desktop
R.outputEncoding = THREE.sRGBEncoding;
document.body.prepend(R.domElement);
const FOG_COLOR = 0x0b101b;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070f);
scene.fog = new THREE.Fog(FOG_COLOR, 20, 55);
const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 150);
const resize = () => { R.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
addEventListener('resize', resize);
resize();
// ---- auto fullscreen: go fullscreen if not already, on window focus / tab visible / user gesture ----
// Focus alone is not always a valid user activation (browsers may reject); the pointer/key listener fallback
// catches the next real interaction, so this works reliably on desktop and mobile. Failures are silent.
let fsPending = false, fsLastTry = 0, fsSeq = 0;
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
function enterFullscreen() {
    if (fsElement())
        return;
    const el = document.documentElement;
    if (!el)
        return;
    if (document.fullscreenEnabled === false && document.webkitFullscreenEnabled === false)
        return;
    const t = performance.now();
    // Ignore duplicate events from the same tap (pointerdown -> touchend -> click), but allow a later
    // gesture to retry if the previous request was rejected (e.g. browsers that only accept click/touchend).
    if (fsPending && t - fsLastTry < 80)
        return;
    const fns = [];
    if (typeof el.requestFullscreen === 'function')
        fns.push(el.requestFullscreen.bind(el));
    if (typeof el.webkitRequestFullscreen === 'function' && el.webkitRequestFullscreen !== el.requestFullscreen)
        fns.push(el.webkitRequestFullscreen.bind(el));
    if (!fns.length)
        return;
    fsPending = true;
    fsLastTry = t;
    const seq = ++fsSeq;
    const done = () => { if (seq === fsSeq)
        fsPending = false; };
    const attempt = (i) => {
        if (i >= fns.length) {
            done();
            return;
        }
        let res;
        try {
            res = fns[i]();
        }
        catch (_) {
            attempt(i + 1);
            return;
        }
        if (res && typeof res.then === 'function')
            res.then(done, () => attempt(i + 1));
        else
            done();
    };
    attempt(0);
    // safety reset in case a browser leaves the request pending forever
    setTimeout(() => { if (seq === fsSeq && !fsElement())
        fsPending = false; }, 700);
}
// Request fullscreen on every kind of user gesture (mobile browsers differ: pointerdown / touchend / click);
// also try on focus + tab visible (allowed in some browsers/standalone PWAs, silently ignored otherwise).
addEventListener('focus', enterFullscreen);
document.addEventListener('visibilitychange', () => { if (!document.hidden)
    enterFullscreen(); });
addEventListener('pointerdown', enterFullscreen, { capture: true, passive: true });
addEventListener('pointerup', enterFullscreen, { capture: true, passive: true });
addEventListener('touchend', enterFullscreen, { capture: true, passive: true });
addEventListener('click', enterFullscreen, { capture: true, passive: true });
addEventListener('keydown', enterFullscreen, { capture: true, passive: true });
addEventListener('dblclick', enterFullscreen, { capture: true, passive: true });
// ---- block mobile long-press context menu on touch controls / canvas (holding Ngepet/Rawat/Garam must keep working) ----
document.addEventListener('contextmenu', e => {
    const t = e.target;
    if (t && t.closest && t.closest('.p, button, canvas, #joy, #commbar'))
        e.preventDefault();
}, { capture: true });
// ---- portrait rotate guide: on touch phones held upright, ask the player to rotate to landscape ----
let rotateDismissed = false;
function updateRotateGuide() {
    const el = document.getElementById('rotate');
    if (!el)
        return;
    const portrait = IS_COARSE && innerHeight > innerWidth;
    if (!portrait)
        rotateDismissed = false; // re-arm for the next time the phone is held upright
    const show = portrait && !rotateDismissed;
    el.classList.toggle('show', show);
    el.setAttribute('aria-hidden', show ? 'false' : 'true');
}
{
    const rotEl = document.getElementById('rotate'), rotGo = document.getElementById('rotgo');
    if (rotGo)
        rotGo.addEventListener('click', (e) => { e.preventDefault(); rotateDismissed = true; updateRotateGuide(); });
    addEventListener('resize', updateRotateGuide);
    addEventListener('orientationchange', () => { updateRotateGuide(); setTimeout(updateRotateGuide, 120); });
    try {
        if (screen.orientation && screen.orientation.addEventListener)
            screen.orientation.addEventListener('change', updateRotateGuide);
    }
    catch (_) { }
    updateRotateGuide();
}
const hemi = new THREE.HemisphereLight(0x3f527a, 0x0b0908, 0.44);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xa8bccb, 0.55);
sun.position.set(-8, 16, 4);
sun.castShadow = !LOW_POWER;
sun.shadow.mapSize.set(LOW_POWER ? 1024 : 2048, LOW_POWER ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25 });
// Kill shadow acne on curved/skinned surfaces (diagonal banding on the pig & villagers):
// normal bias offsets samples along the surface normal, depth bias handles grazing angles.
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.06;
sun.shadow.radius = 1.5;
scene.add(sun);
// ---- horror atmosphere: canvas glow textures, night-sky dome, stars, moon halo, mist, fireflies ----
function glowTexture(size, rgb, mid = 0.5) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(mid, `rgba(${rgb},0.42)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    return t;
}
const mistTex = glowTexture(128, '150,170,192', 0.5);
const dotTex = glowTexture(64, '224,255,170', 0.25);
const haloBloodTex = glowTexture(128, '255,120,70', 0.32);
const skyGroup = new THREE.Group();
scene.add(skyGroup);
let skyStarMat = null;
{
    const skyGeo = new THREE.SphereGeometry(105, 24, 14);
    const sp = skyGeo.attributes.position, cols = new Float32Array(sp.count * 3);
    const cZen = new THREE.Color(0x010308), cMid = new THREE.Color(0x08101c), cHor = new THREE.Color(0x282030), col = new THREE.Color();
    for (let i = 0; i < sp.count; i++) {
        const t = Math.max(0, Math.min(1, sp.getY(i) / 105));
        if (t < 0.28)
            col.copy(cHor).lerp(cMid, t / 0.28);
        else
            col.copy(cMid).lerp(cZen, (t - 0.28) / 0.72);
        cols[i * 3] = col.r;
        cols[i * 3 + 1] = col.g;
        cols[i * 3 + 2] = col.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -30;
    skyGroup.add(sky);
    const starN = 280, spar = new Float32Array(starN * 3);
    let seed = 987654321;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < starN; i++) {
        const az = rnd() * Math.PI * 2, el = 0.1 + rnd() * 1.35, r = 98, ce = Math.cos(el);
        spar[i * 3] = Math.cos(az) * ce * r;
        spar[i * 3 + 1] = Math.sin(el) * r;
        spar[i * 3 + 2] = Math.sin(az) * ce * r;
    }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(spar, 3));
    skyStarMat = new THREE.PointsMaterial({ color: 0xb4c4d8, size: 0.55, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
    const stars = new THREE.Points(sgeo, skyStarMat);
    stars.renderOrder = -29;
    skyGroup.add(stars);
}
let mistSprites = [], fireflyPoints = null, fireflyBase = null, fireflyPhase = new Float32Array(0);
let nextFlash = 0, flashUntil = 0;
const flashColor = new THREE.Color(0x8fa6c8);
const flickerLights = [];
const loader = new THREE.TextureLoader();
function tex(name, rx = 1, ry = 1) {
    const t = loader.load(`assets/textures/${name}.png`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.encoding = THREE.sRGBEncoding;
    return t;
}
const sfx = (n) => new Audio(`assets/sfx/${n}.wav`);
const sounds = { coin: sfx('coin'), alert: sfx('alert'), oink: sfx('oink'), crickets: sfx('crickets'), night: sfx('night'), heart: sfx('heartbeat') };
sounds.crickets.loop = sounds.night.loop = sounds.heart.loop = true;
sounds.crickets.volume = 0.5;
sounds.night.volume = 0.55;
sounds.heart.volume = 0;
const ambience = () => { sounds.crickets.play().catch(() => { }); sounds.night.play().catch(() => { }); };
const stopAmbience = () => { sounds.crickets.pause(); sounds.night.pause(); sounds.heart.pause(); };
const play = (a) => { a.currentTime = 0; a.play().catch(() => { }); };
let spotted = false;
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const roofM = mat(0xffffff, { side: THREE.DoubleSide, map: tex('roof', 3, 2) });
const wallM = mat(0xffffff, { map: tex('wall') });
const creamM = mat(0xffffff, { map: tex('cream'), emissive: 0x2a1c08 });
const wood = mat(0xffffff, { map: tex('wood') }), bamboo = mat(0xffffff, { map: tex('bamboo') }), leaf = mat(0x2f6b2c, { side: THREE.DoubleSide }), dark = mat(0x15161c, { roughness: 0.4 });
const world = new THREE.Group();
scene.add(world);
let root = scene, OX = 0, OZ = 0;
function mesh(geo, m, x, y, z, p = root) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    p.add(o);
    return o;
}
const box = (w, h, d, m, x, y, z, p) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, p);
const cyl = (a, b, h, m, x, y, z, p) => mesh(new THREE.CylinderGeometry(a, b, h, 10), m, x, y, z, p);
const ball = (r, m, x, y, z, p, s = [1, 1, 1]) => { const o = mesh(new THREE.SphereGeometry(r, 24, 18), m, x, y, z, p); o.scale.set(s[0], s[1], s[2]); return o; };
const tube = (pts, r, m, p = root) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(a => new THREE.Vector3(a[0], a[1], a[2]))), 40, r, 8), m, 0, 0, 0, p);
const ground = mesh(new THREE.PlaneGeometry(240, 240), mat(0xffffff, { map: tex('ground', 42, 42) }), 0, 0, 0);
ground.rotation.x = -Math.PI / 2;
const solids = [], houses = [];
const solid = (x, z, w, d) => solids.push({ x: x + OX, z: z + OZ, w, d });
function glow(color, x, y, z, i = 1, dist = 8) {
    const l = new THREE.PointLight(color, i, dist);
    l.position.set(x, y, z);
    l.userData.base = i;
    l.userData.ph = Math.abs(x * 1.7 + z * 2.3) % 6.283;
    flickerLights.push(l);
    root.add(l);
}
function house(x, z, rot, m, kind = 'house') {
    // Front porch/doors face local +Z for every house model. Models are grounded at y=0 (Blender base baked).
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    root.add(g);
    if (kind === 'cabin' && CABIN_MODEL) {
        const h = CABIN_MODEL.spawn();
        h.root.scale.setScalar(CABIN_SCALE);
        g.add(h.root);
        return;
    }
    if (kind === 'shed' && SHED_MODEL) {
        const h = SHED_MODEL.spawn();
        h.root.scale.setScalar(SHED_SCALE);
        g.add(h.root);
        return;
    }
    if (!HOUSE_MODEL)
        return;
    const h = HOUSE_MODEL.spawn();
    h.root.scale.setScalar(HOUSE_SCALE);
    // Center the model's walls/veranda (lower footprint) on the house origin and put its base on the ground.
    h.root.position.set(HOUSE_OFF_X, -HOUSE_MODEL.bounds.min[1] * HOUSE_SCALE, HOUSE_OFF_Z);
    if (m === creamM)
        h.material.color.set(0xfff0da); // warm cream variant
    g.add(h.root);
}
let batchRecs = [];
function isBatchedModel(model) {
    return model === FERN_MODEL || model === FERN2_MODEL || model === MUSHROOM_MODEL ||
        model === FENCE_MODEL || model === FENCE_LONG_MODEL || model === WALL_MODEL || model === WALL_PILLAR_MODEL ||
        model === TREE_MODEL || model === TREE2_MODEL;
}
// Batch all scattered props/vegetation into a handful of InstancedMeshes (1 draw call per model/part)
function flushBatches() {
    if (!batchRecs.length)
        return;
    const groups = new Map();
    for (const r of batchRecs) {
        let arr = groups.get(r.model);
        if (!arr) {
            arr = [];
            groups.set(r.model, arr);
        }
        arr.push(r);
    }
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3(), mat4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
    for (const [model, recs] of groups) {
        const probe = model.spawn();
        probe.root.updateMatrixWorld(true);
        const parts = [];
        probe.root.traverse((o) => { if (o.isMesh)
            parts.push(o); });
        const small = model === FERN_MODEL || model === FERN2_MODEL || model === MUSHROOM_MODEL;
        for (const part of parts) {
            const im = new THREE.InstancedMesh(part.geometry, part.material, recs.length);
            for (let i = 0; i < recs.length; i++) {
                const r = recs[i];
                pos.set(r.x, 0, r.z);
                quat.setFromAxisAngle(up, r.rot);
                scl.setScalar(r.s);
                mat4.compose(pos, quat, scl);
                mat4.multiply(part.matrixWorld);
                im.setMatrixAt(i, mat4);
            }
            im.instanceMatrix.needsUpdate = true;
            im.castShadow = !small;
            im.receiveShadow = true;
            im.frustumCulled = false;
            world.add(im);
        }
    }
    batchRecs.length = 0;
}
function addProp(model, x, z, s, rot = 0, parent) {
    if (!model)
        return null;
    if (FERN_KEEP < 1 && (model === FERN_MODEL || model === FERN2_MODEL || model === MUSHROOM_MODEL)) {
        const hx = x + OX, hz = z + OZ;
        if (treeHash(hx * 1.9 + 5.1, hz * 2.3 - 3.7) > FERN_KEEP)
            return null;
    }
    if (isBatchedModel(model)) {
        batchRecs.push({ model: model, x: x + OX, z: z + OZ, rot: rot, s: s });
        return { batched: true };
    }
    const m = model.spawn();
    m.root.position.set(x, 0, z);
    m.root.rotation.y = rot;
    m.root.scale.setScalar(s);
    (parent || root).add(m.root);
    return m;
}
function treeHash(a, b) {
    const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return v - Math.floor(v);
}
let worldData = null;
function houseRoofHalf(h) {
    // Half extents of the roof/footprint (x, z in house-local space) used to keep trees from clipping houses.
    if (h.kind === 'cabin')
        return [2.57 * CABIN_SCALE, 1.80 * CABIN_SCALE];
    if (h.kind === 'shed')
        return [3.22 * SHED_SCALE, 2.17 * SHED_SCALE];
    return [3.25, 3.25];
}
function treeClear(data, x, z, height, model) {
    // Reject tree positions whose canopy would overlap any house roof (or leave the playable bounds).
    if (!data)
        return true;
    if (Math.abs(x) > data.bounds.x - 0.6 || z > 5.2 || z < data.bounds.z + 0.6)
        return false;
    const rad = height * (model === TREE2_MODEL ? 0.42 : 0.35) + 0.2;
    for (const h of data.houses) {
        const hf = houseRoofHalf(h);
        const dx = x - h.hx, dz = z - h.hz, co = Math.cos(h.rot), si = Math.sin(h.rot);
        const lx = co * dx - si * dz, lz = si * dx + co * dz;
        if (Math.abs(lx) < hf[0] + rad && Math.abs(lz) < hf[1] + rad)
            return false;
    }
    return true;
}
function addTreeLike(model, x, z, height, rot = 0) {
    // tree.glb / tree2.glb are normalized to height 1.0 with trunk base at y=0.
    if (!model)
        return null;
    const wx = x + OX, wz = z + OZ;
    if (worldData && !treeClear(worldData, wx, wz, height, model))
        return null;
    if (isBatchedModel(model)) {
        batchRecs.push({ model: model, x: wx, z: wz, rot: rot, s: height });
        return { batched: true };
    }
    const t = model.spawn();
    t.root.position.set(x, 0, z);
    t.root.rotation.y = rot;
    t.root.scale.setScalar(height);
    root.add(t.root);
    return t;
}
function addTree(x, z, height, rot = 0) { return addTreeLike(TREE_MODEL, x, z, height, rot); }
function addTreeMix(x, z, height, rot = 0, seedX, seedZ) {
    // Mix the two tree variants (approx 38% tree2 from the vegetation pack).
    const use2 = !!TREE2_MODEL && treeHash(seedX === undefined ? x : seedX, seedZ === undefined ? z : seedZ) < 0.38;
    return addTreeLike(use2 ? TREE2_MODEL : TREE_MODEL, x, z, height, rot);
}
const leafM = new THREE.MeshStandardMaterial({ map: loader.load('assets/textures/leaf.png'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 });
leafM.map.encoding = THREE.sRGBEncoding;
function leaves(x, y, z, n, len) {
    for (let i = 0; i < n; i++) {
        const geo = new THREE.PlaneGeometry(len, len * 0.38, 16, 4), a = geo.attributes.position;
        for (let k = 0; k < a.count; k++) {
            const u = a.getX(k) / len + 0.5, v = a.getY(k);
            a.setXYZ(k, u * len, len * (0.55 * u - 0.6 * u * u) + Math.abs(v) * 0.35, v);
        }
        geo.computeVertexNormals();
        mesh(geo, leafM, x, y + (i % 3) * 0.2, z).rotation.y = i * 6.28 / n + i % 2 * 0.3;
    }
}
function porchHouse() {
    // Landmark cream house: the GLB model already has a veranda/porch; add a plant pot + warm lantern glow.
    house(7.2, -4, -Math.PI / 2, creamM);
    cyl(0.26, 0.2, 0.46, mat(0x2f3a2c), 4.2, 0.23, -1.9);
    leaves(4.2, 0.54, -1.9, 8, 0.9);
    addProp(FERN2_MODEL, 3.9, -1.2, 0.55, 0.9);
    addProp(MUSHROOM_MODEL, 4.55, -1.55, 1.0, 1.4);
    glow(0xffb45a, 4.0, 2.6, -4, 1.25, 9.5);
}
function shedHouse() {
    // Blue worn shed landmark (kind 'shed', 1.1x): lean-to bike shelter + Suzuki PV50 moped in front of the veranda.
    house(-1.6, -14, 0, wallM, 'shed');
    box(3.9, 0.06, 1.7, mat(0x8190ad, { metalness: 0.4 }), -1.2, 2.5, -11.1).rotation.x = 0.2;
    for (const x of [-3.15, 0.75])
        cyl(0.07, 0.07, 2.5, wood, x, 1.25, -10.2);
    addProp(SCOOTER_MODEL, -1.2, -11.25, 1.0, 0);
    cyl(0.3, 0.22, 0.45, dark, -3.75, 0.22, -10.0);
    leaves(-3.75, 0.8, -10.0, 8, 0.8);
    addProp(FERN_MODEL, -3.4, -9.45, 0.5, 0.4);
}
function garden() {
    // Modular wooden plank fence along the garden edge + real garden tree, ferns & mushrooms.
    addProp(FENCE_MODEL, -2.9, 0.95, 1.0, 0);
    addProp(FENCE_LONG_MODEL, -2.9, -1.36, 1.0, 0);
    addTree(-4, -0.8, 7.8, 0.8);
    addProp(FERN_MODEL, -3.75, 0.75, 0.6, 0.4);
    addProp(FERN2_MODEL, -3.45, -1.75, 0.8, 1.3);
    addProp(MUSHROOM_MODEL, -4.55, -0.15, 1.2, 0.7);
    addProp(MUSHROOM_MODEL, -4.3, 0.1, 0.85, 2.1);
}
function clothes() {
    // Old metal clothes line with hanging rags (normalized 1.9 m tall), rotated to run along X.
    addProp(CLOTHES_MODEL, 4.8, -14, 1.0, Math.PI / 2);
    addProp(FERN2_MODEL, 3.05, -12.85, 0.55, 0.5);
    addProp(FERN_MODEL, 6.35, -12.65, 0.45, 1.7);
}
// Spread yard fences, trees, ferns, mushrooms, extra clothes lines & parked mopeds across the whole
// village so the areas between houses don't look empty. Purely visual (no colliders), deterministic per
// level (hash-based, does not touch the shared layout RNG).
function decorateWorld(data) {
    const cs = data.cellSize || 10.5;
    const inLevel = (x, z) => Math.abs(x) < data.bounds.x - 1.2 && z < 5.2 && z > data.bounds.z + 1.5;
    for (const h of data.houses) {
        const rot = h.rot, co = Math.cos(rot), si = Math.sin(rot);
        const W = (lx, lz) => [h.hx + co * lx + si * lz, h.hz - si * lx + co * lz];
        const r1 = treeHash(h.hx + 3.1, h.hz - 1.7), r2 = treeHash(h.hx - 5.3, h.hz + 2.9);
        const r3 = treeHash(h.hx + 7.7, h.hz + 4.1), r4 = treeHash(h.hx * 0.7 + 1.1, h.hz * 1.3 - 3.3);
        const extra = h.kind === 'shed' ? 0.85 : 0; // the blue shed is wider than the other houses
        const side = r1 < 0.5 ? 1 : -1;
        // yard tree in the alley beside the house: small variants + clearance check so canopies never clip roofs
        if (r4 < 0.85 * TREE_KEEP) {
            const use2 = !!TREE2_MODEL && treeHash(h.hx + r3 * 5.1, h.hz - r3 * 3.3) < 0.38;
            const model = use2 ? TREE2_MODEL : TREE_MODEL;
            const th = use2 ? 3.5 + r2 * 0.4 : 4.0 + r2 * 0.5;
            const baseX = side * (cs * 0.5 + extra);
            const cands = [[baseX, -2.0 - r2 * 0.9], [baseX, 1.4 + r2 * 0.7], [baseX + side * 0.3, -2.6 - r2 * 0.5], [baseX - side * 0.3, -1.6 - r2 * 0.6]];
            for (const c of cands) {
                const tp = W(c[0], c[1]);
                if (!inLevel(tp[0], tp[1]))
                    continue;
                if (!addTreeLike(model, tp[0], tp[1], th, r1 * 6.3 + rot))
                    continue;
                addProp(r2 < 0.5 ? FERN_MODEL : FERN2_MODEL, tp[0] + 0.8 * (r3 - 0.3), tp[1] + 0.6, 0.5 + r2 * 0.45, r3 * 9);
                addProp(r2 < 0.5 ? FERN2_MODEL : FERN_MODEL, tp[0] - 0.65, tp[1] - 0.5, 0.45 + r1 * 0.4, r4 * 12);
                if (r3 > 0.42)
                    addProp(MUSHROOM_MODEL, tp[0] - 0.55, tp[1] + 0.45, 0.9 + r1 * 0.5, r2 * 8);
                if (r3 > 0.7)
                    addProp(MUSHROOM_MODEL, tp[0] - 0.3, tp[1] + 0.65, 0.7, r1 * 3);
                break;
            }
        }
        // plank fence run along the opposite side of the house (models run along local Z, ~2.3 m long), clear of the roof edge
        const fside = -side;
        const fx = fside * (3.55 + r3 * 0.25 + extra), fz = -0.6 + (r1 - 0.5) * 1.1;
        const fp = W(fx, fz);
        if (treeHash(h.hx + 8.3, h.hz - 5.9) < FENCE_KEEP && inLevel(fp[0], fp[1])) {
            addProp(FENCE_MODEL, fp[0], fp[1], 1.0, rot);
            if (r2 < (VERY_LOW ? 0.25 : LOW_POWER ? 0.4 : 0.55)) {
                const p2 = W(fx, fz + 2.3);
                if (inLevel(p2[0], p2[1]))
                    addProp(r4 < 0.5 && FENCE_LONG_MODEL ? FENCE_LONG_MODEL : FENCE_MODEL, p2[0], p2[1], 1.0, rot);
            }
            if (!LOW_POWER && r4 < 0.4) {
                const bp = W(-1.1 + r1 * 1.6, -3.55 - r2 * 0.35 - extra * 0.6);
                if (inLevel(bp[0], bp[1]))
                    addProp(r2 < 0.4 && FENCE_LONG_MODEL ? FENCE_LONG_MODEL : FENCE_MODEL, bp[0], bp[1], 1.0, rot + Math.PI / 2);
            }
        }
        // occasional extra yard props: old clothes line or another parked moped
        if (r1 > 0.74 && r3 > 0.32 && (!LOW_POWER || treeHash(h.hx - 3.7, h.hz + 6.1) < 0.45)) {
            const cp = W(side * (4.35 + r2 * 0.25 + extra), 0.55 + (r4 - 0.5) * 0.6);
            if (inLevel(cp[0], cp[1]))
                addProp(CLOTHES_MODEL, cp[0], cp[1], 1.0, rot);
            addProp(FERN2_MODEL, cp[0] + 1.1, cp[1] - 1.3, 0.5, r4 * 7);
        }
        else if (!LOW_POWER && r1 < 0.14 && r4 < 0.8) {
            const sp = W(fside * (3.55 + r2 * 0.15 + extra), 2.0 + r3 * 0.5);
            if (inLevel(sp[0], sp[1]))
                addProp(SCOOTER_MODEL, sp[0], sp[1], 1.0, rot + Math.PI / 2);
        }
    }
    // Alley dressing: ferns & mushrooms along the narrow lanes between house rows/columns.
    data.cells.forEach((cell, ci) => {
        const cx = cell[0], cz = cell[1];
        const r = treeHash(cx * 0.37 + 2.3, cz * 0.71 - 4.9);
        // lane between this column and the next one (x = cx + cs/2)
        let px = cx + cs * 0.5 + (r - 0.5) * 0.5, pz = cz + (r * 4 - 2) * 1.25 + 0.9;
        if (inLevel(px, pz)) {
            addProp(r < 0.5 ? FERN_MODEL : FERN2_MODEL, px, pz, 0.45 + r * 0.35, r * 17);
            if (r > 0.45)
                addProp(MUSHROOM_MODEL, px + 0.25, pz - 0.45, 0.85, r * 9);
        }
        // lane behind the row (z = cz - cs/2)
        const r2 = treeHash(cx * 0.53 - 4.1, cz * 0.29 + 7.7);
        px = cx + (r2 - 0.5) * 4.4;
        pz = cz - cs * 0.5 + (r2 - 0.5) * 0.7;
        if (inLevel(px, pz)) {
            addProp(r2 < 0.4 ? FERN_MODEL : FERN2_MODEL, px, pz, 0.4 + r2 * 0.4, r2 * 13);
            if (r2 > 0.55)
                addProp(MUSHROOM_MODEL, px - 0.3, pz + 0.2, 0.8, r2 * 5);
        }
        // lane in front of the first row (between the landmarks and the grid)
        if (Math.floor(ci / data.cols) === 0) {
            const r3 = treeHash(cx * 0.91 + 8.3, cz * 0.43 - 2.7);
            if (r3 < 0.62) {
                px = cx + (r3 - 0.5) * 5.2;
                pz = cz + cs * 0.5 + (r3 - 0.5) * 0.6;
                if (inLevel(px, pz)) {
                    addProp(r3 < 0.3 ? FERN_MODEL : FERN2_MODEL, px, pz, 0.42 + r3 * 0.35, r3 * 19);
                    if (r3 > 0.4)
                        addProp(MUSHROOM_MODEL, px + 0.3, pz - 0.2, 0.8, r3 * 6);
                }
            }
        }
    });
}
function place(fn, ox, oz) {
    const g = new THREE.Group();
    g.position.set(ox, 0, oz);
    world.add(g);
    root = g;
    OX = ox;
    OZ = oz;
    fn();
    root = world;
    OX = OZ = 0;
}
const moon = new THREE.Mesh(new THREE.SphereGeometry(1.5, 32, 24), new THREE.MeshBasicMaterial({ fog: false, map: tex('moon'), color: 0xffa184 }));
moon.scale.setScalar(1.4);
scene.add(moon);
const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloBloodTex, color: 0xff8a5c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
moonHalo.scale.set(18, 18, 1);
scene.add(moonHalo);
let PIG_MODEL = null, VILLAGER_MODEL = null, HOUSE_MODEL = null, TREE_MODEL = null;
let CABIN_MODEL = null, SHED_MODEL = null, SCOOTER_MODEL = null, CLOTHES_MODEL = null;
let FENCE_MODEL = null, FENCE_LONG_MODEL = null, TREE2_MODEL = null, FERN_MODEL = null, FERN2_MODEL = null, MUSHROOM_MODEL = null;
let WALL_MODEL = null, WALL_PILLAR_MODEL = null;
const PIG_SCALE = 1.3, VILLAGER_SCALE = 1.8, HOUSE_SCALE = 6.5;
const CABIN_SCALE = 1.1, SHED_SCALE = 1.1, WALL_SCALE = 0.85;
// house.glb lower body (walls + veranda) center inside the model bbox: x +0.076, glTF z -0.0175.
const HOUSE_OFF_X = -0.076 * HOUSE_SCALE, HOUSE_OFF_Z = 0.0175 * HOUSE_SCALE;
function makeCharRig(tpl, scale) {
    const inst = tpl.spawn();
    inst.root.rotation.y = Math.PI; // GLB models face +Z; game characters face local -Z
    inst.root.scale.setScalar(scale);
    inst.root.position.y = -tpl.bounds.min[1] * scale; // feet on the ground (y=0)
    const root = new THREE.Group();
    root.add(inst.root);
    return { root, inst, play: inst.play, update: inst.update };
}
const pig = new THREE.Group();
scene.add(pig);
let pigRig = null;
function guard(path, shirt) {
    void shirt;
    const g = new THREE.Group();
    world.add(g);
    g.position.set(path[0][0], 0, path[0][1]);
    const rig = makeCharRig(VILLAGER_MODEL, VILLAGER_SCALE);
    applyShirtLook(rig, myLook.shirt);
    g.add(rig.root);
    rig.play('Idle', 0);
    // the model already holds a flashlight in its right hand (local +X after the facing flip)
    ball(0.055, mat(0xffe2a0, { emissive: 0xffd27a, emissiveIntensity: 1.2 }), 0.335, 0.79, -0.16, g);
    const spot = new THREE.SpotLight(0xffe2a0, 2, 10, 0.5, 0.5);
    spot.position.set(0.33, 0.86, -0.2);
    spot.target.position.set(0.33, 0, -4);
    if (guards.length < 3)
        g.add(spot, spot.target);
    const cone = new THREE.Mesh(new THREE.CircleGeometry(DIFF[save.diff].range, 24, Math.PI / 2 - 0.55, 1.1), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.12, depthWrite: false }));
    cone.rotation.x = -Math.PI / 2;
    cone.position.y = 0.03;
    g.add(cone);
    return { g, rig, cone, path, i: 1, wait: 3, anim: 'Idle', alert: 0 };
}
let guards = [];
const LEVELS = BABI_WORLD.LEVELS;
const DIFF = [{ name: 'Mudah', rate: 0.55, speed: 1.26, range: 5 }, { name: 'Normal', rate: 0.85, speed: 1.62, range: 6 }, { name: 'Sulit', rate: 1.35, speed: 2.1, range: 7 }]; // villager guard speed x1.2
const KEY = 'babi-ngepet-v1';
const save = { unlocked: 0, diff: 1, best: {} };
try {
    Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}'));
}
catch { }
const persist = () => { try {
    localStorage.setItem(KEY, JSON.stringify(save));
}
catch { } };
const LOOK_KEY = 'babi-look';
// Linear albedo factor of the pale neutral BoarFur texture (calibrated from the painted atlas).
const FUR_REF = [0.4415, 0.3893, 0.3218];
function srgbLin(c) { c = c / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function linSrgb(v) { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); }
function rgbHex(r, g, b) { return ((Math.max(0, Math.min(255, r)) & 255) << 16) | ((Math.max(0, Math.min(255, g)) & 255) << 8) | (Math.max(0, Math.min(255, b)) & 255); }
function hexRgb(hex) { return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]; }
function hexCss(hex) { return '#' + (hex & 0xffffff).toString(16).padStart(6, '0'); }
// player picks the visible fur colour; the engine multiplies the pale fur texture by a material tint.
function pigTintFor(finalHex) {
    const [r, g, b] = hexRgb(finalHex);
    return rgbHex(linSrgb(srgbLin(r) / FUR_REF[0]), linSrgb(srgbLin(g) / FUR_REF[1]), linSrgb(srgbLin(b) / FUR_REF[2]));
}
function pigSwatchFor(tintHex) {
    const [r, g, b] = hexRgb(tintHex);
    return rgbHex(linSrgb(srgbLin(r) * FUR_REF[0]), linSrgb(srgbLin(g) * FUR_REF[1]), linSrgb(srgbLin(b) * FUR_REF[2]));
}
const PIG_COLORS = [
    { id: 'hutan', name: 'Babi Hutan', final: 0x403228, tint: 0x605149 },
    { id: 'hitam', name: 'Hitam Legam', final: 0x222023, tint: 0x353641 },
    { id: 'coklat', name: 'Coklat Tanah', final: 0x6c4c30, tint: 0x9e7755 },
    { id: 'merah', name: 'Merah Bara', final: 0x843626, tint: 0xbf5745 },
    { id: 'kelabu', name: 'Kelabu Batu', final: 0x6a6864, tint: 0x9ba1a9 },
    { id: 'emas', name: 'Emas Tua', final: 0xac8640, tint: 0xf8cd6f },
    { id: 'putih', name: 'Putih Tulang', final: 0xd6ccbc, tint: 0xffffff },
    { id: 'hijau', name: 'Hijau Lumut', final: 0x425e3a, tint: 0x629265 },
    { id: 'ungu', name: 'Ungu Mistis', final: 0x60407a, tint: 0x8d66cc },
    { id: 'biru', name: 'Biru Malam', final: 0x344c7c, tint: 0x4f77cf }
].map(c => ({ ...c, tint: c.tint }));
const SHIRT_COLORS = [
    { id: 'putih', name: 'Putih', final: 0xf0eee8, tint: 0xf0eee8 },
    { id: 'hitam', name: 'Hitam', final: 0x23262e, tint: 0x23262e },
    { id: 'biru', name: 'Biru', final: 0x3b6fd4, tint: 0x3b6fd4 },
    { id: 'merah', name: 'Merah', final: 0xd23b3b, tint: 0xd23b3b },
    { id: 'hijau', name: 'Hijau', final: 0x3f9d5a, tint: 0x3f9d5a },
    { id: 'kuning', name: 'Kuning', final: 0xe8c23a, tint: 0xe8c23a },
    { id: 'oranye', name: 'Oranye', final: 0xe07a2f, tint: 0xe07a2f },
    { id: 'ungu', name: 'Ungu', final: 0x8b57d6, tint: 0x8b57d6 },
    { id: 'pink', name: 'Pink', final: 0xe06a9a, tint: 0xe06a9a },
    { id: 'toska', name: 'Toska', final: 0x2fb3b0, tint: 0x2fb3b0 },
    { id: 'coklat', name: 'Coklat', final: 0x7a5238, tint: 0x7a5238 },
    { id: 'abu', name: 'Abu', final: 0x8c93a3, tint: 0x8c93a3 }
];
const myLook = { pig: PIG_COLORS[0].tint, shirt: SHIRT_COLORS[0].final };
try {
    const s = JSON.parse(localStorage.getItem(LOOK_KEY) || '{}');
    if (s && typeof s.pig === 'number' && isFinite(s.pig))
        myLook.pig = Math.max(0, Math.min(0xffffff, Math.floor(s.pig)));
    if (s && typeof s.shirt === 'number' && isFinite(s.shirt))
        myLook.shirt = Math.max(0, Math.min(0xffffff, Math.floor(s.shirt)));
}
catch (_) { }
function persistLook() { try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(myLook));
}
catch (_) { } }
function pigFurMaterial(inst) {
    if (!inst)
        return null;
    if (inst.mat) {
        const m = inst.mat('BoarFur');
        if (m)
            return m;
    }
    const ms = inst.materials || [];
    for (const m of ms)
        if (/^BoarFur/i.test(m.name || ''))
            return m;
    return null;
}
function shirtMaterial(inst) {
    if (!inst)
        return null;
    if (inst.mat) {
        const m = inst.mat('Shirt');
        if (m)
            return m;
    }
    const ms = inst.materials || [];
    for (const m of ms)
        if (/^Shirt/i.test(m.name || ''))
            return m;
    return null;
}
function applyPigLook(hex = myLook.pig) {
    const m = pigRig ? pigFurMaterial(pigRig.inst) : null;
    if (m)
        m.color.setHex(hex & 0xffffff);
}
function applyShirtLook(rig, hex = myLook.shirt) {
    const m = rig ? shirtMaterial(rig.inst) : null;
    if (m)
        m.color.setHex(hex & 0xffffff);
}
function applyLookToWorld() {
    applyPigLook(myLook.pig);
    for (const g of guards)
        applyShirtLook(g.rig, myLook.shirt);
}
let level = 0, peak = 0, bounds = { x: 21, z: -52 };
// ---- loading / preparing overlay: masks map build + shader warm-up so round starts don't stutter ----
const loadingEl = document.createElement('div');
loadingEl.id = 'loading';
loadingEl.innerHTML = '<div class="ldbox"><div class="ldspin"></div><div id="ldtitle">Memuat…</div><div id="ldbar"><i id="ldfill"></i></div><div id="ldsub"></div></div>';
document.body.appendChild(loadingEl);
const ldTitleEl = document.getElementById('ldtitle'), ldFillEl = document.getElementById('ldfill'), ldSubEl = document.getElementById('ldsub');
const plockHint = document.createElement('div');
plockHint.id = 'plockhint';
plockHint.textContent = '🖱 Klik layar untuk mengunci kursor (mouse)';
document.body.appendChild(plockHint);
let plockHintShown = null;
function updatePointerLockPrompt() {
    const want = typeof pointerLockSupported === 'function' && pointerLockSupported() && !isPointerLocked()
        && (state === 'play' || state === 'mp' || state === 'mpwait') && !document.hidden && !chatEl.classList.contains('open');
    if (want !== plockHintShown) {
        plockHintShown = want;
        plockHint.classList.toggle('show', want);
    }
}
let prepSeq = 0, prepPending = false, shadowReset = true, shadowAcc = 0;
function showLoading(title, sub = '', pct = 0) {
    loadingEl.classList.add('show');
    ldTitleEl.textContent = title;
    ldSubEl.textContent = sub;
    ldFillEl.style.width = Math.round(Math.max(0, Math.min(100, pct))) + '%';
}
function hideLoading() { loadingEl.classList.remove('show'); }
function prepYield(ms = 0) {
    if (document.hidden)
        return Promise.resolve(); // hidden/background tabs: skip the paint wait
    return new Promise((res) => setTimeout(res, ms));
}
// Compile all material programs + upload textures/draw once behind the overlay so the first visible frame is smooth.
function warmUpScene() {
    const focus = mode === 'multi' && mpFocus ? mpFocus : pig;
    const tx = focus.position.x, tz = focus.position.z, flat = Math.cos(camPitch), rise = Math.sin(camPitch);
    const ox = Math.sin(camYaw) * flat, oz = Math.cos(camYaw) * flat;
    cam.position.set(tx + ox * camDist, Math.max(0.5, 1.3 + rise * camDist), tz + oz * camDist);
    cam.lookAt(tx, 1.3, tz);
    try {
        R.compile(scene, cam);
    }
    catch (_) { }
    if (R.shadowMap.enabled)
        R.shadowMap.needsUpdate = true;
    R.render(scene, cam);
}
// Mobile/low-power vegetation density: fewer trees, fences and small plants to keep triangle counts down.
const TREE_KEEP = VERY_LOW ? 0.35 : LOW_POWER ? 0.58 : 1;
const FENCE_KEEP = VERY_LOW ? 0.45 : LOW_POWER ? 0.7 : 1;
const FERN_KEEP = VERY_LOW ? 0.45 : LOW_POWER ? 0.68 : 1;
const BOUNDARY_TREE_KEEP = VERY_LOW ? 0.45 : LOW_POWER ? 0.62 : 1;
const LEAF_TREE_KEEP = VERY_LOW ? 0.4 : LOW_POWER ? 0.6 : 1;
// Grass visuals are built once and shared across rounds (no texture reload / geometry re-upload each start).
let grassTexCache = null, grassGeoCache = null, grassMatCache = null;
function getGrassVisuals() {
    if (!grassTexCache) {
        grassTexCache = loader.load('assets/textures/grass_tuft.webp');
        grassTexCache.encoding = THREE.sRGBEncoding;
        grassTexCache.anisotropy = LOW_POWER ? 1 : Math.min(4, R.capabilities.getMaxAnisotropy());
    }
    if (!grassGeoCache) {
        const gPos = [], gUv = [], gNrm = [], gIdx = [];
        const addGrassQuad = (ang) => {
            const c = Math.cos(ang), sn = Math.sin(ang), base = gPos.length / 3;
            for (const corner of [[-0.5, 0, 0, 0], [0.5, 0, 1, 0], [0.5, 1, 1, 1], [-0.5, 1, 0, 1]]) {
                gPos.push(corner[0] * c, corner[1], corner[0] * sn);
                gUv.push(corner[2], corner[3]);
                gNrm.push(0, 1, 0); // up-facing normals so the cards catch the same night light as the ground
            }
            gIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };
        addGrassQuad(0);
        addGrassQuad(Math.PI / 2);
        grassGeoCache = new THREE.BufferGeometry();
        grassGeoCache.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
        grassGeoCache.setAttribute('uv', new THREE.Float32BufferAttribute(gUv, 2));
        grassGeoCache.setAttribute('normal', new THREE.Float32BufferAttribute(gNrm, 3));
        grassGeoCache.setIndex(gIdx);
        grassGeoCache.userData.shared = true; // keep across world rebuilds (build() disposes non-shared geometries)
    }
    if (!grassMatCache)
        grassMatCache = new THREE.MeshLambertMaterial({ map: grassTexCache, alphaTest: 0.42, side: THREE.DoubleSide });
    return { geo: grassGeoCache, mat: grassMatCache };
}
function build(index, npcs = true, seed) {
    // No seed -> fresh random map (single-player start); MP rounds pass the server's seed so all clients match.
    const data = BABI_WORLD.generate(index, seed);
    worldData = data;
    world.traverse((o) => { if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared))
        o.geometry.dispose(); });
    world.clear();
    solids.length = houses.length = 0;
    guards = [];
    root = world;
    flickerLights.length = 0;
    batchRecs.length = 0;
    bounds = { x: data.bounds.x, z: data.bounds.z };
    for (const f of data.features) {
        if (f.t === 'porchHouse')
            place(porchHouse, f.ox, f.oz);
        else if (f.t === 'shedHouse')
            place(shedHouse, f.ox, f.oz);
        else if (f.t === 'garden')
            place(garden, f.ox, f.oz);
        else if (f.t === 'clothes') {
            if (!LOW_POWER || treeHash(f.ox * 1.1 + 4.4, f.oz * 0.7 - 2.2) < (VERY_LOW ? 0.35 : 0.7))
                place(clothes, f.ox, f.oz);
        }
        else if (f.t === 'house')
            place(() => house(f.x, f.z, f.rot, f.mat === 'cream' ? creamM : wallM, f.kind || 'house'), f.ox, f.oz);
        else if (f.t === 'leaves') {
            // house-side tree: try a few nearby spots so its canopy never clips into a house roof
            const use2 = !!TREE2_MODEL && treeHash(f.ox * 0.7 + 1.3, f.oz * 1.1 - 2.7) < 0.38;
            const model = use2 ? TREE2_MODEL : TREE_MODEL;
            const th = use2 ? 3.8 + f.len * 0.4 : 4.3 + f.len * 0.55;
            const offs = [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [1.6, 1.6], [-1.6, -1.6]];
            let placed = false;
            if (LEAF_TREE_KEEP >= 1 || treeHash(f.ox * 1.7 - 3.1, f.oz * 1.3 + 5.7) < LEAF_TREE_KEEP) {
                for (const o of offs) {
                    if (addTreeLike(model, f.ox + o[0], f.oz + o[1], th, f.ox * 0.31 + f.oz * 0.17)) {
                        placed = true;
                        break;
                    }
                }
            }
            const h1 = treeHash(f.ox * 0.9 + 5.3, f.oz * 1.1 - 2.1);
            addProp(h1 < 0.5 ? FERN_MODEL : FERN2_MODEL, f.ox + 0.9 + h1 * 1.2, f.oz + 0.7 - h1, 0.5 + h1 * 0.5, h1 * 11);
            if (h1 > 0.55)
                addProp(MUSHROOM_MODEL, f.ox - 0.85, f.oz + 0.85, 0.9 + h1, h1 * 7);
            if (!placed)
                addProp(FERN_MODEL, f.ox - 1.0, f.oz - 0.6, 0.55, h1 * 5);
        }
    }
    // Concrete compound walls (perimeter + backyard walls); colliders come from the shared layout.
    for (const w of data.walls || [])
        addProp(w.pillar ? WALL_PILLAR_MODEL : WALL_MODEL, w.x, w.z, WALL_SCALE, w.rot || 0);
    // Boundary trees use the real tree GLBs (height varies deterministically with b.len), with scattered ferns.
    for (const b of data.boundary) {
        if (BOUNDARY_TREE_KEEP >= 1 || treeHash(b.x * 1.3 + 2.7, b.z * 0.9 - 1.1) < BOUNDARY_TREE_KEEP) {
            addTreeMix(b.x, b.z, 5.8 + (b.len - 2.5) * 2.2, b.x * 0.37 + b.z * 0.91);
        }
        const hb = treeHash(b.x * 0.7 + 3.1, b.z * 1.3 - 1.7);
        if (hb < 0.45)
            addProp(hb < 0.24 ? FERN_MODEL : FERN2_MODEL, b.x + (hb < 0.12 ? 1.3 : -1.2), b.z + 0.8, 0.5 + hb * 0.7, hb * 20);
        if (hb > 0.3 && hb < 0.4)
            addProp(MUSHROOM_MODEL, b.x + 0.8, b.z - 0.6, 1.1, hb * 9);
    }
    decorateWorld(data);
    flushBatches();
    // Grass tufts: cached sprite/geometry/material shared across rounds on crossed alpha-tested cards,
    // ONE InstancedMesh (4 tris/tuft, 1 draw call, no shadow pass). Thinned on mobile/low-end tiers.
    const gv = getGrassVisuals();
    const grassSkip = VERY_LOW ? 5 : LOW_POWER ? 3 : 1;
    const grassPts = data.grass.filter((g, gi) => gi % grassSkip === 0 && !data.solids.some((sd) => Math.abs(g.x - sd.x) < sd.w / 2 + 0.12 && Math.abs(g.z - sd.z) < sd.d / 2 + 0.12));
    const grassIm = new THREE.InstancedMesh(gv.geo, gv.mat, grassPts.length), go = new THREE.Object3D(), gcol = new THREE.Color();
    grassPts.forEach((g, i) => {
        const gh = treeHash(g.x * 1.7 + 0.3, g.z * 2.3 - 1.1), gh2 = treeHash(g.z * 1.3 - 0.7, g.x * 0.9 + 2.1);
        const gw = 0.54 + gh * 0.62, ghh = gw * (0.72 + gh2 * 0.48);
        go.position.set(g.x, -0.01, g.z);
        go.rotation.set(0, gh2 * 6.283, 0);
        go.scale.set(gw, ghh, gw);
        go.updateMatrix();
        grassIm.setMatrixAt(i, go.matrix);
        grassIm.setColorAt(i, gcol.setHSL(0.25 + gh2 * 0.05, 0.12 + gh * 0.16, 0.74 + gh * 0.26));
    });
    grassIm.instanceMatrix.needsUpdate = true;
    if (grassIm.instanceColor)
        grassIm.instanceColor.needsUpdate = true;
    grassIm.name = 'grass';
    grassIm.receiveShadow = false;
    grassIm.frustumCulled = false;
    world.add(grassIm);
    // Ground mist + ghostly fireflies (cheap sprites / one Points draw call)
    mistSprites = [];
    const mb = data.bounds;
    const mistN = LOW_POWER ? 10 : 18;
    for (let i = 0; i < mistN; i++) {
        const h1 = treeHash(i * 3.7 + 1.1, 7.3), h2 = treeHash(i * 1.9 - 4.2, 2.7), h3 = treeHash(i * 5.1 + 2.2, 9.1);
        const x = (h1 * 2 - 1) * (mb.x - 1.5), z = mb.z + 2.5 + h2 * (3.5 - (mb.z + 2.5));
        const sm = new THREE.SpriteMaterial({ map: mistTex, color: 0x8ea2b8, transparent: true, opacity: 0.05 + h3 * 0.045, depthWrite: false, fog: false });
        const sp = new THREE.Sprite(sm), sc = 11 + h2 * 7;
        sp.scale.set(sc, sc * 0.42, 1);
        sp.position.set(x, 0.55 + h3 * 0.5, z);
        sp.userData = { bx: x, bz: z, ph: h3 * 6.28, amp: 1.8 + h1 * 1.5 };
        world.add(sp);
        mistSprites.push(sp);
    }
    const ffN = LOW_POWER ? 22 : 46;
    fireflyBase = new Float32Array(ffN * 3);
    fireflyPhase = new Float32Array(ffN);
    for (let i = 0; i < ffN; i++) {
        const h1 = treeHash(i * 2.71 + 4.4, 1.9), h2 = treeHash(i * 4.13 - 1.2, 6.1), h3 = treeHash(i * 1.37 + 9.9, 3.3);
        fireflyBase[i * 3] = (h1 * 2 - 1) * (mb.x - 2);
        fireflyBase[i * 3 + 1] = 0.45 + h3 * 1.8;
        fireflyBase[i * 3 + 2] = mb.z + 2.5 + h2 * (3.5 - (mb.z + 2.5));
        fireflyPhase[i] = h3 * 6.28 + i;
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(fireflyBase.slice(), 3));
    fireflyPoints = new THREE.Points(ffGeo, new THREE.PointsMaterial({ map: dotTex, color: 0xd8ff9c, size: 0.42, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false }));
    fireflyPoints.frustumCulled = false;
    world.add(fireflyPoints);
    shadowReset = true;
    shadowAcc = 0;
    for (const s of data.solids)
        solids.push({ x: s.x, z: s.z, w: s.w, d: s.d });
    for (const h of data.houses) {
        const mark = mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffd04a }), h.x, h.markY, h.z);
        mark.rotation.x = Math.PI / 2;
        houses.push({ x: h.x, z: h.z, mark, done: false });
    }
    if (!npcs)
        return;
    const shirts = [0xd8d8d8, 0x46607a, 0x7a4a46, 0x4f6b45];
    guards.push(guard([[2.2, -8.5], [-2.2, -8.5]], shirts[0]));
    for (let i = 1; i < data.guards; i++) {
        const [x, z] = data.cells[(i - 1) % data.cells.length], gs = (data.cellSize || 10.5) * 0.45, pts = [[x - gs, z + gs], [x + gs, z + gs], [x + gs, z - gs], [x - gs, z - gs]], s = i % 4;
        guards.push(guard([...pts.slice(s), ...pts.slice(0, s)], shirts[i % 4]));
    }
}
const $ = (id) => document.getElementById(id);
const keys = {}, joy = { x: 0, y: 0 };
let run = false, act = false, state = 'menu', time = 0, got = 0, alarm = 0, prog = 0, walk = 0;
// Pig sprint stamina: 5 seconds of running; when empty it locks sprint until fully recovered (10 seconds).
const STAMINA_SPRINT_SEC = 5, STAMINA_RECOVER_SEC = 10;
let pigStamina = 1, pigSprintLock = false, runBtnLocked = false, staminaHudPct = -1, staminaHudCls = '';
const staminaEl = document.getElementById('stamina'), staminaFillEl = document.getElementById('staminafill');
// Sprint button on mobile toggles instead of holding; visual state is mirrored on the Lari button.
function setRun(v) {
    run = v;
    const rb = document.getElementById('run');
    if (rb) {
        const live = v && !runBtnLocked;
        rb.classList.toggle('on', live);
        rb.setAttribute('aria-pressed', live ? 'true' : 'false');
        rb.classList.toggle('cool', v && runBtnLocked);
    }
}
function setRunLocked(locked) { if (runBtnLocked === locked)
    return; runBtnLocked = locked; setRun(run); }
function paintStaminaHud(visible, val, locked) {
    if (!staminaEl || !staminaFillEl)
        return;
    const on = !!visible;
    if (staminaEl.classList.contains('show') !== on)
        staminaEl.classList.toggle('show', on);
    if (!on)
        return;
    const pct = Math.round(Math.max(0, Math.min(1, val)) * 1000) / 10;
    if (pct !== staminaHudPct) {
        staminaHudPct = pct;
        staminaFillEl.style.width = pct + '%';
    }
    const low = locked || val <= 0.25;
    const cls = locked ? 'low empty' : low ? 'low' : '';
    if (cls !== staminaHudCls) {
        staminaHudCls = cls;
        staminaEl.classList.toggle('low', low);
        staminaEl.classList.toggle('empty', locked);
    }
}
addEventListener('keydown', e => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
        if (e.code === 'Escape') {
            t.blur();
            setChatOpen(false);
        }
        return;
    }
    if (!IS_COARSE && e.code === 'KeyT' && !e.repeat && mp && (state === 'mp' || state === 'mpwait' || state === 'end')) {
        e.preventDefault();
        setChatOpen(true);
        return;
    }
    if (!IS_COARSE && e.code === 'KeyV' && !e.repeat)
        pushToTalkDown();
    if (e.code === 'KeyF' && !e.repeat)
        tryDash();
    keys[e.code] = true;
    if (e.code === 'Escape') {
        if (state === 'mp' || state === 'mpwait') {
            if (chatEl.classList.contains('open'))
                setChatOpen(false);
            else if (isPointerLocked())
                exitPointerLock();
            else
                leaveMP();
        }
        else
            pause();
    }
    if (e.code.startsWith('Arrow') || e.code === 'Space')
        e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyV')
    pushToTalkUp(); });
addEventListener('blur', () => { for (const k in keys)
    keys[k] = false; setRun(false); act = false; pushToTalkUp(); });
// ---- multi-touch controls: one finger holding the stick must not block Run/Aksi/Dash. ----
// Synthetic `click` is unreliable for a second finger while the joystick is held, so Run toggles on
// pointerdown; all hold controls track released pointerIds on window and treat pointer capture as optional.
const actPointers = new Set();
let joyPid = null;
const pad = $('joy'), knob = $('knob');
function clearHoldControls() {
    actPointers.clear();
    act = false;
    joyPid = null;
    joy.x = joy.y = 0;
    knob.style.transform = '';
}
function endHoldPointer(e) {
    if (actPointers.delete(e.pointerId) && actPointers.size === 0)
        act = false;
    if (e.pointerId === joyPid) {
        joyPid = null;
        joy.x = joy.y = 0;
        knob.style.transform = '';
    }
}
addEventListener('pointerup', endHoldPointer, true);
addEventListener('pointercancel', endHoldPointer, true);
addEventListener('blur', clearHoldControls);
document.addEventListener('visibilitychange', () => { if (document.hidden)
    clearHoldControls(); });
// Aksi (Ngepet / Rawat / Garam): hold with any finger, independent of the joystick pointer.
const actBtn = $('act');
actBtn.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0)
        return;
    e.preventDefault();
    actPointers.add(e.pointerId);
    act = true;
    try {
        actBtn.setPointerCapture(e.pointerId);
    }
    catch (_) { }
});
actBtn.addEventListener('contextmenu', e => e.preventDefault());
// Lari: toggle on pointerdown so a second finger works while the stick finger is still down.
const runBtn = $('run');
let runDownAt = 0;
runBtn.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0)
        return;
    e.preventDefault();
    runDownAt = performance.now();
    setRun(!run);
    try {
        runBtn.blur();
    }
    catch (_) { }
});
runBtn.addEventListener('click', (e) => {
    e.preventDefault();
    if (performance.now() - runDownAt < 700)
        return; // already toggled on pointerdown
    setRun(!run); // keyboard activation (Enter/Space on focused button)
});
runBtn.addEventListener('contextmenu', e => e.preventDefault());
// Joystick: follow a single tracked pointerId on window (no reliance on pointer capture or pad-local moves).
function joyMove(e) {
    if (e.pointerId !== joyPid)
        return;
    const r = pad.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    const l = Math.max(1, Math.hypot(x, y));
    joy.x = x / l;
    joy.y = y / l;
    knob.style.transform = `translate(${joy.x * 55}%,${joy.y * 55}%)`;
}
pad.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0)
        return;
    if (joyPid !== null)
        return; // one steering finger at a time; other fingers stay free for buttons
    e.preventDefault();
    joyPid = e.pointerId;
    try {
        pad.setPointerCapture(e.pointerId);
    }
    catch (_) { }
    joyMove(e);
});
addEventListener('pointermove', (e) => { if (e.pointerId === joyPid)
    joyMove(e); }, { passive: true });
const panel = document.createElement('div');
panel.id = 'panel';
$('go').before(panel);
function el(tag, cls, text = '', parent = panel) { const e = document.createElement(tag); e.className = cls; e.textContent = text; parent.appendChild(e); return e; }
function button(label, fn, cls = '', parent = panel) { const b = el('button', 'btn ' + cls, label, parent); b.onclick = fn; return b; }
// ---- total online players count: HTTP /online poll + live WS 'online' broadcasts ----
let onlineCount = null, onlineReqId = 0;
function onlineServerUrl() {
    try {
        const u = new URL(mpUrlValue());
        u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
        u.pathname = u.pathname.replace(/\/ws\/?$/, '') + '/online';
        u.search = '';
        u.hash = '';
        return u.toString();
    }
    catch (_) {
        return '';
    }
}
function renderOnline() {
    const el = document.getElementById('online');
    if (!el)
        return;
    const known = onlineCount != null;
    el.style.display = (state === 'menu' && known) ? '' : 'none';
    el.classList.toggle('off', !known);
    if (known)
        el.innerHTML = '<i class="dot"></i>' + `${onlineCount} pemain online`;
}
function setOnlineCount(n) {
    if (typeof n === 'number' && isFinite(n) && n >= 0) {
        onlineCount = Math.floor(n);
        renderOnline();
    }
}
function refreshOnline() {
    const url = onlineServerUrl();
    if (!url) {
        renderOnline();
        return;
    }
    const req = ++onlineReqId;
    fetch(url, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then((j) => {
        if (req === onlineReqId && j && typeof j.online === 'number' && isFinite(j.online))
            setOnlineCount(j.online);
    }).catch(() => { });
}
setInterval(() => { if (state === 'menu' && !document.hidden)
    refreshOnline(); }, 8000);
function openScreen(name, title, text, go = '') {
    $('menu').hidden = false;
    $('menu').className = name;
    document.body.classList.add('inmenu');
    renderOnline();
    refreshOnline();
    $('title').textContent = title;
    $('text').textContent = text;
    $('go').textContent = go;
    $('go').hidden = !go;
    panel.textContent = '';
}
const total = () => LEVELS.reduce((n, _, i) => { var _a; return n + (((_a = save.best[`${save.diff}-${i}`]) === null || _a === void 0 ? void 0 : _a.stars) || 0); }, 0);
function home() {
    state = 'menu';
    mode = 'single';
    level = Math.min(level, save.unlocked);
    mpClearUI();
    openScreen('home', 'Babi Ngepet', `★ ${total()} / ${LEVELS.length * 3}   ${DIFF[save.diff].name}`, `▶ Main level ${level + 1}`);
    applyLookToWorld();
    button('Multiplayer (4 pemain)', () => mpMenu(), 'on');
    button('Pilih level', levels);
    button('Kustomisasi', customize);
    button('Pengaturan', settings);
    button('Cara main', help);
}
function levels() {
    openScreen('levels', 'Pilih level', `★ ${total()} / ${LEVELS.length * 3}, tingkat ${DIFF[save.diff].name}`);
    const grid = el('div', 'grid');
    LEVELS.forEach((l, i) => {
        const locked = i > save.unlocked, b = save.best[`${save.diff}-${i}`];
        const card = button('', () => start(i), 'card', grid);
        card.disabled = locked;
        el('b', '', locked ? '🔒' : String(i + 1), card);
        el('span', '', l.name, card);
        el('i', '', '★'.repeat((b === null || b === void 0 ? void 0 : b.stars) || 0) + '☆'.repeat(3 - ((b === null || b === void 0 ? void 0 : b.stars) || 0)), card);
    });
    button('Kembali', home);
}
function setQuality(q) {
    if (q === QUALITY)
        return;
    try {
        localStorage.setItem('babi-quality', q);
        localStorage.removeItem('babi-lowfx');
    }
    catch (_) { }
    try {
        if (QS_PARAMS && QS_PARAMS.has('lowfx')) {
            const u = new URL(location.href);
            u.searchParams.delete('lowfx');
            history.replaceState(null, '', u.toString());
        }
    }
    catch (_) { }
    location.reload(); // antialias/shadows/vegetation density are applied on boot
}
function settings() {
    openScreen('sub', 'Pengaturan', 'Tingkat kesulitan & kualitas grafis');
    const row = el('div', 'row');
    DIFF.forEach((d, i) => button(d.name, () => { save.diff = i; persist(); start(level, false); settings(); }, i === save.diff ? 'on' : '', row));
    const qLabel = el('p', 'mpstatus', 'Kualitas grafis (ganti = muat ulang)');
    qLabel.id = 'qlabel';
    const qrow = el('div', 'row');
    qrow.id = 'qualityrow';
    button('Tinggi (High)', () => setQuality('high'), QUALITY === 'high' ? 'on' : '', qrow);
    button('Rendah (Low)', () => setQuality('low'), QUALITY === 'low' ? 'on' : '', qrow);
    const qdesc = el('p', 'mpstatus', QUALITY === 'low'
        ? 'Rendah: tanpa bayangan & lebih ringan (default mobile).'
        : 'Tinggi: bayangan & grafis lengkap (default desktop).');
    qdesc.id = 'qualitydesc';
    const wipe = button('Hapus progres', () => { if (wipe.dataset.sure) {
        save.unlocked = 0;
        save.best = {};
        persist();
        start(0, false);
        home();
    }
    else {
        wipe.dataset.sure = '1';
        wipe.textContent = 'Tekan lagi untuk menghapus';
    } });
    button('Kembali', home);
}
function help() {
    openScreen('sub', 'Cara main', 'Berdiri di lingkaran kuning dan tahan Ngepet. Hindari cahaya senter. Lari itu berisik. Geser layar untuk memutar kamera. Layar otomatis fullscreen saat jendela fokus atau disentuh/diklik. Keyboard: WASD, Q/E kamera, Shift, Spasi, Esc.\n\nMain multiplayer (4 pemain): Tim Babi vs 2 Hunter.\n🐷 Babi: curi 5 rumah tanpa ketahuan. Diam sebentar untuk jadi bayangan; tekan F untuk dash.\n🕯️ Penjaga Lilin (tim Babi): jaga lilin tetap menyala, isi minyak & redam angin. Hanya Penjaga yang bisa menyalakan lilin.\n🔦 Hunter: sorot Babi dengan senter, pasang jebakan garam, hancurkan kaleng minyak.\n\nSetiap room main beberapa ronde; skor tertinggi menang. Chat lewat tombol 💬 atau T (desktop); suara lewat 🎙️ atau tahan V untuk bicara (desktop). Klik layar untuk kunci mouse, Esc untuk lepas/pause. Keluar di tengah seri mengakhiri seri.');
    button('Kembali', home);
}
function lookColorName(key, finalHex) {
    const list = key === 'pig' ? PIG_COLORS : SHIRT_COLORS;
    const c = key === 'pig' ? list.find(x => x.tint === myLook.pig) : list.find(x => x.final === myLook.shirt);
    return c ? c.name : 'Warna lain (' + hexCss(finalHex).toUpperCase() + ')';
}
function customize() {
    openScreen('sub', 'Kustomisasi', 'Pilih warna bulu babi & warna baju manusia.\nTersimpan otomatis dan terlihat di multiplayer!');
    const mk = (key, title, choices) => {
        const wrap = document.createElement('div');
        wrap.className = 'lookrow';
        const head = document.createElement('div');
        head.className = 'lookhead';
        const dot = document.createElement('span');
        dot.className = 'looksw';
        dot.id = 'looksw-' + key;
        const lab = document.createElement('span');
        lab.className = 'looklab';
        lab.id = 'looklab-' + key;
        head.append(dot, lab);
        const row = document.createElement('div');
        row.className = 'swatches';
        row.id = 'swatches-' + key;
        for (const c of choices) {
            const shown = key === 'pig' ? pigSwatchFor(c.tint) : c.final;
            const on = key === 'pig' ? myLook.pig === c.tint : myLook.shirt === c.final;
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'sw' + (on ? ' on' : '') + (c.id === choices[0].id ? ' default' : '');
            b.style.setProperty('--c', hexCss(shown));
            b.title = c.name;
            b.dataset.id = c.id;
            b.setAttribute('aria-label', title + ': ' + c.name);
            b.onclick = () => { if (key === 'pig')
                myLook.pig = c.tint;
            else
                myLook.shirt = c.final; persistLook(); applyLookToWorld(); customize(); };
            row.appendChild(b);
        }
        const ci = document.createElement('input');
        ci.type = 'color';
        ci.className = 'colorpick';
        ci.id = 'lookpick-' + key;
        ci.value = hexCss(key === 'pig' ? pigSwatchFor(myLook.pig) : myLook.shirt);
        ci.title = 'Pilih warna lain';
        ci.setAttribute('aria-label', title + ' warna lain');
        const sync = () => {
            const cur = key === 'pig' ? pigSwatchFor(myLook.pig) : myLook.shirt;
            const d = document.getElementById('looksw-' + key), l = document.getElementById('looklab-' + key);
            if (d)
                d.style.background = hexCss(cur);
            if (l)
                l.textContent = title + ': ' + lookColorName(key, cur);
            const cs = choices.find(x => key === 'pig' ? x.tint === myLook.pig : x.final === myLook.shirt);
            Array.from(row.querySelectorAll('.sw')).forEach((sw) => sw.classList.toggle('on', !!cs && sw.dataset.id === cs.id));
        };
        ci.oninput = () => {
            const v = parseInt(ci.value.slice(1), 16) & 0xffffff;
            if (key === 'pig')
                myLook.pig = pigTintFor(v);
            else
                myLook.shirt = v;
            persistLook();
            applyLookToWorld();
            sync();
        };
        row.appendChild(ci);
        wrap.append(head, row);
        panel.appendChild(wrap);
        const cur = key === 'pig' ? pigSwatchFor(myLook.pig) : myLook.shirt;
        dot.style.background = hexCss(cur);
        lab.textContent = title + ': ' + lookColorName(key, cur);
    };
    mk('pig', 'Warna Babi', PIG_COLORS);
    mk('shirt', 'Warna Baju', SHIRT_COLORS);
    button('Kembali', home);
}
function show(title, text, go) {
    openScreen('sub', title, text, go);
    if (state === 'pause')
        button('Ulang level', () => start(level));
    button('Pilih level', () => { state = 'menu'; levels(); });
    button('Menu utama', home);
}
async function start(i, run_ = true) {
    const token = ++prepSeq;
    if (run_)
        enterFullscreen(); // switch to fullscreen when starting/joining a level (still inside the click gesture)
    if (run_ && !IS_COARSE)
        requestPointerLock();
    prepPending = true;
    mode = 'single';
    mp = null;
    mpFocus = null;
    mpClearUI();
    scene.fog.near = 20;
    scene.fog.far = 55;
    showLoading('Menyiapkan kampung…', (LEVELS[i] ? LEVELS[i].name : '') + ' · peta acak', 14);
    await prepYield(30); // let the loading screen paint before the synchronous map build
    if (token !== prepSeq)
        return;
    level = i;
    build(i);
    applyLookToWorld();
    time = got = alarm = prog = peak = 0;
    spotted = false;
    pigStamina = 1;
    pigSprintLock = false;
    runBtnLocked = false;
    setRun(false);
    act = false;
    pig.position.set(0, 0, 0);
    pig.rotation.y = 0;
    camYaw = 0;
    camPitch = 0.25;
    drags.clear();
    ritualMem = 0;
    ritualMarker.visible = false;
    if (pigRig)
        pigRig.play('Idle', 0);
    showLoading('Menyiapkan kampung…', 'Menyiapkan grafis…', 80);
    await prepYield(0);
    if (token !== prepSeq)
        return;
    warmUpScene(); // compile shaders + upload textures behind the overlay
    await prepYield(0);
    if (token !== prepSeq)
        return;
    if (run_) {
        state = 'play';
        $('menu').hidden = true;
        document.body.classList.remove('inmenu');
        ambience();
    }
    ldFillEl.style.width = '100%';
    prepPending = false;
    last = performance.now();
    hideLoading();
}
function pause() { if (state === 'play') {
    unlockCursorForUI();
    state = 'pause';
    stopAmbience();
    show('Jeda', LEVELS[level].name, 'Lanjutkan');
} }
function finish() {
    unlockCursorForUI();
    state = 'end';
    const id = `${save.diff}-${level}`, old = save.best[id];
    const stars = 1 + (peak < 0.5 ? 1 : 0) + (time <= LEVELS[level].par ? 1 : 0);
    save.best[id] = { stars: Math.max(stars, old ? old.stars : 0), time: Math.min(Math.floor(time), old ? old.time : 1e9) };
    save.unlocked = Math.max(save.unlocked, Math.min(level + 1, LEVELS.length - 1));
    persist();
    const last_ = level === LEVELS.length - 1;
    if (!last_)
        level++;
    show(last_ ? 'Tamat!' : 'Berhasil ngepet!', `${'★'.repeat(stars)} Waktu ${Math.floor(time)} detik (target ${LEVELS[last_ ? level : level - 1].par}).`, last_ ? 'Main lagi' : 'Level berikutnya');
}
const map = document.createElement('canvas');
map.width = map.height = 160;
map.style.cssText = 'position:fixed;right:8px;top:24%;width:18vmin;background:#0009;border:1px solid #ffffff38;border-radius:50%;box-sizing:border-box;box-shadow:0 2px 10px #0008';
document.body.appendChild(map);
map.id = 'map';
$('alarm').parentElement.id = 'alarmbar';
$('menu').style.zIndex = '2';
// Rotating local radar: centered on the local player (blue marker), map rotates with the camera yaw,
// with a translucent FOV wedge pointing up (camera forward = up).
function radar() {
    const c = map.getContext('2d'), RX = map.width, cx = RX / 2, cy = RX / 2, rad = RX / 2 - 3;
    c.clearRect(0, 0, RX, RX);
    const multi = mode === 'multi' && !!mp;
    const M = mp, local = multi && M ? M.local : null;
    const lx = multi ? (local ? local.x : 0) : pig.position.x;
    const lz = multi ? (local ? local.z : 0) : pig.position.z;
    const isHunterLocal = multi && !!M && M.role === 'hunter';
    const viewRange = isHunterLocal ? 24 : 32; // world metres from center to radar edge
    const k = (rad - 4) / viewRange;
    const s = Math.sin(camYaw), co = Math.cos(camYaw);
    // world -> rotated radar pixel (camera forward = up); optional clamping to the rim for off-screen markers
    const project = (wx, wz, clamp = false) => {
        const dx = wx - lx, dz = wz - lz;
        let px = (dx * co - dz * s) * k, py = (dx * s + dz * co) * k;
        const d = Math.hypot(px, py), maxR = rad - 5;
        if (d > maxR) {
            if (!clamp)
                return null;
            px = px / d * maxR;
            py = py / d * maxR;
        }
        return [cx + px, cy + py];
    };
    const dot = (wx, wz, col, size = 6, clamp = false) => {
        const p = project(wx, wz, clamp);
        if (!p)
            return null;
        c.fillStyle = col;
        c.fillRect(p[0] - size / 2, p[1] - size / 2, size, size);
        return p;
    };
    c.save();
    c.beginPath();
    c.arc(cx, cy, rad, 0, Math.PI * 2);
    c.clip();
    // subtle range rings
    c.strokeStyle = 'rgba(255,255,255,0.08)';
    c.lineWidth = 1;
    for (const rr of [0.45, 0.78]) {
        c.beginPath();
        c.arc(cx, cy, rad * rr, 0, Math.PI * 2);
        c.stroke();
    }
    // FOV triangle/wedge pointing up (half-angle matches the detection cone ~0.55 rad)
    const fovHalf = 0.55, fovR = rad;
    const fg = c.createRadialGradient(cx, cy, 3, cx, cy, fovR);
    fg.addColorStop(0, 'rgba(100,190,255,0.46)');
    fg.addColorStop(0.6, 'rgba(70,160,255,0.16)');
    fg.addColorStop(1, 'rgba(70,160,255,0)');
    c.fillStyle = fg;
    c.beginPath();
    c.moveTo(cx, cy);
    c.arc(cx, cy, fovR, -Math.PI / 2 - fovHalf, -Math.PI / 2 + fovHalf);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(135,205,255,0.55)';
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(-Math.PI / 2 - fovHalf) * fovR, cy + Math.sin(-Math.PI / 2 - fovHalf) * fovR);
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(-Math.PI / 2 + fovHalf) * fovR, cy + Math.sin(-Math.PI / 2 + fovHalf) * fovR);
    c.stroke();
    if (multi && M) {
        const MPW = BABI_WORLD.MP, pigTeamLocal = !isHunterLocal;
        // hunters have a more restricted radar (less vision / more fog)
        const houseRange = isHunterLocal ? 18 : 27;
        const teamRange = isHunterLocal ? 11 : 18;
        for (const h of houses)
            if (Math.hypot(h.x - lx, h.z - lz) < houseRange)
                dot(h.x, h.z, h.done ? '#555' : '#ffd04a');
        if (Math.hypot(MPW.candle.x - lx, MPW.candle.z - lz) < viewRange)
            dot(MPW.candle.x, MPW.candle.z, '#ff9a3d', 8, true);
        for (let i = 0; i < MPW.oilSpots.length; i++) {
            const sp = MPW.oilSpots[i], active = M.oilActive[i] === undefined ? true : !!M.oilActive[i];
            if (active && Math.hypot(sp.x - lx, sp.z - lz) < houseRange + 5)
                dot(sp.x, sp.z, '#7cffb2', 5);
        }
        for (const tr of M.traps)
            if (Math.hypot(tr[0] - lx, tr[1] - lz) < 20)
                dot(tr[0], tr[1], '#ffffff', 4);
        for (const p of M.players) {
            if (p === local)
                continue;
            const d = Math.hypot(p.x - lx, p.z - lz);
            if (pigTeamLocal) {
                if (p.role === 'hunter') {
                    if (M.frenzy || d < teamRange)
                        dot(p.x, p.z, '#ff453a', 6);
                }
                else if (d < houseRange) {
                    dot(p.x, p.z, p.role === 'penjaga' ? '#ffd04a' : '#f2a6aa', 6);
                }
            }
            else if (p.role === 'hunter' && d < teamRange) {
                dot(p.x, p.z, '#7ec8ff', 6);
            }
        }
        // ngepet ritual: pulsing red marker on the house being robbed (clamped to the rim if off-screen)
        if (isHunterLocal && M.prog > 0 && M.stealHouse >= 0 && houses[M.stealHouse] && !houses[M.stealHouse].done) {
            const hh = houses[M.stealHouse], pp = project(hh.x, hh.z, true);
            if (pp) {
                const ph = (performance.now() % 600) / 600;
                c.strokeStyle = `rgba(255,70,50,${0.9 - ph * 0.6})`;
                c.lineWidth = 2.5;
                c.beginPath();
                c.arc(pp[0], pp[1], 3 + ph * 9, 0, Math.PI * 2);
                c.stroke();
                c.fillStyle = '#ff3b30';
                c.fillRect(pp[0] - 3, pp[1] - 3, 6, 6);
            }
        }
        // mystic trace / salt trap ping (blurred red ghost)
        if (M.ping) {
            const pp = project(M.ping.x, M.ping.z, true);
            if (pp) {
                const ph = (performance.now() % 700) / 700;
                c.strokeStyle = `rgba(255,80,70,${0.8 - ph * 0.5})`;
                c.lineWidth = 2;
                c.beginPath();
                c.arc(pp[0], pp[1], 4 + ph * 8, 0, Math.PI * 2);
                c.stroke();
                c.fillStyle = 'rgba(255,90,80,0.75)';
                c.fillRect(pp[0] - 2.5, pp[1] - 2.5, 5, 5);
            }
        }
        // soft fog vignette near the rim
        const g = c.createRadialGradient(cx, cy, rad * 0.55, cx, cy, rad);
        g.addColorStop(0, 'rgba(8,12,28,0)');
        g.addColorStop(isHunterLocal ? 0.48 : 0.62, 'rgba(8,12,28,0.32)');
        g.addColorStop(1, 'rgba(8,12,28,0.82)');
        c.fillStyle = g;
        c.fillRect(0, 0, RX, RX);
    }
    else {
        houses.forEach(h => dot(h.x, h.z, h.done ? '#555' : '#ffd04a'));
        guards.forEach(q => dot(q.g.position.x, q.g.position.z, '#ff453a'));
        const g = c.createRadialGradient(cx, cy, rad * 0.55, cx, cy, rad);
        g.addColorStop(0, 'rgba(8,12,28,0)');
        g.addColorStop(0.62, 'rgba(8,12,28,0.3)');
        g.addColorStop(1, 'rgba(8,12,28,0.8)');
        c.fillStyle = g;
        c.fillRect(0, 0, RX, RX);
    }
    // center user position: bright blue marker with pulse ring (always centered, on top of everything)
    const pulse = (performance.now() % 1300) / 1300;
    c.strokeStyle = `rgba(61,165,255,${0.65 * (1 - pulse)})`;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(cx, cy, 6.5 + pulse * 9, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#071223';
    c.beginPath();
    c.arc(cx, cy, 6.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#3da5ff';
    c.beginPath();
    c.arc(cx, cy, 4.7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.beginPath();
    c.arc(cx - 1.3, cy - 1.3, 1.3, 0, Math.PI * 2);
    c.fill();
    c.restore();
}
$('pause').onclick = () => { if (state === 'mp' || state === 'mpwait')
    leaveMP();
else
    pause(); };
$('go').onclick = () => { if (state === 'pause') {
    enterFullscreen();
    state = 'play';
    $('menu').hidden = true;
    document.body.classList.remove('inmenu');
    ambience();
    requestPointerLock();
}
else
    start(level); play(sounds.oink); $('go').blur(); };
const hit = (x, z, r) => solids.some(b => Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r);
function sees(q) {
    const g = q.g.position, p = pig.position, dx = p.x - g.x, dz = p.z - g.z, d = Math.hypot(dx, dz);
    if (d < 1.2)
        return true;
    if (d > DIFF[save.diff].range || (-Math.sin(q.g.rotation.y) * dx - Math.cos(q.g.rotation.y) * dz) / d < Math.cos(0.55))
        return false;
    for (let t = 0.1; t < 1; t += 0.05)
        if (hit(g.x + dx * t, g.z + dz * t, 0))
            return false;
    return true;
}
let mode = 'single';
let mp = null;
let mpFocus = null;
let mpWs = null;
let mpIntentional = false;
let mpBreakTimer = 0;
let mpChatLog = [];
const mpLabelList = [];
const fmtTime = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const roleBadge = document.createElement('div');
roleBadge.id = 'rolebadge';
document.body.appendChild(roleBadge);
const ritualHudEl = document.createElement('div');
ritualHudEl.id = 'ritualhud';
document.body.appendChild(ritualHudEl);
const cdEl = document.createElement('div');
cdEl.id = 'cd';
cdEl.innerHTML = '<div id="cdnum"></div><div id="cdrole"></div>';
document.body.appendChild(cdEl);
const candleHudEl = document.createElement('div');
candleHudEl.id = 'candlehud';
document.body.appendChild(candleHudEl);
// ---- multiplayer visual props / effects (candle altar, oil cans, traps, ping ring, pig shadow cloak) ----
const mpPropGroup = new THREE.Group();
scene.add(mpPropGroup);
let mpCandleFlame = null, mpCandleLight = null;
let mpOilMeshes = [];
let mpTrapMeshes = [];
let mpOilBursts = [];
let mpTrapSig = '';
let mpPingMesh = null;
const pigCloak = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), new THREE.MeshBasicMaterial({ color: 0x05060c, transparent: true, opacity: 0.62, depthWrite: false }));
pigCloak.position.set(0, 0.45, 0);
pigCloak.scale.set(1.05, 0.85, 1.2);
pigCloak.visible = false;
pig.add(pigCloak);
// Ngepet ritual indicator at the house being robbed (shown to MP hunters; also used in single-player when guards notice)
const ritualMarker = new THREE.Group();
const ritualRingMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide });
const ritualRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 36), ritualRingMat);
ritualRing.rotation.x = -Math.PI / 2;
ritualRing.position.y = 0.08;
const ritualHaloMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
const ritualHalo = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), ritualHaloMat);
ritualHalo.rotation.x = -Math.PI / 2;
ritualHalo.position.y = 0.05;
const ritualBeamMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const ritualBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.0, 6.5, 20, 1, true), ritualBeamMat);
ritualBeam.position.y = 3.25;
const ritualCoreMat = new THREE.MeshBasicMaterial({ color: 0xff9a80, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const ritualCore = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 6.5, 10, 1, true), ritualCoreMat);
ritualCore.position.y = 3.25;
ritualMarker.add(ritualRing, ritualHalo, ritualBeam, ritualCore);
ritualMarker.visible = false;
scene.add(ritualMarker);
let ritualMem = 0, ritualLastX = 0, ritualLastZ = 0;
function disposeObj(o) {
    if (!o)
        return;
    if (o.geometry) {
        try {
            o.geometry.dispose();
        }
        catch (_) { }
    }
    if (o.material) {
        try {
            if (o.material.map)
                o.material.map.dispose();
            o.material.dispose();
        }
        catch (_) { }
    }
}
function clearMPProps() {
    while (mpPropGroup.children.length) {
        const o = mpPropGroup.children.pop();
        o.traverse((c) => disposeObj(c));
    }
    mpCandleFlame = mpCandleLight = mpPingMesh = null;
    mpOilMeshes = [];
    mpTrapMeshes = [];
    mpTrapSig = '';
    while (mpOilBursts.length) {
        const b = mpOilBursts.pop();
        const bm = b && b.mesh;
        if (bm) {
            if (bm.parent)
                bm.parent.remove(bm);
            disposeObj(bm);
        }
    }
}
function spawnOilBurst(x, z) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.4, 22), new THREE.MeshBasicMaterial({ color: 0x9fe7ff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.08, z);
    scene.add(ring);
    mpOilBursts.push({ mesh: ring, start: performance.now() });
}
function clearMPTrapMeshes() {
    for (const m of mpTrapMeshes) {
        if (m.parent)
            m.parent.remove(m);
        m.traverse((c) => disposeObj(c));
    }
    mpTrapMeshes = [];
}
function buildMPProps() {
    clearMPProps();
    const MPW = BABI_WORLD.MP, C = MPW.candle;
    const cg = new THREE.Group();
    cg.position.set(C.x, 0, C.z);
    mpPropGroup.add(cg);
    const wood2 = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.9 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x6b6470, roughness: 0.8 });
    const wax = new THREE.MeshStandardMaterial({ color: 0xf0e6cf, roughness: 0.6, emissive: 0x2a1c08 });
    cyl(0.55, 0.65, 0.2, stone, 0, 0.1, 0, cg);
    box(0.55, 0.6, 0.55, wood2, 0, 0.75, 0, cg);
    box(0.85, 0.1, 0.85, wood2, 0, 1.1, 0, cg);
    cyl(0.1, 0.12, 0.55, wax, 0, 1.45, 0, cg);
    cyl(0.13, 0.13, 0.06, wax, 0, 1.18, 0, cg);
    mpCandleFlame = mesh(new THREE.ConeGeometry(0.13, 0.38, 10), new THREE.MeshBasicMaterial({ color: 0xffc24a, transparent: true, opacity: 0.95 }), 0, 1.95, 0, cg);
    ball(0.24, new THREE.MeshBasicMaterial({ color: 0xffb43c, transparent: true, opacity: 0.28, depthWrite: false }), 0, 1.9, 0, cg);
    mpCandleLight = new THREE.PointLight(0xffb45a, 2.2, 14);
    mpCandleLight.position.set(0, 2.1, 0);
    cg.add(mpCandleLight);
    const ring = mesh(new THREE.RingGeometry(MPW.candleRadius - 0.12, MPW.candleRadius, 48), new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }), 0, 0.035, 0, cg);
    ring.rotation.x = -Math.PI / 2;
    // oil cans
    mpOilMeshes = MPW.oilSpots.map((sp) => {
        const g = new THREE.Group();
        g.position.set(sp.x, 0, sp.z);
        mpPropGroup.add(g);
        box(0.34, 0.46, 0.24, new THREE.MeshStandardMaterial({ color: 0x9a5a2a, roughness: 0.7 }), 0, 0.26, 0, g);
        box(0.12, 0.08, 0.12, new THREE.MeshStandardMaterial({ color: 0x2a2a30 }), 0.1, 0.53, 0, g);
        box(0.3, 0.08, 0.26, new THREE.MeshBasicMaterial({ color: 0xffd27a }), 0, 0.3, 0.02, g);
        const glow = ball(0.24, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.28, depthWrite: false }), 0, 0.95, 0, g);
        return { g, glow };
    });
    // ping ring (mystic trace / salt trap)
    mpPingMesh = mesh(new THREE.RingGeometry(1.7, 2.25, 40), new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }), 0, 0.06, 0);
    mpPingMesh.rotation.x = -Math.PI / 2;
    mpPingMesh.visible = false;
    mpPropGroup.add(mpPingMesh);
}
function syncMPProps(M) {
    const MPW = BABI_WORLD.MP;
    if (mpCandleFlame)
        mpCandleFlame.visible = M.flame > 0;
    if (mpCandleLight)
        mpCandleLight.visible = M.flame > 0;
    for (let i = 0; i < mpOilMeshes.length; i++)
        mpOilMeshes[i].g.visible = M.oilActive[i] === undefined ? true : !!M.oilActive[i];
    const sig = M.traps.map((t) => `${Math.round(t[0] * 10)},${Math.round(t[1] * 10)}`).join('|');
    if (sig !== mpTrapSig) {
        mpTrapSig = sig;
        clearMPTrapMeshes();
        for (const tr of M.traps) {
            const g = new THREE.Group();
            g.position.set(tr[0], 0, tr[1]);
            mpPropGroup.add(g);
            const disc = mesh(new THREE.CircleGeometry(MPW.trapRadius, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }), 0, 0.045, 0, g);
            disc.rotation.x = -Math.PI / 2;
            for (let k = 0; k < 5; k++) {
                const a = k / 5 * Math.PI * 2;
                conePile(g, Math.cos(a) * 0.35, 0.06, Math.sin(a) * 0.35);
            }
            mpTrapMeshes.push(g);
        }
    }
    if (mpPingMesh) {
        if (M.ping) {
            mpPingMesh.visible = true;
            mpPingMesh.position.set(M.ping.x, 0.06, M.ping.z);
        }
        else
            mpPingMesh.visible = false;
    }
    updateCandleHud(M);
}
function conePile(g, x, y, z) {
    const m = mesh(new THREE.ConeGeometry(0.12, 0.16, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }), x, y + 0.08, z, g);
    return m;
}
function updateCandleHud(M) {
    let txt = `🕯️ LILIN ${Math.round(M.flame)}% · 🛢️ MINYAK ${M.oil}`;
    if (M.gust)
        txt += ` · 💨 ANGIN ${Math.max(0, Math.ceil(M.gustLeft))}s`;
    if (M.frenzy)
        txt += ' · 🔥 FRENZY!';
    candleHudEl.textContent = txt;
    candleHudEl.classList.toggle('danger', M.flame <= 25 && !M.frenzy);
    candleHudEl.classList.toggle('gust', M.gust && !M.frenzy);
    candleHudEl.classList.toggle('frenzy', M.frenzy);
}
// in-game chat: transparent chat history at bottom-left (no panel box) + 💬 Chat / 🎙️ voice buttons top-right
const chatEl = document.createElement('div');
chatEl.id = 'chat';
const chatLogEl = document.createElement('div');
chatLogEl.id = 'chatlog';
const chatForm = document.createElement('form');
chatForm.id = 'chatform';
const chatInput = document.createElement('input');
chatInput.id = 'chatinput';
chatInput.className = 'inp';
chatInput.maxLength = 160;
chatInput.placeholder = IS_COARSE ? 'Tulis chat…' : 'Chat… (Enter kirim)';
chatInput.autocomplete = 'off';
const chatBtn = document.createElement('button');
chatBtn.type = 'submit';
chatBtn.className = 'btn chatbtn';
chatBtn.textContent = 'Kirim';
chatForm.appendChild(chatInput);
chatForm.appendChild(chatBtn);
chatEl.appendChild(chatLogEl);
chatEl.appendChild(chatForm);
document.body.appendChild(chatEl);
const commBar = document.createElement('div');
commBar.id = 'commbar';
const commBtns = document.createElement('div');
commBtns.id = 'commbtns';
const chatToggleBtn = document.createElement('button');
chatToggleBtn.id = 'chattoggle';
chatToggleBtn.type = 'button';
chatToggleBtn.textContent = '💬 Chat';
chatToggleBtn.title = 'Buka/tutup chat';
const voiceToggleBtn = document.createElement('button');
voiceToggleBtn.id = 'voicetoggle';
voiceToggleBtn.type = 'button';
voiceToggleBtn.textContent = '🎙️ Suara';
const voiceOffBtn = document.createElement('button');
voiceOffBtn.id = 'voiceoff';
voiceOffBtn.type = 'button';
voiceOffBtn.textContent = '✕';
voiceOffBtn.title = 'Matikan voice chat';
const voiceStatusEl = document.createElement('span');
voiceStatusEl.id = 'voicestatus';
const keyHintEl = document.createElement('div');
keyHintEl.id = 'keyhint';
keyHintEl.textContent = 'T Chat · tahan V Push-to-talk · F Dash · Spasi Aksi';
commBtns.appendChild(chatToggleBtn);
commBtns.appendChild(voiceToggleBtn);
commBtns.appendChild(voiceOffBtn);
commBar.appendChild(commBtns);
commBar.appendChild(voiceStatusEl);
commBar.appendChild(keyHintEl);
document.body.appendChild(commBar);
const voiceAudioEl = document.createElement('div');
voiceAudioEl.id = 'voiceaudios';
voiceAudioEl.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none';
document.body.appendChild(voiceAudioEl);
let chatUnread = 0;
function updateChatToggle() {
    const label = chatUnread > 0 ? `💬 Chat (${chatUnread})` : '💬 Chat';
    chatToggleBtn.textContent = IS_COARSE ? label : `${label} [T]`;
    chatToggleBtn.classList.toggle('new', chatUnread > 0);
}
function setChatOpen(open) {
    chatEl.classList.toggle('open', open);
    if (open) {
        chatUnread = 0;
        updateChatToggle();
        try {
            chatInput.focus();
        }
        catch (_) { }
    }
    else {
        try {
            chatInput.blur();
        }
        catch (_) { }
    }
}
chatToggleBtn.onclick = () => { chatToggleBtn.blur(); setChatOpen(!chatEl.classList.contains('open')); };
chatForm.onsubmit = (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text)
        return;
    if (mpWs && mpWs.readyState === 1)
        mpWs.send(JSON.stringify({ t: 'chat', text }));
    chatInput.value = '';
    setChatOpen(false);
};
document.getElementById('dash').onpointerdown = (e) => { e.preventDefault(); tryDash(); };
function renderChat() {
    chatLogEl.textContent = '';
    for (const c of mpChatLog.slice(-40)) {
        const row = document.createElement('div');
        row.className = 'chatmsg' + (c.role === 'babi' ? ' babi' : c.role === 'penjaga' ? ' penjaga' : '');
        const b = document.createElement('b');
        b.textContent = c.name + ': ';
        const s = document.createElement('span');
        s.textContent = c.text;
        row.appendChild(b);
        row.appendChild(s);
        chatLogEl.appendChild(row);
    }
    chatLogEl.scrollTop = chatLogEl.scrollHeight;
}
const voice = { active: false, starting: false, muted: false, error: '', reqId: 0, localStream: null, peers: new Map(), remoteState: new Map() };
let pttHeld = false, pttWasMuted = false; // desktop push-to-talk (hold V)
// ICE: Cloudflare STUN fallback + short-lived Cloudflare Realtime TURN credentials from the game server.
// The server generates/caches the credentials (CLOUDFLARE_TURN_TOKEN_ID / CLOUDFLARE_TURN_API_TOKEN in .env)
// and exposes them at /turn-credentials, so the TURN secret never reaches the browser.
const VOICE_STUN_FALLBACK = [
    { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }
];
let voiceIceServers = VOICE_STUN_FALLBACK;
let voiceIceExpires = 0, voiceTurnUrl = '', voiceTurnBackoff = 0, voiceTurnPending = null;
function voiceTurnEndpoint(wsUrl) {
    try {
        const u = new URL(wsUrl);
        u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
        u.pathname = /\/ws\/?$/.test(u.pathname) ? u.pathname.replace(/\/ws\/?$/, '/turn-credentials') : '/turn-credentials';
        u.search = '';
        u.hash = '';
        return u.toString();
    }
    catch (_) {
        return '';
    }
}
function voicePrepareTurn(wsUrl) {
    const next = voiceTurnEndpoint(wsUrl);
    if (next !== voiceTurnUrl) {
        voiceTurnUrl = next;
        voiceIceServers = VOICE_STUN_FALLBACK;
    }
    voiceIceExpires = 0;
    voiceTurnBackoff = 0;
    void voiceLoadTurn();
}
async function voiceLoadTurn(force = false) {
    if (!voiceTurnUrl)
        return;
    const t = Date.now();
    if (!force && voiceIceExpires > t)
        return;
    if (voiceTurnPending)
        return voiceTurnPending;
    if (!force && voiceTurnBackoff > t)
        return;
    voiceTurnPending = (async () => {
        try {
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const to = ctrl ? setTimeout(() => ctrl.abort(), 4000) : 0;
            let res;
            try {
                res = await fetch(voiceTurnUrl, ctrl ? { cache: 'no-store', signal: ctrl.signal } : { cache: 'no-store' });
            }
            finally {
                if (to)
                    clearTimeout(to);
            }
            if (!res.ok)
                throw new Error('HTTP ' + res.status);
            const j = await res.json();
            const list = Array.isArray(j && j.iceServers) ? j.iceServers : (j && j.iceServers ? [j.iceServers] : []);
            const valid = [];
            for (const s of list) {
                if (!s || !s.urls)
                    continue;
                const urls = Array.isArray(s.urls) ? s.urls.filter((x) => typeof x === 'string') : (typeof s.urls === 'string' ? [s.urls] : []);
                if (!urls.length)
                    continue;
                const entry = { urls };
                if (s.username)
                    entry.username = String(s.username);
                if (s.credential)
                    entry.credential = String(s.credential);
                valid.push(entry);
            }
            if (valid.length) {
                voiceIceServers = valid;
                voiceIceExpires = Date.now() + 10 * 60 * 1000;
                voiceTurnBackoff = 0;
                for (const p of voice.peers.values()) {
                    try {
                        p.pc.setConfiguration({ iceServers: valid });
                    }
                    catch (_) { }
                }
            }
            else {
                voiceIceExpires = Date.now() + 5 * 60 * 1000; // TURN not configured on server -> keep STUN fallback
            }
        }
        catch (_) {
            voiceTurnBackoff = Date.now() + 20000;
        }
        finally {
            voiceTurnPending = null;
        }
    })();
    return voiceTurnPending;
}
function voiceSendRaw(obj) { if (mpWs && mpWs.readyState === 1) {
    try {
        mpWs.send(JSON.stringify(obj));
    }
    catch (_) { }
} }
function voiceSendState(st) { voiceSendRaw({ t: 'voice', d: { st } }); }
function voiceSignal(to, d) { voiceSendRaw({ t: 'voice', to, d }); }
function voiceRemoteActive(id) { const st = voice.remoteState.get(id); return st === 'on' || st === 'muted'; }
function playVoiceAudio(p) { const pr = p.audio.play(); if (pr && pr.catch)
    pr.catch(() => { }); }
function voiceConnectedCount() {
    let n = 0;
    for (const p of voice.peers.values()) {
        const cs = p.pc.connectionState, ics = p.pc.iceConnectionState;
        if (cs === 'connected' || ics === 'connected' || ics === 'completed')
            n++;
    }
    return n;
}
function voicePeerBusy(p) {
    if (!p)
        return false;
    const cs = p.pc.connectionState, ics = p.pc.iceConnectionState;
    return p.pc.signalingState !== 'stable' || cs === 'connecting' || cs === 'connected' || ics === 'checking' || ics === 'connected' || ics === 'completed';
}
function closeVoicePeer(id) {
    const p = voice.peers.get(id);
    if (!p)
        return;
    voice.peers.delete(id);
    try {
        p.pc.onicecandidate = null;
        p.pc.ontrack = null;
        p.pc.onconnectionstatechange = null;
        p.pc.oniceconnectionstatechange = null;
        p.pc.close();
    }
    catch (_) { }
    try {
        p.audio.pause();
        p.audio.srcObject = null;
        if (p.audio.parentNode)
            p.audio.parentNode.removeChild(p.audio);
    }
    catch (_) { }
}
function ensureVoicePeer(id) {
    if (!voice.active || !voice.localStream || !mp)
        return null;
    const existing = voice.peers.get(id);
    if (existing) {
        if (existing.pc.connectionState !== 'closed' && existing.pc.signalingState !== 'closed')
            return existing;
        closeVoicePeer(id);
    }
    const pc = new RTCPeerConnection({ iceServers: voiceIceServers });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.setAttribute('playsinline', '');
    audio.style.display = 'none';
    voiceAudioEl.appendChild(audio);
    const p = { pc, audio, pendingIce: [], remoteMuted: voice.remoteState.get(id) === 'muted' };
    voice.peers.set(id, p);
    for (const track of voice.localStream.getAudioTracks())
        pc.addTrack(track, voice.localStream);
    pc.onicecandidate = (e) => {
        if (e.candidate)
            voiceSignal(id, { ice: { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex, usernameFragment: e.candidate.usernameFragment } });
    };
    pc.ontrack = (e) => {
        const stream = (e.streams && e.streams[0]) ? e.streams[0] : new MediaStream([e.track]);
        audio.srcObject = stream;
        playVoiceAudio(p);
        if (e.track)
            e.track.onunmute = () => playVoiceAudio(p);
        updateVoiceUI();
    };
    const onState = () => { if (voice.peers.get(id) === p)
        updateVoiceUI(); };
    pc.onconnectionstatechange = onState;
    pc.oniceconnectionstatechange = onState;
    return p;
}
function flushVoiceIce(p) {
    const q = p.pendingIce.splice(0);
    for (const ice of q) {
        try {
            p.pc.addIceCandidate(ice).catch(() => { });
        }
        catch (_) { }
    }
}
async function voiceOffer(id) {
    if (!voice.active || !mp || mp.myId >= id || !voiceRemoteActive(id))
        return;
    const existing = voice.peers.get(id);
    if (voicePeerBusy(existing))
        return;
    if (existing)
        closeVoicePeer(id);
    const p = ensureVoicePeer(id);
    if (!p)
        return;
    try {
        const offer = await p.pc.createOffer();
        if (voice.peers.get(id) !== p || p.pc.signalingState !== 'stable')
            return;
        await p.pc.setLocalDescription(offer);
        const desc = p.pc.localDescription;
        if (desc && desc.sdp && voice.peers.get(id) === p)
            voiceSignal(id, { sdp: { type: desc.type, sdp: desc.sdp } });
    }
    catch (_) { }
}
async function voiceHandleSdp(from, sdp) {
    if (!voice.active || !mp)
        return;
    const p = ensureVoicePeer(from);
    if (!p)
        return;
    try {
        if (sdp.type === 'offer') {
            if (p.pc.signalingState !== 'stable')
                return;
            await p.pc.setRemoteDescription({ type: 'offer', sdp: String(sdp.sdp) });
            if (voice.peers.get(from) !== p)
                return;
            flushVoiceIce(p);
            const ans = await p.pc.createAnswer();
            if (voice.peers.get(from) !== p)
                return;
            await p.pc.setLocalDescription(ans);
            const desc = p.pc.localDescription;
            if (desc && desc.sdp && voice.peers.get(from) === p)
                voiceSignal(from, { sdp: { type: desc.type, sdp: desc.sdp } });
        }
        else if (sdp.type === 'answer') {
            if (p.pc.signalingState !== 'have-local-offer')
                return;
            await p.pc.setRemoteDescription({ type: 'answer', sdp: String(sdp.sdp) });
            if (voice.peers.get(from) !== p)
                return;
            flushVoiceIce(p);
        }
    }
    catch (_) { }
}
function voiceHandleIce(from, ice) {
    const p = voice.peers.get(from);
    if (!p)
        return;
    const cand = String(ice.candidate || '');
    if (!cand)
        return;
    const init = { candidate: cand, sdpMid: ice.sdpMid == null ? null : String(ice.sdpMid), sdpMLineIndex: typeof ice.sdpMLineIndex === 'number' ? ice.sdpMLineIndex : 0 };
    if (ice.usernameFragment != null)
        init.usernameFragment = String(ice.usernameFragment);
    if (p.pc.remoteDescription && p.pc.remoteDescription.type) {
        try {
            p.pc.addIceCandidate(init).catch(() => { });
        }
        catch (_) { }
    }
    else
        p.pendingIce.push(init);
}
function handleVoiceSignal(m) {
    const from = String(m.from || ''), d = m.d;
    if (!from || !d || !mp || from === mp.myId)
        return;
    if (typeof d.st === 'string') {
        if (d.st !== 'on' && d.st !== 'muted' && d.st !== 'off')
            return;
        voice.remoteState.set(from, d.st);
        if (d.st === 'off')
            closeVoicePeer(from);
        else {
            const p = voice.peers.get(from);
            if (p)
                p.remoteMuted = d.st === 'muted';
            if (voice.active && mp.myId < from)
                void voiceOffer(from);
        }
        updateVoiceUI();
        return;
    }
    if (!voice.active)
        return;
    if (d.sdp && (d.sdp.type === 'offer' || d.sdp.type === 'answer') && typeof d.sdp.sdp === 'string')
        void voiceHandleSdp(from, d.sdp);
    else if (d.ice && typeof d.ice === 'object') {
        if (!voice.peers.has(from))
            ensureVoicePeer(from);
        voiceHandleIce(from, d.ice);
    }
}
function updateVoiceUI() {
    if (!voiceToggleBtn)
        return;
    const total = mp ? Math.max(0, mp.players.length - 1) : 0;
    voiceToggleBtn.classList.toggle('live', voice.active && !voice.muted);
    voiceToggleBtn.classList.toggle('muted', voice.active && voice.muted);
    voiceToggleBtn.disabled = voice.starting;
    voiceOffBtn.style.display = voice.active || voice.starting ? '' : 'none';
    if (voice.starting)
        voiceToggleBtn.textContent = '⏳…';
    else if (!voice.active)
        voiceToggleBtn.textContent = IS_COARSE ? '🎙️ Suara' : '🎙️ Suara [V]';
    else
        voiceToggleBtn.textContent = IS_COARSE ? (voice.muted ? '🔇 OFF' : '🎙️ ON') : (voice.muted ? '🔇 OFF [V]' : '🎙️ ON [V]');
    voiceToggleBtn.title = IS_COARSE
        ? (!voice.active ? 'Aktifkan voice chat WebRTC' : voice.muted ? 'Mikrofon bisu — klik untuk unmute' : 'Mikrofon aktif — klik untuk mute')
        : (!voice.active ? 'Aktifkan voice chat WebRTC (atau tahan V untuk Push-to-talk)' : 'Tahan V untuk Push-to-talk · klik untuk ' + (voice.muted ? 'unmute' : 'mute'));
    voiceStatusEl.classList.toggle('err', !!voice.error);
    let full = '';
    if (voice.error)
        full = voice.error;
    else if (voice.starting)
        full = 'Menunggu izin mikrofon…';
    else if (voice.active) {
        const conn = voiceConnectedCount();
        let mutedPeers = 0;
        for (const p of voice.peers.values())
            if (p.remoteMuted)
                mutedPeers++;
        full = (voice.muted ? 'Mic mati' : 'Suara aktif') + ` · ${conn}/${total} teman`;
        if (mutedPeers > 0)
            full += ` · ${mutedPeers} bisu`;
    }
    voiceStatusEl.textContent = full;
    voiceStatusEl.title = full;
    voiceStatusEl.style.display = full ? '' : 'none';
}
async function voiceEnable() {
    if (voice.starting || voice.active)
        return;
    if (!mp || !mpWs || mpWs.readyState !== 1) {
        voice.error = 'Voice chat hanya tersedia saat bermain multiplayer.';
        updateVoiceUI();
        return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof RTCPeerConnection === 'undefined') {
        voice.error = 'Browser tidak mendukung voice chat (butuh HTTPS/localhost + WebRTC).';
        updateVoiceUI();
        return;
    }
    voice.error = '';
    voice.starting = true;
    const req = ++voice.reqId;
    updateVoiceUI();
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
        if (req !== voice.reqId || !voice.starting || !mp || !mpWs || mpWs.readyState !== 1) {
            stream.getTracks().forEach((t) => t.stop());
            if (req === voice.reqId) {
                voice.starting = false;
                updateVoiceUI();
            }
            return;
        }
        await voiceLoadTurn(); // fetch Cloudflare TURN credentials (if configured on the server) before negotiating
        if (req !== voice.reqId || !voice.starting || !mp || !mpWs || mpWs.readyState !== 1) {
            stream.getTracks().forEach((t) => t.stop());
            if (req === voice.reqId) {
                voice.starting = false;
                updateVoiceUI();
            }
            return;
        }
        voice.localStream = stream;
        voice.active = true;
        voice.starting = false;
        voice.muted = false;
        stream.getAudioTracks().forEach((t) => { t.enabled = true; });
        voiceSendState('on');
        updateVoiceUI();
        for (const pl of mp.players)
            if (pl.id !== mp.myId && mp.myId < pl.id)
                void voiceOffer(pl.id);
    }
    catch (err) {
        if (req !== voice.reqId)
            return;
        voice.starting = false;
        const nm = err && err.name ? String(err.name) : '';
        voice.error = (nm === 'NotAllowedError' || nm === 'SecurityError') ? 'Izin mikrofon ditolak — aktifkan izin mic lalu coba lagi.'
            : (nm === 'NotFoundError' || nm === 'DevicesNotFoundError') ? 'Mikrofon tidak ditemukan.'
                : 'Gagal mengakses mikrofon (' + (nm || 'error') + ').';
        updateVoiceUI();
    }
}
function voiceToggleMute() {
    if (!voice.active || !voice.localStream)
        return;
    voice.muted = !voice.muted;
    for (const t of voice.localStream.getAudioTracks())
        t.enabled = !voice.muted;
    voiceSendState(voice.muted ? 'muted' : 'on');
    updateVoiceUI();
}
function voiceDisable(announce) {
    if (announce && (voice.active || voice.localStream))
        voiceSendState('off');
    pttHeld = false;
    pttWasMuted = false;
    voice.reqId++;
    for (const id of Array.from(voice.peers.keys()))
        closeVoicePeer(id);
    if (voice.localStream) {
        try {
            voice.localStream.getTracks().forEach((t) => t.stop());
        }
        catch (_) { }
    }
    voice.localStream = null;
    voice.active = false;
    voice.starting = false;
    voice.muted = false;
    voice.error = '';
    updateVoiceUI();
}
voiceToggleBtn.onclick = () => { voiceToggleBtn.blur(); if (voice.starting)
    return; if (voice.active)
    voiceToggleMute();
else
    void voiceEnable(); };
voiceOffBtn.onclick = () => { voiceOffBtn.blur(); voiceDisable(true); };
// desktop push-to-talk: hold V to transmit; if voice was off, the key press also enables the mic (user gesture)
function pushToTalkDown() {
    if (IS_COARSE || voice.starting)
        return;
    if (!voice.active) {
        pttHeld = true;
        pttWasMuted = true;
        void voiceEnable().then(() => {
            if (!voice.active) {
                pttHeld = false;
                pttWasMuted = false;
                return;
            }
            if (pttHeld && voice.muted)
                voiceToggleMute();
            else if (!pttHeld && !voice.muted)
                voiceToggleMute();
        });
        return;
    }
    pttHeld = true;
    if (voice.muted) {
        pttWasMuted = true;
        voiceToggleMute();
    }
    else
        pttWasMuted = false;
}
function pushToTalkUp() {
    if (IS_COARSE || !pttHeld)
        return;
    pttHeld = false;
    if (pttWasMuted && voice.active && !voice.muted)
        voiceToggleMute();
    pttWasMuted = false;
}
function clearMPLabels() {
    while (mpLabelList.length) {
        const l = mpLabelList.pop(), p = l.parent;
        if (p)
            p.remove(l);
        try {
            if (l.material) {
                if (l.material.map)
                    l.material.map.dispose();
                l.material.dispose();
            }
        }
        catch (_) { }
    }
}
function makeLabel(text, color) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const x = c.getContext('2d');
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    let size = 30;
    x.font = `700 ${size}px system-ui,sans-serif`;
    while (x.measureText(text).width > 236 && size > 14) {
        size -= 2;
        x.font = `700 ${size}px system-ui,sans-serif`;
    }
    x.fillStyle = 'rgba(5,8,20,0.55)';
    x.fillRect(8, 10, 240, 44);
    x.fillStyle = color;
    x.fillText(text, 128, 33);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false }));
    sp.scale.set(1.7, 0.43, 1);
    sp.renderOrder = 999;
    mpLabelList.push(sp);
    return sp;
}
function makeHunter(color) {
    const g = new THREE.Group();
    world.add(g);
    const rig = makeCharRig(VILLAGER_MODEL, VILLAGER_SCALE);
    applyShirtLook(rig, color);
    g.add(rig.root);
    rig.play('Idle', 0);
    ball(0.055, mat(0xffe2a0, { emissive: 0xffd27a, emissiveIntensity: 1.5 }), 0.335, 0.79, -0.16, g);
    const spot = new THREE.SpotLight(0xffe2a0, 2, 8.5, 0.55, 0.45);
    spot.position.set(0.33, 0.86, -0.2);
    spot.target.position.set(0.33, 0, -4);
    g.add(spot, spot.target);
    const cone = new THREE.Mesh(new THREE.CircleGeometry(6.5, 32, Math.PI / 2 - 0.55, 1.1), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }));
    cone.rotation.x = -Math.PI / 2;
    cone.position.y = 0.04;
    g.add(cone);
    return { g, rig, cone };
}
function makeKeeper(color) {
    const g = new THREE.Group();
    world.add(g);
    const rig = makeCharRig(VILLAGER_MODEL, VILLAGER_SCALE);
    applyShirtLook(rig, color);
    g.add(rig.root);
    rig.play('Idle', 0);
    // warm lantern held in the left hand (local -X after the facing flip)
    ball(0.085, mat(0xffd27a, { emissive: 0xffb24a, emissiveIntensity: 2 }), -0.3, 0.74, -0.1, g);
    ball(0.2, new THREE.MeshBasicMaterial({ color: 0xffb43c, transparent: true, opacity: 0.22, depthWrite: false }), -0.3, 0.74, -0.1, g);
    const glow = new THREE.PointLight(0xffb45a, 1.7, 6.5);
    glow.position.set(-0.3, 0.92, -0.1);
    g.add(glow);
    // Penjaga Lilin is on the pig's team: this is only a decorative warm floor glow, no detection.
    const cone = new THREE.Mesh(new THREE.CircleGeometry(1.25, 28), new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
    cone.rotation.x = -Math.PI / 2;
    cone.position.y = 0.035;
    g.add(cone);
    return { g, rig, cone };
}
function roleTitle(role) { return role === 'babi' ? '🐷 BABI' : role === 'penjaga' ? '🕯️ PENJAGA LILIN' : '🔦 HUNTER'; }
// Top-right objective box changes per role in multiplayer (single player keeps the pig objective).
function setObjective(role) {
    const box = document.getElementById('objective'), t = document.getElementById('objtext'), ic = document.getElementById('objicon');
    if (!box || !t || !ic)
        return;
    box.dataset.role = role;
    if (role === 'penjaga') {
        t.innerHTML = 'Jaga lilin tetap menyala!<br>Isi minyak & redam angin.';
        ic.textContent = '🕯️';
        ic.style.fontSize = 'calc(44*var(--u))';
    }
    else if (role === 'hunter') {
        t.innerHTML = 'Gagalkan Ngepet!<br>Senter Babi, pasang garam<br>& hancurkan minyak.';
        ic.textContent = '🔦';
        ic.style.fontSize = 'calc(42*var(--u))';
    }
    else {
        t.innerHTML = 'Hindari ketahuan<br>sampai berhasil ngepet!';
        ic.innerHTML = '<img src="assets/icons/pig.svg" alt="" width="42" style="width:calc(62*var(--u))">';
        ic.style.fontSize = '';
    }
}
function roleNameId(role) { return role === 'babi' ? 'Babi' : role === 'penjaga' ? 'Penjaga Lilin' : 'Hunter'; }
// Server URL priority: ?ws= query > MP_PROD_WS_URL (src/game.ts) > localStorage > local default.
function defaultWsUrl() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (local && location.port === '8787')
        return `${proto}//${location.host}/ws`;
    if (local)
        return `ws://${location.hostname}:8787/ws`;
    return '';
}
function mpUrlValue() {
    const q = new URLSearchParams(location.search).get('ws');
    if (q) {
        try {
            localStorage.setItem('babi-mp-url', q);
        }
        catch (_) { }
        return q;
    }
    if (MP_PROD_WS_URL)
        return MP_PROD_WS_URL;
    try {
        const saved = localStorage.getItem('babi-mp-url');
        if (saved)
            return saved;
    }
    catch (_) { }
    return defaultWsUrl();
}
function mpNameValue() {
    try {
        let n = localStorage.getItem('babi-mp-name');
        if (!n) {
            n = 'Pemain' + Math.floor(100 + Math.random() * 900);
            localStorage.setItem('babi-mp-name', n);
        }
        return n;
    }
    catch (_) {
        return 'Pemain';
    }
}
function mpSetStatus(text) { const s = document.getElementById('mpstatus'); if (s)
    s.textContent = text; }
function mpClearUI() {
    document.body.classList.remove('mp', 'mp-babi', 'mp-penjaga', 'mp-hunter');
    const rb = document.getElementById('rolebadge'), cd = document.getElementById('cd');
    if (rb)
        rb.style.display = 'none';
    if (cd)
        cd.style.display = 'none';
    const al = document.getElementById('actlabel');
    if (al)
        al.textContent = 'Ngepet';
    const ab = document.getElementById('act');
    if (ab)
        ab.classList.remove('cool');
    const db = document.getElementById('dash');
    if (db)
        db.classList.remove('cool');
    candleHudEl.textContent = '';
    candleHudEl.className = '';
    setObjective('babi');
    pigCloak.visible = false;
    pig.visible = true;
    ritualHudEl.classList.remove('show');
    document.body.classList.remove('ritual');
    ritualMarker.visible = false;
    clearMPProps();
    clearMPLabels();
}
function mpReset() {
    unlockCursorForUI();
    prepSeq++;
    prepPending = false;
    hideLoading();
    clearInterval(mpBreakTimer);
    mpBreakTimer = 0;
    voiceDisable(false);
    voice.remoteState.clear();
    chatUnread = 0;
    setChatOpen(false);
    updateChatToggle();
    clearMPLabels();
    mp = null;
    mpFocus = null;
    mode = 'single';
    state = 'menu';
    scene.fog.near = 20;
    scene.fog.far = 55;
    mpClearUI();
    stopAmbience();
    refreshOnline();
    applyPigLook(myLook.pig);
    runBtnLocked = false;
    paintStaminaHud(false, 1, false);
    for (const k in keys)
        keys[k] = false;
    setRun(false);
    act = false;
    joy.x = joy.y = 0;
    knob.style.transform = '';
}
function mpMenu(status = '') {
    if (typeof status !== 'string')
        status = ''; // never show a DOM event (e.g. PointerEvent) as status text
    state = 'menu';
    mode = 'single';
    mpClearUI();
    openScreen('sub', 'Multiplayer', '4 pemain, 2 tim seru: Tim Babi vs 2 Hunter!\n\n🐷 Babi: curi 5 rumah tanpa ketahuan—bisa jadi bayangan & dash!\n🕯️ Penjaga Lilin (tim Babi): jaga lilin tetap menyala, isi minyak & redam angin.\n🔦 Hunter: sorot Babi dengan senter, pasang jebakan garam, hancurkan kaleng minyak.\n\nPeta baru tiap ronde! Chat & voice chat di kanan atas.');
    const form = el('div', 'mpform');
    const r1 = el('label', 'mprow', 'Nama', form);
    const nameIn = document.createElement('input');
    nameIn.id = 'mpname';
    nameIn.className = 'inp';
    nameIn.maxLength = 16;
    nameIn.value = mpNameValue();
    r1.appendChild(nameIn);
    const st = el('p', 'mpstatus', status || 'Cari lawan otomatis, atau buat/gabung room privat (butuh 4 pemain).');
    st.id = 'mpstatus';
    button('Cari Lawan (Matchmaking)', () => mpStartFromForm('queue'), 'on');
    button('Buat Room Privat', () => mpStartFromForm('create'));
    const row = el('div', 'row');
    const codeIn = document.createElement('input');
    codeIn.id = 'mpcode';
    codeIn.className = 'inp code';
    codeIn.maxLength = 4;
    codeIn.placeholder = 'KODE';
    row.appendChild(codeIn);
    button('Gabung Room', () => mpStartFromForm('join'), '', row);
    button('Kembali', () => { mpCloseSocket(); mpReset(); home(); });
}
function mpStartFromForm(action) {
    const nameIn = document.getElementById('mpname');
    const codeIn = document.getElementById('mpcode');
    const name = ((nameIn && nameIn.value) || '').trim().slice(0, 16) || 'Pemain';
    const url = mpUrlValue().trim();
    if (!url) {
        mpSetStatus('Server multiplayer belum diatur. Isi MP_PROD_WS_URL di src/game.ts atau buka dengan ?ws=wss://server-kamu/ws.');
        return;
    }
    if (!/^wss?:\/\/\S+$/i.test(url)) {
        mpSetStatus('URL server tidak valid (harus diawali ws:// atau wss://).');
        return;
    }
    let code = '';
    if (action === 'join') {
        code = ((codeIn && codeIn.value) || '').trim().toUpperCase();
        if (code.length !== 4) {
            mpSetStatus('Masukkan kode room 4 huruf/angka.');
            return;
        }
    }
    try {
        localStorage.setItem('babi-mp-name', name);
    }
    catch (_) { }
    enterFullscreen(); // joining/creating/queuing from a button click switches to fullscreen
    mpConnect(url, name, action, code);
}
function mpConnect(url, name, action, code = '') {
    mpCloseSocket();
    mpChatLog = [];
    chatUnread = 0;
    setChatOpen(false);
    updateChatToggle();
    renderChat();
    voicePrepareTurn(url);
    let ws;
    try {
        ws = new WebSocket(url);
    }
    catch (_) {
        mpFail('URL server tidak valid.');
        return;
    }
    mpWs = ws;
    mpIntentional = false;
    let opened = false;
    const timer = setTimeout(() => { if (!opened && ws === mpWs) {
        try {
            ws.close();
        }
        catch (_) { }
        mpFail('Tidak bisa terhubung ke ' + url + '. Jalankan server (node server/server.js) atau isi URL server yang benar.');
    } }, 7000);
    ws.onopen = () => {
        opened = true;
        clearTimeout(timer);
        if (ws !== mpWs)
            return;
        const lookMsg = { name, pig: myLook.pig, shirt: myLook.shirt };
        ws.send(JSON.stringify(action === 'join' ? { t: 'join', code, ...lookMsg } : action === 'create' ? { t: 'create', ...lookMsg } : { t: 'queue', ...lookMsg }));
        showMPWaiting(action === 'queue' ? 'Mencari lawan…' : action === 'create' ? 'Membuat room…' : 'Bergabung ke room ' + code + '…', action === 'queue' ? 'Matchmaking otomatis: 4 pemain = Tim Babi (1 Babi + 1 Penjaga Lilin) vs 2 Hunter.' : 'Menyambung ke server…');
    };
    ws.onmessage = (ev) => { if (ws !== mpWs)
        return; let m; try {
        m = JSON.parse(String(ev.data));
    }
    catch (_) {
        return;
    } handleMP(m); };
    ws.onclose = () => {
        if (ws !== mpWs)
            return;
        clearTimeout(timer);
        mpWs = null;
        if (!mpIntentional)
            mpFail((opened ? 'Koneksi ke server terputus.' : 'Tidak bisa terhubung ke ' + url + '.') + ' Jalankan server (node server/server.js) atau periksa MP_PROD_WS_URL di src/game.ts atau ?ws=.');
    };
    ws.onerror = () => { };
}
function mpCloseSocket() {
    if (voice.active || voice.localStream)
        voiceDisable(true);
    const ws = mpWs;
    mpWs = null;
    mpIntentional = true;
    if (ws) {
        try {
            if (ws.readyState === 1)
                ws.send(JSON.stringify({ t: 'leave' }));
        }
        catch (_) { }
        try {
            ws.close();
        }
        catch (_) { }
    }
}
function mpFail(msg) {
    const ws = mpWs;
    mpWs = null;
    mpIntentional = true;
    if (ws) {
        try {
            ws.close();
        }
        catch (_) { }
    }
    mpReset();
    mpMenu(msg);
}
function leaveMP() { mpCloseSocket(); mpReset(); home(); }
function showMPWaiting(title, text) {
    openScreen('sub', title, text);
    const st = el('p', 'mpstatus', 'Menunggu server…');
    st.id = 'mpstatus';
    button('Batal', () => { mpCloseSocket(); mpReset(); mpMenu(); });
}
function showMPQueue(count, needed) {
    openScreen('sub', 'Mencari lawan…', `Pemain di antrean: ${count}/${needed}.`);
    const st = el('p', 'mpstatus', 'Matchmaking otomatis: 4 pemain = Tim Babi (1 Babi + 1 Penjaga Lilin) vs 2 Hunter.');
    st.id = 'mpstatus';
    button('Batal', () => { mpCloseSocket(); mpReset(); mpMenu(); });
}
function showMPRoom(m) {
    openScreen('sub', 'Room ' + m.code, `Menunggu pemain ${m.players.length}/${m.needed}. Bagikan kode room ke teman.`);
    const st = el('p', 'mpstatus', 'Room privat · kode: ' + m.code);
    st.id = 'mpstatus';
    const list = el('div', 'mplist');
    for (const p of m.players)
        el('div', 'mpitem', p.name + (p.id === m.you ? ' (kamu)' : '') + (p.id === m.host ? ' 👑' : ''), list);
    button('Keluar Room', () => { mpCloseSocket(); mpReset(); mpMenu(); });
}
function handleMP(m) {
    switch (m.t) {
        case 'online':
            setOnlineCount(m.count);
            break;
        case 'queued':
            if (state !== 'mp' && state !== 'mpwait')
                showMPQueue(m.count || 0, m.needed || 4);
            break;
        case 'room':
            if (state !== 'mp' && state !== 'mpwait')
                showMPRoom(m);
            break;
        case 'start':
            startMultiplayer(m);
            break;
        case 'snap':
            if (mp && (state === 'mp' || state === 'mpwait'))
                applyMPSnapshot(m);
            break;
        case 'over':
            if (mp)
                handleMPOver(m);
            break;
        case 'trap': {
            const M = mp;
            if (!M)
                break;
            M.trapFlashUntil = performance.now() + 2800;
            if (typeof m.x === 'number' && typeof m.z === 'number')
                M.ping = { x: m.x, z: m.z };
            play(sounds.alert);
            break;
        }
        case 'chat':
            mpChatLog.push({ id: String(m.id || ''), name: String(m.name || 'Pemain').slice(0, 16), role: m.role === 'babi' ? 'babi' : m.role === 'penjaga' ? 'penjaga' : '', text: String(m.text || '').slice(0, 160) });
            if (mpChatLog.length > 80)
                mpChatLog.shift();
            renderChat();
            if (!chatEl.classList.contains('open') && mp && String(m.id || '') !== mp.myId) {
                chatUnread++;
                updateChatToggle();
            }
            break;
        case 'voice':
            handleVoiceSignal(m);
            break;
        case 'trapno':
            if (mp)
                mp.trapDenyUntil = performance.now() + 2000;
            break;
        case 'oilbust': {
            const M = mp;
            if (!M)
                break;
            M.oilFlashUntil = performance.now() + 2600;
            if (typeof m.x === 'number' && typeof m.z === 'number')
                spawnOilBurst(m.x, m.z);
            play(sounds.alert);
            break;
        }
        case 'cancelled':
            mpFail(m.reason || 'Permainan dibatalkan.');
            break;
        case 'error':
            mpFail(m.msg || 'Terjadi kesalahan.');
            break;
    }
}
async function startMultiplayer(msg) {
    enterFullscreen(); // switch to fullscreen when a multiplayer round starts (retried on next click if browser needs a gesture)
    const token = ++prepSeq;
    const recvAt = performance.now();
    prepPending = true;
    clearInterval(mpBreakTimer);
    mpBreakTimer = 0;
    mode = 'multi';
    clearMPLabels();
    const MPW = BABI_WORLD.MP;
    // Hunters have shorter vision (more fog of war): the pig & keeper can see further.
    scene.fog.near = msg.you.role === 'hunter' ? 4.5 : 9;
    scene.fog.far = msg.you.role === 'hunter' ? 19 : 32;
    showLoading('Menyiapkan ronde ' + (msg.round || 1) + '…', (LEVELS[msg.level] ? LEVELS[msg.level].name : '') + ' · peta acak', 14);
    await prepYield(24);
    if (token !== prepSeq)
        return;
    level = msg.level;
    build(msg.level, false, typeof msg.seed === 'number' ? msg.seed : undefined);
    for (const h of houses) {
        h.done = false;
        h.mark.visible = true;
    }
    time = got = alarm = prog = peak = 0;
    spotted = false;
    camYaw = 0;
    camPitch = 0.25;
    camDist = 4.6;
    curDist = 4.6;
    drags.clear();
    pig.position.set(0, 0, 0);
    pig.rotation.y = 0;
    pigCloak.visible = false;
    pig.visible = true;
    if (pigRig)
        pigRig.play('Idle', 0);
    const M = {
        ws: mpWs, myId: msg.you.id, role: msg.you.role, slot: msg.you.slot, code: msg.code, level: msg.level,
        quota: msg.quota, duration: msg.duration, round: msg.round || 1,
        score: { babi: (msg.score && msg.score.babi) || 0, hunter: (msg.score && msg.score.hunter) || 0 },
        players: [], local: null, cdUntil: recvAt + (msg.countdown || 3000), cdShown: -1,
        sendAcc: 0, time: 0, alarm: 0, got: 0, prog: 0, stealHouse: -1, stolen: houses.map(() => false), seen: false, heard: false, sight: [0, 0, 0, 0], hear: [0, 0, 0, 0], over: false,
        flame: 100, oil: 1, oilActive: MPW.oilSpots.map(() => 1), gust: false, gustLeft: 0, frenzy: false, trace: 0,
        traps: [], ping: null, dashUntil: 0, dashReadyAt: 0, dashSend: false, trapReadyAt: 0, actPrev: false, trapFlashUntil: 0, trapDenyUntil: 0, oilFlashUntil: 0,
        stamina: 1, sprintLock: false
    };
    mp = M;
    let babiPigColor = null;
    for (const p of msg.players) {
        const isPig = p.role === 'babi';
        const pShirt = typeof p.shirt === 'number' ? (p.shirt & 0xffffff) : myLook.shirt;
        const pPig = typeof p.pig === 'number' ? (p.pig & 0xffffff) : myLook.pig;
        if (isPig)
            babiPigColor = pPig;
        let avatar, rig = null, cone = null;
        if (isPig) {
            avatar = pig;
            avatar.position.set(p.spawn.x, 0, p.spawn.z);
            avatar.rotation.y = 0;
        }
        else {
            const h = p.role === 'penjaga' ? makeKeeper(pShirt) : makeHunter(pShirt);
            avatar = h.g;
            rig = h.rig;
            cone = h.cone;
            avatar.position.set(p.spawn.x, 0, p.spawn.z);
            avatar.rotation.y = 0;
        }
        // Fog of war: no nametag for the pig; teammate names only show up close and are occluded by walls.
        let label = null;
        if (!isPig && p.id !== msg.you.id) {
            label = makeLabel(p.name, p.role === 'penjaga' ? '#ffe6a8' : '#ffe08a');
            label.position.y = 2.4;
            avatar.add(label);
            label.visible = false;
        }
        M.players.push({ id: p.id, slot: p.slot, name: p.name, role: p.role, color: p.color, pig: pPig, shirt: pShirt, spawn: p.spawn, x: p.spawn.x, z: p.spawn.z, r: 0, tx: p.spawn.x, tz: p.spawn.z, tr: 0, act: false, run: false, moving: false, carry: false, hidden: false, stun: 0, avatar, rig, cone, label, isPig, walk: 0 });
    }
    // the babi player's chosen fur colour is shown to every client (tint applied to the BoarFur material)
    applyPigLook(babiPigColor != null ? babiPigColor : myLook.pig);
    M.local = M.players.find(p => p.id === M.myId) || null;
    mpFocus = M.local ? M.local.avatar : pig;
    document.body.classList.add('mp', M.role === 'babi' ? 'mp-babi' : M.role === 'penjaga' ? 'mp-penjaga' : 'mp-hunter');
    $('menu').hidden = true;
    document.body.classList.remove('inmenu');
    roleBadge.textContent = roleTitle(M.role) + ' · Room ' + M.code;
    roleBadge.style.display = 'block';
    setObjective(M.role);
    cdEl.style.display = 'flex';
    const cdText = M.role === 'babi' ? 'Kamu BABI — curi 5 rumah, sembunyi, tekan F untuk dash!'
        : M.role === 'penjaga' ? 'Kamu PENJAGA LILIN (tim Babi) — jaga nyala lilin di altar tengah kampung!'
            : 'Kamu HUNTER — sorot Babi dengan senter, pasang jebakan garam & hancurkan kaleng minyak!';
    $('cdrole').textContent = cdText + ` · Ronde ${M.round}`;
    $('actlabel').textContent = M.role === 'babi' ? 'Ngepet' : M.role === 'penjaga' ? 'Rawat' : 'Garam';
    $('series').textContent = `Ronde ${M.round} · 🐷🕯️ ${M.score.babi} - ${M.score.hunter} 🔦`;
    $('hint').textContent = '';
    $('alarm').style.width = '0%';
    $('count').textContent = `Ngepet : 0 / ${M.quota}`;
    $('time').textContent = '00:00';
    buildMPProps();
    updateCandleHud(M);
    $('dash').classList.remove('cool');
    $('act').classList.remove('cool');
    runBtnLocked = false;
    setRun(false);
    paintStaminaHud(M.role === 'babi', 1, false);
    act = false;
    joy.x = joy.y = 0;
    knob.style.transform = '';
    for (const k in keys)
        keys[k] = false;
    state = 'mpwait';
    updateVoiceUI();
    ambience();
    showLoading('Menyiapkan ronde ' + M.round + '…', 'Menyiapkan grafis…', 80);
    await prepYield(0);
    if (token !== prepSeq || mp !== M)
        return;
    warmUpScene(); // compile/upload behind the overlay before the countdown becomes visible
    await prepYield(0);
    if (token !== prepSeq || mp !== M)
        return;
    ldFillEl.style.width = '100%';
    prepPending = false;
    last = performance.now();
    hideLoading();
}
function applyMPSnapshot(m) {
    const M = mp;
    if (!M || M.over)
        return;
    const prevSeen = M.seen, prevGot = M.got, prevSelf = !!M.sight[M.slot], prevGust = M.gust, prevFrenzy = M.frenzy, prevProg = M.prog;
    M.time = m.tm || 0;
    M.alarm = m.al || 0;
    M.got = m.got || 0;
    M.prog = m.pr || 0;
    M.stealHouse = typeof m.nh === 'number' ? m.nh : -1;
    M.sight = Array.isArray(m.si) ? m.si : [0, 0, 0, 0];
    M.hear = Array.isArray(m.he) ? m.he : [0, 0, 0, 0];
    M.seen = M.sight.some((v) => !!v);
    M.heard = M.hear.some((v) => !!v);
    const selfSeen = !!M.sight[M.slot];
    if (typeof m.fl === 'number')
        M.flame = m.fl;
    if (typeof m.ol === 'number')
        M.oil = m.ol;
    if (Array.isArray(m.of))
        M.oilActive = m.of;
    M.gust = !!m.gu;
    M.gustLeft = Number(m.gx) || 0;
    M.frenzy = !!m.fz;
    M.trace = Number(m.tc) || 0;
    M.traps = Array.isArray(m.tr) ? m.tr : [];
    M.ping = Array.isArray(m.pg) ? { x: m.pg[0], z: m.pg[1] } : null;
    if (typeof m.sta === 'number' && isFinite(m.sta)) {
        M.stamina = Math.max(0, Math.min(1, m.sta));
        if (M.stamina <= 0)
            M.sprintLock = true;
        else if (M.sprintLock && M.stamina >= 0.999)
            M.sprintLock = false;
    }
    if (Array.isArray(m.st)) {
        M.stolen = m.st;
        for (let i = 0; i < houses.length && i < m.st.length; i++) {
            houses[i].done = !!m.st[i];
            houses[i].mark.visible = !m.st[i];
        }
    }
    if (Array.isArray(m.p)) {
        for (const p of M.players) {
            const s = m.p[p.slot];
            if (!s)
                continue;
            p.tx = s[0];
            p.tz = s[1];
            p.tr = s[2];
            p.act = !!s[3];
            p.run = !!s[4];
            p.moving = !!s[5];
            p.carry = !!s[6];
            p.hidden = !!s[7];
            p.stun = Number(s[8]) || 0;
            if (p === M.local && Math.hypot(p.x - p.tx, p.z - p.tz) > 2.5) {
                p.x = p.tx;
                p.z = p.tz;
                p.r = p.tr;
                if (p.role === 'babi') {
                    pig.position.x = p.x;
                    pig.position.z = p.z;
                    pig.rotation.y = p.r;
                }
                else {
                    p.avatar.position.x = p.x;
                    p.avatar.position.z = p.z;
                }
            }
        }
    }
    syncMPProps(M);
    if (M.gust && !prevGust)
        play(sounds.alert);
    if (M.frenzy && !prevFrenzy)
        play(sounds.oink);
    if (M.role === 'hunter' && M.prog > 0 && prevProg <= 0)
        play(sounds.alert);
    if (M.role === 'babi' ? (M.seen && !prevSeen) : (selfSeen && !prevSelf))
        play(sounds.alert);
    if (M.got > prevGot)
        play(sounds.coin);
}
function handleMPOver(m) {
    const M = mp;
    if (!M || M.over)
        return;
    unlockCursorForUI();
    M.over = true;
    state = 'end';
    stopAmbience();
    play(sounds.oink);
    cdEl.style.display = 'none';
    $('hint').textContent = '';
    ritualHudEl.classList.remove('show');
    document.body.classList.remove('ritual');
    ritualMarker.visible = false;
    if (m.score)
        M.score = { babi: m.score.babi || 0, hunter: m.score.hunter || 0 };
    if (m.round)
        M.round = m.round;
    $('series').textContent = `Ronde ${M.round} · 🐷🕯️ ${M.score.babi} - ${M.score.hunter} 🔦`;
    // Tim Babi = Babi + Penjaga Lilin (the keeper is on the pig's team)
    const onPigTeam = M.role === 'babi' || M.role === 'penjaga', won = (m.winner === 'babi') === onPigTeam;
    const title = m.winner === 'babi' ? 'Babi & Penjaga Menang!' : 'Hunter Menang!';
    const final = !!m.final;
    openScreen('end', title, [
        m.reason || '',
        `Rumah dicuri: ${m.got}/${m.quota} · Waktu ${fmtTime(m.time || 0)}`,
        `${won ? 'Tim kamu menang! 🎉' : 'Tim kamu kalah.'} (Kamu ${roleNameId(M.role)})`,
        `Skor seri — Tim Babi ${M.score.babi} : ${M.score.hunter} Tim Hunter (Ronde ${M.round})`
    ].join('\n'));
    clearInterval(mpBreakTimer);
    mpBreakTimer = 0;
    if (final) {
        button('Kembali ke Menu', () => { mpCloseSocket(); mpReset(); home(); }, 'on');
    }
    else {
        const info = el('p', 'mpstatus', `Ronde ${M.round + 1} dimulai otomatis — peran diacak ulang.`);
        info.id = 'nextround';
        const until = performance.now() + (m.breakMs || 6000);
        mpBreakTimer = window.setInterval(() => {
            if (state !== 'end' || mp !== M || !M.over) {
                clearInterval(mpBreakTimer);
                mpBreakTimer = 0;
                return;
            }
            const left = Math.max(0, Math.ceil((until - performance.now()) / 1000));
            info.textContent = left > 0 ? `Ronde ${M.round + 1} mulai dalam ${left}… (peran diacak ulang)` : 'Memulai ronde berikutnya…';
        }, 150);
        button('Keluar ke Menu', () => { mpCloseSocket(); mpReset(); home(); });
    }
}
function tryDash() {
    const M = mp;
    if (!M || state !== 'mp' || M.role !== 'babi' || !M.local)
        return;
    const now = performance.now();
    if (now < M.dashReadyAt || M.local.stun > 0 || act || keys.Space)
        return;
    M.dashUntil = now + 420; // keep in sync with server DASH_MS (longer dash distance)
    M.dashReadyAt = now + (M.frenzy ? 2500 : 4000);
    M.dashSend = true;
}
function trapSiteBlocked(x, z) {
    // No salt traps on/around the yellow Ngepet capture circle of an un-stolen house (same rule as the server).
    const clr = Number(BABI_WORLD.MP && BABI_WORLD.MP.trapSiteClearance) || 2.2;
    return houses.some(h => !h.done && Math.hypot(h.x - x, h.z - z) < clr);
}
function updateMP(dt) {
    const M = mp;
    if (!M || !M.local || state !== 'mp')
        return;
    const MPW = BABI_WORLD.MP;
    const me = M.local, isPig = me.role === 'babi', isKeeper = me.role === 'penjaga';
    const nowP = performance.now();
    const side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
    const fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
    camYaw += ((keys.KeyQ ? 1 : 0) - (keys.KeyE ? 1 : 0)) * 2 * dt;
    if (M.stamina <= 0)
        M.sprintLock = true;
    else if (M.sprintLock && M.stamina >= 0.999)
        M.sprintLock = false;
    const wantRun = run || keys.ShiftLeft || keys.ShiftRight;
    const running = wantRun && !M.sprintLock && M.stamina > 0;
    const using = act || keys.Space;
    const dashing = isPig && nowP < M.dashUntil;
    const stunned = isPig && me.stun > 0;
    const stealing = isPig && using && !dashing;
    const base = isPig ? (M.frenzy ? 8.1 * 1.25 : 8.1) : isKeeper ? 4.32 : 4.56; // pig x1.5; villager/human run x1.2 (keeper 3.6->4.32, hunter 3.8->4.56)
    const walk = isPig ? 3.6 : isKeeper ? 3.0 : 3.12; // pig walk x1.5; villager/human walk x1.2
    const speed = isPig && (stealing || stunned) ? 0 : dashing ? base * 2.0 : running ? base : walk; // keep in sync with server DASH_MULT
    const len = Math.hypot(side, fwd), amount = Math.min(1, len);
    let mx = 0, mz = 0;
    if (len > 0.1) {
        mx = (-Math.sin(camYaw) * fwd + Math.cos(camYaw) * side) / len;
        mz = (-Math.cos(camYaw) * fwd - Math.sin(camYaw) * side) / len;
    }
    else if (dashing && isPig) {
        // dash in facing direction when no stick input
        mx = -Math.sin(pig.rotation.y);
        mz = -Math.cos(pig.rotation.y);
    }
    const moving = (len > 0.1 || (dashing && isPig)) && speed > 0;
    if (isPig) {
        if (running && moving)
            M.stamina = Math.max(0, M.stamina - dt / STAMINA_SPRINT_SEC);
        else
            M.stamina = Math.min(1, M.stamina + dt / STAMINA_RECOVER_SEC);
        if (M.stamina <= 0)
            M.sprintLock = true;
        else if (M.sprintLock && M.stamina >= 0.999)
            M.sprintLock = false;
        setRunLocked(M.sprintLock);
        paintStaminaHud(true, M.stamina, M.sprintLock);
    }
    else {
        setRunLocked(false);
        paintStaminaHud(false, 1, false);
    }
    const nx = me.x + mx * (len > 0.1 ? amount : 1) * speed * dt, nz = me.z + mz * (len > 0.1 ? amount : 1) * speed * dt;
    if (!hit(nx, me.z, 0.45) && Math.abs(nx) < bounds.x)
        me.x = nx;
    if (!hit(me.x, nz, 0.45) && nz < 6 && nz > bounds.z)
        me.z = nz;
    if (moving)
        me.walk += dt * speed * 4;
    if (isPig) {
        if (moving) {
            const diff = Math.atan2(-mx, -mz) - pig.rotation.y;
            pig.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 10);
        }
        pig.position.x = me.x;
        pig.position.z = me.z;
        me.r = pig.rotation.y;
        if (pigRig) {
            const pigAnim = stunned ? 'Idle' : stealing ? 'Act' : dashing ? 'Run' : moving ? (running ? 'Run' : 'Walk') : 'Idle';
            pigRig.play(pigAnim, 0.14, pigAnim === 'Walk' ? 1.05 : 1);
        }
    }
    else {
        me.r = camYaw;
        me.avatar.position.set(me.x, 0, me.z);
        me.avatar.rotation.y = camYaw;
        if (me.rig) {
            const anim = moving ? (running ? 'Run' : 'Walk') : 'Idle';
            me.rig.play(anim, 0.16, running ? 1.05 : 1.15);
            me.rig.update(dt);
        }
    }
    // local action press edges (hunter: salt trap local cooldown display; blocked around house capture marks)
    if (me.role === 'hunter' && using && !M.actPrev && nowP >= M.trapReadyAt) {
        if (trapSiteBlocked(me.x, me.z))
            M.trapDenyUntil = nowP + 2000;
        else
            M.trapReadyAt = nowP + 7000;
    }
    M.actPrev = using;
    for (const p of M.players) {
        if (p === me)
            continue;
        const a = p.avatar, k = 1 - Math.exp(-14 * dt);
        const dx = p.tx - p.x, dz = p.tz - p.z, dist = Math.hypot(dx, dz);
        p.x += dx * k;
        p.z += dz * k;
        let dr = p.tr - p.r;
        dr = Math.atan2(Math.sin(dr), Math.cos(dr));
        p.r += dr * k;
        a.position.x = p.x;
        a.position.z = p.z;
        a.rotation.y = p.r;
        if (dist > 0.02)
            p.walk += dt * 10;
        if (p.isPig) {
            // remote pig: the pig's own client steers the shared pig model; teammates/hunters only animate it from snapshots
            if (!isPig && pigRig) {
                const pigAnim = p.act ? 'Act' : p.moving ? (p.run ? 'Run' : 'Walk') : 'Idle';
                pigRig.play(pigAnim, 0.16, pigAnim === 'Walk' ? 1.05 : 1);
            }
        }
        else if (p.rig) {
            const anim = p.moving ? (p.run ? 'Run' : 'Walk') : 'Idle';
            p.rig.play(anim, 0.16, p.run ? 1.05 : 1.15);
            p.rig.update(dt);
        }
        if (p.cone)
            p.cone.material.color.set(p.role === 'penjaga' ? 0xffc46b : M.sight[p.slot] ? 0xff3b30 : 0xffe08a);
        if (p.label)
            p.label.visible = Math.hypot(p.x - me.x, p.z - me.z) < 10;
    }
    if (!isPig && me.cone)
        me.cone.material.color.set(isKeeper ? 0xffc46b : M.sight[me.slot] ? 0xff3b30 : 0xffe08a);
    // Shadow cloak: while active the pig is completely invisible to Hunters (world avatar hidden for them too).
    if (M.role === 'hunter') {
        const rp = M.players.find(p => p.isPig);
        pig.visible = !(rp && rp.hidden);
        pigCloak.visible = false;
    }
    else {
        pig.visible = true;
        pigCloak.visible = M.players.some(p => p.isPig && p.hidden);
    }
    // Ngepet ritual indicator for Hunters: pulsing crimson beacon + HUD badge at the house being robbed
    const ritualOn = M.role === 'hunter' && M.prog > 0 && M.stealHouse >= 0 && !!houses[M.stealHouse] && !houses[M.stealHouse].done;
    if (ritualOn) {
        const hh = houses[M.stealHouse];
        ritualMarker.visible = true;
        ritualMarker.position.set(hh.x, 0, hh.z);
        ritualHudEl.textContent = `🩸 RITUAL NGEPET! ${Math.round(M.prog * 100)}% · cari sumbernya!`;
        ritualHudEl.classList.add('show');
        document.body.classList.add('ritual');
    }
    else {
        ritualMarker.visible = false;
        ritualHudEl.classList.remove('show');
        document.body.classList.remove('ritual');
    }
    M.sendAcc += dt;
    if (M.sendAcc >= 0.05) {
        M.sendAcc %= 0.05;
        me.act = using;
        if (M.ws.readyState === 1)
            M.ws.send(JSON.stringify({
                t: 'input', x: +me.x.toFixed(3), z: +me.z.toFixed(3), r: +me.r.toFixed(3),
                a: using ? 1 : 0, run: running ? 1 : 0, d: M.dashSend ? 1 : 0
            }));
        M.dashSend = false;
    }
    $('dash').classList.toggle('cool', isPig && (nowP < M.dashReadyAt || stunned));
    $('act').classList.toggle('cool', me.role === 'hunter' && nowP < M.trapReadyAt);
    $('alarm').style.width = Math.round(M.alarm * 100) + '%';
    $('count').textContent = `Ngepet : ${M.got} / ${M.quota}`;
    $('time').textContent = fmtTime(M.time);
    const near = isPig ? houses.find(h => !h.done && Math.hypot(h.x - me.x, h.z - me.z) < 1.3) : null;
    const nearCandle = Math.hypot(me.x - MPW.candle.x, me.z - MPW.candle.z) < MPW.candleRadius;
    const selfSeen = !!M.sight[me.slot], selfHeard = !!M.hear[me.slot];
    let oilNear = 99, anyOilActive = false;
    for (let oi = 0; oi < MPW.oilSpots.length; oi++) {
        if (M.oilActive[oi] === 0)
            continue;
        anyOilActive = true;
        const od = Math.hypot(MPW.oilSpots[oi].x - me.x, MPW.oilSpots[oi].z - me.z);
        if (od < oilNear)
            oilNear = od;
    }
    let hint = '';
    if (isPig) {
        if (stunned)
            hint = 'Kena jebakan garam! Terjebak!';
        else if (M.frenzy)
            hint = 'LILIN PADAM — FRENZY! Cepat curi!';
        else if (M.seen)
            hint = 'Kamu terlihat! Sembunyi!';
        else if (M.heard)
            hint = 'Lari itu berisik!';
        else if (near && (stealing || M.prog > 0))
            hint = `Ngepet… ${Math.floor(M.prog * 100)}%`;
        else if (near)
            hint = 'Tahan Ngepet';
        else if (me.hidden)
            hint = 'Menyamar jadi bayangan…';
        else if (M.trace >= 0.45)
            hint = 'Jejak mistismu makin kuat!';
        else if (M.sprintLock)
            hint = 'Stamina habis! Pulih ' + Math.ceil((1 - M.stamina) * STAMINA_RECOVER_SEC) + ' dtk';
        else if (M.flame <= 0)
            hint = 'Lilin padam…';
    }
    else if (isKeeper) {
        if (M.flame <= 0) {
            if (M.oil > 0)
                hint = nearCandle ? 'Tekan Rawat untuk menyalakan lilin!' : 'Lilin padam! Kembali ke altar!';
            else
                hint = 'Lilin padam! Tunggu minyak — hanya Penjaga yang bisa menyalakan!';
        }
        else if (M.gust) {
            hint = nearCandle && using ? 'Menahan angin — lilin aman…' : 'Angin kencang! Tahan Rawat di dekat lilin!';
        }
        else if (M.oilFlashUntil > nowP)
            hint = 'Hunter menghancurkan minyak! Cepat amankan sisanya!';
        else if (M.oil <= 0 && !anyOilActive)
            hint = 'Semua minyak dihancurkan! Tunggu respawn...';
        else if (M.oil <= 0)
            hint = 'Minyak habis — ambil minyak di titik hijau!';
        else if (nearCandle && M.oil > 0 && M.flame < 90)
            hint = nearCandle && me.carry ? 'Antar minyak ke lilin!' : 'Tekan Rawat untuk isi minyak';
        else if (me.carry)
            hint = 'Bawa minyak ke lilin di tengah kampung!';
        else if (oilNear < 4.2)
            hint = 'Dekati kaleng minyak untuk mengambilnya!';
        else if (!nearCandle)
            hint = 'Jaga lilin di tengah kampung!';
    }
    else {
        if (selfSeen)
            hint = 'Melihat babi! Terus sorot!';
        else if (M.trapFlashUntil > nowP)
            hint = 'Jebakan garam kena! Babi di dekat titik merah!';
        else if (selfHeard)
            hint = 'Dengar langkah babi di dekatmu!';
        else if (M.oilFlashUntil > nowP)
            hint = 'Kaleng minyak dihancurkan!';
        else if (M.trapDenyUntil > nowP || (trapSiteBlocked(me.x, me.z) && nowP >= M.trapReadyAt))
            hint = 'Tidak bisa pasang garam di dekat lingkaran rumah!';
        else if (oilNear < 4.5)
            hint = 'Dekati kaleng minyak untuk menghancurkannya!';
        else if (M.got > 0)
            hint = `Babi sudah mencuri ${M.got}/${M.quota} rumah!`;
        else if (nowP >= M.trapReadyAt)
            hint = 'Tekan Garam untuk pasang jebakan';
    }
    $('hint').textContent = hint;
}
// third-person orbit camera: drag to look around, wheel to zoom
let camYaw = 0, camPitch = 0.25, camDist = 4.6, curDist = 4.6;
const drags = new Map(), view = R.domElement;
view.style.touchAction = 'none';
// ---- desktop pointer lock: mouse-look for the third-person camera (touch keeps drag-to-look) ----
const PLOCK_SENS_X = 0.0024, PLOCK_SENS_Y = 0.0019;
function pointerLockElement() { return document.pointerLockElement || document.webkitPointerLockElement || null; }
function isPointerLocked() { return !!view && pointerLockElement() === view; }
function pointerLockSupported() { return !IS_COARSE && !!view && !!(view.requestPointerLock || view.webkitRequestPointerLock); }
function requestPointerLock() {
    if (!pointerLockSupported() || isPointerLocked())
        return;
    try {
        const fn = view.requestPointerLock || view.webkitRequestPointerLock;
        const res = fn.call(view);
        if (res && typeof res.catch === 'function')
            res.catch(() => { });
    }
    catch (_) { }
}
function exitPointerLock() {
    if (!pointerLockElement())
        return;
    try {
        const fn = document.exitPointerLock || document.webkitExitPointerLock;
        if (fn)
            fn.call(document);
    }
    catch (_) { }
}
function unlockCursorForUI() {
    exitPointerLock();
    document.body.classList.remove('plock');
    if (view)
        view.style.cursor = '';
}
document.addEventListener('pointerlockchange', () => {
    const locked = isPointerLocked();
    document.body.classList.toggle('plock', locked);
    if (view)
        view.style.cursor = locked ? 'none' : '';
    if (!locked && state === 'play' && !prepPending)
        pause(); // Esc in single-player releases mouse + pauses
    updatePointerLockPrompt();
});
document.addEventListener('pointerlockerror', () => { updatePointerLockPrompt(); });
document.addEventListener('mousemove', (e) => {
    if (!isPointerLocked())
        return;
    if (state !== 'play' && state !== 'mp')
        return;
    const mx = e.movementX || 0, my = e.movementY || 0;
    if (!mx && !my)
        return;
    camYaw -= mx * PLOCK_SENS_X;
    camPitch = Math.max(-0.05, Math.min(1.1, camPitch + my * PLOCK_SENS_Y));
});
view.addEventListener('click', () => {
    if (IS_COARSE)
        return;
    if (state === 'play' || state === 'mp' || state === 'mpwait') {
        if (chatEl.classList.contains('open'))
            setChatOpen(false);
        enterFullscreen();
        requestPointerLock();
    }
});
view.onpointerdown = (e) => {
    if (isPointerLocked())
        return;
    view.setPointerCapture(e.pointerId);
    drags.set(e.pointerId, [e.clientX, e.clientY]);
};
view.onpointermove = (e) => {
    if (isPointerLocked())
        return;
    const last_ = drags.get(e.pointerId);
    if (!last_ || (state !== 'play' && state !== 'mp'))
        return;
    camYaw -= (e.clientX - last_[0]) * 0.006;
    camPitch = Math.max(-0.05, Math.min(1.1, camPitch + (e.clientY - last_[1]) * 0.004));
    drags.set(e.pointerId, [e.clientX, e.clientY]);
};
view.onpointerup = view.onpointercancel = (e) => drags.delete(e.pointerId);
view.addEventListener('wheel', (e) => { e.preventDefault(); camDist = Math.max(2.5, Math.min(8, camDist + e.deltaY * 0.004)); }, { passive: false });
function update(dt) {
    time += dt;
    const side = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
    const fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
    camYaw += ((keys.KeyQ ? 1 : 0) - (keys.KeyE ? 1 : 0)) * 2 * dt;
    if (pigStamina <= 0)
        pigSprintLock = true;
    else if (pigSprintLock && pigStamina >= 0.999)
        pigSprintLock = false;
    const wantRun = run || keys.ShiftLeft || keys.ShiftRight;
    const running = wantRun && !pigSprintLock && pigStamina > 0, stealing = act || keys.Space;
    const len = Math.hypot(side, fwd), amount = Math.min(1, len), speed = stealing ? 0 : running ? 6.9 : 3.3; // pig walk/run speed x1.5
    let mx = 0, mz = 0;
    if (len > 0.1) {
        mx = (-Math.sin(camYaw) * fwd + Math.cos(camYaw) * side) / len;
        mz = (-Math.cos(camYaw) * fwd - Math.sin(camYaw) * side) / len;
        const diff = Math.atan2(-mx, -mz) - pig.rotation.y;
        pig.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 10);
    }
    const nx = pig.position.x + mx * amount * speed * dt, nz = pig.position.z + mz * amount * speed * dt;
    if (!hit(nx, pig.position.z, 0.45) && Math.abs(nx) < bounds.x)
        pig.position.x = nx;
    if (!hit(pig.position.x, nz, 0.45) && nz < 6 && nz > bounds.z)
        pig.position.z = nz;
    const moving = len > 0.1 && speed > 0;
    if (running && moving)
        pigStamina = Math.max(0, pigStamina - dt / STAMINA_SPRINT_SEC);
    else
        pigStamina = Math.min(1, pigStamina + dt / STAMINA_RECOVER_SEC);
    if (pigStamina <= 0)
        pigSprintLock = true;
    else if (pigSprintLock && pigStamina >= 0.999)
        pigSprintLock = false;
    setRunLocked(pigSprintLock);
    paintStaminaHud(true, pigStamina, pigSprintLock);
    if (moving)
        walk += dt * speed * 4;
    const near = houses.find(h => !h.done && Math.hypot(h.x - pig.position.x, h.z - pig.position.z) < 1.3);
    prog = near && stealing ? prog + dt / 3 : 0;
    if (pigRig) {
        const pigAnim = stealing ? 'Act' : moving ? (running ? 'Run' : 'Walk') : 'Idle';
        pigRig.play(pigAnim, 0.16, pigAnim === 'Walk' ? 1.05 : 1);
    }
    // Single-player "bot awareness": while Ngepet is in progress, guards sense the ritual house and walk over to investigate.
    // The red ritual beacon at the house (same indicator style as MP hunters see) shows where the guards are heading.
    const ritualActive = !!(near && prog > 0.12);
    if (ritualActive) {
        ritualMem = 2.6;
        ritualLastX = near.x;
        ritualLastZ = near.z;
    }
    else
        ritualMem = Math.max(0, ritualMem - dt);
    if (near && prog > 0.02) {
        ritualMarker.visible = true;
        ritualMarker.position.set(near.x, 0, near.z);
    }
    else
        ritualMarker.visible = false;
    if (near && prog >= 1) {
        near.done = true;
        near.mark.visible = false;
        got++;
        prog = 0;
        play(sounds.coin);
    }
    let seen = false, heard = false;
    for (const q of guards) {
        const g = q.g.position, [tx, tz] = q.path[q.i], dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz), s = sees(q);
        const noise = moving && running && Math.hypot(pig.position.x - g.x, pig.position.z - g.z) < 6;
        seen = seen || s;
        heard = heard || noise;
        if (ritualMem > 0)
            q.alert = Math.min(1, q.alert + dt * 2.4);
        else
            q.alert = Math.max(0, q.alert - dt * 0.8);
        let step = false, investigate = false;
        if (s || noise) {
            q.g.rotation.y = Math.atan2(g.x - pig.position.x, g.z - pig.position.z);
            q.alert = 1;
        }
        else if (ritualMem > 0 && q.alert > 0.3) {
            const rdx = ritualLastX - g.x, rdz = ritualLastZ - g.z, rd = Math.hypot(rdx, rdz);
            q.g.rotation.y = Math.atan2(-rdx, -rdz);
            investigate = true;
            if (rd > 3.4) {
                const sp = DIFF[save.diff].speed * 1.25 * dt;
                g.x += rdx / rd * sp;
                g.z += rdz / rd * sp;
                step = true;
            }
        }
        else if (q.wait > 0)
            q.wait -= dt;
        else if (d < 0.15) {
            q.i = (q.i + 1) % q.path.length;
            q.wait = 1.5;
        }
        else {
            q.g.rotation.y = Math.atan2(-dx, -dz);
            g.x += dx / d * DIFF[save.diff].speed * dt;
            g.z += dz / d * DIFF[save.diff].speed * dt;
            step = true;
        }
        q.rig.play(step ? 'Walk' : 'Idle', 0.2, step ? 1.1 : 1);
        q.cone.material.color.set(s ? 0xff3b30 : investigate ? 0xffa14a : 0xffe08a);
    }
    if (seen && !spotted)
        play(sounds.alert);
    spotted = seen;
    alarm = Math.max(0, Math.min(1, alarm + (seen ? DIFF[save.diff].rate : heard ? 0.35 : -0.3) * dt));
    peak = Math.max(peak, alarm);
    $('alarm').style.width = alarm * 100 + '%';
    const guardsAware = ritualMem > 0 && guards.some(q => q.alert > 0.3);
    $('hint').textContent = prog ? `Ngepet… ${Math.floor(prog * 100)}%${guardsAware ? ' · Warga mendekat!' : ''}` : near ? 'Tahan tombol Ngepet' : seen ? 'Kamu terlihat! Sembunyi!' : pigSprintLock ? 'Stamina habis! Tunggu pulih...' : '';
    if (alarm >= 1) {
        state = 'end';
        play(sounds.oink);
        show('Ketahuan!', `Warga menangkapmu. Rumah dicuri: ${got} dari ${LEVELS[level].quota}.`, 'Coba lagi');
    }
    else if (got >= LEVELS[level].quota)
        finish();
}
const look = new THREE.Vector3();
let last = performance.now();
function frame(now) {
    if (prepPending) {
        last = now;
        requestAnimationFrame(frame);
        return;
    } // overlay covers everything while building
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state === 'play')
        update(dt);
    else if (state === 'mp')
        updateMP(dt);
    else if (state === 'mpwait' && mp) {
        const left = mp.cdUntil - now;
        if (left <= 0) {
            state = 'mp';
            cdEl.style.display = 'none';
        }
        else {
            const n = Math.ceil(left / 1000);
            if (mp.cdShown !== n) {
                mp.cdShown = n;
                $('cdnum').textContent = String(n);
            }
        }
    }
    if (pigRig)
        pigRig.update(dt);
    for (const q of guards)
        if (!LOW_POWER || Math.hypot(q.g.position.x - pig.position.x, q.g.position.z - pig.position.z) < 26)
            q.rig.update(dt);
    const focus = mode === 'multi' && mpFocus ? mpFocus : pig;
    const tx = focus.position.x, tz = focus.position.z, flat = Math.cos(camPitch), rise = Math.sin(camPitch);
    const ox = Math.sin(camYaw) * flat, oz = Math.cos(camYaw) * flat;
    let free = camDist; // pull the camera in front of walls
    for (let d = 0.4; d <= camDist; d += 0.2)
        if (1.3 + rise * d < 3.5 && hit(tx + ox * d, tz + oz * d, 0.2)) {
            free = Math.max(0.8, d - 0.3);
            break;
        }
    curDist = free < curDist ? free : curDist + (free - curDist) * 0.08;
    cam.position.set(tx + ox * curDist, Math.max(0.5, 1.3 + rise * curDist), tz + oz * curDist);
    cam.lookAt(look.set(tx, 1.3, tz));
    // ---- atmospheric layer: sky follows camera, twinkling stars, drifting mist, fireflies, light flicker, lightning ----
    skyGroup.position.copy(cam.position);
    if (skyStarMat)
        skyStarMat.opacity = 0.48 + 0.14 * Math.sin(now * 0.0009);
    for (const sp of mistSprites) {
        const u = sp.userData;
        sp.position.x = u.bx + Math.sin(now * 0.00012 + u.ph) * u.amp;
        sp.position.z = u.bz + Math.cos(now * 0.00009 + u.ph) * u.amp * 0.8;
    }
    if (fireflyPoints) {
        const attr = fireflyPoints.geometry.attributes.position;
        for (let i = 0; i < fireflyPhase.length; i++) {
            const p = fireflyPhase[i];
            attr.setXYZ(i, fireflyBase[i * 3] + Math.sin(now * 0.0007 + p) * 0.9, fireflyBase[i * 3 + 1] + Math.sin(now * 0.0011 + p * 1.7) * 0.35, fireflyBase[i * 3 + 2] + Math.cos(now * 0.0006 + p * 1.3) * 0.9);
        }
        attr.needsUpdate = true;
        fireflyPoints.material.opacity = 0.58 + 0.2 * Math.sin(now * 0.0013);
    }
    for (const l of flickerLights) {
        const u = l.userData;
        l.intensity = u.base * (0.82 + 0.11 * Math.sin(now * 0.004 + u.ph) + 0.06 * Math.sin(now * 0.011 + u.ph * 2.3));
    }
    for (let i = mpOilBursts.length - 1; i >= 0; i--) {
        const b = mpOilBursts[i], u = (now - b.start) / 650;
        if (u >= 1) {
            if (b.mesh.parent)
                b.mesh.parent.remove(b.mesh);
            disposeObj(b.mesh);
            mpOilBursts.splice(i, 1);
            continue;
        }
        const sc = 1 + u * 4.5;
        b.mesh.scale.set(sc, sc, 1);
        if (b.mesh.material)
            b.mesh.material.opacity = 0.85 * (1 - u);
    }
    if (now > nextFlash && (state === 'play' || state === 'mp')) {
        nextFlash = now + 8000 + Math.random() * 14000;
        flashUntil = now + 320;
    }
    let flash = 0;
    if (now < flashUntil) {
        const k = Math.max(0, (flashUntil - now) / 320);
        flash = (Math.sin(now * 0.09) > 0.15 ? 1 : 0.3) * k;
    }
    sun.intensity = 0.55 + 0.03 * Math.sin(now * 0.0007) + flash * 1.25;
    hemi.intensity = 0.44 + flash * 0.35;
    if (flash > 0.02) {
        scene.fog.color.copy(flashColor).multiplyScalar(0.12 + flash * 0.35);
        scene.background.copy(scene.fog.color);
    }
    else {
        scene.fog.color.setHex(FOG_COLOR);
        scene.background.setHex(0x05070f);
    }
    // horror heartbeat (faster/louder with alarm; hunters also hear it while a ngepet ritual is underway)
    const heartLvl = state === 'play' ? Math.max(alarm, prog > 0.12 ? 0.42 + prog * 0.25 : 0)
        : (state === 'mp' && mp ? Math.max(mp.alarm, mp.role === 'hunter' && mp.prog > 0 ? 0.45 + mp.prog * 0.3 : 0) : 0);
    if (heartLvl > 0.28) {
        sounds.heart.volume = Math.min(0.8, (heartLvl - 0.2) * 1.05);
        sounds.heart.playbackRate = 1 + Math.max(0, heartLvl - 0.55) * 0.6;
        if (sounds.heart.paused)
            sounds.heart.play().catch(() => { });
    }
    else if (!sounds.heart.paused)
        sounds.heart.pause();
    if (state !== 'play' && state !== 'mp')
        ritualMarker.visible = false;
    if (ritualMarker.visible) {
        ritualRing.scale.setScalar(0.88 + 0.14 * Math.sin(now / 120));
        ritualHalo.scale.setScalar(0.9 + 0.18 * Math.sin(now / 190));
        ritualBeamMat.opacity = 0.12 + 0.07 * (0.5 + 0.5 * Math.sin(now / 170));
        ritualCoreMat.opacity = 0.22 + 0.12 * (0.5 + 0.5 * Math.sin(now / 140));
        ritualMarker.rotation.y = now * 0.0005;
    }
    moon.position.set(cam.position.x - 14, 15.5, cam.position.z - 44);
    moonHalo.position.copy(moon.position);
    houses.forEach(h => h.mark.scale.setScalar(1 + Math.sin(now / 250) * 0.08));
    if (mode === 'multi' && mp) {
        const M = mp;
        if (mpCandleFlame) {
            const vis = M.flame > 0;
            mpCandleFlame.visible = vis;
            if (mpCandleLight)
                mpCandleLight.visible = vis;
            if (vis) {
                const flick = 0.85 + Math.sin(now / 70) * 0.12 + (M.gust ? Math.sin(now / 21) * 0.25 : 0);
                mpCandleFlame.scale.set(0.85 + (M.gust ? 0.32 : 0), Math.max(0.5, (0.55 + 0.45 * (M.flame / 100)) * flick), 0.85);
                if (mpCandleLight)
                    mpCandleLight.intensity = (1.0 + (M.flame / 100) * 2.2) * (M.gust ? 0.7 : 1);
            }
        }
        if (mpPingMesh && mpPingMesh.visible) {
            const pulse = 1 + Math.sin(now / 140) * 0.12;
            mpPingMesh.scale.setScalar(pulse);
            if (mpPingMesh.material)
                mpPingMesh.material.opacity = 0.3 + 0.22 * (0.5 + 0.5 * Math.sin(now / 170));
        }
        for (let i = 0; i < mpOilMeshes.length; i++) {
            const o = mpOilMeshes[i];
            if (o.g.visible && o.glow) {
                o.glow.scale.setScalar(1 + Math.sin(now / 300 + i) * 0.18);
                o.g.scale.y = 1;
            }
        }
        $('count').textContent = `Ngepet : ${M.got} / ${M.quota}`;
        $('time').textContent = fmtTime(M.time);
    }
    else {
        $('count').textContent = `Ngepet : ${got} / ${LEVELS[level].quota}`;
        $('time').textContent = fmtTime(time);
    }
    // Throttled shadow-map updates (16-20 fps, ~8 fps on low-power): big CPU/GPU saving vs every frame.
    shadowAcc += dt;
    if (!LOW_POWER && (shadowReset || shadowAcc >= 0.05)) {
        shadowReset = false;
        shadowAcc = 0;
        sun.position.set(tx - 8, 16, tz + 4);
        sun.target.position.set(tx, 0, tz);
        sun.target.updateMatrixWorld();
        R.shadowMap.needsUpdate = true;
    }
    updatePointerLockPrompt();
    radar();
    R.render(scene, cam);
    requestAnimationFrame(frame);
}
level = Math.min(save.unlocked, LEVELS.length - 1);
function bootModels() {
    state = 'menu';
    prepPending = true;
    openScreen('sub', 'Babi Ngepet', 'Memuat model 3D…');
    showLoading('Memuat model 3D…', '0 / 16 model', 2);
    const sources = ['assets/models/pig.glb', 'assets/models/villager.glb', 'assets/models/house.glb', 'assets/models/tree.glb',
        'assets/models/cabin.glb', 'assets/models/shed.glb', 'assets/models/scooter.glb', 'assets/models/clothesline.glb',
        'assets/models/fence.glb', 'assets/models/fence_long.glb', 'assets/models/tree2.glb', 'assets/models/fern.glb', 'assets/models/fern2.glb', 'assets/models/mushroom.glb',
        'assets/models/wall.glb', 'assets/models/wall_pillar.glb'];
    const MODEL_V = '20261225-5'; // bump when model GLBs change so HTTP caches fetch the new meshes/textures
    let loadedCount = 0;
    Promise.all(sources.map((u) => BABI_GLB.load(u + '?v=' + MODEL_V).then((m) => {
        loadedCount++;
        showLoading('Memuat model 3D…', `${loadedCount} / ${sources.length} model`, Math.round(loadedCount / sources.length * 55));
        return m;
    }))).then((res) => {
        PIG_MODEL = res[0];
        VILLAGER_MODEL = res[1];
        HOUSE_MODEL = res[2];
        TREE_MODEL = res[3];
        CABIN_MODEL = res[4];
        SHED_MODEL = res[5];
        SCOOTER_MODEL = res[6];
        CLOTHES_MODEL = res[7];
        FENCE_MODEL = res[8];
        FENCE_LONG_MODEL = res[9];
        TREE2_MODEL = res[10];
        FERN_MODEL = res[11];
        FERN2_MODEL = res[12];
        MUSHROOM_MODEL = res[13];
        WALL_MODEL = res[14];
        WALL_PILLAR_MODEL = res[15];
        pigRig = makeCharRig(PIG_MODEL, PIG_SCALE);
        pig.add(pigRig.root);
        pigRig.play('Idle', 0);
        applyPigLook(myLook.pig);
        home();
        cam.position.set(0, 2.4, 4.3);
        last = performance.now();
        prepPending = false; // start() takes over the overlay + prepping flag
        void start(level, false);
        requestAnimationFrame(frame);
    }).catch((err) => {
        console.error('Gagal memuat model 3D', err);
        prepPending = false;
        hideLoading();
        openScreen('sub', 'Gagal memuat model', 'Model 3D gagal dimuat (' + (err && err.message ? err.message : err) + '). Pastikan game dibuka lewat server (bukan file://), lalu coba lagi.');
        button('Coba Lagi', () => location.reload(), 'on');
    });
}
bootModels();
