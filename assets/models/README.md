# Models

All characters, buildings, props and foliage in the game are GLB models from this folder (raw sources are kept locally in `src/`, which is gitignored). They are loaded by `js/glb.js` (skinned characters + static/multi-material props, WebP textures, MASK/BLEND alpha) and built by `tools/build_models.py`.

## Optimized outputs (committed)

| File | Character / prop | Details | Mesh | Textures | Size |
|---|---|---|---|---|---|
| `pig.glb` | Babi Ngepet (wild boar / babi hutan) | 17 joints (root, hips, spine, chest, neck, head, ear_L/R, tail, 4x upper/lower leg); clips `Idle`, `Walk`, `Run`, `Act`; 2 materials: `BoarFur` (pale neutral fur detail atlas, tinted in-engine, default charcoal `baseColorFactor`) + `BoarGear` (sack, rope, hooves, ivory tusks, dark mane, scrotum); added geometry: 2 curved tusks, 10 dorsal-mane tufts, male scrotum | ~4.8k tris / 4,077 split verts | 512x WebP basecolor + normal | ~371 KB |
| `villager.glb` | Warga / Hunter / Penjaga Lilin | 23 joints (root, pelvis, 3 spine, neck, Head, clavicle/upperarm/lowerarm/hand L/R, thigh/calf/foot/ball L/R); clips `Idle`, `Walk`, `Run`; 2 materials: `Body` + `Shirt` (white tank top split for tinting, same atlas) | 3,341 tris / 2,913 split verts | 512x WebP basecolor + normal | ~301 KB |
| `house.glb` | Plaster village house (`wall` grid houses + porch landmarks) | static, front porch faces +Z; rendered at 6.5× → 5.1×5.1 m footprint, ~5 m tall | 3,474 tris, 1 material | 512² WebP basecolor + normal | ~230 KB |
| `cabin.glb` | Wooden log cabin (`cream` grid houses) | static, 7 primitives/materials incl. `Glass` (BLEND); rendered at 1.1× → 5.7×4.0×4.0 m | 4,231 tris | 6× 256² WebP basecolor | ~491 KB |
| `shed.glb` | Blue worn shed (`shedHouse` landmark) | static, 6 primitives/materials incl. `Glass` (BLEND); rendered at 1.1× → 6.4×3.6×3.5 m model (6.0×4.0 m collider) | 2,086 tris | 5× 256² WebP basecolor | ~188 KB |
| `scooter.glb` | Suzuki PV 50 moped (in front of the blue shed) | static, 1.63×1.19×0.70 m, front +X | 3,744 tris, 1 material | 512² WebP basecolor + normal | ~167 KB |
| `clothesline.glb` | Old clothes line with rags (`clothes` spots) | static, normalized 1.9 m tall (1.84×3.61 m footprint), long axis Z | 2,755 tris, 1 material | 512² WebP basecolor | ~130 KB |
| `fence.glb` | Tall plank fence section (garden/yards) | static, 2.30 m long (Z) × 0.17 m thick × 1.62 m tall | 305 tris, 1 material | 512² WebP basecolor | ~56 KB |
| `fence_long.glb` | Long wooden fence section (garden/yards) | static, 2.27 m long (Z) × 0.11 m thick × 1.25 m tall | 694 tris, 1 material | 512² WebP basecolor | ~83 KB |
| `wall.glb` | Concrete wall panel (perimeter & backyard walls) | static, 5.0 m long (X) × 0.42 m thick × 3.07 m tall | 20 tris, 1 material | 512² WebP basecolor + normal | ~79 KB |
| `wall_pillar.glb` | Concrete wall pillar | static, 0.75 × 3.06 × 0.81 m | 52 tris, 1 material | 512² WebP basecolor + normal | ~81 KB |
| `tree.glb` | Tree variant A (boundary, garden, house-side) | static, "Tree 1" of the low-poly pack, normalized height 1.0, trunk base at origin | 816 tris, 1 material | 256² WebP RGBA cutout (MASK, cutoff 0.4) | ~74 KB |
| `tree2.glb` | Tree variant B (mixed ~38% into all trees) | static, vegetation pack group "1" (bark + leaf cards), normalized height 1.0 | 1,117 tris, 2 materials | 512² WebP bark + 512×256 RGBA cutout leaves | ~214 KB |
| `fern.glb` | Fern (`paporotnik`, 2.26 m wide × 0.61 m) | static, alpha-cutout | 116 tris | 512×256 WebP RGBA (MASK) | ~52 KB |
| `fern2.glb` | Small fern (`paporotnik2`, 1.6 m × 0.53 m) | static, alpha-cutout | 162 tris | 256×512 WebP RGBA (MASK) | ~44 KB |
| `mushroom.glb` | Mushroom cluster (0.28 m) | static, alpha-cutout | 4 tris | 256² WebP RGBA (MASK) | ~15 KB |

