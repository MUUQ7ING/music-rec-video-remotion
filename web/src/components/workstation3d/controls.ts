import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { facePosition } from './coordinates';
import type { WorkstationMaterials } from './materials';

const faderTargets = [
  ['in', '[data-testid="scrubber-handle-in"]'],
  ['out', '[data-testid="scrubber-handle-out"]'],
] as const;

const KNOB_POOL_SIZE = 8;
const BUTTON_POOL_SIZE = 112;

const BUTTON_SELECTOR = [
  '.topbar button',
  '.deck-bar button',
  '.deck-bar [role="tab"]',
  '.rack-header button',
  '.rack-footer button',
  '.rack-filter button',
  '.monitor-col button',
  '.sequence-monitor button',
  '.full-inspector button',
  '.lyrics-col button',
  '.reason-col button',
  '.stage-layout button',
  '.source-panels button',
  '.intro-grid button',
  '.te-switch',
].join(', ');

const BUTTON_EXCLUDE = [
  '[data-testid="exit-fullscreen-btn"]',
  '.workstation-resize',
  '.column-divider',
  '.rack-item',
  '.candidate-row',
  '.te-btn-ghost',
  '.fullscreen-controls button',
].join(', ');

function createKnobLatheGeometry() {
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.5, 0.0),
    new THREE.Vector2(0.5, 0.22),
    new THREE.Vector2(0.45, 0.28),
    new THREE.Vector2(0.45, 0.88),
    new THREE.Vector2(0.41, 0.98),
    new THREE.Vector2(0.32, 1.0),
    new THREE.Vector2(0.18, 0.94),
    new THREE.Vector2(0.0, 0.92),
  ];
  const geo = new THREE.LatheGeometry(points, 36);
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createUnitKeycapGeometry() {
  const r = 0.14;
  const h = 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-h + r, -h);
  shape.lineTo(h - r, -h);
  shape.quadraticCurveTo(h, -h, h, -h + r);
  shape.lineTo(h, h - r);
  shape.quadraticCurveTo(h, h, h - r, h);
  shape.lineTo(-h + r, h);
  shape.quadraticCurveTo(-h, h, -h, h - r);
  shape.lineTo(-h, -h + r);
  shape.quadraticCurveTo(-h, -h, -h + r, -h);
  return new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 6,
  });
}

function isInsideClip(element: HTMLElement, shell: HTMLElement, location: { x: number; y: number }, w: number, h: number) {
  const clip = element.closest<HTMLElement>('.full-edit, .song-inspector, .side-stack, .deck, .lyrics-list, .rack-list');
  if (!clip) return true;
  const clipPos = facePosition(clip, shell);
  return (
    location.x >= clipPos.x - 2 &&
    location.y >= clipPos.y - 2 &&
    location.x + w <= clipPos.x + clip.clientWidth + 2 &&
    location.y + h <= clipPos.y + clip.clientHeight + 2
  );
}

function pointerToneColor(tone: string | null, dark: boolean) {
  switch (tone) {
    case 'orange':
      return dark ? 0xff6229 : 0xf4561c;
    case 'blue':
      return dark ? 0x4594e6 : 0x2573c2;
    case 'green':
      return dark ? 0x3bb57e : 0x239460;
    default:
      return dark ? 0x26292e : 0x1e2024;
  }
}

function resolveButtonSideColor(element: HTMLElement, dark: boolean) {
  if (element.matches('.te-btn-accent')) return dark ? 0xd94b18 : 0xcc4414;
  if (element.matches('.te-btn-dark, .mod-key.on, .clip-pill.active, [aria-selected="true"], .seg-btn.active, .tab-btn.active')) {
    return dark ? 0x16181c : 0x24262b;
  }
  return dark ? 0x353940 : 0xc6c3ba;
}

