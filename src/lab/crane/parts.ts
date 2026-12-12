/**
 * GACHA-CRANE machine model. Every part is modelled the way the real thing is made: extruded side profiles with bevels
 * for the cabinet, a lathe-turned joystick boot and button bezel, an I-beam gantry on wheeled end carriages, a three-finger
 * claw whose tapered fingers are driven by a sliding collar and link rods (the link lengths are solved each frame, so the
 * mechanism stays connected at every opening angle). Units: 1 = about 10 cm. +x right, +y up, +z toward the player.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { backPanelTexture, marqueeTexture, type Mats } from "./materials";

export const DIM = {
  /** inner play area half extents and the prize floor height */
  halfW: 3.1, halfD: 2.3, floorY: 0,
  /** carriage travel limits of the claw centre */
  limX: 2.45, limZ: 1.75,
  railY: 6.0, topY: 6.7,
  /** chute (hole in the prize floor) centre and half size */
  chuteX: 2.15, chuteZ: 1.5, chuteHalf: 0.8,
  capsuleR: 0.5,
  deckFrontZ: 3.9, deckBackZ: 2.75, deckFrontY: -0.55, trayY: -2.05,
} as const;
/** The chute guard (physics and look share it): wall centre lines x / z, height, thickness. Taller than a three-deep pile, but lower than a capsule the claw carries (its bottom passes at ~3.1), so nothing bounces over it and the carried capsule still clears it. */
export const GUARD = { x: DIM.chuteX - DIM.chuteHalf - 0.08, z: DIM.chuteZ - DIM.chuteHalf - 0.08, h: 2.6, t: 0.08 };
export const DECK_TILT = Math.atan2(0 - DIM.deckFrontY, DIM.deckFrontZ - DIM.deckBackZ);
/** Point on the sloped control deck at depth z. */
export const deckY = (z: number) => DIM.deckFrontY + (DIM.deckFrontZ - z) * Math.tan(DECK_TILT);

type Disposable = { dispose: () => void };
const bevelMesh = (shape: THREE.Shape, depth: number, bevel: number, mat: THREE.Material, curve = 10) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: curve });
  g.translate(0, 0, -depth / 2); return new THREE.Mesh(g, mat);
};
function roundedRectShape(w: number, h: number, r: number, x0 = 0, y0 = 0) {
  const s = new THREE.Shape(); const x = x0 - w / 2, y = y0 - h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
const roundedHole = (w: number, h: number, r: number, x0: number, y0: number) => { const p = roundedRectShape(w, h, r, x0, y0); return new THREE.Path(p.getPoints(8).reverse()); };
const shadow = (o: THREE.Object3D, cast = true, receive = true) => { o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = cast; m.receiveShadow = receive; } }); return o; };

export type Cabinet = { group: THREE.Group; chuteMouth: THREE.Vector3; trayFloorY: number; keyLight: THREE.SpotLight; flap: THREE.Mesh; dispose: () => void };

