// Thin adapters: the same two scenarios (dice throw, capsule pile) on cannon-es, Rapier and Jolt.
// Each adapter's `dice(scn)` / `crane(list)` returns { step(dt), read(), dispose() }.
import * as CANNON from "cannon-es";
import { DICE_PROFILE as D, CRANE as C, chamferedCubePoints } from "./scenario.mjs";

/* ------------------------------------------------------------------ cannon-es (production engine) ------------------------------------------------------------------ */
function cannonHull(c) {
  // identical construction to chamferedCube() in src/dice3d/physics.ts
  const h = 0.5, verts = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    verts.push(new CANNON.Vec3(sx * (h - c), sy * h, sz * h), new CANNON.Vec3(sx * h, sy * (h - c), sz * h), new CANNON.Vec3(sx * h, sy * h, sz * (h - c)));
  }
  const normals = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) normals.push([sx / Math.sqrt(3), sy / Math.sqrt(3), sz / Math.sqrt(3)]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const faces = [];
  for (const n of normals) {
    const d = Math.max(...verts.map((v) => v.x * n[0] + v.y * n[1] + v.z * n[2]));
    const on = verts.map((v, i) => [i, v.x * n[0] + v.y * n[1] + v.z * n[2]]).filter(([, k]) => k > d - 1e-6).map(([i]) => i);
    const cx = on.reduce((a, i) => a + verts[i].x, 0) / on.length, cy = on.reduce((a, i) => a + verts[i].y, 0) / on.length, cz = on.reduce((a, i) => a + verts[i].z, 0) / on.length;
    const u = Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]);
    const ul = Math.hypot(...u);
    const uu = [u[0] / ul, u[1] / ul, u[2] / ul], vv = cross(n, uu);
    on.sort((a, b) => {
      const pa = [verts[a].x - cx, verts[a].y - cy, verts[a].z - cz], pb = [verts[b].x - cx, verts[b].y - cy, verts[b].z - cz];
      return Math.atan2(dot(pa, vv), dot(pa, uu)) - Math.atan2(dot(pb, vv), dot(pb, uu));
    });
    faces.push(on);
  }
  return new CANNON.ConvexPolyhedron({ vertices: verts, faces });
}

export const cannon = {
  name: "cannon-es",
  async init() { return 0; },
  dice(scn) {
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -D.gravity, 0) });
    world.allowSleep = false;
    world.solver.iterations = 14; // production value
    const dieMat = new CANNON.Material("die"), floorMat = new CANNON.Material("floor"), wallMat = new CANNON.Material("wall");
    world.addContactMaterial(new CANNON.ContactMaterial(dieMat, floorMat, { ...D.floor }));
    world.addContactMaterial(new CANNON.ContactMaterial(dieMat, wallMat, { ...D.wall }));
    world.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { ...D.dice }));
    const floor = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(floor);
    for (const [x, z, yaw] of [[0, 0, Math.PI / 2], [scn.W, 0, -Math.PI / 2], [0, 0, 0], [0, scn.H, Math.PI]]) {
      const w = new CANNON.Body({ mass: 0, material: wallMat, shape: new CANNON.Plane() });
      w.position.set(x, 0, z); w.quaternion.setFromEuler(0, yaw, 0); world.addBody(w);
    }
    const shape = cannonHull(D.chamfer);
    const bodies = scn.dice.map((d) => {
      const b = new CANNON.Body({ mass: 1, material: dieMat, shape, linearDamping: D.linDamp, angularDamping: D.angDamp });
      b.position.set(...d.p); b.quaternion.set(...d.q); b.velocity.set(...d.v); b.angularVelocity.set(...d.w);
      world.addBody(b); return b;
    });
    return {
      step(dt) { world.step(dt, dt, 1); },
      read() { return bodies.map((b) => ({ p: [b.position.x, b.position.y, b.position.z], q: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], v: [b.velocity.x, b.velocity.y, b.velocity.z], w: [b.angularVelocity.x, b.angularVelocity.y, b.angularVelocity.z] })); },
      dispose() {},
    };
  },
  crane(list) {
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -C.gravity, 0) });
    world.allowSleep = true; world.solver.iterations = 8;
    const mc = new CANNON.Material("cap"), mf = new CANNON.Material("floor"), mw = new CANNON.Material("wall");
    world.addContactMaterial(new CANNON.ContactMaterial(mc, mc, { ...C.cap })); world.addContactMaterial(new CANNON.ContactMaterial(mc, mf, { ...C.floor })); world.addContactMaterial(new CANNON.ContactMaterial(mc, mw, { ...C.wall }));
    const box = (hx, hy, hz, x, y, z, m) => { const b = new CANNON.Body({ mass: 0, material: m, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) }); b.position.set(x, y, z); world.addBody(b); };
    box(C.halfW + 1, 0.5, C.halfD + 1, 0, -0.5, 0, mf);
    box(0.5, 20, C.halfD + 1, -C.halfW - 0.5, 20, 0, mw); box(0.5, 20, C.halfD + 1, C.halfW + 0.5, 20, 0, mw);
    box(C.halfW + 1, 20, 0.5, 0, 20, -C.halfD - 0.5, mw); box(C.halfW + 1, 20, 0.5, 0, 20, C.halfD + 0.5, mw);
    const claw = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: mw });
    claw.addShape(new CANNON.Sphere(0.34), new CANNON.Vec3(0, -0.4, 0)); for (let i = 0; i < 3; i++) claw.addShape(new CANNON.Sphere(0.12), new CANNON.Vec3(0, -2, 0));
    claw.position.set(0, 30, 0); world.addBody(claw);
    const bodies = list.map((c) => { const b = new CANNON.Body({ mass: 1, material: mc, shape: new CANNON.Sphere(C.R), linearDamping: 0.04, angularDamping: 0.16, allowSleep: true, sleepSpeedLimit: 0.2, sleepTimeLimit: 0.4 }); b.position.set(...c.p); b.quaternion.set(...c.q); world.addBody(b); return b; });
    return {
      step(dt, i) { if (i != null && i >= 120) { claw.position.set(Math.sin((i - 120) / 40) * 3, Math.max(1.5, 7 - (i - 120) * 0.05), 0); } world.step(dt, dt, 1); },
      read() { return bodies.map((b) => ({ p: [b.position.x, b.position.y, b.position.z], asleep: b.sleepState === 2 })); },
      dispose() {},
    };
  },
};