Game usage worth knowing:
- `js/layout.js` generates the map procedurally from a per-spawn/per-round seed (explicit seed for MP sync): lots use spacing `S = 10.5` m from `Z0 = -25` (levels 1–4: 4×3, levels 5–8: 5×4), but house positions are jittered inside each lot, orientations are randomized (0/90/180/270°), and kinds/materials/landmarks/props are re-rolled every seed. `addHouse` has three collider/mark profiles: `house` (5.1×5.1, steal mark offset x=-1.15, z=+3.75), `cabin` (5.2×3.8, mark +2.95), `shed` (6.0×4.0, mark +3.15); `cream` grid houses use `cabin.glb`, `wall` houses use `house.glb`; porch landmarks keep `house.glb` with a cream tint.
- Concrete walls are generated in `js/layout.js` (`data.walls`: perimeter sides, back wall, pillars + 3–6 random free-standing walls with optional pillars; colliders in `solids`, BFS reachability checked) and rendered from `wall.glb` / `wall_pillar.glb` at `WALL_SCALE = 0.85`.
- `house.glb` walls/veranda are centered on the house origin (`HOUSE_OFF_X=-0.076*6.5`, `HOUSE_OFF_Z=0.0175*6.5`) so they match the shared collider/mark.
- All other props are baked to base-at-origin + horizontally centered during the build, so the game only applies scale/rotation.
- Scattered fences, walls, trees, ferns and mushrooms are batched into `InstancedMesh`es (one per model primitive) via `flushBatches()` in `src/game.ts`; house/cabin/shed/scooter/clothesline spawn as individual groups. Trees are rejected by `treeClear()` when their canopy (`height * 0.35` for `tree.glb`, `height * 0.42` for `tree2.glb`) would overlap any house roof.
- Grass is not a GLB: `assets/textures/grass_tuft.webp` (256² RGBA, keyed out of the supplied `grass_tuft_v2.png` by `tools/build_grass.py`) is mapped onto crossed alpha-tested cards in one `InstancedMesh` (`MeshLambertMaterial`, `alphaTest 0.42`, up-facing normals, no shadow pass). Its texture/geometry/material are cached and reused across rounds; tufts are thinned automatically on low-power/mobile devices (1/2, or 1/4 on low-end/`?lowfx=1`).
- `tree2.glb` rows: bark is opaque, leaves use `MASK`; `tree.glb` uses `MASK` for its whole material.

## Raw sources (in `src/`, gitignored)