/** The cabinet: lower body with sloped control deck and prize chute, the glass cage, the marquee header. */
export function buildCabinet(m: Mats, low: boolean): Cabinet {
  const g = new THREE.Group(); const own: Disposable[] = [];
  const addMesh = (mesh: THREE.Mesh) => { own.push(mesh.geometry); g.add(mesh); return mesh; };
  const W = 7.5;

  // --- lower body ---------------------------------------------------------------------------------------------
  const side = new THREE.Shape(); // (-z, y): extruded along local z then turned so the extrusion runs along x
  const pts: [number, number][] = [[3.0, -2.6], [-DIM.deckFrontZ, -2.6], [-DIM.deckFrontZ, DIM.deckFrontY], [-DIM.deckBackZ, 0], [3.0, 0]];
  side.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(([x, y]) => side.lineTo(x, y)); side.closePath();
  for (const sx of [-1, 1]) {
    const geo = new THREE.ExtrudeGeometry(side, { depth: 0.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
    geo.translate(0, 0, -0.15); geo.rotateY(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, m.paint); mesh.position.x = sx * (W / 2 - 0.15); addMesh(mesh);
  }
  const back = new THREE.Mesh(new RoundedBoxGeometry(W - 0.4, 2.6, 0.3, 2, 0.04), m.paint); back.position.set(0, -1.3, -2.85); addMesh(back);
  // front face with the prize opening
  const frontShape = roundedRectShape(W - 0.5, 2.05, 0.1, 0, 0);
  const holeW = 1.85, holeH = 1.4, holeX = 2.15, holeY = -0.025;
  frontShape.holes.push(roundedHole(holeW, holeH, 0.14, holeX, holeY));
  const front = bevelMesh(frontShape, 0.16, 0.03, m.paint); front.position.set(0, -1.575, DIM.deckFrontZ - 0.08); addMesh(front);
  // sloped control deck
  const deckLen = Math.hypot(DIM.deckFrontZ - DIM.deckBackZ, DIM.deckFrontY);
  const deck = new THREE.Mesh(new RoundedBoxGeometry(W - 0.5, 0.22, deckLen + 0.1, 3, 0.07), m.paint);
  deck.position.set(0, (DIM.deckFrontY + 0) / 2 - 0.08, (DIM.deckFrontZ + DIM.deckBackZ) / 2 - 0.02); deck.rotation.x = DECK_TILT; addMesh(deck);
  // brass front lip along the deck edge and a kick plate
  const lip = new THREE.Mesh(new RoundedBoxGeometry(W - 0.4, 0.12, 0.16, 2, 0.04), m.brass); lip.position.set(0, DIM.deckFrontY + 0.02, DIM.deckFrontZ + 0.06); addMesh(lip);
  const kick = new THREE.Mesh(new RoundedBoxGeometry(W - 0.2, 0.34, 7.0, 2, 0.05), m.paintDark); kick.position.set(0, -2.72, 0.45); addMesh(kick); // plinth under the whole body
  // prize floor (felt) with a rounded opening - the chute
  const floorShape = roundedRectShape(2 * DIM.halfW + 0.4, 2 * DIM.halfD + 0.4, 0.12, 0, 0);
  floorShape.holes.push(roundedHole(2 * DIM.chuteHalf, 2 * DIM.chuteHalf, 0.38, DIM.chuteX, -DIM.chuteZ)); // shape y = -world z
  const floorGeo = new THREE.ExtrudeGeometry(floorShape, { depth: 0.22, bevelEnabled: false, curveSegments: 12 });
  floorGeo.rotateX(-Math.PI / 2); // shape y -> world -z ; extrusion -> world +y
  floorGeo.translate(0, -0.22, 0);
  const floor = new THREE.Mesh(floorGeo, m.felt); addMesh(floor);
  // chute bezel (chrome) and the dark throat below it
  const bezelOuter = roundedRectShape(2 * DIM.chuteHalf + 0.34, 2 * DIM.chuteHalf + 0.34, 0.46, 0, 0);
  bezelOuter.holes.push(roundedHole(2 * DIM.chuteHalf, 2 * DIM.chuteHalf, 0.38, 0, 0));
  const bezelGeo = new THREE.ExtrudeGeometry(bezelOuter, { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 10 });
  bezelGeo.rotateX(-Math.PI / 2);
  const bezel = new THREE.Mesh(bezelGeo, m.chrome); bezel.position.set(DIM.chuteX, 0.0, DIM.chuteZ); addMesh(bezel);
  // GACHA-CRANE-5: clear acrylic guard on the pile sides of the chute with a chrome top rail and two posts, so the capsules cannot all pour into the hole
  {
    const { x: gx, z: gz, h: gh, t: gt } = GUARD; const lenZ = DIM.halfD - gz, lenX = DIM.halfW - gx;
    const panel = (w: number, d: number, px: number, pz: number) => {
      const pane = new THREE.Mesh(new RoundedBoxGeometry(w, gh, d, 2, 0.02), m.glass); pane.position.set(px, gh / 2, pz); addMesh(pane);
      const rail = new THREE.Mesh(new RoundedBoxGeometry(w + (d < w ? 0 : 0.06), 0.07, d + (d < w ? 0.06 : 0), 2, 0.025), m.chrome); rail.position.set(px, gh + 0.02, pz); addMesh(rail);
    };
    panel(gt, lenZ, gx, (DIM.halfD + gz) / 2); panel(lenX, gt, (DIM.halfW + gx) / 2, gz);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, gh + 0.1, 12), m.chrome); post.position.set(gx, (gh + 0.1) / 2, gz); addMesh(post);
  }
  const throat = new THREE.Mesh(new THREE.BoxGeometry(2 * DIM.chuteHalf, 1.9, 2 * DIM.chuteHalf), m.darkVoid); throat.position.set(DIM.chuteX, -1.17, DIM.chuteZ); addMesh(throat);
  // the ramp inside the body (the capsule rolls down it to the tray opening)
  const rdz = 3.1, rdy = DIM.trayY + 0.9, rang = Math.atan2(-rdy, rdz);
  const ramp = new THREE.Mesh(new RoundedBoxGeometry(2 * DIM.chuteHalf, 0.12, Math.hypot(rdz, rdy) + 0.2, 2, 0.03), m.paintDark);
  ramp.position.set(DIM.chuteX, (-0.9 + DIM.trayY) / 2 - 0.06, 0.8 + rdz / 2); ramp.rotation.x = rang; addMesh(ramp);
  // prize tray: a shallow dish that stands out of the front opening
  const trayShape = roundedRectShape(holeW + 0.2, 1.3, 0.2, 0, 0);
  const tray = bevelMesh(trayShape, 0.1, 0.05, m.aluminum, 8); tray.rotation.x = -Math.PI / 2; tray.position.set(holeX, DIM.trayY - 0.1, DIM.deckFrontZ + 0.62); addMesh(tray);
  const trayLip = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 24, Math.PI), m.chrome); trayLip.visible = false; own.push(trayLip.geometry);
  // rubber flap hanging inside the opening, swings when a capsule passes
  const flapGeo = new THREE.PlaneGeometry(holeW - 0.16, holeH * 0.62, 1, 6); flapGeo.translate(0, -holeH * 0.31, 0); own.push(flapGeo);
  const flap = new THREE.Mesh(flapGeo, m.flap); flap.position.set(holeX, -1.6 + holeH / 2 - 0.06, DIM.deckFrontZ - 0.12); g.add(flap);
  const flapBar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, holeW - 0.1, 12), m.chrome); flapBar.rotation.z = Math.PI / 2; flapBar.position.copy(flap.position); addMesh(flapBar);
  // opening frame (chrome)
  const frameShape = roundedRectShape(holeW + 0.22, holeH + 0.22, 0.2, 0, 0); frameShape.holes.push(roundedHole(holeW, holeH, 0.14, 0, 0));
  const frame = bevelMesh(frameShape, 0.05, 0.025, m.chrome, 8); frame.position.set(holeX, -1.575 + holeY, DIM.deckFrontZ + 0.03); addMesh(frame);
  // ventilation louvres on the lower front, left of the opening
  for (let i = 0; i < 6; i++) { const lv = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.045, 0.05, 1, 0.02), m.paintDark); lv.position.set(-1.6, -2.05 + i * 0.12 + 0.0, DIM.deckFrontZ + 0.08); addMesh(lv); }

  // --- the glass cage -------------------------------------------------------------------------------------------
  const postX = W / 2 - 0.25, postZ = 2.5;
  const postGeo = new RoundedBoxGeometry(0.36, DIM.topY, 0.36, 3, 0.07); own.push(postGeo);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = new THREE.Mesh(postGeo, m.aluminum); p.position.set(sx * postX, DIM.topY / 2, sz * postZ); g.add(p);
    const inlay = new THREE.Mesh(new RoundedBoxGeometry(0.06, DIM.topY - 0.5, 0.05, 1, 0.02), m.brass); inlay.position.set(sx * postX - sx * 0.0, DIM.topY / 2, sz * postZ + sz * 0.19); addMesh(inlay);
  }
  const paneH = DIM.topY - 0.05;
  const paneFront = new THREE.Mesh(new THREE.PlaneGeometry(2 * postX - 0.36, paneH), m.glass); paneFront.position.set(0, paneH / 2, postZ + 0.02); paneFront.renderOrder = 10; addMesh(paneFront);
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2 * postZ - 0.36, paneH), m.glass); p.rotation.y = Math.PI / 2; p.position.set(sx * postX, paneH / 2, 0); p.renderOrder = 10; addMesh(p); }
  // glass rails (top and bottom) so the panes have thickness at their edges
  for (const y of [0.1, DIM.topY - 0.12]) { const r = new THREE.Mesh(new RoundedBoxGeometry(2 * postX, 0.12, 0.1, 2, 0.03), m.aluminum); r.position.set(0, y, postZ + 0.02); addMesh(r); }
  // back wall with the pip pattern
  const bpTex = backPanelTexture(); own.push(bpTex);
  const backMat = new THREE.MeshStandardMaterial({ map: bpTex, roughness: 0.6, metalness: 0.2, envMap: m.paint.envMap, envMapIntensity: 0.3 }); own.push(backMat);
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(2 * postX - 0.36, DIM.topY - 0.1), backMat); backWall.position.set(0, DIM.topY / 2, -postZ + 0.2); addMesh(backWall);
  const backBox = new THREE.Mesh(new RoundedBoxGeometry(2 * postX, DIM.topY, 0.3, 2, 0.05), m.paintDark); backBox.position.set(0, DIM.topY / 2, -postZ - 0.1); addMesh(backBox);
  for (const sx of [-1, 1]) { const wall = new THREE.Mesh(new THREE.PlaneGeometry(2 * postZ - 0.4, DIM.topY - 0.1), backMat); wall.rotation.y = sx * -Math.PI / 2; wall.position.set(sx * (postX - 0.22), DIM.topY / 2, 0); wall.visible = false; addMesh(wall); }

  // --- header ----------------------------------------------------------------------------------------------------
  const header = new THREE.Mesh(new RoundedBoxGeometry(W - 0.2, 1.6, 6.0, 5, 0.22), m.paint); header.position.set(0, DIM.topY + 0.75, 0.2); addMesh(header);
  const crown = new THREE.Mesh(new RoundedBoxGeometry(W - 0.6, 0.14, 5.7, 3, 0.05), m.brass); crown.position.set(0, DIM.topY + 1.58, 0.2); addMesh(crown);
  const mq = marqueeTexture(); own.push(mq);
  const marqMat = new THREE.MeshBasicMaterial({ map: mq, toneMapped: false, color: new THREE.Color(1.1, 1.06, 0.98) }); own.push(marqMat);
  const marq = new THREE.Mesh(new RoundedBoxGeometry(W - 1.5, 1.0, 0.05, 2, 0.02), marqMat);
  marq.position.set(0, DIM.topY + 0.78, 3.2 + 0.0); g.add(marq); own.push(marq.geometry);
  const marqFrame = new THREE.Mesh(new RoundedBoxGeometry(W - 1.3, 1.2, 0.06, 2, 0.03), m.brass); marqFrame.position.set(0, DIM.topY + 0.78, 3.19); addMesh(marqFrame);
  // light strips inside the cage (under the header, along the front posts)
  const strip = new THREE.Mesh(new RoundedBoxGeometry(2 * postX - 0.6, 0.07, 0.07, 1, 0.02), m.ledWarm); strip.position.set(0, DIM.topY - 0.2, 2.3); addMesh(strip);
  for (const sx of [-1, 1]) { const s = new THREE.Mesh(new RoundedBoxGeometry(0.07, DIM.topY - 1.2, 0.07, 1, 0.02), m.ledWarm); s.position.set(sx * (postX - 0.3), DIM.topY / 2 - 0.1, 2.28); addMesh(s); }
  // lights: warm key from the top front, with soft shadows on the capsules and the claw
  const key = new THREE.SpotLight(0xfff0dc, 560, 0, 1.0, 0.9, 1.6); key.position.set(0.3, DIM.topY - 0.25, 0.3); key.target.position.set(0, 0, 0.1);
  key.castShadow = true; key.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03; key.shadow.camera.near = 1; key.shadow.camera.far = 14;
  g.add(key, key.target);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== paneFront) { const mesh = o as THREE.Mesh; if (mesh.material !== m.glass) { mesh.castShadow = true; mesh.receiveShadow = true; } } });
  floor.castShadow = false; throat.castShadow = false; throat.receiveShadow = false;
  return { group: g, chuteMouth: new THREE.Vector3(holeX, -1.575 + holeY, DIM.deckFrontZ), trayFloorY: DIM.trayY, keyLight: key, flap, dispose: () => own.forEach((d) => d.dispose()) };
}

