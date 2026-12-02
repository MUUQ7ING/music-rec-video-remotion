import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import sideMarkingsUrl from '../../assets/side-markings.webp';
import { BACK_PANEL_Z, roundedRectShape, UPPER_MID_Z } from './chassis';
import type { WorkstationMaterials } from './materials';

const sideMarkingsHeight = 92;

function stadiumShape(length: number, height: number) {
  const r = height / 2;
  const half = Math.max(0, length / 2 - r);
  const shape = new THREE.Shape();
  shape.absarc(-half, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  shape.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.closePath();
  return shape;
}

interface PartHandle {
  object: THREE.Object3D;
  dispose: () => void;
}

function createPowerSwitch(materials: WorkstationMaterials): PartHandle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];

  const trackGeo = new RoundedBoxGeometry(2.2, 34, 12.5, 2, 0.7);
  const track = new THREE.Mesh(trackGeo, materials.metalDark);
  track.position.x = 0.4;

  const slotGeo = new THREE.BoxGeometry(1.4, 28, 8.2);
  const slot = new THREE.Mesh(slotGeo, materials.cavity);
  slot.position.x = 1.1;

  const nubGeo = new RoundedBoxGeometry(5.6, 13.5, 8.6, 2, 1.1);
  const nub = new THREE.Mesh(nubGeo, materials.orange);
  nub.position.set(3.2, 6.2, 0);
  nub.castShadow = true;

  const ribGeo = new THREE.BoxGeometry(0.8, 1.1, 6.4);
  for (const offset of [-3.2, 0, 3.2]) {
    const rib = new THREE.Mesh(ribGeo, materials.orange);
    rib.position.set(6.0, 6.2 + offset, 0);
    group.add(rib);
  }

  geometries.push(trackGeo, slotGeo, nubGeo, ribGeo);
  group.add(track, slot, nub);

  return {
    object: group,
    dispose() {
      for (const geo of geometries) geo.dispose();
    },
  };
}

function createStatusLed(materials: WorkstationMaterials): PartHandle {
  const group = new THREE.Group();

  const bezelGeo = new THREE.CylinderGeometry(3.2, 3.5, 1.4, 20);
  bezelGeo.rotateZ(-Math.PI / 2);
  const bezel = new THREE.Mesh(bezelGeo, materials.metalDark);
  bezel.position.x = 0.5;

  const lensGeo = new THREE.SphereGeometry(2.0, 16, 12);
  lensGeo.scale(0.55, 1, 1);
  const lens = new THREE.Mesh(lensGeo, materials.led);
  lens.position.x = 1.1;

  group.add(bezel, lens);

  return {
    object: group,
    dispose() {
      bezelGeo.dispose();
      lensGeo.dispose();
    },
  };
}

function createAudioJack(
  materials: WorkstationMaterials,
  ringMaterial: THREE.Material,
): PartHandle {
  const group = new THREE.Group();

  const face = new THREE.Shape();
  face.absarc(0, 0, 7.1, 0, Math.PI * 2, false);
  const opening = new THREE.Path();
  opening.absarc(0, 0, 4.6, 0, Math.PI * 2, true);
  face.holes.push(opening);
  const collarGeo = new THREE.ExtrudeGeometry(face, {
    depth: 1.35,
    bevelEnabled: true,
    bevelThickness: 0.25,
    bevelSize: 0.25,
    bevelSegments: 2,
    curveSegments: 20,
  });
  collarGeo.rotateY(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, [materials.metal, materials.metalDark]);
  collar.position.x = 0.28;

  const ringGeo = new THREE.TorusGeometry(4.55, 0.3, 8, 28);
  ringGeo.rotateY(Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, ringMaterial);
  ring.position.x = 0.8;

  const boreGeo = new THREE.CylinderGeometry(4.95, 4.95, 0.4, 28);
  boreGeo.rotateZ(-Math.PI / 2);
  const bore = new THREE.Mesh(boreGeo, materials.cavity);
  bore.position.x = 0.1;

  group.add(collar, ring, bore);

  return {
    object: group,
    dispose() {
      collarGeo.dispose();
      ringGeo.dispose();
      boreGeo.dispose();
    },
  };
}

