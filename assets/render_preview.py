import numpy as np, math, re
from PIL import Image, ImageDraw
p = r"C:/Users/liu23/Desktop/文旅项目/2c11a903.ply"
f=open(p,'rb'); hdr=b''
while True:
    l=f.readline(); hdr+=l
    if l.strip()==b'end_header': break
hdr=hdr.decode('ascii','ignore')
names=[n for t,n in re.findall(r'property (\S+) (\S+)',hdr)]
nv=int(re.search(r'element vertex (\d+)',hdr).group(1))
dt=np.dtype([(n,'f4') for n in names]); d=np.fromfile(f,dtype=dt,count=nv); f.close()
pos=np.stack([d['x'],d['y'],d['z']],1).astype(np.float32)
C0=0.28209479177387814
rgb=np.clip(0.5+C0*np.stack([d['f_dc_0'],d['f_dc_1'],d['f_dc_2']],1),0,1)
op=1/(1+np.exp(-d['opacity'])); op=np.clip(op,0,1)
sc=np.exp(np.stack([d['scale_0'],d['scale_1'],d['scale_2']],1)).max(1)
idx=np.arange(nv)[::2]
pos,rgb,op,sc=pos[idx],rgb[idx],op[idx],sc[idx]
ctr=pos.mean(0); ext=pos.max(0)-pos.min(0); R=0.5*math.sqrt((ext**2).sum())
print('center',ctr,'R',R)
def look(eye,tgt,up):
    f_=np.array(tgt)-np.array(eye); f_/=np.linalg.norm(f_)
    r_=np.cross(f_,up); n=np.linalg.norm(r_)
    if n<1e-6: r_=np.array([1.0,0,0])
    r_/=np.linalg.norm(r_); u=np.cross(r_,f_)
    return np.stack([r_,u,f_],1)
W,H=760,560; fov=math.radians(50); focal=0.5*H/math.tan(fov/2)
def shot(eye,up=(0,0,1),name='v',tx=None):
    tgt = ctr if tx is None else np.array(tx)
    Rm=look(eye,tgt,np.array(up,float))
    rel=pos-eye
    cs=rel@Rm
    z=cs[:,2]; ok=z>0.05
    x=cs[ok,0]/z[ok]*focal+W/2; y=-cs[ok,1]/z[ok]*focal+H/2
    o=np.argsort(-z[ok]); xs=x[o]; ys=y[o]; csort=cs[ok][o]
    c=rgb[ok][o]; a=op[ok][o]; 
    img=np.zeros((H,W,3),np.float32); img[:]=0.02
    alphafull=np.zeros((H,W),np.float32)
    for i in range(len(xs)):
        ix,iy=int(xs[i]),int(ys[i])
        if 0<=ix<W and 0<=iy<H:
            al=a[i]*0.9
            img[iy,ix]=img[iy,ix]*(1-al)+c[i]*al
    # dilate a bit for continuity
    im=Image.fromarray((np.clip(img,0,1)**(1/2.2)*255).astype(np.uint8))
    im.save(f'assets/prev_{name}.png'); print(name,'done')
for i,name in enumerate(['n','e','s','w']):
    ang=math.radians(i*90+45)
    eye=ctr+np.array([math.cos(ang),math.sin(ang),0.0])*R*2.2+np.array([0,0,0.12])
    shot(eye,(0,0,1),name)
shot(ctr+np.array([0.3,-0.45,0.35]),(0,0,1),'top45')
