from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from xml.sax.saxutils import escape
import math,json
ROOT=Path(__file__).resolve().parent
FONT='C:/Windows/Fonts/msjh.ttc';BOLD='C:/Windows/Fonts/msjhbd.ttc'
COL={'bg':'#f6f3e9','ink':'#193b39','sub':'#63746e','green':'#dbe5cf','edge':'#6d8776','walk':'#ded8c6','road':'#5b6669','blue':'#247f9e','orange':'#c66f37','red':'#af5549','panel':'#ece9df'}
class Board:
 def __init__(self,name,title,subtitle):
  self.name=name;self.im=Image.new('RGB',(1600,1100),COL['bg']);self.d=ImageDraw.Draw(self.im);self.svg=['<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1100" viewBox="0 0 1600 1100"><rect width="1600" height="1100" fill="'+COL['bg']+'"/>'];self.rect(1000,155,550,870,COL['panel']);self.text(55,47,title,34,bold=True);self.text(55,103,subtitle,18,color=COL['sub']);self.text(55,1060,'BAYFRONT / DESIGN STUDY 02 · 2026-10-24 · 概念配置，尚未實作或驗證',17,color=COL['sub'])
 def rect(self,x,y,w,h,fill,stroke=None,dash=False):
  self.d.rectangle((x,y,x+w,y+h),fill=fill,outline=stroke,width=2);self.svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}"'+(f' stroke="{stroke}" stroke-width="2"'+(' stroke-dasharray="8 6"' if dash else '') if stroke else '')+'/>')
 def line(self,pts,color,width=2,dash=False):
  if dash:
   for a,b in zip(pts,pts[1:]):
    n=max(1,int(math.dist(a,b)/8));
    for i in range(0,n,2):
     t=i/n;u=min(1,(i+1)/n);self.d.line((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u),fill=color,width=width)
  else:self.d.line(pts,fill=color,width=width,joint='curve')
  self.svg.append('<polyline points="'+' '.join(f'{x},{y}' for x,y in pts)+f'" fill="none" stroke="{color}" stroke-width="{width}"'+(' stroke-dasharray="8 6"' if dash else '')+'/>')
 def arrow(self,pts,color,width=3):
  self.line(pts,color,width);a,b=pts[-2:];angle=math.atan2(b[1]-a[1],b[0]-a[0]);head=[b,(b[0]-12*math.cos(angle-.5),b[1]-12*math.sin(angle-.5)),(b[0]-12*math.cos(angle+.5),b[1]-12*math.sin(angle+.5))];self.poly(head,color)
 def poly(self,pts,fill,stroke=None):
  self.d.polygon(pts,fill=fill);self.svg.append('<polygon points="'+' '.join(f'{x},{y}' for x,y in pts)+f'" fill="{fill}"'+(f' stroke="{stroke}"' if stroke else '')+'/>')
 def circle(self,x,y,r,fill,stroke=None):
  self.d.ellipse((x-r,y-r,x+r,y+r),fill=fill,outline=stroke,width=2);self.svg.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"'+(f' stroke="{stroke}" stroke-width="2"' if stroke else '')+'/>')
 def text(self,x,y,text,size=19,color=None,bold=False,center=False):
  color=color or COL['ink'];font=ImageFont.truetype(BOLD if bold else FONT,size);self.d.text((x,y),text,font=font,fill=color,anchor='mm' if center else 'lm');self.svg.append(f'<text x="{x}" y="{y}" font-family="Microsoft JhengHei, sans-serif" font-size="{size}" fill="{color}" dominant-baseline="middle"'+(' text-anchor="middle"' if center else '')+(' font-weight="bold"' if bold else '')+'>'+escape(text)+'</text>')
 def notes(self,y,title,lines):
  self.text(1030,y,title,23,bold=True)
  yy=y+42
  for line in lines:self.text(1030,yy,line,19);yy+=32
  return yy+28
 def dim(self,a,b,label):
  self.line([a,b],COL['sub']);dx,dy=b[0]-a[0],b[1]-a[1];n=math.hypot(dx,dy);px,py=-dy/n*6,dx/n*6
  for p in [a,b]:self.line([(p[0]+px,p[1]+py),(p[0]-px,p[1]-py)],COL['sub'])
  x,y=(a[0]+b[0])/2,(a[1]+b[1])/2
  if abs(dx)>abs(dy):y-=15
  else:x-=31
  self.text(x,y,label,17,center=True)
 def save(self):
  self.svg.append('</svg>');(ROOT/(self.name+'.svg')).write_text('\n'.join(self.svg),encoding='utf-8');self.im.save(ROOT/(self.name+'.png'))
