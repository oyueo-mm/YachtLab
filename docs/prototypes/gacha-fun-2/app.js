/* GACHA-FUN-2 참여형 뽑기 시제품. 모의 서버·모의 지갑만 사용하며 운영과 연결되지 않는다.
 * 엔진: 저장소와 같은 three 0.170 + cannon-es 0.20. 구조: 조작 중에는 라이브 월드, 손을 놓는 순간 사전 계산 후 재생
 * (저장소 src/dice3d/physics.ts 와 같은 방식). 결과(눈)는 조작 전에 서버가 확정하고, 재생 영상이 그 눈으로 끝난다. */
(() => {
const { THREE: T, CANNON: C } = window.YL;
const $ = (s) => document.querySelector(s);
const TIERS = ["일반", "고급", "영웅", "전설", "신화"];
const COL = ["#9aa4b0", "#4aa8ff", "#9b7bff", "#ffb02e", "#ff4d6d"];
const REFUND = [25, 50, 100, 250, 500];
const HANDS = { none: ["노 페어", 0], pair: ["원 페어", 0], twoPair: ["투 페어", 1], triple: ["트리플", 1], small: ["스몰 스트레이트", 2], full: ["풀 하우스", 2], four: ["포카드", 3], large: ["라지 스트레이트", 3], yacht: ["요트", 4] };
const ITEMS = [[["🎲", "하늘색 주사위"], ["🟦", "체크 보드"], ["🙂", "기본 이모티콘"], ["⬜", "흰 주사위"]], [["🌿", "새싹 주사위"], ["🔷", "아이스 보드"], ["😎", "선글라스 이모티콘"]], [["🔮", "수정 주사위"], ["🌌", "별밤 보드"], ["🥳", "파티 이모티콘"]], [["👑", "왕관 주사위"], ["🌅", "노을 보드"]], [["🐉", "용의 주사위"], ["🌋", "화산 보드"]]];
const G = -52, DT = 1 / 120;
const CUP = { R: 1.4, H: 2.3, hover: 1.3 };
const S = { mode: "A", count: 1, sound: true, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches, low: false, force: -1, coins: 12000, phase: "idle", owned: new Set(["0-0", "1-0"]) };
let BOARD = { hx: 6, hz: 4 };

/* ------------------------------------------------------------------ 소리 */
let ac = null, lastClack = 0;
const A = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { /* 소리 없이 진행 */ } return ac; };
function tone(f, d = .15, type = "sine", v = .1, delay = 0, slide = 0) { if (!S.sound) return; const c = A(); if (!c) return; const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + .05); }
function noise(d = .1, v = .08, delay = 0, freq = 2500, q = 1.2) { if (!S.sound) return; const c = A(); if (!c) return; const n = Math.floor(c.sampleRate * d), b = c.createBuffer(1, n, c.sampleRate), x = b.getChannelData(0); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2); const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = v; s.connect(f).connect(g).connect(c.destination); s.start(c.currentTime + delay); }
/** 충돌음: 세기에 비례해 커지고, 종류(주사위끼리/바닥/컵)마다 음색이 다르다. */
function clack(kind, impact) { const now = performance.now(); if (now - lastClack < 22 || impact < 1.2) return; lastClack = now; const k = Math.min(1, impact / 22); const jitter = .85 + Math.random() * .3;
  if (kind === "die") { noise(.05, .05 + k * .16, 0, 3200 * jitter, 2); tone(900 * jitter, .04, "triangle", .02 + k * .05); }
  else if (kind === "cup") { noise(.07, .04 + k * .14, 0, 1500 * jitter, 1.4); tone(240 * jitter, .07, "sine", .03 + k * .07); }
  else { noise(.09, .05 + k * .18, 0, 1100 * jitter, 1); tone(150 * jitter, .09, "sine", .03 + k * .08); } }
const buzz = (p) => { try { if (!S.reduced && navigator.vibrate) navigator.vibrate(p); } catch (e) { /* 지원 안 함 */ } };
const SFX = {
  pick() { noise(.05, .06, 0, 2000); tone(520, .06, "triangle", .06); },
  collect() { noise(.06, .09, 0, 2600, 2); tone(660 + Math.random() * 120, .07, "triangle", .08); buzz(8); },
  whoosh() { noise(.45, .09, 0, 700, .6); },
  step(i) { tone(380 + i * 110, .12, "triangle", .09); },
  reveal(t, dup) {
    if (t === 0) tone(520, .09, "triangle", .12);
    if (t === 1) { tone(740, .18, "sine", .12); tone(988, .22, "sine", .1, .07); buzz(20); }
    if (t === 2) { noise(.35, .06, 0, 900); [523, 659, 784, 1047].forEach((f, i) => tone(f, .28, "triangle", .1, .05 + i * .07)); buzz([30, 40, 30]); }
    if (t === 3) { noise(.5, .08, 0, 800); [392, 523, 659, 784].forEach((f, i) => tone(f, .9, "sine", .1, .08 + i * .02)); tone(1568, .9, "sine", .06, .45); buzz([60, 40, 80]); }
    if (t === 4) { tone(62, .5, "sine", .3); tone(98, 1.1, "sawtooth", .1, .05, -30); [262, 330, 392, 523, 659].forEach((f, i) => tone(f, 1.2, "triangle", .09, .35 + i * .05)); tone(2093, 1, "sine", .05, 1); buzz([100, 50, 150, 50, 250]); }
    if (dup) tone(1200, .1, "sine", .07, t ? .6 : .3);
  },
};

/* ------------------------------------------------------------------ 모의 서버 (결과는 조작 전에 확정) */
const rnd = (a, b) => a + Math.random() * (b - a);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function handOf(v) { const c = Array(7).fill(0); v.forEach((x) => c[x]++); const has = (r) => r.every((x) => c[x] > 0);
  if (c.includes(5)) return "yacht"; if (has([1, 2, 3, 4, 5]) || has([2, 3, 4, 5, 6])) return "large"; if (c.includes(4)) return "four";
  if (c.includes(3) && c.includes(2)) return "full"; if (has([1, 2, 3, 4]) || has([2, 3, 4, 5]) || has([3, 4, 5, 6])) return "small";
  if (c.includes(3)) return "triple"; const p = c.filter((x) => x === 2).length; return p === 2 ? "twoPair" : p === 1 ? "pair" : "none"; }
const TEMPL = [[[1, 2, 4, 5, 6], [2, 2, 4, 5, 6]], [[3, 3, 5, 5, 1], [4, 4, 4, 1, 6]], [[1, 2, 3, 4, 6], [2, 2, 5, 5, 5]], [[6, 6, 6, 6, 2], [2, 3, 4, 5, 6]]];
function makeVals(force) { if (force < 0) return Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 6)); if (force === 4) return Array(5).fill(1 + Math.floor(Math.random() * 6)); const t = TEMPL[force]; return shuffle([...t[Math.floor(Math.random() * t.length)]]); }
function oneDraw(force) { const v = makeVals(force), h = handOf(v), t = HANDS[h][1], pool = ITEMS[t], ii = Math.floor(Math.random() * pool.length), key = t + "-" + ii, dup = S.owned.has(key) || Math.random() < [.3, .25, .2, .15, .1][t]; S.owned.add(key); return { v, h, t, item: pool[ii], dup }; }
/** 요청 한 번 = 서버가 1회(또는 10회)를 모두 확정한다. 같은 요청 ID로 다시 보내면 같은 결과(이중 차감 없음). */
function serverRequest() { const id = "r-" + Math.random().toString(16).slice(2, 6); const n = S.count; const draws = Array.from({ length: n }, (_, i) => oneDraw(n === 1 || i === n - 1 ? S.force : -1));
  const best = draws.reduce((a, b) => (b.t > a.t ? b : a)); S.coins -= 250 * n; renderCoins();
  const p = new Promise((res) => setTimeout(() => res({ id, draws, best }), 250)); return { id, p, result: null, charged: 250 * n }; }

