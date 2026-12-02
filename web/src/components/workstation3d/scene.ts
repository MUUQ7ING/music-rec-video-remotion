import * as THREE from 'three';
import { CHASSIS_DEPTH, createChassis, FLOOR_Z } from './chassis';
import { createFrontControls } from './controls';
import { facePosition, layoutPosition, workstationProjections } from './coordinates';
import { createSideHardware } from './hardware';
import { createWorkstationMaterials, setupStudioLighting } from './materials';

export type WorkstationPose = { yaw: number; pitch: number; zoom: number; x: number; y: number };
export const initialPose: WorkstationPose = { yaw: -28, pitch: 15, zoom: 1, x: 0, y: 0 };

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
  const projection = `matrix3d(${transform.elements.map(entry => entry / factor).join(',')})`;
  const panel = shell.querySelector<HTMLElement>('.task-console');
  if (!panel) return { projection, canvasClip: '' };

  const { x, y } = facePosition(panel, shell);
  const right = x + panel.offsetWidth;
  const bottom = y + panel.offsetHeight;
  const panelCorners = [[x, y], [right, y], [right, bottom], [x, bottom]]
    .map(([px, py]) => {
      const point = new THREE.Vector3(px, py, 0).applyMatrix4(matrix);
      return `${point.x.toFixed(2)}px ${point.y.toFixed(2)}px`;
    });
  const canvasClip = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${panelCorners.join(', ')}, ${panelCorners[0]})`;
  return { projection, canvasClip };
}

export function createWorkstationScene(canvas: HTMLCanvasElement, shell: HTMLElement, onTextureLoad: () => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 6000);
  const body = new THREE.Group();
  scene.add(body);

  const lighting = setupStudioLighting(renderer, scene);
  renderer.shadowMap.autoUpdate = false;
  const materials = createWorkstationMaterials();
  const chassis = createChassis(materials);
  const hardware = createSideHardware(materials, onTextureLoad);
  const controls = createFrontControls(shell, materials);

  const floorGeometry = new THREE.PlaneGeometry(1, 1);
  const floorMaterial = new THREE.ShadowMaterial({ opacity: 0.24 });
  const floor = new THREE.Mesh(floorGeometry, floorMaterial);
  floor.position.z = FLOOR_Z;
  floor.receiveShadow = true;

  body.add(floor, chassis.group, hardware.group, controls.group);

  let lastWidth = 0;
  let lastHeight = 0;
  let lastDark = false;
  let lastViewportWidth = 0;
  let lastViewportHeight = 0;
  let lastPixelRatio = 0;
  let lastProjection = '';
  let lastShadowKey = '';

  return {
    render(pose: WorkstationPose, width: number, height: number, moving: boolean) {
      const w = shell.offsetWidth;
      const h = shell.offsetHeight;
      if (!w || !h || !width || !height) return;
      const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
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
      const dark = document.documentElement.dataset.theme === 'dark';
      if (w !== lastWidth || h !== lastHeight || dark !== lastDark) {
        chassis.rebuild(w, h, dark);
        hardware.layout(w, h);
        floor.scale.set(w + 320, h + 320, 1);
        lastWidth = w;
        lastHeight = h;
        lastDark = dark;
      }

      body.rotation.set(THREE.MathUtils.degToRad(pose.pitch), THREE.MathUtils.degToRad(pose.yaw), 0, 'YXZ');
      body.position.set(0, 0, 0);
      const corners = [-w / 2 - 8, w / 2 + 8].flatMap(x => [-h / 2 - 2, h / 2 + 2].flatMap(y =>
        [14, -CHASSIS_DEPTH].map(z => new THREE.Vector3(x, y, z))));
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
      const cameraLocal = camera.position.clone().applyMatrix4(body.matrixWorld.clone().invert());
      const facingFront = cameraLocal.z > 1e-6;
      lighting.setTheme(dark);
      materials.applyTheme(dark);
      hardware.applyTheme(dark);
      floorMaterial.opacity = dark ? 0.36 : 0.24;
      controls.update(w, h, dark, cameraLocal);
      let canvasClip = '';
      if (facingFront) {
        delete shell.dataset.workstationBackside;
        const mapping = updateProjection(shell, camera, body, width, height);
        canvasClip = mapping.canvasClip;
        if (mapping.projection !== lastProjection) {
          lastProjection = mapping.projection;
          shell.style.setProperty('--workstation-projection', mapping.projection);
        }
      } else {
        shell.dataset.workstationBackside = '';
        workstationProjections.delete(shell);
      }
      if (canvas.style.clipPath !== canvasClip) canvas.style.clipPath = canvasClip;
      const showFloor = !moving && facingFront && pose.pitch > -12;
      floor.visible = showFloor;
      lighting.key.shadow.intensity = showFloor ? 1 : 0;
      if (showFloor) {
        const shadowKey = `${width}:${height}:${w}:${h}:${pose.yaw}:${pose.pitch}:${pose.zoom}:${pose.x}:${pose.y}:${dark ? 1 : 0}`;
        if (shadowKey !== lastShadowKey) {
          lastShadowKey = shadowKey;
          renderer.shadowMap.needsUpdate = true;
        }
      }
      renderer.render(scene, camera);
    },
    dispose() {
      workstationProjections.delete(shell);
      shell.style.removeProperty('--workstation-projection');
      canvas.style.removeProperty('clip-path');
      delete shell.dataset.workstationBackside;
      controls.dispose();
      chassis.dispose();
      hardware.dispose();
      materials.dispose();
      lighting.dispose();
      floorGeometry.dispose();
      floorMaterial.dispose();
      renderer.dispose();
    },
  };
}
