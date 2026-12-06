// 生成演示用的 Mesh 场景模型（展台 / 保护围栏 / 监测立杆 / 值守舱）为 glTF
// 本地坐标系：X 东、Y 北、Z 上，单位米；导出时转换成 glTF 的 Y-up。
const fs = require('fs');
const path = require('path');

const positions = [];
const normals = [];
const uvs = [];
const indices = [];

function pushQuad(a, b, c, d, n, uvScale = 1) {
  const base = positions.length / 3;
  const verts = [a, b, c, d];
  const quadUV = [[0, 0], [uvScale, 0], [uvScale, uvScale], [0, uvScale]];
  verts.forEach((v, i) => {
    positions.push(v[0], v[1], v[2]);
    normals.push(n[0], n[1], n[2]);
    uvs.push(quadUV[i][0], quadUV[i][1]);
  });
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function box(cx, cy, z0, z1, sx, sy, uvScale = 1, withBottom = false) {
  const hx = sx / 2, hy = sy / 2;
  const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy;
  // +Z
  pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], uvScale);
  // -Y
  pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0], uvScale);
  // +Y
  pushQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], uvScale);
  // -X
  pushQuad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0], uvScale);
  // +X
  pushQuad([x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [1, 0, 0], uvScale);
  if (withBottom) {
    pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], uvScale);
  }
}

function cylinder(cx, cy, z0, z1, r, seg = 12) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const p0 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r];
    const p1 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r];
    const n0 = [Math.cos(a0), Math.sin(a0), 0];
    const n1 = [Math.cos(a1), Math.sin(a1), 0];
    const base = positions.length / 3;
    positions.push(p0[0], p0[1], z0, p1[0], p1[1], z0, p1[0], p1[1], z1, p0[0], p0[1], z1);
    normals.push(...n0, ...n1, ...n1, ...n0);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

// ---- 场景构件 ----
// 基台：18 x 15 米，顶面 z=0
box(0, 0, -0.7, 0, 18, 15, 6, false);
// 基台收边
box(0, 0, -0.8, -0.45, 19, 16, 6, false);
// 中央展台
box(0, 0, 0, 0.28, 8.6, 7.2, 3, false);
box(0, 0, 0, 0.12, 9.4, 8.0, 3, false);

// 北侧 / 东侧背景墙
box(0, 7.2, 0, 2.8, 15, 0.38, 3, false);
box(8.4, 0, 0, 2.8, 0.38, 13.4, 3, false);
// 南侧矮墙（中间留出入口）
box(-5.0, -7.2, 0, 1.05, 7.2, 0.32, 2, false);
box(5.0, -7.2, 0, 1.05, 7.2, 0.32, 2, false);

// 三根监测立杆（杆 + 云台 + 相机罩）
const poles = [
  { x: -7.6, y: 5.6, h: 5.55 },
  { x: 7.0, y: -4.8, h: 4.95 },
  { x: 7.4, y: 6.2, h: 6.25 },
];
poles.forEach((p) => {
  cylinder(p.x, p.y, 0, p.h, 0.13, 14);
  box(p.x, p.y, p.h, p.h + 0.18, 0.48, 0.48, 1, false);
  box(p.x + 0.26, p.y, p.h + 0.2, p.h + 0.48, 0.48, 0.26, 1, false);
});

// 值守舱
box(-8.0, -5.4, 0, 2.2, 2.4, 1.9, 3, false);

// 南侧保护围栏立柱
for (let i = -3; i <= 3; i++) {
  if (i === 0) continue;
  cylinder(i * 1.9, -8.0, 0, 0.95, 0.055, 8);
}

// ---- glTF 导出（Z-up -> Y-up）----
const posArr = new Float32Array(positions.length);
for (let i = 0; i < positions.length; i += 3) {
  posArr[i] = positions[i];
  posArr[i + 1] = positions[i + 2];
  posArr[i + 2] = -positions[i + 1];
}
const normArr = new Float32Array(normals.length);
for (let i = 0; i < normals.length; i += 3) {
  normArr[i] = normals[i];
  normArr[i + 1] = normals[i + 2];
  normArr[i + 2] = -normals[i + 1];
}
const uvArr = new Float32Array(uvs);
const idxArr = new Uint32Array(indices);

const chunks = [];
let offset = 0;
function addChunk(arr) {
  const buf = Buffer.from(arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength));
  const pad = (4 - buf.length % 4) % 4;
  const out = pad ? Buffer.concat([buf, Buffer.alloc(pad)]) : buf;
  const view = { buffer: 0, byteOffset: offset, byteLength: buf.length, target: 34962 };
  chunks.push(out);
  offset += out.length;
  return view;
}
const vPos = addChunk(posArr);
const vNrm = addChunk(normArr);
const vUv = addChunk(uvArr);
const vIdx = addChunk(idxArr);
vIdx.target = 34963;

const minPos = [Infinity, Infinity, Infinity];
const maxPos = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < posArr.length; i += 3) {
  for (let k = 0; k < 3; k++) {
    minPos[k] = Math.min(minPos[k], posArr[i + k]);
    maxPos[k] = Math.max(maxPos[k], posArr[i + k]);
  }
}

const gltf = {
  asset: { version: '2.0', generator: 'demo-mesh' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'site' }],
  meshes: [{
    primitives: [{
      attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
      indices: 3,
      material: 0,
    }],
  }],
  materials: [{
    name: 'structure',
    pbrMetallicRoughness: {
      baseColorFactor: [0.27, 0.31, 0.37, 1],
      metallicFactor: 0.18,
      roughnessFactor: 0.72,
    },
    doubleSided: false,
  }],
  buffers: [{ byteLength: offset }],
  bufferViews: [vPos, vNrm, vUv, vIdx],
  accessors: [
    { bufferView: 0, componentType: 5126, count: posArr.length / 3, type: 'VEC3', min: minPos, max: maxPos },
    { bufferView: 1, componentType: 5126, count: normArr.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count: uvArr.length / 2, type: 'VEC2' },
    { bufferView: 3, componentType: 5125, count: idxArr.length, type: 'SCALAR' },
  ],
};

const json = Buffer.from(JSON.stringify(gltf));
const jsonPad = (4 - json.length % 4) % 4;
const jsonBuf = jsonPad ? Buffer.concat([json, Buffer.alloc(jsonPad, 0x20)]) : json;
const bin = Buffer.concat(chunks);
const binPad = (4 - bin.length % 4) % 4;
const binBuf = binPad ? Buffer.concat([bin, Buffer.alloc(binPad)]) : bin;
const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);
const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonBuf.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binBuf.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4);

const outPath = path.join(__dirname, '..', 'public/assets/mesh/site.glb');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]));
console.log('site.glb', (total / 1024).toFixed(1) + ' KB', 'verts', posArr.length / 3, 'tris', idxArr.length / 3);
