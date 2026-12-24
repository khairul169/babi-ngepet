"use strict";
// URL WebSocket server multiplayer untuk produksi (mis. frontend di GitHub Pages, server di domain lain).
// Contoh: const MP_PROD_WS_URL = 'wss://babi-ngepet-server.example.com/ws';
// Kosongkan '' untuk mode lokal (ws://localhost:8787/ws). Bisa di-override lewat ?ws=wss://...
const MP_PROD_WS_URL = '';
const R = new THREE.WebGLRenderer({ antialias: true });
R.setPixelRatio(Math.min(devicePixelRatio, 2));
R.shadowMap.enabled = true;
R.outputEncoding = THREE.sRGBEncoding;
document.body.prepend(R.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111c3a);
scene.fog = new THREE.Fog(0x111c3a, 20, 55);
const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 150);
const resize = () => { R.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
addEventListener('resize', resize);
resize();
scene.add(new THREE.HemisphereLight(0x7f95d0, 0x2a2118, 0.65));
const sun = new THREE.DirectionalLight(0x9db4ff, 0.7);
sun.position.set(-8, 16, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25 });
scene.add(sun);
const loader = new THREE.TextureLoader();
function tex(name, rx = 1, ry = 1) {
    const t = loader.load(`assets/textures/${name}.png`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.encoding = THREE.sRGBEncoding;
    return t;
}
const sfx = (n) => new Audio(`assets/sfx/${n}.wav`);
const sounds = { coin: sfx('coin'), alert: sfx('alert'), oink: sfx('oink'), crickets: sfx('crickets') };
sounds.crickets.loop = true;
const play = (a) => { a.currentTime = 0; a.play().catch(() => { }); };
let spotted = false;
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const roofM = mat(0xffffff, { side: THREE.DoubleSide, map: tex('roof', 3, 2) });
const wallM = mat(0xffffff, { map: tex('wall') });
const creamM = mat(0xffffff, { map: tex('cream'), emissive: 0x2a1c08 });
const wood = mat(0xffffff, { map: tex('wood') }), bamboo = mat(0xffffff, { map: tex('bamboo') }), leaf = mat(0x2f6b2c, { side: THREE.DoubleSide }), dark = mat(0x15161c, { roughness: 0.4 });
const skin = mat(0xb9805a), pink = mat(0xe79a9e, { roughness: 0.6 }), sack = mat(0xffffff, { map: tex('sack') });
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
function glow(color, x, y, z, i = 1, dist = 8) { const l = new THREE.PointLight(color, i, dist); l.position.set(x, y, z); root.add(l); }
function tiles(g, s) {
    const geo = new THREE.CylinderGeometry(0.11, 0.13, 0.36, 8, 1, true, -Math.PI / 2, Math.PI);
    geo.rotateX(Math.PI / 2);
    const im = new THREE.InstancedMesh(geo, roofM, 22 * 7), o = new THREE.Object3D(), col = new THREE.Color();
    for (let i = 0; i < 154; i++) {
        const c = i % 22, r = Math.floor(i / 22), d = 0.18 + r * 0.32;
        o.position.set(-2.5 + c * 0.238, 3.99 - d * 0.497, s * d * 0.868);
        o.rotation.x = s * 0.48;
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        im.setColorAt(i, col.setScalar(0.75 + Math.random() * 0.3));
    }
    im.castShadow = true;
    g.add(im);
}
function house(x, z, rot, m) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    root.add(g);
    box(4.4, 2.8, 3.4, m, 0, 1.4, 0, g);
    for (const s of [-1, 1]) {
        const r = box(5.2, 0.12, 2.4, roofM, 0, 3.35, s * 1.02, g);
        r.rotation.x = s * 0.52;
        tiles(g, s);
    }
    for (const x of [-1.5, -0.5])
        box(0.08, 1.9, 0.14, wood, x, 0.95, 1.74, g);
    for (const y of [1.08, 1.6, 2.12])
        box(1.12, 0.07, 0.14, wood, 0.9, y, 1.76, g);
    for (const x of [0.37, 1.43])
        box(0.07, 1.1, 0.14, wood, x, 1.6, 1.76, g);
    box(4.5, 0.25, 3.5, wallM, 0, 0.12, 0, g);
    box(5.2, 0.14, 0.18, wood, 0, 3.94, 0, g);
    box(0.9, 1.8, 0.08, wood, -1, 0.9, 1.73, g);
    box(1, 1, 0.08, wood, 0.9, 1.6, 1.73, g);
    box(0.8, 0.8, 0.1, mat(0x3a2a10, { emissive: 0x6a4a18 }), 0.9, 1.6, 1.74, g);
    box(0.06, 0.8, 0.12, wood, 0.9, 1.6, 1.76, g);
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
    house(7.2, -4, -Math.PI / 2, creamM);
    // porch with pillar, step, bench, barrel
    box(2.6, 0.3, 6, wallM, 4.3, 0.15, -4);
    box(0.4, 4, 0.4, wallM, 3.25, 2, -2.6);
    box(0.52, 0.2, 0.52, wallM, 3.25, 1.4, -2.6);
    const eave = box(3, 0.12, 6.4, roofM, 4.2, 3.75, -4);
    eave.rotation.z = 0.25;
    for (let i = 0; i < 9; i++)
        box(2.8, 0.1, 0.1, wood, 4.2, 3.6, -1 - i * 0.75).rotation.z = 0.25;
    for (const y of [0.75, 1.05, 1.3])
        box(0.1, 0.12, 1.8, wood, 5.15, y, -3.8);
    for (const z of [-3, -4.6])
        box(0.6, 0.6, 0.1, wood, 4.9, 0.6, z);
    cyl(0.24, 0.2, 0.75, wood, 3.9, 0.68, -3);
    glow(0xffb45a, 4.2, 2.6, -2.6, 1.3, 7);
}
function shedHouse() {
    house(-1.6, -14, 0, wallM);
    box(3.8, 0.06, 1.7, mat(0x8190ad, { metalness: 0.4 }), -1.2, 2.45, -11.6).rotation.x = 0.2;
    for (const x of [-3, 0.7])
        cyl(0.07, 0.07, 2.4, wood, x, 1.2, -10.9);
    const chrome = mat(0xaab0bb, { metalness: 0.8, roughness: 0.3 }), paint = mat(0x141a3a, { metalness: 0.6, roughness: 0.25 });
    for (const x of [-1.55, -0.15]) {
        mesh(new THREE.TorusGeometry(0.31, 0.085, 12, 32), dark, x, 0.4, -11.6);
        for (let i = 0; i < 5; i++)
            cyl(0.012, 0.012, 0.56, chrome, x, 0.4, -11.6).rotation.z = i * Math.PI / 5;
        tube([[x - 0.36, 0.55, -11.6], [x, 0.83, -11.6], [x + 0.36, 0.55, -11.6]], 0.05, paint);
    }
    ball(0.3, paint, -0.95, 0.72, -11.6, root, [1.5, 0.75, 0.6]);
    ball(0.2, chrome, -0.85, 0.45, -11.6, root, [1.4, 0.9, 0.7]);
    ball(0.2, dark, -0.45, 0.91, -11.6, root, [2, 0.4, 0.7]);
    tube([[-1.55, 0.4, -11.5], [-1.34, 1, -11.55], [-1.28, 1.15, -11.6]], 0.035, chrome);
    tube([[-1.28, 1.15, -11.85], [-1.3, 1.11, -11.6], [-1.28, 1.15, -11.35]], 0.025, dark);
    ball(0.13, paint, -1.38, 1.04, -11.6);
    tube([[-0.9, 0.35, -11.4], [-0.3, 0.32, -11.38], [0.15, 0.46, -11.38]], 0.05, chrome);
    cyl(0.3, 0.22, 0.45, dark, -3.4, 0.22, -10.6);
    leaves(-3.4, 0.8, -10.6, 8, 0.8);
}
function garden() {
    for (let i = 0; i < 12; i++) {
        const z = 1.8 - i * 0.34;
        const h = 1.9 + (i % 3) * 0.15;
        cyl(0.06, 0.07, h, bamboo, -2.9, h / 2, z);
        for (let y = 0.25; y < h; y += 0.42)
            mesh(new THREE.TorusGeometry(0.066, 0.012, 6, 12), wood, -2.9, y + (i % 2) * 0.09, z).rotation.x = Math.PI / 2;
        for (const y of [0.5, 1.45])
            box(0.2, 0.09, 0.05, dark, -2.85, y, z).rotation.x = 0.6;
    }
    for (const y of [0.5, 1.45])
        cyl(0.045, 0.045, 4.1, bamboo, -2.82, y, -0.1).rotation.x = Math.PI / 2;
    cyl(0.14, 0.2, 2.8, mat(0x4d6b32), -4, 1.4, -0.8);
    leaves(-4, 2.8, -0.8, 9, 2.4);
}
function clothes() {
    for (const x of [3.6, 6])
        cyl(0.05, 0.05, 2.2, wood, x, 1.1, -14);
    box(2.4, 0.02, 0.02, dark, 4.8, 2.1, -14);
    [0xdddddd, 0x1f2a55, 0x6a2330, 0x999999].forEach((c, i) => box(0.4, 0.95, 0.04, mat(c), 4 + i * 0.5, 1.6, -14));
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
const moon = new THREE.Mesh(new THREE.SphereGeometry(1.5, 32, 24), new THREE.MeshBasicMaterial({ fog: false, map: tex('moon') }));
scene.add(moon);
const bytes = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const skinTex = tex('wall', 2, 2);
function model(name, parent, x = 0, y = 0, z = 0, tint) {
    const d = MODELS[name], pos = Float32Array.from(new Int16Array(bytes(d.p)), v => v / 1000), c = new Uint8Array(bytes(d.c));
    const col = Float32Array.from(c, v => Math.pow(v / 255, 2.2)), uv = new Float32Array(pos.length / 3 * 2), sh = new THREE.Color(tint || 0).convertSRGBToLinear();
    for (let i = 0; i < pos.length / 3; i++) {
        uv[i * 2] = pos[i * 3] + pos[i * 3 + 2];
        uv[i * 2 + 1] = pos[i * 3 + 1];
        if (tint && c[i * 3] === 255 && c[i * 3 + 2] === 255)
            col.set([sh.r, sh.g, sh.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(d.i)), 1));
    g.computeVertexNormals();
    return mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, bumpMap: skinTex, bumpScale: 0.006 }), x, y, z, parent);
}
const pig = new THREE.Group(), body = new THREE.Group();
pig.add(body);
scene.add(pig);
model('pig', body);
for (const s of [-1, 1])
    ball(0.035, dark, s * 0.17, 0.92, -0.86, body), ball(0.028, dark, s * 0.05, 0.74, -1.15, body);
