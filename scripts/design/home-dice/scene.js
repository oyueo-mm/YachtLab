// Source of src/design/art/home-dice.webp (DESIGN-REVIEW-1): our own three.js scene, no third-party art. Serve this folder with vite, open
// index.html?w=1320&h=900&n=32 and save window.done; then crop to 40,16-1320,800, fade the outer 40/24 px of the shadow and scale to 960x588.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
const Q = new URLSearchParams(location.search), W = +(Q.get("w") ?? 1500), H = +(Q.get("h") ?? 1000), N = +(Q.get("n") ?? 48);
const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
r.setSize(W, H); r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02;
const scene = new THREE.Scene(); scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.26;
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
const S = 512;
function face(v) {
  const c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d"); g.fillStyle = "#fbf8f1"; g.fillRect(0, 0, S, S);
  const n = document.createElement("canvas"); n.width = n.height = S; const ng = n.getContext("2d"), im = ng.createImageData(S, S), d = im.data; for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = 128; d[i + 2] = d[i + 3] = 255; }
  const R = v === 1 ? 74 : 46;
  for (const [px, py] of PIPS[v]) { const cx = S / 2 + px * S * 0.255, cy = S / 2 + py * S * 0.255;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R); const col = v === 1 ? ["#b3202a", "#8d141d"] : ["#23211f", "#121110"]; gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const q = Math.hypot(x, y) / R; if (q >= 1) continue; const k = q * 0.72, z = Math.sqrt(1 - k * k), l = q || 1, i = ((Math.round(cy) + y) * S + Math.round(cx) + x) * 4; d[i] = 128 - (x / R / l) * k * 127; d[i + 1] = 128 + (y / R / l) * k * 127; d[i + 2] = 128 + z * 127; } }
  ng.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; const nt = new THREE.CanvasTexture(n); nt.anisotropy = 16;
  return new THREE.MeshPhysicalMaterial({ map: t, normalMap: nt, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.22 });
}
// +x 3, -x 4, +y 6, -y 1, +z 5, -z 2
const mats = [3, 4, 6, 1, 5, 2].map(face), geo = new RoundedBoxGeometry(1, 1, 1, 10, 0.15);
const top = { 6: [0, 0, 0], 5: [-Math.PI / 2, 0, 0], 3: [0, 0, Math.PI / 2], 1: [Math.PI, 0, 0] };
function die(x, y, z, yaw, v = 6, tilt = null) { const m = new THREE.Mesh(geo, mats), o = new THREE.Group(); m.rotation.set(...top[v]); o.add(m); o.rotation.set(tilt ? tilt[0] : 0, yaw, tilt ? tilt[1] : 0, "YXZ"); o.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(o); }
die(-1.62, .5, .25, .42); die(-.38, .5, -.72, -.28); die(.02, .5, .82, .12); die(1.22, .5, .02, -.5); die(2.02, 1.42, -.95, .55, 6, [.5, -.42]);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: .62 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const key = new THREE.DirectionalLight(0xffeeda, 3.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 22 }); key.shadow.bias = -0.0004; key.shadow.normalBias = .02; scene.add(key);
const rim = new THREE.DirectionalLight(0xffd9c4, 0.0); rim.position.set(6, 2.4, -5); scene.add(rim);
const cam = new THREE.PerspectiveCamera(19, W / H, .1, 60); cam.position.set(0, 8.2, 9.4); cam.lookAt(.3, .55, -.1);
const acc = new Float32Array(W * H * 4), buf = new Uint8Array(W * H * 4), gl = r.getContext();
for (let i = 0; i < N; i++) { const a = i * 2.39996, q = Math.sqrt((i + .5) / N); key.position.set(-4.6 + Math.cos(a) * q * 1.5, 8.4, 3.2 + Math.sin(a) * q * 1.5); cam.setViewOffset(W, H, ((i * .618) % 1) - .5, ((i * .755) % 1) - .5, W, H); r.render(scene, cam); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf); for (let k = 0; k < acc.length; k++) acc[k] += buf[k]; }
const out = document.createElement("canvas"); out.width = W; out.height = H; const o = out.getContext("2d"), im = o.createImageData(W, H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = ((H - 1 - y) * W + x) * 4, t = (y * W + x) * 4, al = acc[s + 3] / N; im.data[t + 3] = al; for (let k = 0; k < 3; k++) im.data[t + k] = al ? Math.min(255, (acc[s + k] / N) * 255 / al) : 0; }
o.putImageData(im, 0, 0); document.body.prepend(out); window.done = out.toDataURL("image/webp", .84);
