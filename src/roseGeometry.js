import * as THREE from 'three';

export const TOTAL_PHRASES = 22186;
export const PETAL_COUNT = 40;
export const PHRASES_PER_PETAL = 480; // 40 * 480 = 19,200 petal words
export const STEM_PHRASES = 1250;
export const CALYX_PHRASES = 320;
export const SEPAL_COUNT = 5;
export const PHRASES_PER_SEPAL = 90; // 5 * 90 = 450
export const LEAF_COUNT = 2;
export const PHRASES_PER_LEAF = 483; // 2 * 483 = 966
// 19,200 + 1,250 + 320 + 450 + 966 = 22,186 total phrases

const GOLDEN_ANGLE = 2.399963229728653;

function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function stemCenterAt(y) {
  const t = (y + 2.35) / 3.8;
  const x = 0.11 * Math.sin(t * Math.PI * 1.15) - 0.03 * Math.cos(t * Math.PI * 2.0);
  const z = 0.06 * Math.cos(t * Math.PI * 0.9) - 0.02;
  return { x, y, z };
}

export const HEAD_ANCHOR = stemCenterAt(1.45);

function stemRadiusAt(y) {
  if (y < 1.12) {
    const t = (y + 2.35) / 3.47;
    return 0.082 + 0.022 * Math.sin(t * Math.PI * 0.85) + 0.012 * t;
  }
  const u = Math.min(1, Math.max(0, (y - 1.12) / 0.36));
  return 0.105 + 0.145 * Math.pow(u, 1.65);
}

