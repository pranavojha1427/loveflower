import * as THREE from 'three';

export function createRoseMaterial(atlasTexture, headAnchor) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlasTexture },
      uHeadAnchor: { value: headAnchor },
      uTime: { value: 0 },
      uBudProgress: { value: 0 },
      uStemProgress: { value: 0 },
      uBloomProgress: { value: 0 },
      uFocusDistance: { value: 6.5 },
      uFocusRange: { value: 3.5 },
      uDofStrength: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aScatterPos;
      attribute vec4 aScatterRot;
      attribute vec3 aBudPos;
      attribute vec4 aBudRot;
      attribute vec3 aOpenPos;
      attribute vec4 aOpenRot;
      attribute vec2 aSize;
      attribute vec4 aUvRect;
      attribute vec3 aColor;
      attribute vec4 aMeta;      // x: delay, y: partType (0=petal, 1=stem/calyx/leaf, 2=sepal), z: layerNorm, w: seed
      attribute vec4 aPetalData; // x: u (-1..1), y: v (0..1), z: pIdx, w: baseAngle
      attribute vec4 aPetalStyle;// x: alongVein (0/1), y: angleJitter, z: normOffset, w: isRim (0/1)

      uniform vec3 uHeadAnchor;
      uniform float uTime;
      uniform float uBudProgress;
      uniform float uStemProgress;
      uniform float uBloomProgress;
      uniform float uFocusDistance;
      uniform float uFocusRange;
      uniform float uDofStrength;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vBlur;

      const float PI = 3.14159265;

      float easeOutCubic(float t) {
        float inv = 1.0 - clamp(t, 0.0, 1.0);
        return 1.0 - inv * inv * inv;
      }

      float easeInOutCubic(float t) {
        t = clamp(t, 0.0, 1.0);
        return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
      }

      vec4 slerpQuat(vec4 q1, vec4 q2, float t) {
        float dotP = dot(q1, q2);
        vec4 q2Adj = dotP < 0.0 ? -q2 : q2;
        return normalize(mix(q1, q2Adj, t));
      }

      vec3 rotateByQuat(vec3 v, vec4 q) {
        vec3 t = 2.0 * cross(q.xyz, v);
        return v + q.w * t + cross(q.xyz, t);
      }

      vec4 basisToQuat(vec3 tangent, vec3 normal) {
        vec3 t = normalize(tangent);
        vec3 n = normalize(normal);
        vec3 b = cross(n, t);
        if (dot(b, b) < 1e-6) {
          vec3 fb = abs(t.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          b = cross(fb, t);
        }
        b = normalize(b);
        n = normalize(cross(t, b));
        // Convert rotation matrix columns (t, b, n) to quaternion
        float m00 = t.x, m01 = b.x, m02 = n.x;
        float m10 = t.y, m11 = b.y, m12 = n.y;
        float m20 = t.z, m21 = b.z, m22 = n.z;
        float trace = m00 + m11 + m22;
        vec4 q;
        if (trace > 0.0) {
          float s = 0.5 / sqrt(trace + 1.0);
          q = vec4((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
        } else if (m00 > m11 && m00 > m22) {
          float s = 2.0 * sqrt(1.0 + m00 - m11 - m22);
          q = vec4(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
        } else if (m11 > m22) {
          float s = 2.0 * sqrt(1.0 + m11 - m00 - m22);
          q = vec4((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
        } else {
          float s = 2.0 * sqrt(1.0 + m22 - m00 - m11);
          q = vec4((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
        }
        return normalize(q);
      }

      // Spine tangent tilt angle from vertical at normalized height s (0..1)
      float evalSpineAngle(float s, float L, float tTip, float tHinge, float tCurl) {
        // Closed bud swells out in lower belly (+0.42 rad) then curls inward over crown (-0.88 rad)
        float budSwirl = 0.42 * sin(s * PI * 0.82) - 0.88 * pow(max(0.0, s - 0.32) / 0.68, 1.55);

        // Inner petals stay cupped upright; outer petals form a rounded U-shaped bowl with curled upper rims
        float targetBase = 0.10 + pow(L, 0.84) * 0.98;
        float baseTilt = mix(0.06 + 0.08 * L, targetBase, tHinge);
        float shoulder = (0.34 * L) * pow(1.0 - s, 1.4) * tHinge;
        float openCup = baseTilt * (0.92 - 0.18 * sin(s * PI)) + shoulder;
        // Velvety outward lip curl on upper petal rim
        float lipReflex = (0.06 + 0.46 * pow(L, 1.15)) * pow(max(0.0, s - 0.58) / 0.42, 1.85) * tCurl;

        return mix(budSwirl, openCup, tTip) + lipReflex;
      }

      vec3 evalPetalSurface(float u, float v, float L, float pIdx, float baseAngle, float tOpen) {
        // Three overlapping sub-phases of real petal opening:
        // 1. Crown/tip un-tucks first
        float tTip = easeInOutCubic(clamp(tOpen / 0.52, 0.0, 1.0));
        // 2. Petal hinges smoothly around its base at the calyx
        float tHinge = easeInOutCubic(clamp((tOpen - 0.08) / 0.78, 0.0, 1.0));
        // 3. Upper margin gracefully curls back as petal finishes opening
        float tCurl = easeInOutCubic(clamp((tOpen - 0.42) / 0.58, 0.0, 1.0));

        float sinV = sin(pow(max(v, 0.001), 0.54) * PI * 0.90);
        float widthEnv = 0.22 + 0.78 * sinV;

        float yBase = uHeadAnchor.y + 0.02 + (1.0 - L) * (0.10 + 0.12 * tHinge);
        float rBase = 0.04 + pow(L, 1.08) * mix(0.22, 0.30, tHinge);
        float petalLen = mix(1.26 + 0.24 * (1.0 - L * 0.55), 1.24 + 0.56 * L, tHinge);

        // Integrate 4 segments along petal spine to preserve true physical arc length
        float ds = v * 0.25;
        float rSpine = rBase;
        float ySpine = yBase;
        for (int k = 0; k < 4; k++) {
          float sMid = (float(k) + 0.5) * ds;
          float ang = evalSpineAngle(sMid, L, tTip, tHinge, tCurl);
          rSpine += sin(ang) * petalLen * ds;
          ySpine += cos(ang) * petalLen * ds;
        }

        // Concave bowl across u (edges curl toward center while center belly cups out)
        float cupDepth = (0.05 + 0.14 * (0.4 + 0.6 * L) * tHinge) * (1.0 - u * u) * sin(v * PI);
        float span = mix(0.76 + 0.44 * L, 0.54 + 0.36 * L, tHinge) * widthEnv;
        float theta = baseAngle + u * span;

        // Subtle organic edge ruffle & natural center lift
        float ruffle = 0.036 * L * sin(u * 4.2 + pIdx * 1.7) * v * tHinge;
        float r = max(0.02, rSpine - cupDepth * 0.45);
        float y = ySpine + cupDepth * 0.35 + ruffle;

        return vec3(
          uHeadAnchor.x + r * sin(theta),
          y,
          uHeadAnchor.z + r * cos(theta)
        );
      }

      void evalPetalPose(
        float u, float v, float L, float pIdx, float baseAngle, float tOpen,
        float alongVein, float angleJitter, float normOffset,
        out vec3 outPos, out vec4 outQuat
      ) {
        float eps = 0.012;
        vec3 p0 = evalPetalSurface(u, v, L, pIdx, baseAngle, tOpen);

        vec3 dU;
        if (u + eps > 1.0) {
          dU = p0 - evalPetalSurface(u - eps, v, L, pIdx, baseAngle, tOpen);
        } else {
          dU = evalPetalSurface(u + eps, v, L, pIdx, baseAngle, tOpen) - p0;
        }

        vec3 dV;
        if (v + eps > 1.0) {
          dV = p0 - evalPetalSurface(u, v - eps, L, pIdx, baseAngle, tOpen);
        } else {
          dV = evalPetalSurface(u, v + eps, L, pIdx, baseAngle, tOpen) - p0;
        }

        vec3 n = normalize(cross(dU, dV));
        outPos = p0 + n * normOffset;

        vec3 t = normalize(alongVein > 0.5 ? dV : dU);
        // Apply small organic jitter rotation around surface normal n
        if (abs(angleJitter) > 0.001) {
          float ca = cos(angleJitter);
          float sa = sin(angleJitter);
          t = t * ca + cross(n, t) * sa + n * dot(n, t) * (1.0 - ca);
        }
        outQuat = basisToQuat(t, n);
      }

      void main() {
        float delay = aMeta.x;
        float partType = aMeta.y;
        float layerNorm = aMeta.z;
        float seed = aMeta.w;

        vec3 pos;
        vec4 rot;
        float visibleAlpha = 1.0;

        if (partType < 0.5) {
          float u = aPetalData.x;
          float v = aPetalData.y;
          float pIdx = aPetalData.z;
          float baseAngle = aPetalData.w;

          // Staggered golden-spiral opening from outer guard petals inward toward heart
          float openDelay = (1.0 - layerNorm) * 0.52 + (mod(pIdx, 5.0) / 5.0) * 0.08;
          float openWin = 0.44;
          float localOpen = clamp((uBloomProgress - openDelay) / openWin, 0.0, 1.0);

          vec3 petalPos;
          vec4 petalRot;
          evalPetalPose(
            u, v, layerNorm, pIdx, baseAngle, localOpen,
            aPetalStyle.x, aPetalStyle.y, aPetalStyle.z,
            petalPos, petalRot
          );

          // Swirl in from scattered cloud into closed bud pose
          float assembleWin = 0.42;
          float localAssemble = clamp((uBudProgress - delay * (1.0 - assembleWin)) / assembleWin, 0.0, 1.0);
          float tAssemble = easeInOutCubic(localAssemble);

          if (tAssemble < 0.999) {
            float swirlAmt = sin(tAssemble * PI) * (1.0 - tAssemble * 0.35);
            float swirlAngle = swirlAmt * (2.4 + seed * 1.8);
            float cs = cos(swirlAngle);
            float sn = sin(swirlAngle);

            vec3 basePos = mix(aScatterPos, petalPos, tAssemble);
            pos = vec3(
              basePos.x * cs - basePos.z * sn,
              basePos.y + swirlAmt * (0.28 * sin(seed * 12.0)),
              basePos.x * sn + basePos.z * cs
            );
            rot = slerpQuat(aScatterRot, petalRot, tAssemble);
          } else {
            pos = petalPos;
            rot = petalRot;
          }

          // Subtle breathing sway
          float swayAmp = tAssemble * (0.006 + 0.018 * localOpen * layerNorm);
          float swayPhase = uTime * 1.2 + seed * 6.2831 + pos.y * 0.85;
          pos.x += sin(swayPhase) * swayAmp;
          pos.z += cos(swayPhase * 0.87) * swayAmp;

          visibleAlpha = smoothstep(0.0, 0.08, uBudProgress + seed * 0.08);
        } else {
          // Stem, calyx, leaves (partType = 1.0) and sepals (partType = 2.0)
          float stemWin = 0.38;
          float localStem = clamp((uStemProgress - delay * (1.0 - stemWin)) / stemWin, 0.0, 1.0);
          float tStem = easeOutCubic(localStem);

          vec3 startPos = mix(aScatterPos, aBudPos, tStem);
          float curl = (1.0 - tStem) * 0.35;
          startPos.x += sin(seed * 9.0 + uTime * 0.5) * curl;
          startPos.z += cos(seed * 7.0 + uTime * 0.5) * curl;

          vec4 baseRot = slerpQuat(aScatterRot, aBudRot, tStem);

          if (partType > 1.5) {
            float sepalOpen = easeInOutCubic(clamp((uBloomProgress - delay * 0.12) / 0.55, 0.0, 1.0));
            pos = mix(startPos, aOpenPos, sepalOpen);
            rot = slerpQuat(baseRot, aOpenRot, sepalOpen);
          } else {
            pos = startPos;
            rot = baseRot;
          }

          float heightFactor = clamp((pos.y + 2.4) * 0.2, 0.0, 1.0);
          pos.x += sin(uTime * 1.1 + pos.y * 0.7) * 0.011 * heightFactor * tStem;
          visibleAlpha = smoothstep(0.02, 0.24, localStem);
        }

        vec3 scaledLocal = vec3(position.x * aSize.x, position.y * aSize.y, 0.0);
        vec3 worldPos = pos + rotateByQuat(scaledLocal, rot);

        vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float viewDist = -mvPosition.z;
        float coc = clamp((abs(viewDist - uFocusDistance) - uFocusRange * 0.35) / max(0.5, uFocusRange), 0.0, 1.0);
        vBlur = coc * uDofStrength;

        vUv = aUvRect.xy + uv * aUvRect.zw;
        vColor = aColor;
        vAlpha = visibleAlpha;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vBlur;

      void main() {
        vec4 texel = texture2D(uAtlas, vUv);

        float cutoff = mix(0.22, 0.08, vBlur);
        float alpha = texel.a * vAlpha * mix(1.0, 0.36, vBlur);

        if (alpha < cutoff) discard;

        vec3 litColor = vColor * (0.90 + texel.a * 0.12);
        gl_FragColor = vec4(litColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
  });
}
