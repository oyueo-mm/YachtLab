/**
 * GACHA-CRANE capsule physics (cannon-es, the engine the dice already use). Purely visual: it moves capsules, never decides
 * anything. The pile is settled at start so it looks like a real machine, not a grid; the capsule that the claw holds is
 * carried by the claw and then dropped through the chute into the tray with real bounces.
 */
import * as CANNON from "cannon-es";
import { DIM, GUARD } from "./parts";

export type Hit = { kind: "capsule" | "floor" | "wall" | "ramp" | "tray" | "claw"; speed: number; id: number; x: number; y: number; z: number };
/** A settled pile: capsule index, position and orientation (GACHA-CRANE-4: the settle simulation took ~3.3 s of CPU per machine, so the result is baked, see pile-data.ts). */
export type PileState = readonly (readonly [id: number, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number])[];
export type Capsule = { id: number; body: CANNON.Body; color: number; held: boolean };

const G = -38;
const R = DIM.capsuleR;
export const TRAY_FLOOR_Y = DIM.trayY;
export const TRAY_Z0 = 3.6, TRAY_Z1 = 5.15;
export const CHUTE_X0 = DIM.chuteX - 1.0, CHUTE_X1 = DIM.chuteX + 1.0;

const MAX_SPEED = 8, MAX_SPIN = 16;

export class CranePhysics {
  world = new CANNON.World({ gravity: new CANNON.Vec3(0, G, 0) });
  capsules: Capsule[] = [];
  claw: CANNON.Body;
  private tags = new Map<number, Hit["kind"]>();
  private matCap = new CANNON.Material("capsule");
  private matFloor = new CANNON.Material("felt");
  private matRamp = new CANNON.Material("ramp");
  private matTray = new CANNON.Material("tray");
  private matWall = new CANNON.Material("wall");
  hits: Hit[] = [];
  private seed: number;
  private clawShapes = 4;
  private clawHead: { x: number; y: number; z: number } | null = null;