/* ------------------------------------------------------------------ Rapier ------------------------------------------------------------------ */
export function makeRapier(RAPIER) {
  const flat = (pts) => { const a = new Float32Array(pts.length * 3); pts.forEach((p, i) => a.set(p, i * 3)); return a; };
  return {
    name: "rapier3d-compat",
    async init() { const t = performance.now(); await RAPIER.init(); return performance.now() - t; },
    dice(scn) {
      const world = new RAPIER.World({ x: 0, y: -D.gravity, z: 0 });
      world.integrationParameters.dt = D.dt;
      world.integrationParameters.numSolverIterations = 8; // default 4; cannon uses 14 Gauss-Seidel iterations
      // static room: floor + 4 walls as thick slabs
      const fixed = (x, y, z) => world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
      const room = [[scn.W / 2, -5, scn.H / 2, scn.W, 5, scn.H, D.floor], [-5, 10, scn.H / 2, 5, 20, scn.H, D.wall], [scn.W + 5, 10, scn.H / 2, 5, 20, scn.H, D.wall], [scn.W / 2, 10, -5, scn.W, 20, 5, D.wall], [scn.W / 2, 10, scn.H + 5, scn.W, 20, 5, D.wall]];
      for (const [x, y, z, hx, hy, hz, m] of room) world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(m.friction).setRestitution(m.restitution).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max), fixed(x, y, z));
      const pts = flat(chamferedCubePoints(D.chamfer));
      const bodies = scn.dice.map((d) => {
        const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...d.p).setRotation({ x: d.q[0], y: d.q[1], z: d.q[2], w: d.q[3] }).setLinvel(...d.v).setAngvel({ x: d.w[0], y: d.w[1], z: d.w[2] }).setLinearDamping(D.linDamp).setAngularDamping(D.angDamp).setCanSleep(false));
        world.createCollider(RAPIER.ColliderDesc.convexHull(pts).setDensity(1).setFriction(D.dice.friction).setRestitution(D.dice.restitution).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max), b);
        return b;
      });
      return {
        step() { world.step(); },
        read() { return bodies.map((b) => { const t = b.translation(), q = b.rotation(), v = b.linvel(), w = b.angvel(); return { p: [t.x, t.y, t.z], q: [q.x, q.y, q.z, q.w], v: [v.x, v.y, v.z], w: [w.x, w.y, w.z] }; }); },
        dispose() { world.free(); },
      };
    },
    crane(list) {
      const world = new RAPIER.World({ x: 0, y: -C.gravity, z: 0 });
      world.integrationParameters.dt = C.dt; world.integrationParameters.numSolverIterations = 8;
      const rule = (d, m) => d.setFriction(m.friction).setRestitution(m.restitution).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
      const fixedBox = (hx, hy, hz, x, y, z, m) => world.createCollider(rule(RAPIER.ColliderDesc.cuboid(hx, hy, hz), m).setTranslation(x, y, z));
      fixedBox(C.halfW + 1, 0.5, C.halfD + 1, 0, -0.5, 0, C.floor);
      fixedBox(0.5, 20, C.halfD + 1, -C.halfW - 0.5, 20, 0, C.wall); fixedBox(0.5, 20, C.halfD + 1, C.halfW + 0.5, 20, 0, C.wall);
      fixedBox(C.halfW + 1, 20, 0.5, 0, 20, -C.halfD - 0.5, C.wall); fixedBox(C.halfW + 1, 20, 0.5, 0, 20, C.halfD + 0.5, C.wall);
      const claw = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 30, 0));
      world.createCollider(rule(RAPIER.ColliderDesc.ball(0.34).setTranslation(0, -0.4, 0), C.wall), claw);
      for (let i = 0; i < 3; i++) world.createCollider(rule(RAPIER.ColliderDesc.ball(0.12).setTranslation(0, -2, 0), C.wall), claw);
      const bodies = list.map((c) => { const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...c.p).setRotation({ x: c.q[0], y: c.q[1], z: c.q[2], w: c.q[3] }).setLinearDamping(0.04).setAngularDamping(0.16).setCanSleep(true)); world.createCollider(rule(RAPIER.ColliderDesc.ball(C.R), C.cap), b); return b; });
      return {
        step(dt, i) { if (i != null && i >= 120) claw.setNextKinematicTranslation({ x: Math.sin((i - 120) / 40) * 3, y: Math.max(1.5, 7 - (i - 120) * 0.05), z: 0 }); world.step(); },
        read() { return bodies.map((b) => { const t = b.translation(); return { p: [t.x, t.y, t.z], asleep: b.isSleeping() }; }); },
        dispose() { world.free(); },
      };
    },
  };
}