const tail = new THREE.Group();
tail.position.set(0, 0.82, 0.77);
body.add(tail);
tube(Array.from({ length: 24 }, (_, i) => { const a = i / 23 * 8.5, r = 0.085 - i * 0.002; return [Math.sin(a) * r, Math.cos(a) * r - 0.08, i * 0.004]; }), 0.022, pink, tail);
const bagGeo = new THREE.SphereGeometry(0.34, 40, 28), bp = bagGeo.attributes.position;
for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), n = 1 + 0.09 * Math.sin(x * 19 + z * 7) * Math.sin(y * 23 + x * 5), sq = (v) => Math.sign(v) * Math.pow(Math.abs(v) / 0.34, 0.7) * 0.34;
    bp.setXYZ(i, sq(x) * n, sq(y) * n * 0.55, sq(z) * n * 1.2);
}
bagGeo.computeVertexNormals();
mesh(bagGeo, sack, -0.08, 1.13, 0.08, body).rotation.z = 0.2;
tube([[-0.1, 1.2, -0.22], [0.2, 1.09, -0.4], [0.36, 0.82, -0.46], [0, 0.45, -0.45], [-0.37, 0.8, -0.35], [-0.25, 1.15, -0.2]], 0.022, bamboo, body);
const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => { const l = new THREE.Group(); l.position.set(x * 0.25, 0.54, z * 0.38); body.add(l); model('pleg', l); return l; });
function guard(path, shirt) {
    const g = new THREE.Group();
    world.add(g);
    g.position.set(path[0][0], 0, path[0][1]);
    model('man', g, 0, 0, 0, shirt);
    const lg = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * 0.12, 0.96, 0); g.add(l); model('mleg', l); return l; });
    cyl(0.05, 0.04, 0.22, dark, 0.43, 0.83, -0.14, g).rotation.x = Math.PI / 2;
    const spot = new THREE.SpotLight(0xffe2a0, 2, 10, 0.5, 0.5);
    spot.position.set(0.4, 1, -0.2);
    spot.target.position.set(0.4, 0, -4);
    if (guards.length < 3)
        g.add(spot, spot.target);
    const cone = new THREE.Mesh(new THREE.CircleGeometry(DIFF[save.diff].range, 24, Math.PI / 2 - 0.55, 1.1), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.12, depthWrite: false }));
    cone.rotation.x = -Math.PI / 2;
    cone.position.y = 0.03;
    g.add(cone);
    return { g, legs: lg, cone, path, i: 1, wait: 3 };
}
let guards = [];
const LEVELS = BABI_WORLD.LEVELS;
const DIFF = [{ name: 'Mudah', rate: 0.55, speed: 1.05, range: 5 }, { name: 'Normal', rate: 0.85, speed: 1.35, range: 6 }, { name: 'Sulit', rate: 1.35, speed: 1.75, range: 7 }];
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
let level = 0, peak = 0, bounds = { x: 21, z: -52 };
function build(index, npcs = true) {
    const data = BABI_WORLD.generate(index);
    world.traverse((o) => o.geometry && o.geometry.dispose());
    world.clear();
    solids.length = houses.length = 0;
    guards = [];
    root = world;
    bounds = { x: data.bounds.x, z: data.bounds.z };
    for (const f of data.features) {
        if (f.t === 'porchHouse')
            place(porchHouse, f.ox, f.oz);
        else if (f.t === 'shedHouse')
            place(shedHouse, f.ox, f.oz);
        else if (f.t === 'garden')
            place(garden, f.ox, f.oz);
        else if (f.t === 'clothes')
            place(clothes, f.ox, f.oz);
        else if (f.t === 'house')
            place(() => house(f.x, f.z, f.rot, f.mat === 'cream' ? creamM : wallM), f.ox, f.oz);
        else if (f.t === 'leaves')
            place(() => leaves(0, 0.6, 0, 7, f.len), f.ox, f.oz);
    }
    for (const b of data.boundary) {
        cyl(0.2, 0.3, 3, wood, b.x, 1.5, b.z);
        leaves(b.x, 3, b.z, 6, b.len);
    }
    for (const g of data.grass)
        mesh(new THREE.ConeGeometry(0.03, 0.25, 4), leaf, g.x, 0.1, g.z).rotation.z = g.r;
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
        const [x, z] = data.cells[(i - 1) % data.cells.length], pts = [[x - 7, z + 7], [x + 7, z + 7], [x + 7, z - 7], [x - 7, z - 7]], s = i % 4;
        guards.push(guard([...pts.slice(s), ...pts.slice(0, s)], shirts[i % 4]));
    }
}
const $ = (id) => document.getElementById(id);
const keys = {}, joy = { x: 0, y: 0 };
let run = false, act = false, state = 'menu', time = 0, got = 0, alarm = 0, prog = 0, walk = 0;
addEventListener('keydown', e => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
        if (e.code === 'Escape')
            t.blur();
        return;
    }
    if (e.code === 'KeyF' && !e.repeat)
        tryDash();
    keys[e.code] = true;
    if (e.code === 'Escape') {
        if (state === 'mp' || state === 'mpwait')
            leaveMP();
        else
            pause();
    }
    if (e.code.startsWith('Arrow') || e.code === 'Space')
        e.preventDefault();
});
addEventListener('keyup', e => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys)
    keys[k] = false; run = act = false; });