def curve(a,b,c,d,n=28):
 return [((1-t)**3*a[0]+3*(1-t)**2*t*b[0]+3*(1-t)*t*t*c[0]+t**3*d[0],(1-t)**3*a[1]+3*(1-t)**2*t*b[1]+3*(1-t)*t*t*c[1]+t**3*d[1]) for t in [i/n for i in range(n+1)]]
# 01: housing. All coordinates below are explicit study assumptions, in metres.
b=Board('01_住宅基地概念','01 / 建築本體、院落與通行分開設計','研究草案：18 × 24 m 基地；尺寸僅供配置討論，非工程標準、地方法規或模型定稿。')
ox,oy,s=210,185,21
p=lambda x,y:(ox+x*s,oy+y*s)
def zone(x,y,w,h,color):b.rect(*p(x,y),w*s,h*s,color)
zone(0,0,18,24,COL['green']);b.rect(ox,oy,18*s,24*s,COL['green'],COL['edge']);zone(4,7,10,12,'#b9c9b1');b.text(*p(9,11),'房屋本體',24,center=True,bold=True);b.text(*p(9,13),'10 × 12 m',19,center=True);b.line([p(4,7),p(14,19)],'#9caf9f');zone(8.25,19,1.5,5,'#eae3cf');zone(14.8,12,2.8,12,'#babfb5');zone(15.1,13,2.2,4.8,'#718d94');b.text(*p(9,3.4),'後院／植栽',20,center=True);b.text(*p(4.1,21.3),'前院',19,center=True)
for x,y in [(1.5,2),(16.3,2),(2,12)]:b.circle(*p(x,y),17,'#7f9f79')
# Public realm begins outside plot.
b.rect(80,oy+24*s,790,3*s,COL['walk']);b.rect(80,oy+26*s,790,s,'#a5b398');b.rect(80,oy+27*s,790,6*s,COL['road']);b.rect(80,oy+33*s,790,3*s,COL['walk']);b.line([(80,oy+30*s),(870,oy+30*s)],'#e9debb',2,True)
b.rect(ox+14.8*s,oy+24*s,2.8*s,3*s,'#d3d2c3');b.line([p(14.8,24),p(14.8,27)],'#808b7a',2,True);b.line([p(17.6,24),p(17.6,27)],'#808b7a',2,True)
for a,c in [(0,8.25),(9.75,14.8),(17.6,18)]:b.line([p(a,24),p(c,24)],'#7f7560',4)
b.arrow([p(9,25.2),p(9,19)],COL['blue'],4);b.arrow([p(16.2,28.5),p(16.2,19)],COL['orange'],4);b.text(735,710,'人行通行帶 2 m',17,center=True);b.text(735,742,'設施／綠化帶 1 m',17,center=True);b.text(735,850,'雙向路面 6 m',19,center=True,color='#fff7df');b.arrow([(300,oy+31.5*s),(420,oy+31.5*s)],'#f7efdd');b.arrow([(710,oy+28.5*s),(610,oy+28.5*s)],'#f7efdd')
b.dim(p(0,-.9),p(18,-.9),'18 m');b.dim((165,oy),(165,oy+24*s),'24 m');b.dim((620,oy+24*s),(620,oy+27*s),'3 m');b.text(210,990,'藍：人行入口　橘：私人車行入口　基地邊界不跨入公共人行道',18)
y=b.notes(192,'空間要能一起成立',['本體 120 m²，基地 432 m²。','前院 5 m、後院 7 m 是本次假設。','步道止於門口，車道位於側邊。','這不是所有低密度住宅的固定模板。'])
y=b.notes(y,'優先檢查',['① 門口、院牆開口、步道是否對齊。','② 車輛跨越人行道時的讓行規則。','③ 換模型後仍有完整通行空間。','④ 側院停車位與轉向是否可行。'])
y=b.notes(y,'下一個對照案例',['同一房屋放入斜向／不規則地塊。','比較自動前庭與手動邊界調整。','不拉伸房屋來填滿所有基地。'])
b.notes(y,'未完成的證據',['車輛轉向掃掠、地區尺寸與風格、','坡度及無障礙規則仍需研究。']);b.save()
# 02: water facility. Numbers are conceptual space reservations, no claimed plant capacity.
b=Board('02_海水淡化基地概念','02 / 設施是一個可理解的作業基地','研究草案：96 × 84 m 用地測試；不對應 Carlsbad 實際尺寸，也不據此推估供水產能。')
ox,oy,s=170,200,6
p=lambda x,y:(ox+x*s,oy+y*s)
def zone(x,y,w,h,color,label=None):
 b.rect(*p(x,y),w*s,h*s,color,COL['edge'])
 if label:b.text(*p(x+w/2,y+h/2),label,17,center=True)
