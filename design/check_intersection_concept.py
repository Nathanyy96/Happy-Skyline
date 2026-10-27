"""Offline design experiment; not imported by the game. Not an engineering validator."""
from pathlib import Path
import math,json,csv
from PIL import Image,ImageDraw,ImageFont
R=Path(__file__).resolve().parent
A=1.6;K=8;EXTENT=25;CROSS=11;CLEARANCE=.2
ORDER=['N','E','S','W']
def rot(p,n):
 x,y=p
 for _ in range(n):x,y=-y,x
 return (x,y)
def qcurve(a,c,b,count=40):return [((1-t)**2*a[0]+2*(1-t)*t*c[0]+t*t*b[0],(1-t)**2*a[1]+2*(1-t)*t*c[1]+t*t*b[1])for t in [i/count for i in range(count+1)]]
paths={};meta={}
for n,side in enumerate(ORDER):
 for kind,turn,dest in [('T',None,'S'),('L',((K,A),(-A,A)),'E'),('R',((-K,-A),(-A,-A)),'W')]:
  if kind=='T':pts=[(-A,-EXTENT),(-A,EXTENT)]
  else:
   end,control=turn;out=(EXTENT,A)if kind=='L'else(-EXTENT,-A)
   pts=[(-A,-EXTENT)]+qcurve((-A,-K),control,end)+[out]
  name=side+'_'+kind;paths[name]=[rot(p,n)for p in pts];meta[name]={'origin':side,'exit':ORDER[(ORDER.index(dest)+n)%4],'kind':'vehicle','buffer_radius':.9+CLEARANCE}
for side in ORDER:
 n=ORDER.index(side);name='P_'+side;paths[name]=[rot((-5.4,-CROSS),n),rot((5.4,-CROSS),n)];meta[name]={'kind':'pedestrian','buffer_radius':1.5+CLEARANCE}
def orient(a,b,c):return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def pointseg(p,a,b):
 dx,dy=b[0]-a[0],b[1]-a[1];den=dx*dx+dy*dy;t=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den))if den else 0
 return math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)
def segdist(a,b,c,d):
 if orient(a,b,c)*orient(a,b,d)<=0 and orient(c,d,a)*orient(c,d,b)<=0 and max(min(a[0],b[0]),min(c[0],d[0]))<=min(max(a[0],b[0]),max(c[0],d[0]))and max(min(a[1],b[1]),min(c[1],d[1]))<=min(max(a[1],b[1]),max(c[1],d[1])):return 0
 return min(pointseg(a,c,d),pointseg(b,c,d),pointseg(c,a,b),pointseg(d,a,b))
def pdist(a,b):return min(segdist(a0,a1,b0,b1)for a0,a1 in zip(a,a[1:])for b0,b1 in zip(b,b[1:]))
ids=list(paths);matrix={x:{}for x in ids};details=[]
for i,x in enumerate(ids):
 for j,y in enumerate(ids):
  if x==y:matrix[x][y]='-';continue
  if j<i:matrix[x][y]=matrix[y][x];continue
  a,b=meta[x],meta[y];distance=pdist(paths[x],paths[y]);threshold=a['buffer_radius']+b['buffer_radius']
  if a['kind']==b['kind']=='vehicle'and a['origin']==b['origin']:code='Q'
  elif a['kind']==b['kind']=='vehicle'and a['exit']==b['exit']:code='M'
  elif distance<threshold:code='X'
  else:code='.'
  matrix[x][y]=code;details.append({'a':x,'b':y,'relation':code,'min_centerline_distance_m':round(distance,4),'threshold_m':threshold})
base=[{'id':'B0-'+s,'movements':[s+'_T',s+'_L',s+'_R']}for s in ORDER]+[{'id':'B0-P','movements':['P_'+s for s in ORDER]}]
def blocked(moves):return [(a,b,matrix[a][b])for i,a in enumerate(moves)for b in moves[i+1:]if matrix[a][b]in ['X','M']]
for p in base:p['blocked_pairs']=blocked(p['movements']);assert not p['blocked_pairs']
assert matrix['N_T']['E_T']=='X'
assert matrix['N_T']['S_T']=='.'
assert matrix['N_T']['P_N']=='X'
assert matrix['N_T']['N_L']=='Q'
assert matrix['N_L']['S_R']=='M'
assert blocked(['N_T','E_T'])
assert set(sum([p['movements']for p in base],[]))==set(ids)
assert all(matrix[a][b]==matrix[b][a]for a in ids for b in ids)
counts={code:sum(p['relation']==code for p in details)for code in ['X','M','Q','.']}
sensitivity=[]
for width in [1.8,2.4]:
 for margin in [.2,.4]:
  threshold=width+2*margin
  for a,b in [('N_T','S_T'),('N_L','S_L'),('N_T','E_T')]:
   dist=pdist(paths[a],paths[b]);sensitivity.append({'vehicle_width_m':width,'margin_per_path_m':margin,'a':a,'b':b,'distance_m':round(dist,4),'threshold_m':round(threshold,4),'potential_buffer_conflict':dist<threshold})