/* ------------------------------------------------------------------ 렌더러 */
const canvas = $("#cv"), stageEl = $("#stage");
const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setClearColor(0x16181d);
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(42, 1, .5, 80);
scene.add(new T.HemisphereLight(0xffffff, 0x3b3226, 1.05));
const sun = new T.DirectionalLight(0xffffff, 1.5); sun.position.set(-4, 12, 6); scene.add(sun);
const boardGroup = new T.Group(); scene.add(boardGroup);
function faceTexture(v) { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"); x.fillStyle = "#f4f2ea"; x.fillRect(0, 0, 128, 128); x.strokeStyle = "#cfcabb"; x.lineWidth = 6; x.strokeRect(3, 3, 122, 122);
  const P = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[v]; P.forEach((k) => { x.beginPath(); x.arc(28 + (k % 3) * 36, 28 + Math.floor(k / 3) * 36, v === 1 ? 17 : 11, 0, 7); x.fillStyle = v === 1 ? "#d33b3b" : "#202127"; x.fill(); }); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }
const MATS = [null, ...[1, 2, 3, 4, 5, 6].map((v) => new T.MeshStandardMaterial({ map: faceTexture(v), roughness: .45, metalness: 0 }))];
const BASE_LABELS = [2, 5, 1, 6, 3, 4];
const dieGeo = new T.BoxGeometry(1, 1, 1);
const shadowGeo = new T.CircleGeometry(.75, 16), shadowMat = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .32, depthWrite: false });
const dieMesh = [], dieShadow = [];
for (let i = 0; i < 5; i++) { const m = new T.Mesh(dieGeo, BASE_LABELS.map((v) => MATS[v])); scene.add(m); dieMesh.push(m); const s = new T.Mesh(shadowGeo, shadowMat); s.rotation.x = -Math.PI / 2; scene.add(s); dieShadow.push(s); }
const cupGroup = new T.Group(); scene.add(cupGroup);
{ const mat = new T.MeshStandardMaterial({ color: 0xc8372d, roughness: .5, side: T.DoubleSide }); const wall = new T.Mesh(new T.CylinderGeometry(CUP.R + .12, CUP.R - .04, CUP.H, 28, 1, true), mat); wall.position.y = .2 + CUP.H / 2; cupGroup.add(wall);
  const floor = new T.Mesh(new T.CylinderGeometry(CUP.R - .04, CUP.R - .04, .2, 28), new T.MeshStandardMaterial({ color: 0x8e231c, roughness: .6 })); floor.position.y = .1; cupGroup.add(floor);
  const rim = new T.Mesh(new T.TorusGeometry(CUP.R + .12, .08, 8, 28), new T.MeshStandardMaterial({ color: 0xf1d9a0, roughness: .4 })); rim.rotation.x = Math.PI / 2; rim.position.y = .2 + CUP.H; cupGroup.add(rim); }
const cupShadow = new T.Mesh(new T.CircleGeometry(1.9, 24), shadowMat); cupShadow.rotation.x = -Math.PI / 2; scene.add(cupShadow);
function buildBoard() { while (boardGroup.children.length) boardGroup.remove(boardGroup.children[0]);
  const { hx, hz } = BOARD; const felt = new T.Mesh(new T.PlaneGeometry(hx * 2, hz * 2), new T.MeshStandardMaterial({ color: 0x25463f, roughness: 1 })); felt.rotation.x = -Math.PI / 2; boardGroup.add(felt);
  const wood = new T.MeshStandardMaterial({ color: 0x5a3b24, roughness: .8 }); const mk = (w, d, x, z) => { const m = new T.Mesh(new T.BoxGeometry(w, .9, d), wood); m.position.set(x, .45, z); boardGroup.add(m); };
  mk(hx * 2 + 1.6, .8, 0, -hz - .4); mk(hx * 2 + 1.6, .8, 0, hz + .4); mk(.8, hz * 2, -hx - .4, 0); mk(.8, hz * 2, hx + .4, 0); }
function fitCamera() { const w = stageEl.clientWidth, h = stageEl.clientHeight; if (!w || !h) return; const dpr = Math.min(devicePixelRatio || 1, S.low ? 1 : 2); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const dir = new T.Vector3(0, .93, .36).normalize(), target = new T.Vector3(0, 0, .3), corners = []; const wx = BOARD.hx + .9, wz = BOARD.hz + .9; [[-wx, 0, -wz], [wx, 0, -wz], [-wx, .9, wz], [wx, .9, wz]].forEach((c) => corners.push(new T.Vector3(...c)));
  const fits = (d) => { camera.position.copy(target).addScaledVector(dir, d); camera.lookAt(target); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); return corners.every((c) => { const p = c.clone().project(camera); return Math.abs(p.x) <= .97 && Math.abs(p.y) <= .97; }); };
  let lo = 4, hi = 80; for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; } fits(hi); }
function pickBoard() { const a = stageEl.clientWidth / Math.max(1, stageEl.clientHeight); BOARD = a < .95 ? { hx: 4.3, hz: 5.6 } : { hx: 6.2, hz: 4.1 }; }

