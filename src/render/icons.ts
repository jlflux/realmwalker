import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Visual } from '../sim/types.ts';
import { visualKey } from '../sim/items.ts';
import { buildGear, disposeObject } from './gear.ts';
import { buildRig } from './rig.ts';

/**
 * Renders item icons from the actual 3D gear pieces — every icon in the
 * game is generated from the same models the hero wears.
 */
class IconRenderer {
  private renderer?: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  private cache = new Map<string, string>();
  private size = 128;

  private init() {
    if (this.renderer) return this.renderer;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(this.size, this.size, false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;
    const key = new THREE.DirectionalLight(0xfff2dd, 2.4);
    key.position.set(2, 3, 4);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.6);
    rim.position.set(-3, 2, -3);
    this.scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.5));
    this.renderer = r;
    return r;
  }

  get(v: Visual): string {
    const key = visualKey(v);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const r = this.init();
    const rig = buildRig();
    const piece = buildGear(v);
    const holder = new THREE.Group();
    for (const p of piece.parts) {
      if (p.mirror) continue;
      rig.bones[p.bone].add(p.obj);
    }
    // Pose the rig so weapons/shields present nicely
    if (v.slot === 'mainhand') {
      rig.bones.shoulderL.rotation.set(-1.6, 0, 0);
    }
    holder.add(rig.root);
    this.scene.add(holder);
    rig.root.updateMatrixWorld(true);

    // frame only the gear meshes
    const box = new THREE.Box3();
    for (const p of piece.parts) if (!p.mirror) box.expandByObject(p.obj);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.62 + 0.02;
    const dir = v.slot === 'mainhand' ? new THREE.Vector3(-1, 0.25, 0.15) : v.slot === 'offhand' ? new THREE.Vector3(1, 0.2, 0.9) : v.slot === 'back' ? new THREE.Vector3(0.5, 0.2, -1) : new THREE.Vector3(0.55, 0.35, 1);
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.camera.position.copy(center).add(dir.normalize().multiplyScalar(dist));
    this.camera.lookAt(center);
    this.camera.near = dist * 0.1;
    this.camera.far = dist * 4;
    this.camera.updateProjectionMatrix();

    r.setClearColor(0x000000, 0);
    r.render(this.scene, this.camera);
    const url = r.domElement.toDataURL('image/png');
    this.scene.remove(holder);
    disposeObject(holder);
    this.cache.set(key, url);
    return url;
  }
}

export const icons = new IconRenderer();
