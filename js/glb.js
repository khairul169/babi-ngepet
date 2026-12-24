/* Minimal GLB (glTF 2.0 binary) loader for the optimized models in assets/models.
 * Supports:
 *  - skinned, animated characters: one skinned mesh (POSITION/NORMAL/TEXCOORD_0/JOINTS_0/WEIGHTS_0),
 *    optionally with several primitives/materials (merged into geometry groups + material array),
 *    skin joints + inverse bind matrices and sampled T/R/S animation clips;
 *  - static props: any number of mesh nodes / primitives / materials (multi-material meshes included);
 *  - embedded WebP/PNG/JPEG textures (incl. EXT_texture_webp), PBR base color + normal map,
 *    alphaMode MASK (alphaTest cutout, e.g. foliage) and BLEND;
 *  - node hierarchy with TRS/matrix transforms.
 * Each spawn() shares geometry/textures/clips but gets its own nodes, material clones, skeleton and mixer.
 */
(function (global) {
  'use strict';

  var COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  var CTORS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

  function readAccessor(json, bin, index) {
    var a = json.accessors[index];
    var bv = json.bufferViews[a.bufferView];
    var comps = COMPS[a.type];
    var Ctor = CTORS[a.componentType];
    var count = a.count;
    var elem = Ctor.BYTES_PER_ELEMENT;
    var base = (bv.byteOffset || 0) + (a.byteOffset || 0);
    var stride = bv.byteStride || comps * elem;
    var out;
    var i, c;
    if (stride === comps * elem && base % elem === 0) {
      out = new Ctor(count * comps);
      out.set(new Ctor(bin, base, count * comps));
    } else {
      out = new Ctor(count * comps);
      var dv = new DataView(bin);
      for (i = 0; i < count; i++) {
        for (c = 0; c < comps; c++) {
          var off = base + i * stride + c * elem;
          var v;
          switch (a.componentType) {
            case 5120: v = dv.getInt8(off); break;
            case 5121: v = dv.getUint8(off); break;
            case 5122: v = dv.getInt16(off, true); break;
            case 5123: v = dv.getUint16(off, true); break;
            case 5125: v = dv.getUint32(off, true); break;
            default: v = dv.getFloat32(off, true);
          }
          out[i * comps + c] = v;
        }
      }
    }
    if (a.normalized && a.componentType !== 5126) {
      var denom = a.componentType === 5121 ? 255 : a.componentType === 5123 ? 65535 : a.componentType === 5120 ? 127 : 32767;
      var f = new Float32Array(out.length);
      for (i = 0; i < out.length; i++) { var val = out[i] / denom; f[i] = val < -1 ? -1 : val; }
      out = f;
    }
    return out;
  }

  function texImageIndex(json, texIndex) {
    var t = json.textures[texIndex];
    if (t.extensions && t.extensions.EXT_texture_webp && t.extensions.EXT_texture_webp.source !== undefined) return t.extensions.EXT_texture_webp.source;
    return t.source;
  }

  function parseGLB(buf) {
    var dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('Bukan file GLB');
    var off = 12, json = null, bin = null;
    while (off + 8 <= dv.byteLength) {
      var len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      var data = new Uint8Array(buf, off + 8, len);
      if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder('utf-8').decode(data));
      else if (type === 0x004E4942) bin = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      off += 8 + len;
    }
    if (!json || !bin) throw new Error('GLB tidak lengkap');
    return { json: json, bin: bin };
  }

  function loadImageElement(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('Gagal memuat tekstur')); };
      img.src = url;
    });
  }

  function makeTexture(img, isColor) {
    var tex = new THREE.Texture(img);
    tex.flipY = false;
    tex.encoding = isColor ? THREE.sRGBEncoding : THREE.LinearEncoding;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function load(url) {
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' untuk ' + url);
      return res.arrayBuffer();
    }).then(function (buf) {
      var parsed = parseGLB(buf);
      var json = parsed.json, bin = parsed.bin;
      var texCache = {};
      function getTexture(texIndex, isColor) {
        var imgIndex = texImageIndex(json, texIndex);
        var key = imgIndex + (isColor ? ':c' : ':n');
        if (texCache[key]) return texCache[key];
        var bv = json.bufferViews[json.images[imgIndex].bufferView];
        var bytes = new Uint8Array(bin, bv.byteOffset || 0, bv.byteLength);
        var mime = json.images[imgIndex].mimeType || 'image/png';
        var blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
        return loadImageElement(blobUrl).then(function (img) {
          URL.revokeObjectURL(blobUrl);
          var tex = makeTexture(img, isColor);
          texCache[key] = tex;
          return tex;
        });
      }
      function getTextureImageIndex(texIndex) {
        return texImageIndex(json, texIndex);
      }

      var firstMesh = json.meshes[0];
      var skinnedPrims = firstMesh.primitives;
      var firstPrim = skinnedPrims[0];
      var firstAttrs = firstPrim.attributes;
      var isSkinned = !!(json.skins && json.skins.length && firstAttrs.JOINTS_0 !== undefined && firstAttrs.WEIGHTS_0 !== undefined);
      function concatArrays(list, Ctor) {
        var total = 0, i;
        for (i = 0; i < list.length; i++) total += list[i].length;
        var out = new Ctor(total), off = 0;
        for (i = 0; i < list.length; i++) { out.set(list[i], off); off += list[i].length; }
        return out;
      }
      // skinned character with multiple primitives/materials: merge attributes + indices, keep geometry groups.
      function makeMergedSkinnedGeometry(prims) {
        var posL = [], nrmL = [], uvL = [], jiL = [], jwL = [], idxL = [], matIndices = [];
        var vOff = 0, iOff = 0, groups = [];
        for (var pi = 0; pi < prims.length; pi++) {
          var prim = prims[pi], attrs = prim.attributes;
          var p = readAccessor(json, bin, attrs.POSITION);
          var n = attrs.NORMAL !== undefined ? readAccessor(json, bin, attrs.NORMAL) : null;
          var tx = attrs.TEXCOORD_0 !== undefined ? readAccessor(json, bin, attrs.TEXCOORD_0) : null;
          var jj = readAccessor(json, bin, attrs.JOINTS_0);
          var ww = readAccessor(json, bin, attrs.WEIGHTS_0);
          var vcount = p.length / 3;
          posL.push(p);
          if (n) nrmL.push(n);
          if (tx) uvL.push(tx);
          jiL.push(jj); jwL.push(ww);
          var ix = prim.indices !== undefined ? readAccessor(json, bin, prim.indices) : null;
          if (!ix) { ix = new Uint32Array(vcount); for (var q = 0; q < vcount; q++) ix[q] = q; }
          var shifted = new Uint32Array(ix.length);
          for (var k = 0; k < ix.length; k++) shifted[k] = ix[k] + vOff;
          idxL.push(shifted);
          groups.push({ start: iOff, count: shifted.length, material: matIndices.length });
          matIndices.push(prim.material !== undefined ? prim.material : 0);
          iOff += shifted.length; vOff += vcount;
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(concatArrays(posL, Float32Array), 3));
        if (nrmL.length === prims.length) g.setAttribute('normal', new THREE.BufferAttribute(concatArrays(nrmL, Float32Array), 3));
        if (uvL.length === prims.length) g.setAttribute('uv', new THREE.BufferAttribute(concatArrays(uvL, Float32Array), 2));
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(concatArrays(jiL, Uint16Array), 4));
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(concatArrays(jwL, Float32Array), 4));
        g.setIndex(new THREE.BufferAttribute(concatArrays(idxL, Uint32Array), 1));
        for (var gi = 0; gi < groups.length; gi++) {
          var gr = groups[gi];
          g.addGroup(gr.start, gr.count, gr.material);
        }
        var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        for (var mi = 0; mi < prims.length; mi++) {
          var pa = json.accessors[prims[mi].attributes.POSITION];
          if (!pa.min || !pa.max) continue;
          for (var c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], pa.min[c]); mx[c] = Math.max(mx[c], pa.max[c]); }
        }
        var cx = (mn[0] + mx[0]) / 2, cy = (mn[1] + mx[1]) / 2, cz = (mn[2] + mx[2]) / 2;
        var dx = mx[0] - mn[0], dy = mx[1] - mn[1], dz = mx[2] - mn[2];
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(dx * dx + dy * dy + dz * dz) * 0.5);
        g.userData.shared = true;
        return { geometry: g, materialIndices: matIndices };
      }

      function makeGeometry(prim) {
        var attrs = prim.attributes;
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(readAccessor(json, bin, attrs.POSITION), 3));
        if (attrs.NORMAL !== undefined) g.setAttribute('normal', new THREE.BufferAttribute(readAccessor(json, bin, attrs.NORMAL), 3));
        if (attrs.TEXCOORD_0 !== undefined) g.setAttribute('uv', new THREE.BufferAttribute(readAccessor(json, bin, attrs.TEXCOORD_0), 2));
        if (isSkinned && attrs.JOINTS_0 !== undefined && attrs.WEIGHTS_0 !== undefined) {
          g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(readAccessor(json, bin, attrs.JOINTS_0), 4));
          g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(readAccessor(json, bin, attrs.WEIGHTS_0), 4));
        }
        if (prim.indices !== undefined) g.setIndex(new THREE.BufferAttribute(readAccessor(json, bin, prim.indices), 1));
        var pa = json.accessors[attrs.POSITION];
        var mn = pa.min || [-0.5, -0.5, -0.5];
        var mx = pa.max || [0.5, 0.5, 0.5];
        var cx = (mn[0] + mx[0]) / 2, cy = (mn[1] + mx[1]) / 2, cz = (mn[2] + mx[2]) / 2;
        var dx = mx[0] - mn[0], dy = mx[1] - mn[1], dz = mx[2] - mn[2];
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(dx * dx + dy * dy + dz * dz) * 0.5);
        g.userData.shared = true;
        return g;
      }

      var skinnedGeom = null, skinnedMatIndices = null;
      if (isSkinned) {
        if (skinnedPrims.length > 1) {
          var mergedSkinned = makeMergedSkinnedGeometry(skinnedPrims);
          skinnedGeom = mergedSkinned.geometry;
          skinnedMatIndices = mergedSkinned.materialIndices;
        } else {
          skinnedGeom = makeGeometry(firstPrim);
        }
      }
      var staticParts = [];
      var boundsMin = [1e9, 1e9, 1e9], boundsMax = [-1e9, -1e9, -1e9];
      function extendBounds(mn, mx) {
        for (var k = 0; k < 3; k++) { boundsMin[k] = Math.min(boundsMin[k], mn[k]); boundsMax[k] = Math.max(boundsMax[k], mx[k]); }
      }
      if (isSkinned) {
        for (var sp0 = 0; sp0 < skinnedPrims.length; sp0++) {
          var pa0 = json.accessors[skinnedPrims[sp0].attributes.POSITION];
          if (pa0.min && pa0.max) extendBounds(pa0.min, pa0.max);
        }
      } else {
        for (var mi2 = 0; mi2 < json.nodes.length; mi2++) {
          var nd = json.nodes[mi2];
          if (nd.mesh === undefined) continue;
          var mdef = json.meshes[nd.mesh];
          for (var pi = 0; pi < mdef.primitives.length; pi++) {
            var pr = mdef.primitives[pi];
            var pg = makeGeometry(pr);
            var paa = json.accessors[pr.attributes.POSITION];
            extendBounds(paa.min, paa.max);
            staticParts.push({ node: mi2, geometry: pg, material: pr.material !== undefined ? pr.material : 0, name: mdef.name || '' });
          }
        }
      }
      var bounds = { min: boundsMin, max: boundsMax };

      var skin = isSkinned ? json.skins[0] : null;
      var jointSet = {};
      if (skin) for (var ji = 0; ji < skin.joints.length; ji++) jointSet[skin.joints[ji]] = true;
      var ibmRaw = skin ? readAccessor(json, bin, skin.inverseBindMatrices) : null;
      var baseInverses = [];
      if (skin) for (var bi = 0; bi < skin.joints.length; bi++) baseInverses.push(new THREE.Matrix4().fromArray(ibmRaw, bi * 16));

      var meshNodeIndex = -1;
      for (var ni = 0; ni < json.nodes.length; ni++) if (json.nodes[ni].mesh !== undefined) { meshNodeIndex = ni; break; }

      // shared animation clips
      var clips = [];
      var anims = json.animations || [];
      for (var ai = 0; ai < anims.length; ai++) {
        var an = anims[ai], tracks = [];
        for (var ci = 0; ci < an.channels.length; ci++) {
          var ch = an.channels[ci], smp = an.samplers[ch.sampler];
          var target = json.nodes[ch.target.node];
          if (!target || !target.name) continue;
          var times = readAccessor(json, bin, smp.input);
          var vals = readAccessor(json, bin, smp.output);
          var path = ch.target.path;
          if (path === 'rotation') tracks.push(new THREE.QuaternionKeyframeTrack(target.name + '.quaternion', times, vals));
          else if (path === 'translation') tracks.push(new THREE.VectorKeyframeTrack(target.name + '.position', times, vals));
          else if (path === 'scale') tracks.push(new THREE.VectorKeyframeTrack(target.name + '.scale', times, vals));
        }
        var dur = 0;
        for (var ti = 0; ti < tracks.length; ti++) dur = Math.max(dur, tracks[ti].times[tracks[ti].times.length - 1] || 0);
        clips.push(new THREE.AnimationClip(an.name || ('clip' + ai), dur, tracks));
      }

      // shared base materials (one per glTF material)
      var baseMats = [];
      var texPromises = [];
      function addMaterial(def) {
        var md = def || {};
        var pbr = md.pbrMetallicRoughness || {};
        var bm = new THREE.MeshStandardMaterial();
        bm.name = md.name || ('mat_' + url + '_' + baseMats.length);
        bm.metalness = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 1;
        bm.roughness = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 1;
        if (pbr.baseColorFactor) {
          bm.color.fromArray(pbr.baseColorFactor);
          if (pbr.baseColorFactor.length > 3) bm.opacity = pbr.baseColorFactor[3];
        }
        bm.side = md.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
        if (md.alphaMode === 'MASK') {
          bm.alphaTest = md.alphaCutoff !== undefined ? md.alphaCutoff : 0.5;
          bm.transparent = false;
        } else if (md.alphaMode === 'BLEND') {
          bm.transparent = true;
          bm.depthWrite = false;
        }
        bm.userData.shared = true;
        if (pbr.baseColorTexture) {
          texPromises.push(getTexture(pbr.baseColorTexture.index, true).then(function (t) { bm.map = t; bm.needsUpdate = true; }));
        }
        if (md.normalTexture) {
          var ns = md.normalTexture.scale !== undefined ? md.normalTexture.scale : 1;
          texPromises.push(getTexture(md.normalTexture.index, false).then(function (t) {
            bm.normalMap = t; bm.normalScale = new THREE.Vector2(ns, ns); bm.needsUpdate = true;
          }));
        }
        baseMats.push(bm);
        return bm;
      }
      var mdefs = json.materials && json.materials.length ? json.materials : [{}];
      for (var mm2 = 0; mm2 < mdefs.length; mm2++) addMaterial(mdefs[mm2]);

      return Promise.all(texPromises).then(function () {
        function spawn() {
          var root = new THREE.Group();
          root.name = 'GLBRoot';
          var objects = {};
          function buildNode(index, parent) {
            var n = json.nodes[index];
            var o = jointSet[index] ? new THREE.Bone() : new THREE.Object3D();
            o.name = n.name || ('node_' + index);
            if (n.matrix) {
              var m = new THREE.Matrix4().fromArray(n.matrix);
              m.decompose(o.position, o.quaternion, o.scale);
            } else {
              if (n.translation) o.position.fromArray(n.translation);
              if (n.rotation) o.quaternion.fromArray(n.rotation);
              if (n.scale) o.scale.fromArray(n.scale);
            }
            objects[index] = o;
            if (parent) parent.add(o);
            var kids = n.children || [];
            for (var k = 0; k < kids.length; k++) {
              if (isSkinned && kids[k] === meshNodeIndex) continue;
              buildNode(kids[k], o);
            }
            return o;
          }
          var sceneNodes = json.scenes[json.scene || 0].nodes;
          for (var si = 0; si < sceneNodes.length; si++) {
            var top = buildNode(sceneNodes[si], null);
            root.add(top);
          }
          var bones = [], skeleton = null, meshes = [], materials = [], material = null, mesh = null;
          if (isSkinned) {
            for (var j = 0; j < skin.joints.length; j++) bones.push(objects[skin.joints[j]]);
            var inv = [];
            for (var q = 0; q < baseInverses.length; q++) inv.push(baseInverses[q].clone());
            skeleton = new THREE.Skeleton(bones, inv);
            if (skinnedMatIndices && skinnedMatIndices.length > 1) {
              var skMats = [];
              for (var smi = 0; smi < skinnedMatIndices.length; smi++) {
                var skSrc = baseMats[skinnedMatIndices[smi]] || baseMats[0];
                var skClone = skSrc.clone();
                skClone.userData.shared = false;
                skMats.push(skClone);
                materials.push(skClone);
              }
              material = skMats[0];
              mesh = new THREE.SkinnedMesh(skinnedGeom, skMats);
            } else {
              material = baseMats[firstPrim.material !== undefined ? firstPrim.material : 0].clone();
              material.userData.shared = false;
              mesh = new THREE.SkinnedMesh(skinnedGeom, material);
            }
            mesh.name = firstMesh.name || 'SkinnedMesh';
            mesh.frustumCulled = false;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            root.add(mesh);
            mesh.bind(skeleton, new THREE.Matrix4());
            meshes.push(mesh);
            if (!(skinnedMatIndices && skinnedMatIndices.length > 1)) materials.push(material);
          } else {
            var matClones = {}, meshList = [];
            for (var spi = 0; spi < staticParts.length; spi++) {
              var sp = staticParts[spi];
              var parentObj = objects[sp.node];
              if (!parentObj) continue;
              var mi = (sp.material !== undefined && baseMats[sp.material]) ? sp.material : 0;
              if (!matClones[mi]) {
                var cm = baseMats[mi].clone();
                cm.userData.shared = false;
                matClones[mi] = cm;
                materials.push(cm);
              }
              var sm = new THREE.Mesh(sp.geometry, matClones[mi]);
              sm.name = sp.name || 'Mesh';
              sm.castShadow = true;
              sm.receiveShadow = true;
              parentObj.add(sm);
              meshList.push(sm);
            }
            meshes = meshList;
            mesh = meshes[0] || null;
            material = materials[0] || null;
          }
          var mixer = new THREE.AnimationMixer(root);
          var actions = {};
          for (var c = 0; c < clips.length; c++) {
            var act = mixer.clipAction(clips[c]);
            act.setLoop(THREE.LoopRepeat, Infinity);
            actions[clips[c].name] = act;
          }
          var currentName = null, currentAction = null;
          function play(name, fade, timeScale) {
            var next = actions[name];
            if (!next) return;
            if (fade === undefined) fade = 0.18;
            if (timeScale === undefined) timeScale = 1;
            if (name === currentName) { next.setEffectiveTimeScale(timeScale); return; }
            if (currentAction) currentAction.fadeOut(fade);
            next.reset();
            next.setEffectiveTimeScale(timeScale);
            next.setEffectiveWeight(1);
            if (fade > 0) next.fadeIn(fade);
            next.play();
            currentName = name;
            currentAction = next;
          }
          function update(dt) { mixer.update(dt); }
          function tint(color) {
            for (var k = 0; k < materials.length; k++) materials[k].color.set(color);
          }
          function matByName(name) {
            for (var k = 0; k < materials.length; k++) if (materials[k].name === name) return materials[k];
            return null;
          }
          return {
            root: root, mesh: mesh, meshes: meshes, skeleton: skeleton, bones: bones, boneMap: objects,
            material: material, materials: materials, mat: matByName, tint: tint,
            clips: clips.map(function (cl) { return cl.name; }), mixer: mixer, play: play, update: update
          };
        }
        return {
          url: url, geometry: skinnedGeom || (staticParts[0] && staticParts[0].geometry),
          baseMaterial: baseMats[0], baseMaterials: baseMats, clips: clips,
          bounds: bounds, spawn: spawn, animations: clips.map(function (cl) { return cl.name; })
        };
      });
    });
  }

  global.BABI_GLB = { load: load };
})(window);