/* ------------------------------------------------------------------ 물리 월드 (라이브·사전계산 공용) */
function makeWorld(withEvents) {
  const world = new C.World({ gravity: new C.Vec3(0, G, 0) }); world.solver.iterations = 12;
  const mDie = new C.Material("die"), mBoard = new C.Material("board"), mCup = new C.Material("cup");
  world.addContactMaterial(new C.ContactMaterial(mDie, mBoard, { friction: .42, restitution: .3 }));
  world.addContactMaterial(new C.ContactMaterial(mDie, mDie, { friction: .3, restitution: .32 }));
  world.addContactMaterial(new C.ContactMaterial(mDie, mCup, { friction: .3, restitution: .22 }));
  const floor = new C.Body({ mass: 0, material: mBoard }); floor.addShape(new C.Plane()); floor.quaternion.setFromAxisAngle(new C.Vec3(1, 0, 0), -Math.PI / 2); floor.kind = "floor"; world.addBody(floor);
  const walls = []; const { hx, hz } = BOARD; [[hx + .5, 0, .5, hz + 1], [-hx - .5, 0, .5, hz + 1], [0, hz + .5, hx + 1, .5], [0, -hz - .5, hx + 1, .5]].forEach(([x, z, sx, sz]) => { const b = new C.Body({ mass: 0, material: mBoard }); b.addShape(new C.Box(new C.Vec3(sx, 4, sz))); b.position.set(x, 4, z); b.kind = "wall"; world.addBody(b); walls.push(b); });
  const dice = []; for (let i = 0; i < 5; i++) { const b = new C.Body({ mass: 1, material: mDie, linearDamping: .06, angularDamping: .1 }); b.addShape(new C.Box(new C.Vec3(.5, .5, .5))); b.kind = "die"; b.idx = i; b.position.set(0, .5, 0); world.addBody(b); dice.push(b); }
  const cup = new C.Body({ mass: 0, type: C.Body.KINEMATIC, material: mCup }); cup.kind = "cup";
  cup.addShape(new C.Cylinder(CUP.R - .02, CUP.R - .02, .2, 20), new C.Vec3(0, .1, 0));
  for (let k = 0; k < 12; k++) { const th = k / 12 * Math.PI * 2, q = new C.Quaternion(); q.setFromAxisAngle(new C.Vec3(0, 1, 0), -th); cup.addShape(new C.Box(new C.Vec3(.14, CUP.H / 2, .4)), new C.Vec3(Math.cos(th) * (CUP.R - .04), .2 + CUP.H / 2, Math.sin(th) * (CUP.R - .04)), q); }
  cup.position.set(0, 0, BOARD.hz - 1.5); world.addBody(cup);
  const lid = new C.Body({ mass: 0, type: C.Body.KINEMATIC, material: mCup }); lid.addShape(new C.Box(new C.Vec3(CUP.R, .1, CUP.R))); lid.kind = "cup"; lid.inWorld = false;
  const W = { world, floor, walls, dice, cup, lid, events: null };
  if (withEvents) [...dice, cup].forEach((b) => b.addEventListener("collide", (e) => { const o = e.body; const imp = Math.abs(e.contact.getImpactVelocityAlongNormal()); const kind = o.kind === "die" ? "die" : o.kind === "cup" ? "cup" : "floor"; if (b.kind === "cup" && o.kind !== "die") return; if (b.kind === "die" && o.kind === "die" && b.idx > o.idx) return; if (b.kind === "cup") return; withEvents(kind, imp, b); }));
  return W; }
const _a = new C.Quaternion(), _b = new C.Quaternion();
function drive(body, pos, quat, dt) { body.velocity.set((pos.x - body.position.x) / dt, (pos.y - body.position.y) / dt, (pos.z - body.position.z) / dt); body.quaternion.conjugate(_a); quat.mult(_a, _b); const [ax, ang] = (() => { const o = new C.Vec3(); const a = _b.toAxisAngle(o); return [a[0], a[1]]; })(); let an = ang; if (an > Math.PI) an -= Math.PI * 2; body.angularVelocity.set(ax.x * an / dt, ax.y * an / dt, ax.z * an / dt); }
function applyPose(body, pos, quat) { body.position.copy(pos); body.quaternion.copy(quat); }

const live = makeWorld((kind, imp) => { if (S.phase === "replay") return; clack(kind, imp); });
const dstate = Array.from({ length: 5 }, () => ({ mode: "scatter", t: 0, from: new C.Vec3(), jitter: new C.Vec3() }));
let cupState = { pos: new C.Vec3(0, 0, 0), quat: new C.Quaternion(), vel: new C.Vec3(), target: new C.Vec3(), lean: new C.Quaternion(), accel: new C.Vec3(), held: false, grab: new C.Vec3(), hasLid: false };
let req = null, round = 0, collected = 0, lastLaunch = 0, handPointer = null;

function resetRound() {
  round++; S.phase = "idle"; req = null; collected = 0; pickBoard(); buildBoard(); fitCamera();
  // 월드의 벽을 새 보드에 맞춘다
  const { hx, hz } = BOARD; [[hx + .5, 0, .5, hz + 1], [-hx - .5, 0, .5, hz + 1], [0, hz + .5, hx + 1, .5], [0, -hz - .5, hx + 1, .5]].forEach(([x, z, sx, sz], i) => { const b = live.walls[i]; b.shapes[0].halfExtents.set(sx, 4, sz); b.shapes[0].updateConvexPolyhedronRepresentation(); b.shapes[0].updateBoundingSphereRadius(); b.position.set(x, 4, z); b.updateBoundingRadius(); b.aabbNeedsUpdate = true; });
  if (live.lid.inWorld) { live.world.removeBody(live.lid); live.lid.inWorld = false; }
  cupState.hasLid = false; cupState.held = false; cupState.vel.set(0, 0, 0); cupState.lean.set(0, 0, 0, 1); cupState.quat.set(0, 0, 0, 1); cupState.accel.set(0, 0, 0);
  cupState.pos.set(0, 0, BOARD.hz - 1.7); if (S.mode === "C") cupState.pos.set(0, 0, 0);
  applyPose(live.cup, cupState.pos, cupState.quat); live.cup.velocity.set(0, 0, 0); live.cup.angularVelocity.set(0, 0, 0);
  // 주사위를 보드 위에 흩뿌린다 (컵 자리와 겹치지 않게)
  const placed = []; for (let i = 0; i < 5; i++) { let x, z, n = 0; do { x = rnd(-BOARD.hx + 1.2, BOARD.hx - 1.2); z = rnd(-BOARD.hz + 1.2, BOARD.hz - 3.2); n++; } while (n < 60 && (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.9) || (S.mode === "C" && Math.hypot(x, z) < 2.2))); placed.push([x, z]);
    const b = live.dice[i]; b.collisionResponse = true; b.type = C.Body.DYNAMIC; b.mass = 1; b.updateMassProperties(); b.position.set(x, .5, z); b.quaternion.setFromAxisAngle(new C.Vec3(0, 1, 0), rnd(0, 6.28)); const flips = Math.floor(rnd(0, 4)); if (flips) { const q = new C.Quaternion(); q.setFromAxisAngle(new C.Vec3(1, 0, 0), flips * Math.PI / 2); b.quaternion.mult(q, b.quaternion); } b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); dstate[i] = { mode: "scatter", t: 0, from: new C.Vec3(), jitter: new C.Vec3() };
    dieMesh[i].material = BASE_LABELS.map((v) => MATS[v]); }
  $("#result").className = "result"; $("#grid10").hidden = true; stageEl.dataset.tier = ""; $("#callout").classList.remove("pop"); setStatus();
  $("#hint").textContent = S.mode === "A" ? "컵을 잡고 주사위 위를 지나가 보세요" : S.mode === "B" ? "주사위를 눌러 잡고, 원하는 방향으로 던지세요" : "주사위가 컵으로 모이고 있어요…";
  if (S.mode === "C") { startRequest(); autoCollect(); }
  updateButtons(); }
function setStatus(txt) { $("#stat").textContent = txt || (req ? (req.result ? `요청 ${req.id} · 서버 확정 (손을 놓으면 공개)` : `요청 ${req.id} · 확정 대기`) : "요청 전"); }
function startRequest() { if (req) return req; req = serverRequest(); const mine = req; mine.p.then((r) => { mine.result = r; if (req === mine) setStatus(); }); setStatus(); return req; }

