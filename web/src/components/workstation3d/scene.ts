import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { facePosition, layoutPosition, workstationProjections } from './coordinates';

export type WorkstationPose = { yaw: number; pitch: number; zoom: number; x: number; y: number };
export const initialPose: WorkstationPose = { yaw: -16, pitch: 12, zoom: 1, x: 0, y: 0 };

const depth = 39;
const keyTargets = [
  ['play', '[data-testid="transport-play"]'],
  ['loop', '[data-testid="transport-loop"]'],
  ['dial', '.fx-encoder .knob-grip'],
] as const;

function outline(width: number, height: number) {
  const x = width / 2;
  const y = height / 2;
  const r = 17;
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
}

function legendTextures() {
  const textures = new Map<string, THREE.CanvasTexture>();
  for (const name of ['play', 'pause', 'loop', 'loop-on']) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 64;
    const ctx = tile.getContext('2d');
    if (!ctx) continue;
    ctx.translate(32, 32);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = name === 'loop-on' ? '#ff8339' : '#292d35';
    const path = name === 'play' ? 'M -10 -15 L 16 0 L -10 15 Z'
      : name === 'pause' ? 'M -7 -13 L -7 13 M 7 -13 L 7 13'
      : 'M -15 -5 L -15 -10 L 14 -10 M 8 -16 L 14 -10 L 8 -4 M 15 5 L 15 10 L -14 10 M -8 4 L -14 10 L -8 16';
    ctx.stroke(new Path2D(path));
    const texture = new THREE.CanvasTexture(tile);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.set(name, texture);
  }
  return textures;
}