| Raw file | Origin | Verts / tris | Textures | Size |
|---|---|---|---|---|
| `babi_ngepet_pig_asset.glb` | Meshy (project) | 58,993 / 20,009 | 3× 2048² PNG | 13.5 MB |
| `villager_character_asset.glb` | Meshy (project) | 25,633 / 8,794 | 3× 2048² PNG | 9.4 MB |
| `village_house_asset.glb` | Meshy (project) | 35,503 / 13,033 | 3× 2048² PNG | 15.8 MB |
| `tree_low_poly_lowpoly.glb` | Sketchfab, 00amza, CC-BY-4.0 | 2 trees: 1,183/816 + 864/813 tris | 256² RGBA PNG | 0.17 MB |
| `wooden_log_cabin.glb` | Sketchfab, donnichols, CC-BY-4.0 | 15,453 / 8,776 (8 meshes, 7 mats) | 16 textures | 14.0 MB |
| `worn_shed_pbr_game-ready.glb` | Sketchfab, donnichols, CC-BY-4.0 | 2,773 / 2,086 (8 meshes, 6 mats) | 18 textures | 13.3 MB |
| `low_poly_vegetation_for_games.glb` | Sketchfab, denoises, CC-BY-4.0 | 19,083 / 9,008 (17 meshes, 17 mats: 4 trees, 2 ferns, mushroom, cards) | 11 textures | 5.8 MB |
| `mobile_optimized_suzuki_pv_50.glb` | Sketchfab, Jorma Rysky, CC-BY-4.0 | 3,511 / 3,744 | 3 textures | 2.0 MB |
| `Old_cloth_Line_game_asset.glb` | supplied (no metadata) | 3,035 / 4,592 | 4 textures | 18.4 MB |
| `Modular_fence_sections_of_wooden_planks.glb` | supplied (no metadata) | 6,358 / 3,279 (8 fence sections, 1 mat) | 4 textures | 5.0 MB |
| `wall_low_poly.glb` | Sketchfab, adventurer, CC-BY-4.0 | 176 / 94 (3 loose pieces: panel + 2 pillars, 1 mat) | 3 PNG | 4.0 MB |
| `grass_tuft_v2.png` | supplied grass sprite (no metadata) | — | 420² RGB PNG (flat backdrop, keyed by `tools/build_grass.py`) | 0.2 MB |

## Processing in `tools/build_models.py`

1. Pig/villager/house: weld duplicate vertices, collapse-decimate (pig 21%, villager 38%, house 27%), skin/normalize, 512x WebP basecolor + normal. Pig is rebuilt as a wild boar (babi hutan): the pink skin atlas is repainted into a pale neutral fur detail map (dark snout/lower legs/dorsal shading baked in, tinted in-engine via the `BoarFur` material colour), tusks/mane/scrotum geometry is appended with swatch UVs in free atlas space, and faces are split into `BoarFur` (tintable) vs `BoarGear`; `BoarFur` gets a default `baseColorFactor` for the charcoal-brown boar coat. Villager tank-top faces are split into a tintable `Shirt` material sharing the same atlas textures.
2. Cabin/shed: bake node transforms, per-part decimate (cabin detail 32% / wood 58%), 256² WebP basecolors only, metallic 0, glass → translucent BLEND material; join into one multi-material mesh, recenter/ground.
3. Scooter: 512² WebP basecolor + normal, bake transforms, center/ground.
4. Clothesline: decimate 60%, 512² WebP basecolor, normalize height to 1.9 m, center/ground.
5. Fence: keep sections `SM_Old_Wooden_Planks_4` (tall, scaled to ~2.30 m long × 1.62 m tall) and `SM_Old_Wooden_Planks_2` (long, ~2.27 m long × 1.25 m tall), decimate 20%, 512² WebP basecolor, center/ground.
6. Wall: `wall_low_poly.glb` is split into loose pieces; the concrete panel (x center -300..300) becomes `wall.glb` (5.0×3.07×0.42 m) and pillar A (x 300..450) becomes `wall_pillar.glb` (0.75×3.06×0.81 m); 512² WebP basecolor + normal, unit scale 0.01, center/ground.
7. Vegetation: pick group `1` → `tree2.glb` (height 1.0, trunk base at origin; bark opaque, leaf cards MASK), groups `3`/`4` → ferns, group `13` → mushroom; alpha-cutout WebP textures; center/ground.
8. Tree: pick "Tree 1", normalize height 1.0, trunk base at origin, 256² RGBA WebP, MASK cutoff 0.4.
9. Characters: analytic skin weights + villager clips retargeted from Quaternius CC0 UAL (`Idle_Loop`→`Idle`, `Walk_Loop`→`Walk`, `Jog_Fwd_Loop`→`Run`); pig clips authored on its rig.
10. Grass sprite (`tools/build_grass.py`, outside Blender): key out the flat blue-grey backdrop of `grass_tuft_v2.png`, un-premultiply edge colours, crop/pad to square, resize to 256² RGBA WebP (`assets/textures/grass_tuft.webp`).

