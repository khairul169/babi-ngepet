# Character models

The game renders real 3D characters from this folder:

| File | Character | Rig | Animation clips | Mesh | Textures | Size |
|---|---|---|---|---|---|---|
| `pig.glb` | Babi Ngepet | 17 joints: root, hips, spine, chest, neck, head, ear_L/R, tail, 4× upper/lower leg | `Idle`, `Walk`, `Run`, `Act` | 4,200 tris / 3,452 split verts | 512×512 WebP basecolor + normal | ~312 KB |
| `villager.glb` | Warga / Hunter / Penjaga Lilin | 23 joints: root, pelvis, 3 spine, neck, Head, clavicle/upperarm/lowerarm/hand L/R, thigh/calf/foot/ball L/R | `Idle`, `Walk`, `Run` | 3,341 tris / 2,818 split verts | 512×512 WebP basecolor + normal | ~295 KB |
| `house.glb` | All village houses (front porch faces local +Z), rendered at 6.5× | none (static mesh) | — | 3,474 tris / 4,711 split verts | 512×512 WebP basecolor + normal | ~230 KB |
| `tree.glb` | Boundary / garden / house-side trees, normalized height 1.0, trunk base at origin | none (static mesh) | — | 816 tris | 256×256 WebP RGBA cutout (MASK, cutoff 0.4) | ~74 KB |

They are loaded by `js/glb.js` (skinned + static meshes, alpha cutout); sources are built from `tools/build_models.py`.

## What was optimized for mobile

Raw sources live in `assets/models/src/` (gitignored):

| Raw file | Verts / tris | Textures | Size |
|---|---|---|---|
| `src/babi_ngepet_pig_asset.glb` (Meshy) | 58,993 / 20,007 | 3× 2048² PNG | 14.1 MB |
| `src/villager_character_asset.glb` (Meshy) | 25,633 / 8,794 | 3× 2048² PNG | 9.8 MB |
| `src/village_house_asset.glb` (Meshy) | 35,503 / 13,033 | 3× 2048² PNG | 16.6 MB |
| `src/tree_low_poly_lowpoly.glb` (Sketchfab, 00amza, CC-BY-4.0) | 2 trees: 1,183 / 816 tris + 864 / 813 tris | 256² RGBA PNG | 0.17 MB |

Processing in `tools/build_models.py`:
1. Pig/villager/house: weld duplicate vertices (pig 59k → 10k, villager 25.6k → 4.5k, house 35.5k → 8.7k), collapse-decimate to 21% / 38% / 27% (→ 4,200 / 3,341 / ~3.5k tris), smooth shading.
2. Textures: drop metallicRoughness (roughness scalar, metallic 0); keep basecolor + normal at 512² WebP (q78) for pig/villager/house. Tree: keep 256² RGBA WebP (q85) and export `alphaMode: MASK` (cutoff 0.4), double-sided.
3. Skin weights for characters are computed analytically from mesh regions; villager clips are retargeted from Quaternius CC0 UAL and baked to keyframes; pig clips are authored on its rig.
4. Tree: pick "Tree 1" from the 2-tree pack, normalize height to 1.0 and move trunk base to (0,0,0); the game scales each tree 5–8 m and adapts its alpha-tested material in `js/glb.js`.
5. House: normalized to its own bbox (walls + veranda ~5.1 m square at the game's 6.5× scale, ~5 m tall), centered on the house origin; roof overhang ~6.5 m. Layout colliders for every house are 5.1×5.1 m and steal marks sit 3.75 m in front.

Runtime sharing: `BABI_GLB.load(url)` parses each GLB once (geometry, textures, clips). `spawn()` creates a cloned material and, for characters, fresh bones, skeleton and an `AnimationMixer`; houses/trees spawn static `Mesh` instances sharing geometry & textures. The pig rig is persistent, each guard/hunter/keeper instance gets its own rig.

## Credits / licenses

- Raw pig, villager & house meshes/textures: provided for this project (generated with Meshy, `generator: meshy-downloader 1.0.0`).
- **Tree**: "Tree low poly lowpoly" by **00amza** — CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/), source: https://sketchfab.com/3d-models/tree-low-poly-lowpoly-73201f05280d48dcb10ed4ca362d69f8 (file `tree_low_poly_lowpoly.glb`; only "Tree 1" is used in `tree.glb`).
- Villager animation clips (`Idle`, `Walk`, `Run`) retargeted from the **Universal Animation Library** by **Quaternius** — CC0 1.0 (public domain). Downloaded as `UAL1_Standard.glb` from `NafisRayan/Animate-Rigged-Humanoid-No-Blender` → `Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb`. Only three clips are retargeted; no UAL mannequin mesh, textures, or other clips are included in `villager.glb`.
- Pig animation clips (`Idle`, `Walk`, `Run`, `Act`) are original procedural keyframes generated in `tools/build_models.py`.

## Rebuild

```bash
# Blender 5.2+; raw GLBs in assets/models/src/; UAL1_Standard.glb downloaded separately (only needed for villager)
blender -b --factory-startup --python tools/build_models.py -- --ual /path/to/UAL1_Standard.glb
# --only house | --only tree | --only pig | --only villager | --only both | --only all
# (--only house, --only tree and --only pig don't need UAL1_Standard.glb)
```

Outputs overwrite `pig.glb`, `villager.glb`, `house.glb` and `tree.glb` in this folder. In the game, houses use `house.glb` at 6.5× (front porch faces local +Z; collider + steal mark come from `js/layout.js`); trees use `tree.glb` scaled 5–8 m for boundary, garden and house-side positions; the porch/shed landmarks keep their extra props (plant pot, bike shelter) around the real house mesh.
