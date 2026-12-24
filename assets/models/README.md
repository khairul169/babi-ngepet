# Character models

The game renders real 3D characters from this folder:

| File | Character | Rig | Animation clips | Mesh | Textures | Size |
|---|---|---|---|---|---|---|
| `pig.glb` | Babi Ngepet | 17 joints: root, hips, spine, chest, neck, head, ear_L/R, tail, 4× upper/lower leg | `Idle`, `Walk`, `Run`, `Act` | 4,200 tris / 3,452 split verts | 512×512 WebP basecolor + normal | ~312 KB |
| `villager.glb` | Warga / Hunter / Penjaga Lilin | 23 joints: root, pelvis, 3 spine, neck, Head, clavicle/upperarm/lowerarm/hand L/R, thigh/calf/foot/ball L/R | `Idle`, `Walk`, `Run` | 3,341 tris / 2,818 split verts | 512×512 WebP basecolor + normal | ~295 KB |

Both are loaded by `js/glb.js`; source builds come from `tools/build_models.py`.

## What was optimized for mobile

Raw sources (kept locally, not committed; listed in `.gitignore`):

| Raw file | Verts / tris | Textures | Size |
|---|---|---|---|
| `babi_ngepet_pig_asset.glb` (Meshy) | 58,993 / 20,007 | 3× 2048² PNG | 14.1 MB |
| `villager_character_asset.glb` (Meshy) | 25,633 / 8,794 | 3× 2048² PNG | 9.8 MB |

Processing in `tools/build_models.py`:
1. Weld duplicate vertices (pig 59k → 10k, villager 25.6k → 4.5k).
2. Collapse-decimate to 21% (pig → 4,200 tris) / 38% (villager → 3,341 tris), triangulated, smooth shaded.
3. Drop the metallicRoughness texture (roughness is a scalar, metallic = 0); keep one 512² basecolor and one 512² normal map, exported as WebP quality 78.
4. Skin weights are computed analytically from mesh regions; villager animation clips are retargeted from Quaternius' CC0 UAL and baked to keyframes.
5. Export one material + one skinned mesh + sampled T/R/S tracks via Blender's glTF exporter.

Runtime sharing: `BABI_GLB.load(url)` parses the GLB once (geometry, textures, clips). `spawn()` creates fresh bones, skeleton, cloned material and an `AnimationMixer`; the pig rig is persistent, each guard/hunter/keeper instance gets its own.

## Credits / licenses

- Raw pig & villager meshes/textures: provided for this project (generated with Meshy, `generator: meshy-downloader 1.0.0`).
- Villager animation clips (`Idle`, `Walk`, `Run`) retargeted from the **Universal Animation Library** by **Quaternius** — CC0 1.0 (public domain). Downloaded as `UAL1_Standard.glb` from `NafisRayan/Animate-Rigged-Humanoid-No-Blender` → `Universal Animation Library[Standard]/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb`. Only three clips are retargeted; no UAL mannequin mesh, textures, or other clips are included in `villager.glb`.
- Pig animation clips (`Idle`, `Walk`, `Run`, `Act`) are original procedural keyframes generated in `tools/build_models.py`.

## Rebuild

```bash
# Blender 5.2+; raw GLBs in this folder; UAL1_Standard.glb downloaded separately
blender -b --factory-startup --python tools/build_models.py -- --ual /path/to/UAL1_Standard.glb
# --only villager | --only pig | (default both)
```

Outputs overwrite `pig.glb` and `villager.glb` in this folder. `village_house_asset.glb` (raw house model) is currently unused by the game.