b.rect(55,165,70,650,'#b5d7dc');b.text(90,864,'海域',19,center=True);zone(0,0,96,84,COL['road']);zone(6,6,84,72,'#e7e2d2');zone(12,12,20,18,'#b5c9bc','前處理區');zone(38,12,32,18,'#afc4b1','RO 處理廠房');zone(76,12,8,18,'#b7cec7');b.text(*p(80,18),'後',17,center=True);b.text(*p(80,23),'處理',16,center=True);zone(12,36,32,18,'#dce5c9','擴建預留區');b.rect(*p(12,36),32*s,18*s,'#dce5c9',COL['edge'],True);b.text(*p(28,45),'擴建預留區',17,center=True)
for x in [62,80]:b.circle(*p(x,46),6*s,'#bbd7d7',COL['blue']);b.text(*p(x,46),'儲水',17,center=True)
zone(6,56,84,6,COL['road']);zone(12,65,18,9,'#b3c0bb','控制室');zone(38,65,12,9,'#d1c4ab','機電');zone(56,65,12,9,'#c2cdc7','供水');zone(74,65,12,9,'#cbc6b3','維修');zone(12,76,18,2,'#e5dfce');b.arrow([p(3,84),p(3,59),p(40,59)],'#f2e8c8',3);b.arrow([p(75,59),p(93,59),p(93,84)],'#f2e8c8',3);b.rect(125,730,690,56,COL['road']);b.rect(125,710,690,20,COL['walk']);b.text(470,760,'外部道路／基地入口',19,center=True,color='#f7f1dd');b.arrow([p(3,84),(188,746)],COL['orange'],3);b.arrow([p(93,84),(728,746)],COL['orange'],3)
b.arrow([(90,326),p(12,21)],COL['blue'],4);b.arrow([p(32,21),p(38,21)],COL['blue'],4);b.arrow([p(70,21),p(76,21)],COL['blue'],4);b.arrow([p(80,30),p(80,40)],COL['blue'],4);b.arrow([p(62,52),p(62,65)],COL['blue'],4);b.arrow([p(62,74),p(62,84),(542,837)],COL['blue'],4);b.arrow([p(54,30),p(54,33),(90,398)],COL['orange'],3);b.text(82,284,'取水',17,center=True);b.text(80,430,'濃縮水',16,center=True);b.text(620,838,'至供水系統',18,center=True);b.dim(p(0,-4),p(96,-4),'96 m');b.dim((120,oy),(120,oy+84*s),'84 m');b.text(170,897,'藍：水流　橘：排放／出入口　白：車行　灰：廠內道路',18);b.text(170,932,'管線交叉以地下或跨越構造處理；本圖沒有求解高程與水力。',18)
y=b.notes(192,'依流程分區，避免堆放裝飾',['前處理 → 逆滲透 → 後處理。','儲水、供水、電力與維修另有位置。','部分設備位於廠房內，非全部露天。','這是遊戲空間提案，不是工程圖。'])
y=b.notes(y,'擴建要解決不同問題',['處理模組：候選增加處理能力。','儲水槽：候選增加備援儲水。','供水設備：候選改善輸送瓶頸。','不能把三者都當成同一容量加成。'])
y=b.notes(y,'建模應可辨識的內容',['多棟廠房、儲槽、管廊、設備間、','控制／維修區、環狀道路與圍界。','不以單棟方盒加水滴符號結案。'])
b.notes(y,'仍待驗證',['設備實際尺寸、工作車輛轉向、','維修／卸料空間、岸線與排放布局。']);b.save()
# 03: intersection concept. Schematic, no simultaneous release implied.
b=Board('03_路口與轉向方案','03 / 先決定轉向與過街，再生成路口','研究草案：右側通行僅作本圖假設；曲線及數值尚未通過車輛掃掠或號誌驗證。')
cx,cy=470,520;xmin,xmax,ymin,ymax=95,865,190,930
b.rect(cx-84,ymin,168,ymax-ymin,COL['walk']);b.rect(xmin,cy-84,xmax-xmin,168,COL['walk']);b.rect(cx-42,ymin,84,ymax-ymin,COL['road']);b.rect(xmin,cy-42,xmax-xmin,84,COL['road'])
# Filled corner splays, with a curve in each quadrant.
for sx,sy in [(1,1),(1,-1),(-1,1),(-1,-1)]:
 a=(cx+sx*42,cy+sy*98);d=(cx+sx*98,cy+sy*42);pts=[(cx+sx*42,cy+sy*42)]+curve(a,(cx+sx*42,cy+sy*64),(cx+sx*64,cy+sy*42),d);b.poly(pts,COL['road'])
