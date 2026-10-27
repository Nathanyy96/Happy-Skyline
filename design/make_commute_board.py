"""Evidence diagram derived from the offline commute event log; not live game state."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import json
R=Path(__file__).resolve().parent;report=json.loads((R/'真實行程與抽樣檢查_v0.5.json').read_text(encoding='utf-8'))
E={p:{e['event']:e['time']for e in report['events']if e['person']==p}for p in ['P1','P2','P3']}
im=Image.new('RGB',(1700,1100),'#f6f3e9');d=ImageDraw.Draw(im);F='C:/Windows/Fonts/msjh.ttc';FB='C:/Windows/Fonts/msjhbd.ttc'
def text(x,y,s,size=18,color='#193b39',bold=False,center=False):d.text((x,y),s,font=ImageFont.truetype(FB if bold else F,size),fill=color,anchor='mm'if center else'lm')
def rect(x,y,w,h,c):d.rectangle((x,y,x+w,y+h),fill=c)
colors={'walk':'#63a8a1','car':'#d2a277','park':'#a7bc95','work':'#7c9caf','queue':'#c28d7b','home':'#d7d7c7','change':'#d6bd8c'}
text(45,48,'09 / 同一個人、同一輛車，完整往返才算一次通勤',32,bold=True);text(45,104,'以下時間與狀態直接取自獨立參考模型事件紀錄；不是目前遊戲畫面，也不是正式遊戲時間比例。',18,color='#63746e')
for i,(k,label)in enumerate([('walk','步行'),('car','車內／行駛'),('park','停車'),('work','工作'),('queue','排隊'),('home','在家'),('change','上下車')]):
 x=45+i*163;rect(x,145,20,20,colors[k]);text(x+29,155,label,17)
X,SCALE=140,11
for t in range(0,91,10):
 x=X+t*SCALE;d.line([(x,222),(x,895)],fill='#d9ddcf',width=1);text(x,204,str(t),17,center=True)
text(45,205,'刻度',17)
def bar(y,a,b,kind,label=''):
 x=X+a*SCALE;w=(b-a)*SCALE;rect(x,y,w,52,colors[kind]);
 if label and w>=len(label)*15+8:text(x+w/2,y+26,label,15,center=True)
def rows(p,y):
 e=E[p];text(38,y+26,p+' 居民',20,bold=True);text(38,y+146,report['final_people'][p]['car']+' 車輛',20,bold=True)
 start=next(ev['time']for ev in report['events']if ev['person']==p and ev['event']=='WorkPlanStarted')
 if start:bar(y,0,start,'home')
 person=[(start,e['WalkToHomeCarCompleted'],'walk','走向車'),(e['WalkToHomeCarCompleted'],e['DriveToWorkStarted'],'change',''),(e['DriveToWorkStarted'],e['WorkCarParked'],'car','車內'),(e['WorkCarParked'],e['WalkToWorkStarted'],'change',''),(e['WalkToWorkStarted'],e['WorkAttendanceStarted'],'walk','走進公司'),(e['WorkAttendanceStarted'],e['WorkCompleted'],'work','實際工作'),(e['WorkCompleted'],e['WalkBackToCarCompleted'],'walk','回停車場'),(e['WalkBackToCarCompleted'],e['WorkBayReleased'],'change',''),(e['WorkBayReleased'],e['WalkHomeStarted'],'car','回程車內'),(e['WalkHomeStarted'],e['HomeReached'],'walk','走回家'),(e['HomeReached'],90,'home','在家')]
 for a,b,k,label in person:bar(y,a,b,k,label)
 car=[(0,e['DriveToWorkStarted'],'park','停家'),(e['DriveToWorkStarted'],e['WorkEntranceReached'],'car','去程'),(e['WorkEntranceReached'],e['WorkBayReserved'],'queue','入口排隊'),(e['WorkBayReserved'],e['WorkCarParked'],'car',''),(e['WorkCarParked'],e['WorkBayReleased'],'park','停在公司場區'),(e['WorkBayReleased'],e['DriveHomeStarted'],'car',''),(e['DriveHomeStarted'],e['HomeBayReserved'],'car','回程'),(e['HomeBayReserved'],e['HomeCarParked'],'car',''),(e['HomeCarParked'],90,'park','停在住家附近')]
 for a,b,k,label in car:
  if b>a:bar(y+120,a,b,k,label)
 text(140,y+91,f"{p} 到班：{e['WorkAttendanceStarted']}；離班：{e['WorkCompleted']}；回家：{e['HomeReached']}",17,color='#566f66')
rows('P1',262);rows('P2',560)
text(37,847,'唯一車位',18,bold=True)
for p in ['P1','P2','P3']:
 e=E[p];bar(822,e['WorkBayReserved'],e['WorkBayReleased'],'park',p+' / '+report['final_people'][p]['car'])
text(142,909,'車位含停入預約；居民工作期間，自己的車仍停在場內。',17)
rect(1205,158,455,820,'#eeeae0');text(1230,197,'可見數量不決定世界結果',24,bold=True)
y=250
for s in ['只呈現真實存在的居民與車輛。','模型隱藏時，行程與占位持續保留。','同一車位不能同時分配給兩台車。','排隊中的居民不能先被算作到班。']:
 text(1230,y,s,18);y+=36
y+=35;text(1230,y,'本次獨立檢查',23,bold=True);y+=48
for s in ['48 組視窗、數量與取樣間隔變化。','3 位居民、3 台車、1 個公司車位。','所有組合的事件與世界結果一致。','中途存讀也保留同一批人車。']:
 text(1230,y,s,18);y+=36
y+=35;text(1230,y,'尚未證明的部分',23,bold=True);y+=48
for s in ['道路壅塞、連續座標、開門動畫、','完整交通與正式遊戲整合。','本圖不作百萬居民或幀率保證。']:
 text(1230,y,s,18);y+=36
text(45,1058,'BAYFRONT / DESIGN STUDY 05 · 2026-10-24 · 模型呈現唯讀；事件、身分與資源屬於模擬世界',17,color='#63746e');im.save(R/'09_真實通勤與可視抽樣.png')
print('Commute event diagram exported.')