assert any(p['a']=='N_L'and p['b']=='S_L'and p['vehicle_width_m']==2.4 and p['potential_buffer_conflict']for p in sensitivity)
report={'width_sensitivity':sensitivity,'status':'offline concept geometry only; not a traffic simulation or engineering certification','assumptions':{'right_hand_traffic':True,'lane_width_m':3.2,'turn_curve_gate_m':K,'crosswalk_offset_m':CROSS,'vehicle_width_m':1.8,'pedestrian_corridor_width_m':3,'additional_radius_margin_m':CLEARANCE,'curve_samples':40,'vehicle_length_and_orientation':False,'swept_path_and_timing':False},'movement_count':len(ids),'unique_pair_count':len(details),'counts':counts,'paths':paths,'metadata':meta,'relations':details,'baseline_checks':base,'invalid_example':{'movements':['N_T','E_T'],'blocked_pairs':blocked(['N_T','E_T'])}}
(R/'路口幾何檢查結果_v0.3.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
with(R/'路口衝突矩陣_v0.3.csv').open('w',encoding='utf-8-sig',newline='')as f:
 w=csv.writer(f);w.writerow(['movement']+ids)
 for x in ids:w.writerow([x]+[matrix[x][y]for y in ids])
# Standalone board, independent of the prior concept-board generator.
W,H=1600,1110;im=Image.new('RGB',(W,H),'#f6f3e9');d=ImageDraw.Draw(im);FONT='C:/Windows/Fonts/msjh.ttc';BOLD='C:/Windows/Fonts/msjhbd.ttc'
def text(x,y,t,size=19,color='#193b39',bold=False,center=False):d.text((x,y),t,font=ImageFont.truetype(BOLD if bold else FONT,size),fill=color,anchor='mm'if center else'lm')
text(50,46,'06 / 路口動作、共用車道與潛在衝突',33,bold=True);text(50,99,'獨立幾何研究：12 個車行動作＋4 條過街路徑；圖中不同顏色不代表同時放行。',18,color='#63746e')
cx,cy,scale=340,510,10
p=lambda pt:(cx+pt[0]*scale,cy+pt[1]*scale)
d.rectangle((cx-62,190,cx+62,830),fill='#ded8c6');d.rectangle((35,cy-62,645,cy+62),fill='#ded8c6');d.rectangle((cx-32,190,cx+32,830),fill='#5b6669');d.rectangle((35,cy-32,645,cy+32),fill='#5b6669')
colors={'T':'#4194a9','L':'#d77a42','R':'#76956c'}
for id in ids:
 pts=[p(pt)for pt in paths[id]];color='#a6536b'if id.startswith('P_')else colors[id[-1]];d.line(pts,fill=color,width=3)
for side,(x,y)in {'N':(340,155),'E':(675,510),'S':(340,865),'W':(16,510)}.items():text(x,y,side,23,bold=True,center=True)
text(55,912,'T 直行　L 左轉　R 右轉　P 過街',19);text(55,947,'所有線為候選路徑，沒有求解車身轉向掃掠。',17);text(55,979,'X 為保守空間衝突提示，不等於必然發生碰撞。',17)
cell=38;mx,my=885,257;palette={'X':'#b96952','M':'#e3b472','Q':'#bcc7a5','.':'#e6e7df','-':'#a7b6ad'}
for i,a in enumerate(ids):
 text(mx-12,my+i*cell+cell/2,a,15,center=False)
 for j,b in enumerate(ids):
  x,y=mx+55+j*cell,my+i*cell;code=matrix[a][b];d.rectangle((x,y,x+cell-2,y+cell-2),fill=palette[code]);text(x+cell/2,y+cell/2,code,16,color='#fff8ef'if code=='X'else'#263f39',center=True)
for j,b in enumerate(ids):
 x=mx+55+j*cell+cell/2;text(x,my-53,b[0:1]if b.startswith('P_')else b[0],14,center=True);text(x,my-31,b[2]if b.startswith('P_')else b[-1],14,center=True)
text(820,152,'分類優先序：共用入口 Q → 共用出口 M → 幾何 X',20,bold=True);text(820,184,'矩陣只供排查；「.」也不等於可直接同時綠燈。',17)
text(820,901,'X 潛在交會／接近　M 匯入同一出口　Q 共用進口排隊',17)
text(820,940,f'120 組唯一配對：X={counts["X"]}，M={counts["M"]}，Q={counts["Q"]}，其餘={counts["."]}',17)
text(820,978,'需再驗證車身長度、轉向外廓、時間、排隊與行人行為。',17)
text(50,1060,'BAYFRONT / DESIGN STUDY 03 · 2026-10-24 · 概念檢查，不載入遊戲',17,color='#63746e');im.save(R/'06_路口動作與衝突矩陣.png')
print(json.dumps({'movement_count':len(ids),'pairs':len(details),'counts':counts,'baseline_permission_groups':len(base),'invalid_crossing_pair_rejected':True},ensure_ascii=False))
