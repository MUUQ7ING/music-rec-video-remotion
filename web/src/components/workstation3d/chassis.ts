import * as THREE from 'three';
import type { WorkstationMaterials } from './materials';

export const CHASSIS_DEPTH = 72;
export const UPPER_MID_Z = -19;
export const FLOOR_Z = -72.5;

export function roundedRectShape(width: number, height: number, radius: number) {
  const x = width / 2;
  const y = height / 2;
  const r = Math.min(radius, x, y);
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

export function createChassis(materials: WorkstationMaterials) {
  const group = new THREE.Group();

  const upperMesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    [materials.face, materials.upperShell],
  );
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;

  const seamMesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    [materials.gasket, materials.gasket],
  );

  const lowerMesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    [materials.lowerPan, materials.lowerPan],
  );
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;

  const footGeometry = new THREE.CylinderGeometry(16, 14, 5, 24);
  footGeometry.rotateX(Math.PI / 2);
  const feet = new THREE.InstancedMesh(footGeometry, materials.rubber, 4);
  feet.castShadow = true;

  group.add(upperMesh, seamMesh, lowerMesh, feet);

  const footMatrix = new THREE.Matrix4();

  return {
    group,
    rebuild(width: number, height: number) {
      upperMesh.geometry.dispose();
      seamMesh.geometry.dispose();
      lowerMesh.geometry.dispose();

      upperMesh.geometry = new THREE.ExtrudeGeometry(
        roundedRectShape(width - 1.8, height - 1.8, 16.5),
        {
          depth: 35.2,
          bevelEnabled: true,
          bevelThickness: 1.4,
          bevelSize: 0.9,
          bevelSegments: 3,
          curveSegments: 12,
        },
      ).translate(0, 0, -36.6);

      seamMesh.geometry = new THREE.ExtrudeGeometry(
        roundedRectShape(width - 5.2, height - 5.2, 14.8),
        {
          depth: 5.5,
          bevelEnabled: false,
          curveSegments: 12,
        },
      ).translate(0, 0, -43);

      lowerMesh.geometry = new THREE.ExtrudeGeometry(
        roundedRectShape(width - 4.4, height - 4.4, 15.2),
        {
          depth: 20.4,
          bevelEnabled: true,
          bevelThickness: 2.0,
          bevelSize: 1.5,
          bevelSegments: 3,
          curveSegments: 12,
        },
      ).translate(0, 0, -65);

      const insetX = Math.max(24, Math.min(54, width * 0.08));
      const insetY = Math.max(24, Math.min(48, height * 0.08));
      const fx = width / 2 - insetX;
      const fy = height / 2 - insetY;
      const coords: [number, number][] = [
        [-fx, fy],
        [fx, fy],
        [-fx, -fy],
        [fx, -fy],
      ];
      coords.forEach(([x, y], index) => {
        footMatrix.makeTranslation(x, y, -69.5);
        feet.setMatrixAt(index, footMatrix);
      });
      feet.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      upperMesh.geometry.dispose();
      seamMesh.geometry.dispose();
      lowerMesh.geometry.dispose();
      footGeometry.dispose();
    },
  };
}