/* ------------------------------------------------------------------ 입력 */
const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0), hit = new T.Vector3();
function boardPoint(e, y) { const r = canvas.getBoundingClientRect(); const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = -((e.clientY - r.top) / r.height) * 2 + 1; ray.setFromCamera({ x: nx, y: ny }, camera); plane.constant = -y; return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, y: hit.y, z: hit.z } : null; }
let activePointer = null;
canvas.addEventListener("pointerdown", (e) => {
  if (S.phase !== "idle" && S.phase !== "ready") return; if (activePointer !== null) return; A(); e.preventDefault();
  if (S.mode === "B") { const p = boardPoint(e, .5); if (!p) return; if (!live.dice.some((b) => Math.hypot(b.position.x - p.x, b.position.z - p.z) < 2.4)) { $("#hint").textContent = "주사위 가까이를 눌러야 잡혀요"; return; } startRequest(); handPointer = { x: p.x, z: p.z, hist: [] }; activePointer = e.pointerId; canvas.setPointerCapture(e.pointerId); S.phase = "hold"; SFX.pick(); $("#hint").textContent = ""; }
  else { const p = boardPoint(e, 1.2); if (!p) return; if (Math.hypot(p.x - cupState.pos.x, p.z - cupState.pos.z) > 2.3) { $("#hint").textContent = "컵을 눌러서 잡아요"; return; } activePointer = e.pointerId; canvas.setPointerCapture(e.pointerId); cupState.held = true; cupState.grab.set(cupState.pos.x - p.x, 0, cupState.pos.z - p.z); cupState.target.copy(cupState.pos); S.phase = "hold"; SFX.pick(); buzz(8); if (S.mode === "A") startRequest(); $("#hint").textContent = ""; }
  updateButtons(); }, { passive: false });
canvas.addEventListener("pointermove", (e) => { if (e.pointerId !== activePointer) return; e.preventDefault(); const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; for (const ev of (evs.length ? evs : [e])) movePointer(ev); }, { passive: false });
function movePointer(e) { if (S.mode === "B") { const p = boardPoint(e, 1.6); if (!p) return; handPointer.x = p.x; handPointer.z = p.z; handPointer.hist.push([performance.now(), p.x, p.z]); if (handPointer.hist.length > 16) handPointer.hist.shift(); }
  else { const p = boardPoint(e, 1.2); if (!p) return; cupState.target.set(p.x + cupState.grab.x, 0, p.z + cupState.grab.z); } }
let lastPointerEnd = 0;
const endPointer = (e) => { if (e.pointerId !== activePointer) return; lastPointerEnd = e.timeStamp || performance.now(); activePointer = null; try { canvas.releasePointerCapture(e.pointerId); } catch (x) { /* 이미 해제됨 */ } releaseHand(e.type === "pointercancel"); };
canvas.addEventListener("pointerup", endPointer); canvas.addEventListener("pointercancel", endPointer); canvas.addEventListener("lostpointercapture", (e) => { if (e.pointerId === activePointer) endPointer({ pointerId: e.pointerId, type: "pointercancel" }); });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("visibilitychange", () => { if (document.hidden && activePointer !== null) { const id = activePointer; activePointer = null; try { canvas.releasePointerCapture(id); } catch (x) { /* 무시 */ } releaseHand(true); } });
addEventListener("blur", () => { if (activePointer !== null) { const id = activePointer; activePointer = null; try { canvas.releasePointerCapture(id); } catch (x) { /* 무시 */ } releaseHand(true); } });

function releaseHand(cancelled) {
  if (S.phase !== "hold") return;
  if (S.mode === "B") { const v = handVelocity(); handPointer = null; if (cancelled) { S.phase = "idle"; $("#hint").textContent = "취소됨 · 다시 잡으면 같은 요청으로 이어가요"; return; } for (const b of live.dice) { const s = Math.hypot(v.x, v.z), k = Math.min(1, s / 30); b.velocity.x = v.x * .7 + b.velocity.x * .3; b.velocity.z = v.z * .7 + b.velocity.z * .3; b.velocity.y = Math.max(b.velocity.y, 1 + k * 3); b.angularVelocity.set(rnd(-1, 1) * (6 + k * 26), rnd(-1, 1) * (4 + k * 12), rnd(-1, 1) * (6 + k * 26)); } throwNow({ v }); return; }
  cupState.held = false;
  if (cancelled || collected < 5) { S.phase = collected >= 5 ? "ready" : "idle"; if (cancelled) $("#hint").textContent = "취소됨 · 다시 잡으면 이어서"; return; }
  const v = new C.Vec3(cupState.vel.x, 0, cupState.vel.z); throwNow({ v }); }
function handVelocity() { const h = handPointer.hist, now = performance.now(); const recent = h.filter((p) => now - p[0] < 90); if (recent.length < 2) return { x: 0, z: 0 }; const a = recent[0], b = recent[recent.length - 1]; const dt = Math.max(.016, (b[0] - a[0]) / 1000); const vx = (b[1] - a[1]) / dt, vz = (b[2] - a[2]) / dt; const s = Math.hypot(vx, vz), cap = 34; const k = s > cap ? cap / s : 1; return { x: vx * k, z: vz * k }; }