Runtime sharing: `BABI_GLB.load(url)` parses a GLB once (geometries, textures, clips). `spawn()` creates its own node copies, cloned material(s) (per material index), skeleton/mixer for characters; geometry and textures are shared. Static models may have multiple mesh nodes/primitives/materials and alpha `MASK`/`BLEND` modes. Skinned characters may be multi-primitive (`pig.glb`: `BoarFur`/`BoarGear`; `villager.glb`: `Body`/`Shirt`): the loader merges the primitives into one skinned geometry with material groups + material array; each spawned instance exposes `inst.materials` and `inst.mat(name)` so the game tints `BoarFur` (pig fur colour) and `Shirt` (human shirt colour) via `material.color`.

## Credits / licenses

- Raw pig, villager & house meshes/textures: provided for this project (generated with Meshy, `generator: meshy-downloader 1.0.0`).
- **Tree**: "Tree low poly lowpoly" by **00amza** — CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/), source: https://sketchfab.com/3d-models/tree-low-poly-lowpoly-73201f05280d48dcb10ed4ca362d69f8 (only "Tree 1" used in `tree.glb`).
- **Wooden Log Cabin** by **donnichols** — CC-BY-4.0, source: https://sketchfab.com/3d-models/wooden-log-cabin-21bf3df011b147598cdb43fea839cef7 (processed into `cabin.glb`).
- **Worn Shed PBR Game-Ready** by **donnichols** — CC-BY-4.0, source: https://sketchfab.com/3d-models/worn-shed-pbr-game-ready-be6edd62e55a4f9a99da940fc164a5b9 (processed into `shed.glb`).
- **Low poly vegetation for games** by **denoises** — CC-BY-4.0, source: https://sketchfab.com/3d-models/low-poly-vegetation-for-games-cdac82eb61ab4d83bf162b4c44b44d6d (groups 1/3/4/13 processed into `tree2.glb`, `fern.glb`, `fern2.glb`, `mushroom.glb`).
- **[Mobile Optimized] Suzuki PV 50** by **Jorma Rysky (Joona Venäläinen)** — CC-BY-4.0, source: https://sketchfab.com/3d-models/mobile-optimized-suzuki-pv-50-2417ca0dab054765981cbd7ddc5efd1c (processed into `scooter.glb`).
- **Old_cloth_Line_game_asset.glb** and **Modular_fence_sections_of_wooden_planks.glb**: supplied for this project; no license/author metadata was embedded in the files (verify licensing before redistribution). Processed into `clothesline.glb`, `fence.glb`, `fence_long.glb`.
- **Wall low poly** by **adventurer** (https://sketchfab.com/ahmagh2e) — CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/), source: https://sketchfab.com/3d-models/wall-low-poly-98ff2cd52fee41e09ca846e5bbd0521d (concrete panel + pillar processed into `wall.glb`, `wall_pillar.glb`).
- **Grass sprite** (`grass_tuft_v2.png` → `assets/textures/grass_tuft.webp`): supplied for this project; no license/author metadata was embedded in the file (verify licensing before redistribution).
- Villager animation clips retargeted from the **Universal Animation Library** by **Quaternius** — CC0 1.0 (public domain). Downloaded as `UAL1_Standard.glb` from `NafisRayan/Animate-Rigged-Humanoid-No-Blender` → `Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb`. Only three clips are retargeted; no UAL mannequin mesh, textures or other clips are included.
- Pig animation clips (`Idle`, `Walk`, `Run`, `Act`) are original procedural keyframes generated in `tools/build_models.py`.

## Rebuild

```bash
# Blender 5.2+; raw GLBs in assets/models/src/; UAL1_Standard.glb downloaded separately (only needed for villager)
blender -b --factory-startup --python tools/build_models.py -- --ual /path/to/UAL1_Standard.glb
# --only all | both | props (all props incl. wall) | pig | villager | house | tree | cabin | shed | scooter | clothesline | fence | wall | vegetation

# grass tuft texture (no Blender needed: Python 3 + numpy + Pillow):
python tools/build_grass.py    # -> assets/textures/grass_tuft.webp
```

Outputs overwrite the corresponding `*.glb` files in this folder.
