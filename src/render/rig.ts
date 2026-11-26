import * as THREE from 'three';

export type BoneName =
  | 'root'
  | 'hips'
  | 'torso'
  | 'head'
  | 'shoulderL'
  | 'shoulderR'
  | 'handL'
  | 'handR'
  | 'legL'
  | 'legR'
  | 'footL'
  | 'footR'
  | 'back';

export interface Rig {
  root: THREE.Group;
  bones: Record<BoneName, THREE.Group>;
}

/**
 * Chibi humanoid rig. Local +z is forward, +y up, feet at y = 0.
 * Total height ≈ 1.3 with a big head (the style hides stiff animation
 * and makes armor read clearly at small sizes).
 */
export function buildRig(): Rig {
  const g = (name: string, parent: THREE.Object3D | null, x = 0, y = 0, z = 0) => {
    const o = new THREE.Group();
    o.name = name;
    o.position.set(x, y, z);
    parent?.add(o);
    return o;
  };
  const root = g('root', null);
  const hips = g('hips', root, 0, 0.52, 0);
  const legL = g('legL', hips, -0.12, 0, 0);
  const legR = g('legR', hips, 0.12, 0, 0);
  const footL = g('footL', legL, 0, -0.42, 0);
  const footR = g('footR', legR, 0, -0.42, 0);
  const torso = g('torso', hips, 0, 0.02, 0);
  const head = g('head', torso, 0, 0.5, 0);
  const shoulderL = g('shoulderL', torso, -0.3, 0.4, 0);
  const shoulderR = g('shoulderR', torso, 0.3, 0.4, 0);
  const handL = g('handL', shoulderL, 0, -0.37, 0);
  const handR = g('handR', shoulderR, 0, -0.37, 0);
  const back = g('back', torso, 0, 0.44, -0.27);
  return { root, bones: { root, hips, torso, head, shoulderL, shoulderR, handL, handR, legL, legR, footL, footR, back } };
}

/** Which hand holds what. Weapon goes in the camera-facing hand. */
export const WEAPON_BONE: BoneName = 'handL';
export const SHIELD_BONE: BoneName = 'handR';
