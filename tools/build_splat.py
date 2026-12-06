# -*- coding: utf-8 -*-
"""
把 3DGS 训练输出的 PLY 转成 Cesium 可直接加载的 3D Tiles 高斯泼溅内容。
产物：
  public/assets/splat/splat.glb        全量（可指定数量）
  public/assets/splat/splat_lite.glb   轻量版（用于低性能/软件渲染环境）
  public/assets/splat/tileset.json / tileset_lite.json
  public/assets/splat/manifest.json    给前端用的尺寸/包围球信息
"""
import argparse, json, math, os, re, struct
import numpy as np

C0 = 0.28209479177387814
SH_SIGN = 1.0   # SH 符号：+1 按原始系数，-1 用于验证视角方向约定
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def read_ply(path):
    f = open(path, 'rb')
    hdr = b''
    while True:
        line = f.readline()
        hdr += line
        if line.strip() == b'end_header':
            break
    text = hdr.decode('ascii', 'ignore')
    names = [n for t, n in re.findall(r'property (\S+) (\S+)', text)]
    count = int(re.search(r'element vertex (\d+)', text).group(1))
    dt = np.dtype([(n, 'f4') for n in names])
    data = np.fromfile(f, dtype=dt, count=count)
    f.close()
    return data

def normalize_quat(q):
    n = np.linalg.norm(q, axis=1, keepdims=True)
    n[n < 1e-9] = 1.0
    return q / n