/* ------------------------------------------------------------------ 라이브 월드 진행 */
const tmpPos = new C.Vec3();
function dieTopWorld(i) { return live.dice[i].position; }
function launchDie(i) { const d = dstate[i]; d.mode = "fly"; d.t = 0; d.from.copy(live.dice[i].position); d.jitter.set(rnd(-.45, .45), rnd(0, .6), rnd(-.45, .45)); d.spin = new C.Vec3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)); live.dice[i].collisionResponse = false; SFX.pick(); }
function liveStep(dt) {
  const b = live.cup, cs = cupState;
  // --- 컵: 스프링으로 포인터를 따라가며 관성·기울어짐이 생긴다 (게이지 없음)
  if (S.mode !== "B") {
    const ty = cs.held || cs.pos.y > .4 ? CUP.hover : 0; const K = 520, Cd = 36;
    const ax = cs.held ? K * (cs.target.x - cs.pos.x) - Cd * cs.vel.x : -8 * cs.vel.x, ay = K * ((cs.held || cs.pos.y > .4 ? ty : 0) - cs.pos.y) * .5 - Cd * .7 * cs.vel.y, az = cs.held ? K * (cs.target.z - cs.pos.z) - Cd * cs.vel.z : -8 * cs.vel.z;
    cs.accel.set(ax, ay, az); cs.vel.x += ax * dt; cs.vel.y += ay * dt; cs.vel.z += az * dt; const sp = Math.hypot(cs.vel.x, cs.vel.z); if (sp > 46) { cs.vel.x *= 46 / sp; cs.vel.z *= 46 / sp; }
    const nx = cs.pos.x + cs.vel.x * dt, ny = Math.max(0, cs.pos.y + cs.vel.y * dt), nz = cs.pos.z + cs.vel.z * dt; const mx = BOARD.hx - 1.55, mz = BOARD.hz - 1.55;
    cs.pos.set(Math.max(-mx, Math.min(mx, nx)), ny, Math.max(-mz, Math.min(mz, nz))); if (Math.abs(nx) > mx) cs.vel.x *= -.2; if (Math.abs(nz) > mz) cs.vel.z *= -.2;
    // 기울어짐: 가속 방향으로 컵 윗부분이 쏠린다
    const am = Math.hypot(ax, az); const ang = Math.min(.5, am * .0016); const target = new C.Quaternion(); if (am > 1) target.setFromAxisAngle(new C.Vec3(az / am, 0, -ax / am), ang); else target.set(0, 0, 0, 1); cs.lean.slerp(target, Math.min(1, dt * 12), cs.lean); cs.quat.copy(cs.lean);
    drive(b, cs.pos, cs.quat, dt);
    if (cs.hasLid) { const lp = new C.Vec3(0, CUP.H + .35, 0); const wl = cs.quat.vmult(lp); const lpos = new C.Vec3(cs.pos.x + wl.x, cs.pos.y + wl.y, cs.pos.z + wl.z); drive(live.lid, lpos, cs.quat, dt); }
  }
  // --- 주사위 B: 손으로 쥔 덩어리를 스프링으로 따라간다
  if (S.mode === "B" && S.phase === "hold" && handPointer) { const offs = [[-1.2, -.9], [1.2, -.9], [0, 0], [-1.2, 1], [1.2, 1]]; live.dice.forEach((d, i) => { const tx = handPointer.x + offs[i][0], tz = handPointer.z + offs[i][1], ty = 1.9 + (i % 2) * .3; const K = 90, Cd = 14; d.applyForce(new C.Vec3(K * (tx - d.position.x) - Cd * d.velocity.x, K * (ty - d.position.y) - Cd * d.velocity.y + 52 * .9, K * (tz - d.position.z) - Cd * d.velocity.z)); d.angularDamping = .85; d.wakeUp(); }); }
  else live.dice.forEach((d) => { if (d.angularDamping > .5) d.angularDamping = .1; });
  // --- A: 컵이 주사위 곁을 지나면 주사위가 컵으로 뛰어든다
  const now = performance.now();
  if ((S.mode === "A" && cs.held && S.phase === "hold") && collected + flying() < 5 && now - lastLaunch > 110) { for (let i = 0; i < 5; i++) { if (dstate[i].mode !== "scatter") continue; const p = live.dice[i].position; if (Math.hypot(p.x - cs.pos.x, p.z - cs.pos.z) < 2.0) { launchDie(i); lastLaunch = now; break; } } }
  for (let i = 0; i < 5; i++) { const d = dstate[i]; if (d.mode !== "fly") continue; const bd = live.dice[i]; d.t += dt / .34; const u = Math.min(1, d.t); const e = u * u * (3 - 2 * u); const end = new C.Vec3(cs.pos.x + d.jitter.x, cs.pos.y + CUP.H + 1.1 + d.jitter.y, cs.pos.z + d.jitter.z);
    bd.position.set(d.from.x + (end.x - d.from.x) * e, d.from.y + (end.y - d.from.y) * e + Math.sin(Math.PI * u) * 1.6, d.from.z + (end.z - d.from.z) * e); bd.velocity.set(0, 0, 0); bd.angularVelocity.set(d.spin.x, d.spin.y, d.spin.z);
    if (u >= 1) { d.mode = "cup"; bd.collisionResponse = true; bd.velocity.set(cs.vel.x, -4, cs.vel.z); collected++; SFX.collect(); if (collected === 5) onAllCollected(); } }
  live.world.step(dt);
  if (S.mode !== "B") { applyPose(b, cs.pos, cs.quat); if (cs.hasLid) { const wl = cs.quat.vmult(new C.Vec3(0, CUP.H + .35, 0)); live.lid.position.set(cs.pos.x + wl.x, cs.pos.y + wl.y, cs.pos.z + wl.z); live.lid.quaternion.copy(cs.quat); } }
}
const flying = () => dstate.filter((d) => d.mode === "fly").length;
function onAllCollected() { if (live.lid.inWorld) return; cupState.hasLid = true; live.lid.position.set(cupState.pos.x, cupState.pos.y + CUP.H + .35, cupState.pos.z); live.world.addBody(live.lid); live.lid.inWorld = true; if (S.phase === "hold" || S.phase === "idle") { S.phase = cupState.held ? "hold" : "ready"; } $("#hint").textContent = cupState.held ? "마음껏 흔들다가 손을 놓으세요" : "컵을 잡고 흔들다가 놓으세요"; buzz([20, 30, 20]); tone(880, .12, "triangle", .1); updateButtons(); }
function autoCollect() { S.phase = "auto"; const t0 = performance.now(); cupState.pos.set(0, 0, 0); let i = 0; const next = () => { if (round !== round0) return; if (i >= 5) return; const k = i++; launchDie(k); setTimeout(next, 170); }; const round0 = round; cupState.vel.y = 0; cupState.held = false; cupState.pos.y = CUP.hover; setTimeout(next, 450); const poll = setInterval(() => { if (round !== round0) { clearInterval(poll); return; } if (collected === 5) { clearInterval(poll); S.phase = "ready"; $("#hint").textContent = "컵을 잡고 흔들다가 놓으세요"; updateButtons(); } }, 80); void t0; }