function createUsbCPort(materials: WorkstationMaterials): PartHandle {
  const group = new THREE.Group();

  const frameShape = stadiumShape(22, 9.2);
  const opening = stadiumShape(18.6, 6.3);
  frameShape.holes.push(opening);
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 1.35,
    bevelEnabled: true,
    bevelThickness: 0.4,
    bevelSize: 0.4,
    bevelSegments: 2,
    curveSegments: 12,
  });
  frameGeo.rotateY(Math.PI / 2);
  frameGeo.rotateX(Math.PI / 2);
  const frame = new THREE.Mesh(frameGeo, [materials.metal, materials.metalDark]);
  frame.position.x = 0.25;

  const recessGeo = new THREE.ShapeGeometry(stadiumShape(19, 6.7), 12);
  recessGeo.rotateY(Math.PI / 2);
  recessGeo.rotateX(Math.PI / 2);
  const recess = new THREE.Mesh(recessGeo, materials.cavity);
  recess.position.x = 0.45;

  const tongueGeo = new THREE.BoxGeometry(0.6, 13.4, 1.5);
  const tongue = new THREE.Mesh(tongueGeo, materials.metalDark);
  tongue.position.x = 0.65;

  group.add(frame, recess, tongue);

  return {
    object: group,
    dispose() {
      frameGeo.dispose();
      recessGeo.dispose();
      tongueGeo.dispose();
    },
  };
}