/* ------------------------------------------------------------------ Jolt (JoltPhysics.js) ------------------------------------------------------------------ */
export function makeJolt(initJolt, label = "jolt-physics") {
  let Jolt = null;
  const L_STATIC = 0, L_MOVING = 1;
  function setupInterface() {
    const settings = new Jolt.JoltSettings();
    const filter = new Jolt.ObjectLayerPairFilterTable(2);
    filter.EnableCollision(L_STATIC, L_MOVING); filter.EnableCollision(L_MOVING, L_MOVING);
    const BP_STATIC = new Jolt.BroadPhaseLayer(0), BP_MOVING = new Jolt.BroadPhaseLayer(1);
    const bp = new Jolt.BroadPhaseLayerInterfaceTable(2, 2);
    bp.MapObjectToBroadPhaseLayer(L_STATIC, BP_STATIC); bp.MapObjectToBroadPhaseLayer(L_MOVING, BP_MOVING);
    settings.mObjectLayerPairFilter = filter;
    settings.mBroadPhaseLayerInterface = bp;
    settings.mObjectVsBroadPhaseLayerFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(settings.mBroadPhaseLayerInterface, 2, settings.mObjectLayerPairFilter, 2);
    return new Jolt.JoltInterface(settings);
  }
  const V = (x, y, z) => new Jolt.Vec3(x, y, z);
  const mkBody = (bi, shape, p, q, motion, layer, mat, extra = {}) => {
    const bcs = new Jolt.BodyCreationSettings(shape, new Jolt.RVec3(...p), new Jolt.Quat(...(q || [0, 0, 0, 1])), motion, layer);
    bcs.mFriction = mat.friction; bcs.mRestitution = mat.restitution;
    if (extra.lin != null) bcs.mLinearDamping = extra.lin; if (extra.ang != null) bcs.mAngularDamping = extra.ang;
    if (extra.noSleep) bcs.mAllowSleeping = false;
    if (extra.motionQuality) bcs.mMotionQuality = extra.motionQuality;
    const body = bi.CreateBody(bcs); Jolt.destroy(bcs);
    bi.AddBody(body.GetID(), motion === Jolt.EMotionType_Static ? Jolt.EActivation_DontActivate : Jolt.EActivation_Activate);
    return body;
  };
  return {
    name: label,
    async init() { const t = performance.now(); Jolt = await initJolt(); return performance.now() - t; },
    dice(scn) {
      const ji = setupInterface(); const ps = ji.GetPhysicsSystem(), bi = ps.GetBodyInterface();
      ps.SetGravity(V(0, -D.gravity, 0));
      const s = ps.GetPhysicsSettings(); s.mNumVelocitySteps = 10; s.mNumPositionSteps = 2; ps.SetPhysicsSettings(s);
      const slab = (x, y, z, hx, hy, hz, m) => mkBody(bi, new Jolt.BoxShape(V(hx, hy, hz), 0.05), [x, y, z], null, Jolt.EMotionType_Static, L_STATIC, m);
      slab(scn.W / 2, -5, scn.H / 2, scn.W, 5, scn.H, D.floor); slab(-5, 10, scn.H / 2, 5, 20, scn.H, D.wall); slab(scn.W + 5, 10, scn.H / 2, 5, 20, scn.H, D.wall); slab(scn.W / 2, 10, -5, scn.W, 20, 5, D.wall); slab(scn.W / 2, 10, scn.H + 5, scn.W, 20, 5, D.wall);
      const hs = new Jolt.ConvexHullShapeSettings(); for (const p of chamferedCubePoints(D.chamfer)) hs.mPoints.push_back(V(...p)); hs.mMaxConvexRadius = 0.02;
      const shape = hs.Create().Get();
      const bodies = scn.dice.map((d) => {
        const b = mkBody(bi, shape, d.p, d.q, Jolt.EMotionType_Dynamic, L_MOVING, D.dice, { lin: D.linDamp, ang: D.angDamp, noSleep: true, motionQuality: Jolt.EMotionQuality_LinearCast });
        b.SetLinearVelocity(V(...d.v)); b.SetAngularVelocity(V(...d.w)); return b;
      });
      return {
        step(dt) { ji.Step(dt, 1); },
        read() { return bodies.map((b) => { const p = b.GetPosition(), q = b.GetRotation(), v = b.GetLinearVelocity(), w = b.GetAngularVelocity(); return { p: [p.GetX(), p.GetY(), p.GetZ()], q: [q.GetX(), q.GetY(), q.GetZ(), q.GetW()], v: [v.GetX(), v.GetY(), v.GetZ()], w: [w.GetX(), w.GetY(), w.GetZ()] }; }); },
        dispose() { Jolt.destroy(ji); },
      };
    },
    crane(list) {
      const ji = setupInterface(); const ps = ji.GetPhysicsSystem(), bi = ps.GetBodyInterface();
      ps.SetGravity(V(0, -C.gravity, 0));
      const s = ps.GetPhysicsSettings(); s.mNumVelocitySteps = 8; s.mNumPositionSteps = 2; ps.SetPhysicsSettings(s);
      const slab = (hx, hy, hz, x, y, z, m) => mkBody(bi, new Jolt.BoxShape(V(hx, hy, hz), 0.05), [x, y, z], null, Jolt.EMotionType_Static, L_STATIC, m);
      slab(C.halfW + 1, 0.5, C.halfD + 1, 0, -0.5, 0, C.floor); slab(0.5, 20, C.halfD + 1, -C.halfW - 0.5, 20, 0, C.wall); slab(0.5, 20, C.halfD + 1, C.halfW + 0.5, 20, 0, C.wall); slab(C.halfW + 1, 20, 0.5, 0, 20, -C.halfD - 0.5, C.wall); slab(C.halfW + 1, 20, 0.5, 0, 20, C.halfD + 0.5, C.wall);
      const cs = new Jolt.StaticCompoundShapeSettings();
      cs.AddShape(V(0, -0.4, 0), new Jolt.Quat(0, 0, 0, 1), new Jolt.SphereShapeSettings(0.34)); for (let i = 0; i < 3; i++) cs.AddShape(V(0, -2, 0), new Jolt.Quat(0, 0, 0, 1), new Jolt.SphereShapeSettings(0.12));
      const claw = mkBody(bi, cs.Create().Get(), [0, 30, 0], null, Jolt.EMotionType_Kinematic, L_MOVING, C.wall);
      const sphere = new Jolt.SphereShape(C.R);
      const bodies = list.map((c) => mkBody(bi, sphere, c.p, c.q, Jolt.EMotionType_Dynamic, L_MOVING, C.cap, { lin: 0.04, ang: 0.16 }));
      return {
        step(dt, i) { if (i != null && i >= 120) bi.MoveKinematic(claw.GetID(), new Jolt.RVec3(Math.sin((i - 120) / 40) * 3, Math.max(1.5, 7 - (i - 120) * 0.05), 0), new Jolt.Quat(0, 0, 0, 1), dt); ji.Step(dt, 1); },
        read() { return bodies.map((b) => { const p = b.GetPosition(); return { p: [p.GetX(), p.GetY(), p.GetZ()], asleep: !b.IsActive() }; }); },
        dispose() { Jolt.destroy(ji); },
      };
    },
  };
}
