/* Minimal GLB (glTF 2.0 binary) loader for the rigged, animated characters in assets/models.
 * Supports: one skinned mesh with POSITION/NORMAL/TEXCOORD_0/JOINTS_0/WEIGHTS_0 + indices,
 * embedded WebP/PNG/JPEG textures (including EXT_texture_webp), PBR base color + normal map,
 * node hierarchy with skin joints and multiple sampled animation clips (T/R/S per node).
 * Each spawn() shares geometry/textures/clips but gets its own bones, skeleton, material and mixer.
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
        var key = isColor ? 'c' : 'n'; // one basecolor + one normal map per asset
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

      var meshDef = json.meshes[0];
      var prim = meshDef.primitives[0];
      var attrs = prim.attributes;
      var geometry = new THREE.BufferGeometry();
      var pos = readAccessor(json, bin, attrs.POSITION);
      geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (attrs.NORMAL !== undefined) geometry.setAttribute('normal', new THREE.BufferAttribute(readAccessor(json, bin, attrs.NORMAL), 3));
      if (attrs.TEXCOORD_0 !== undefined) geometry.setAttribute('uv', new THREE.BufferAttribute(readAccessor(json, bin, attrs.TEXCOORD_0), 2));
      var isSkinned = attrs.JOINTS_0 !== undefined && attrs.WEIGHTS_0 !== undefined;
      if (isSkinned) {
        geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(readAccessor(json, bin, attrs.JOINTS_0), 4));
        geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(readAccessor(json, bin, attrs.WEIGHTS_0), 4));
      }
      var idx = readAccessor(json, bin, prim.indices);
      geometry.setIndex(new THREE.BufferAttribute(idx, 1));
      var min = json.accessors[attrs.POSITION].min || [-0.5, -0.5, -0.5];
      var max = json.accessors[attrs.POSITION].max || [0.5, 0.5, 0.5];
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (min[1] + max[1]) / 2, 0), Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 0.75);
      geometry.userData.shared = true;

      var skin = isSkinned ? (json.skins && json.skins[0]) : null;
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

      // shared base material
      var md = (json.materials && json.materials[0]) || {};
      var pbr = md.pbrMetallicRoughness || {};
      var baseMat = new THREE.MeshStandardMaterial();
      baseMat.name = md.name || ('mat_' + url);
      baseMat.metalness = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 1;
      baseMat.roughness = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 1;
      if (pbr.baseColorFactor) {
        baseMat.color.fromArray(pbr.baseColorFactor);
        if (pbr.baseColorFactor.length > 3) baseMat.opacity = pbr.baseColorFactor[3];
      }
      baseMat.side = md.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
      // Foliage cutout: MASK -> alphaTest (cheap, no sorting); BLEND -> transparent.
      if (md.alphaMode === 'MASK') {
        baseMat.alphaTest = md.alphaCutoff !== undefined ? md.alphaCutoff : 0.5;
        baseMat.transparent = false;
      } else if (md.alphaMode === 'BLEND') {
        baseMat.transparent = true;
        baseMat.depthWrite = false;
      }
      baseMat.userData.shared = true;
      var texPromises = [];
      if (pbr.baseColorTexture) {
        texPromises.push(getTexture(pbr.baseColorTexture.index, true).then(function (t) { baseMat.map = t; baseMat.needsUpdate = true; }));
      }
      if (md.normalTexture) {
        var ns = md.normalTexture.scale !== undefined ? md.normalTexture.scale : 1;
        texPromises.push(getTexture(md.normalTexture.index, false).then(function (t) {
          baseMat.normalMap = t; baseMat.normalScale = new THREE.Vector2(ns, ns); baseMat.needsUpdate = true;
        }));
      }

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
            for (var k = 0; k < kids.length; k++) if (kids[k] !== meshNodeIndex) buildNode(kids[k], o);
            return o;
          }
          var sceneNodes = json.scenes[json.scene || 0].nodes;
          for (var si = 0; si < sceneNodes.length; si++) {
            var top = buildNode(sceneNodes[si], null);
            root.add(top);
          }
          var bones = [];
          if (skin) for (var j = 0; j < skin.joints.length; j++) bones.push(objects[skin.joints[j]]);
          var inv = [];
          if (skin) for (var q = 0; q < baseInverses.length; q++) inv.push(baseInverses[q].clone());
          var skeleton = skin ? new THREE.Skeleton(bones, inv) : null;
          var material = baseMat.clone();
          material.userData.shared = false;
          var mesh;
          if (skin) {
            mesh = new THREE.SkinnedMesh(geometry, material);
            mesh.frustumCulled = false;
          } else {
            mesh = new THREE.Mesh(geometry, material);
            var mn = json.nodes[meshNodeIndex];
            if (mn) {
              if (mn.matrix) {
                var mm = new THREE.Matrix4().fromArray(mn.matrix);
                mm.decompose(mesh.position, mesh.quaternion, mesh.scale);
              } else {
                if (mn.translation) mesh.position.fromArray(mn.translation);
                if (mn.rotation) mesh.quaternion.fromArray(mn.rotation);
                if (mn.scale) mesh.scale.fromArray(mn.scale);
              }
            }
          }
          mesh.name = meshDef.name || (skin ? 'SkinnedMesh' : 'Mesh');
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          root.add(mesh);
          if (skin) mesh.bind(skeleton, new THREE.Matrix4());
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
          return {
            root: root, mesh: mesh, skeleton: skeleton, bones: bones, boneMap: objects, material: material,
            clips: clips.map(function (c) { return c.name; }), mixer: mixer, play: play, update: update
          };
        }
        return {
          url: url, geometry: geometry, baseMaterial: baseMat, clips: clips,
          bounds: { min: min.slice(), max: max.slice() }, spawn: spawn,
          animations: clips.map(function (c) { return c.name; })
        };
      });
    });
  }

  global.BABI_GLB = { load: load };
})(window);