/** I-beam extruded along x with a small bevel. */
function iBeam(len: number, h: number, w: number, tf: number, tw: number, mat: THREE.Material) {
  const s = new THREE.Shape(); const hh = h / 2, hw = w / 2, hs = tw / 2;
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, -hh + tf); s.lineTo(hs, -hh + tf); s.lineTo(hs, hh - tf); s.lineTo(hw, hh - tf); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.lineTo(-hw, hh - tf); s.lineTo(-hs, hh - tf); s.lineTo(-hs, -hh + tf); s.lineTo(-hw, -hh + tf); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  geo.translate(0, 0, -len / 2); geo.rotateY(Math.PI / 2); return new THREE.Mesh(geo, mat);
}

export type Gantry = { group: THREE.Group; bridge: THREE.Group; carriage: THREE.Group; anchor: THREE.Object3D; led: THREE.Mesh; dispose: () => void };
/** Two side rails, the bridge beam on wheeled end carriages, the trolley with its winch. `bridge.position.z` and `carriage.position.x` are the axes. */
export function buildGantry(m: Mats): Gantry {
  const group = new THREE.Group(); const own: Disposable[] = [];
  const add = (mesh: THREE.Mesh, parent: THREE.Object3D = group) => { own.push(mesh.geometry); parent.add(mesh); return mesh; };
  const postX = 3.5 - 0.25 - 0.18;
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.22, 4.6, 2, 0.04), m.aluminum); rail.position.set(sx * 3.2, DIM.railY, 0); add(rail);
    const groove = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.05, 4.4, 1, 0.01), m.steel); groove.position.set(sx * 3.2, DIM.railY + 0.115, 0); add(groove);
    // bracket to the post
    for (const sz of [-1, 1]) { const br = new THREE.Mesh(new RoundedBoxGeometry(Math.max(0.1, postX - 3.2) + 0.12, 0.3, 0.3, 2, 0.04), m.paintDark); br.position.set(sx * (3.2 + (postX - 3.2) / 2 + sx * 0.0), DIM.railY, sz * 2.4); add(br); }
  }
  const bridge = new THREE.Group(); bridge.position.y = DIM.railY; group.add(bridge);
  const beam = iBeam(6.5, 0.34, 0.32, 0.06, 0.05, m.aluminum); beam.position.y = 0; add(beam, bridge);
  for (const sx of [-1, 1]) {
    const cart = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.42, 0.7, 3, 0.07), m.paintDark); cart.position.set(sx * 3.2, 0.05, 0); add(cart, bridge);
    const cap = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.06, 0.72, 2, 0.02), m.brass); cap.position.set(sx * 3.2, 0.28, 0); add(cap, bridge);
    for (const sz of [-1, 1]) { const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 20), m.steel); wheel.rotation.z = Math.PI / 2; wheel.position.set(sx * 3.2, -0.18, sz * 0.24); add(wheel, bridge); }
  }
  const carriage = new THREE.Group(); carriage.position.y = 0; bridge.add(carriage);
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.78, 0.5, 0.74, 4, 0.1), m.paintDark); body.position.y = -0.34; add(body, carriage);
  const cover = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.12, 0.58, 3, 0.04), m.brass); cover.position.y = -0.05; add(cover, carriage);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 18), m.steel); w.rotation.z = Math.PI / 2; w.position.set(sx * 0.2, 0.06, sz * 0.2); add(w, carriage); }
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 24), m.steel); drum.rotation.z = Math.PI / 2; drum.position.set(0, -0.36, 0.38); add(drum, carriage);
  const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.025, 10, 20), m.chrome); eyelet.rotation.x = Math.PI / 2; eyelet.position.y = -0.6; add(eyelet, carriage);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), m.ledGreen); led.position.set(0.3, -0.3, 0.38); add(led, carriage);
  const anchor = new THREE.Object3D(); anchor.position.y = -0.6; carriage.add(anchor);
  shadow(group, true, true);
  return { group, bridge, carriage, anchor, led, dispose: () => own.forEach((d) => d.dispose()) };
}