export function createFrontControls(shell: HTMLElement, materials: WorkstationMaterials) {
  const group = new THREE.Group();
  const activeSolids = new Set<HTMLElement>();
  const activeButtons = new Set<HTMLElement>();
  const buttonOffsets = new WeakMap<HTMLElement, { x: string; y: string }>();

  const unitCapGeometry = createUnitKeycapGeometry();
  const knobGeometry = createKnobLatheGeometry();
  const pointerGeometry = new THREE.BoxGeometry(2.6, 1, 1.3);
  const faderGeometry = new RoundedBoxGeometry(1, 1, 1, 2, 0.16);
  const faderRidgeGeometry = new THREE.BoxGeometry(1, 1, 1);
  const bezelBarGeometry = new THREE.BoxGeometry(1, 1, 1);

  const buttonSideMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.64,
    metalness: 0.06,
  });
  const buttonCaps = new THREE.InstancedMesh(
    unitCapGeometry,
    [materials.face, buttonSideMaterial],
    BUTTON_POOL_SIZE,
  );
  buttonCaps.castShadow = true;
  buttonCaps.count = 0;
  group.add(buttonCaps);

  const knobPool = Array.from({ length: KNOB_POOL_SIZE }, () => {
    const knobGroup = new THREE.Group();
    const cap = new THREE.Mesh(
      knobGeometry,
      new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.05 }),
    );
    cap.castShadow = true;
    const pointer = new THREE.Mesh(
      pointerGeometry,
      new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.04 }),
    );
    knobGroup.add(cap, pointer);
    knobGroup.visible = false;
    group.add(knobGroup);
    return { group: knobGroup, cap, pointer };
  });

  const faders = faderTargets.map(([name, selector]) => {
    const faderGroup = new THREE.Group();
    const body = new THREE.Mesh(
      faderGeometry,
      new THREE.MeshStandardMaterial({ roughness: 0.56, metalness: 0.06 }),
    );
    body.castShadow = true;
    const ridge = new THREE.Mesh(faderRidgeGeometry, materials.orange);
    faderGroup.add(body, ridge);
    faderGroup.visible = false;
    group.add(faderGroup);
    return { name, selector, group: faderGroup, body, ridge };
  });

  const bezelGroup = new THREE.Group();
  const bezelMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b1d20,
    roughness: 0.62,
    metalness: 0.18,
  });
  const bezelTop = new THREE.Mesh(bezelBarGeometry, bezelMaterial);
  const bezelBottom = new THREE.Mesh(bezelBarGeometry, bezelMaterial);
  const bezelLeft = new THREE.Mesh(bezelBarGeometry, bezelMaterial);
  const bezelRight = new THREE.Mesh(bezelBarGeometry, bezelMaterial);
  bezelGroup.add(bezelTop, bezelBottom, bezelLeft, bezelRight);
  bezelGroup.visible = false;
  group.add(bezelGroup);

  const btnMatrix = new THREE.Matrix4();
  const btnColor = new THREE.Color();
  const btnPos = new THREE.Vector3();
  const btnScale = new THREE.Vector3();
  const identityQuat = new THREE.Quaternion();

  function syncSolidAttrs(next: Set<HTMLElement>) {
    for (const el of activeSolids) {
      if (!next.has(el)) {
        el.removeAttribute('data-3d-solid');
        el.removeAttribute('data-3d-keycap');
        activeSolids.delete(el);
      }
    }
    for (const el of next) {
      if (!activeSolids.has(el)) {
        el.setAttribute('data-3d-solid', '');
        el.setAttribute('data-3d-keycap', '');
        activeSolids.add(el);
      }
    }
  }

  function syncButtonAttrs(next: Set<HTMLElement>) {
    for (const el of activeButtons) {
      if (!next.has(el)) {
        el.removeAttribute('data-3d-btn');
        el.removeAttribute('data-3d-keycap');
        el.style.removeProperty('--k3d-x');
        el.style.removeProperty('--k3d-y');
        buttonOffsets.delete(el);
        activeButtons.delete(el);
      }
    }
    for (const el of next) {
      if (!activeButtons.has(el)) {
        el.setAttribute('data-3d-btn', '');
        el.setAttribute('data-3d-keycap', '');
        activeButtons.add(el);
      }
    }
  }

  return {
    group,
    update(
      shellWidth: number,
      shellHeight: number,
      dark: boolean,
      visible: boolean,
      cameraLocal: THREE.Vector3,
    ) {
      group.visible = visible;
      const nextSolids = new Set<HTMLElement>();
      const nextButtons = new Set<HTMLElement>();
      if (!visible) {
        buttonCaps.count = 0;
        syncSolidAttrs(nextSolids);
        syncButtonAttrs(nextButtons);
        return;
      }

      const knobElements = Array.from(shell.querySelectorAll<HTMLElement>('.hardware-knob .knob-grip'));
      let poolIndex = 0;
      for (const element of knobElements) {
        if (poolIndex >= knobPool.length) break;
        const w = element.offsetWidth;
        const h = element.offsetHeight;
        if (!w || !h) continue;
        const loc = facePosition(element, shell);
        if (!isInsideClip(element, shell, loc, w, h)) continue;
        const slot = knobPool[poolIndex++];
        slot.group.visible = true;
        nextSolids.add(element);
        const tone = element.closest<HTMLElement>('.hardware-knob')?.getAttribute('data-tone') ?? null;
        const thickness = Math.max(9.5, Math.min(14, w * 0.34));
        slot.group.position.set(loc.x + w / 2 - shellWidth / 2, shellHeight / 2 - loc.y - h / 2, 0);
        slot.cap.scale.set(w, h, thickness);
        slot.cap.position.z = -0.5;
        slot.cap.material.color.set(dark ? 0xdce1e8 : 0xf0f3f7);
        slot.pointer.material.color.set(pointerToneColor(tone, dark));
        slot.pointer.scale.set(1, h * 0.27, 1);
        const angle = Number.parseFloat(element.parentElement?.style.getPropertyValue('--angle') || '0');
        const radians = THREE.MathUtils.degToRad(angle || 0);
        slot.pointer.rotation.z = -radians;
        slot.pointer.position.set(
          Math.sin(radians) * h * 0.23,
          Math.cos(radians) * h * 0.23,
          thickness - 0.75,
        );
      }
      for (let i = poolIndex; i < knobPool.length; i++) {
        knobPool[i].group.visible = false;
      }

      for (const fader of faders) {
        const element = shell.querySelector<HTMLElement>(fader.selector);
        const w = element?.offsetWidth ?? 0;
        const h = element?.offsetHeight ?? 0;
        const loc = element ? facePosition(element, shell) : { x: 0, y: 0 };
        const show = Boolean(element && w && h && isInsideClip(element, shell, loc, w, h));
        fader.group.visible = show;
        if (!element || !show) continue;
        nextSolids.add(element);
        const thickness = 8.5;
        fader.group.position.set(loc.x + w / 2 - shellWidth / 2, shellHeight / 2 - loc.y - h / 2, 0);
        fader.body.scale.set(Math.max(w, 11), Math.max(h, 22), thickness);
        fader.body.position.z = thickness / 2 - 0.8;
        fader.body.material.color.set(dark ? 0x2d3036 : 0xe4e2da);
        fader.ridge.scale.set(2.2, Math.max(h, 22) * 0.56, 1.4);
        fader.ridge.position.z = thickness - 0.65;
      }

      const candidates = shell.querySelectorAll<HTMLElement>(BUTTON_SELECTOR);
      let btnCount = 0;
      const cz = Math.max(200, cameraLocal.z);
      for (const element of candidates) {
        if (btnCount >= BUTTON_POOL_SIZE) break;
        if (element.matches(BUTTON_EXCLUDE)) continue;
        if (element.closest('.modal-backdrop, .batch-menu, .project-menu, [hidden]')) continue;
        const w = element.offsetWidth;
        const h = element.offsetHeight;
        if (w < 14 || h < 14) continue;
        const loc = facePosition(element, shell);
        if (!isInsideClip(element, shell, loc, w, h)) continue;

        const pressed = element.matches(':active, .mod-key.on, [aria-pressed="true"]');
        const thickness = pressed ? 2.4 : 5.4;
        const bx = loc.x + w / 2 - shellWidth / 2;
        const by = shellHeight / 2 - loc.y - h / 2;

        btnPos.set(bx, by, -0.4);
        btnScale.set(w, h, thickness);
        btnMatrix.compose(btnPos, identityQuat, btnScale);
        buttonCaps.setMatrixAt(btnCount, btnMatrix);
        btnColor.set(resolveButtonSideColor(element, dark));
        buttonCaps.setColorAt(btnCount, btnColor);
        btnCount++;

        const ratio = (thickness - 0.4) / Math.max(100, cz - thickness);
        const nextX = `${(ratio * (bx - cameraLocal.x)).toFixed(2)}px`;
        const nextY = `${(-ratio * (by - cameraLocal.y)).toFixed(2)}px`;
        const prev = buttonOffsets.get(element);
        if (!prev || prev.x !== nextX || prev.y !== nextY) {
          element.style.setProperty('--k3d-x', nextX);
          element.style.setProperty('--k3d-y', nextY);
          buttonOffsets.set(element, { x: nextX, y: nextY });
        }
        nextButtons.add(element);
      }
      buttonCaps.count = btnCount;
      buttonCaps.instanceMatrix.needsUpdate = true;
      if (buttonCaps.instanceColor) buttonCaps.instanceColor.needsUpdate = true;

      const bezelEl = shell.querySelector<HTMLElement>('.screen-bezel');
      const bw = bezelEl?.offsetWidth ?? 0;
      const bh = bezelEl?.offsetHeight ?? 0;
      if (bezelEl && bw > 40 && bh > 40) {
        const loc = facePosition(bezelEl, shell);
        const show = isInsideClip(bezelEl, shell, loc, bw, bh);
        bezelGroup.visible = show;
        if (show) {
          const rim = 4.5;
          const depth = 3.8;
          const cx = loc.x + bw / 2 - shellWidth / 2;
          const cy = shellHeight / 2 - loc.y - bh / 2;
          bezelMaterial.color.set(dark ? 0x101114 : 0x232529);
          bezelGroup.position.set(cx, cy, depth / 2 - 0.6);
          bezelTop.scale.set(bw, rim, depth);
          bezelTop.position.set(0, bh / 2 - rim / 2, 0);
          bezelBottom.scale.set(bw, rim, depth);
          bezelBottom.position.set(0, -bh / 2 + rim / 2, 0);
          bezelLeft.scale.set(rim, bh - rim * 2, depth);
          bezelLeft.position.set(-bw / 2 + rim / 2, 0, 0);
          bezelRight.scale.set(rim, bh - rim * 2, depth);
          bezelRight.position.set(bw / 2 - rim / 2, 0, 0);
        }
      } else {
        bezelGroup.visible = false;
      }

      syncSolidAttrs(nextSolids);
      syncButtonAttrs(nextButtons);
    },
    dispose() {
      syncSolidAttrs(new Set());
      syncButtonAttrs(new Set());
      buttonSideMaterial.dispose();
      for (const slot of knobPool) {
        slot.cap.material.dispose();
        slot.pointer.material.dispose();
      }
      for (const fader of faders) {
        fader.body.material.dispose();
      }
      bezelMaterial.dispose();
      for (const geo of [
        unitCapGeometry, knobGeometry, pointerGeometry,
        faderGeometry, faderRidgeGeometry, bezelBarGeometry,
      ]) {
        geo.dispose();
      }
    },
  };
}
