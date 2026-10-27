"""Offline, planar, rigid-vehicle constant-radius study. Not a game or road design certification."""
from pathlib import Path
import math,json,csv
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parent
VEHICLES=[{'id':'CAR','name':'小客車假設','wheelbase':2.8,'front':.9,'rear':1.1,'width':1.85,'max_steer_deg':35},{'id':'RIGID','name':'單體工作車假設','wheelbase':4.5,'front':1.5,'rear':2,'width':2.5,'max_steer_deg':35},{'id':'BUS','name':'單體公車假設','wheelbase':6,'front':2.5,'rear':3.5,'width':2.5,'max_steer_deg':35}]
MARGIN=.2
for v in VEHICLES:v['length']=v['wheelbase']+v['front']+v['rear']
def envelope(v,r):
 reach=max(v['wheelbase']+v['front'],v['rear']);return r-v['width']/2,math.hypot(r+v['width']/2,reach)
def solve(v,center_r,width):
 inner=max(0,center_r-width/2);outer=center_r+width/2;reach=max(v['wheelbase']+v['front'],v['rear']);min_steer_r=v['wheelbase']/math.tan(math.radians(v['max_steer_deg']))
 lo=max(inner+v['width']/2+MARGIN,min_steer_r);disc=(outer-MARGIN)**2-reach**2;hi=math.sqrt(disc)-v['width']/2 if disc>=0 else None
 valid=hi is not None and hi>=lo
 fixed_min,fixed_max=envelope(v,center_r);fixed_steer=math.degrees(math.atan(v['wheelbase']/center_r))
 return {'vehicle':v['id'],'corridor_center_radius_m':center_r,'corridor_width_m':width,'inner_bound_m':inner,'outer_bound_m':outer,'fixed_rear_path_radius_m':center_r,'fixed_body_min_radius_m':fixed_min,'fixed_body_max_radius_m':fixed_max,'fixed_steer_deg':fixed_steer,'fixed_path_fits':fixed_min-MARGIN>=inner and fixed_max+MARGIN<=outer and fixed_steer<=v['max_steer_deg'],'candidate_rear_radius_min_m':lo,'candidate_rear_radius_max_m':hi,'constant_radius_candidate_exists':valid,'candidate_radius_m':(lo+hi)/2 if valid else None,'minimum_steer_radius_m':min_steer_r}
def body(v,r,theta):
 rear=(r*math.cos(theta),r*math.sin(theta));forward=(-math.sin(theta),math.cos(theta));inward=(-math.cos(theta),-math.sin(theta))
 return [(rear[0]+forward[0]*a+inward[0]*b,rear[1]+forward[1]*a+inward[1]*b)for a,b in [(-v['rear'],-v['width']/2),(v['wheelbase']+v['front'],-v['width']/2),(v['wheelbase']+v['front'],v['width']/2),(-v['rear'],v['width']/2)]]
def origin_segment_distance(a,b):
 dx,dy=b[0]-a[0],b[1]-a[1];den=dx*dx+dy*dy;t=max(0,min(1,-(a[0]*dx+a[1]*dy)/den))if den else 0;return math.hypot(a[0]+t*dx,a[1]+t*dy)
def sampled_bounds(v,r,count):
 mn=float('inf');mx=0
 for i in range(count+1):
  p=body(v,r,-math.pi/2+math.pi/2*i/count);mn=min(mn,*[origin_segment_distance(a,b)for a,b in zip(p,p[1:]+p[:1])]);mx=max(mx,*[math.hypot(*q)for q in p])
 return mn,mx
results=[solve(v,r,w)for v in VEHICLES for r in [4,6,9,12]for w in [3.2,4.5,6,8]]
checks=[]
for v in VEHICLES:
 for r in [4,6,9,12]:
  exact=envelope(v,r)
  for n in [90,180,360]:
   measured=sampled_bounds(v,r,n);error=max(abs(a-b)for a,b in zip(exact,measured));assert error<1e-8;checks.append({'vehicle':v['id'],'radius_m':r,'subdivisions':n,'max_error_m':error})
for case in results:
 if case['constant_radius_candidate_exists']:
  v=next(v for v in VEHICLES if v['id']==case['vehicle']);r=case['candidate_radius_m'];mn,mx=envelope(v,r)
  assert mn-MARGIN>=case['inner_bound_m']-1e-9 and mx+MARGIN<=case['outer_bound_m']+1e-9
  assert math.degrees(math.atan(v['wheelbase']/r))<=v['max_steer_deg']+1e-9