export type Claw = {
  group: THREE.Group; setOpen: (open: number) => void; fingerTips: () => THREE.Vector3[]; grip: THREE.Object3D;
  /** length from the cable anchor to the capsule centre when held */
  headToCapsule: number; dispose: () => void;
};
const FINGER_N = 3;
/** A three-finger claw. `setOpen(0..1)`: 0 = closed on a capsule, 1 = wide open. Origin = the cable anchor ring. */
export function buildClaw(m: Mats): Claw {
  const group = new THREE.Group(); const own: Disposable[] = [];
  const add = (mesh: THREE.Mesh, parent: THREE.Object3D = group) => { own.push(mesh.geometry); parent.add(mesh); return mesh; };
  // head: a turned body (lathe) with a chrome collar and a brass band
  const prof: THREE.Vector2[] = [[0.0, 0.0], [0.1, 0.0], [0.12, 0.03], [0.17, 0.05], [0.2, 0.12], [0.34, 0.16], [0.4, 0.24], [0.41, 0.36], [0.38, 0.44], [0.28, 0.5], [0.0, 0.5]].map(([x, y]) => new THREE.Vector2(x, -y));
  const head = new THREE.Mesh(new THREE.LatheGeometry(prof.reverse(), 40), m.paintDark); head.position.y = -0.1; add(head);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.028, 10, 48), m.brass); band.rotation.x = Math.PI / 2; band.position.y = -0.1 - 0.3; add(band);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.025, 10, 20), m.chrome); ring.position.y = 0.0; ring.rotation.x = Math.PI / 2; add(ring);
  // the swivel stem
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.2, 14), m.chrome); stem.position.y = -0.08; add(stem);
  // central rod and sliding collar
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 14), m.chrome); rod.position.y = -0.6 - 0.04; add(rod);
  const collar = new THREE.Group(); group.add(collar);
  const collarBody = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 20), m.brass); add(collarBody, collar);
  const grip = new THREE.Object3D(); group.add(grip); // where the capsule centre sits when held

  // finger: tapered curved arm, built from the offset outline of a spline and extruded with a bevel
  const centre = new THREE.CatmullRomCurve3([[0, 0], [0.14, -0.3], [0.26, -0.62], [0.24, -0.9], [0.11, -1.1]].map(([x, y]) => new THREE.Vector3(x, y, 0)), false, "catmullrom", 0.5);
  const sp = centre.getSpacedPoints(26); const left: THREE.Vector2[] = [], right: THREE.Vector2[] = [];
  sp.forEach((p, i) => {
    const t = i / (sp.length - 1); const tg = centre.getTangent(t); const n = new THREE.Vector2(-tg.y, tg.x);
    const w = (0.17 - 0.09 * t) / 2 + 0.01; left.push(new THREE.Vector2(p.x + n.x * w, p.y + n.y * w)); right.push(new THREE.Vector2(p.x - n.x * w, p.y - n.y * w));
  });
  const outline = new THREE.Shape([...left, ...right.reverse()]);
  const fingerGeo = new THREE.ExtrudeGeometry(outline, { depth: 0.1, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.022, bevelSegments: 2, curveSegments: 4 });
  fingerGeo.translate(0, 0, -0.05); own.push(fingerGeo);
  const tipGeo = new THREE.SphereGeometry(0.07, 14, 10); tipGeo.scale(1.15, 1.3, 1.0); own.push(tipGeo);
  const pinGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.16, 16); pinGeo.rotateX(Math.PI / 2); own.push(pinGeo);
  const linkGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 10); own.push(linkGeo);
  const fingers: { pivot: THREE.Group; link: THREE.Mesh; tip: THREE.Object3D; angle: number }[] = [];
  const PIV_R = 0.34, PIV_Y = -0.4;
  for (let i = 0; i < FINGER_N; i++) {
    const a = (i / FINGER_N) * Math.PI * 2;
    const arm = new THREE.Group(); arm.rotation.y = a; arm.position.set(0, PIV_Y, 0); group.add(arm);
    const pivot = new THREE.Group(); pivot.position.set(PIV_R, 0, 0); arm.add(pivot); // rotates about local z (the tangent)
    const finger = new THREE.Mesh(fingerGeo, m.aluminum); pivot.add(finger);
    const pin = new THREE.Mesh(pinGeo, m.chrome); pivot.add(pin);
    const tipPad = new THREE.Mesh(tipGeo, m.rubber); tipPad.position.set(0.11, -1.1, 0); pivot.add(tipPad);
    const tip = new THREE.Object3D(); tip.position.set(0.11, -1.1, 0); pivot.add(tip);
    const link = new THREE.Mesh(linkGeo, m.steel); group.add(link);
    fingers.push({ pivot, link, tip, angle: a });
  }
  shadow(group, true, true);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const LINK_LEN = 0.5, LINK_ATTACH = 0.3; // distance along the finger centre line where the link joins
  const eul = new THREE.Euler();
  /** Where a finger's link joins it, in claw space (pivot-local -> arm-local -> claw space). */
  const attach = (f: { pivot: THREE.Group; angle: number }, out: THREE.Vector3) => {
    f.pivot.updateMatrix(); out.set(0.14, -LINK_ATTACH, 0).applyMatrix4(f.pivot.matrix).applyEuler(eul.set(0, f.angle, 0)); out.y += PIV_Y; return out;
  };
  function setOpen(open: number) {
    const o = Math.max(0, Math.min(1, open));
    const phi = THREE.MathUtils.lerp(-0.04, 0.46, o); // opening swings the finger about its pivot, the tip moves outward
    for (const f of fingers) f.pivot.rotation.z = phi;
    // the collar rides the rod to wherever a link of fixed length reaches the finger joints
    let collarY = 0;
    for (const f of fingers) { attach(f, tmp); const rr = Math.max(0, Math.hypot(tmp.x, tmp.z) - 0.1); collarY += tmp.y + Math.sqrt(Math.max(0.01, LINK_LEN * LINK_LEN - rr * rr)); }
    collarY /= fingers.length; collar.position.y = collarY;
    for (const f of fingers) {
      attach(f, tmp); const c = tmp2.set(0.1 * Math.cos(f.angle), collarY, -0.1 * Math.sin(f.angle));
      const d = tmp.clone().sub(c); const len = d.length();
      f.link.position.copy(c).addScaledVector(d, 0.5); f.link.scale.set(1, len, 1); f.link.quaternion.setFromUnitVectors(up, d.normalize());
    }
  }
  const headToCapsule = 1.25; grip.position.y = -headToCapsule;
  setOpen(0.8);
  const fingerTips = () => fingers.map((f) => f.tip.getWorldPosition(new THREE.Vector3()));
  return { group, setOpen, fingerTips, grip, headToCapsule, dispose: () => own.forEach((d) => d.dispose()) };
}

