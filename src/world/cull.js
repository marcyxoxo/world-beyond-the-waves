// Instance culling and two-step level of detail. Thousands of corals, palms and
// trees are repacked each time the view moves, so the GPU only ever sees the ones
// that can reach the screen, and distant ones arrive in a lighter form.
import * as THREE from 'three';

// render layer for everything that only exists beneath the surface (the mirror skips it)
export const UNDER = 2;

export function createCuller() {
  const sets = [];
  const M = new THREE.Matrix4(), P = new THREE.Matrix4(), c = new THREE.Vector3(), sc = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const lastPos = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector3(), dir = new THREE.Vector3();
  let lastFov = 0, lastAspect = 0;

  // opts: far (lighter geometry), near (switch distance), max (draw distance),
  // under (lives below the sea: full frustum, hidden sooner from the air)
  function add(mesh, opts) {
    const geo = mesh.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const n = mesh.count, src = mesh.instanceMatrix.array.slice(0, n * 16), col = mesh.instanceColor ? mesh.instanceColor.array.slice(0, n * 3) : null;
    const sph = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      M.fromArray(src, i * 16);
      c.copy(geo.boundingSphere.center).applyMatrix4(M); sc.setFromMatrixScale(M);
      sph.set([c.x, c.y, c.z, geo.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z)], i * 4);
    }
    const prep = (m) => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; return m; };
    prep(mesh);
    let far = null;
    if (opts.far) {
      far = new THREE.InstancedMesh(opts.far, mesh.material, n);
      if (col) far.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      far.count = 0; far.visible = false; far.castShadow = false; far.receiveShadow = mesh.receiveShadow; far.layers.mask = mesh.layers.mask;
      prep(far); mesh.parent.add(far);
    }
    sets.push({ mesh, far, src, col, sph, n, near: opts.near ?? 80, max: opts.max ?? 1e9, under: !!opts.under, min: opts.min ?? 0.0022 });
  }

  const put = (S, mesh, k, i) => {
    const a = mesh.instanceMatrix.array, s = S.src;
    for (let q = 0; q < 16; q++) a[k * 16 + q] = s[i * 16 + q];
    if (S.col) { const t = mesh.instanceColor.array; t[k * 3] = S.col[i * 3]; t[k * 3 + 1] = S.col[i * 3 + 1]; t[k * 3 + 2] = S.col[i * 3 + 2]; }
  };
  const flush = (S, mesh, k) => {
    mesh.count = k; mesh.visible = k > 0;
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, Math.max(1, k) * 16); mesh.instanceMatrix.needsUpdate = true;
    if (S.col) mesh.instanceColor.needsUpdate = true;
  };

  function update(camera, force) {
    camera.getWorldDirection(dir);
    const p = camera.position;
    if (!force && p.distanceToSquared(lastPos) < 2.2 && dir.dot(lastDir) > 0.99965 && Math.abs(camera.fov - lastFov) < 0.6 && Math.abs(camera.aspect - lastAspect) < 0.01) return;
    lastPos.copy(p); lastDir.copy(dir); lastFov = camera.fov; lastAspect = camera.aspect;
    frustum.setFromProjectionMatrix(P.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const planes = frustum.planes, air = Math.max(0, p.y);
    for (const S of sets) {
      let a = 0, b = 0;
      // seen from the air the water swallows the deeper gardens quickly
      const max = S.under ? (p.y > 0.5 ? S.max * 1.15 : S.max) : S.max;
      // things above the sea are also needed by its mirror, so only the side planes apply
      const count = S.under ? 6 : 2;
      for (let i = 0; i < S.n; i++) {
        const x = S.sph[i * 4], y = S.sph[i * 4 + 1], z = S.sph[i * 4 + 2], r = S.sph[i * 4 + 3];
        const dx = x - p.x, dy = y - p.y, dz = z - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d - r > max) continue;
        if (S.under && air > 0.5 && y + r < -16 - 1400 / (air + 40)) continue;
        if (r < d * S.min) continue;
        const margin = r + 2.5 + d * 0.035;
        let out = false;
        if (d > margin) for (let q = 0; q < count; q++) { const L = planes[q]; if (L.normal.x * x + L.normal.y * y + L.normal.z * z + L.constant < -margin) { out = true; break; } }
        if (out) continue;
        if (!S.far || d - r < S.near) put(S, S.mesh, a++, i); else put(S, S.far, b++, i);
      }
      flush(S, S.mesh, a);
      if (S.far) flush(S, S.far, b);
    }
  }
  // draw everything at full detail again (used to compare against the culled view)
  function reveal() {
    for (const S of sets) { for (let i = 0; i < S.n; i++) put(S, S.mesh, i, i); flush(S, S.mesh, S.n); if (S.far) flush(S, S.far, 0); }
    lastPos.set(1e9, 0, 0);
  }
  return { add, update, reveal };
}
