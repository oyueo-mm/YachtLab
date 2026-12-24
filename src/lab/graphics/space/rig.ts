import * as THREE from "three";

/**
 * Lens-shift camera of the real-time board spaces.
 *
 * The dice camera (src/dice3d/table.ts) looks straight down with a 24° lens, so the tray's floor is the screen. A space that is drawn under those dice
 * has to agree with it on the floor plane, or the dice slide over the scenery. This camera also looks straight down, but stands `shift` die edges
 * toward the player, with an off-centre frustum aimed back at the tray. The floor (y = 0) then lands on exactly the same pixels as in the dice camera,
 * while anything with height leans up the screen and shows its front, like looking at a stage from the stalls.
 *
 * World units: one die edge = 1, x to the right, y up, z toward the player, the tray's top-left corner at (0, 0, 0).
 */
const DICE_FOV = (24 * Math.PI) / 180;

export function placeShiftCamera(cam: THREE.PerspectiveCamera, W: number, H: number, height: number, shift: number, far = 120) {
  const dice = H / 2 / Math.tan(DICE_FOV / 2);
  // half extents of the floor the dice camera sees (its frame is exact at the top faces, one edge above the floor)
  const k = (dice + 1) / dice, hw = (W / 2) * k, hh = (H / 2) * k;
  const near = height * 0.2, s = near / height;
  cam.position.set(W / 2, height, H / 2 + shift);
  cam.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  cam.near = near;
  cam.far = far;
  cam.projectionMatrix.makePerspective(-hw * s, hw * s, (hh + shift) * s, (-hh + shift) * s, near, far);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  cam.updateMatrixWorld(true);
}