export type Controls = { group: THREE.Group; stick: THREE.Group; ball: THREE.Mesh; button: THREE.Group; cap: THREE.Mesh; stickWorld: () => THREE.Vector3; buttonWorld: () => THREE.Vector3; dispose: () => void };
/** Joystick (lathe-turned boot, chrome shaft, red ball) and the big red button (chrome bezel, domed translucent cap), on the sloped deck. */
export function buildControls(m: Mats): Controls {
  const group = new THREE.Group(); const own: Disposable[] = [];
  const add = (mesh: THREE.Mesh, parent: THREE.Object3D = group) => { own.push(mesh.geometry); parent.add(mesh); return mesh; };
  group.position.set(0, deckY(3.3) + 0.04, 3.3); group.rotation.x = DECK_TILT;
  // deck plate: a brushed brass-edged panel the controls are set into
  const plate = new THREE.Mesh(new RoundedBoxGeometry(5.0, 0.05, 0.95, 3, 0.02), m.paintDark); plate.position.y = -0.02; add(plate);
  const edge = new THREE.Mesh(new RoundedBoxGeometry(5.1, 0.03, 1.05, 3, 0.015), m.brass); edge.position.y = -0.05; add(edge);
  // ---- joystick ----
  const stickRoot = new THREE.Group(); stickRoot.position.set(-1.35, 0, 0.0); group.add(stickRoot);
  const gate = new THREE.Mesh(new THREE.LatheGeometry([[0.0, 0.0], [0.5, 0.0], [0.52, 0.02], [0.5, 0.045], [0.4, 0.06], [0.0, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)), 48), m.chrome); add(gate, stickRoot);
  const well = new THREE.Mesh(new THREE.CircleGeometry(0.42, 40), m.darkVoid); well.rotation.x = -Math.PI / 2; well.position.y = 0.066; add(well, stickRoot);
  // the rubber boot, an accordion that narrows toward the shaft
  const bootProf: [number, number][] = [[0.36, 0.06], [0.36, 0.1], [0.3, 0.13], [0.33, 0.17], [0.26, 0.2], [0.29, 0.24], [0.2, 0.27], [0.22, 0.3], [0.13, 0.34], [0.1, 0.4], [0.0, 0.4]];
  const boot = new THREE.Mesh(new THREE.LatheGeometry(bootProf.map(([x, y]) => new THREE.Vector2(x, y)), 36), m.rubber); add(boot, stickRoot);
  const stick = new THREE.Group(); stick.position.y = 0.2; stickRoot.add(stick);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.9, 16), m.chrome); shaft.position.y = 0.35; add(shaft, stick);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.07, 20), m.brass); collar.position.y = 0.52; add(collar, stick);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 24), m.stickBall); ball.position.y = 0.98; add(ball, stick);
  // ---- button ----
  const btnRoot = new THREE.Group(); btnRoot.position.set(1.25, 0, 0.0); group.add(btnRoot);
  const bez = new THREE.Mesh(new THREE.LatheGeometry([[0.62, 0.0], [0.66, 0.02], [0.66, 0.1], [0.6, 0.14], [0.55, 0.12], [0.52, 0.06], [0.5, 0.0]].map(([x, y]) => new THREE.Vector2(x, y)), 56), m.chrome); add(bez, btnRoot);
  const wellB = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 48), m.darkVoid); wellB.position.y = 0.0; add(wellB, btnRoot);
  const button = new THREE.Group(); btnRoot.add(button);
  const capProf: [number, number][] = [[0.0, 0.3], [0.2, 0.29], [0.34, 0.25], [0.42, 0.17], [0.46, 0.1], [0.47, 0.0], [0.45, -0.1], [0.0, -0.1]];
  const cap = new THREE.Mesh(new THREE.LatheGeometry(capProf.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 56), m.buttonCap); cap.position.y = 0.2; add(cap, button);
  // small status studs on the plate
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12), m.brass); s.position.set(-0.25 + i * 0.25, 0.01, 0.34); add(s); }
  shadow(group, true, true);
  const sw = new THREE.Vector3(), bw = new THREE.Vector3();
  return {
    group, stick, ball, button, cap,
    stickWorld: () => ball.getWorldPosition(sw), buttonWorld: () => cap.getWorldPosition(bw),
    dispose: () => own.forEach((d) => d.dispose()),
  };
}