function hold(id, set) { const el = $(id); el.onpointerdown = e => { el.setPointerCapture(e.pointerId); set(true); }; el.onpointerup = el.onpointercancel = () => set(false); }
hold('run', v => (run = v));
hold('act', v => (act = v));
const pad = $('joy'), knob = $('knob');
const move = (e) => { if (!pad.hasPointerCapture(e.pointerId))
    return; const r = pad.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.max(1, Math.hypot(x, y)); joy.x = x / l; joy.y = y / l; knob.style.transform = `translate(${joy.x * 55}%,${joy.y * 55}%)`; };
pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); move(e); };
pad.onpointermove = move;
pad.onpointerup = pad.onpointercancel = () => { joy.x = joy.y = 0; knob.style.transform = ''; };
const panel = document.createElement('div');
panel.id = 'panel';
$('go').before(panel);
function el(tag, cls, text = '', parent = panel) { const e = document.createElement(tag); e.className = cls; e.textContent = text; parent.appendChild(e); return e; }
function button(label, fn, cls = '', parent = panel) { const b = el('button', 'btn ' + cls, label, parent); b.onclick = fn; return b; }
function openScreen(name, title, text, go = '') {
    $('menu').hidden = false;
    $('menu').className = name;
    document.body.classList.add('inmenu');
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
    button('Multiplayer (4 pemain)', () => mpMenu(), 'on');
    button('Pilih level', levels);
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
function settings() {
    openScreen('sub', 'Pengaturan', 'Tingkat kesulitan');
    const row = el('div', 'row');
    DIFF.forEach((d, i) => button(d.name, () => { save.diff = i; persist(); start(level, false); settings(); }, i === save.diff ? 'on' : '', row));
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
    openScreen('sub', 'Cara main', 'Berdiri di lingkaran kuning dan tahan Ngepet. Hindari cahaya senter. Lari itu berisik. Geser layar untuk memutar kamera. Keyboard: WASD, Q/E kamera, Shift, Spasi, Esc.\n\nMultiplayer (4 pemain): Tim Babi (1 Babi + 1 Penjaga Lilin) vs 2 Hunter.\n• BABI: curi 5 rumah dengan menahan Ngepet. Diam 1 detik untuk menyamar jadi bayangan — selama menyamar kamu 100% TAK TERLIHAT oleh Hunter (tapi jebakan garam & jejak mistis masih bisa mendeteksimu). Tekan F / tombol Dash untuk lari cepat sesaat. Makin banyak mencuri, jejak mistis makin kuat sehingga posisimu terdeteksi.\n• PENJAGA LILIN (satu tim dengan Babi): jaga nyala lilin di altar tengah kampung. Tekan Rawat di dekat lilin untuk mengisi minyak / menyalakan ulang (hanya Penjaga yang bisa menyalakan lilin), dan tahan untuk meneduhkan lilin saat angin kencang. Kalau lilin padam terlalu lama, Babi masuk FRENZY (lebih cepat & melihat semua Hunter).\n• HUNTER: sorot Babi dengan senter (geser kamera). Tekan Garam untuk memasang jebakan garam yang menjebak & menandai Babi. Hunter tidak bisa menyalakan ulang lilin. Ambil minyak di titik hijau dan antar ke altar untuk stok; penglihatan Hunter dibatasi kabut lebih pekat.\n\nSetiap room adalah seri beberapa ronde: pemenang ronde menambah skor timnya (Tim Babi / Tim Hunter), lalu ronde berikutnya mulai otomatis dengan peran diacak ulang. Ada chat di pojok kiri bawah. Keluar di tengah seri akan mengakhiri seri untuk semua pemain.');
    button('Kembali', home);
}
function show(title, text, go) {
    openScreen('sub', title, text, go);
    if (state === 'pause')
        button('Ulang level', () => start(level));
    button('Pilih level', () => { state = 'menu'; levels(); });
    button('Menu utama', home);
}
function start(i, run_ = true) {
    mode = 'single';
    mp = null;
    mpFocus = null;
    mpClearUI();
    scene.fog.near = 20;
    scene.fog.far = 55;
    level = i;
    build(i);
    time = got = alarm = prog = peak = 0;
    spotted = false;
    pig.position.set(0, 0, 0);
    pig.rotation.y = 0;
    body.position.y = 0;
    body.rotation.z = 0;
    camYaw = 0;
    camPitch = 0.25;
    drags.clear();
    if (run_) {
        state = 'play';
        $('menu').hidden = true;
        document.body.classList.remove('inmenu');
        sounds.crickets.play().catch(() => { });
    }
}
function pause() { if (state === 'play') {
    state = 'pause';
    sounds.crickets.pause();
    show('Jeda', LEVELS[level].name, 'Lanjutkan');
} }
function finish() {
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
map.width = map.height = 140;
map.style.cssText = 'position:fixed;right:8px;top:24%;width:18vmin;background:#0009;border-radius:8px';
document.body.appendChild(map);
map.id = 'map';
$('alarm').parentElement.id = 'alarmbar';
$('menu').style.zIndex = '2';
function radar() {
    const c = map.getContext('2d'), k = 130 / Math.max(bounds.x * 2, 8 - bounds.z);
    c.clearRect(0, 0, 140, 140);
    const dot = (x, z, col, size = 6) => { c.fillStyle = col; c.fillRect(70 + x * k - size / 2, 135 + (z - 6) * k - size / 2, size, size); };
    if (mode === 'multi' && mp) {
        const M = mp, MPW = BABI_WORLD.MP, local = M.local, lx = local ? local.x : 0, lz = local ? local.z : 0;
        const isHunterLocal = M.role === 'hunter';
        const pigTeamLocal = !isHunterLocal; // Tim Babi = Babi + Penjaga Lilin
        // hunters have a more restricted radar (less vision / more fog)
        const houseRange = isHunterLocal ? 18 : 27;
        const teamRange = isHunterLocal ? 11 : 18;
        for (const h of houses)
            if (Math.hypot(h.x - lx, h.z - lz) < houseRange)
                dot(h.x, h.z, h.done ? '#555' : '#ffd04a');
        if (Math.hypot(MPW.candle.x - lx, MPW.candle.z - lz) < 30)
            dot(MPW.candle.x, MPW.candle.z, '#ff9a3d', 8);
        for (let i = 0; i < MPW.oilSpots.length; i++) {
            const s = MPW.oilSpots[i], active = M.oilActive[i] === undefined ? true : !!M.oilActive[i];
            if (active && Math.hypot(s.x - lx, s.z - lz) < houseRange + 5)
                dot(s.x, s.z, '#7cffb2', 5);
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
                    // enemies for Tim Babi (frenzy reveals every hunter)
                    if (M.frenzy || d < teamRange)
                        dot(p.x, p.z, '#ff453a', 6);
                }
                else if (d < houseRange) {
                    dot(p.x, p.z, p.role === 'penjaga' ? '#ffd04a' : '#f2a6aa', 6); // Ally: Babi / Penjaga Lilin
                }
            }
            else if (p.role === 'hunter' && d < teamRange) {
                dot(p.x, p.z, '#7ec8ff', 6); // teammates; pig & penjaga stay hidden from hunters
            }
        }
        if (local)
            dot(local.x, local.z, local.role === 'babi' ? '#f2a6aa' : local.role === 'penjaga' ? '#ffd04a' : '#ffffff', 6);
        // mystic trace / salt trap ping (blurred red ghost)
        if (M.ping) {
            const px = 70 + M.ping.x * k, py = 135 + (M.ping.z - 6) * k, ph = (performance.now() % 700) / 700;
            c.strokeStyle = `rgba(255,80,70,${0.8 - ph * 0.5})`;
            c.lineWidth = 2;
            c.beginPath();
            c.arc(px, py, 4 + ph * 8, 0, Math.PI * 2);
            c.stroke();
            dot(M.ping.x, M.ping.z, 'rgba(255,90,80,0.75)', 5);
        }
        // fog-of-war overlay on radar (hunters see an even smaller revealed area)
        const inner = isHunterLocal ? 17 : 26, outer = isHunterLocal ? 62 : 72;
        const g = c.createRadialGradient(70, 75, inner, 70, 75, outer);
        g.addColorStop(0, 'rgba(8,12,28,0)');
        g.addColorStop(isHunterLocal ? 0.55 : 0.7, 'rgba(8,12,28,0.5)');
        g.addColorStop(1, 'rgba(8,12,28,0.92)');
        c.fillStyle = g;
        c.fillRect(0, 0, 140, 140);
    }
    else {
        houses.forEach(h => dot(h.x, h.z, h.done ? '#555' : '#ffd04a'));
        guards.forEach(q => dot(q.g.position.x, q.g.position.z, '#ff453a'));
        dot(pig.position.x, pig.position.z, '#f2a6aa');
    }
}
$('pause').onclick = () => { if (state === 'mp' || state === 'mpwait')
    leaveMP();
else
    pause(); };