def glb_from_buffers(gltf_json, bin_chunks):
    """bin_chunks: list[bytes]，拼成一个 BIN chunk。"""
    json_bytes = json.dumps(gltf_json, separators=(',', ':')).encode('utf-8')
    json_bytes += b' ' * ((4 - len(json_bytes) % 4) % 4)
    bin_bytes = b''.join(bin_chunks)
    bin_bytes += b'\x00' * ((4 - len(bin_bytes) % 4) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    out = bytearray()
    out += struct.pack('<III', 0x46546C67, 2, total)
    out += struct.pack('<II', len(json_bytes), 0x4E4F534A)
    out += json_bytes
    out += struct.pack('<II', len(bin_bytes), 0x004E4942)
    out += bin_bytes
    return bytes(out)

def build(ply, out_name, target_count, scale_to=13.0, opacity_min=0.06, seed=7, sh_degree=0):
    data = read_ply(ply)
    n = data.shape[0]
    pos = np.stack([data['x'], data['y'], data['z']], 1).astype(np.float64)
    scl = np.exp(np.stack([data['scale_0'], data['scale_1'], data['scale_2']], 1).astype(np.float64))
    rot = np.stack([data['rot_0'], data['rot_1'], data['rot_2'], data['rot_3']], 1).astype(np.float64)
    op = 1.0 / (1.0 + np.exp(-data['opacity'].astype(np.float64)))
    rgb = 0.5 + C0 * np.stack([data['f_dc_0'], data['f_dc_1'], data['f_dc_2']], 1).astype(np.float64)
    rgb = np.clip(rgb, 0.0, 1.0)

    # SH 高阶项：PLY 里 f_rest 是通道优先排布（前 N 个是 R，接着 N 个 G，再 N 个 B）
    rest = None
    n_ch = 0
    if sh_degree > 0:
        names_rest = [k for k in data.dtype.names if k.startswith('f_rest_')]
        if names_rest:
            n_ch = len(names_rest) // 3
            want = {1: 3, 2: 8, 3: 15}[sh_degree]
            if n_ch < want:
                raise SystemExit(f'PLY 只有 {n_ch} 个 SH 系数/通道，不够 {sh_degree} 阶（需要 {want}）')
            order = sorted(names_rest, key=lambda s: int(s.split('_')[-1]))
            rest = np.stack([data[o] for o in order], 1).astype(np.float64)

    # 归一化到本地 ENU 米制：按包围球半径定标，落地(底面贴地)，水平居中
    lo, hi = pos.min(0), pos.max(0)
    ext = hi - lo
    center = (lo + hi) * 0.5
    radius = 0.5 * float(np.linalg.norm(ext))
    m = scale_to / (2.0 * radius)
    # 位置：本地 Z 轴向上，中心在原点，底面落到 z=0
    p = (pos - center) * m
    p[:, 2] += (ext[2] * 0.5) * m
    s = scl * m

    keep = op > opacity_min
    idx = np.arange(n)[keep]
    p, s, op, rgb, rot = p[keep], s[keep], op[keep], rgb[keep], rot[keep]
    if rest is not None:
        rest = rest[keep]
    if idx.size > target_count:
        rng = np.random.default_rng(seed)
        sel = rng.choice(idx.size, target_count, replace=False)
        sel.sort()
        p, s, op, rgb, rot = p[sel], s[sel], op[sel], rgb[sel], rot[sel]
        if rest is not None:
            rest = rest[sel]

    # glTF 是 Y-up；Cesium 加载时会把 Y-up 转回 Z-up。这里预先做 Z-up -> Y-up。
    gpos = np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)
    rot = normalize_quat(rot)
    # 注意：KHR_gaussian_splatting 的 ROTATION 属性就是 PLY 的 (w, x, y, z) 原序，
    # 不要重排成 Cesium Quaternion 的 (x, y, z, w)。实测重排后所有高斯退化、模型整体消失
    # （该重排只适用于直接构造 GaussianSplatPrimitive 的路径）。

    # Cesium 的高斯泼溅通道直接输出颜色，不做线性->sRGB 转换，这里保留 sRGB 原色
    lin = np.clip(rgb, 0, 1) ** 1.0
    color = np.empty((p.shape[0], 4), np.uint8)
    color[:, :3] = np.clip(lin * 255.0 + 0.5, 0, 255).astype(np.uint8)
    color[:, 3] = np.clip(op * 255.0 + 0.5, 0, 255).astype(np.uint8)

    attrs = [
        ("POSITION", gpos.astype(np.float32), 5126, 3, False),
        ("KHR_gaussian_splatting:SCALE", s.astype(np.float32), 5126, 3, False),
        ("KHR_gaussian_splatting:ROTATION", rot.astype(np.float32), 5126, 4, False),
        ("COLOR_0", color, 5121, 4, True),
    ]
    # SH 高阶项：每个系数一个 VEC3 属性（R/G/B），名字按 Cesium 的解析规则拼
    if rest is not None:
        want = {1: 3, 2: 8, 3: 15}[sh_degree]
        for i in range(want):
            coef = np.stack([rest[:, i], rest[:, n_ch + i], rest[:, 2 * n_ch + i]], 1) * SH_SIGN
            attrs.append((f"_SH_DEGREE_1_COEF_{i}", coef.astype(np.float32), 5126, 3, False))
    views, accessors, chunks = [], [], []
    offset = 0
    attr_index = {}
    for i, (name, arr, ctype, comps, norm) in enumerate(attrs):
        raw = arr.tobytes()
        pad = (4 - len(raw) % 4) % 4
        chunks.append(raw + b'\x00' * pad)
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(raw), "target": 34962})
        acc = {"bufferView": i, "componentType": ctype, "count": int(arr.shape[0]), "type": {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}[comps]}
        if norm:
            acc["normalized"] = True
        if name == "POSITION":
            acc["min"] = [float(v) for v in arr.min(0)]
            acc["max"] = [float(v) for v in arr.max(0)]
        accessors.append(acc)
        attr_index[name] = i
        offset += len(raw) + pad

    count = int(gpos.shape[0])
    gltf = {
        "asset": {"version": "2.0", "generator": "ply2splat"},
        "extensionsUsed": ["KHR_gaussian_splatting"],
        "extensionsRequired": ["KHR_gaussian_splatting"],
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "splat"}],
        "meshes": [{
            "primitives": [{
                "attributes": attr_index,
                "mode": 0,
                "material": 0,
            }]
        }],
        "materials": [{
            "name": "splat",
            "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.0, "roughnessFactor": 1.0},
            "extensions": {"KHR_gaussian_splatting": {"color": {"channels": "RGBA"}}},
            "doubleSided": True,
        }],
        "buffers": [{"byteLength": offset}],
        "bufferViews": views,
        "accessors": accessors,
    }
    glb = glb_from_buffers(gltf, chunks)
    out_glb = os.path.join(ROOT, 'public/assets/splat', out_name + '.glb')
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    with open(out_glb, 'wb') as fh:
        fh.write(glb)

    # 包围体积（本地 Z-up 米制）
    corner = np.array([[x, y, z] for x in (p[:, 0].min(), p[:, 0].max())
                       for y in (p[:, 1].min(), p[:, 1].max())
                       for z in (p[:, 2].min(), p[:, 2].max())])
    bc = corner.mean(0)
    r = float(np.linalg.norm(corner - bc, axis=1).max()) * 1.02

    tileset = {
        "asset": {"version": "1.1", "generator": "ply2splat"},
        "extensionsUsed": ["3DTILES_content_gltf"],
        "extensionsRequired": ["3DTILES_content_gltf"],
        "extensions": {
            "3DTILES_content_gltf": {
                "extensionsUsed": ["KHR_gaussian_splatting", "KHR_gaussian_splatting_compression_spz_2"],
                "extensionsRequired": ["KHR_gaussian_splatting", "KHR_gaussian_splatting_compression_spz_2"],
            }
        },
        # geometricError 不能为 0：否则 Cesium 认为根节点无需细化，直接不加载内容（黑屏）
        "geometricError": 20,
        "root": {
            "boundingVolume": {"sphere": [float(bc[0]), float(bc[1]), float(bc[2]), r]},
            "geometricError": 10,
            "refine": "ADD",
            "content": {"uri": out_name + ".glb"},
        },
    }
    with open(os.path.join(ROOT, 'public/assets/splat', out_name + '.tileset.json'), 'w') as fh:
        json.dump(tileset, fh, indent=2)

    info = {
        "count": count,
        "scaleMeterPerUnit": m,
        "bbox": {"min": [float(v) for v in p.min(0)], "max": [float(v) for v in p.max(0)]},
        "sphere": {"center": [float(v) for v in bc], "radius": r},
        "sourceCount": int(n),
    }
    print(out_name, 'splats', count, 'size MB', round(len(glb) / 1e6, 1), 'sphere', [round(float(v), 2) for v in bc], round(r, 2))
    return info

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--ply', default=r'C:/Users/liu23/Desktop/文旅项目/2c11a903.ply')
    ap.add_argument('--full', type=int, default=760000)
    ap.add_argument('--lite', type=int, default=90000)
    ap.add_argument('--scale', type=float, default=9.5)
    ap.add_argument('--sh', type=int, default=0, choices=[0, 1, 2, 3], help='球谐高阶阶数（0=只用 DC，体积最小）')
    ap.add_argument('--only', default='both', choices=['both', 'full', 'lite'])
    ap.add_argument('--sh-sign', type=float, default=1.0)
    a = ap.parse_args()
    SH_SIGN = a.sh_sign
    infos = {}
    if a.only in ('both', 'full'):
        infos['full'] = build(a.ply, 'splat', a.full, a.scale, sh_degree=a.sh)
    if a.only in ('both', 'lite'):
        infos['lite'] = build(a.ply, 'splat_lite', a.lite, a.scale, seed=11, sh_degree=a.sh)
    with open(os.path.join(ROOT, 'public/assets/splat/manifest.json'), 'w') as fh:
        json.dump(infos, fh, indent=2)