for a,c in [((xmin,cy),(cx-130,cy)),((cx+130,cy),(xmax,cy)),((cx,ymin),(cx,cy-130)),((cx,cy+130),(cx,ymax))]:b.line([a,c],'#e7d29e',2,True)
# Four schematic crosswalks, behind the corner transitions.
for side in [-1,1]:
 for i in range(6):
  b.rect(cx-40+i*14,cy+side*122-9,8,18,'#eeeadd');b.rect(cx+side*122-9,cy-40+i*14,18,8,'#eeeadd')
b.line([(cx+2,cy+145),(cx+40,cy+145)],'#eeeadd',5);b.line([(cx-40,cy-145),(cx-2,cy-145)],'#eeeadd',5);b.line([(cx-145,cy+2),(cx-145,cy+40)],'#eeeadd',5);b.line([(cx+145,cy-40),(cx+145,cy-2)],'#eeeadd',5)
b.arrow([(140,cy+21),(800,cy+21)],COL['blue'],4);path=[(cx+21,870),(cx+21,cy+65)]+curve((cx+21,cy+65),(cx+21,cy-21),(cx-25,cy-21),(cx-85,cy-21))+[(150,cy-21)];b.arrow(path,COL['orange'],4);b.circle(cx+21,cy+21,12,'#e4b798',COL['red']);b.text(255,716,'交會點需有放行／讓行規則',17);b.dim((cx-84,165),(cx+84,165),'12 m');b.text(150,970,'藍／橘是候選轉向路徑，並非同時綠燈放行。',18)
y=b.notes(192,'方案 A：一般街區路口',['道路用地 12 m（本次假設）：','3 m 人行空間＋雙向各 3 m 車道','＋3 m 人行空間。','共用轉向，不預設強制加寬。'])
y=b.notes(y,'方案 B：局部增加轉向空間',['另增 3 m 車道時，用地變成 15 m。','可居中拓寬各 1.5 m，或單側調整。','需預覽地界、行人空間與拆遷。','不以自動削減人行道當預設解法。'])
y=b.notes(y,'為什麼先比較，不先實作',['增加轉向空間可能降低直行阻塞，','也增加占地及行人過街距離。','是否值得，取決於流量與街區用途。','需一起看行人、車流與改造成本。'])
b.notes(y,'下一輪驗證',['比較共享轉向／轉向口袋兩種配置。','量測排隊、延誤、步行與通行衝突。','停止線、車道預選及曲線需再細化。']);b.save()