/** Palette of capsule colours: pure decoration, unrelated to what is inside. */
export const CAPSULE_COLORS = [0xff6b6b, 0xffb84d, 0x4fd1a5, 0x4dabf7, 0x9775fa, 0xf783ac, 0xa9e34b, 0xf1f3f5] as const;
export type CapsuleKit = { make: (colorIndex: number) => THREE.Group; split: (c: THREE.Group) => { top: THREE.Object3D; bottom: THREE.Object3D }; dispose: () => void };
/** Capsule parts shared by every capsule: two hemispheres with a moulded rim and seam, translucent top, solid coloured bottom, a wrapped prize inside. */
export function makeCapsuleKit(env: THREE.Texture, radius: number, low: boolean): CapsuleKit {
  const own: Disposable[] = []; const keep = <T extends Disposable>(x: T) => (own.push(x), x);
  const R = radius; const seg = low ? 28 : 44;
  const lathe = (pts: [number, number][]) => keep(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg));
  // shell profiles with real wall thickness and a stepped rim (the top overlaps the bottom by a lip)
  const arc = (r: number, a0: number, a1: number, n: number, y0 = 0) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [Math.sin(a) * r, Math.cos(a) * r + y0] as [number, number]; });
  const t = 0.028;
  // top: from the pole (a=0) down to the equator (a=pi/2), then inside back up
  const topOuter = arc(R, 0, Math.PI / 2, 14); const topInner = arc(R - t, Math.PI / 2, 0, 14).slice();
  const topProfile: [number, number][] = [...topOuter, [R, -0.1], [R - 0.012, -0.1], [R - t, 0.0], ...topInner.slice(1)];
  const botOuter = arc(R * 0.994, Math.PI / 2, Math.PI, 14).map(([x, y]) => [x, y] as [number, number]);
  const botInner = arc(R * 0.994 - t, Math.PI, Math.PI / 2, 14);
  const botProfile: [number, number][] = [...botOuter, ...botInner.slice(1), [R * 0.994 - t, 0.04], [R * 0.994 - 0.004, 0.04]];
  const topGeo = lathe(topProfile), botGeo = lathe(botProfile);
  const seam = keep(new THREE.TorusGeometry(R * 1.002, 0.017, 10, seg)); seam.rotateX(Math.PI / 2); seam.translate(0, -0.02, 0);
  const ribGeo = keep(new THREE.TorusGeometry(R * 0.985, 0.012, 8, seg)); ribGeo.rotateX(Math.PI / 2);
  const wrapGeo = keep(new THREE.SphereGeometry(R * 0.52, 18, 12)); wrapGeo.scale(1, 0.9, 1);
  const topMat = keep(new THREE.MeshPhysicalMaterial({ color: 0xdbe7f5, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.3, envMap: env, envMapIntensity: 1.5, clearcoat: low ? 0 : 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, depthWrite: false }));
  const seamMat = keep(new THREE.MeshPhysicalMaterial({ color: 0xdfe5ec, roughness: 0.3, metalness: 0, envMap: env, envMapIntensity: 0.8 }));
  const wrapMat = keep(new THREE.MeshStandardMaterial({ color: 0xf3ead7, roughness: 0.9 }));
  const botMats = CAPSULE_COLORS.map((c) => keep(new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.18, metalness: 0, envMap: env, envMapIntensity: 1.1, clearcoat: low ? 0 : 0.8, clearcoatRoughness: 0.08, side: THREE.DoubleSide })));
  const make = (ci: number) => {
    const g = new THREE.Group();
    const top = new THREE.Group(), bottom = new THREE.Group(); top.name = "top"; bottom.name = "bottom";
    const tm = new THREE.Mesh(topGeo, topMat); tm.renderOrder = 5; top.add(tm);
    const bm = new THREE.Mesh(botGeo, botMats[ci % botMats.length]); bottom.add(bm);
    const sm = new THREE.Mesh(seam, seamMat); top.add(sm);
    const wr = new THREE.Mesh(wrapGeo, wrapMat); wr.position.y = -R * 0.18; bottom.add(wr);
    g.add(bottom, top);
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = o !== tm; o.receiveShadow = true; } });
    void ribGeo; return g;
  };
  const split = (c: THREE.Group) => ({ top: c.getObjectByName("top")!, bottom: c.getObjectByName("bottom")! });
  return { make, split, dispose: () => own.forEach((d) => d.dispose()) };
}
export { mergeGeometries };
