import sys,struct,zipfile,io,shutil
from PIL import Image
S,J=sys.argv[1:3];z=zipfile.ZipFile(J);names=set(z.namelist())
for n in sys.argv[3:]:
    L=open(S+'/rt/'+n+'.tex').read().split('\n');cnt=int(L[0]);tx=[x for x in L[1:] if x];f=open(S+'/rt/'+n+'.bin','wb');f.write(struct.pack('i',len(tx)));miss=[]
    for t in tx:
        p='assets/minecraft/textures/'+t+'.png'
        if p in names: im=Image.open(io.BytesIO(z.read(p))).convert('RGBA')
        else: miss.append(t);im=Image.new('RGBA',(16,16),(0,0,0,0))
        if im.size[1]>im.size[0]: im=im.crop((0,0,im.size[0],im.size[0]))
        kind=(1 if 'water' in t else 0)|(2 if any(k in t for k in('plank','_log','cobble','brick','hay','door','terracotta','smooth_sandstone','cut_sand','glass','campfire','bell','lantern')) else 0)|(4 if 'leaves' in t else 0)|(8 if 'glass' in t or t.endswith('ice') else 0)
        f.write(struct.pack('iii',im.size[0],im.size[1],kind));f.write(im.tobytes())
    f.write(struct.pack('i',cnt));shutil.copyfileobj(open(S+'/rt/'+n+'.quads','rb'),f);f.close();print(n,cnt,'missing',miss)
