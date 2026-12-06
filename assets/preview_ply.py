import numpy as np
from PIL import Image
d = np.load('assets/_cloud_preview.npz')
pos, rgb, op = d['pos'].astype(np.float32), d['rgb'].astype(np.float32), d['op'].astype(np.float32)
print(pos.shape)
def ortho(pos, a, b, W=800, name='v'):
    # a,b are axes indices; simple splat by nearest bin with z-buffer on third axis
    third = ({0,1,2}-{a,b}).pop()
    pa, pb, pc = pos[:,a], pos[:,b], pos[:,third]
    ra, rb = pa.max()-pa.min(), pb.max()-pb.min()
    H = int(W*rb/ra)
    ix = ((pa-pa.min())/(ra+1e-9)* (W-1)).astype(np.int32)
    iy = ((1-(pb-pb.min())/(rb+1e-9))* (H-1)).astype(np.int32)
    if pc.min() < 0:  # draw far to near
        order = np.argsort(pc)
    else:
        order = np.argsort(-pc)
    img = np.zeros((H,W,3), np.float32); img[:] = 0.06
    for i in order:
        y,x = iy[i], ix[i]
        c = rgb[i]*min(1, op[i]*1.6)
        img[y,x] = img[y,x]*(0.4) + c*0.75
    im = Image.fromarray((np.clip(img,0,1)**(1/2.2)*255).astype(np.uint8))
    im.save(f'assets/preview_{name}.png')
    print(name, W, H)
ortho(pos,0,1,800,'top')
ortho(pos,0,2,800,'front')
ortho(pos,1,2,800,'side')
