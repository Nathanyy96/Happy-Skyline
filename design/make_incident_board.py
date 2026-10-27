from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import json,math
R=Path(__file__).resolve().parent;report=json.loads((R/'現有車流停滯診斷.json').read_text(encoding='utf-8'));case=report['cases'][0];cars={c['id']:c for c in case['stationary_moving_phase_cars']}
im=Image.new('RGB',(1600,1060),'#f6f3e9');d=ImageDraw.Draw(im);F='C:/Windows/Fonts/msjh.ttc';FB='C:/Windows/Fonts/msjhbd.ttc'
def t(x,y,s,z=19,c='#193b39',bold=False,center=False):d.text((x,y),s,font=ImageFont.truetype(FB if bold else F,z),fill=c,anchor='mm'if center else'lm')
def box(x,y,w,h,c):d.rectangle((x,y,x+w,y+h),fill=c)
def arrow(points,c='#a66b4b'):
 d.line(points,fill=c,width=4);a,b=points[-2:];q=math.atan2(b[1]-a[1],b[0]-a[0]);d.polygon([b,(b[0]-12*math.cos(q-.5),b[1]-12*math.sin(q-.5)),(b[0]-12*math.cos(q+.5),b[1]-12*math.sin(q+.5))],fill=c)
t(45,48,'10 / 修正互卡，建立有原因、有後果的交通救援',32,bold=True);t(45,104,'左：隔離測試的現有缺陷；右：待討論玩法。沒有宣稱使用者截圖的城市已修復或救援功能已加入。',17,c='#63746e')
box(40,155,620,805,'#eeeae0');t(70,195,'已重現：互相等待的循環',25,bold=True)
for id,y in [(4,270),(37,480)]:
 c=cars[id];box(145,y,390,112,'#d7bda6');t(340,y+29,f"車輛 #{id} · {c['phase']}",23,bold=True,center=True);t(340,y+68,f"位置 ({c['x']:.2f}, {c['y']:.2f})",19,center=True)
arrow([(535,325),(585,325),(585,535),(535,535)]);t(590,430,'等',19,center=True);arrow([(145,535),(95,535),(95,325),(145,325)]);t(90,430,'等',19,center=True)
t(70,664,'31 台應移動車輛連續 60 刻度位置未變。',20);t(70,707,'多加連接道路的測試仍沒有自行恢復。',20)
t(70,768,'需要修正的基礎',23,bold=True)
for i,s in enumerate(['合法車道／轉向、跟車與交叉讓行。','等待原因、循環偵測、受影響分段重規劃。','不得刪車、穿模或把缺陷改名成拋錨。']):t(70,813+i*36,s,19)
box(695,155,865,805,'#e5eadf');t(725,195,'候選：道路救援案件流程',25,bold=True)
steps=[('真實事件','拋錨／事故／違停；綁定原車與當事人'),('受理與派遣','確認可用人員、車輛、可達路線及接收容量'),('到場與管制','依需要由警察／醫療／拖吊／養護處理'),('移車與接收','同一受損車被拖載、卸車、暫存或進維修工位'),('修復與取回','完成作業，車主真實取車；帳目及道路狀態一致')]
for i,(title,desc)in enumerate(steps):
 y=250+i*125;box(745,y,760,88,'#cad8c6');t(770,y+26,title,22,bold=True);t(770,y+62,desc,18)
 if i<4:arrow([(1125,y+90),(1125,y+122)],'#6f8d78')
t(735,914,'警察提供局部工作；多蓋警局不等於全城車速加成。',19)
t(45,1016,'BAYFRONT / DESIGN STUDY 06 · 2026-10-24 · 診斷與提案分開；顯示抽樣不改變事件與處理結果',17,c='#63746e');im.save(R/'10_車流互卡與道路救援提案.png')
