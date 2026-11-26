import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Game } from '../sim/game.ts';
import type { EnemyState, GameEvent } from '../sim/types.ts';
import { ZONES } from '../sim/data.ts';
import { HeroModel } from './heroModel.ts';
import { EnemyModel } from './enemyModel.ts';
import { Effects } from './fx.ts';
import { World } from './world.ts';
import { RARITY_HEX } from './materials.ts';

const SLOT_POS = [
  new THREE.Vector3(1.75, 0, 0),
  new THREE.Vector3(2.55, 0, -0.75),
  new THREE.Vector3(2.65, 0, 0.8),
];
const BOSS_POS = [new THREE.Vector3(2.2, 0, 0), new THREE.Vector3(3.4, 0, -1.0), new THREE.Vector3(3.5, 0, 1.0)];

interface EnemyView {
  model: EnemyModel;
  state: EnemyState;
  target: THREE.Vector3;
  spawn: THREE.Vector3;
  approach0: number;
}

export interface FloatText {
  world: THREE.Vector3;
  text: string;
  kind: 'dmg' | 'crit' | 'heroDmg' | 'heal' | 'gold' | 'xp';
}

export class GameView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  world: World;
  hero = new HeroModel();
  fx = new Effects();
  enemies = new Map<number, EnemyView>();
  /** consumed by the DOM overlay */
  floatQueue: FloatText[] = [];
  onCritShake = 0;

  private dying: EnemyModel[] = [];
  private delayed: { t: number; fn: () => void }[] = [];
  private time = 0;
  private shake = 0;
  private camBase = new THREE.Vector3();
  private camTarget = new THREE.Vector3(1.5, 0.85, 0);
  private bloom: UnrealBloomPass;
  private portrait = false;
  private fogBoost = 0;
  private fogRef: THREE.Fog | null = null;
  private fogBase: [number, number] = [0, 0];

  constructor(private canvas: HTMLCanvasElement, private game: Game) {
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 2 : 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    this.world = new World(this.scene, this.renderer, mobile);
    this.world.setTheme(ZONES[game.zoneIndex].theme);

    this.hero.object.rotation.y = Math.PI / 2 - 0.5; // 3/4 view toward camera
    this.scene.add(this.hero.object);
    this.hero.setVisuals(game.appearance());
    this.scene.add(this.fx.group);

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.9);
    this.composer.addPass(this.bloom);
    this.bloom.threshold = this.world.bloomThreshold;
    this.composer.addPass(new OutputPass());

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // pull back on portrait screens so the fight still fits
    const k = aspect < 1.25 ? Math.min(1.45, 1.25 / aspect) : 1;
    this.portrait = aspect < 1;
    this.camTarget.set(this.portrait ? 1.35 : 1.5, this.portrait ? 1.0 : 0.85, 0);
    this.camBase.set(this.camTarget.x - 0.2, this.camTarget.y + 2.2 * k, 7.6 * k);
    this.camera.fov = this.portrait ? 46 : 38;
    this.camera.updateProjectionMatrix();
    this.fogBoost = (k - 1) * 7.6;
    this.applyFogBoost();
  }

  // ---------------------------------------------------------------- positions
  heroPos() {
    return this.hero.object.position.clone();
  }
  enemyPos(id: number) {
    const e = this.enemies.get(id);
    return e ? e.model.object.position.clone() : this.heroPos().add(new THREE.Vector3(2, 0, 0));
  }
  enemyHeight(id: number) {
    const e = this.enemies.get(id);
    return e ? e.model.height * (e.model.boss ? 1.85 : 1) : 1;
  }

  /** Project a world point to CSS pixels. */
  project(p: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const v = p.clone().project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (-v.y * 0.5 + 0.5) * this.canvas.clientHeight, visible: v.z < 1 };
  }

  private later(t: number, fn: () => void) {
    this.delayed.push({ t, fn });
  }

  setZone(zone: number) {
    for (const e of this.enemies.values()) {
      this.scene.remove(e.model.object);
      e.model.dispose();
    }
    this.enemies.clear();
    this.world.setTheme(ZONES[zone].theme);
    this.bloom.threshold = this.world.bloomThreshold;
    this.applyFogBoost();
  }

  /** Keep fog distance relative to the camera when it pulls back on tall screens. */
  private applyFogBoost() {
    const f = this.scene.fog as THREE.Fog | null;
    if (!f) return;
    if (this.fogRef !== f) {
      this.fogRef = f;
      this.fogBase = [f.near, f.far];
    }
    f.near = this.fogBase[0] + this.fogBoost;
    f.far = this.fogBase[1] + this.fogBoost;
  }

  // ---------------------------------------------------------------- events
  handle(events: GameEvent[]) {
    let attackDelay = 0;
    for (const e of events) {
      switch (e.t) {
        case 'spawn': {
          const model = new EnemyModel(e.enemy.kind, e.enemy.boss);
          model.object.rotation.y = -Math.PI / 2 + 0.45;
          const target = (e.enemy.boss || this.enemiesHaveBoss(e.enemy) ? BOSS_POS : SLOT_POS)[e.enemy.slot].clone();
          if (this.portrait) target.x *= 0.8;
          const spawn = target.clone().add(new THREE.Vector3(6 + e.enemy.slot * 0.8, 0, 0));
          model.object.position.copy(spawn);
          this.scene.add(model.object);
          this.enemies.set(e.enemy.id, { model, state: e.enemy, target, spawn, approach0: e.enemy.approach });
          if (e.enemy.boss) this.fx.ring(target.clone().setY(0.05), 0xff4040, 3, 1.2);
          break;
        }
        case 'heroAttack': {
          attackDelay = 0.17;
          this.hero.attack(e.ability === 'cleave');
          const col = this.weaponColor();
          this.later(0.15, () => this.fx.slash(this.heroPos().add(new THREE.Vector3(0.15, 0.75, 0)), e.ability === 'cleave' ? 0xffb347 : col, e.ability === 'cleave'));
          break;
        }
        case 'ability':
          if (e.id === 'whirlwind') {
            this.hero.whirlwind();
            for (let i = 0; i < 3; i++) this.later(0.15 + i * 0.28, () => this.fx.ring(this.heroPos().setY(0.4), 0xffd27a, 3.2, 0.4));
          } else if (e.id === 'secondWind') {
            this.hero.cast();
            this.fx.ring(this.heroPos().setY(0.05), 0x6fff8a, 2.2, 0.8);
            for (let i = 0; i < 30; i++)
              this.fx.particles.emit({ pos: this.heroPos().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, Math.random() * 0.5, (Math.random() - 0.5) * 0.9)), vel: new THREE.Vector3(0, 1.8, 0), color: 0x7dff9a, size: 0.22, life: 1, drag: 0.5, spread: 0.3 });
          }
          break;
        case 'enemyAttack': {
          const ev = this.enemies.get(e.enemy);
          ev?.model.attack();
          attackDelay = 0.2;
          break;
        }
        case 'damage': {
          const delay = e.heal ? 0 : attackDelay;
          this.later(delay, () => this.onDamage(e));
          break;
        }
        case 'enemyDeath': {
          const id = e.enemy;
          this.later(attackDelay + 0.02, () => this.killEnemy(id));
          break;
        }
        case 'loot': {
          const from = this.enemyPos(e.from);
          const r = e.item.rarity;
          const col = RARITY_HEX[r];
          this.later(attackDelay + 0.1, () => {
            if (r >= 2) this.fx.beam(from.clone(), col, r === 4 ? 6 : 3.5, r === 4 ? 2.2 : 1.4, r === 4 ? 0.9 : 0.5);
            if (r === 4) this.shake = Math.max(this.shake, 0.25);
            this.fx.lootOrb(from, () => this.heroPos(), col, r >= 3);
          });
          break;
        }
        case 'gold': {
          const from = this.enemyPos(e.from);
          this.later(attackDelay + 0.05, () => {
            this.fx.particles.burst(from.clone().add(new THREE.Vector3(0, 0.5, 0)), 0xffd34d, 8, 2.5, { size: 0.16, life: 0.6, gravity: -6, up: 2 });
            this.floatQueue.push({ world: from.clone().add(new THREE.Vector3(0, 0.3, 0)), text: `+${e.amount}g`, kind: 'gold' });
          });
          break;
        }
        case 'levelUp': {
          const p = this.heroPos();
          this.fx.beam(p.clone(), 0xffd76a, 5, 1.8, 1.1);
          this.fx.ring(p.clone().setY(0.05), 0xffd76a, 3.5, 1.0);
          this.fx.particles.burst(p.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xffe28a, 50, 4, { size: 0.25, life: 1.0, gravity: -2, up: 2 });
          break;
        }
        case 'heroDeath':
          this.hero.die();
          break;
        case 'heroRevive':
          this.hero.revive();
          for (const ev of this.enemies.values()) {
            this.scene.remove(ev.model.object);
            ev.model.dispose();
          }
          this.enemies.clear();
          this.fx.beam(this.heroPos(), 0xbfe4ff, 4, 1.4, 0.9);
          break;
        case 'zoneChange':
          this.later(0.55, () => this.setZone(e.zone));
          break;
        case 'equipChange':
          this.hero.setVisuals(this.game.appearance());
          break;
      }
    }
  }

  private enemiesHaveBoss(s: EnemyState) {
    for (const e of this.enemies.values()) if (e.state.boss && e.state.alive) return true;
    return s.boss;
  }

  private weaponColor() {
    const w = this.game.state.equipment.mainhand;
    if (!w || w.rarity < 2) return 0xffffff;
    return RARITY_HEX[w.rarity];
  }

  private onDamage(e: Extract<GameEvent, { t: 'damage' }>) {
    if (e.target === 'hero') {
      const p = this.heroPos().add(new THREE.Vector3(0, 1.95, 0));
      if (e.heal) {
        this.floatQueue.push({ world: p, text: `+${e.amount}`, kind: 'heal' });
      } else {
        this.hero.hit();
        this.floatQueue.push({ world: p, text: `-${e.amount}`, kind: 'heroDmg' });
        this.fx.particles.burst(this.heroPos().add(new THREE.Vector3(0.2, 0.7, 0)), 0xff5a4a, 6, 2, { size: 0.15, life: 0.4 });
      }
      return;
    }
    const ev = this.enemies.get(e.target);
    if (!ev) return;
    ev.model.hit();
    const h = this.enemyHeight(e.target);
    const p = ev.model.object.position.clone().add(new THREE.Vector3(-0.2, h * 0.55, 0));
    this.fx.particles.burst(p, e.crit ? 0xffd25a : 0xfff1d6, e.crit ? 18 : 8, e.crit ? 4.5 : 3, { size: e.crit ? 0.26 : 0.18, life: 0.4, gravity: -3 });
    this.floatQueue.push({ world: ev.model.object.position.clone().add(new THREE.Vector3(0, h + 0.2, 0)), text: `${e.amount}`, kind: e.crit ? 'crit' : 'dmg' });
    if (e.crit) this.shake = Math.max(this.shake, 0.08);
  }

  private killEnemy(id: number) {
    const ev = this.enemies.get(id);
    if (!ev) return;
    ev.model.die();
    const h = this.enemyHeight(id);
    const p = ev.model.object.position.clone().add(new THREE.Vector3(0, h * 0.5, 0));
    this.fx.particles.burst(p, ev.model.kind.accent, ev.model.boss ? 80 : 26, ev.model.boss ? 6 : 3.5, { size: 0.24, life: 0.8, gravity: -2, up: 1 });
    if (ev.model.boss) {
      this.shake = 0.35;
      this.fx.ring(ev.model.object.position.clone().setY(0.05), 0xffffff, 5, 0.8);
    }
    this.enemies.delete(id);
    this.dying.push(ev.model);
  }

  // ---------------------------------------------------------------- frame
  update(realDt: number) {
    const dt = Math.min(realDt, 0.1) * this.game.state.speed;
    this.time += dt;

    for (let i = this.delayed.length - 1; i >= 0; i--) {
      const d = this.delayed[i];
      d.t -= dt;
      if (d.t <= 0) {
        this.delayed.splice(i, 1);
        d.fn();
      }
    }

    const moving = this.game.phase === 'travel';
    const scroll = moving && !this.hero.dead ? dt * 3.2 : 0;
    this.world.update(dt, this.time, scroll);
    this.fx.particles.shift(-scroll);

    this.hero.update(dt, this.time, moving);

    for (const ev of this.enemies.values()) {
      const s = ev.state;
      const k = ev.approach0 > 0 ? 1 - Math.max(0, s.approach) / ev.approach0 : 1;
      const walking = s.approach > 0;
      ev.model.object.position.lerpVectors(ev.spawn, ev.target, Math.min(1, k));
      if (moving) ev.model.object.position.x -= scroll;
      ev.model.update(dt, walking);
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const m = this.dying[i];
      m.update(dt, false);
      m.object.position.x -= scroll;
      if (m.deathDone) {
        this.scene.remove(m.object);
        m.dispose();
        this.dying.splice(i, 1);
      }
    }

    this.fx.update(dt);

    // camera: gentle sway + shake
    this.shake = Math.max(0, this.shake - realDt * 1.2);
    const s = this.shake * this.shake * 1.2;
    this.camera.position.set(
      this.camBase.x + Math.sin(this.time * 0.3) * 0.15 + (Math.random() - 0.5) * s,
      this.camBase.y + (Math.random() - 0.5) * s,
      this.camBase.z,
    );
    this.camera.lookAt(this.camTarget);
  }

  render() {
    this.composer.render();
  }
}
