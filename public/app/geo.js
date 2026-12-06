// 几何/相机工具：全部使用本地 ENU 右手系（X 东 / Y 北 / Z 上）
import { SCENE_ORIGIN } from './config.js';

const C = window.Cesium;

export const DEG = Math.PI / 180;
export const UP = [0, 0, 1];

export function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
export function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function len(a) { return Math.hypot(a[0], a[1], a[2]); }
export function norm(a) {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
export function lerp(a, b, t) { return a + (b - a) * t; }

export class Frame {
  constructor() {
    const origin = C.Cartesian3.fromDegrees(SCENE_ORIGIN.lon, SCENE_ORIGIN.lat, SCENE_ORIGIN.height);
    this.enu = C.Transforms.eastNorthUpToFixedFrame(origin);
    this.inv = C.Matrix4.inverseTransformation(this.enu, new C.Matrix4());
    this.origin = origin;
    // 本地 -> 世界
    this.toWorld = (p) => C.Matrix4.multiplyByPoint(this.enu, new C.Cartesian3(p[0], p[1], p[2]), new C.Cartesian3());
    // 世界 -> 本地
    this.toLocal = (w) => {
      const p = C.Matrix4.multiplyByPoint(this.inv, w, new C.Cartesian3());
      return [p.x, p.y, p.z];
    };
    this.enuRotation = C.Matrix4.getMatrix3(this.enu, new C.Matrix3());
  }
}

// 由机位与朝向构造相机基（本地坐标）
export function cameraBasis(position, target) {
  const forward = norm(sub(target, position));
  let right = cross(forward, UP);
  if (len(right) < 1e-6) right = [1, 0, 0];
  right = norm(right);
  const up = norm(cross(right, forward));
  return { position, forward, right, up };
}

export function perspectiveMatrix(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY * 0.5);
  const a = new Float64Array(16);
  a[0] = f / aspect;
  a[5] = f;
  a[10] = (far + near) / (near - far);
  a[11] = -1;
  a[14] = (2 * far * near) / (near - far);
  return C.Matrix4.fromArray(a);
}

// 本地坐标下的视图矩阵（世界->相机）
export function localViewMatrix(basis) {
  const { position: p, right: r, up: u, forward: f } = basis;
  const a = new Float64Array(16);
  a[0] = r[0]; a[1] = u[0]; a[2] = -f[0]; a[3] = 0;
  a[4] = r[1]; a[5] = u[1]; a[6] = -f[1]; a[7] = 0;
  a[8] = r[2]; a[9] = u[2]; a[10] = -f[2]; a[11] = 0;
  a[12] = -dot(r, p); a[13] = -dot(u, p); a[14] = dot(f, p); a[15] = 1;
  return C.Matrix4.fromArray(a);
}

// 本地点投影到该相机画面，返回 { u, v, depth }（u,v ∈ [0,1]，v=0 为画面上边缘）
export function projectToImage(basis, fovY, aspect, p) {
  const d = sub(p, basis.position);
  const z = dot(d, basis.forward); // 相机前方为正
  if (z <= 0.001) return null;
  const tanY = Math.tan(fovY * 0.5);
  const tanX = tanY * aspect;
  const x = dot(d, basis.right);
  const y = dot(d, basis.up);
  const ndcX = x / (z * tanX);
  const ndcY = y / (z * tanY);
  return { u: ndcX * 0.5 + 0.5, v: 0.5 - ndcY * 0.5, depth: z, inside: Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1 };
}

// 画面像素 -> 本地方向向量
export function rayFromImage(basis, fovY, aspect, u, v) {
  const ndcX = u * 2 - 1;
  const ndcY = 1 - v * 2;
  const tanY = Math.tan(fovY * 0.5);
  const tanX = tanY * aspect;
  const dir = add(
    add(mul(basis.right, ndcX * tanX), mul(basis.up, ndcY * tanY)),
    mul(basis.forward, 1)
  );
  return norm(dir);
}

// 射线与 z = height 平面求交
export function rayPlaneZ(origin, dir, height) {
  if (Math.abs(dir[2]) < 1e-6) return null;
  const t = (height - origin[2]) / dir[2];
  if (t <= 0) return null;
  return add(origin, mul(dir, t));
}

// 射线与轴对齐盒求交（返回入射点）
export function rayAABB(origin, dir, boxMin, boxMax) {
  let tmin = -Infinity, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-8) {
      if (origin[i] < boxMin[i] || origin[i] > boxMax[i]) return null;
      continue;
    }
    const t1 = (boxMin[i] - origin[i]) / dir[i];
    const t2 = (boxMax[i] - origin[i]) / dir[i];
    const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
    tmin = Math.max(tmin, lo);
    tmax = Math.min(tmax, hi);
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  const t = tmin > 0 ? tmin : tmax;
  return add(origin, mul(dir, t));
}

export function headingPitchFromDir(dir) {
  return { heading: Math.atan2(dir[0], dir[1]), pitch: Math.asin(Math.max(-1, Math.min(1, dir[2]))) };
}