  constructor(seed: number, count: number, colorOf: (i: number) => number, pile?: PileState) {
    this.seed = seed >>> 0;
    const w = this.world;
    w.allowSleep = true; (w.solver as unknown as { iterations: number }).iterations = 12;
    const cm = (a: CANNON.Material, b: CANNON.Material, friction: number, restitution: number) => w.addContactMaterial(new CANNON.ContactMaterial(a, b, { friction, restitution }));
    // GACHA-CRANE-6: calmer contacts (less bounce, more grip) so a nudged capsule rolls and bumps like a real one instead of ricocheting across the pile
    cm(this.matCap, this.matCap, 0.34, 0.2);
    cm(this.matCap, this.matFloor, 0.7, 0.14);
    cm(this.matCap, this.matWall, 0.25, 0.18);
    cm(this.matCap, this.matRamp, 0.12, 0.34);
    cm(this.matCap, this.matTray, 0.5, 0.3);
    // static colliders
    const box = (hx: number, hy: number, hz: number, x: number, y: number, z: number, mat: CANNON.Material, tag: Hit["kind"], rotX = 0) => {
      const b = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) });
      b.position.set(x, y, z); if (rotX) b.quaternion.setFromEuler(rotX, 0, 0); w.addBody(b); this.tags.set(b.id, tag); return b;
    };
    const { halfW, halfD } = DIM; const hole0 = DIM.chuteX - 0.8, hole1 = DIM.chuteX + 0.8, hz0 = DIM.chuteZ - 0.8, hz1 = DIM.chuteZ + 0.8;
    box((hole0 + halfW) / 2, 0.5, halfD, (hole0 - halfW) / 2, -0.5, 0, this.matFloor, "floor");
    box((hole1 - hole0) / 2, 0.5, (hz0 + halfD) / 2, (hole0 + hole1) / 2, -0.5, (hz0 - halfD) / 2, this.matFloor, "floor");
    box((halfW - hole1) / 2, 0.5, halfD, (halfW + hole1) / 2, -0.5, 0, this.matFloor, "floor");
    // (no strip in front of the hole: the chute runs out under the front glass)
    box(0.5, 3.6, halfD + 1, -halfW - 0.5, 3.6, 0, this.matWall, "wall"); box(0.5, 3.6, halfD + 1, halfW + 0.5, 3.6, 0, this.matWall, "wall");
    box(halfW + 1, 3.6, 0.5, 0, 3.6, -halfD - 0.5, this.matWall, "wall"); box(halfW + 1, 3.6, 0.5, 0, 3.6, halfD + 0.5, this.matWall, "wall");
    box(halfW + 1, 0.5, halfD + 1, 0, DIM.topY + 1, 0, this.matWall, "wall");
    // chute walls and the back of the throat, the ramp, the tray and its lip
    box(0.15, 2, 3, CHUTE_X0 - 0.15 + 0.12, -2, 2.9, this.matWall, "wall"); box(0.15, 2, 3, CHUTE_X1 + 0.15 - 0.12, -2, 2.9, this.matWall, "wall");
    box(1.0, 2.5, 0.15, DIM.chuteX, -2.5, hz0 - 0.1, this.matWall, "wall");
    // GACHA-CRANE-5: the acrylic guard round the chute mouth (left and back sides; the glass front and the right wall close the other two). Capsules in the pile can no
    // longer roll or slide into the hole; only the one the claw lets go of, falling from above the rail, goes through.
    box(GUARD.t / 2, GUARD.h / 2, (halfD - GUARD.z) / 2, GUARD.x, GUARD.h / 2, (halfD + GUARD.z) / 2, this.matWall, "wall");
    box((halfW - GUARD.x) / 2, GUARD.h / 2, GUARD.t / 2, (halfW + GUARD.x) / 2, GUARD.h / 2, GUARD.z, this.matWall, "wall");
    // ramp: surface from (z = 0.8, y = -0.9) to (z = 3.9, y = TRAY_FLOOR_Y)
    const dz = 3.1, dy = TRAY_FLOOR_Y + 0.9; const ang = Math.atan2(-dy, dz); // positive: front end lower
    const len = Math.hypot(dz, dy);
    box(1.0, 0.1, len / 2, DIM.chuteX, (-0.9 + TRAY_FLOOR_Y) / 2 - 0.1 * Math.cos(ang), 0.8 + dz / 2, this.matRamp, "ramp", ang);
    box(1.0, 0.1, (TRAY_Z1 - 3.85) / 2, DIM.chuteX, TRAY_FLOOR_Y - 0.1, (TRAY_Z1 + 3.85) / 2, this.matTray, "tray");
    box(1.0, 0.4, 0.1, DIM.chuteX, TRAY_FLOOR_Y + 0.3, TRAY_Z1 + 0.1, this.matTray, "tray");
    box(0.1, 0.4, (TRAY_Z1 - 3.85) / 2, CHUTE_X0 + 0.1, TRAY_FLOOR_Y + 0.3, (TRAY_Z1 + 3.85) / 2, this.matTray, "tray"); box(0.1, 0.4, (TRAY_Z1 - 3.85) / 2, CHUTE_X1 - 0.1, TRAY_FLOOR_Y + 0.3, (TRAY_Z1 + 3.85) / 2, this.matTray, "tray");
    // claw: a kinematic head sphere plus three fingertip spheres (moved every frame)
    this.claw = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: this.matWall });
    this.claw.addShape(new CANNON.Sphere(0.34), new CANNON.Vec3(0, -0.4, 0));
    for (let i = 0; i < 3; i++) this.claw.addShape(new CANNON.Sphere(0.12), new CANNON.Vec3(0, -2, 0));
    this.claw.position.set(0, 30, 0); w.addBody(this.claw); this.tags.set(this.claw.id, "claw"); this.claw.collisionResponse = true;
    if (pile) this.restore(pile, colorOf); else this.populate(count, colorOf);
  }

  /** The pile as it rests now (used to bake pile-data.ts). */
  snapshot(): PileState { const r = (v: number) => Math.round(v * 1e5) / 1e5; return this.capsules.map((c) => [c.id, r(c.body.position.x), r(c.body.position.y), r(c.body.position.z), r(c.body.quaternion.x), r(c.body.quaternion.y), r(c.body.quaternion.z), r(c.body.quaternion.w)] as const); }
  /** Put capsules where a settled pile had them, asleep: no simulation at all. */
  private restore(pile: PileState, colorOf: (i: number) => number) {
    for (const [id, x, y, z, qx, qy, qz, qw] of pile) {
      const c = this.spawn(id, colorOf(id), x, y, z); c.body.quaternion.set(qx, qy, qz, qw);
      c.body.velocity.setZero(); c.body.angularVelocity.setZero(); c.body.sleep();
    }
    this.hits = [];
    this.world.step(1 / 60);
  }

  private rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }

  private spawn(i: number, color: number, x: number, y: number, z: number) {
    const body = new CANNON.Body({ mass: 1, material: this.matCap, shape: new CANNON.Sphere(R), linearDamping: 0.04, angularDamping: 0.16, allowSleep: true, sleepSpeedLimit: 0.2, sleepTimeLimit: 0.4 });
    body.position.set(x, y, z);
    body.quaternion.setFromEuler(this.rnd() * 6.28, this.rnd() * 6.28, this.rnd() * 6.28);
    this.world.addBody(body); this.tags.set(body.id, "capsule");
    body.addEventListener("collide", (e: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v < 0.9) return;
      const kind = this.tags.get(e.body.id) ?? "floor";
      this.hits.push({ kind, speed: v, id: i, x: body.position.x, y: body.position.y, z: body.position.z });
    });
    const c: Capsule = { id: i, body, color, held: false }; this.capsules.push(c); return c;
  }

  /** Drop capsules into the machine and let them settle (no rendering). Each one is placed where a falling ball would come to rest on the ones before it, so nothing starts overlapped. */
  private populate(count: number, colorOf: (i: number) => number) {
    const placed: [number, number, number][] = [];
    const bias = (): [number, number] => {
      for (let k = 0; k < 30; k++) { const x = (this.rnd() - 0.5) * 2 * (DIM.halfW - 0.55), z = (this.rnd() - 0.5) * 2 * (DIM.halfD - 0.55); if (!(x > DIM.chuteX - 1.5 && z > DIM.chuteZ - 1.5)) return [x, z]; }
      return [-1, -1];
    };
    const rest = (x: number, z: number) => { let y = R + 0.02; for (const [px, py, pz] of placed) { const d = Math.hypot(x - px, z - pz); if (d < 2 * R) y = Math.max(y, py + Math.sqrt(Math.max(0, 4 * R * R - d * d)) + 0.02); } return y; };
    for (let i = 0; i < count; i++) {
      // the pile leans toward the back and the left, a few deep: the claw's travel and the chute stay clear
      let best: [number, number, number] | null = null;
      for (let k = 0; k < 40; k++) {
        let [x, z] = bias(); if (this.rnd() < 0.6) { x = x * 0.62 - 0.5; z = z * 0.72 - 0.25; }
        const y = rest(x, z); if (!best || y < best[1] - 0.4 || (y <= 1.5 && this.rnd() < 0.35)) best = [x, y, z]; if (y <= 0.6 && k > 6) break;
      }
      const [x, y, z] = best!; placed.push([x, y, z]); this.spawn(i, colorOf(i), x, y, z);
    }
    this.hits = [];
    const settle = (maxSteps: number) => { for (let s = 0; s < maxSteps; s++) { this.world.step(1 / 60); if (s > 60 && s % 20 === 0 && this.capsules.every((c) => c.body.velocity.length() < 0.05 && c.body.angularVelocity.length() < 0.2)) break; } };
    const inZone = (c: Capsule) => c.body.position.y < -0.2 || (c.body.position.x > DIM.chuteX - 1.3 && c.body.position.z > DIM.chuteZ - 1.3);
    settle(900);
    // a capsule that rolled toward the chute goes back on top of the pile; the loop ends only when nothing is near the chute
    for (let pass = 0; pass < 8; pass++) {
      const strays = this.capsules.filter(inZone); if (!strays.length) break;
      for (const c of strays) { c.body.position.set(-2 + this.rnd() * 2.4, 3.2 + this.rnd(), -1.2 + this.rnd() * 1.6); c.body.velocity.setZero(); c.body.angularVelocity.setZero(); c.body.wakeUp(); }
      settle(600);
    }
    // one that still ends up there is simply taken out of the machine
    for (const c of this.capsules.slice()) if (inZone(c)) { this.world.removeBody(c.body); this.capsules.splice(this.capsules.indexOf(c), 1); }
    this.hits = [];
    for (const c of this.capsules) { c.body.velocity.setZero(); c.body.angularVelocity.setZero(); c.body.sleep(); }
    this.world.step(1 / 60);
  }

  /** Nearest capsule to a point, preferring the ones lying on top (the ones a claw can actually take). */
  pickTarget(x: number, z: number): Capsule | null {
    let best: Capsule | null = null, bestScore = Infinity;
    for (const c of this.capsules) {
      if (c.held || c.body.position.y < 0.2) continue;
      const dx = c.body.position.x - x, dz = c.body.position.z - z;
      if (c.body.position.x > DIM.chuteX - 1.15 && c.body.position.z > DIM.chuteZ - 1.15) continue; // too close to the chute edge to grip
      const score = Math.hypot(dx, dz) - c.body.position.y * 0.18;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  /** Fixed-step advance. `tips` = world positions of the three fingertips. */
  step(dt: number, head: { x: number; y: number; z: number }, tips: { x: number; y: number; z: number }[]) {
    const c = this.claw;
    // OWNER-FEEDBACK-1216 §9: the claw is kinematic, so cannon moves it by velocity*dt in every inner step. The old code set position = head and
    // velocity = (head - lastPosition)/dt, but lastPosition was already pushed along by the previous frame's inner steps; that fed back, and the claw's
    // velocity swung to +-1500 and its inner steps jumped 12-25 units (a slow first frame sent the whole pile flying). Now every inner step moves the claw by
    // exactly its share of the way to the head, with the matching velocity, so it ends on the head and a capsule it touches gets the claw's real speed.
    const prev = this.clawHead; const jump = !prev || Math.hypot(head.x - prev.x, head.y - prev.y, head.z - prev.z) > 6; // first frame, or a deliberate teleport (the +40 parking offset)
    for (let i = 0; i < 3; i++) { const t = tips[i]; if (t) c.shapeOffsets[i + 1].set(t.x - head.x, t.y - head.y, t.z - head.z); }
    c.updateBoundingRadius();
    const from = jump ? head : prev!; this.clawHead = { x: head.x, y: head.y, z: head.z };
    const n = Math.max(1, Math.min(8, Math.ceil(dt * 120))), h = dt / n;
    for (let i = 1; i <= n; i++) {
      const f = i / n, tx = from.x + (head.x - from.x) * f, ty = from.y + (head.y - from.y) * f, tz = from.z + (head.z - from.z) * f;
      if (i === 1) c.position.set(from.x, from.y, from.z);
      c.velocity.set((tx - c.position.x) / h, (ty - c.position.y) / h, (tz - c.position.z) / h); c.aabbNeedsUpdate = true;
      this.world.step(h);
    }
    c.position.set(head.x, head.y, head.z); c.velocity.setZero();
    for (const k of this.capsules) {
      if (k.held || k === this.delivering) continue; const v = k.body.velocity, w = k.body.angularVelocity;
      const sp = v.length(); if (sp > MAX_SPEED) v.scale(MAX_SPEED / sp, v); const sw = w.length(); if (sw > MAX_SPIN) w.scale(MAX_SPIN / sw, w);
    }
    this.rescueStrays();
    // anything that has gone into the chute keeps rolling (no sleeping on the ramp)
    for (const k of this.capsules) { const p = k.body.position; if (p.y < 0.1 && p.x > DIM.chuteX - 1.2 && p.z > DIM.chuteZ - 1.2 && k.body.allowSleep) { k.body.allowSleep = false; k.body.wakeUp(); } }
  }

  /** The one capsule the claw let go of on purpose: the only one allowed into the chute. */
  delivering: Capsule | null = null;
  /** A capsule that got into the chute without being delivered (a rare bounce) goes back on top of the pile: nothing is lost or counted, and the result never depends on it. */
  rescueStrays(): number {
    let n = 0;
    for (const c of this.capsules) {
      const p = c.body.position; if (c.held || c === this.delivering) continue;
      if (p.y < 0.1 && p.x > DIM.chuteX - 1.3 && p.z > DIM.chuteZ - 1.3) {
        c.body.position.set(-2 + this.rnd() * 2.4, 3.2 + this.rnd(), -1.2 + this.rnd() * 1.6); c.body.velocity.setZero(); c.body.angularVelocity.setZero(); c.body.allowSleep = true; c.body.wakeUp(); n++;
      }
    }
    return n;
  }
  hold(c: Capsule) { c.held = true; c.body.type = CANNON.Body.KINEMATIC; c.body.collisionResponse = false; c.body.velocity.setZero(); c.body.angularVelocity.setZero(); c.body.updateMassProperties(); }
  place(c: Capsule, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0) { c.body.position.set(x, y, z); c.body.velocity.set(vx, vy, vz); c.body.wakeUp(); }
  release(c: Capsule) { this.delivering = c; c.held = false; c.body.allowSleep = false; c.body.linearDamping = 0.3; c.body.angularDamping = 0.55; c.body.type = CANNON.Body.DYNAMIC; c.body.collisionResponse = true; c.body.mass = 1; c.body.updateMassProperties(); c.body.wakeUp(); c.body.angularVelocity.set(1.2, 0.4, -0.8); }
  /** True once the capsule lies in the prize tray and has (nearly) stopped. */
  inTray(c: Capsule) { const p = c.body.position; return p.z > TRAY_Z0 && p.y < TRAY_FLOOR_Y + 0.9 && c.body.velocity.length() < 0.35; }
  dispose() { this.world.bodies.slice().forEach((b) => this.world.removeBody(b)); this.capsules = []; }
}