/* ------------------------------------------------------------------ 사전 계산 → 재생 */
let rep = null;
async function throwNow({ v, auto }) {
  S.phase = "wait"; updateButtons(); const r = req ? (req.result || await req.p) : null; if (!r) return; req.result = r;
  const dice = r.best.v; stageEl.dataset.tier = ""; setStatus(`요청 ${req.id} · 서버 확정`);
  if (S.mode !== "B") { cupState.held = false; }
  const t0 = performance.now(); const sim = precompute(dice, v); const ms = performance.now() - t0; $("#perf").textContent = `사전 계산 ${ms.toFixed(0)}ms · ${sim.n}프레임 · ${sim.attempts}회 시도`;
  // 눈은 서버 값. 라벨을 사전 계산이 만든 결과 자세에 맞춰 바꾼다 (재생 전이라 도중에 바뀌어 보이지 않는다)
  sim.final.forEach((f, i) => { dieMesh[i].material = relabel(f.topFace, dice[i]); });
  rep = { sim, i: 0, t: 0, sounds: 0, dice, r }; S.phase = "replay"; $("#hint").textContent = ""; if (S.mode !== "B") SFX.whoosh(); updateButtons();
  if (S.reduced) { rep.t = sim.n * DT; }
}
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
function topFaceIndex(q) { let best = -1, bi = 0; for (let k = 0; k < 6; k++) { const v = q.vmult(new C.Vec3(...FACES[k])); if (v.y > best) { best = v.y; bi = k; } } return { idx: bi, flat: best }; }
function relabel(f, v) { const lab = Array(6).fill(0); lab[f] = v; lab[f ^ 1] = 7 - v; const rest = [1, 2, 3, 4, 5, 6].filter((x) => x !== v && x !== 7 - v); const pairs = []; [1, 2, 3].forEach((a) => { if (a !== v && a !== 7 - v) pairs.push([a, 7 - a]); }); shuffle(pairs); const axes = [0, 1, 2].filter((k) => k !== (f >> 1)); axes.forEach((ax, j) => { const [a, b] = Math.random() < .5 ? pairs[j] : [pairs[j][1], pairs[j][0]]; lab[ax * 2] = a; lab[ax * 2 + 1] = b; }); void rest; return lab.map((x) => MATS[x]); }
/** 손을 놓은 순간의 상태에서 새 월드로 끝까지 돌려 모든 프레임을 기록한다. 서로 걸쳐 멈추면 살짝 다른 초기값으로 다시 시도한다. */
function precompute(values, v) {
  let attempts = 0, out = null;
  while (attempts < 5 && !out) { attempts++;
    const events = []; let step = 0; const W = makeWorld((kind, imp, b) => events.push({ s: step, kind, imp })); W.world.allowSleep = true;
    W.dice.forEach((d, i) => { const s = live.dice[i]; d.position.copy(s.position); d.quaternion.copy(s.quaternion); d.velocity.copy(s.velocity); d.angularVelocity.copy(s.angularVelocity); d.collisionResponse = true; d.sleepSpeedLimit = .2; d.sleepTimeLimit = .35; if (attempts > 1) { d.velocity.x += rnd(-1, 1) * attempts; d.velocity.z += rnd(-1, 1) * attempts; d.angularVelocity.x += rnd(-3, 3); } });
    const fromCup = S.mode !== "B"; const cs = cupState; const dir = new C.Vec3(); let initial = null;
    if (fromCup) { const sp = Math.hypot(v.x, v.z); if (sp > 2) dir.set(v.x / sp, 0, v.z / sp); else { dir.set(-cs.pos.x, 0, -cs.pos.z); const l = Math.hypot(dir.x, dir.z) || 1; dir.set(dir.x / l, 0, dir.z / l); if (Math.hypot(cs.pos.x, cs.pos.z) < 1) dir.set(0, 0, -1); } initial = { p: cs.pos.clone(), v: new C.Vec3(v.x, 0, v.z), lean: cs.lean.clone(), dir, dur: .85 - .4 * Math.min(1, Math.hypot(v.x, v.z) / 24) }; W.cup.position.copy(cs.pos); W.cup.quaternion.copy(cs.quat); } else { W.cup.position.set(0, -10, 0); }
    const N = 720, dice = new Float32Array(N * 35), cup = new Float32Array(N * 7); let n = 0, calm = 0; const cp = new C.Vec3(), cq = new C.Quaternion();
    for (let s = 0; s < N; s++) { step = s; const t = (s + 1) * DT; for (let j = 0; j < 2; j++) { if (fromCup) { const tt = (s + (j + 1) / 2) * DT; if (tt > initial.dur + .5) W.cup.collisionResponse = false; spillPose(initial, tt, cp, cq); drive(W.cup, cp, cq, DT / 2); } W.world.step(DT / 2); if (fromCup) applyPose(W.cup, cp, cq); }
      let moving = 0; W.dice.forEach((d, i) => { const o = s * 35 + i * 7; dice[o] = d.position.x; dice[o + 1] = d.position.y; dice[o + 2] = d.position.z; dice[o + 3] = d.quaternion.x; dice[o + 4] = d.quaternion.y; dice[o + 5] = d.quaternion.z; dice[o + 6] = d.quaternion.w; if (d.velocity.length() + d.angularVelocity.length() * .3 > .35) moving++; });
      const co = s * 7; if (fromCup) { cup[co] = W.cup.position.x; cup[co + 1] = W.cup.position.y; cup[co + 2] = W.cup.position.z; cup[co + 3] = W.cup.quaternion.x; cup[co + 4] = W.cup.quaternion.y; cup[co + 5] = W.cup.quaternion.z; cup[co + 6] = W.cup.quaternion.w; } else { cup[co + 1] = -10; cup[co + 6] = 1; }
      n = s + 1; calm = moving ? 0 : calm + 1; if (calm > 24 && t > 1.0) break; }
    const final = W.dice.map((d) => { const tf = topFaceIndex(d.quaternion); return { topFace: tf.idx, flat: tf.flat, y: d.position.y }; });
    const ok = final.every((f) => f.flat > .985 && f.y < .56 && f.y > .44);
    if (ok || attempts >= 5) out = { n, dice, cup, events, final, attempts, ok, fromCup };
  }
  return out; }
function spillPose(init, t, pos, quat) { const tau = .28; const k = tau * (1 - Math.exp(-t / tau)); const mx = BOARD.hx - 1.5, mz = BOARD.hz - 1.5;
  const x = Math.max(-mx, Math.min(mx, init.p.x + init.v.x * k)), z = Math.max(-mz, Math.min(mz, init.p.z + init.v.z * k)); const lift = .45 * Math.min(1, t / .35); let y = init.p.y + lift; if (t > 1.7) y += Math.pow(t - 1.7, 2) * 14; pos.set(x, y, z);
  const u = Math.min(1, t / init.dur), e = u * u * (3 - 2 * u); const phi = 2.25 * e; const tilt = new C.Quaternion(); tilt.setFromAxisAngle(new C.Vec3(init.dir.z, 0, -init.dir.x), phi); const lean = new C.Quaternion(0, 0, 0, 1); init.lean.slerp(lean, Math.min(1, t / .25), lean); tilt.mult(lean, quat); }

/* ------------------------------------------------------------------ 재생과 공개 */
const qA = new T.Quaternion(), qB = new T.Quaternion();
function showFrame(arr, off, i) { return arr[off + i]; }
function replayTick(dt) {
  const { sim } = rep; const slow = S.low ? 0 : [0, .1, .25, .45, .6][rep.r.best.t]; const prog = rep.t / (sim.n * DT); let rate = 1; if (slow && prog > .55) { const k = Math.min(1, (prog - .55) / .3); rate = 1 - slow * k * k * (3 - 2 * k); } rep.t += dt * rate;
  const f = Math.min(sim.n - 1, rep.t / DT); const i0 = Math.floor(f), i1 = Math.min(sim.n - 1, i0 + 1), a = f - i0;
  for (let k = 0; k < 5; k++) { const o0 = i0 * 35 + k * 7, o1 = i1 * 35 + k * 7, d = sim.dice; dieMesh[k].position.set(d[o0] + (d[o1] - d[o0]) * a, d[o0 + 1] + (d[o1 + 1] - d[o0 + 1]) * a, d[o0 + 2] + (d[o1 + 2] - d[o0 + 2]) * a); qA.set(d[o0 + 3], d[o0 + 4], d[o0 + 5], d[o0 + 6]); qB.set(d[o1 + 3], d[o1 + 4], d[o1 + 5], d[o1 + 6]); dieMesh[k].quaternion.copy(qA).slerp(qB, a); }
  if (sim.fromCup) { const c = sim.cup, o0 = i0 * 7, o1 = i1 * 7; cupGroup.position.set(c[o0] + (c[o1] - c[o0]) * a, c[o0 + 1] + (c[o1 + 1] - c[o0 + 1]) * a, c[o0 + 2] + (c[o1 + 2] - c[o0 + 2]) * a); qA.set(c[o0 + 3], c[o0 + 4], c[o0 + 5], c[o0 + 6]); qB.set(c[o1 + 3], c[o1 + 4], c[o1 + 5], c[o1 + 6]); cupGroup.quaternion.copy(qA).slerp(qB, a); }
  while (rep.sounds < sim.events.length && sim.events[rep.sounds].s <= i0) { const ev = sim.events[rep.sounds++]; clack(ev.kind, ev.imp); }
  if (rep.t >= sim.n * DT - 1e-6) finishReplay(); }
function finishReplay() { const { sim } = rep; for (let k = 0; k < 5; k++) { const o = (sim.n - 1) * 35 + k * 7; dieMesh[k].position.set(sim.dice[o], sim.dice[o + 1], sim.dice[o + 2]); dieMesh[k].quaternion.set(sim.dice[o + 3], sim.dice[o + 4], sim.dice[o + 5], sim.dice[o + 6]); }
  const r = rep.r; rep = null; S.phase = "reveal"; updateButtons(); revealMoment(r); }