const _tmpT = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpN = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _rightAxis = new THREE.Vector3(1, 0, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _basisMat = new THREE.Matrix4();

function basisToQuat(tangent, normal, targetQuat) {
  const t = _tmpT.copy(tangent).normalize();
  let n = _tmpN.copy(normal).normalize();
  let b = _tmpB.crossVectors(n, t);
  if (b.lengthSq() < 1e-6) {
    const fallback = Math.abs(t.y) < 0.9 ? _upAxis : _rightAxis;
    b.crossVectors(fallback, t);
  }
  b.normalize();
  n.crossVectors(t, b).normalize();
  _basisMat.makeBasis(t, b, n);
  targetQuat.setFromRotationMatrix(_basisMat);
}

const _dU = new THREE.Vector3();
const _dV = new THREE.Vector3();
const _pNorm = new THREE.Vector3();

function evalSepalPoint(sepalIdx, s, side, isOpen, outVec) {
  const baseAngle = sepalIdx * ((Math.PI * 2) / SEPAL_COUNT) + 0.32;
  const widthProfile = Math.pow(1.0 - s, 0.75) * (0.12 + 0.07 * Math.sin(s * Math.PI));

  if (!isOpen) {
    const r = 0.24 + 0.31 * Math.sin(s * Math.PI * 0.78) - 0.12 * s * s;
    const y = HEAD_ANCHOR.y + 0.02 + s * 0.90;
    const theta = baseAngle + (side * widthProfile) / Math.max(0.22, r);
    outVec.set(HEAD_ANCHOR.x + r * Math.sin(theta), y, HEAD_ANCHOR.z + r * Math.cos(theta));
    return outVec;
  }

  const r = 0.24 + s * 1.32;
  const y = HEAD_ANCHOR.y + 0.02 - 0.22 * Math.sin(s * Math.PI * 0.8) + 0.32 * Math.pow(s, 2.6);
  const theta = baseAngle + (side * widthProfile) / Math.max(0.22, r);
  outVec.set(HEAD_ANCHOR.x + r * Math.sin(theta), y, HEAD_ANCHOR.z + r * Math.cos(theta));
  return outVec;
}

function evalLeafPoint(leafIdx, s, side, outVec) {
  const attachY = leafIdx === 0 ? -0.42 : 0.16;
  const origin = stemCenterAt(attachY);
  const yaw = leafIdx === 0 ? Math.PI + 0.22 : -0.18;
  const pitch = leafIdx === 0 ? 0.14 : 0.22;
  const roll = leafIdx === 0 ? 0.62 : -0.58;
  const length = leafIdx === 0 ? 1.48 : 1.66;
  const maxHalfW = leafIdx === 0 ? 0.60 : 0.66;

  const halfW = maxHalfW * Math.sin(Math.pow(s, 0.70) * Math.PI) * (1.0 - 0.12 * s);
  const localX = s * length;
  const localZ = side * halfW;
  const archY = 0.22 * Math.sin(s * Math.PI * 0.72) - 0.38 * Math.pow(s, 2.1);
  const midribFoldY = 0.08 * Math.abs(side) * Math.sin(s * Math.PI);

  const p = outVec.set(localX, archY + midribFoldY, localZ);
  p.applyAxisAngle(_rightAxis, roll);
  p.applyAxisAngle(_zAxis, pitch);
  p.applyAxisAngle(_upAxis, yaw);
  p.add(new THREE.Vector3(origin.x, origin.y, origin.z));
  return p;
}

export function buildRoseInstances(atlasEntries) {
  const rng = mulberry32(20261219);
  const count = TOTAL_PHRASES;

  const scatterPos = new Float32Array(count * 3);
  const scatterRot = new Float32Array(count * 4);
  const budPos = new Float32Array(count * 3);
  const budRot = new Float32Array(count * 4);
  const openPos = new Float32Array(count * 3);
  const openRot = new Float32Array(count * 4);
  const sizeAttr = new Float32Array(count * 2);
  const uvRectAttr = new Float32Array(count * 4);
  const colorAttr = new Float32Array(count * 3);
  const metaAttr = new Float32Array(count * 4);
  const petalDataAttr = new Float32Array(count * 4);
  const petalStyleAttr = new Float32Array(count * 4);

  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpOpenQuat = new THREE.Quaternion();
  const tmpScatPos = new THREE.Vector3();
  const tmpScatQuat = new THREE.Quaternion();
  const tmpColor = new THREE.Color();
  const tmpEuler = new THREE.Euler();
  const zeroPos = new THREE.Vector3();
  const idQuat = new THREE.Quaternion();

  let idx = 0;

  function pushInstance({
    sPos,
    sQuat,
    bPos,
    bQuat,
    oPos,
    oQuat,
    quadW,
    quadH,
    entry,
    color,
    delay,
    partType,
    layerNorm,
    pU = 0,
    pV = 0,
    pIdx = 0,
    pBaseAngle = 0,
    alongVein = 0,
    angleJitter = 0,
    normOffset = 0,
    isRim = 0,
  }) {
    const i3 = idx * 3;
    const i4 = idx * 4;
    const i2 = idx * 2;

    scatterPos[i3] = sPos.x;
    scatterPos[i3 + 1] = sPos.y;
    scatterPos[i3 + 2] = sPos.z;

    scatterRot[i4] = sQuat.x;
    scatterRot[i4 + 1] = sQuat.y;
    scatterRot[i4 + 2] = sQuat.z;
    scatterRot[i4 + 3] = sQuat.w;

    budPos[i3] = bPos.x;
    budPos[i3 + 1] = bPos.y;
    budPos[i3 + 2] = bPos.z;

    budRot[i4] = bQuat.x;
    budRot[i4 + 1] = bQuat.y;
    budRot[i4 + 2] = bQuat.z;
    budRot[i4 + 3] = bQuat.w;

    openPos[i3] = oPos.x;
    openPos[i3 + 1] = oPos.y;
    openPos[i3 + 2] = oPos.z;

    openRot[i4] = oQuat.x;
    openRot[i4 + 1] = oQuat.y;
    openRot[i4 + 2] = oQuat.z;
    openRot[i4 + 3] = oQuat.w;

    sizeAttr[i2] = quadW;
    sizeAttr[i2 + 1] = quadH;

    uvRectAttr[i4] = entry.u0;
    uvRectAttr[i4 + 1] = entry.v0;
    uvRectAttr[i4 + 2] = entry.uW;
    uvRectAttr[i4 + 3] = entry.vH;

    colorAttr[i3] = color.r;
    colorAttr[i3 + 1] = color.g;
    colorAttr[i3 + 2] = color.b;

    metaAttr[i4] = delay;
    metaAttr[i4 + 1] = partType;
    metaAttr[i4 + 2] = layerNorm;
    metaAttr[i4 + 3] = rng();

    petalDataAttr[i4] = pU;
    petalDataAttr[i4 + 1] = pV;
    petalDataAttr[i4 + 2] = pIdx;
    petalDataAttr[i4 + 3] = pBaseAngle;

    petalStyleAttr[i4] = alongVein;
    petalStyleAttr[i4 + 1] = angleJitter;
    petalStyleAttr[i4 + 2] = normOffset;
    petalStyleAttr[i4 + 3] = isRim;

    idx++;
  }

  function makeScatterPose(yBias, radiusMin, radiusMax) {
    const angle = rng() * Math.PI * 2;
    const rad = radiusMin + Math.pow(rng(), 0.72) * (radiusMax - radiusMin);
    const y = yBias + (rng() - 0.5) * 4.2;
    tmpScatPos.set(rad * Math.cos(angle), y, rad * Math.sin(angle));
    tmpEuler.set(
      (rng() - 0.5) * 0.75 - 0.25,
      angle + Math.PI * 0.5 + (rng() - 0.5) * 0.9,
      (rng() - 0.5) * 0.5
    );
    tmpScatQuat.setFromEuler(tmpEuler);
  }

  // 1. STEM & THORNS (1,250 phrases)
  const thornCount = 16;
  const phrasesPerThorn = 5;
  const stemBodyCount = STEM_PHRASES - thornCount * phrasesPerThorn;

  for (let i = 0; i < stemBodyCount; i++) {
    const t = i / stemBodyCount;
    const y = -2.35 + t * 3.80 + (rng() - 0.5) * 0.015;
    const center = stemCenterAt(y);
    const r = stemRadiusAt(y) + (rng() - 0.5) * 0.015;
    const theta = rng() * Math.PI * 2;

    tmpPos.set(center.x + r * Math.cos(theta), y, center.z + r * Math.sin(theta));
    const norm = _pNorm.set(Math.cos(theta), 0.12, Math.sin(theta)).normalize();
    const tang = _tmpT.set(-Math.sin(theta), (rng() - 0.5) * 0.35, Math.cos(theta)).normalize();
    basisToQuat(tang, norm, tmpQuat);

    const entry = atlasEntries[Math.floor(rng() * atlasEntries.length)];
    const h = 0.028 + rng() * 0.018;
    const w = Math.min(0.20, h * entry.aspect);

    tmpColor.setHSL(
      0.39 + (rng() - 0.5) * 0.035,
      0.62 + rng() * 0.20,
      0.22 + rng() * 0.19 + (y > 1.12 ? 0.06 : 0)
    );

    makeScatterPose(y * 0.6, 1.5, 6.2);
    pushInstance({
      sPos: tmpScatPos,
      sQuat: tmpScatQuat,
      bPos: tmpPos,
      bQuat: tmpQuat,
      oPos: tmpPos,
      oQuat: tmpQuat,
      quadW: w,
      quadH: h,
      entry,
      color: tmpColor,
      delay: 0.1 + (1.0 - t) * 0.55 + rng() * 0.12,
      partType: 1.0,
      layerNorm: t,
    });
  }

  for (let k = 0; k < thornCount; k++) {
    const t = 0.12 + (k / thornCount) * 0.72;
    const yBase = -2.35 + t * 3.35;
    const center = stemCenterAt(yBase);
    const rBase = stemRadiusAt(yBase);
    const theta = k * 2.15 + 0.4;
    const outDir = new THREE.Vector3(Math.cos(theta), -0.18, Math.sin(theta)).normalize();

    for (let j = 0; j < phrasesPerThorn; j++) {
      const f = (j + 0.5) / phrasesPerThorn;
      tmpPos
        .set(center.x + rBase * Math.cos(theta), yBase, center.z + rBase * Math.sin(theta))
        .addScaledVector(outDir, f * 0.09);
      const norm = new THREE.Vector3(-Math.sin(theta), 0.7, Math.cos(theta)).normalize();
      basisToQuat(outDir, norm, tmpQuat);

      const entry = atlasEntries[Math.floor(rng() * atlasEntries.length)];
      const h = 0.02 + (1 - f) * 0.012;
      const w = Math.min(0.1, h * entry.aspect);
      tmpColor.setHSL(0.41, 0.58, 0.34 + f * 0.16);

      makeScatterPose(yBase, 1.5, 5.0);
      pushInstance({
        sPos: tmpScatPos,
        sQuat: tmpScatQuat,
        bPos: tmpPos,
        bQuat: tmpQuat,
        oPos: tmpPos,
        oQuat: tmpQuat,
        quadW: w,
        quadH: h,
        entry,
        color: tmpColor,
        delay: 0.25 + rng() * 0.35,
        partType: 1.0,
        layerNorm: 0.5,
      });
    }
  }

  // 2. CALYX / RECEPTACLE CUP (320 phrases)
  for (let i = 0; i < CALYX_PHRASES; i++) {
    const t = i / CALYX_PHRASES;
    const y = HEAD_ANCHOR.y - 0.14 + t * 0.26;
    const u = Math.max(0, (y - (HEAD_ANCHOR.y - 0.14)) / 0.26);
    const r = 0.13 + 0.15 * Math.sin(u * Math.PI * 0.68) + (rng() - 0.5) * 0.015;
    const theta = rng() * Math.PI * 2;

    tmpPos.set(HEAD_ANCHOR.x + r * Math.cos(theta), y, HEAD_ANCHOR.z + r * Math.sin(theta));
    const norm = _pNorm.set(Math.cos(theta), 0.25, Math.sin(theta)).normalize();
    const tang = _tmpT.set(-Math.sin(theta), (rng() - 0.5) * 0.4, Math.cos(theta)).normalize();
    basisToQuat(tang, norm, tmpQuat);

    const entry = atlasEntries[Math.floor(rng() * atlasEntries.length)];
    const h = 0.026 + rng() * 0.015;
    const w = Math.min(0.18, h * entry.aspect);
    tmpColor.setHSL(0.4 + (rng() - 0.5) * 0.03, 0.65, 0.26 + rng() * 0.18);

    makeScatterPose(HEAD_ANCHOR.y, 1.2, 5.2);
    pushInstance({
      sPos: tmpScatPos,
      sQuat: tmpScatQuat,
      bPos: tmpPos,
      bQuat: tmpQuat,
      oPos: tmpPos,
      oQuat: tmpQuat,
      quadW: w,
      quadH: h,
      entry,
      color: tmpColor,
      delay: 0.06 + rng() * 0.25,
      partType: 1.0,
      layerNorm: 0.85,
    });
  }

  // 3. 5 SEPALS (450 phrases)
  const pBudA = new THREE.Vector3();
  const pBudB = new THREE.Vector3();
  const pBudC = new THREE.Vector3();
  const pOpenA = new THREE.Vector3();
  const pOpenB = new THREE.Vector3();
  const pOpenC = new THREE.Vector3();

  for (let sIdx = 0; sIdx < SEPAL_COUNT; sIdx++) {
    for (let j = 0; j < PHRASES_PER_SEPAL; j++) {
      const track = j % 3;
      const side = track === 0 ? -0.92 : track === 1 ? 0.92 : (rng() - 0.5) * 0.7;
      const s = 0.02 + (j / PHRASES_PER_SEPAL) * 0.96;

      evalSepalPoint(sIdx, s, side, false, pBudA);
      evalSepalPoint(sIdx, Math.min(1, s + 0.02), side, false, pBudB);
      evalSepalPoint(sIdx, s, Math.min(1, side + 0.1), false, pBudC);
      const budTang = _tmpT.subVectors(pBudB, pBudA).normalize();
      const budSide = _dU.subVectors(pBudC, pBudA).normalize();
      const budNorm = _pNorm.crossVectors(budSide, budTang).normalize();
      basisToQuat(budTang, budNorm, tmpQuat);

      evalSepalPoint(sIdx, s, side, true, pOpenA);
      evalSepalPoint(sIdx, Math.min(1, s + 0.02), side, true, pOpenB);
      evalSepalPoint(sIdx, s, Math.min(1, side + 0.1), true, pOpenC);
      const openTang = _tmpT.subVectors(pOpenB, pOpenA).normalize();
      const openSide = _dU.subVectors(pOpenC, pOpenA).normalize();
      const openNorm = _pNorm.crossVectors(openSide, openTang).normalize();
      basisToQuat(openTang, openNorm, tmpOpenQuat);

      const entry = atlasEntries[Math.floor(rng() * atlasEntries.length)];
      const h = 0.022 + (1.0 - s * 0.45) * 0.015;
      const w = Math.min(0.19, h * entry.aspect);
      const edgeBright = Math.abs(side) > 0.7 ? 0.12 : 0.0;
      tmpColor.setHSL(0.41 + (rng() - 0.5) * 0.025, 0.58, 0.28 + s * 0.14 + edgeBright);

      makeScatterPose(HEAD_ANCHOR.y, 1.5, 5.5);
      pushInstance({
        sPos: tmpScatPos,
        sQuat: tmpScatQuat,
        bPos: pBudA,
        bQuat: tmpQuat,
        oPos: pOpenA,
        oQuat: tmpOpenQuat,
        quadW: w,
        quadH: h,
        entry,
        color: tmpColor,
        delay: 0.18 + s * 0.45,
        partType: 2.0,
        layerNorm: 0.9,
      });
    }
  }

  // 4. 2 VEINED LEAVES (966 phrases)
  const pLeafA = new THREE.Vector3();
  const pLeafB = new THREE.Vector3();
  const pLeafC = new THREE.Vector3();

  for (let lIdx = 0; lIdx < LEAF_COUNT; lIdx++) {
    for (let j = 0; j < PHRASES_PER_LEAF; j++) {
      let s, side, tangentVec;

      if (j < 130) {
        const edgeSide = j < 65 ? 1.0 : -1.0;
        const frac = (j % 65) / 64;
        s = 0.02 + frac * 0.96;
        side = edgeSide;
        evalLeafPoint(lIdx, s, side, pLeafA);
        evalLeafPoint(lIdx, Math.min(1, s + 0.015), side, pLeafB);
        tangentVec = _tmpT.subVectors(pLeafB, pLeafA).normalize();
      } else if (j < 190) {
        const frac = (j - 130) / 59;
        s = 0.02 + frac * 0.96;
        side = (rng() - 0.5) * 0.03;
        evalLeafPoint(lIdx, s, side, pLeafA);
        evalLeafPoint(lIdx, Math.min(1, s + 0.015), side, pLeafB);
        tangentVec = _tmpT.subVectors(pLeafB, pLeafA).normalize();
      } else if (j < 420) {
        const veinIdx = j - 190;
        const stream = veinIdx % 10;
        const inStream = Math.floor(veinIdx / 10) / 22;
        const vSideSign = stream % 2 === 0 ? 1.0 : -1.0;
        const lane = (Math.floor(stream / 2) + 1) / 5.5;

        s = 0.04 + inStream * 0.93;
        side = vSideSign * lane * (0.25 + 0.75 * Math.sin(Math.pow(inStream, 0.7) * Math.PI * 0.9));

        const sNext = Math.min(1, s + 0.025);
        const inNext = Math.min(1, inStream + 0.025);
        const sideNext =
          vSideSign * lane * (0.25 + 0.75 * Math.sin(Math.pow(inNext, 0.7) * Math.PI * 0.9));

        evalLeafPoint(lIdx, s, side, pLeafA);
        evalLeafPoint(lIdx, sNext, sideNext, pLeafB);
        tangentVec = _tmpT.subVectors(pLeafB, pLeafA).normalize();
      } else {
        s = 0.08 + rng() * 0.86;
        side = (rng() * 2 - 1) * 0.92;
        evalLeafPoint(lIdx, s, side, pLeafA);
        evalLeafPoint(lIdx, Math.min(1, s + 0.02), side * 0.96, pLeafB);
        tangentVec = _tmpT.subVectors(pLeafB, pLeafA).normalize();
      }

      evalLeafPoint(lIdx, Math.min(1, s + 0.015), side, pLeafC);
      const dS = _dU.subVectors(pLeafC, pLeafA);
      evalLeafPoint(lIdx, s, Math.min(1, side + 0.05), pLeafC);
      const dSide = _dV.subVectors(pLeafC, pLeafA);
      const leafNorm = _pNorm.crossVectors(dS, dSide).normalize();

      basisToQuat(tangentVec, leafNorm, tmpQuat);

      const entry = atlasEntries[Math.floor(rng() * atlasEntries.length)];
      const h = 0.022 + rng() * 0.013;
      const w = Math.min(0.20, h * entry.aspect);
      const isEdgeOrVein = j < 420;
      tmpColor.setHSL(
        0.41 + (rng() - 0.5) * 0.03,
        isEdgeOrVein ? 0.52 : 0.65,
        isEdgeOrVein ? 0.42 + rng() * 0.20 : 0.22 + rng() * 0.14
      );

      makeScatterPose(lIdx === 0 ? -0.42 : 0.16, 1.5, 5.5);
      pushInstance({
        sPos: tmpScatPos,
        sQuat: tmpScatQuat,
        bPos: pLeafA,
        bQuat: tmpQuat,
        oPos: pLeafA,
        oQuat: tmpQuat,
        quadW: w,
        quadH: h,
        entry,
        color: tmpColor,
        delay: 0.28 + s * 0.52 + lIdx * 0.08,
        partType: 1.0,
        layerNorm: s,
      });
    }
  }

  // 5. 40 SCULPTED ROSE PETALS × 480 = 19,200 PETAL PHRASES (kinematic GPU unfurling)
  const rowsPerPetal = 23;
  const colsPerRow = 15; // 345 woven rows + 90 crisp contour/rim words + 45 inner vein words

  for (let pIdx = 0; pIdx < PETAL_COUNT; pIdx++) {
    const L = pIdx / (PETAL_COUNT - 1);
    const baseAngle = pIdx * GOLDEN_ANGLE;

    for (let j = 0; j < PHRASES_PER_PETAL; j++) {
      let u, v, alongVein, angleJitter, isRim;

      if (j < 345) {
        const row = Math.floor(j / colsPerRow);
        const col = j % colsPerRow;
        v = 0.03 + (row / (rowsPerPetal - 1)) * 0.90 + (rng() - 0.5) * 0.025;
        u = -0.92 + (col / (colsPerRow - 1)) * 1.84 + (rng() - 0.5) * 0.07;
        v = Math.min(0.96, Math.max(0.02, v));
        u = Math.min(0.96, Math.max(-0.96, u));
        alongVein = 0.0;
        angleJitter = (rng() - 0.5) * 0.18;
        isRim = v > 0.86 ? 1.0 : 0.0;
      } else if (j < 435) {
        // 90 crisp perimeter phrases tracing the sculpted petal lip & softly framing side margins
        const rimIdx = j - 345; // 0..89
        if (rimIdx < 54) {
          // Upper lip arch (luminous petal rim)
          const frac = rimIdx / 53;
          u = -0.95 + frac * 1.90;
          v = 0.93 + Math.sin(frac * Math.PI) * 0.06;
          alongVein = 0.0;
          angleJitter = (rng() - 0.5) * 0.06;
          isRim = 1.0;
        } else {
          // Subtle side margin weaves (blended with mid-petal tone to avoid harsh X-ray streaks)
          const sideSign = rimIdx % 2 === 0 ? 1.0 : -1.0;
          const frac = Math.floor((rimIdx - 54) / 2) / 17;
          v = 0.18 + frac * 0.74;
          u = sideSign * (0.91 + rng() * 0.07);
          alongVein = 1.0;
          angleJitter = (rng() - 0.5) * 0.10;
          isRim = v > 0.76 ? 0.55 : 0.15;
        }
      } else {
        // 45 longitudinal inner cup veins
        v = 0.12 + rng() * 0.78;
        u = (rng() * 2 - 1) * 0.84;
        alongVein = 1.0;
        angleJitter = (rng() - 0.5) * 0.25;
        isRim = 0.0;
      }

      const normOffset = (rng() - 0.5) * 0.012;
      const entry = atlasEntries[Math.floor(rng() * atlasEntries.length)];
      const h = (0.030 + rng() * 0.016) * (0.88 + 0.24 * L);
      const maxSpan = 0.14 + 0.20 * L;
      const w = Math.min(maxSpan, h * entry.aspect);

      // Deep velvety crimson throat -> vibrant rose mid-cup -> crisp luminous blush upper rim
      const hue = 0.922 + (rng() - 0.5) * 0.02 + (L * 0.5 + v * 0.5) * 0.018;
      const sat = isRim > 0.7
        ? Math.max(0.32, 0.72 - L * 0.34)
        : Math.max(0.46, 0.92 - Math.pow(v, 1.3) * 0.22 - L * 0.16);
      const baseLight = 0.15 + Math.pow(v, 1.35) * 0.29 + L * 0.16;
      const rimBoost = isRim * (0.14 + 0.10 * L);
      const light = Math.min(0.80, baseLight + rimBoost + (rng() - 0.5) * 0.05);
      tmpColor.setHSL(hue % 1.0, sat, light);

      makeScatterPose(2.1, 1.2, 8.8);
      pushInstance({
        sPos: tmpScatPos,
        sQuat: tmpScatQuat,
        bPos: zeroPos,
        bQuat: idQuat,
        oPos: zeroPos,
        oQuat: idQuat,
        quadW: w,
        quadH: h,
        entry,
        color: tmpColor,
        delay: (1.0 - L) * 0.35 + rng() * 0.65,
        partType: 0.0,
        layerNorm: L,
        pU: u,
        pV: v,
        pIdx,
        pBaseAngle: baseAngle,
        alongVein,
        angleJitter,
        normOffset,
        isRim,
      });
    }
  }

  return {
    count,
    scatterPos,
    scatterRot,
    budPos,
    budRot,
    openPos,
    openRot,
    sizeAttr,
    uvRectAttr,
    colorAttr,
    metaAttr,
    petalDataAttr,
    petalStyleAttr,
  };
}
