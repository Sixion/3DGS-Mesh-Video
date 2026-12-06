import numpy as np, re, sys, json
p = r"C:/Users/liu23/Desktop/文旅项目/2c11a903.ply"
f = open(p,'rb')
hdr = b''
while True:
    line = f.readline()
    hdr += line
    if line.strip() == b'end_header': break
hdr = hdr.decode('ascii', 'ignore')
print(hdr[:200], '... header lines:', len(hdr.splitlines()))
props = re.findall(r'property (\S+) (\S+)', hdr)
names = [n for t,n in props]
nv = int(re.search(r'element vertex (\d+)', hdr).group(1))
print('verts', nv, 'props', len(names), 'f_rest', sum(1 for n in names if n.startswith('f_rest')))
dt = np.dtype([(n, 'f4') for n in names])
data = np.fromfile(f, dtype=dt, count=nv)
f.close()
print('read', data.shape)
pos = np.stack([data['x'],data['y'],data['z']],1)
print('bounds min', pos.min(0), 'max', pos.max(0), 'median', np.median(pos,0))
cn = np.stack([data['f_dc_0'],data['f_dc_1'],data['f_dc_2']],1)
C0=0.28209479177387814
rgb = 0.5 + C0*cn
rgb = np.clip(rgb,0,1)
print('rgb mean', rgb.mean(0))
op = 1/(1+np.exp(-data['opacity']))
print('opacity mean/median', op.mean(), np.median(op))
sc = np.exp(np.stack([data['scale_0'],data['scale_1'],data['scale_2']],1))
print('scale median', np.median(sc,0), 'p95', np.percentile(sc,95,axis=0))
np.savez('assets/_cloud_preview.npz', pos=pos[::7].astype(np.float32), rgb=rgb[::7].astype(np.float16), op=(op[::7]).astype(np.float16))
