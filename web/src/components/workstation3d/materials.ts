import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface WorkstationMaterials {
  face: THREE.MeshBasicMaterial;
  upperShell: THREE.MeshStandardMaterial;
  frontBevel: THREE.MeshStandardMaterial;
  gasket: THREE.MeshStandardMaterial;
  lowerPan: THREE.MeshStandardMaterial;
  rearPaint: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  metalDark: THREE.MeshStandardMaterial;
  cavity: THREE.MeshStandardMaterial;
  orange: THREE.MeshStandardMaterial;
  ringNeutral: THREE.MeshStandardMaterial;
  led: THREE.MeshStandardMaterial;
  applyTheme: (dark: boolean) => void;
  dispose: () => void;
}

function createMicroGrainTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    let seed = 1337;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const v = 165 + (seed % 55);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.018, 0.018);
  return texture;
}

export function setupStudioLighting(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTarget = pmrem.fromScene(envScene, 0.04);
  envScene.dispose();
  pmrem.dispose();
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.55;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x6f7480, 1.05);
  const key = new THREE.DirectionalLight(0xfffaf0, 1.85);
  key.position.set(-480, 640, 1080);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -1300,
    right: 1300,
    top: 1300,
    bottom: -1300,
    near: 1,
    far: 3400,
  });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 1.8;
  key.shadow.radius = 3.5;

  const rim = new THREE.DirectionalLight(0xeef4ff, 0.65);
  rim.position.set(760, 220, 420);

  scene.add(hemi, key, rim);

  return {
    key,
    setTheme(dark: boolean) {
      scene.environmentIntensity = dark ? 0.66 : 0.48;
      hemi.intensity = dark ? 0.92 : 1.1;
      key.intensity = dark ? 1.85 : 1.75;
      rim.intensity = dark ? 1.05 : 0.55;
      rim.position.z = dark ? -280 : 420;
    },
    dispose() {
      key.shadow.dispose();
      envTarget.dispose();
      scene.environment = null;
    },
  };
}

export function createWorkstationMaterials(): WorkstationMaterials {
  const grain = createMicroGrainTexture();

  const face = new THREE.MeshBasicMaterial({ colorWrite: false });
  const upperShell = new THREE.MeshStandardMaterial({
    roughness: 0.72,
    metalness: 0.08,
    roughnessMap: grain,
    bumpMap: grain,
    bumpScale: 0.25,
  });
  const frontBevel = new THREE.MeshStandardMaterial({
    color: 0xb9c2cd,
    roughness: 0.32,
    metalness: 0.82,
  });
  const gasket = new THREE.MeshStandardMaterial({
    roughness: 0.9,
    metalness: 0.02,
  });
  const lowerPan = new THREE.MeshStandardMaterial({
    roughness: 0.66,
    metalness: 0.14,
    roughnessMap: grain,
    bumpMap: grain,
    bumpScale: 0.2,
  });
  const rearPaint = lowerPan.clone();
  const rubber = new THREE.MeshStandardMaterial({
    color: 0x17181b,
    roughness: 0.94,
    metalness: 0.0,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: 0xcfd2d6,
    roughness: 0.28,
    metalness: 0.88,
  });
  const metalDark = new THREE.MeshStandardMaterial({
    color: 0x3b3e44,
    roughness: 0.38,
    metalness: 0.78,
  });
  const cavity = new THREE.MeshStandardMaterial({
    color: 0x0b0c0e,
    roughness: 0.95,
    metalness: 0.05,
  });
  const orange = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    roughness: 0.44,
    metalness: 0.04,
  });
  const ringNeutral = new THREE.MeshStandardMaterial({
    color: 0xe6e4dd,
    roughness: 0.48,
    metalness: 0.06,
  });
  const led = new THREE.MeshStandardMaterial({
    color: 0xff6b2b,
    emissive: 0xff4d00,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.0,
  });

  const all = [
    face, upperShell, frontBevel, gasket, lowerPan, rearPaint, rubber,
    metal, metalDark, cavity, orange, ringNeutral, led,
  ];

  return {
    face,
    upperShell,
    frontBevel,
    gasket,
    lowerPan,
    rearPaint,
    rubber,
    metal,
    metalDark,
    cavity,
    orange,
    ringNeutral,
    led,
    applyTheme(dark: boolean) {
      upperShell.color.set(dark ? 0x9da8b5 : 0xd5d3cb);
      upperShell.metalness = dark ? 0.78 : 0.08;
      upperShell.roughness = dark ? 0.48 : 0.74;

      gasket.color.set(dark ? 0x0c0d0f : 0x1e2024);

      lowerPan.color.set(dark ? 0x6c7581 : 0x34363b);
      lowerPan.metalness = dark ? 0.73 : 0.14;
      lowerPan.roughness = dark ? 0.53 : 0.68;

      rearPaint.color.set(dark ? 0x191c21 : 0x34363b);
      rearPaint.metalness = dark ? 0.08 : 0.14;
      rearPaint.roughness = dark ? 0.7 : 0.68;

      metal.color.set(dark ? 0xb4b8be : 0xd4d6d9);
      metalDark.color.set(dark ? 0x2f3237 : 0x45484f);
      orange.color.set(dark ? 0x747d89 : 0xf4561c);
      led.color.set(dark ? 0xff4d60 : 0xff6b2b);
      led.emissive.set(dark ? 0xc6293e : 0xff4d00);
      ringNeutral.color.set(dark ? 0x8e9299 : 0xe8e6df);
    },
    dispose() {
      grain.dispose();
      for (const material of all) material.dispose();
    },
  };
}