# 04: irregular plot paired with H01; same building footprint, not a scaled model.
b=Board('04_不規則住宅地塊對照','04 / 地界可以改變，房屋不必跟著變形','H02 對照研究：本體仍為 10 × 12 m；用地面積 416 m²，前庭隨斜向道路調整。')
ox,oy,s=210,185,21
p=lambda x,y:(ox+x*s,oy+y*s)
normal=(-4/math.sqrt(416),20/math.sqrt(416))
start=(-6,18.8);end=(28,25.6)
def off(v,d):return p(v[0]+normal[0]*d,v[1]+normal[1]*d)
def strip(a,c,color):b.poly([off(start,a),off(end,a),off(end,c),off(start,c)],color)
strip(0,3,COL['walk']);strip(2,3,'#a5b398');strip(3,9,COL['road']);strip(9,12,COL['walk']);b.line([off(start,6),off(end,6)],'#e7d29e',2,True)
plot=[(0,0),(18,0),(20,24),(0,20)];b.poly([p(x,y)for x,y in plot],COL['green'],COL['edge']);b.line([p(*v)for v in plot]+[p(*plot[0])],COL['edge'],2)
b.rect(*p(4,5),10*s,12*s,'#b9c9b1',COL['edge']);b.text(*p(9,10),'同一本體',24,center=True,bold=True);b.text(*p(9,12),'10 × 12 m',19,center=True)
b.poly([p(8.25,17),p(9.75,17),p(9.75,21.95),p(8.25,21.65)],'#eae3cf');b.poly([p(15.2,12),p(18,12),p(18,23.6),p(15.2,23.04)],'#babfb5');b.rect(*p(15.5,13),2.2*s,4.8*s,'#718d94');b.text(*p(9,2.4),'後院',19,center=True);b.text(*p(4,18.8),'前庭',19,center=True)
for x,y in [(2,2),(16,2),(2,12)]:b.circle(*p(x,y),16,'#7f9f79')
for a,c in [(0,8.25),(9.75,15.2),(18,20)]:b.line([p(a,20+.2*a),p(c,20+.2*c)],'#7f7560',4)
b.arrow([p(9,23.2),p(9,17)],COL['blue'],4);b.arrow([p(16.6,27),p(16.6,19)],COL['orange'],4);b.dim(p(0,-.9),p(18,-.9),'後界 18 m');b.dim((165,oy),(165,oy+20*s),'20 m');b.dim(p(21.6,0),p(23.6,24),'斜向側界');b.text(180,1010,'本體不變，調整前庭、邊界及入口銜接；不以矩形覆蓋整塊土地。',18)
y=b.notes(192,'與 H01 比較哪些項目',['房屋由同一尺寸原型配置。','正面地界由道路方向決定。','前庭深度不再固定一個數字。','外院鋪面與圍界沿地界收邊。'])
y=b.notes(y,'自動配置應先保護的空間',['① 房屋實際輪廓與門口位置。','② 私人步道可達公共人行道。','③ 車道開口不與圍籬衝突。','④ 剩餘角落才布置裝飾植栽。'])
y=b.notes(y,'不能自動保證的事情',['不規則用地可能容不下車位。','狹長側院不一定能完成轉向。','需要告知限制，或改選適合建築，','不能默默縮小車輛／房屋模型。'])
b.notes(y,'下一步驗證',['坡地、轉角、連排與後排住宅。','比較自動布局與手動調整任務。','本圖尚未進行車輛掃掠求解。']);b.save()
# 05: one approach widening study, explicit land impact and candidate pocket length.
b=Board('05_局部轉向口袋對照','05 / 局部拓寬需要付出空間代價','J02 對照研究：單側增加 3 m 用地；18 m 口袋及 15 m 漸變均為待測假設。')
cx,cy=430,400;s=8
# Horizontal street and north arm, then south approach with widening.
b.rect(110,cy-48,680,96,COL['walk']);b.rect(110,cy-24,680,48,COL['road']);b.rect(cx-48,180,96,220,COL['walk']);b.rect(cx-24,180,48,220,COL['road'])
# Full corridor widens to the west; original boundary is dashed below.
outer=[(cx-48,930),(cx+48,930),(cx+48,cy),(cx-72,cy),(cx-72,664),(cx-48,784)]
asphalt=[(cx-24,930),(cx+24,930),(cx+24,cy),(cx-48,cy),(cx-48,664),(cx-24,784)]
b.poly(outer,COL['walk']);b.poly(asphalt,COL['road']);b.rect(cx-72,475,24,189,'#e5d9b5');b.line([(cx-48,475),(cx-48,930)],COL['red'],2,True)
# Red dashed line is former plot-side edge; avoid implying the green strip is the walking surface.
b.text(190,570,'新增用地 3 m',17);b.line([(300,570),(cx-60,570)],COL['edge'],2)
b.line([(cx,930),(cx,784),(cx-24,664),(cx-24,448)],'#e7d29e',2,True);b.line([(cx,520),(cx,664)],'#f4eddd',2,True)
for i in range(4):b.rect(cx-46+i*18,480,10,12,'#eeeadd')
b.line([(cx-22,520),(cx+22,520)],'#f4eddd',4)
for y in [528,576,624]:b.rect(cx-19,y,14,40,'#a3bfc1')
b.arrow([(cx+12,895),(cx+12,552)],COL['blue'],3);left=[(cx+12,850)]+curve((cx+12,850),(cx+12,760),(cx-12,730),(cx-12,675))+[(cx-12,550)];b.arrow(left,COL['orange'],3)
b.arrow(curve((cx-12,520),(cx-12,388),(370,388),(260,388)),COL['orange'],3)
b.dim((cx+90,520),(cx+90,664),'18 m');b.dim((cx+145,664),(cx+145,784),'15 m');b.dim((cx-72,974),(cx+48,974),'拓寬後 15 m');b.text(600,590,'口袋區',18);b.text(640,735,'漸變區',18);b.text(110,1013,'紅虛線：原用地邊界　藍：直行　橘：轉向　示意未繪全部轉向／號誌。',17)
y=b.notes(192,'本圖只檢查單一進口方向',['原道路用地 12 m，新增後 15 m。','保留兩側各 3 m 人行空間。','向一側增加用地，需檢查相鄰基地。','不是完整四向路口工程圖。'])
y=b.notes(y,'長度假設怎麼來',['18 m 先試放三輛 5 m 車，','合計保留 3 m 前方／車間空間。','15 m 漸變僅作第一個測試輸入。','不代表真實道路標準或最終值。'])
y=b.notes(y,'比較結果應決定要不要拓寬',['轉向隊伍是否超出預留長度？','直行是否真的減少被阻擋？','過街距離、等待與用地代價多大？','一般小路也許維持 J01 更合適。'])
b.notes(y,'仍待完成',['下游車道接續、完整人行曲線、','車輛掃掠、號誌／讓行及死鎖檢查。','施工前應可取消或改選其他方案。']);b.save()

print("5 concept boards exported as SVG + PNG; conceptual geometry only, no game changes.")
