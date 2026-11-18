import sys, numpy as np
from PIL import Image
from scipy import ndimage
for f in sys.argv[1:]:
    im=np.asarray(Image.open(f).convert('RGB')).astype(np.int16)
    mx=im.max(2); mn=im.min(2); lum=im.mean(2)
    cand=(mx-mn<22)&(lum>150)
    lab,n=ndimage.label(cand)
    border=set(np.unique(np.concatenate([lab[0],lab[-1],lab[:,0],lab[:,-1]])))-{0}
    bg=np.isin(lab,list(border))
    a=np.full(lum.shape,255.0)
    sh=np.clip((250-lum)/(250-150),0,1)  # shadow strength
    a[bg]=(sh[bg]**1.2)*150
    yy=np.arange(lum.shape[0])[:,None]*np.ones(lum.shape)
    a[bg&(yy<lum.shape[0]*0.72)]=0
    rgb=im.astype(np.uint8).copy()
    rgb[bg]=0
    # feather edge of object
    obj=~bg
    d=ndimage.distance_transform_edt(obj)
    edge=(d>0)&(d<2)
    a[edge]=np.minimum(a[edge],200)
    if any(k in f for k in ('mad','thinking')):
        op=a>40; l2,n2=ndimage.label(op); sz=ndimage.sum(op,l2,range(1,n2+1)); keep=1+int(np.argmax(sz))
        a[(l2!=keep)&(l2>0)&(yy<lum.shape[0]*0.72)]=0
    out=np.dstack([rgb,a.astype(np.uint8)])
    img=Image.fromarray(out,'RGBA')
    bb=img.getbbox(); img=img.crop(bb)
    w,h=img.size; s=max(w,h); c=Image.new('RGBA',(s,s),(0,0,0,0)); c.paste(img,((s-w)//2,(s-h)//2))
    c=c.resize((384,384),Image.LANCZOS)
    name=f.rsplit('.',1)[0]
    c.save(f'/workspace/fitness-coach/app/src/assets/coach/coach-{name}.webp','WEBP',quality=88)
    c.resize((128,128),Image.LANCZOS).save(f'/workspace/fitness-coach/app/src/assets/coach/coach-{name}-128.webp','WEBP',quality=88)
    print(name, bb)
