(function (global) {
  'use strict';

  var hexCache = new Map();

  function parseCssColor(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return [0.13, 0.91, 1.0];
    var cached = hexCache.get(colorStr);
    if (cached) return cached;
    var out = [0.13, 0.91, 1.0];
    if (colorStr.charAt(0) === '#') {
      var clean = colorStr.slice(1);
      if (clean.length === 3) {
        clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
      }
      if (clean.length >= 6) {
        var r = parseInt(clean.slice(0, 2), 16);
        var g = parseInt(clean.slice(2, 4), 16);
        var b = parseInt(clean.slice(4, 6), 16);
        if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
          out = [r / 255, g / 255, b / 255];
        }
      }
    } else {
      var m = colorStr.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
      if (m) {
        out = [
          Math.max(0, Math.min(1, Number(m[1]) / 255)),
          Math.max(0, Math.min(1, Number(m[2]) / 255)),
          Math.max(0, Math.min(1, Number(m[3]) / 255))
        ];
      }
    }
    if (hexCache.size < 160) hexCache.set(colorStr, out);
    return out;
  }

  /* =====================================================================
   * 1. ELASTIC SPACE-TIME SPRING-MASS GRID (ZERO-GC Float32Array)
   * =================================================================== */
  function createSpaceTimeGrid(cols, rows) {
    var c = Math.max(6, cols || 13);
    var r = Math.max(8, rows || 22);
    var count = c * r;
    var ox = new Float32Array(count);
    var oy = new Float32Array(count);
    var vx = new Float32Array(count);
    var vy = new Float32Array(count);
    var lastCamX = 0;
    var lastCamY = 0;
    var lastViewW = 390;
    var lastViewH = 693;

    function reset() {
      ox.fill(0);
      oy.fill(0);
      vx.fill(0);
      vy.fill(0);
    }

    function applyImpulse(worldX, worldY, radius, force) {
      var rad = Math.max(24, radius || 120);
      var str = force || 180;
      var radSq = rad * rad;
      var halfW = lastViewW * 0.5;
      var halfH = lastViewH * 0.5;
      for (var row = 0; row < r; row++) {
        var wy = lastCamY - halfH + (row / (r - 1)) * lastViewH;
        var dy = wy - worldY;
        for (var col = 0; col < c; col++) {
          var wx = lastCamX - halfW + (col / (c - 1)) * lastViewW;
          var dx = wx - worldX;
          var dSq = dx * dx + dy * dy;
          if (dSq > 1 && dSq < radSq) {
            var d = Math.sqrt(dSq);
            var falloff = 1 - d / rad;
            var push = str * falloff * falloff;
            var idx = row * c + col;
            vx[idx] += (dx / d) * push;
            vy[idx] += (dy / d) * push;
          }
        }
      }
    }

    function update(dt, camX, camY, viewW, viewH, gravityWells, beatPulse) {
      lastCamX = camX;
      lastCamY = camY;
      lastViewW = viewW > 0 ? viewW : 390;
      lastViewH = viewH > 0 ? viewH : 693;
      var stepDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
      var stiffness = 36;
      var damping = Math.exp(-6.4 * stepDt);
      var maxDisp = 34;
      var halfW = lastViewW * 0.5;
      var halfH = lastViewH * 0.5;
      var beatPush = (beatPulse || 0) * 14;
      var wells = gravityWells || [];

      for (var row = 0; row < r; row++) {
        var ry = (row / (r - 1)) * lastViewH;
        var wy = lastCamY - halfH + ry;
        for (var col = 0; col < c; col++) {
          var rx = (col / (c - 1)) * lastViewW;
          var wx = lastCamX - halfW + rx;
          var idx = row * c + col;
          var xOff = ox[idx];
          var yOff = oy[idx];
          var fx = -stiffness * xOff;
          var fy = -stiffness * yOff;

          for (var w = 0; w < wells.length; w++) {
            var well = wells[w];
            var dx = well.x - wx;
            var dy = well.y - wy;
            var effR = (well.radius || 120) * 1.45;
            var dSq = dx * dx + dy * dy;
            if (dSq > 16 && dSq < effR * effR) {
              var d = Math.sqrt(dSq);
              var t = 1 - d / effR;
              var pull = (well.strength || 420) * t * t;
              fx += (dx / d) * pull;
              fy += (dy / d) * pull;
            }
          }

          if (beatPush > 0.1) {
            var bx = rx - halfW;
            var by = ry - halfH;
            var bd = Math.hypot(bx, by) || 1;
            fx += (bx / bd) * beatPush;
            fy += (by / bd) * beatPush;
          }

          var nvx = (vx[idx] + fx * stepDt) * damping;
          var nvy = (vy[idx] + fy * stepDt) * damping;
          var nox = xOff + nvx * stepDt;
          var noy = yOff + nvy * stepDt;
          var dispMag = Math.hypot(nox, noy);
          if (dispMag > maxDisp) {
            var scale = maxDisp / dispMag;
            nox *= scale;
            noy *= scale;
            nvx *= 0.65;
            nvy *= 0.65;
          }
          vx[idx] = isFinite(nvx) ? nvx : 0;
          vy[idx] = isFinite(nvy) ? nvy : 0;
          ox[idx] = isFinite(nox) ? nox : 0;
          oy[idx] = isFinite(noy) ? noy : 0;
        }
      }
    }

    function sampleDisp(sx, sy, outPair) {
      var u = Math.max(0, Math.min(c - 1.001, (sx / (lastViewW || 390)) * (c - 1)));
      var v = Math.max(0, Math.min(r - 1.001, (sy / (lastViewH || 693)) * (r - 1)));
      var c0 = Math.floor(u);
      var r0 = Math.floor(v);
      var tx = u - c0;
      var ty = v - r0;
      var i00 = r0 * c + c0;
      var i10 = i00 + 1;
      var i01 = i00 + c;
      var i11 = i01 + 1;
      var ix0 = ox[i00] + (ox[i10] - ox[i00]) * tx;
      var ix1 = ox[i01] + (ox[i11] - ox[i01]) * tx;
      var iy0 = oy[i00] + (oy[i10] - oy[i00]) * tx;
      var iy1 = oy[i01] + (oy[i11] - oy[i01]) * tx;
      outPair[0] = ix0 + (ix1 - ix0) * ty;
      outPair[1] = iy0 + (iy1 - iy0) * ty;
    }

    var tmpDisp = [0, 0];

    function render(ctx, camX, camY, viewW, viewH, biome, beatPulse) {
      lastCamX = camX;
      lastCamY = camY;
      lastViewW = viewW;
      lastViewH = viewH;

      var spacing = 64;
      var offsetX = ((-camX % spacing) + spacing) % spacing;
      var offsetY = ((-camY % spacing) + spacing) % spacing;
      var vSteps = 12;
      var hSteps = 8;
      var strainSum = 0;

      ctx.save();
      ctx.globalAlpha = 0.56 + (beatPulse || 0) * 0.14;
      ctx.strokeStyle = biome && biome.gridMinor ? biome.gridMinor : 'rgba(28, 72, 118, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();

      for (var x = offsetX; x < viewW + 1; x += spacing) {
        for (var sv = 0; sv <= vSteps; sv++) {
          var sy = (sv / vSteps) * viewH;
          sampleDisp(x, sy, tmpDisp);
          strainSum += Math.abs(tmpDisp[0]) + Math.abs(tmpDisp[1]);
          if (sv === 0) ctx.moveTo(x + tmpDisp[0], sy + tmpDisp[1]);
          else ctx.lineTo(x + tmpDisp[0], sy + tmpDisp[1]);
        }
      }

      for (var y = offsetY; y < viewH + 1; y += spacing) {
        for (var sh = 0; sh <= hSteps; sh++) {
          var sx = (sh / hSteps) * viewW;
          sampleDisp(sx, y, tmpDisp);
          if (sh === 0) ctx.moveTo(sx + tmpDisp[0], y + tmpDisp[1]);
          else ctx.lineTo(sx + tmpDisp[0], y + tmpDisp[1]);
        }
      }
      ctx.stroke();

      // Highlight strained gravitational / shockwave nodes subtly with biome accent
      var rgb = parseCssColor(biome && biome.accent ? biome.accent : '#22e8ff');
      var rInt = Math.round(rgb[0] * 255);
      var gInt = Math.round(rgb[1] * 255);
      var bInt = Math.round(rgb[2] * 255);
      if (strainSum > 22 || (beatPulse || 0) > 0.25) {
        ctx.strokeStyle = 'rgba(' + rInt + ',' + gInt + ',' + bInt + ',' + (0.14 + (beatPulse || 0) * 0.16).toFixed(3) + ')';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        for (var gx = offsetX; gx < viewW + 1; gx += spacing) {
          for (var gy = offsetY; gy < viewH + 1; gy += spacing) {
            sampleDisp(gx, gy, tmpDisp);
            var mag = Math.abs(tmpDisp[0]) + Math.abs(tmpDisp[1]);
            if (mag > 4.5 || (((Math.round((gx + camX) / spacing) + Math.round((gy + camY) / spacing)) & 3) === 0 && (beatPulse || 0) > 0.2)) {
              var px = gx + tmpDisp[0];
              var py = gy + tmpDisp[1];
              var cr = mag > 4.5 ? Math.min(5.2, 2.2 + mag * 0.12) : 2.5;
              ctx.moveTo(px - cr, py);
              ctx.lineTo(px + cr, py);
              ctx.moveTo(px, py - cr);
              ctx.lineTo(px, py + cr);
            }
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    return {
      cols: c,
      rows: r,
      ox: ox,
      oy: oy,
      reset: reset,
      applyImpulse: applyImpulse,
      update: update,
      sampleDisp: sampleDisp,
      render: render
    };
  }

  /* =====================================================================
   * 2. POLYGONAL HULL FRACTURE SHARDS (ZERO-GC POOL)
   * =================================================================== */
  function createFracturePool(maxShards) {
    var cap = Math.max(16, maxShards || 128);
    var pool = new Array(cap);
    for (var i = 0; i < cap; i++) {
      pool[i] = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        rotSpeed: 0,
        life: 0,
        maxLife: 0.4,
        color: '#22e8ff',
        verts: [0, 0, 0, 0, 0, 0, 0, 0],
        nVerts: 3
      };
    }
    var cursor = 0;

    function reset() {
      for (var i = 0; i < cap; i++) pool[i].active = false;
    }

    function spawn(x, y, radius, color, count, baseAngle, isHeavy) {
      var n = Math.max(1, count || 4);
      var rad = Math.max(6, radius || 12);
      for (var k = 0; k < n; k++) {
        var s = pool[cursor];
        cursor = (cursor + 1) % cap;
        var ang = (baseAngle || 0) + (k / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.65;
        var spd = (isHeavy ? 95 : 70) + Math.random() * (isHeavy ? 175 : 130);
        s.active = true;
        s.x = x + Math.cos(ang) * rad * 0.35;
        s.y = y + Math.sin(ang) * rad * 0.35;
        s.vx = Math.cos(ang) * spd;
        s.vy = Math.sin(ang) * spd;
        s.rot = Math.random() * Math.PI * 2;
        s.rotSpeed = (Math.random() - 0.5) * 14;
        s.maxLife = (isHeavy ? 0.52 : 0.38) + Math.random() * 0.22;
        s.life = s.maxLife;
        s.color = color || '#22e8ff';
        s.nVerts = k % 2 === 0 ? 4 : 3;
        var sz = Math.max(3.5, rad * (isHeavy ? 0.42 : 0.48) * (0.65 + Math.random() * 0.5));
        for (var vi = 0; vi < s.nVerts; vi++) {
          var va = (vi / s.nVerts) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
          var vr = sz * (0.65 + Math.random() * 0.55);
          s.verts[vi * 2] = Math.cos(va) * vr;
          s.verts[vi * 2 + 1] = Math.sin(va) * vr;
        }
      }
    }

    function update(dt, gravityWells, singularities) {
      var stepDt = Math.min(0.05, Math.max(0, dt || 0));
      var drag = Math.exp(-2.8 * stepDt);
      var wells = gravityWells || [];
      var sings = singularities || [];
      for (var i = 0; i < cap; i++) {
        var s = pool[i];
        if (!s.active) continue;
        s.life -= stepDt;
        if (s.life <= 0) {
          s.active = false;
          continue;
        }
        for (var w = 0; w < wells.length; w++) {
          var pl = wells[w];
          var dx = pl.x - s.x;
          var dy = pl.y - s.y;
          var dSq = dx * dx + dy * dy;
          var r = (pl.auraRadius || pl.radius || 110) * 1.1;
          if (dSq > 36 && dSq < r * r) {
            var d = Math.sqrt(dSq);
            s.vx += (dx / d) * 260 * stepDt;
            s.vy += (dy / d) * 260 * stepDt;
          }
        }
        for (var si = 0; si < sings.length; si++) {
          var sg = sings[si];
          var sdx = sg.x - s.x;
          var sdy = sg.y - s.y;
          var sdSq = sdx * sdx + sdy * sdy;
          var sr = (sg.radius || 90) * 1.65;
          if (sdSq > 16 && sdSq < sr * sr) {
            var sd = Math.sqrt(sdSq);
            s.vx += ((sdx / sd) * 480 - (sdy / sd) * 220) * stepDt;
            s.vy += ((sdy / sd) * 480 + (sdx / sd) * 220) * stepDt;
          }
        }
        s.vx *= drag;
        s.vy *= drag;
        s.x += s.vx * stepDt;
        s.y += s.vy * stepDt;
        s.rot += s.rotSpeed * stepDt;
      }
    }

    function render(ctx) {
      for (var i = 0; i < cap; i++) {
        var s = pool[i];
        if (!s.active) continue;
        var t = Math.max(0, s.life / s.maxLife);
        var scale = 0.45 + t * 0.55;
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 1.35);
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.scale(scale, scale);
        ctx.beginPath();
        ctx.moveTo(s.verts[0], s.verts[1]);
        for (var vi = 1; vi < s.nVerts; vi++) {
          ctx.lineTo(s.verts[vi * 2], s.verts[vi * 2 + 1]);
        }
        ctx.closePath();
        ctx.fillStyle = t > 0.8 ? '#e6ffff' : '#0b1428';
        ctx.fill();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }

    function getActiveCount() {
      var n = 0;
      for (var i = 0; i < cap; i++) if (pool[i].active) n++;
      return n;
    }

    return {
      reset: reset,
      spawn: spawn,
      update: update,
      render: render,
      getActiveCount: getActiveCount
    };
  }

  /* =====================================================================
   * 3. HYBRID WEBGPU + WEBGL2 HDR COMPOSITOR & 2D SDF LIGHTING ENGINE
   * =================================================================== */
  var GLSL_QUAD_VS =
    '#version 300 es\n' +
    'precision highp float;\n' +
    'out vec2 vUv;\n' +
    'void main() {\n' +
    '  float x = float((gl_VertexID & 1) << 2) - 1.0;\n' +
    '  float y = float((gl_VertexID & 2) << 1) - 1.0;\n' +
    '  vUv = vec2(x, y) * 0.5 + 0.5;\n' +
    '  gl_Position = vec4(x, y, 0.0, 1.0);\n' +
    '}\n';

  var GLSL_LIGHT_FS =
    '#version 300 es\n' +
    'precision highp float;\n' +
    'in vec2 vUv;\n' +
    'out vec4 fragColor;\n' +
    'uniform vec4 uParams0;\n' + // aspect, time, beat, combat
    'uniform vec4 uParams2;\n' + // lightCount, occluderCount, wellCount, rippleCount
    'uniform vec4 uParams3;\n' + // bloomStrength, overdrive, shadowSteps, tier
    'uniform vec4 uLightsPos[16];\n' +
    'uniform vec4 uLightsCol[16];\n' +
    'uniform vec4 uOccluders[10];\n' +
    'float sdCircle(vec2 p, vec2 c, float r) { return length(p - c) - r; }\n' +
    'void main() {\n' +
    '  float aspect = uParams0.x;\n' +
    '  vec2 asp = vec2(aspect, 1.0);\n' +
    '  vec2 pA = vUv * asp;\n' +
    '  int lCount = int(uParams2.x + 0.5);\n' +
    '  int oCount = int(uParams2.y + 0.5);\n' +
    '  int steps = int(uParams3.z + 0.5);\n' +
    '  vec3 totalLight = vec3(0.0);\n' +
    '  float maxVis = 0.0;\n' +
    '  for (int i = 0; i < 16; i++) {\n' +
    '    if (i >= lCount) break;\n' +
    '    vec4 lp = uLightsPos[i];\n' +
    '    vec2 lA = lp.xy * asp;\n' +
    '    vec2 toL = lA - pA;\n' +
    '    float dist = length(toL);\n' +
    '    float rad = max(0.02, lp.z);\n' +
    '    if (dist >= rad) continue;\n' +
    '    float nd = dist / rad;\n' +
    '    float atten = pow(max(0.0, 1.0 - nd), 1.85) * lp.w;\n' +
    '    float shadow = 1.0;\n' +
    '    if (oCount > 0 && dist > 0.008) {\n' +
    '      vec2 dir = toL / dist;\n' +
    '      float tMax = dist - 0.004;\n' +
    '      float invS = 1.0 / float(max(4, steps));\n' +
    '      for (int s = 1; s <= 10; s++) {\n' +
    '        if (s > steps) break;\n' +
    '        float t = float(s) * invS * tMax;\n' +
    '        vec2 sp = pA + dir * t;\n' +
    '        float pen = 1.0;\n' +
    '        for (int o = 0; o < 10; o++) {\n' +
    '          if (o >= oCount) break;\n' +
    '          vec4 occ = uOccluders[o];\n' +
    '          float dOcc = sdCircle(sp, occ.xy * asp, occ.z);\n' +
    '          pen = min(pen, smoothstep(-0.004, 0.026, dOcc));\n' +
    '        }\n' +
    '        shadow = min(shadow, mix(0.14, 1.0, pen));\n' +
    '      }\n' +
    '    }\n' +
    '    totalLight += uLightsCol[i].rgb * (atten * shadow);\n' +
    '    maxVis = max(maxVis, shadow * atten);\n' +
    '  }\n' +
    '  vec3 enc = clamp(totalLight * 0.5, 0.0, 1.0);\n' +
    '  fragColor = vec4(enc, clamp(maxVis, 0.0, 1.0));\n' +
    '}\n';

  var GLSL_BRIGHT_FS =
    '#version 300 es\n' +
    'precision highp float;\n' +
    'in vec2 vUv;\n' +
    'out vec4 fragColor;\n' +
    'uniform sampler2D uSceneTex;\n' +
    'uniform vec4 uTexel;\n' +
    'void main() {\n' +
    '  vec3 c = texture(uSceneTex, vUv).rgb;\n' +
    '  vec3 c1 = texture(uSceneTex, vUv + vec2(uTexel.x, 0.0)).rgb;\n' +
    '  vec3 c2 = texture(uSceneTex, vUv - vec2(uTexel.x, 0.0)).rgb;\n' +
    '  vec3 c3 = texture(uSceneTex, vUv + vec2(0.0, uTexel.y)).rgb;\n' +
    '  vec3 c4 = texture(uSceneTex, vUv - vec2(0.0, uTexel.y)).rgb;\n' +
    '  vec3 m = c * 0.4 + (c1 + c2 + c3 + c4) * 0.15;\n' +
    '  float peak = max(m.r, max(m.g, m.b));\n' +
    '  float luma = dot(m, vec3(0.2126, 0.7152, 0.0722));\n' +
    '  float energy = mix(luma, peak, 0.65);\n' +
    '  float soft = clamp((energy - uTexel.w) * 1.85, 0.0, 2.0);\n' +
    '  vec3 bloom = m * (soft / max(0.001, peak));\n' +
    '  fragColor = vec4(clamp(bloom * 0.5, 0.0, 1.0), 1.0);\n' +
    '}\n';

  var GLSL_DOWN_FS =
    '#version 300 es\n' +
    'precision highp float;\n' +
    'in vec2 vUv;\n' +
    'out vec4 fragColor;\n' +
    'uniform sampler2D uSrcTex;\n' +
    'uniform vec4 uTexel;\n' +
    'void main() {\n' +
    '  vec2 o = uTexel.xy * uTexel.z;\n' +
    '  vec4 sum = texture(uSrcTex, vUv) * 4.0;\n' +
    '  sum += texture(uSrcTex, vUv - o);\n' +
    '  sum += texture(uSrcTex, vUv + o);\n' +
    '  sum += texture(uSrcTex, vUv + vec2(o.x, -o.y));\n' +
    '  sum += texture(uSrcTex, vUv + vec2(-o.x, o.y));\n' +
    '  fragColor = sum * 0.125;\n' +
    '}\n';

  var GLSL_UP_FS =
    '#version 300 es\n' +
    'precision highp float;\n' +
    'in vec2 vUv;\n' +
    'out vec4 fragColor;\n' +
    'uniform sampler2D uSrcTex;\n' +
    'uniform vec4 uTexel;\n' +
    'void main() {\n' +
    '  vec2 o = uTexel.xy * uTexel.z;\n' +
    '  vec4 sum = texture(uSrcTex, vUv + vec2(-o.x * 2.0, 0.0));\n' +
    '  sum += texture(uSrcTex, vUv + vec2(-o.x, o.y)) * 2.0;\n' +
    '  sum += texture(uSrcTex, vUv + vec2(0.0, o.y * 2.0));\n' +
    '  sum += texture(uSrcTex, vUv + vec2(o.x, o.y)) * 2.0;\n' +
    '  sum += texture(uSrcTex, vUv + vec2(o.x * 2.0, 0.0));\n' +
    '  sum += texture(uSrcTex, vUv + vec2(o.x, -o.y)) * 2.0;\n' +
    '  sum += texture(uSrcTex, vUv + vec2(0.0, -o.y * 2.0));\n' +
    '  sum += texture(uSrcTex, vUv + vec2(-o.x, -o.y)) * 2.0;\n' +
    '  fragColor = sum / 12.0;\n' +
    '}\n';

  var GLSL_COMPOSITE_FS =
    '#version 300 es\n' +
    'precision highp float;\n' +
    'in vec2 vUv;\n' +
    'out vec4 fragColor;\n' +
    'uniform sampler2D uSceneTex;\n' +
    'uniform sampler2D uLightTex;\n' +
    'uniform sampler2D uBloomTex;\n' +
    'uniform vec4 uParams0;\n' +
    'uniform vec4 uParams1;\n' +
    'uniform vec4 uParams2;\n' +
    'uniform vec4 uParams3;\n' +
    'uniform vec4 uBgCol;\n' +
    'uniform vec4 uNebColA;\n' +
    'uniform vec4 uNebColB;\n' +
    'uniform vec4 uWells[6];\n' +
    'uniform vec4 uRipples[6];\n' +
    'float hash21(vec2 p) {\n' +
    '  p = fract(p * vec2(123.34, 456.21));\n' +
    '  p += dot(p, p + 45.32);\n' +
    '  return fract(p.x * p.y);\n' +
    '}\n' +
    'float noise2(vec2 p) {\n' +
    '  vec2 i = floor(p);\n' +
    '  vec2 f = fract(p);\n' +
    '  vec2 u = f * f * (3.0 - 2.0 * f);\n' +
    '  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),\n' +
    '             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);\n' +
    '}\n' +
    'float fbm3(vec2 p) {\n' +
    '  float v = 0.0;\n' +
    '  float a = 0.52;\n' +
    '  for (int i = 0; i < 3; i++) {\n' +
    '    v += a * noise2(p);\n' +
    '    p = p * 2.04 + vec2(17.3, 9.2);\n' +
    '    a *= 0.5;\n' +
    '  }\n' +
    '  return v;\n' +
    '}\n' +
    'vec3 neonTone(vec3 x) {\n' +
    '  vec3 mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);\n' +
    '  float peak = max(x.r, max(x.g, x.b));\n' +
    '  return clamp(mix(x, mapped * 1.16, smoothstep(0.42, 1.35, peak)), 0.0, 1.0);\n' +
    '}\n' +
    'void main() {\n' +
    '  float aspect = uParams0.x;\n' +
    '  float time = uParams0.y;\n' +
    '  float beat = uParams0.z;\n' +
    '  float combat = uParams0.w;\n' +
    '  vec2 camUv = uParams1.xy;\n' +
    '  float heat = uParams1.z;\n' +
    '  float chroma = uParams1.w;\n' +
    '  int wellCount = int(uParams2.z + 0.5);\n' +
    '  int rippleCount = int(uParams2.w + 0.5);\n' +
    '  float bloomStr = uParams3.x;\n' +
    '  float overdrive = uParams3.y;\n' +
    '  vec2 asp = vec2(aspect, 1.0);\n' +
    '  float edgeMask = smoothstep(0.0, 0.09, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));\n' +
    '  vec2 bgShift = vec2(0.0);\n' +
    '  vec2 fgShift = vec2(0.0);\n' +
    '  float einsteinGlow = 0.0;\n' +
    '  float ripplePrism = 0.0;\n' +
    '  for (int i = 0; i < 6; i++) {\n' +
    '    if (i >= wellCount) break;\n' +
    '    vec4 w = uWells[i];\n' +
    '    vec2 d = (vUv - w.xy) * asp;\n' +
    '    float dist = length(d);\n' +
    '    float wr = max(0.04, w.z);\n' +
    '    if (dist > 0.004 && dist < wr) {\n' +
    '      float t = 1.0 - dist / wr;\n' +
    '      float mag = abs(w.w) * t * t;\n' +
    '      vec2 dir = d / dist;\n' +
    '      bgShift -= dir * (mag * 0.042);\n' +
    '      fgShift -= dir * (mag * 0.010);\n' +
    '      if (w.w < 0.0) {\n' +
    '        float ring = exp(-pow((dist - wr * 0.24) / 0.018, 2.0));\n' +
    '        einsteinGlow += ring * 0.48;\n' +
    '      }\n' +
    '    }\n' +
    '  }\n' +
    '  for (int i = 0; i < 6; i++) {\n' +
    '    if (i >= rippleCount) break;\n' +
    '    vec4 rp = uRipples[i];\n' +
    '    vec2 d = (vUv - rp.xy) * asp;\n' +
    '    float dist = length(d);\n' +
    '    float band = abs(dist - rp.z);\n' +
    '    float width = 0.022 + rp.z * 0.06;\n' +
    '    if (band < width && dist > 0.004) {\n' +
    '      float crest = cos((band / width) * 1.570796) * rp.w;\n' +
    '      vec2 dir = d / dist;\n' +
    '      bgShift += dir * (crest * 0.022);\n' +
    '      fgShift += dir * (crest * 0.011);\n' +
    '      ripplePrism += crest * 0.35;\n' +
    '    }\n' +
    '  }\n' +
    '  if (heat > 0.01) {\n' +
    '    float hx = sin(vUv.y * 42.0 + time * 11.0) * 0.0028 * heat;\n' +
    '    float hy = cos(vUv.x * 36.0 - time * 9.0) * 0.0022 * heat;\n' +
    '    bgShift += vec2(hx, hy);\n' +
    '    fgShift += vec2(hx, hy) * 0.65;\n' +
    '  }\n' +
    '  vec2 uvBg = clamp(vUv + bgShift * edgeMask, 0.0, 1.0);\n' +
    '  vec2 uvFg = clamp(vUv + fgShift * edgeMask, 0.0, 1.0);\n' +
    '  vec2 nebPos = (uvBg - 0.5) * asp * 2.15 + camUv * 0.22;\n' +
    '  float warp = fbm3(nebPos + vec2(time * 0.018, -time * 0.014));\n' +
    '  float n1 = fbm3(nebPos * 1.35 + vec2(warp * 1.4, -warp * 1.1));\n' +
    '  float n2 = fbm3(nebPos * 2.4 - vec2(warp * 0.9, time * 0.024));\n' +
    '  float nebDensity = smoothstep(0.28, 0.88, n1 * 0.72 + n2 * 0.42);\n' +
    '  float pulse = 1.0 + beat * 0.26 + combat * 0.22 + overdrive * 0.25;\n' +
    '  vec3 bg = uBgCol.rgb + (uNebColA.rgb * n1 * 0.48 + uNebColB.rgb * n2 * 0.42) * nebDensity * pulse;\n' +
    '  vec4 lightSample = texture(uLightTex, uvBg);\n' +
    '  vec3 radiance = lightSample.rgb * 2.0;\n' +
    '  bg += radiance * (0.14 + nebDensity * 0.34);\n' +
    '  bg += vec3(0.75, 0.55, 1.0) * einsteinGlow;\n' +
    '  vec4 sc = texture(uSceneTex, uvFg);\n' +
    '  float cAmt = (chroma * 0.0042 + ripplePrism * 0.0026) * edgeMask;\n' +
    '  if (cAmt > 0.0002) {\n' +
    '    vec2 cDir = (vUv - 0.5) * cAmt;\n' +
    '    vec4 sr = texture(uSceneTex, clamp(uvFg + cDir, 0.0, 1.0));\n' +
    '    vec4 sb = texture(uSceneTex, clamp(uvFg - cDir, 0.0, 1.0));\n' +
    '    sc.r = max(sc.r, sr.r * 0.92);\n' +
    '    sc.b = max(sc.b, sb.b * 0.92);\n' +
    '    sc.a = clamp(max(sc.a, max(sr.a, sb.a)), 0.0, 1.0);\n' +
    '  }\n' +
    '  vec2 alphaGrad = vec2(dFdx(sc.a), dFdy(sc.a));\n' +
    '  float rim = clamp(length(alphaGrad) * 2.4, 0.0, 1.0) * smoothstep(0.32, 0.9, sc.a);\n' +
    '  vec3 rimGlow = radiance * rim * 0.36;\n' +
    '  vec3 combined = bg * (1.0 - sc.a) + sc.rgb + rimGlow;\n' +
    '  vec3 bloom = texture(uBloomTex, uvFg).rgb * 2.0;\n' +
    '  combined += bloom * (bloomStr * (1.0 + beat * 0.14));\n' +
    '  vec3 mapped = neonTone(combined);\n' +
    '  float dither = (hash21(gl_FragCoord.xy + fract(time * 60.0)) - 0.5) * 0.004;\n' +
    '  fragColor = vec4(clamp(mapped + dither, 0.0, 1.0), 1.0);\n' +
    '}\n';

  var WGSL_UNIFORM_HEADER =
    'struct Uniforms {\n' +
    '  params0: vec4<f32>,\n' +
    '  params1: vec4<f32>,\n' +
    '  params2: vec4<f32>,\n' +
    '  params3: vec4<f32>,\n' +
    '  bgCol: vec4<f32>,\n' +
    '  nebColA: vec4<f32>,\n' +
    '  nebColB: vec4<f32>,\n' +
    '  lightsPos: array<vec4<f32>, 16>,\n' +
    '  lightsCol: array<vec4<f32>, 16>,\n' +
    '  occluders: array<vec4<f32>, 10>,\n' +
    '  wells: array<vec4<f32>, 6>,\n' +
    '  ripples: array<vec4<f32>, 6>,\n' +
    '};\n';

  var WGSL_QUAD_VS =
    'struct VSOut {\n' +
    '  @builtin(position) pos: vec4<f32>,\n' +
    '  @location(0) uv: vec2<f32>,\n' +
    '};\n' +
    '@vertex fn vs_main(@builtin(vertex_index) vid: u32) -> VSOut {\n' +
    '  var posArr = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));\n' +
    '  var out: VSOut;\n' +
    '  let p = posArr[vid];\n' +
    '  out.pos = vec4<f32>(p, 0.0, 1.0);\n' +
    '  out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);\n' +
    '  return out;\n' +
    '}\n';

  var WGSL_LIGHT_FS =
    WGSL_UNIFORM_HEADER +
    '@group(0) @binding(0) var<uniform> u: Uniforms;\n' +
    'fn sdCircle(p: vec2<f32>, c: vec2<f32>, r: f32) -> f32 { return length(p - c) - r; }\n' +
    '@fragment fn fs_light(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {\n' +
    '  let aspect = u.params0.x;\n' +
    '  let asp = vec2<f32>(aspect, 1.0);\n' +
    '  let pA = uv * asp;\n' +
    '  let lCount = i32(u.params2.x + 0.5);\n' +
    '  let oCount = i32(u.params2.y + 0.5);\n' +
    '  let steps = i32(u.params3.z + 0.5);\n' +
    '  var totalLight = vec3<f32>(0.0);\n' +
    '  var maxVis = 0.0;\n' +
    '  for (var i = 0; i < 16; i = i + 1) {\n' +
    '    if (i >= lCount) { break; }\n' +
    '    let lp = u.lightsPos[i];\n' +
    '    let lA = lp.xy * asp;\n' +
    '    let toL = lA - pA;\n' +
    '    let dist = length(toL);\n' +
    '    let rad = max(0.02, lp.z);\n' +
    '    if (dist >= rad) { continue; }\n' +
    '    let nd = dist / rad;\n' +
    '    let atten = pow(max(0.0, 1.0 - nd), 1.85) * lp.w;\n' +
    '    var shadow = 1.0;\n' +
    '    if (oCount > 0 && dist > 0.008) {\n' +
    '      let dir = toL / dist;\n' +
    '      let tMax = dist - 0.004;\n' +
    '      let invS = 1.0 / f32(max(4, steps));\n' +
    '      for (var s = 1; s <= 10; s = s + 1) {\n' +
    '        if (s > steps) { break; }\n' +
    '        let t = f32(s) * invS * tMax;\n' +
    '        let sp = pA + dir * t;\n' +
    '        var pen = 1.0;\n' +
    '        for (var o = 0; o < 10; o = o + 1) {\n' +
    '          if (o >= oCount) { break; }\n' +
    '          let occ = u.occluders[o];\n' +
    '          let dOcc = sdCircle(sp, occ.xy * asp, occ.z);\n' +
    '          pen = min(pen, smoothstep(-0.004, 0.026, dOcc));\n' +
    '        }\n' +
    '        shadow = min(shadow, mix(0.14, 1.0, pen));\n' +
    '      }\n' +
    '    }\n' +
    '    totalLight = totalLight + u.lightsCol[i].rgb * (atten * shadow);\n' +
    '    maxVis = max(maxVis, shadow * atten);\n' +
    '  }\n' +
    '  return vec4<f32>(clamp(totalLight * 0.5, vec3<f32>(0.0), vec3<f32>(1.0)), clamp(maxVis, 0.0, 1.0));\n' +
    '}\n';

  var WGSL_BLUR_FS =
    'struct BlurParams { texel: vec4<f32> };\n' +
    '@group(0) @binding(0) var srcTex: texture_2d<f32>;\n' +
    '@group(0) @binding(1) var srcSamp: sampler;\n' +
    '@group(0) @binding(2) var<uniform> bp: BlurParams;\n' +
    '@fragment fn fs_bright(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {\n' +
    '  let t = bp.texel;\n' +
    '  let c = textureSampleLevel(srcTex, srcSamp, uv, 0.0).rgb;\n' +
    '  let c1 = textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(t.x, 0.0), 0.0).rgb;\n' +
    '  let c2 = textureSampleLevel(srcTex, srcSamp, uv - vec2<f32>(t.x, 0.0), 0.0).rgb;\n' +
    '  let c3 = textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(0.0, t.y), 0.0).rgb;\n' +
    '  let c4 = textureSampleLevel(srcTex, srcSamp, uv - vec2<f32>(0.0, t.y), 0.0).rgb;\n' +
    '  let m = c * 0.4 + (c1 + c2 + c3 + c4) * 0.15;\n' +
    '  let peak = max(m.r, max(m.g, m.b));\n' +
    '  let luma = dot(m, vec3<f32>(0.2126, 0.7152, 0.0722));\n' +
    '  let energy = mix(luma, peak, 0.65);\n' +
    '  let soft = clamp((energy - t.w) * 1.85, 0.0, 2.0);\n' +
    '  let bloom = m * (soft / max(0.001, peak));\n' +
    '  return vec4<f32>(clamp(bloom * 0.5, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);\n' +
    '}\n' +
    '@fragment fn fs_down(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {\n' +
    '  let o = bp.texel.xy * bp.texel.z;\n' +
    '  var sum = textureSampleLevel(srcTex, srcSamp, uv, 0.0) * 4.0;\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv - o, 0.0);\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + o, 0.0);\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(o.x, -o.y), 0.0);\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(-o.x, o.y), 0.0);\n' +
    '  return sum * 0.125;\n' +
    '}\n' +
    '@fragment fn fs_up(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {\n' +
    '  let o = bp.texel.xy * bp.texel.z;\n' +
    '  var sum = textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(-o.x * 2.0, 0.0), 0.0);\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(-o.x, o.y), 0.0) * 2.0;\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(0.0, o.y * 2.0), 0.0);\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(o.x, o.y), 0.0) * 2.0;\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(o.x * 2.0, 0.0), 0.0);\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(o.x, -o.y), 0.0) * 2.0;\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(0.0, -o.y * 2.0), 0.0);\n' +
    '  sum = sum + textureSampleLevel(srcTex, srcSamp, uv + vec2<f32>(-o.x, -o.y), 0.0) * 2.0;\n' +
    '  return sum / 12.0;\n' +
    '}\n';

  var WGSL_COMPOSITE_FS =
    WGSL_UNIFORM_HEADER +
    '@group(0) @binding(0) var sceneTex: texture_2d<f32>;\n' +
    '@group(0) @binding(1) var lightTex: texture_2d<f32>;\n' +
    '@group(0) @binding(2) var bloomTex: texture_2d<f32>;\n' +
    '@group(0) @binding(3) var linSamp: sampler;\n' +
    '@group(0) @binding(4) var<uniform> u: Uniforms;\n' +
    'fn hash21(pIn: vec2<f32>) -> f32 {\n' +
    '  var p = fract(pIn * vec2<f32>(123.34, 456.21));\n' +
    '  p = p + dot(p, p + 45.32);\n' +
    '  return fract(p.x * p.y);\n' +
    '}\n' +
    'fn noise2(p: vec2<f32>) -> f32 {\n' +
    '  let i = floor(p);\n' +
    '  let f = fract(p);\n' +
    '  let k = f * f * (3.0 - 2.0 * f);\n' +
    '  return mix(mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), k.x),\n' +
    '             mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), k.x), k.y);\n' +
    '}\n' +
    'fn fbm3(pIn: vec2<f32>) -> f32 {\n' +
    '  var p = pIn;\n' +
    '  var v = 0.0;\n' +
    '  var a = 0.52;\n' +
    '  for (var i = 0; i < 3; i = i + 1) {\n' +
    '    v = v + a * noise2(p);\n' +
    '    p = p * 2.04 + vec2<f32>(17.3, 9.2);\n' +
    '    a = a * 0.5;\n' +
    '  }\n' +
    '  return v;\n' +
    '}\n' +
    'fn neonTone(x: vec3<f32>) -> vec3<f32> {\n' +
    '  let mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);\n' +
    '  let peak = max(x.r, max(x.g, x.b));\n' +
    '  return clamp(mix(x, mapped * 1.16, smoothstep(0.42, 1.35, peak)), vec3<f32>(0.0), vec3<f32>(1.0));\n' +
    '}\n' +
    '@fragment fn fs_comp(@builtin(position) fPos: vec4<f32>, @location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {\n' +
    '  let aspect = u.params0.x;\n' +
    '  let time = u.params0.y;\n' +
    '  let beat = u.params0.z;\n' +
    '  let combat = u.params0.w;\n' +
    '  let camUv = u.params1.xy;\n' +
    '  let heat = u.params1.z;\n' +
    '  let chroma = u.params1.w;\n' +
    '  let wellCount = i32(u.params2.z + 0.5);\n' +
    '  let rippleCount = i32(u.params2.w + 0.5);\n' +
    '  let bloomStr = u.params3.x;\n' +
    '  let overdrive = u.params3.y;\n' +
    '  let asp = vec2<f32>(aspect, 1.0);\n' +
    '  let edgeMask = smoothstep(0.0, 0.09, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));\n' +
    '  var bgShift = vec2<f32>(0.0);\n' +
    '  var fgShift = vec2<f32>(0.0);\n' +
    '  var einsteinGlow = 0.0;\n' +
    '  var ripplePrism = 0.0;\n' +
    '  for (var i = 0; i < 6; i = i + 1) {\n' +
    '    if (i >= wellCount) { break; }\n' +
    '    let w = u.wells[i];\n' +
    '    let d = (uv - w.xy) * asp;\n' +
    '    let dist = length(d);\n' +
    '    let wr = max(0.04, w.z);\n' +
    '    if (dist > 0.004 && dist < wr) {\n' +
    '      let t = 1.0 - dist / wr;\n' +
    '      let mag = abs(w.w) * t * t;\n' +
    '      let dir = d / dist;\n' +
    '      bgShift = bgShift - dir * (mag * 0.042);\n' +
    '      fgShift = fgShift - dir * (mag * 0.010);\n' +
    '      if (w.w < 0.0) {\n' +
    '        let ring = exp(-pow((dist - wr * 0.24) / 0.018, 2.0));\n' +
    '        einsteinGlow = einsteinGlow + ring * 0.48;\n' +
    '      }\n' +
    '    }\n' +
    '  }\n' +
    '  for (var i = 0; i < 6; i = i + 1) {\n' +
    '    if (i >= rippleCount) { break; }\n' +
    '    let rp = u.ripples[i];\n' +
    '    let d = (uv - rp.xy) * asp;\n' +
    '    let dist = length(d);\n' +
    '    let band = abs(dist - rp.z);\n' +
    '    let width = 0.022 + rp.z * 0.06;\n' +
    '    if (band < width && dist > 0.004) {\n' +
    '      let crest = cos((band / width) * 1.570796) * rp.w;\n' +
    '      let dir = d / dist;\n' +
    '      bgShift = bgShift + dir * (crest * 0.022);\n' +
    '      fgShift = fgShift + dir * (crest * 0.011);\n' +
    '      ripplePrism = ripplePrism + crest * 0.35;\n' +
    '    }\n' +
    '  }\n' +
    '  if (heat > 0.01) {\n' +
    '    let hx = sin(uv.y * 42.0 + time * 11.0) * 0.0028 * heat;\n' +
    '    let hy = cos(uv.x * 36.0 - time * 9.0) * 0.0022 * heat;\n' +
    '    bgShift = bgShift + vec2<f32>(hx, hy);\n' +
    '    fgShift = fgShift + vec2<f32>(hx, hy) * 0.65;\n' +
    '  }\n' +
    '  let uvBg = clamp(uv + bgShift * edgeMask, vec2<f32>(0.0), vec2<f32>(1.0));\n' +
    '  let uvFg = clamp(uv + fgShift * edgeMask, vec2<f32>(0.0), vec2<f32>(1.0));\n' +
    '  let nebPos = (uvBg - 0.5) * asp * 2.15 + camUv * 0.22;\n' +
    '  let warp = fbm3(nebPos + vec2<f32>(time * 0.018, -time * 0.014));\n' +
    '  let n1 = fbm3(nebPos * 1.35 + vec2<f32>(warp * 1.4, -warp * 1.1));\n' +
    '  let n2 = fbm3(nebPos * 2.4 - vec2<f32>(warp * 0.9, time * 0.024));\n' +
    '  let nebDensity = smoothstep(0.28, 0.88, n1 * 0.72 + n2 * 0.42);\n' +
    '  let pulse = 1.0 + beat * 0.26 + combat * 0.22 + overdrive * 0.25;\n' +
    '  var bg = u.bgCol.rgb + (u.nebColA.rgb * n1 * 0.48 + u.nebColB.rgb * n2 * 0.42) * nebDensity * pulse;\n' +
    '  let radiance = textureSampleLevel(lightTex, linSamp, uvBg, 0.0).rgb * 2.0;\n' +
    '  bg = bg + radiance * (0.14 + nebDensity * 0.34) + vec3<f32>(0.75, 0.55, 1.0) * einsteinGlow;\n' +
    '  var sc = textureSample(sceneTex, linSamp, uvFg);\n' +
    '  let alphaGrad = vec2<f32>(dpdx(sc.a), dpdy(sc.a));\n' +
    '  let cAmt = (chroma * 0.0042 + ripplePrism * 0.0026) * edgeMask;\n' +
    '  if (cAmt > 0.0002) {\n' +
    '    let cDir = (uv - 0.5) * cAmt;\n' +
    '    let sr = textureSampleLevel(sceneTex, linSamp, clamp(uvFg + cDir, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);\n' +
    '    let sb = textureSampleLevel(sceneTex, linSamp, clamp(uvFg - cDir, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);\n' +
    '    sc.r = max(sc.r, sr.r * 0.92);\n' +
    '    sc.b = max(sc.b, sb.b * 0.92);\n' +
    '    sc.a = clamp(max(sc.a, max(sr.a, sb.a)), 0.0, 1.0);\n' +
    '  }\n' +
    '  let rim = clamp(length(alphaGrad) * 2.4, 0.0, 1.0) * smoothstep(0.32, 0.9, sc.a);\n' +
    '  let rimGlow = radiance * rim * 0.36;\n' +
    '  var combined = bg * (1.0 - sc.a) + sc.rgb + rimGlow;\n' +
    '  let bloom = textureSampleLevel(bloomTex, linSamp, uvFg, 0.0).rgb * 2.0;\n' +
    '  combined = combined + bloom * (bloomStr * (1.0 + beat * 0.14));\n' +
    '  let mapped = neonTone(combined);\n' +
    '  let dither = (hash21(fPos.xy + fract(time * 60.0)) - 0.5) * 0.004;\n' +
    '  return vec4<f32>(clamp(mapped + dither, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);\n' +
    '}\n';

  function packUniformBuffer(outArr, frame, tier, flipY) {
    var vw = frame.viewW || 390;
    var vh = frame.viewH || 693;
    var aspect = vw / vh;
    var lights = frame.lights || [];
    var lCount = Math.min(16, frame.lightCount != null ? frame.lightCount : lights.length);
    var occs = frame.occluders || [];
    var oCount = Math.min(10, frame.occluderCount != null ? frame.occluderCount : occs.length);
    var wells = frame.wells || [];
    var wCount = Math.min(6, frame.wellCount != null ? frame.wellCount : wells.length);
    var rips = frame.ripples || [];
    var rCount = Math.min(6, frame.rippleCount != null ? frame.rippleCount : rips.length);
    var isUltra = tier === 'ultra';

    // [0] params0: aspect, time, beat, combat
    outArr[0] = aspect;
    outArr[1] = frame.time || 0;
    outArr[2] = frame.beatPulse || 0;
    outArr[3] = frame.combatIntensity || 0;

    // [1] params1: camUvX, camUvY, heatIntensity, chromaAmount
    outArr[4] = (frame.camX || 0) / vh;
    outArr[5] = flipY ? -(frame.camY || 0) / vh : (frame.camY || 0) / vh;
    outArr[6] = frame.heatIntensity || 0;
    outArr[7] = frame.chromaAmount || 0;

    // [2] params2: counts
    outArr[8] = lCount;
    outArr[9] = oCount;
    outArr[10] = wCount;
    outArr[11] = rCount;

    // [3] params3: bloomStrength, overdrive, shadowSteps, tierNum
    outArr[12] = isUltra ? 0.68 : 0.54;
    outArr[13] = frame.overdrive || 0;
    outArr[14] = isUltra ? 10 : 6;
    outArr[15] = isUltra ? 2 : 1;

    // [4..6] bg, nebA, nebB
    var bg = frame.bgColor || [0.02, 0.03, 0.08];
    var na = frame.nebColorA || [0.1, 0.45, 0.72];
    var nb = frame.nebColorB || [0.55, 0.14, 0.65];
    outArr[16] = bg[0]; outArr[17] = bg[1]; outArr[18] = bg[2]; outArr[19] = 1;
    outArr[20] = na[0]; outArr[21] = na[1]; outArr[22] = na[2]; outArr[23] = 1;
    outArr[24] = nb[0]; outArr[25] = nb[1]; outArr[26] = nb[2]; outArr[27] = 1;

    // [7..22] lightsPos (16 * 4 = 64 floats at offset 28)
    // [23..38] lightsCol (16 * 4 = 64 floats at offset 92)
    for (var i = 0; i < lCount; i++) {
      var l = lights[i];
      var pBase = 28 + i * 4;
      var cBase = 92 + i * 4;
      outArr[pBase] = l.sx / vw;
      outArr[pBase + 1] = flipY ? (1 - l.sy / vh) : (l.sy / vh);
      outArr[pBase + 2] = (l.radius || 90) / vh;
      outArr[pBase + 3] = l.intensity != null ? l.intensity : 1;
      outArr[cBase] = l.r != null ? l.r : 0.2;
      outArr[cBase + 1] = l.g != null ? l.g : 0.9;
      outArr[cBase + 2] = l.b != null ? l.b : 1.0;
      outArr[cBase + 3] = 1;
    }

    // [39..48] occluders (10 * 4 = 40 floats at offset 156)
    for (var o = 0; o < oCount; o++) {
      var oc = occs[o];
      var oBase = 156 + o * 4;
      outArr[oBase] = oc.sx / vw;
      outArr[oBase + 1] = flipY ? (1 - oc.sy / vh) : (oc.sy / vh);
      outArr[oBase + 2] = (oc.radius || 28) / vh;
      outArr[oBase + 3] = 1;
    }

    // [49..54] wells (6 * 4 = 24 floats at offset 196)
    for (var w = 0; w < wCount; w++) {
      var wl = wells[w];
      var wBase = 196 + w * 4;
      outArr[wBase] = wl.sx / vw;
      outArr[wBase + 1] = flipY ? (1 - wl.sy / vh) : (wl.sy / vh);
      outArr[wBase + 2] = (wl.radius || 120) / vh;
      outArr[wBase + 3] = (wl.isSingularity ? -1 : 1) * (wl.strength != null ? wl.strength : 0.75);
    }

    // [55..60] ripples (6 * 4 = 24 floats at offset 220)
    for (var rp = 0; rp < rCount; rp++) {
      var rpl = rips[rp];
      var rBase = 220 + rp * 4;
      outArr[rBase] = rpl.sx / vw;
      outArr[rBase + 1] = flipY ? (1 - rpl.sy / vh) : (rpl.sy / vh);
      outArr[rBase + 2] = (rpl.radius || 40) / vh;
      outArr[rBase + 3] = rpl.strength != null ? rpl.strength : 0.75;
    }
  }

  function createCompositor(fxHostEl, sourceCanvas) {
    var hasDom = typeof document !== 'undefined' && typeof Float32Array !== 'undefined';
    var hasWindow = typeof global !== 'undefined';
    var supportsP3 = Boolean(
      hasWindow &&
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(color-gamut: p3)').matches
    );
    var defaultTier = Boolean(
      hasWindow &&
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(pointer: coarse)').matches
    ) ? 'high' : 'ultra';

    var qualityMode = 'auto';
    var autoTier = defaultTier;
    var backend = 'canvas2d';
    var destroyed = false;
    var activeCanvas = null;
    var physW = sourceCanvas && sourceCanvas.width ? sourceCanvas.width : 390;
    var physH = sourceCanvas && sourceCanvas.height ? sourceCanvas.height : 693;
    var avgFrameMs = 16.6;
    var lastSubmitTime = 0;
    var slowFrames = 0;
    var fastFrames = 0;
    var uniformData = typeof Float32Array !== 'undefined' ? new Float32Array(256) : null;

    // WebGL2 resources
    var glState = null;
    // WebGPU resources
    var gpuState = null;

    function getEffectiveTier() {
      if (qualityMode === 'classic') return 'classic';
      if (backend === 'canvas2d') return 'classic';
      if (qualityMode === 'ultra' || qualityMode === 'high') return qualityMode;
      return autoTier;
    }

    function updateCanvasVisibility() {
      var active = backend !== 'canvas2d' && getEffectiveTier() !== 'classic';
      if (activeCanvas) {
        activeCanvas.style.display = active ? 'block' : 'none';
      }
      if (fxHostEl) {
        fxHostEl.style.display = active ? 'block' : 'none';
      }
    }

    function mountOverlayCanvas(nextCanvas) {
      if (!fxHostEl || !nextCanvas) return;
      if (activeCanvas && activeCanvas.parentNode === fxHostEl) {
        fxHostEl.removeChild(activeCanvas);
      }
      activeCanvas = nextCanvas;
      activeCanvas.id = 'game-fx-canvas';
      activeCanvas.className = 'game-fx-canvas';
      activeCanvas.setAttribute('aria-hidden', 'true');
      activeCanvas.width = physW;
      activeCanvas.height = physH;
      fxHostEl.appendChild(activeCanvas);
      updateCanvasVisibility();
    }

    /* ----- WebGL2 Initialization ----- */
    function compileGlProgram(gl, vsSrc, fsSrc) {
      var vs = gl.createShader(gl.VERTEX_SHADER);
      var fs = gl.createShader(gl.FRAGMENT_SHADER);
      if (!vs || !fs) return null;
      gl.shaderSource(vs, vsSrc);
      gl.compileShader(vs);
      if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
      }
      gl.shaderSource(fs, fsSrc);
      gl.compileShader(fs);
      if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
      }
      var prog = gl.createProgram();
      if (!prog) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return null;
      }
      return prog;
    }

    function makeGlTarget(gl, w, h) {
      var tw = Math.max(16, w | 0);
      var th = Math.max(16, h | 0);
      var tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      var fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex: tex, fbo: fbo, w: tw, h: th };
    }

    function initWebGL2() {
      if (!hasDom || !fxHostEl || !sourceCanvas) return false;
      var cvs = document.createElement('canvas');
      var gl = null;
      try {
        gl = cvs.getContext('webgl2', {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          powerPreference: 'high-performance',
          premultipliedAlpha: false
        });
      } catch (_e) {
        gl = null;
      }
      if (!gl || typeof gl.createShader !== 'function' || typeof gl.getParameter !== 'function') return false;
      var ver = null;
      try { ver = gl.getParameter(gl.VERSION); } catch (_e) { ver = null; }
      if (!ver) return false;

      if (supportsP3 && 'drawingBufferColorSpace' in gl) {
        try { gl.drawingBufferColorSpace = 'display-p3'; } catch (_e) {}
      }

      var pLight = compileGlProgram(gl, GLSL_QUAD_VS, GLSL_LIGHT_FS);
      var pBright = compileGlProgram(gl, GLSL_QUAD_VS, GLSL_BRIGHT_FS);
      var pDown = compileGlProgram(gl, GLSL_QUAD_VS, GLSL_DOWN_FS);
      var pUp = compileGlProgram(gl, GLSL_QUAD_VS, GLSL_UP_FS);
      var pComp = compileGlProgram(gl, GLSL_QUAD_VS, GLSL_COMPOSITE_FS);
      if (!pLight || !pBright || !pDown || !pUp || !pComp) {
        return false;
      }

      var vao = gl.createVertexArray();
      var sceneTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      function uLocs(p, names) {
        var map = {};
        for (var i = 0; i < names.length; i++) map[names[i]] = gl.getUniformLocation(p, names[i]);
        return map;
      }

      glState = {
        canvas: cvs,
        gl: gl,
        vao: vao,
        sceneTex: sceneTex,
        sceneW: 0,
        sceneH: 0,
        pLight: pLight,
        uLight: uLocs(pLight, ['uParams0', 'uParams2', 'uParams3', 'uLightsPos', 'uLightsCol', 'uOccluders']),
        pBright: pBright,
        uBright: uLocs(pBright, ['uSceneTex', 'uTexel']),
        pDown: pDown,
        uDown: uLocs(pDown, ['uSrcTex', 'uTexel']),
        pUp: pUp,
        uUp: uLocs(pUp, ['uSrcTex', 'uTexel']),
        pComp: pComp,
        uComp: uLocs(pComp, ['uSceneTex', 'uLightTex', 'uBloomTex', 'uParams0', 'uParams1', 'uParams2', 'uParams3', 'uBgCol', 'uNebColA', 'uNebColB', 'uWells', 'uRipples']),
        lightRt: makeGlTarget(gl, physW / 3, physH / 3),
        bloomA: makeGlTarget(gl, physW / 2, physH / 2),
        bloomB: makeGlTarget(gl, physW / 4, physH / 4),
        bloomC: makeGlTarget(gl, physW / 8, physH / 8),
        upB: makeGlTarget(gl, physW / 4, physH / 4),
        upA: makeGlTarget(gl, physW / 2, physH / 2)
      };
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      cvs.addEventListener('webglcontextlost', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (backend === 'webgl2') {
          backend = 'canvas2d';
          updateCanvasVisibility();
        }
      });

      backend = 'webgl2';
      mountOverlayCanvas(cvs);
      return true;
    }

    function resizeGlTargets(w, h) {
      if (!glState) return;
      var gl = glState.gl;
      glState.canvas.width = w;
      glState.canvas.height = h;
      var defs = [
        ['lightRt', 3],
        ['bloomA', 2],
        ['bloomB', 4],
        ['bloomC', 8],
        ['upB', 4],
        ['upA', 2]
      ];
      for (var i = 0; i < defs.length; i++) {
        var key = defs[i][0];
        var div = defs[i][1];
        var rt = glState[key];
        var nw = Math.max(16, (w / div) | 0);
        var nh = Math.max(16, (h / div) | 0);
        if (rt && rt.w === nw && rt.h === nh) continue;
        if (rt) {
          gl.deleteTexture(rt.tex);
          gl.deleteFramebuffer(rt.fbo);
        }
        glState[key] = makeGlTarget(gl, nw, nh);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function renderWebGL2(tier) {
      var st = glState;
      var gl = st.gl;
      var w = st.canvas.width;
      var h = st.canvas.height;
      if (w < 16 || h < 16 || sourceCanvas.width < 16 || sourceCanvas.height < 16) return;

      gl.bindVertexArray(st.vao);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);

      // Upload 2D scene canvas cleanly (premultiplied to match Porter-Duff composite)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, st.sceneTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      if (st.sceneW !== sourceCanvas.width || st.sceneH !== sourceCanvas.height) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
        st.sceneW = sourceCanvas.width;
        st.sceneH = sourceCanvas.height;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
      }

      // Pass 1: 2D SDF Radiance & Planetary Shadows
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.lightRt.fbo);
      gl.viewport(0, 0, st.lightRt.w, st.lightRt.h);
      gl.useProgram(st.pLight);
      gl.uniform4fv(st.uLight.uParams0, uniformData.subarray(0, 4));
      gl.uniform4fv(st.uLight.uParams2, uniformData.subarray(8, 12));
      gl.uniform4fv(st.uLight.uParams3, uniformData.subarray(12, 16));
      gl.uniform4fv(st.uLight.uLightsPos, uniformData.subarray(28, 92));
      gl.uniform4fv(st.uLight.uLightsCol, uniformData.subarray(92, 156));
      gl.uniform4fv(st.uLight.uOccluders, uniformData.subarray(156, 196));
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 2: Dual Kawase HDR Bloom Pyramid
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.bloomA.fbo);
      gl.viewport(0, 0, st.bloomA.w, st.bloomA.h);
      gl.useProgram(st.pBright);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, st.sceneTex);
      gl.uniform1i(st.uBright.uSceneTex, 0);
      gl.uniform4f(st.uBright.uTexel, 1 / st.sceneW, 1 / st.sceneH, 1, 0.44);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, st.bloomB.fbo);
      gl.viewport(0, 0, st.bloomB.w, st.bloomB.h);
      gl.useProgram(st.pDown);
      gl.bindTexture(gl.TEXTURE_2D, st.bloomA.tex);
      gl.uniform1i(st.uDown.uSrcTex, 0);
      gl.uniform4f(st.uDown.uTexel, 1 / st.bloomA.w, 1 / st.bloomA.h, 1.0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      var finalBloomTex = st.upA.tex;
      if (tier === 'ultra') {
        gl.bindFramebuffer(gl.FRAMEBUFFER, st.bloomC.fbo);
        gl.viewport(0, 0, st.bloomC.w, st.bloomC.h);
        gl.bindTexture(gl.TEXTURE_2D, st.bloomB.tex);
        gl.uniform4f(st.uDown.uTexel, 1 / st.bloomB.w, 1 / st.bloomB.h, 1.0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, st.upB.fbo);
        gl.viewport(0, 0, st.upB.w, st.upB.h);
        gl.useProgram(st.pUp);
        gl.bindTexture(gl.TEXTURE_2D, st.bloomC.tex);
        gl.uniform1i(st.uUp.uSrcTex, 0);
        gl.uniform4f(st.uUp.uTexel, 1 / st.bloomC.w, 1 / st.bloomC.h, 1.15, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, st.upA.fbo);
        gl.viewport(0, 0, st.upA.w, st.upA.h);
        gl.bindTexture(gl.TEXTURE_2D, st.upB.tex);
        gl.uniform4f(st.uUp.uTexel, 1 / st.upB.w, 1 / st.upB.h, 1.15, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, st.upA.fbo);
        gl.viewport(0, 0, st.upA.w, st.upA.h);
        gl.useProgram(st.pUp);
        gl.bindTexture(gl.TEXTURE_2D, st.bloomB.tex);
        gl.uniform1i(st.uUp.uSrcTex, 0);
        gl.uniform4f(st.uUp.uTexel, 1 / st.bloomB.w, 1 / st.bloomB.h, 1.1, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      // Pass 3: Master Composite (Nebula + Lensing + Rim + Bloom + ACES)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.useProgram(st.pComp);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, st.sceneTex);
      gl.uniform1i(st.uComp.uSceneTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, st.lightRt.tex);
      gl.uniform1i(st.uComp.uLightTex, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, finalBloomTex);
      gl.uniform1i(st.uComp.uBloomTex, 2);
      gl.uniform4fv(st.uComp.uParams0, uniformData.subarray(0, 4));
      gl.uniform4fv(st.uComp.uParams1, uniformData.subarray(4, 8));
      gl.uniform4fv(st.uComp.uParams2, uniformData.subarray(8, 12));
      gl.uniform4fv(st.uComp.uParams3, uniformData.subarray(12, 16));
      gl.uniform4fv(st.uComp.uBgCol, uniformData.subarray(16, 20));
      gl.uniform4fv(st.uComp.uNebColA, uniformData.subarray(20, 24));
      gl.uniform4fv(st.uComp.uNebColB, uniformData.subarray(24, 28));
      gl.uniform4fv(st.uComp.uWells, uniformData.subarray(196, 220));
      gl.uniform4fv(st.uComp.uRipples, uniformData.subarray(220, 244));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /* ----- Async WebGPU Upgrade ----- */
    function initWebGPUAsync() {
      if (!hasDom || !fxHostEl || !sourceCanvas) return;
      if (typeof navigator === 'undefined' || !navigator.gpu || typeof navigator.gpu.requestAdapter !== 'function') return;

      navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).then(function (adapter) {
        if (!adapter || destroyed) return null;
        return adapter.requestDevice();
      }).then(function (device) {
        if (!device || destroyed) return;
        var cvs = document.createElement('canvas');
        var ctxGpu = cvs.getContext('webgpu');
        if (!ctxGpu) return;
        var format = navigator.gpu.getPreferredCanvasFormat();
        var configuredP3 = false;
        if (supportsP3) {
          try {
            ctxGpu.configure({ device: device, format: format, alphaMode: 'opaque', colorSpace: 'display-p3' });
            configuredP3 = true;
          } catch (_e) {
            ctxGpu.configure({ device: device, format: format, alphaMode: 'opaque' });
          }
        } else {
          ctxGpu.configure({ device: device, format: format, alphaMode: 'opaque' });
        }

        if (device.pushErrorScope) device.pushErrorScope('validation');

        var vsMod = device.createShaderModule({ code: WGSL_QUAD_VS });
        var lightMod = device.createShaderModule({ code: WGSL_LIGHT_FS });
        var blurMod = device.createShaderModule({ code: WGSL_BLUR_FS });
        var compMod = device.createShaderModule({ code: WGSL_COMPOSITE_FS });

        var linSamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
        var uniformBuf = device.createBuffer({ size: 1024, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

        var makeBlurBuf = function () {
          return device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        };
        var bBufBright = makeBlurBuf();
        var bBufDown1 = makeBlurBuf();
        var bBufDown2 = makeBlurBuf();
        var bBufUp1 = makeBlurBuf();
        var bBufUp2 = makeBlurBuf();

        var lightPipe = device.createRenderPipeline({
          layout: 'auto',
          vertex: { module: vsMod, entryPoint: 'vs_main' },
          fragment: { module: lightMod, entryPoint: 'fs_light', targets: [{ format: 'rgba8unorm' }] },
          primitive: { topology: 'triangle-list' }
        });
        var brightPipe = device.createRenderPipeline({
          layout: 'auto',
          vertex: { module: vsMod, entryPoint: 'vs_main' },
          fragment: { module: blurMod, entryPoint: 'fs_bright', targets: [{ format: 'rgba8unorm' }] },
          primitive: { topology: 'triangle-list' }
        });
        var downPipe = device.createRenderPipeline({
          layout: 'auto',
          vertex: { module: vsMod, entryPoint: 'vs_main' },
          fragment: { module: blurMod, entryPoint: 'fs_down', targets: [{ format: 'rgba8unorm' }] },
          primitive: { topology: 'triangle-list' }
        });
        var upPipe = device.createRenderPipeline({
          layout: 'auto',
          vertex: { module: vsMod, entryPoint: 'vs_main' },
          fragment: { module: blurMod, entryPoint: 'fs_up', targets: [{ format: 'rgba8unorm' }] },
          primitive: { topology: 'triangle-list' }
        });
        var compPipe = device.createRenderPipeline({
          layout: 'auto',
          vertex: { module: vsMod, entryPoint: 'vs_main' },
          fragment: { module: compMod, entryPoint: 'fs_comp', targets: [{ format: format }] },
          primitive: { topology: 'triangle-list' }
        });

        var lightBg = device.createBindGroup({
          layout: lightPipe.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: uniformBuf } }]
        });

        var checkPromise = device.popErrorScope ? device.popErrorScope() : Promise.resolve(null);
        checkPromise.then(function (err) {
          if (err || destroyed) return;
          var oldGl = glState;
          gpuState = {
            device: device,
            canvas: cvs,
            ctxGpu: ctxGpu,
            format: format,
            p3: configuredP3,
            linSamp: linSamp,
            uniformBuf: uniformBuf,
            bBufBright: bBufBright,
            bBufDown1: bBufDown1,
            bBufDown2: bBufDown2,
            bBufUp1: bBufUp1,
            bBufUp2: bBufUp2,
            lightPipe: lightPipe,
            brightPipe: brightPipe,
            downPipe: downPipe,
            upPipe: upPipe,
            compPipe: compPipe,
            lightBg: lightBg,
            texW: 0,
            texH: 0,
            sceneW: 0,
            sceneH: 0,
            sceneTex: null,
            lightTex: null,
            bloomA: null,
            bloomB: null,
            bloomC: null,
            upB: null,
            upA: null,
            bgBright: null,
            bgDown1: null,
            bgDown2: null,
            bgUp1Ultra: null,
            bgUp1High: null,
            bgUp2: null,
            bgComp: null,
            tmpVec4: new Float32Array(4)
          };

          device.lost.then(function () {
            if (!destroyed && backend === 'webgpu') {
              backend = glState ? 'webgl2' : 'canvas2d';
              updateCanvasVisibility();
            }
          });

          backend = 'webgpu';
          mountOverlayCanvas(cvs);
          resizeGpuTargets(physW, physH);

          // Safely release WebGL2 context once WebGPU is live
          if (oldGl && oldGl.gl) {
            try {
              var lose = oldGl.gl.getExtension('WEBGL_lose_context');
              if (lose) lose.loseContext();
            } catch (_e) {}
            glState = null;
          }
        }).catch(function () {});
      }).catch(function () {});
    }

    function makeGpuTex(device, w, h, extraUsage) {
      return device.createTexture({
        size: [Math.max(16, w | 0), Math.max(16, h | 0), 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | (extraUsage || 0)
      });
    }

    function rebuildGpuBindGroups(st) {
      if (!st.sceneTex || !st.lightTex || !st.upA) return;
      var d = st.device;
      var mkBlurBg = function (pipe, tex, buf) {
        return d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: tex.createView() },
            { binding: 1, resource: st.linSamp },
            { binding: 2, resource: { buffer: buf } }
          ]
        });
      };
      st.bgBright = mkBlurBg(st.brightPipe, st.sceneTex, st.bBufBright);
      st.bgDown1 = mkBlurBg(st.downPipe, st.bloomA, st.bBufDown1);
      st.bgDown2 = mkBlurBg(st.downPipe, st.bloomB, st.bBufDown2);
      st.bgUp1Ultra = mkBlurBg(st.upPipe, st.bloomC, st.bBufUp1);
      st.bgUp1High = mkBlurBg(st.upPipe, st.bloomB, st.bBufUp2);
      st.bgUp2 = mkBlurBg(st.upPipe, st.upB, st.bBufUp2);
      st.bgComp = d.createBindGroup({
        layout: st.compPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: st.sceneTex.createView() },
          { binding: 1, resource: st.lightTex.createView() },
          { binding: 2, resource: st.upA.createView() },
          { binding: 3, resource: st.linSamp },
          { binding: 4, resource: { buffer: st.uniformBuf } }
        ]
      });
    }

    function resizeGpuTargets(w, h) {
      if (!gpuState) return;
      var st = gpuState;
      st.canvas.width = w;
      st.canvas.height = h;
      var nw = Math.max(16, w | 0);
      var nh = Math.max(16, h | 0);
      var sw = Math.max(16, (sourceCanvas.width || nw) | 0);
      var sh = Math.max(16, (sourceCanvas.height || nh) | 0);
      var changed = false;

      if (st.sceneW !== sw || st.sceneH !== sh || !st.sceneTex) {
        if (st.sceneTex) st.sceneTex.destroy();
        st.sceneTex = makeGpuTex(st.device, sw, sh, GPUTextureUsage.COPY_DST);
        st.sceneW = sw;
        st.sceneH = sh;
        changed = true;
      }
      if (st.texW !== nw || st.texH !== nh || !st.lightTex) {
        var oldTexs = [st.lightTex, st.bloomA, st.bloomB, st.bloomC, st.upB, st.upA];
        for (var i = 0; i < oldTexs.length; i++) if (oldTexs[i]) oldTexs[i].destroy();
        st.lightTex = makeGpuTex(st.device, nw / 3, nh / 3, 0);
        st.bloomA = makeGpuTex(st.device, nw / 2, nh / 2, 0);
        st.bloomB = makeGpuTex(st.device, nw / 4, nh / 4, 0);
        st.bloomC = makeGpuTex(st.device, nw / 8, nh / 8, 0);
        st.upB = makeGpuTex(st.device, nw / 4, nh / 4, 0);
        st.upA = makeGpuTex(st.device, nw / 2, nh / 2, 0);
        st.texW = nw;
        st.texH = nh;
        changed = true;
      }
      if (changed) rebuildGpuBindGroups(st);
    }

    function writeBlurVec(st, buf, x, y, z, w) {
      st.tmpVec4[0] = x;
      st.tmpVec4[1] = y;
      st.tmpVec4[2] = z;
      st.tmpVec4[3] = w;
      st.device.queue.writeBuffer(buf, 0, st.tmpVec4);
    }

    function renderWebGPU(tier) {
      var st = gpuState;
      if (sourceCanvas.width < 16 || sourceCanvas.height < 16) return;
      if (st.sceneW !== sourceCanvas.width || st.sceneH !== sourceCanvas.height || st.texW !== physW || st.texH !== physH) {
        resizeGpuTargets(physW, physH);
      }
      if (!st.bgComp) return;

      var d = st.device;
      d.queue.writeBuffer(st.uniformBuf, 0, uniformData);
      d.queue.copyExternalImageToTexture(
        { source: sourceCanvas, flipY: false },
        { texture: st.sceneTex, premultipliedAlpha: true },
        [st.sceneW, st.sceneH]
      );

      writeBlurVec(st, st.bBufBright, 1 / st.sceneW, 1 / st.sceneH, 1, 0.44);
      writeBlurVec(st, st.bBufDown1, 1 / st.bloomA.width, 1 / st.bloomA.height, 1.0, 0);
      writeBlurVec(st, st.bBufDown2, 1 / st.bloomB.width, 1 / st.bloomB.height, 1.0, 0);
      writeBlurVec(st, st.bBufUp1, 1 / st.bloomC.width, 1 / st.bloomC.height, 1.15, 0);
      writeBlurVec(st, st.bBufUp2, tier === 'ultra' ? (1 / st.upB.width) : (1 / st.bloomB.width), tier === 'ultra' ? (1 / st.upB.height) : (1 / st.bloomB.height), tier === 'ultra' ? 1.15 : 1.1, 0);

      var enc = d.createCommandEncoder();
      var doPass = function (texView, pipe, bg) {
        var pass = enc.beginRenderPass({
          colorAttachments: [{ view: texView, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }]
        });
        pass.setPipeline(pipe);
        pass.setBindGroup(0, bg);
        pass.draw(3, 1, 0, 0);
        pass.end();
      };

      doPass(st.lightTex.createView(), st.lightPipe, st.lightBg);
      doPass(st.bloomA.createView(), st.brightPipe, st.bgBright);
      doPass(st.bloomB.createView(), st.downPipe, st.bgDown1);
      if (tier === 'ultra') {
        doPass(st.bloomC.createView(), st.downPipe, st.bgDown2);
        doPass(st.upB.createView(), st.upPipe, st.bgUp1Ultra);
        doPass(st.upA.createView(), st.upPipe, st.bgUp2);
      } else {
        doPass(st.upA.createView(), st.upPipe, st.bgUp1High);
      }

      var curTex = st.ctxGpu.getCurrentTexture();
      doPass(curTex.createView(), st.compPipe, st.bgComp);
      d.queue.submit([enc.finish()]);
    }

    initWebGL2();
    initWebGPUAsync();

    function resize(nextPhysW, nextPhysH) {
      physW = Math.max(16, (nextPhysW || 390) | 0);
      physH = Math.max(16, (nextPhysH || 693) | 0);
      if (glState) resizeGlTargets(physW, physH);
      if (gpuState) resizeGpuTargets(physW, physH);
    }

    function setQuality(mode) {
      qualityMode = (mode === 'ultra' || mode === 'high' || mode === 'classic' || mode === 'auto') ? mode : 'auto';
      updateCanvasVisibility();
    }

    function trackAdaptivePerf() {
      var now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      if (lastSubmitTime > 0) {
        var dtMs = now - lastSubmitTime;
        if (dtMs > 1 && dtMs < 200) {
          avgFrameMs = avgFrameMs * 0.92 + dtMs * 0.08;
          if (qualityMode === 'auto') {
            if (avgFrameMs > 23.5) {
              slowFrames++;
              fastFrames = 0;
              if (slowFrames >= 90) {
                slowFrames = 0;
                if (autoTier === 'ultra') autoTier = 'high';
                else if (autoTier === 'high') {
                  autoTier = 'classic';
                  updateCanvasVisibility();
                }
              }
            } else if (avgFrameMs < 14.5) {
              fastFrames++;
              slowFrames = 0;
              if (fastFrames >= 180) {
                fastFrames = 0;
                if (autoTier === 'high' && defaultTier === 'ultra') autoTier = 'ultra';
              }
            }
          }
        }
      }
      lastSubmitTime = now;
    }

    function renderFrame(frame) {
      if (destroyed) return false;
      var tier = getEffectiveTier();
      if (tier === 'classic' || backend === 'canvas2d' || !uniformData) {
        updateCanvasVisibility();
        return false;
      }
      trackAdaptivePerf();
      var flipY = backend === 'webgl2';
      packUniformBuffer(uniformData, frame || {}, tier, flipY);
      try {
        if (backend === 'webgpu' && gpuState) {
          renderWebGPU(tier);
          return true;
        }
        if (backend === 'webgl2' && glState) {
          renderWebGL2(tier);
          return true;
        }
      } catch (_err) {
        backend = 'canvas2d';
        updateCanvasVisibility();
      }
      return false;
    }

    function isActive() {
      return !destroyed && backend !== 'canvas2d' && getEffectiveTier() !== 'classic';
    }

    function getStatus() {
      return {
        backend: backend,
        quality: qualityMode,
        effectiveTier: getEffectiveTier(),
        p3: gpuState ? gpuState.p3 : supportsP3,
        avgFrameMs: Math.round(avgFrameMs * 10) / 10
      };
    }

    function destroy() {
      destroyed = true;
      if (activeCanvas && activeCanvas.parentNode) {
        activeCanvas.parentNode.removeChild(activeCanvas);
      }
      activeCanvas = null;
      if (gpuState && gpuState.device && gpuState.device.destroy) {
        try { gpuState.device.destroy(); } catch (_e) {}
      }
      gpuState = null;
      if (glState && glState.gl) {
        try {
          var lose = glState.gl.getExtension('WEBGL_lose_context');
          if (lose) lose.loseContext();
        } catch (_e) {}
      }
      glState = null;
    }

    return {
      resize: resize,
      setQuality: setQuality,
      renderFrame: renderFrame,
      isActive: isActive,
      getStatus: getStatus,
      destroy: destroy
    };
  }

  global.NeonSwarmFX = {
    parseCssColor: parseCssColor,
    createSpaceTimeGrid: createSpaceTimeGrid,
    createFracturePool: createFracturePool,
    createCompositor: createCompositor
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