function updateProjection(shell: HTMLElement, camera: THREE.PerspectiveCamera, body: THREE.Group, width: number, height: number) {
  const origin = layoutPosition(shell);
  const viewport = new THREE.Matrix4().set(
    width / 2, 0, 0, width / 2,
    0, -height / 2, 0, height / 2,
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
  const face = new THREE.Matrix4().set(
    1, 0, 0, -shell.offsetWidth / 2,
    0, -1, 0, shell.offsetHeight / 2,
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
  const matrix = viewport.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
    .multiply(body.matrixWorld).multiply(face);
  const m = matrix.elements;
  const factor = m[15];
  workstationProjections.set(shell, (x, y) => {
    const a = m[0] - x * m[3];
    const b = m[4] - x * m[7];
    const c = m[1] - y * m[3];
    const d = m[5] - y * m[7];
    const tx = x * m[15] - m[12];
    const ty = y * m[15] - m[13];
    const determinant = a * d - b * c;
    return { x: (tx * d - b * ty) / determinant, y: (a * ty - tx * c) / determinant };
  });
  const transform = new THREE.Matrix4().makeTranslation(-origin.x, -origin.y, 0).multiply(matrix);
  shell.style.setProperty('--workstation-projection', `matrix3d(${transform.elements.map(value => value / factor).join(',')})`);
}

export function createWorkstationScene(canvas: HTMLCanvasElement, shell: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 6000);
  const body = new THREE.Group();
  scene.add(body, new THREE.HemisphereLight(0xffffff, 0x777d8a, 2.2));
  const key = new THREE.DirectionalLight(0xfff9ef, 2.5);
  key.position.set(-530, 660, 1070);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -1250, right: 1250, top: 1250, bottom: -1250, near: 1, far: 3300 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 1.8;
  scene.add(key);
  const floorGeometry = new THREE.PlaneGeometry(1, 1);
  const floorMaterial = new THREE.ShadowMaterial({ opacity: 0.21 });
  const floor = new THREE.Mesh(floorGeometry, floorMaterial);
  floor.position.z = -depth - 12;
  floor.receiveShadow = true;
  body.add(floor);

  const faceMaterial = new THREE.MeshBasicMaterial({ colorWrite: false });
  const sideMaterial = new THREE.MeshStandardMaterial({ roughness: 0.61, metalness: 0.19 });
  const trimMaterial = new THREE.MeshStandardMaterial({ roughness: 0.67, metalness: 0.22 });
  const bodyMesh = new THREE.Mesh(new THREE.BufferGeometry(), [faceMaterial, sideMaterial]);
  const trimMesh = new THREE.Mesh(new THREE.BufferGeometry(), [trimMaterial, trimMaterial]);
  bodyMesh.castShadow = true;
  trimMesh.position.z = -depth + 1;
  body.add(bodyMesh, trimMesh);

  const keyGeometry = new RoundedBoxGeometry(1, 1, 1, 3, 0.13);
  const dialGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
  dialGeometry.rotateX(Math.PI / 2);
  const legendGeometry = new THREE.PlaneGeometry(1, 1);
  const pointerGeometry = new THREE.BoxGeometry(1.8, 1, 0.6);
  const pointerMaterial = new THREE.MeshBasicMaterial({ color: 0xa8572a });
  const textures = legendTextures();
  const keys = keyTargets.map(([name, selector]) => {
    const group = new THREE.Group();
    const cap = new THREE.Mesh(name === 'dial' ? dialGeometry : keyGeometry, new THREE.MeshStandardMaterial({ roughness: 0.62 }));
    const legend = new THREE.Mesh(legendGeometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    const pointer = new THREE.Mesh(pointerGeometry, pointerMaterial);
    legend.visible = name !== 'dial';
    pointer.visible = name === 'dial';
    group.add(cap, legend, pointer);
    body.add(group);
    return { name, selector, group, cap, legend, pointer, element: null as HTMLElement | null };
  });

  let lastWidth = 0;
  let lastHeight = 0;
  let lastViewportWidth = 0;
  let lastViewportHeight = 0;
  let lastPixelRatio = 0;

  function updateKeys(dark: boolean) {
    for (const item of keys) {
      const element = shell.querySelector<HTMLElement>(item.selector);
      if (item.element !== element) {
        item.element?.removeAttribute('data-3d-keycap');
        item.element = element;
      }
      const w = element?.offsetWidth ?? 0;
      const h = element?.offsetHeight ?? 0;
      const clip = element?.closest<HTMLElement>('.full-edit, .song-inspector, .side-stack');
      const location = element ? facePosition(element, shell) : { x: 0, y: 0 };
      const clipPosition = clip ? facePosition(clip, shell) : null;
      const insideClip = !clip || !clipPosition ||
        (location.x >= clipPosition.x - 1 && location.y >= clipPosition.y - 1 &&
         location.x + w <= clipPosition.x + clip.clientWidth + 1 &&
         location.y + h <= clipPosition.y + clip.clientHeight + 1);
      item.group.visible = Boolean(w && h && insideClip);
      if (!element || !item.group.visible) {
        element?.removeAttribute('data-3d-keycap');
        continue;
      }
      if (!element.hasAttribute('data-3d-keycap')) element.setAttribute('data-3d-keycap', '');
      const pressed = element.matches(':active, [aria-pressed="true"]');
      const thickness = pressed ? 4 : 7;
      item.group.position.set(location.x + w / 2 - lastWidth / 2, lastHeight / 2 - location.y - h / 2, 0);
      item.cap.scale.set(w, h, thickness);
      item.cap.position.z = thickness / 2 - 0.75;
      item.cap.material.color.set(dark ? 0x7a7e84 : 0xd6d3ca);
      item.legend.scale.set(w * 0.78, h * 0.78, 1);
      item.legend.position.z = thickness - 0.65;
      const legend = item.name === 'play'
        ? element.getAttribute('aria-label') === 'Pause' ? 'pause' : 'play'
        : pressed ? 'loop-on' : 'loop';
      const map = textures.get(legend) ?? null;
      if (item.legend.material.map !== map) {
        item.legend.material.map = map;
        item.legend.material.needsUpdate = true;
      }
      item.pointer.scale.y = h * 0.24;
      item.pointer.position.set(0, h * 0.25, thickness - 0.6);
      if (item.name === 'dial') {
        const angle = Number.parseFloat(element.parentElement?.style.getPropertyValue('--angle') || '0');
        const radians = THREE.MathUtils.degToRad(angle || 0);
        item.pointer.rotation.z = -radians;
        item.pointer.position.x = Math.sin(radians) * h * 0.25;
        item.pointer.position.y = Math.cos(radians) * h * 0.25;
      }
    }
  }

  return {
    render(pose: WorkstationPose, width: number, height: number, moving: boolean) {
      const w = shell.offsetWidth;
      const h = shell.offsetHeight;
      if (!w || !h || !width || !height) return;
      const pixelRatio = Math.min(window.devicePixelRatio, moving ? 0.6 : 1.5);
      if (width !== lastViewportWidth || height !== lastViewportHeight || pixelRatio !== lastPixelRatio) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        lastPixelRatio = pixelRatio;
        camera.aspect = width / height;
        camera.position.z = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        lastViewportWidth = width;
        lastViewportHeight = height;
      }
      if (w !== lastWidth || h !== lastHeight) {
        bodyMesh.geometry.dispose();
        trimMesh.geometry.dispose();
        bodyMesh.geometry = new THREE.ExtrudeGeometry(outline(w - 2, h - 2), {
          depth: depth - 3, bevelEnabled: true, bevelThickness: 1.5, bevelSize: 1, bevelSegments: 3, curveSegments: 10,
        }).translate(0, 0, -depth + 1.5);
        trimMesh.geometry = new THREE.ExtrudeGeometry(outline(w, h), {
          depth: 4, bevelEnabled: true, bevelThickness: 1, bevelSize: 0.7, bevelSegments: 2, curveSegments: 10,
        }).translate(0, 0, -6);
        floor.scale.set(w + 300, h + 300, 1);
        lastWidth = w;
        lastHeight = h;
      }

      body.rotation.set(THREE.MathUtils.degToRad(pose.pitch), THREE.MathUtils.degToRad(pose.yaw), 0, 'YXZ');
      body.position.set(0, 0, 0);
      const corners = [-w / 2, w / 2].flatMap(x => [-h / 2, h / 2].flatMap(y =>
        [7, -depth].map(z => new THREE.Vector3(x, y, z))));
      const projectedBounds = () => {
        body.updateMatrixWorld();
        const projected = corners.map(point => point.clone().applyMatrix4(body.matrixWorld).project(camera));
        return {
          x: Math.max(...projected.map(point => Math.abs(point.x))) * width / 2,
          y: Math.max(...projected.map(point => Math.abs(point.y))) * height / 2,
        };
      };
      let scale = Math.min(1, (width - 56) / w, (height - 100) / h);
      for (let pass = 0; pass < 4; pass++) {
        body.scale.setScalar(scale);
        const bounds = projectedBounds();
        scale *= Math.min(1, (width / 2 - 26) / bounds.x, (height / 2 - 48) / bounds.y);
      }
      body.scale.setScalar(scale * pose.zoom);
      const bounds = projectedBounds();
      const limitX = Math.max(0, width / 2 - bounds.x - 16);
      const limitY = Math.max(0, height / 2 - bounds.y - 40);
      body.position.set(
        THREE.MathUtils.clamp(pose.x, -limitX, limitX),
        THREE.MathUtils.clamp(-pose.y, -limitY, limitY),
        0,
      );
      body.updateMatrixWorld();
      const dark = document.documentElement.dataset.theme === 'dark';
      sideMaterial.color.set(dark ? 0x343638 : 0xc5c2ba);
      trimMaterial.color.set(dark ? 0x161719 : 0xa6a59f);
      updateKeys(dark);
      updateProjection(shell, camera, body, width, height);
      renderer.shadowMap.autoUpdate = !moving;
      floor.visible = !moving;
      renderer.render(scene, camera);
    },
    dispose() {
      workstationProjections.delete(shell);
      shell.style.removeProperty('--workstation-projection');
      for (const item of keys) {
        item.element?.removeAttribute('data-3d-keycap');
        item.cap.material.dispose();
        item.legend.material.dispose();
      }
      for (const texture of textures.values()) texture.dispose();
      for (const resource of [bodyMesh.geometry, trimMesh.geometry, keyGeometry, dialGeometry, legendGeometry,
        pointerGeometry, pointerMaterial, floorGeometry, floorMaterial, faceMaterial, sideMaterial, trimMaterial]) {
        resource.dispose();
      }
      key.shadow.dispose();
      renderer.dispose();
    },
  };
}
