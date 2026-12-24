"use strict";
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
    const side = Math.abs(rot) > 1;
    solid(x, z, side ? 3.4 : 4.4, side ? 4.4 : 3.4);
    const mark = mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffd04a }), x + Math.sin(rot) * 2.5 - Math.cos(rot), 0.06, z + Math.cos(rot) * 2.5 + Math.sin(rot));
    mark.rotation.x = Math.PI / 2;
    houses.push({ x: mark.position.x + OX, z: mark.position.z + OZ, mark, done: false });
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
    houses[houses.length - 1].mark.position.y = 0.34;
    // porch with pillar, step, bench, barrel
    box(2.6, 0.3, 6, wallM, 4.3, 0.15, -4);
    solid(3.25, -2.6, 0.5, 0.5);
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
    solid(-2.9, -0.1, 0.3, 4);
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
const LEVELS = ['Gang Pertama', 'Kampung Sebelah', 'Malam Jumat', 'Ronda Ganda', 'Pasar Lama', 'Dusun Gelap', 'Rumah Juragan', 'Purnama'].map((name, i) => ({ name, quota: 3 + i, guards: 2 + Math.floor(i * 0.9), cols: i < 3 ? 3 : 4, rows: 2 + Math.floor(i / 2), par: 80 + i * 30 }));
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
function build(index) {
    const L = LEVELS[index];
    let seed = 1234 + index * 7919;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    world.traverse((o) => o.geometry && o.geometry.dispose());
    world.clear();
    solids.length = houses.length = 0;
    guards = [];
    root = world;
    bounds = { x: L.cols * 7, z: -24 - L.rows * 14 };
    porchHouse();
    shedHouse();
    garden();
    clothes();
    for (const x of [-15, 16])
        place(() => house(0, 0, x < 0 ? Math.PI / 2 : -Math.PI / 2, wallM), x, -10);
    const cells = [];
    for (let r = 0; r < L.rows; r++)
        for (let c = 0; c < L.cols; c++)
            cells.push([(c - (L.cols - 1) / 2) * 14, -31 - r * 14]);
    cells.sort(() => rnd() - 0.5).forEach(([x, z], i) => {
        const k = rnd();
        if (i >= L.quota && k < 0.6)
            place(() => (k < 0.3 ? garden() : clothes()), x + (k < 0.3 ? 3 : -5), z + (k < 0.3 ? 0 : 14));
        else if (k < 0.25)
            place(porchHouse, x - 6, z + 4);
        else
            place(() => house(0, 0, [0, Math.PI / 2, -Math.PI / 2][Math.floor(rnd() * 3)], rnd() < 0.5 ? wallM : creamM), x, z);
        place(() => leaves(0, 0.6, 0, 7, 0.9 + rnd()), x + (rnd() < 0.5 ? -4.5 : 4.5), z + 4);
    });
    const X = bounds.x + 2, Z = bounds.z - 2;
    for (let z = 6; z > Z; z -= 6)
        for (const x of [-X - 1, X + 1]) {
            cyl(0.2, 0.3, 3, wood, x, 1.5, z);
            leaves(x, 3, z, 6, 2.5 + rnd());
        }
    for (let x = -X; x <= X; x += 6) {
        cyl(0.2, 0.3, 3, wood, x, 1.5, Z);
        leaves(x, 3, Z, 6, 2.5 + rnd());
    }
    for (let i = 0; i < 90 * L.rows; i++)
        mesh(new THREE.ConeGeometry(0.03, 0.25, 4), leaf, (rnd() - 0.5) * X * 2, 0.1, 4 + rnd() * (Z - 4)).rotation.z = rnd() - 0.5;
    const shirts = [0xd8d8d8, 0x46607a, 0x7a4a46, 0x4f6b45];
    guards.push(guard([[2.2, -8.5], [-2.2, -8.5]], shirts[0]));
    for (let i = 1; i < L.guards; i++) {
        const [x, z] = cells[(i - 1) % cells.length], pts = [[x - 7, z + 7], [x + 7, z + 7], [x + 7, z - 7], [x - 7, z - 7]], s = i % 4;
        guards.push(guard([...pts.slice(s), ...pts.slice(0, s)], shirts[i % 4]));
    }
}
const $ = (id) => document.getElementById(id);
const keys = {}, joy = { x: 0, y: 0 };
let run = false, act = false, state = 'menu', time = 0, got = 0, alarm = 0, prog = 0, walk = 0;
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'Escape')
    pause(); if (e.code.startsWith('Arrow') || e.code === 'Space')
    e.preventDefault(); });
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
    level = Math.min(level, save.unlocked);
    openScreen('home', 'Babi Ngepet', `★ ${total()} / ${LEVELS.length * 3}   ${DIFF[save.diff].name}`, `▶ Main level ${level + 1}`);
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
    openScreen('sub', 'Cara main', 'Berdiri di lingkaran kuning dan tahan Ngepet. Hindari cahaya senter. Lari itu berisik. Geser layar untuk memutar kamera. Keyboard: WASD, Q/E kamera, Shift, Spasi, Esc.');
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
    level = i;
    build(i);
    time = got = alarm = prog = peak = 0;
    spotted = false;
    pig.position.set(0, 0, 0);
    pig.rotation.y = 0;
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
    const dot = (x, z, col) => { c.fillStyle = col; c.fillRect(70 + x * k - 3, 135 + (z - 6) * k - 3, 6, 6); };
    houses.forEach(h => dot(h.x, h.z, h.done ? '#555' : '#ffd04a'));
    guards.forEach(q => dot(q.g.position.x, q.g.position.z, '#ff453a'));
    dot(pig.position.x, pig.position.z, '#f2a6aa');
}
$('pause').onclick = pause;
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
// third-person orbit camera: drag to look around, wheel to zoom
let camYaw = 0, camPitch = 0.25, camDist = 4.6, curDist = 4.6;
const drags = new Map(), view = R.domElement;
view.style.touchAction = 'none';
view.onpointerdown = (e) => { view.setPointerCapture(e.pointerId); drags.set(e.pointerId, [e.clientX, e.clientY]); };
view.onpointermove = (e) => {
    const last_ = drags.get(e.pointerId);
    if (!last_ || state !== 'play')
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
    const tx = pig.position.x, tz = pig.position.z, flat = Math.cos(camPitch), rise = Math.sin(camPitch);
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
    $('count').textContent = `Ngepet : ${got} / ${LEVELS[level].quota}`;
    $('time').textContent = `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    sun.position.set(pig.position.x - 8, 16, pig.position.z + 4);
    sun.target.position.copy(pig.position);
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
