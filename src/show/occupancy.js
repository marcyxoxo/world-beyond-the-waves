// A coarse voxel map of everything solid around the waters she patrols, so the
// cameras that orbit her can slide past towers and coral instead of into them.
import * as THREE from 'three';
import { height } from '../world/terrain.js';

const X0 = -230, X1 = 310, Y0 = -78, Y1 = 8, Z0 = -470, Z1 = -30, C = 3;
const NX = Math.ceil((X1 - X0) / C), NY = Math.ceil((Y1 - Y0) / C), NZ = Math.ceil((Z1 - Z0) / C);

export function buildOccupancy(groups) {
  const grid = new Uint8Array(NX * NY * NZ);
  const set = (x, y, z) => {
    const i = Math.floor((x - X0) / C), j = Math.floor((y - Y0) / C), k = Math.floor((z - Z0) / C);
    if (i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ) grid[(k * NY + j) * NX + i] = 1;
  };
  const box = new THREE.Box3(), M = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const fillBox = (bb) => {
    if (bb.max.x < X0 || bb.min.x > X1 || bb.max.z < Z0 || bb.min.z > Z1 || bb.max.y < Y0 || bb.min.y > Y1) return;
    const sx = (bb.max.x - bb.min.x) * 0.16, sz = (bb.max.z - bb.min.z) * 0.16;
    for (let x = bb.min.x + sx; x <= bb.max.x - sx + 0.01; x += C * 0.8) for (let y = bb.min.y; y <= bb.max.y; y += C * 0.8) for (let z = bb.min.z + sz; z <= bb.max.z - sz + 0.01; z += C * 0.8) set(x, y, z);
  };
  for (const g of groups) {
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      const geo = o.geometry;
      if (o.isInstancedMesh) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); box.copy(geo.boundingBox).applyMatrix4(M); if (box.max.x - box.min.x < 90) fillBox(box); }
        return;
      }
      const p = geo.attributes.position, idx = geo.index;
      if (!idx || p.itemSize < 3) return;
      geo.computeBoundingSphere();
      for (let t = 0; t < idx.count; t += 3) {
        a.fromBufferAttribute(p, idx.getX(t)).applyMatrix4(o.matrixWorld);
        if (a.x < X0 - 40 || a.x > X1 + 40 || a.z < Z0 - 40 || a.z > Z1 + 40 || a.y > Y1 + 40 || a.y < Y0 - 40) continue;
        b.fromBufferAttribute(p, idx.getX(t + 1)).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(p, idx.getX(t + 2)).applyMatrix4(o.matrixWorld);
        const L = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        if (L > 90) continue;
        const n = Math.max(1, Math.ceil(L / (C * 0.8)));
        for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const s = u / n, q = v / n, w = 1 - s - q; set(a.x * w + b.x * s + c.x * q, a.y * w + b.y * s + c.y * q, a.z * w + b.z * s + c.z * q); }
      }
    });
  }
  const solid = (x, y, z) => {
    const i = Math.floor((x - X0) / C), j = Math.floor((y - Y0) / C), k = Math.floor((z - Z0) / C);
    if (i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ && grid[(k * NY + j) * NX + i]) return true;
    return y < height(x, z) + 1;
  };
  // distance from `from` along unit `dir` that stays clear, searched between near and far
  return {
    clear(from, dir, near, far) {
      for (let d = near; d <= far; d += 2.2) if (solid(from.x + dir.x * d, from.y + dir.y * d, from.z + dir.z * d)) return d;
      return far;
    },
  };
}
