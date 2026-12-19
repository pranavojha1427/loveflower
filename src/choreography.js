import * as THREE from 'three';

function clamp01(x) {
  return Math.min(1, Math.max(0, x));
}

function smootherstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export const POPUP_START_T = 17.6;
export const POPUP_SLOT_SEC = 1.65;
export const POPUP_COUNT = 9;
export const FINAL_MESSAGE_T = POPUP_START_T + POPUP_COUNT * POPUP_SLOT_SEC + 0.6; // ~33.05s

const KEYFRAMES = [
  { t: 0.0, pos: [0.35, 2.35, 6.4], target: [-0.05, 2.15, -0.05], dof: 0.0, focusDist: 6.4, focusRange: 4.0 },
  { t: 3.6, pos: [0.45, 2.25, 4.9], target: [-0.05, 2.15, -0.05], dof: 0.0, focusDist: 4.9, focusRange: 3.5 },
  { t: 7.2, pos: [-0.35, 0.95, 7.65], target: [0.0, 0.50, -0.02], dof: 0.0, focusDist: 7.65, focusRange: 4.5 },
  { t: 9.6, pos: [-0.60, 3.85, 4.85], target: [-0.04, 2.08, -0.04], dof: 0.08, focusDist: 5.1, focusRange: 3.5 },
  { t: 14.5, pos: [0.45, 4.30, 4.10], target: [-0.04, 2.12, -0.04], dof: 0.22, focusDist: 4.5, focusRange: 2.8 },
  { t: 17.2, pos: [-0.40, 0.35, 3.65], target: [-0.04, 1.72, -0.04], dof: 0.18, focusDist: 3.65, focusRange: 2.6 },
  { t: 19.2, pos: [0.60, 3.25, 2.35], target: [-0.04, 2.18, -0.04], dof: 0.72, focusDist: 2.40, focusRange: 1.4 },
  { t: 25.0, pos: [-0.55, 3.35, 2.25], target: [-0.04, 2.18, -0.04], dof: 0.72, focusDist: 2.35, focusRange: 1.4 },
  { t: 31.8, pos: [0.45, 2.95, 3.20], target: [-0.04, 2.05, -0.04], dof: 0.45, focusDist: 3.25, focusRange: 2.2 },
  { t: 34.0, pos: [0.0, 2.65, 9.20], target: [0.0, -0.15, -0.02], dof: 0.0, focusDist: 9.20, focusRange: 5.5 },
];

const _posA = new THREE.Vector3();
const _posB = new THREE.Vector3();
const _tgtA = new THREE.Vector3();
const _tgtB = new THREE.Vector3();

/**
 * Evaluates animation phase uniforms, overlay state, and scripted camera pose at `t` seconds.
 */
export function evaluateChoreography(t, aspect, outCamPos, outCamTarget) {
  const budProgress = smootherstep(0.0, 3.8, t);
  const stemProgress = smootherstep(3.1, 7.2, t);
  const bloomProgress = smootherstep(7.4, 14.8, t);

  // Smooth phrase counter matching bud + stem weaving (0 -> 22,186)
  const weaveProgress = clamp01(0.84 * budProgress + 0.16 * stemProgress);

  // Indian phrase pop-up index (-1 if outside pop-up window)
  let activePopupIndex = -1;
  let popupLocalProgress = 0;
  if (t >= POPUP_START_T && t < POPUP_START_T + POPUP_COUNT * POPUP_SLOT_SEC) {
    const dtPop = t - POPUP_START_T;
    activePopupIndex = Math.min(POPUP_COUNT - 1, Math.floor(dtPop / POPUP_SLOT_SEC));
    popupLocalProgress = (dtPop - activePopupIndex * POPUP_SLOT_SEC) / POPUP_SLOT_SEC;
  }

  const showFinalMessage = t >= FINAL_MESSAGE_T;

  const aspectPad = aspect < 1.2 ? Math.min(1.9, 1.22 / Math.max(0.48, aspect)) : 1.0;

  let dofStrength = 0.0;
  let focusDist = 9.1;
  let focusRange = 5.0;

  const last = KEYFRAMES[KEYFRAMES.length - 1];
  if (t >= last.t) {
    const orbitT = t - last.t;
    const angle = orbitT * 0.16;
    const radius = last.pos[2] * aspectPad;
    const yOsc = Math.sin(orbitT * 0.20) * 0.30;
    outCamPos.set(
      last.target[0] + Math.sin(angle) * radius,
      last.pos[1] + yOsc,
      last.target[2] + Math.cos(angle) * radius
    );
    outCamTarget.set(last.target[0], last.target[1], last.target[2]);
    focusDist = radius;
    return {
      budProgress,
      stemProgress,
      bloomProgress,
      weaveProgress,
      activePopupIndex,
      popupLocalProgress,
      showFinalMessage,
      dofStrength,
      focusDist,
      focusRange,
    };
  }

  let seg = 0;
  while (seg < KEYFRAMES.length - 2 && t >= KEYFRAMES[seg + 1].t) {
    seg++;
  }
  const a = KEYFRAMES[seg];
  const b = KEYFRAMES[seg + 1];
  const u = smootherstep(a.t, b.t, t);

  _posA.set(a.pos[0], a.pos[1], a.pos[2]);
  _posB.set(b.pos[0], b.pos[1], b.pos[2]);
  _tgtA.set(a.target[0], a.target[1], a.target[2]);
  _tgtB.set(b.target[0], b.target[1], b.target[2]);

  outCamPos.lerpVectors(_posA, _posB, u);
  outCamTarget.lerpVectors(_tgtA, _tgtB, u);

  if (aspectPad > 1.001) {
    outCamPos.sub(outCamTarget).multiplyScalar(aspectPad).add(outCamTarget);
  }

  dofStrength = THREE.MathUtils.lerp(a.dof, b.dof, u);
  focusDist = THREE.MathUtils.lerp(a.focusDist, b.focusDist, u) * aspectPad;
  focusRange = THREE.MathUtils.lerp(a.focusRange, b.focusRange, u);

  return {
    budProgress,
    stemProgress,
    bloomProgress,
    weaveProgress,
    activePopupIndex,
    popupLocalProgress,
    showFinalMessage,
    dofStrength,
    focusDist,
    focusRange,
  };
}
