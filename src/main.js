import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { buildPhraseAtlas } from './atlas.js';
import { INDIAN_LOVE_PHRASES } from './phrases.js';
import { buildRoseInstances, HEAD_ANCHOR, TOTAL_PHRASES } from './roseGeometry.js';
import { createRoseMaterial } from './shaders.js';
import { evaluateChoreography } from './choreography.js';

const canvas = document.getElementById('rose-canvas');
const counterEl = document.getElementById('phrase-counter');
const popupCardEl = document.getElementById('popup-card');
const popupNativeEl = document.getElementById('popup-native');
const popupLangEl = document.getElementById('popup-lang');
const popupTranslitEl = document.getElementById('popup-translit');
const finalLayerEl = document.getElementById('final-message-layer');
const replayBtnEl = document.getElementById('replay-btn');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setClearColor(0x020103, 1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020103);

const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.08, 60);
camera.position.set(0.35, 2.35, 6.4);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 0.9;
controls.maxDistance = 16.0;
controls.target.set(-0.05, 2.15, -0.05);

// Build high-resolution 117-language glyph atlas
const atlas = buildPhraseAtlas(renderer.capabilities.maxTextureSize);
atlas.texture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());

// Build 22,186 phrase instances forming petals, stem, calyx, sepals & veined leaves
const data = buildRoseInstances(atlas.entries);

const basePlane = new THREE.PlaneGeometry(1, 1);
const geometry = new THREE.InstancedBufferGeometry();
geometry.index = basePlane.index;
geometry.attributes.position = basePlane.attributes.position;
geometry.attributes.uv = basePlane.attributes.uv;
geometry.instanceCount = data.count;

geometry.setAttribute('aScatterPos', new THREE.InstancedBufferAttribute(data.scatterPos, 3));
geometry.setAttribute('aScatterRot', new THREE.InstancedBufferAttribute(data.scatterRot, 4));
geometry.setAttribute('aBudPos', new THREE.InstancedBufferAttribute(data.budPos, 3));
geometry.setAttribute('aBudRot', new THREE.InstancedBufferAttribute(data.budRot, 4));
geometry.setAttribute('aOpenPos', new THREE.InstancedBufferAttribute(data.openPos, 3));
geometry.setAttribute('aOpenRot', new THREE.InstancedBufferAttribute(data.openRot, 4));
geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(data.sizeAttr, 2));
geometry.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(data.uvRectAttr, 4));
geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(data.colorAttr, 3));
geometry.setAttribute('aMeta', new THREE.InstancedBufferAttribute(data.metaAttr, 4));
geometry.setAttribute('aPetalData', new THREE.InstancedBufferAttribute(data.petalDataAttr, 4));
geometry.setAttribute('aPetalStyle', new THREE.InstancedBufferAttribute(data.petalStyleAttr, 4));

const material = createRoseMaterial(
  atlas.texture,
  new THREE.Vector3(HEAD_ANCHOR.x, HEAD_ANCHOR.y, HEAD_ANCHOR.z)
);
const roseMesh = new THREE.Mesh(geometry, material);
roseMesh.frustumCulled = false;
scene.add(roseMesh);

// Subtle bloom post-processing for luminous rose glow
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.18,
  0.38,
  0.76
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

let userControlled = false;
controls.addEventListener('start', () => {
  userControlled = true;
});

let startTime = performance.now();
let lastCountDisplayed = -1;
let lastPopupIndex = -1;
let lastPopupPhase = '';
let lastFinalVisible = false;

function replayAnimation() {
  startTime = performance.now();
  userControlled = false;
  lastPopupIndex = -1;
  lastPopupPhase = '';
  popupCardEl.classList.remove('is-visible', 'is-exiting');
  if (lastFinalVisible) {
    finalLayerEl.classList.remove('is-visible');
    lastFinalVisible = false;
  }
}

replayBtnEl.addEventListener('click', replayAnimation);

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'KeyR') {
    e.preventDefault();
    replayAnimation();
  }
});

canvas.addEventListener('dblclick', replayAnimation);

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
}
window.addEventListener('resize', onResize);

function updateOverlays(state) {
  const currentCount = Math.round(state.weaveProgress * TOTAL_PHRASES);
  if (currentCount !== lastCountDisplayed) {
    counterEl.textContent = currentCount.toLocaleString('en-US');
    lastCountDisplayed = currentCount;
  }

  const idx = state.activePopupIndex;
  if (idx >= 0 && idx < INDIAN_LOVE_PHRASES.length) {
    if (idx !== lastPopupIndex) {
      const item = INDIAN_LOVE_PHRASES[idx];
      popupNativeEl.textContent = item.native;
      popupLangEl.textContent = item.lang;
      popupTranslitEl.textContent = item.translit;
      lastPopupIndex = idx;
    }

    const phase = state.popupLocalProgress > 0.80 ? 'exiting' : 'visible';
    if (phase !== lastPopupPhase) {
      if (phase === 'visible') {
        popupCardEl.classList.remove('is-exiting');
        // Force reflow when switching cards cleanly
        void popupCardEl.offsetWidth;
        popupCardEl.classList.add('is-visible');
      } else {
        popupCardEl.classList.remove('is-visible');
        popupCardEl.classList.add('is-exiting');
      }
      lastPopupPhase = phase;
    }
  } else if (lastPopupPhase !== 'hidden') {
    popupCardEl.classList.remove('is-visible', 'is-exiting');
    lastPopupPhase = 'hidden';
    lastPopupIndex = -1;
  }

  if (state.showFinalMessage !== lastFinalVisible) {
    finalLayerEl.classList.toggle('is-visible', state.showFinalMessage);
    lastFinalVisible = state.showFinalMessage;
  }
}

const desiredPos = new THREE.Vector3();
const desiredTarget = new THREE.Vector3();
let lastNow = performance.now();

function animate(now) {
  requestAnimationFrame(animate);

  const dt = Math.min(0.1, Math.max(0.001, (now - lastNow) * 0.001));
  lastNow = now;

  const elapsed = (now - startTime) * 0.001;
  const state = evaluateChoreography(elapsed, camera.aspect, desiredPos, desiredTarget);

  material.uniforms.uTime.value = elapsed;
  material.uniforms.uBudProgress.value = state.budProgress;
  material.uniforms.uStemProgress.value = state.stemProgress;
  material.uniforms.uBloomProgress.value = state.bloomProgress;
  material.uniforms.uFocusDistance.value = state.focusDist;
  material.uniforms.uFocusRange.value = state.focusRange;
  material.uniforms.uDofStrength.value = state.dofStrength;

  updateOverlays(state);

  if (!userControlled) {
    const blend = 1.0 - Math.exp(-8.5 * dt);
    camera.position.lerp(desiredPos, blend);
    controls.target.lerp(desiredTarget, blend);
    camera.lookAt(controls.target);
  } else {
    controls.update();
    material.uniforms.uDofStrength.value = 0.0;
  }

  composer.render();
}

requestAnimationFrame(animate);
