import json,struct,collections,pathlib
from PIL import Image
for name in ['road-straight','road-bend','road-intersection','road-crossroad','road-end']:
 p=pathlib.Path('dist/assets/roads')/(name+'.glb'); b=p.read_bytes(); length=struct.unpack_from('<I',b,12)[0]; j=json.loads(b[20:20+length]); offset=20+length+8; data=b[offset:]
 def read(idx):
  a=j['accessors'][idx];v=j['bufferViews'][a['bufferView']]; n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];fmt={5126:'f',5123:'H',5125:'I'}[a['componentType']];step=struct.calcsize(fmt)*n;stride=v.get('byteStride',step);pos=v.get('byteOffset',0)+a.get('byteOffset',0);return [struct.unpack_from('<'+fmt*n,data,pos+i*stride) for i in range(a['count'])]
 image=Image.open('dist/assets/roads/Textures/colormap.png').convert('RGB');w,h=image.size
 mesh=j['meshes'][0]['primitives'][0];pos=read(mesh['attributes']['POSITION']);uv=read(mesh['attributes']['TEXCOORD_0']);colors=[]
 for u,v in uv:colors.append(image.getpixel((min(w-1,int(u*w)),min(h-1,int(v*h)))))
 counts=collections.Counter(colors);print(name,'bounds',min(p[0] for p in pos),max(p[0] for p in pos),min(p[2] for p in pos),max(p[2] for p in pos),'palette',counts.most_common(5))
 for col,_ in counts.most_common(4):
  points=[p for p,c in zip(pos,colors) if c==col];print(col,'x',round(min(p[0] for p in points),3),round(max(p[0] for p in points),3),'z',round(min(p[2] for p in points),3),round(max(p[2] for p in points),3))

