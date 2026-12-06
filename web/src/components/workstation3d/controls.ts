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
const LIGHT_KEY_SIDE_COLOR = 0xc6c3ba;

const BUTTON_SELECTOR = [
  '.topbar button',
  '.deck-edit-controls [role="tab"]',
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
  '.fx-encoder-screen *',
  '.task-console button',
  '.tools-menu button',
  '.workstation-resize',
  '.column-divider',
  '.rack-item',
  '.candidate-row',
  '.stage-drop-hero',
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
  if (element.matches('.te-btn-accent')) return dark ? 0x8b9096 : 0xcc4414;
  if (element.matches('.te-btn-dark, .mod-key.on, .clip-pill.active, [aria-selected="true"], .seg-btn.active, .tab-btn.active')) {
    return dark ? 0x16181c : 0x24262b;
  }
  return dark ? 0x353940 : LIGHT_KEY_SIDE_COLOR;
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

  const modifierFader = new THREE.Group();
  const modifierCap = new THREE.Group();
  const grooveMaterial = new THREE.MeshStandardMaterial({ color: 0x16191b, roughness: 0.72 });
  const modifierRail = new THREE.Mesh(faderGeometry, grooveMaterial);
  const modifierDarkMaterial = new THREE.MeshStandardMaterial({ color: 0x363b40, roughness: 0.55 });
  const modifierLightSide = buttonSideMaterial.clone();
  modifierLightSide.color.set(LIGHT_KEY_SIDE_COLOR);
  const modifierBody = new THREE.Mesh(faderGeometry, modifierDarkMaterial);
  modifierBody.scale.set(26, 22, 7.5);
  modifierBody.position.z = 3;
  modifierBody.castShadow = true;
  const modifierLightBody = new THREE.Mesh(unitCapGeometry, [materials.face, modifierLightSide]);
  modifierLightBody.scale.copy(modifierBody.scale);
  modifierLightBody.position.z = -0.75;
  modifierLightBody.castShadow = true;
  const modifierMarker = new THREE.Mesh(faderGeometry, materials.orange);
  modifierMarker.scale.set(2, 13, 0.7);
  modifierMarker.position.z = 6.8;
  const modifierGrips = new THREE.Group();
  for (const offset of [-8, -4, 4, 8]) {
    const ridge = new THREE.Mesh(faderGeometry, grooveMaterial);
    ridge.scale.set(1.1, 15, 0.7);
    ridge.position.set(offset, 0, 6.8);
    modifierGrips.add(ridge);
  }
  modifierCap.add(modifierBody, modifierLightBody, modifierMarker, modifierGrips);
  modifierFader.add(modifierRail, modifierCap);
  modifierFader.visible = false;
  group.add(modifierFader);
  let modeledFader: HTMLElement | null = null;

  const bezelMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b1d20,
    roughness: 0.62,
    metalness: 0.18,
  });
  const bezels = Array.from({ length: 4 }, () => {
    const frame = new THREE.Group();
    const bars = Array.from({ length: 4 }, () => new THREE.Mesh(bezelBarGeometry, bezelMaterial));
    frame.add(...bars);
    frame.visible = false;
    group.add(frame);
    return { frame, bars, element: null as HTMLElement | null };
  });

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
      cameraLocal: THREE.Vector3,
    ) {
      const nextSolids = new Set<HTMLElement>();
      const nextButtons = new Set<HTMLElement>();
      const pendingButtonOffsets: Array<{ element: HTMLElement; x: string; y: string }> = [];
      let pendingFaderCapOffset: { element: HTMLElement; x: string; y: string } | null = null;
      const pendingDisplayAttrs: Array<{ bezel: (typeof bezels)[number]; nextDisplay: HTMLElement | null }> = [];

      // --- Phase 1: DOM reads & Three.js geometry updates (no DOM writes) ---
      const menu = shell.querySelector<HTMLElement>('.fx-encoder-menu:not([hidden])');
      const menuLocation = menu ? facePosition(menu, shell) : null;
      const menuWidth = menu ? menu.offsetWidth : 0;
      const menuHeight = menu ? menu.offsetHeight : 0;
      const coveredByMenu = ({ x, y }: { x: number; y: number }, w: number, h: number) =>
        menu && menuLocation && x < menuLocation.x + menuWidth && x + w > menuLocation.x &&
        y < menuLocation.y + menuHeight && y + h > menuLocation.y;

      const knobElements = Array.from(shell.querySelectorAll<HTMLElement>('.hardware-knob .knob-grip'));
      let poolIndex = 0;
      for (const element of knobElements) {
        if (poolIndex >= knobPool.length) break;
        const w = element.offsetWidth;
        const h = element.offsetHeight;
        if (!w || !h) continue;
        const loc = facePosition(element, shell);
        if (!isInsideClip(element, shell, loc, w, h) || coveredByMenu(loc, w, h)) continue;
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

      const faderElement = shell.querySelector<HTMLElement>('.fx-modifier-fader');
      const track = faderElement?.querySelector<HTMLElement>('.fx-fader-track');
      const cap = track?.querySelector<HTMLElement>('.fx-fader-cap');
      const cz = Math.max(200, cameraLocal.z);
      modifierFader.visible = false;
      if (faderElement && track && cap && track.offsetWidth > 0) {
        const bounds = facePosition(faderElement, shell);
        const w = faderElement.offsetWidth;
        const h = faderElement.offsetHeight;
        if (isInsideClip(faderElement, shell, bounds, w, h) && !coveredByMenu(bounds, w, h)) {
          const loc = facePosition(track, shell);
          const trackW = track.offsetWidth;
          const trackH = track.offsetHeight;
          modifierFader.visible = true;
          modifierBody.visible = dark;
          modifierLightBody.visible = !dark;
          modifierMarker.visible = dark;
          modifierGrips.visible = dark;
          modifierFader.position.set(loc.x - shellWidth / 2, shellHeight / 2 - loc.y - trackH / 2, 0);
          modifierRail.position.set(trackW / 2, 0, 0);
          modifierRail.scale.set(trackW + 4, trackH, 1.2);
          modifierCap.position.x = cap.offsetLeft + cap.offsetWidth / 2;
          if (!dark) {
            const depth = modifierLightBody.position.z + modifierLightBody.scale.z;
            const ratio = depth / Math.max(100, cz - depth);
            const x = modifierFader.position.x + modifierCap.position.x;
            pendingFaderCapOffset = {
              element: cap,
              x: `${(ratio * (x - cameraLocal.x)).toFixed(2)}px`,
              y: `${(-ratio * (modifierFader.position.y - cameraLocal.y)).toFixed(2)}px`,
            };
          }
        }
      }
      const nextFader = modifierFader.visible ? faderElement : null;

      const candidates = shell.querySelectorAll<HTMLElement>(BUTTON_SELECTOR);
      let btnCount = 0;
      for (const element of candidates) {
        if (btnCount >= BUTTON_POOL_SIZE) break;
        if (element.matches(BUTTON_EXCLUDE)) continue;
        if (element.closest('.modal-backdrop, .batch-menu, .project-menu, [hidden]')) continue;
        const w = element.offsetWidth;
        const h = element.offsetHeight;
        if (w < 14 || h < 14) continue;
        const loc = facePosition(element, shell);
        if (!isInsideClip(element, shell, loc, w, h) || coveredByMenu(loc, w, h)) continue;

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
          pendingButtonOffsets.push({ element, x: nextX, y: nextY });
          buttonOffsets.set(element, { x: nextX, y: nextY });
        }
        nextButtons.add(element);
      }
      buttonCaps.count = btnCount;
      buttonCaps.instanceMatrix.needsUpdate = true;
      if (buttonCaps.instanceColor) buttonCaps.instanceColor.needsUpdate = true;

      const displays = shell.querySelectorAll<HTMLElement>('.screen-bezel, .fx-encoder-readout');
      bezelMaterial.color.set(dark ? 0x1b1e23 : 0x232529);
      bezelMaterial.roughness = dark ? 0.38 : 0.62;
      for (const [index, bezel] of bezels.entries()) {
        const display = displays[index];
        const w = display?.offsetWidth ?? 0;
        const h = display?.offsetHeight ?? 0;
        const loc = display ? facePosition(display, shell) : { x: 0, y: 0 };
        const show = display && w > 8 && h > 8 && isInsideClip(display, shell, loc, w, h) && !coveredByMenu(loc, w, h);
        const nextDisplay = show ? display : null;
        if (bezel.element !== nextDisplay) {
          pendingDisplayAttrs.push({ bezel, nextDisplay });
        }
        bezel.frame.visible = Boolean(show);
        if (!show) continue;
        const monitor = display.classList.contains('screen-bezel');
        const rim = monitor ? 4.5 : 1.4;
        const depth = monitor ? 3.8 : 0.8;
        bezel.frame.position.set(loc.x + w / 2 - shellWidth / 2, shellHeight / 2 - loc.y - h / 2, monitor ? depth / 2 - 0.6 : 0);
        const [top, bottom, left, right] = bezel.bars;
        top.scale.set(w, rim, depth);
        top.position.set(0, (h - rim) / 2, 0);
        bottom.scale.set(w, rim, depth);
        bottom.position.set(0, -(h - rim) / 2, 0);
        left.scale.set(rim, h - rim * 2, depth);
        left.position.set(-(w - rim) / 2, 0, 0);
        right.scale.set(rim, h - rim * 2, depth);
        right.position.set((w - rim) / 2, 0, 0);
      }

      // --- Phase 2: Batched DOM writes (no layout reads) ---
      if (pendingFaderCapOffset) {
        pendingFaderCapOffset.element.style.setProperty('--k3d-x', pendingFaderCapOffset.x);
        pendingFaderCapOffset.element.style.setProperty('--k3d-y', pendingFaderCapOffset.y);
      }
      if (modeledFader !== nextFader) {
        modeledFader?.removeAttribute('data-3d-fader');
        nextFader?.setAttribute('data-3d-fader', '');
        modeledFader = nextFader;
      }
      for (const { element, x, y } of pendingButtonOffsets) {
        element.style.setProperty('--k3d-x', x);
        element.style.setProperty('--k3d-y', y);
      }
      for (const { bezel, nextDisplay } of pendingDisplayAttrs) {
        bezel.element?.removeAttribute('data-3d-display');
        nextDisplay?.setAttribute('data-3d-display', '');
        bezel.element = nextDisplay;
      }
      syncSolidAttrs(nextSolids);
      syncButtonAttrs(nextButtons);
    },
    dispose() {
      syncSolidAttrs(new Set());
      syncButtonAttrs(new Set());
      modeledFader?.removeAttribute('data-3d-fader');
      for (const bezel of bezels) bezel.element?.removeAttribute('data-3d-display');
      buttonSideMaterial.dispose();
      modifierDarkMaterial.dispose();
      modifierLightSide.dispose();
      grooveMaterial.dispose();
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