function skipReplay() { if (S.phase === "replay" && rep) { rep.t = rep.sim.n * DT; rep.sounds = rep.sim.events.length; } }

const fxc = $("#fx"), fx = fxc.getContext("2d"); let parts = [], waves = [], raf2 = 0;
function sizeFx() { const r = stageEl.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); fxc.width = r.width * dpr; fxc.height = r.height * dpr; fx.setTransform(dpr, 0, 0, dpr, 0, 0); }
function fxLoop() { const W = stageEl.clientWidth, H = stageEl.clientHeight; fx.clearRect(0, 0, W, H); const now = performance.now();
  waves = waves.filter((w) => { const k = (now - w.t0) / w.dur; if (k < 0) return true; if (k >= 1) return false; fx.strokeStyle = w.c; fx.globalAlpha = 1 - k; fx.lineWidth = w.w * (1 - k) + 1; fx.beginPath(); fx.arc(W / 2, H * .45, w.r * k, 0, 7); fx.stroke(); return true; });
  parts = parts.filter((p) => { const k = (now - p.t0) / p.life; if (k < 0) return true; if (k >= 1) return false; fx.globalAlpha = 1 - k; fx.fillStyle = p.c; fx.fillRect(p.x + p.vx * k * 60 - p.s / 2, p.y + p.vy * k * 60 + p.g * k * k * 60 - p.s / 2, p.s, p.s * .6); return true; }); fx.globalAlpha = 1; raf2 = (parts.length || waves.length) ? requestAnimationFrame(fxLoop) : 0; }
function burst(t) { if (S.reduced) return; const W = stageEl.clientWidth, H = stageEl.clientHeight, n = Math.round([8, 14, 22, 30, 42][t] * (S.low ? .4 : 1)), now = performance.now(); for (let i = 0; i < n; i++) { const a = Math.PI * 2 * i / n, sp = rnd(1.2, 3.4) * (1 + t * .25); parts.push({ t0: now + rnd(0, 100), life: rnd(700, 1100) + t * 150, x: W / 2, y: H * .45, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: rnd(.2, 1), c: i % 3 ? COL[t] : "#fff", s: rnd(3, 7) }); } if (t >= 1) waves.push({ t0: now, dur: 650, c: COL[t], r: W * .5, w: 5 }); if (t === 4) waves.push({ t0: now + 150, dur: 800, c: "#fff", r: W * .7, w: 7 }); if (!raf2) raf2 = requestAnimationFrame(fxLoop); }
async function revealMoment(r) { const t = r.best.t, b = r.best; stageEl.dataset.tier = TIERS[t] ? String(t) : ""; stageEl.style.setProperty("--tc", COL[t]);
  const c = $("#callout"); $("#co-h").textContent = HANDS[b.h][0]; $("#co-t").textContent = TIERS[t]; c.style.setProperty("--c", COL[t]); c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop");
  burst(t); SFX.reveal(t, b.dup); const len = S.reduced ? 300 : [700, 900, 1200, 1500, 2000][t]; await new Promise((res) => setTimeout(res, len));
  if (S.count === 10) playTen(r); else showResult(b); }
function showResult(b) { const el = $("#result"); const [ico, name] = b.item; el.style.setProperty("--c", COL[b.t]); el.className = "result on " + (b.dup ? "dup" : "new");
  el.innerHTML = `<div class="art">${ico}<span class="badge">${b.dup ? "이미 보유" : "NEW"}</span></div><h4>${name}</h4><div class="meta">${TIERS[b.t]} · ${HANDS[b.h][0]}</div>${b.dup ? `<span class="tag dupt">🪙 +${REFUND[b.t]}코인 환급</span>` : `<span class="tag new">새 상품 획득</span>`}<div class="acts"><button class="btn sec" id="rc-close">확인</button><button class="btn" id="rc-again">한 번 더</button></div>`;
  if (b.dup) { S.coins += REFUND[b.t]; coinGain(REFUND[b.t]); }
  $("#rc-close").onclick = () => { newRound(); }; $("#rc-again").onclick = () => { newRound(); }; S.phase = "result"; updateButtons(); }
function playTen(r) { const g = $("#grid10"); g.hidden = false; g.innerHTML = ""; const ds = r.draws; ds.forEach((d) => { const c = document.createElement("div"); c.className = "card"; c.style.setProperty("--c", COL[d.t]); c.innerHTML = `<div class="in">${d.item[0]}<span class="b ${d.dup ? "d" : "n"}">${d.dup ? "+" + REFUND[d.t] : "NEW"}</span></div>`; g.appendChild(c); });
  const cards = [...g.children]; let i = 0, done = false; const timers = []; const finish = () => { if (done) return; done = true; timers.forEach(clearTimeout); cards.forEach((c) => c.classList.add("flip")); summary(ds); }; stageEl.onclick = finish;
  const next = () => { if (done || i >= cards.length) { if (!done && i >= cards.length) timers.push(setTimeout(finish, 350)); return; } const d = ds[i]; cards[i].classList.add("flip"); if (d.t >= 2) cards[i].classList.add("big"); tone(600 + d.t * 100, .06, "triangle", .08); if (d.t >= 2) SFX.reveal(d.t, d.dup); i++; timers.push(setTimeout(next, [140, 260, 440, 700, 1100][d.t])); }; timers.push(setTimeout(next, 300)); }
function summary(ds) { stageEl.onclick = null; const el = $("#result"); const cnt = [0, 0, 0, 0, 0]; ds.forEach((d) => cnt[d.t]++); const nw = ds.filter((d) => !d.dup).length, refund = ds.filter((d) => d.dup).reduce((s, d) => s + REFUND[d.t], 0); const best = ds.reduce((a, b) => (b.t > a.t ? b : a));
  S.coins += refund; if (refund) coinGain(refund); el.style.setProperty("--c", COL[best.t]); el.className = "result on sum";
  el.innerHTML = `<h4>10회 결과</h4><div class="sum">${cnt.map((n, i) => n ? `<span style="color:${COL[i]}">${TIERS[i]} ${n}</span>` : "").join("")}</div><div class="meta">신규 ${nw}개 · 중복 ${10 - nw}개 · 환급 +${refund.toLocaleString("ko-KR")}코인</div><div class="meta">최고: ${TIERS[best.t]} · ${best.item[1]} ${best.dup ? "(중복)" : "(NEW)"}</div><div class="acts"><button class="btn sec" id="rc-close">확인</button><button class="btn" id="rc-again">10회 더</button></div>`;
  $("#rc-close").onclick = $("#rc-again").onclick = () => newRound(); S.phase = "result"; updateButtons(); }
function coinGain(n) { renderCoins(); const g = $("#gain"); g.textContent = "+" + n; g.classList.add("on"); setTimeout(() => g.classList.remove("on"), 1500); tone(1318, .08, "triangle", .08); }
const renderCoins = () => { $("#coins").textContent = S.coins.toLocaleString("ko-KR"); };