$('go').onclick = () => { if (state === 'pause') {
    state = 'play';
    $('menu').hidden = true;
    document.body.classList.remove('inmenu');
}
else
    start(level); play(sounds.oink); sounds.crickets.play().catch(() => { }); $('go').blur(); };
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
let mpTrapSig = '';
let mpPingMesh = null;
const pigCloak = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), new THREE.MeshBasicMaterial({ color: 0x05060c, transparent: true, opacity: 0.62, depthWrite: false }));
pigCloak.position.set(0, 0.72, 0);
pigCloak.scale.set(1.15, 1.05, 1.3);
pigCloak.visible = false;
pig.add(pigCloak);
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
// in-game chat overlay (shown while body.mp is active)
const chatEl = document.createElement('div');
chatEl.id = 'chat';
const chatLogEl = document.createElement('div');
chatLogEl.id = 'chatlog';
chatEl.appendChild(chatLogEl);
const chatForm = document.createElement('form');
chatForm.id = 'chatform';
const chatInput = document.createElement('input');
chatInput.id = 'chatinput';
chatInput.className = 'inp';
chatInput.maxLength = 160;
chatInput.placeholder = 'Tulis chat…';
chatInput.autocomplete = 'off';
const chatBtn = document.createElement('button');
chatBtn.type = 'submit';
chatBtn.className = 'btn chatbtn';
chatBtn.textContent = 'Kirim';
chatForm.appendChild(chatInput);
chatForm.appendChild(chatBtn);
chatEl.appendChild(chatForm);
document.body.appendChild(chatEl);
chatForm.onsubmit = (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (!text)
        return;
    if (mpWs && mpWs.readyState === 1)
        mpWs.send(JSON.stringify({ t: 'chat', text }));
    chatInput.value = '';
    chatInput.blur();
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
    model('man', g, 0, 0, 0, color);
    const plLegs = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * 0.12, 0.96, 0); g.add(l); model('mleg', l); return l; });
    cyl(0.05, 0.04, 0.22, dark, 0.43, 0.83, -0.14, g).rotation.x = Math.PI / 2;
    ball(0.055, mat(0xffe2a0, { emissive: 0xffd27a, emissiveIntensity: 1.5 }), 0.43, 0.83, -0.26, g);
    const spot = new THREE.SpotLight(0xffe2a0, 2, 8.5, 0.55, 0.45);
    spot.position.set(0.4, 1, -0.2);
    spot.target.position.set(0.4, 0, -4);
    g.add(spot, spot.target);
    const cone = new THREE.Mesh(new THREE.CircleGeometry(6.5, 32, Math.PI / 2 - 0.55, 1.1), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide }));
    cone.rotation.x = -Math.PI / 2;
    cone.position.y = 0.04;
    g.add(cone);
    return { g, legs: plLegs, cone };
}
function makeKeeper(color) {
    const g = new THREE.Group();
    world.add(g);
    model('man', g, 0, 0, 0, color);
    const plLegs = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * 0.12, 0.96, 0); g.add(l); model('mleg', l); return l; });
    cyl(0.04, 0.04, 0.26, dark, 0.43, 0.86, -0.12, g);
    ball(0.075, mat(0xffd27a, { emissive: 0xffb24a, emissiveIntensity: 2 }), 0.43, 1.02, -0.12, g);
    const glow = new THREE.PointLight(0xffb45a, 1.7, 6.5);
    glow.position.set(0.4, 1.1, -0.2);
    g.add(glow);
    // Penjaga Lilin is on the pig's team: this is only a decorative warm floor glow, no detection.
    const cone = new THREE.Mesh(new THREE.CircleGeometry(1.25, 28), new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
    cone.rotation.x = -Math.PI / 2;
    cone.position.y = 0.035;
    g.add(cone);
    return { g, legs: plLegs, cone };
}
function roleTitle(role) { return role === 'babi' ? '🐷 BABI' : role === 'penjaga' ? '🕯️ PENJAGA LILIN' : '🔦 HUNTER'; }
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
    pigCloak.visible = false;
    pig.visible = true;
    clearMPProps();
    clearMPLabels();
}
function mpReset() {
    clearInterval(mpBreakTimer);
    mpBreakTimer = 0;
    clearMPLabels();
    mp = null;
    mpFocus = null;
    mode = 'single';
    state = 'menu';
    scene.fog.near = 20;
    scene.fog.far = 55;
    mpClearUI();
    sounds.crickets.pause();
    for (const k in keys)
        keys[k] = false;
    run = act = false;
    joy.x = joy.y = 0;
    knob.style.transform = '';
}
function mpMenu(status = '') {
    if (typeof status !== 'string')
        status = ''; // never show a DOM event (e.g. PointerEvent) as status text
    state = 'menu';
    mode = 'single';
    mpClearUI();
    openScreen('sub', 'Multiplayer', '4 pemain: Tim Babi (1 Babi + 1 Penjaga Lilin) vs 2 Hunter. Babi mencuri 5 rumah, bisa menyamar jadi bayangan (tak terlihat Hunter) & dash. Penjaga Lilin satu tim dengan Babi: jaga nyala lilin di altar, teduhkan angin & isi minyak. Hunter menyorot Babi dengan senter, memasang jebakan garam & mengambil minyak.');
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
    mpConnect(url, name, action, code);
}
function mpConnect(url, name, action, code = '') {
    mpCloseSocket();
    mpChatLog = [];
    renderChat();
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
        ws.send(JSON.stringify(action === 'join' ? { t: 'join', name, code } : action === 'create' ? { t: 'create', name } : { t: 'queue', name }));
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
            break;
        case 'cancelled':
            mpFail(m.reason || 'Permainan dibatalkan.');
            break;
        case 'error':
            mpFail(m.msg || 'Terjadi kesalahan.');
            break;
    }
}
function startMultiplayer(msg) {
    clearInterval(mpBreakTimer);
    mpBreakTimer = 0;
    mode = 'multi';
    clearMPLabels();
    const MPW = BABI_WORLD.MP;
    // Hunters have shorter vision (more fog of war): the pig & keeper can see further.
    scene.fog.near = msg.you.role === 'hunter' ? 4.5 : 9;
    scene.fog.far = msg.you.role === 'hunter' ? 19 : 32;
    level = msg.level;
    build(msg.level, false);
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
    body.position.y = 0;
    body.rotation.z = 0;
    pigCloak.visible = false;
    pig.visible = true;
    const M = {
        ws: mpWs, myId: msg.you.id, role: msg.you.role, slot: msg.you.slot, code: msg.code, level: msg.level,
        quota: msg.quota, duration: msg.duration, round: msg.round || 1,
        score: { babi: (msg.score && msg.score.babi) || 0, hunter: (msg.score && msg.score.hunter) || 0 },
        players: [], local: null, cdUntil: performance.now() + (msg.countdown || 3000), cdShown: -1,
        sendAcc: 0, time: 0, alarm: 0, got: 0, prog: 0, stolen: houses.map(() => false), seen: false, heard: false, sight: [0, 0, 0, 0], hear: [0, 0, 0, 0], over: false,
        flame: 100, oil: 1, oilActive: MPW.oilSpots.map(() => 1), gust: false, gustLeft: 0, frenzy: false, trace: 0,
        traps: [], ping: null, dashUntil: 0, dashReadyAt: 0, dashSend: false, trapReadyAt: 0, actPrev: false, trapFlashUntil: 0
    };
    mp = M;
    for (const p of msg.players) {
        const isPig = p.role === 'babi';
        let avatar, plLegs, cone = null;
        if (isPig) {
            avatar = pig;
            plLegs = legs;
            avatar.position.set(p.spawn.x, 0, p.spawn.z);
            avatar.rotation.y = 0;
        }
        else {
            const h = p.role === 'penjaga' ? makeKeeper(p.color) : makeHunter(p.color);
            avatar = h.g;
            plLegs = h.legs;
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
        M.players.push({ id: p.id, slot: p.slot, name: p.name, role: p.role, color: p.color, spawn: p.spawn, x: p.spawn.x, z: p.spawn.z, r: 0, tx: p.spawn.x, tz: p.spawn.z, tr: 0, act: false, run: false, moving: false, carry: false, hidden: false, stun: 0, avatar, legs: plLegs, cone, label, isPig, walk: 0 });
    }
    M.local = M.players.find(p => p.id === M.myId) || null;
    mpFocus = M.local ? M.local.avatar : pig;
    document.body.classList.add('mp', M.role === 'babi' ? 'mp-babi' : M.role === 'penjaga' ? 'mp-penjaga' : 'mp-hunter');
    $('menu').hidden = true;
    document.body.classList.remove('inmenu');
    roleBadge.textContent = roleTitle(M.role) + ' · Room ' + M.code;
    roleBadge.style.display = 'block';
    cdEl.style.display = 'flex';
    const cdText = M.role === 'babi' ? 'Kamu BABI — curi 5 rumah, sembunyi, tekan F untuk dash!'
        : M.role === 'penjaga' ? 'Kamu PENJAGA LILIN (tim Babi) — jaga nyala lilin di altar tengah kampung!'
            : 'Kamu HUNTER — sorot Babi dengan senter & pasang jebakan garam!';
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
    run = act = false;
    joy.x = joy.y = 0;
    knob.style.transform = '';
    for (const k in keys)
        keys[k] = false;
    state = 'mpwait';
    sounds.crickets.play().catch(() => { });
}
function applyMPSnapshot(m) {
    const M = mp;
    if (!M || M.over)
        return;
    const prevSeen = M.seen, prevGot = M.got, prevSelf = !!M.sight[M.slot], prevGust = M.gust, prevFrenzy = M.frenzy;
    M.time = m.tm || 0;
    M.alarm = m.al || 0;
    M.got = m.got || 0;
    M.prog = m.pr || 0;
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
    if (M.role === 'babi' ? (M.seen && !prevSeen) : (selfSeen && !prevSelf))
        play(sounds.alert);
    if (M.got > prevGot)
        play(sounds.coin);
}
function handleMPOver(m) {
    const M = mp;
    if (!M || M.over)
        return;
    M.over = true;
    state = 'end';
    sounds.crickets.pause();
    play(sounds.oink);
    cdEl.style.display = 'none';
    $('hint').textContent = '';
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
    M.dashUntil = now + 260;
    M.dashReadyAt = now + (M.frenzy ? 2500 : 4000);
    M.dashSend = true;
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
    const running = run || keys.ShiftLeft || keys.ShiftRight;
    const using = act || keys.Space;
    const dashing = isPig && nowP < M.dashUntil;
    const stunned = isPig && me.stun > 0;
    const stealing = isPig && using && !dashing;
    const base = isPig ? (M.frenzy ? 5.4 * 1.25 : 5.4) : isKeeper ? 3.6 : 3.8;
    const walk = isPig ? 2.4 : isKeeper ? 2.5 : 2.6;
    const speed = isPig && (stealing || stunned) ? 0 : dashing ? base * 1.55 : running ? base : walk;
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
        legs.forEach((l, i) => (l.rotation.x = moving ? Math.sin(me.walk + (i % 2) * Math.PI) * 0.6 : 0));
        body.position.y = stealing ? -0.18 : moving ? Math.abs(Math.sin(me.walk)) * 0.04 : 0;
        body.rotation.z = stealing ? Math.sin(performance.now() / 1000 * 14) * 0.07 : 0;
        body.rotation.x = dashing ? -0.18 : 0;
    }
    else {
        me.r = camYaw;
        me.avatar.position.set(me.x, 0, me.z);
        me.avatar.rotation.y = camYaw;
        me.legs.forEach((l, i) => (l.rotation.x = moving ? Math.sin(me.walk + (i % 2) * Math.PI) * 0.6 : 0));
    }
    // local action press edges (hunter: salt trap local cooldown display)
    if (me.role === 'hunter' && using && !M.actPrev && nowP >= M.trapReadyAt)
        M.trapReadyAt = nowP + 7000;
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
        const movingRemote = dist > 0.02;
        p.legs.forEach((l, i) => (l.rotation.x = movingRemote ? Math.sin(p.walk + (i % 2) * Math.PI) * 0.6 : 0));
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
        else if (M.oil <= 0)
            hint = 'Minyak habis — cari minyak untuk isi lilin!';
        else if (nearCandle && M.oil > 0 && M.flame < 90)
            hint = 'Tekan Rawat untuk isi minyak';
        else if (me.carry)
            hint = 'Antar minyak ke lilin!';
        else if (!nearCandle)
            hint = 'Jaga lilin di tengah kampung!';
    }
    else {
        if (selfSeen)
            hint = 'Melihat babi! Terus sorot!';
        else if (M.trapFlashUntil > nowP)
            hint = 'Jebakan garam kena! Babi di dekat titik merah!';
        else if (me.carry)
            hint = 'Bawa minyak — antar ke lilin di tengah kampung!';
        else if (selfHeard)
            hint = 'Dengar langkah babi di dekatmu!';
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
view.onpointerdown = (e) => { view.setPointerCapture(e.pointerId); drags.set(e.pointerId, [e.clientX, e.clientY]); };
view.onpointermove = (e) => {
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
    const running = run || keys.ShiftLeft || keys.ShiftRight, stealing = act || keys.Space;
    const len = Math.hypot(side, fwd), amount = Math.min(1, len), speed = stealing ? 0 : running ? 4.6 : 2.2;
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
    if (moving)
        walk += dt * speed * 4;
    legs.forEach((l, i) => (l.rotation.x = moving ? Math.sin(walk + (i % 2) * Math.PI) * 0.6 : 0));
    const near = houses.find(h => !h.done && Math.hypot(h.x - pig.position.x, h.z - pig.position.z) < 1.3);
    prog = near && stealing ? prog + dt / 3 : 0;
    body.position.y = stealing ? -0.18 : moving ? Math.abs(Math.sin(walk)) * 0.04 : 0;
    body.rotation.z = stealing ? Math.sin(time * 14) * 0.07 : 0; // gesek badan ritual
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
        let step = false;
        if (s || noise)
            q.g.rotation.y = Math.atan2(g.x - pig.position.x, g.z - pig.position.z);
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
        q.legs.forEach((l, i) => (l.rotation.x = step ? Math.sin(time * 6 + i * Math.PI) * 0.45 : 0));
        q.cone.material.color.set(s ? 0xff3b30 : 0xffe08a);
    }
    if (seen && !spotted)
        play(sounds.alert);
    spotted = seen;
    alarm = Math.max(0, Math.min(1, alarm + (seen ? DIFF[save.diff].rate : heard ? 0.35 : -0.3) * dt));
    peak = Math.max(peak, alarm);
    $('alarm').style.width = alarm * 100 + '%';
    $('hint').textContent = prog ? `Ngepet… ${Math.floor(prog * 100)}%` : near ? 'Tahan tombol Ngepet' : seen ? 'Kamu terlihat! Sembunyi!' : '';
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
    moon.position.set(cam.position.x - 12, 12.5, cam.position.z - 40);
    houses.forEach(h => h.mark.scale.setScalar(1 + Math.sin(now / 250) * 0.08));
    tail.rotation.z = Math.sin(now / 200) * 0.3;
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
    sun.position.set(tx - 8, 16, tz + 4);
    sun.target.position.set(tx, 0, tz);
    sun.target.updateMatrixWorld();
    radar();
    R.render(scene, cam);
    requestAnimationFrame(frame);
}
level = Math.min(save.unlocked, LEVELS.length - 1);
start(level, false);
home();
cam.position.set(0, 2.4, 4.3);
requestAnimationFrame(frame);