car=next(c for c in results if c['vehicle']=='CAR'and c['corridor_center_radius_m']==9 and c['corridor_width_m']==3.2)
bus=next(c for c in results if c['vehicle']=='BUS'and c['corridor_center_radius_m']==12 and c['corridor_width_m']==3.2)
wide=next(c for c in results if c['vehicle']=='BUS'and c['corridor_center_radius_m']==12 and c['corridor_width_m']==6)
assert not car['fixed_path_fits']and car['constant_radius_candidate_exists']
assert not bus['constant_radius_candidate_exists']and wide['constant_radius_candidate_exists']
# Straight gates: width and queue depth only; no turning approach, mirrors or open door modeled.
gates=[{'id':'E01','width_m':2.8,'storage_depth_m':0},{'id':'E02','width_m':3.2,'storage_depth_m':6},{'id':'E03','width_m':4,'storage_depth_m':10}]
gate_results=[{'gate':g['id'],'vehicle':v['id'],'straight_width_fits':v['width']+2*MARGIN<=g['width_m'],'one_vehicle_storage_fits':v['length']+2*MARGIN<=g['storage_depth_m']}for g in gates for v in VEHICLES]
report={'status':'offline planar constant-radius rigid-body geometry only','assumptions':{'dimensions':'hypothetical archetypes, not manufacturer specifications','margin_each_side_m':MARGIN,'speed_and_dynamic_load':False,'articulated_vehicles':False,'steering_transition_and_rate':False,'entry_exit_straights':False,'grade_and_vertical_clearance':False,'collision_with_actual_curbs_buildings_people':False,'candidate_search':'constant rear-axle radius interval in a full annular corridor; no other trajectory families tested'},'vehicles':VEHICLES,'cases':results,'analytic_vs_sampled_checks':checks,'gates':gates,'straight_gate_checks':gate_results}
(ROOT/'車身與入口幾何結果_v0.4.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
with(ROOT/'車身轉向方案_v0.4.csv').open('w',newline='',encoding='utf-8-sig')as f:
 w=csv.DictWriter(f,fieldnames=list(results[0]));w.writeheader();w.writerows(results)
# Render three comparable diagrams of constant-radius annular corridors.
W,H=1640,1110;im=Image.new('RGB',(W,H),'#f6f3e9');d=ImageDraw.Draw(im);F='C:/Windows/Fonts/msjh.ttc';FB='C:/Windows/Fonts/msjhbd.ttc'
def txt(x,y,t,size=18,color='#193b39',bold=False,center=False):d.text((x,y),t,font=ImageFont.truetype(FB if bold else F,size),fill=color,anchor='mm'if center else'lm')
txt(45,46,'07 / 後軸走得到，不代表車頭與車尾容得下',32,bold=True);txt(45,101,'以假設車型做低速剛體圓弧研究；非道路規範、完整轉向求解或遊戲實作。',18,color='#63746e')
for col,case in enumerate([car,bus,wide]):
 x=40+col*530;d.rectangle((x,155,x+510,1010),fill='#eeeae0');v=next(v for v in VEHICLES if v['id']==case['vehicle']);cx=x+150;cy=555;scale=16
 title=['A / 小車：調整軌跡可能優於拓寬','B / 長車：原走廊未找到候選','C / 長車：較寬走廊出現候選'][col];txt(x+18,188,title,21,bold=True)
 txt(x+18,225,f"走廊中心半徑 {case['corridor_center_radius_m']:g} m · 寬 {case['corridor_width_m']:g} m",17)
 def p(pt):return (cx+pt[0]*scale,cy+pt[1]*scale)
 angles=[-math.pi/2-.45+(math.pi/2+1.4)*i/150 for i in range(151)]
 outer=[p((case['outer_bound_m']*math.cos(a),case['outer_bound_m']*math.sin(a)))for a in angles];inner=[p((case['inner_bound_m']*math.cos(a),case['inner_bound_m']*math.sin(a)))for a in reversed(angles)]
 d.polygon(outer+inner,fill='#cdd1c8');d.line(outer,fill='#87988b',width=2);d.line(inner,fill='#87988b',width=2)
 overlay=Image.new('RGBA',im.size,(0,0,0,0));od=ImageDraw.Draw(overlay)
 fixed_r=case['fixed_rear_path_radius_m']
 for i in range(91):od.polygon([p(pt)for pt in body(v,fixed_r,-math.pi/2+math.pi/2*i/90)],fill=(190,112,71,36))
 candidate=case['candidate_radius_m']
 if candidate:
  for i in range(91):od.polygon([p(pt)for pt in body(v,candidate,-math.pi/2+math.pi/2*i/90)],fill=(48,119,128,46))
 im=Image.alpha_composite(im.convert('RGBA'),overlay).convert('RGB');d=ImageDraw.Draw(im)
 for i in [0,30,60,90]:
  theta=-math.pi/2+math.pi/2*i/90
  outline=[p(pt)for pt in body(v,candidate or fixed_r,theta)];d.line(outline+[outline[0]],fill='#277e88'if candidate else'#b86947',width=2)
 txt(x+18,783,f"本體 {v['length']:g} × {v['width']:g} m · 軸距 {v['wheelbase']:g} m",17)
 txt(x+18,821,'橘：後軸固定走走廊中心半徑',17,color='#a15b3e');txt(x+18,852,'藍：研究範圍內找到的偏移圓弧候選',17,color='#287681')
 if candidate:
  txt(x+18,898,f"候選後軸半徑 {candidate:.2f} m",20,bold=True)
  txt(x+18,935,'僅符合本次圓環邊界及轉角假設。',17)
 else:
  txt(x+18,898,'此軌跡族與假設下無可行區間',19,bold=True)
  txt(x+18,935,'不代表任何其他路線都一定無解。',17)
txt(45,1060,'BAYFRONT / DESIGN STUDY 04 · 2026-10-24 · 尚缺進出銜接、倒車、多軸與動態碰撞驗證',17,color='#63746e');im.save(ROOT/'07_車身掃掠與軌跡比較.png')
print(json.dumps({'corridor_cases':len(results),'analytic_sample_checks':len(checks),'gate_checks':len(gate_results),'fixed_fit_count':sum(c['fixed_path_fits']for c in results),'candidate_interval_count':sum(c['constant_radius_candidate_exists']for c in results),'examples':[{k:c[k]for k in ['vehicle','corridor_center_radius_m','corridor_width_m','candidate_radius_m']}for c in [car,bus,wide]]},ensure_ascii=False))
