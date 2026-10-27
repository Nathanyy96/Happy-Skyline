# Asset entrance concept board. Independent, illustrative geometry; no game imports.
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
R=Path(__file__).resolve().parent
im=Image.new('RGB',(1600,1100),'#f6f3e9');d=ImageDraw.Draw(im)
F='C:/Windows/Fonts/msjh.ttc';FB='C:/Windows/Fonts/msjhbd.ttc'
def t(x,y,s,size=19,color='#193b39',bold=False,center=False):d.text((x,y),s,font=ImageFont.truetype(FB if bold else F,size),fill=color,anchor='mm'if center else'lm')
def rect(x,y,w,h,c,outline=None):d.rectangle((x,y,x+w,y+h),fill=c,outline=outline,width=2)
def line(points,color='#6c8176',width=2):d.line(points,fill=color,width=width,joint='curve')
def arrow(points,color):
 import math
 line(points,color,4);a,b=points[-2:];theta=math.atan2(b[1]-a[1],b[0]-a[0]);d.polygon([b,(b[0]-12*math.cos(theta-.5),b[1]-12*math.sin(theta-.5)),(b[0]-12*math.cos(theta+.5),b[1]-12*math.sin(theta+.5))],fill=color)
t(50,47,'08 / 建築入口、停等與場內作業必須一起成立',32,bold=True);t(50,102,'完整基地配置示意；不是某種設施的最終尺寸，也沒有完成車輛進出與倒車求解。',18,color='#63746e')
rect(70,180,830,560,'#dce4d2','#6d8776');rect(150,235,450,205,'#b4c5b6','#6d8776');t(375,300,'建築本體',26,bold=True,center=True);t(375,340,'主門／服務門有不同位置',19,center=True)
rect(200,440,38,300,'#e3dcc7');rect(640,260,175,380,'#bfc5bb');rect(815,260,35,480,'#bbc1b7');rect(600,260,40,480,'#bbc1b7');rect(660,280,120,70,'#a7b9af','#6d8776');t(720,315,'停靠／作業區',17,center=True);rect(660,400,120,70,'#a7b9af','#6d8776');t(720,435,'等待／調度區',17,center=True)
rect(70,740,830,55,'#ded8c6');rect(70,795,830,110,'#5b6669');line([(70,850),(900,850)],'#e7d29e',2)
rect(600,700,40,95,'#d6d4c6');rect(815,700,35,95,'#d6d4c6');rect(604,624,32,70,'#a4bdc0');line([(594,614),(646,614)],'#ae5e45',6);t(525,614,'入口管制',17,center=True)
arrow([(620,835),(620,510),(620,365),(720,365),(720,350)],'#c87940');arrow([(720,350),(720,365),(832,365),(832,835)],'#c87940');arrow([(219,770),(219,440)],'#2d8699');line([(600,315),(660,315)],'#2d8699',3);line([(600,290),(600,340)],'#477c79',6);t(628,280,'服務門',16,center=True)
t(250,700,'人行入口',18);t(320,770,'公共人行道保持連續',19);t(330,844,'外部道路',21,color='#fff4df');t(698,673,'車輛等候需留在基地內',17,center=True)
line([(590,700),(590,740)],'#927b5c',3);line([(650,700),(805,700)],'#927b5c',3);t(280,195,'基地界線',17);t(130,968,'藍：人行接續　橘：車輛流向　車格、通道、作業與排隊分開管理',18)
rect(970,160,580,865,'#eeeae0');t(1000,194,'入口應描述哪些資料',24,bold=True)
y=241
for s in ['實際位置、朝向與門口類型。','可用車型、淨寬／淨高與開閉狀態。','前後停等空間、場內目的點與離場路徑。','同時使用限制、行人交會與作業需求。']:t(1000,y,s,19);y+=34
y+=32;t(1000,y,'空間檢查與車型權限分開',24,bold=True);y+=48
for s in ['小車能通過，不表示工作車也能通過。','門口夠寬，不表示轉進去或倒出來可行。','車位空著，也可能因場內排隊而不能入場。','步行通道不能兼作未受控的作業前庭。']:t(1000,y,s,19);y+=34
y+=32;t(1000,y,'預覽應先告訴玩家',24,bold=True);y+=48
for s in ['入口未連接／車型不允許／空間不足。','缺停等空間／場內路徑受阻／出口不可達。','修改會影響哪些物件和正在進行的工作。','不要只顯示一個籠統的「無法放置」。']:t(1000,y,s,19);y+=34
y+=32;t(1000,y,'仍待驗證',24,bold=True);y+=45
for s in ['實際模型的門、柱、屋簷與高差。','車身掃掠、倒車、停靠與離場動作。']:t(1000,y,s,19);y+=34
t(50,1060,'BAYFRONT / DESIGN STUDY 04 · 2026-10-24 · 入口概念，尚未載入遊戲',17,color='#63746e');im.save(R/'08_入口與作業空間契約.png')