function createVentGrille(materials: WorkstationMaterials): PartHandle {
  const count = 9;
  const slotGeo = new THREE.ExtrudeGeometry(stadiumShape(15, 2.4), {
    depth: 1.2,
    bevelEnabled: false,
    curveSegments: 8,
  });
  slotGeo.rotateY(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(slotGeo, materials.cavity, count);
  const matrix = new THREE.Matrix4();
  const spacing = 7.2;
  const startY = ((count - 1) * spacing) / 2;
  for (let i = 0; i < count; i++) {
    matrix.makeTranslation(-0.1, startY - i * spacing, 0);
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    object: mesh,
    dispose() {
      slotGeo.dispose();
    },
  };
}

function createStrapAnchor(materials: WorkstationMaterials): PartHandle {
  const group = new THREE.Group();

  const recessGeo = new THREE.ExtrudeGeometry(stadiumShape(28, 7.5), {
    depth: 1.4,
    bevelEnabled: false,
    curveSegments: 10,
  });
  recessGeo.rotateY(-Math.PI / 2);
  recessGeo.rotateX(Math.PI / 2);
  const recess = new THREE.Mesh(recessGeo, materials.cavity);
  recess.position.x = -0.25;

  const pinGeo = new THREE.CylinderGeometry(1.5, 1.5, 24, 14);
  const pin = new THREE.Mesh(pinGeo, materials.metal);
  pin.position.x = -0.95;

  group.add(recess, pin);

  return {
    object: group,
    dispose() {
      recessGeo.dispose();
      pinGeo.dispose();
    },
  };
}

function createTopAccentPlate(materials: WorkstationMaterials): PartHandle {
  const group = new THREE.Group();

  const plateGeo = new RoundedBoxGeometry(66, 1.4, 11, 2, 0.5);
  const plate = new THREE.Mesh(plateGeo, materials.metalDark);
  plate.position.y = 0.35;

  const stripeGeo = new THREE.BoxGeometry(16, 1.7, 3.2);
  const stripe = new THREE.Mesh(stripeGeo, materials.orange);
  stripe.position.set(-21, 0.45, 0);

  group.add(plate, stripe);

  return {
    object: group,
    dispose() {
      plateGeo.dispose();
      stripeGeo.dispose();
    },
  };
}

function createBackplateLabel(): PartHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(235, 233, 226, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, 488, 232);

    ctx.fillStyle = '#f4561c';
    ctx.fillRect(28, 30, 12, 34);

    ctx.fillStyle = 'rgba(240, 238, 232, 0.85)';
    ctx.font = '700 32px system-ui, -apple-system, sans-serif';
    ctx.fillText('MRV-02', 52, 58);

    ctx.fillStyle = 'rgba(235, 233, 226, 0.56)';
    ctx.font = '600 13px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('MUSIC VIDEO WORKSTATION  ·  FIELD EDITION', 28, 92);

    ctx.strokeStyle = 'rgba(235, 233, 226, 0.22)';
    ctx.beginPath();
    ctx.moveTo(28, 112);
    ctx.lineTo(484, 112);
    ctx.stroke();

    ctx.fillStyle = 'rgba(235, 233, 226, 0.62)';
    ctx.font = '500 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('INPUT    5V DC  USB-C  /  3.5MM LINE IN-OUT', 28, 140);
    ctx.fillText('ENGINE   REMOTION 60FPS  ·  EBU R128 -14 LUFS', 28, 164);
    ctx.fillText('SERIAL   MRV02-2026-EP133-0042', 28, 188);

    ctx.fillStyle = 'rgba(235, 233, 226, 0.48)';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText('CE   FC   RoHS', 28, 224);

    for (let i = 0; i < 18; i++) {
      const w = (i % 3 === 0) ? 4 : 2;
      ctx.fillRect(360 + i * 6.5, 204, w, 24);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const geo = new THREE.PlaneGeometry(240, 120);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.y = Math.PI;

  return {
    object: mesh,
    dispose() {
      geo.dispose();
      mat.dispose();
      texture.dispose();
    },
  };
}

function createSideMarkings(onTextureLoad: () => void) {
  const texture = new THREE.TextureLoader().load(sideMarkingsUrl, onTextureLoad);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const geometry = new THREE.PlaneGeometry(12, sideMarkingsHeight);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.y = Math.PI / 2;

  return {
    object: mesh,
    applyTheme(dark: boolean) {
      material.color.set(dark ? 0x343d47 : 0x454341);
      material.opacity = dark ? 0.78 : 0.67;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

function createBackServiceBay(materials: WorkstationMaterials): PartHandle {
  const group = new THREE.Group();
  const lidWidth = 262;
  const lidHeight = 140;
  const lidRadius = 0.8;

  const frame = roundedRectShape(270, 148, 0.7);
  frame.holes.push(roundedRectShape(lidWidth, lidHeight, lidRadius));
  const frameGeo = new THREE.ExtrudeGeometry(frame, { depth: 1.4, bevelEnabled: false });
  const frameMesh = new THREE.Mesh(frameGeo, materials.gasket);
  frameMesh.position.z = -0.9;

  const lidGeo = new RoundedBoxGeometry(lidWidth, lidHeight, 1.6, 2, lidRadius);
  const lid = new THREE.Mesh(lidGeo, materials.rearPaint);
  lid.position.z = -0.5;

  const latchGeo = new RoundedBoxGeometry(28, 7, 1.8, 2, 1.2);
  const latch = new THREE.Mesh(latchGeo, materials.metalDark);
  latch.position.set(0, 62, -0.9);

  group.add(frameMesh, lid, latch);

  return {
    object: group,
    dispose() {
      frameGeo.dispose();
      lidGeo.dispose();
      latchGeo.dispose();
    },
  };
}

function createBackSpeakerGrille(materials: WorkstationMaterials): PartHandle {
  const holes: [number, number][] = [[0, 0]];
  const rings = [
    { radius: 13, count: 6 },
    { radius: 26, count: 12 },
    { radius: 39, count: 18 },
    { radius: 52, count: 24 },
  ];
  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      const a = (i / ring.count) * Math.PI * 2;
      holes.push([Math.cos(a) * ring.radius, Math.sin(a) * ring.radius]);
    }
  }
  const holeGeo = new THREE.CylinderGeometry(2.6, 2.6, 1.2, 12);
  holeGeo.rotateX(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(holeGeo, materials.cavity, holes.length);
  const matrix = new THREE.Matrix4();
  holes.forEach(([x, y], index) => {
    matrix.makeTranslation(x, y, -0.2);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;

  return {
    object: mesh,
    dispose() {
      holeGeo.dispose();
    },
  };
}

function createBackVentRow(materials: WorkstationMaterials): PartHandle {
  const count = 16;
  const slotGeo = new THREE.ExtrudeGeometry(stadiumShape(5.2, 34), {
    depth: 1.2,
    bevelEnabled: false,
    curveSegments: 8,
  });
  const mesh = new THREE.InstancedMesh(slotGeo, materials.cavity, count);
  const matrix = new THREE.Matrix4();
  const spacing = 12;
  const startX = -((count - 1) * spacing) / 2;
  for (let i = 0; i < count; i++) {
    matrix.makeTranslation(startX + i * spacing, 0, -0.8);
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    object: mesh,
    dispose() {
      slotGeo.dispose();
    },
  };
}

function createBottomEdgeVents(materials: WorkstationMaterials): PartHandle {
  const perGroup = 10;
  const slotGeo = new THREE.ExtrudeGeometry(stadiumShape(2.6, 15), {
    depth: 1.2,
    bevelEnabled: false,
    curveSegments: 8,
  });
  slotGeo.rotateX(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(slotGeo, materials.cavity, perGroup * 2);
  const matrix = new THREE.Matrix4();
  const spacing = 9.5;
  const halfSpan = ((perGroup - 1) * spacing) / 2;
  let idx = 0;
  for (const groupCenter of [-150, 150]) {
    for (let i = 0; i < perGroup; i++) {
      matrix.makeTranslation(groupCenter - halfSpan + i * spacing, 0.2, 0);
      mesh.setMatrixAt(idx++, matrix);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    object: mesh,
    dispose() {
      slotGeo.dispose();
    },
  };
}

export function createSideHardware(materials: WorkstationMaterials, onTextureLoad: () => void) {
  const group = new THREE.Group();

  const powerSwitch = createPowerSwitch(materials);
  const statusLed = createStatusLed(materials);
  const jackOut = createAudioJack(materials, materials.orange);
  const jackIn = createAudioJack(materials, materials.ringNeutral);
  const usbC = createUsbCPort(materials);
  const sideMarkings = createSideMarkings(onTextureLoad);
  const ventGrille = createVentGrille(materials);
  const strapAnchor = createStrapAnchor(materials);
  const topPlate = createTopAccentPlate(materials);
  const backBay = createBackServiceBay(materials);
  const backLabel = createBackplateLabel();
  const backSpeaker = createBackSpeakerGrille(materials);
  const backVents = createBackVentRow(materials);
  const bottomVents = createBottomEdgeVents(materials);

  const parts: PartHandle[] = [
    powerSwitch,
    statusLed,
    jackOut,
    jackIn,
    usbC,
    sideMarkings,
    ventGrille,
    strapAnchor,
    topPlate,
    backBay,
    backLabel,
    backSpeaker,
    backVents,
    bottomVents,
  ];
  for (const part of parts) group.add(part.object);

  const screwHeadGeo = new THREE.CylinderGeometry(3.4, 3.4, 1.2, 18);
  const screwSocketGeo = new THREE.CylinderGeometry(1.5, 1.5, 1.45, 6);
  const screwHeads = new THREE.InstancedMesh(screwHeadGeo, materials.metal, 10);
  const screwSockets = new THREE.InstancedMesh(screwSocketGeo, materials.cavity, 10);
  group.add(screwHeads, screwSockets);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  return {
    group,
    applyTheme: sideMarkings.applyTheme,
    layout(width: number, height: number) {
      const rightX = width / 2;
      const leftX = -width / 2;
      const topY = height / 2;
      const bottomY = -height / 2;
      const z = UPPER_MID_Z;
      const backZ = BACK_PANEL_Z;

      const clusterTop = Math.min(height * 0.24, height / 2 - 90);
      const usbY = clusterTop - 120;
      statusLed.object.position.set(rightX, clusterTop + 28, z);
      powerSwitch.object.position.set(rightX, clusterTop, z);
      jackOut.object.position.set(rightX, clusterTop - 52, z);
      jackIn.object.position.set(rightX, clusterTop - 80, z);
      usbC.object.position.set(rightX, usbY, z);
      sideMarkings.object.position.set(rightX + 0.4, usbY - 24 - sideMarkingsHeight / 2, z);

      ventGrille.object.position.set(leftX, height * 0.1, z);
      strapAnchor.object.position.set(leftX, -height * 0.14, z);

      topPlate.object.position.set(width * 0.26, topY, z);
      bottomVents.object.position.set(0, bottomY, z);

      backBay.object.position.set(-width * 0.25, height * 0.04, backZ);
      backSpeaker.object.position.set(0, height * 0.04, backZ);
      backLabel.object.position.set(width * 0.25, height * 0.04, backZ - 0.35);
      backVents.object.position.set(0, -height * 0.28, backZ);

      const screwY = Math.max(60, height / 2 - 44);
      const screwX = Math.max(80, width / 2 - 72);
      const backScrewX = Math.max(80, width / 2 - 92);
      const backScrewY = Math.max(60, height / 2 - 46);
      const placements: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [
        { pos: [rightX + 0.2, screwY, z], rot: [0, 0, -Math.PI / 2] },
        { pos: [rightX + 0.2, -screwY, z], rot: [0, 0, -Math.PI / 2] },
        { pos: [leftX - 0.2, screwY, z], rot: [0, 0, Math.PI / 2] },
        { pos: [leftX - 0.2, -screwY, z], rot: [0, 0, Math.PI / 2] },
        { pos: [-screwX, topY + 0.2, z], rot: [0, 0, 0] },
        { pos: [screwX, topY + 0.2, z], rot: [0, 0, 0] },
        { pos: [-backScrewX, backScrewY, backZ - 0.2], rot: [-Math.PI / 2, 0, 0] },
        { pos: [backScrewX, backScrewY, backZ - 0.2], rot: [-Math.PI / 2, 0, 0] },
        { pos: [-backScrewX, -backScrewY, backZ - 0.2], rot: [-Math.PI / 2, 0, 0] },
        { pos: [backScrewX, -backScrewY, backZ - 0.2], rot: [-Math.PI / 2, 0, 0] },
      ];
      placements.forEach(({ pos, rot }, idx) => {
        p.set(pos[0], pos[1], pos[2]);
        q.setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
        m.compose(p, q, s);
        screwHeads.setMatrixAt(idx, m);
        screwSockets.setMatrixAt(idx, m);
      });
      screwHeads.instanceMatrix.needsUpdate = true;
      screwSockets.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const part of parts) part.dispose();
      screwHeadGeo.dispose();
      screwSocketGeo.dispose();
    },
  };
}