/* ------------------------------------------------------------------ 간편 뽑기 / 건너뛰기 / 제어 */
async function quick() { if (S.phase !== "idle" && S.phase !== "ready") return; A(); startRequest(); S.phase = "wait"; updateButtons(); await req.p; req.result = req.result || await req.p;
  if (S.mode === "B") { live.dice.forEach((b, i) => { b.position.set(rnd(-2, 2), 2.2 + i * .35, BOARD.hz - 1.3 - rnd(0, 1)); b.velocity.set(rnd(-4, 4), 4, -rnd(16, 26)); b.angularVelocity.set(rnd(-20, 20), rnd(-12, 12), rnd(-20, 20)); }); throwNow({ v: { x: 0, z: 0 } }); return; }
  const cs = cupState; cs.pos.set(0, CUP.hover, 0.5); cs.vel.set(0, 0, 0); cs.quat.set(0, 0, 0, 1); cs.lean.set(0, 0, 0, 1); live.dice.forEach((b, i) => { const lower = i < 3, a = lower ? i * 2.094 : (i - 3) * 3.14 + .5, r = lower ? .62 : .3; b.position.set(Math.cos(a) * r + cs.pos.x, cs.pos.y + (lower ? .75 : 1.95), Math.sin(a) * r + cs.pos.z); b.velocity.set(0, 0, 0); b.angularVelocity.set(rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)); b.quaternion.setFromAxisAngle(new C.Vec3(0, 1, 0), rnd(0, 6)); }); throwNow({ v: { x: rnd(-6, 6), z: -rnd(8, 18) } }); }
function newRound() { resetRound(); }
function updateButtons() { const p = S.phase; $("#quick").disabled = !(p === "idle" || p === "ready"); $("#skip").disabled = !(p === "replay" || p === "auto"); }
$("#quick").onclick = quick; $("#skip").onclick = () => { if (S.phase === "replay") skipReplay(); };
stageEl.addEventListener("click", (e) => { if (S.phase === "replay" && (e.timeStamp - lastPointerEnd) > 500) skipReplay(); });
document.querySelectorAll("#concept button").forEach((b) => b.addEventListener("click", () => { if (S.phase === "replay" || S.phase === "wait") return; S.mode = b.dataset.c; document.querySelectorAll("#concept button").forEach((x) => x.setAttribute("aria-pressed", x === b)); $("#cdesc").textContent = DESC[S.mode]; resetCup(); newRound(); }));
function resetCup() { cupGroup.visible = S.mode !== "B"; cupShadow.visible = S.mode !== "B"; }
document.querySelectorAll("#cnt button").forEach((b) => b.addEventListener("click", () => { if (S.phase === "replay" || S.phase === "wait" || S.phase === "hold") return; S.count = +b.dataset.n; document.querySelectorAll("#cnt button").forEach((x) => x.setAttribute("aria-pressed", x === b)); $("#cost").textContent = S.count === 10 ? "10회 2,500코인" : "1회 250코인"; newRound(); }));
document.querySelectorAll(".chip[data-f]").forEach((b) => b.addEventListener("click", () => { S.force = +b.dataset.f; document.querySelectorAll(".chip[data-f]").forEach((x) => x.setAttribute("aria-pressed", x === b)); if (S.mode === "C" && (S.phase === "idle" || S.phase === "ready" || S.phase === "auto")) newRound(); }));
const tog = (id, key, on, off, after) => $(id).addEventListener("click", () => { S[key] = !S[key]; $(id).setAttribute("aria-pressed", S[key]); $(id).textContent = S[key] ? on : off; if (after) after(); });
tog("#o-sound", "sound", "소리 켬", "소리 끔"); tog("#o-motion", "reduced", "모션 줄임 ✓", "모션 줄이기"); tog("#o-low", "low", "저사양 ✓", "저사양 모드", () => fitCamera());
if (S.reduced) { $("#o-motion").setAttribute("aria-pressed", "true"); $("#o-motion").textContent = "모션 줄임 ✓"; }
const DESC = { A: "A 수동 수집: 컵을 잡고 주사위 위를 지나가면 주사위가 컵으로 뛰어듭니다. 5개가 모이면 자동으로 흔들기 상태가 되고, 손을 놓으면 컵이 기울어지며 쏟아져요.", B: "B 직접 던지기: 주사위를 눌러 잡고 끌었다가 원하는 속도로 놓으세요. 약하게 놓으면 톡 떨어지고, 튕기듯 놓으면 멀리 굴러가요.", C: "C 자동 수집: 주사위가 컵으로 알아서 모입니다. 컵을 잡고 흔들다가 놓기만 하면 돼요." };

/* ------------------------------------------------------------------ 루프 */
let last = performance.now(), acc = 0, fpsN = 0, fpsT = 0; const FPS = [];
function frame(now) { const dt = Math.min(.05, (now - last) / 1000); last = now; fpsN++; fpsT += dt; if (fpsT > 1) { $("#fps").textContent = Math.round(fpsN / fpsT) + " fps"; fpsN = 0; fpsT = 0; }
  if (S.phase === "replay" && rep) replayTick(dt);
  else if (S.phase !== "reveal" && S.phase !== "result") { acc += dt; let guard = 0; while (acc >= DT && guard++ < 5) { liveStep(DT); acc -= DT; } syncLive(); }
  renderer.render(scene, camera); requestAnimationFrame(frame); }
function syncLive() { live.dice.forEach((b, i) => { dieMesh[i].position.copy(b.position); dieMesh[i].quaternion.copy(b.quaternion); }); cupGroup.position.copy(cupState.pos); cupGroup.quaternion.copy(cupState.quat); if (S.mode === "B") cupGroup.visible = false;
  dieShadow.forEach((s, i) => { const p = dieMesh[i].position; s.position.set(p.x, .012, p.z); const h = Math.max(0, p.y - .5); s.scale.setScalar(1 + h * .12); s.material = shadowMat; }); cupShadow.position.set(cupState.pos.x, .014, cupState.pos.z); }
let inited = false;
const ro = new ResizeObserver(() => { sizeFx(); if (!stageEl.clientWidth) return; const a = stageEl.clientWidth / Math.max(1, stageEl.clientHeight), portrait = a < .95; if (!inited) { inited = true; resetRound(); } else if (portrait !== (BOARD.hz > BOARD.hx) && (S.phase === "idle" || S.phase === "ready" || S.phase === "auto") && activePointer === null) resetRound(); else fitCamera(); });
ro.observe(stageEl);
// 재생 중에도 그림자와 컵 그림자가 따라가도록 보정
const _origRender = renderer.render.bind(renderer); renderer.render = (s, c) => { if (S.phase === "replay" || S.phase === "reveal" || S.phase === "result") { dieShadow.forEach((sh, i) => { const p = dieMesh[i].position; sh.position.set(p.x, .012, p.z); sh.scale.setScalar(1 + Math.max(0, p.y - .5) * .12); }); cupShadow.position.set(cupGroup.position.x, .014, cupGroup.position.z); cupShadow.visible = S.mode !== "B" && cupGroup.position.y < 6; } _origRender(s, c); };
window.__gacha = { makeWorld, drive, spillPose, applyPose, CUP, DT, camera, dieMesh, S, live, cupState, get rep() { return rep; }, dstate, resetRound, precompute, quick, get req() { return req; } };
renderCoins(); $("#cdesc").textContent = DESC.A; sizeFx(); requestAnimationFrame(frame);
})();
