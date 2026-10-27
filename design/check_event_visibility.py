"""Offline executable design reference: persistent commuters, cars, parking, jobs and read-only visibility.
Not imported by the game; intentionally omits road geometry, traffic dynamics and real-time graphics.
"""
from pathlib import Path
import heapq,json,hashlib,copy,math
ROOT=Path(__file__).resolve().parent
class World:
 def __init__(self,n=3,work_capacity=1,has_jobs=True,walk_route=True):
  self.time=0;self.sequence=0;self.queue=[];self.log=[];self.people={};self.cars={};self.home_slots=[None]*n;self.work_slots=[None]*work_capacity;self.wait=[];self.receipts={};self.work_units=0;self.walk_route=walk_route
  for i in range(n):
   p='P'+str(i+1);c='C'+str(i+1);self.people[p]={'id':p,'home':'HOME','job':'OFFICE'if has_jobs else None,'car':c,'place':'HOME','state':'HOME','plan':'PLAN-'+p,'work_started':None};self.cars[c]={'id':c,'owner':p,'place':'HOME_LOT','state':'PARKED','driver':None,'slot':i,'parked_at':None,'route':None};self.home_slots[i]=c;self.schedule(i,'start',p)
 def schedule(self,delay,event,p):
  self.sequence+=1;heapq.heappush(self.queue,[self.time+delay,self.sequence,event,p])
 def event(self,kind,p,**kw):self.log.append({'seq':len(self.log)+1,'time':self.time,'event':kind,'person':p,'car':self.people[p]['car'],'plan':self.people[p]['plan'],**kw})
 def assert_state(self):
  parked=[]
  for place,slots in [('HOME_LOT',self.home_slots),('WORK_LOT',self.work_slots)]:
   for slot,cid in enumerate(slots):
    if cid:
     assert cid not in parked;parked.append(cid);c=self.cars[cid];assert c['place']==place and c['slot']==slot and c['state']in ['PARKED','PARKING']
  assert len(self.wait)==len(set(self.wait))
  for p in self.people.values():
   c=self.cars[p['car']]
   if p['place']=='IN_CAR':assert c['driver']==p['id']
   if c['driver']is not None:assert c['driver']==p['id']and p['place']=='IN_CAR'
   if p['state']=='WORKING':assert p['place']=='OFFICE'and c['state']=='PARKED'and c['place']=='WORK_LOT'and c['driver']is None
  assert sum(x['amount']for x in self.receipts.values())>=0
 def admit_work(self):
  while self.wait and None in self.work_slots:
   p=self.wait.pop(0);c=self.cars[self.people[p]['car']];assert c['state']=='QUEUED';slot=self.work_slots.index(None);self.work_slots[slot]=c['id'];c.update(state='PARKING',place='WORK_LOT',slot=slot);self.event('WorkBayReserved',p,slot=slot);self.schedule(2,'park_work',p)
 def handle(self,event,p):
  person=self.people[p];c=self.cars[person['car']]
  if event=='start':
   if not person['job']:self.event('NoWorkDemand',p);return
   assert person['state']=='HOME';person.update(state='WALK_TO_CAR',place='WALK_HOME_LOT');self.event('WorkPlanStarted',p,origin='HOME',destination=person['job']);self.schedule(3,'at_car_out',p)
  elif event=='at_car_out':
   assert person['state']=='WALK_TO_CAR';person.update(state='BOARDING_OUT',place='HOME_LOT');self.event('WalkToHomeCarCompleted',p);self.schedule(1,'drive_work',p)
  elif event=='drive_work':
   assert person['state']=='BOARDING_OUT'and c['state']=='PARKED'and self.home_slots[c['slot']]==c['id'];self.home_slots[c['slot']]=None;person.update(state='DRIVING_OUT',place='IN_CAR');c.update(state='DRIVING',place='ROAD_HOME_WORK',driver=p,slot=None,route='R_HOME_WORK');self.event('DriveToWorkStarted',p,route=c['route']);self.schedule(6,'queue_work',p)
  elif event=='queue_work':
   assert person['state']=='DRIVING_OUT';c.update(state='QUEUED',place='WORK_ENTRANCE',route=None);self.wait.append(p);self.event('WorkEntranceReached',p);self.admit_work()
  elif event=='park_work':
   assert c['state']=='PARKING'and self.work_slots[c['slot']]==c['id'];c.update(state='PARKED',parked_at=self.time);person['state']='ALIGHTING_WORK';self.event('WorkCarParked',p,slot=c['slot']);self.schedule(1,'walk_work',p)
  elif event=='walk_work':
   assert person['state']=='ALIGHTING_WORK'and c['state']=='PARKED';c['driver']=None
   if not self.walk_route:
    person.update(state='NEEDS_REPLAN',place='WORK_LOT');self.event('WorkWalkUnavailable',p);return
   person.update(state='WALK_TO_WORK',place='WALK_LOT_OFFICE');self.event('WalkToWorkStarted',p);self.schedule(3,'work',p)
  elif event=='work':
   assert person['state']=='WALK_TO_WORK'and c['driver']is None;person.update(state='WORKING',place='OFFICE',work_started=self.time);self.event('WorkAttendanceStarted',p,job=person['job']);self.schedule(12,'finish_work',p)
  elif event=='finish_work':
   assert person['state']=='WORKING'and person['place']=='OFFICE';units=self.time-person['work_started'];assert units==12;self.work_units+=units;person.update(state='WALK_TO_WORK_CAR',place='WALK_OFFICE_LOT');self.event('WorkCompleted',p,units=units);self.schedule(3,'at_car_back',p)
  elif event=='at_car_back':
   assert person['state']=='WALK_TO_WORK_CAR';person.update(state='BOARDING_BACK',place='WORK_LOT');self.event('WalkBackToCarCompleted',p);self.schedule(1,'leave_bay',p)
  elif event=='leave_bay':
   assert person['state']=='BOARDING_BACK'and c['state']=='PARKED'and self.work_slots[c['slot']]==c['id'];self.work_slots[c['slot']]=None;person.update(state='EXITING_WORK',place='IN_CAR');c.update(state='EXITING',place='WORK_EXIT',slot=None,driver=p);self.event('WorkBayReleased',p);self.admit_work();self.schedule(1,'checkout',p)
  elif event=='checkout':
   assert person['state']=='EXITING_WORK'and c['state']=='EXITING';key=person['plan']+':work-parking';assert key not in self.receipts;amount=math.ceil((self.time-c['parked_at'])/10)*2;self.receipts[key]={'person':p,'car':c['id'],'amount':amount,'time':self.time};self.event('ParkingCharged',p,receipt=key,amount=amount);person['state']='DRIVING_HOME';c.update(state='DRIVING',place='ROAD_WORK_HOME',route='R_WORK_HOME');self.event('DriveHomeStarted',p,route=c['route']);self.schedule(6,'home_lot',p)
  elif event=='home_lot':
   assert person['state']=='DRIVING_HOME'and c['state']=='DRIVING';assert None in self.home_slots;slot=self.home_slots.index(None);self.home_slots[slot]=c['id'];c.update(state='PARKING',place='HOME_LOT',slot=slot,route=None);self.event('HomeBayReserved',p,slot=slot);self.schedule(2,'park_home',p)
  elif event=='park_home':
   assert c['state']=='PARKING';c['state']='PARKED';person['state']='ALIGHTING_HOME';self.event('HomeCarParked',p,slot=c['slot']);self.schedule(1,'walk_home',p)
  elif event=='walk_home':
   assert person['state']=='ALIGHTING_HOME'and c['state']=='PARKED';c['driver']=None;person.update(state='WALK_HOME',place='WALK_LOT_HOME');self.event('WalkHomeStarted',p);self.schedule(3,'home',p)
  elif event=='home':
   assert person['state']=='WALK_HOME';person.update(state='HOME_DONE',place='HOME');self.event('HomeReached',p)
  else:raise AssertionError(event)
 def advance(self,until):
  assert until>=self.time
  while self.queue and self.queue[0][0]<=until:
   time,seq,event,p=heapq.heappop(self.queue);self.time=time;self.handle(event,p);self.assert_state()
  self.time=until
 def visible(self,budget,view='all'):
  candidates=[]
  for c in self.cars.values():
   if view=='work'and not(c['place'].startswith('WORK')or c['place']=='ROAD_HOME_WORK'):continue
   if view=='home'and not(c['place'].startswith('HOME')or c['place']=='ROAD_WORK_HOME'):continue
   candidates.append({'entity':c['id'],'type':'vehicle','state':c['state'],'place':c['place'],'owner':c['owner']})
  for p in self.people.values():
   if p['place'].startswith('WALK_'):
    if view=='work'and p['place']in ['WALK_HOME_LOT','WALK_LOT_HOME']:continue
    if view=='home'and p['place']in ['WALK_LOT_OFFICE','WALK_OFFICE_LOT']:continue
    candidates.append({'entity':p['id'],'type':'pedestrian','state':p['state'],'place':p['place'],'plan':p['plan']})
  candidates.sort(key=lambda x:hashlib.sha256(x['entity'].encode()).hexdigest())
  return candidates[:max(0,budget)]
 def save(self):return json.dumps(self.__dict__,sort_keys=True)
 @classmethod
 def load(cls,text):
  w=cls.__new__(cls);w.__dict__=json.loads(text);heapq.heapify(w.queue);w.assert_state();return w
 def digest(self):return hashlib.sha256(self.save().encode()).hexdigest()
def run(policy,budget,frames=1,world=None,end=180):
 w=world or World();draws=0;max_models=0
 while w.time<end:
  until=min(end,w.time+frames);w.advance(until);before=w.save();view=policy[int(w.time)%len(policy)];visible=w.visible(budget,view);assert w.save()==before;max_models=max(max_models,len(visible));assert len(visible)<=budget
  assert all(x['entity']in w.people or x['entity']in w.cars for x in visible)
  for x in visible:
   if x['type']=='pedestrian':assert w.people[x['entity']]['place']!='IN_CAR'
  draws+=len(visible)
 return w,{'policy':policy,'budget':budget,'sample_interval':frames,'model_samples':draws,'max_models':max_models,'world_hash':w.digest(),'events':len(w.log),'work_units':w.work_units,'receipts':len(w.receipts)}
results=[];base,_=run(['all'],0)
for policy in [['all'],['home'],['work'],['all','work','home']]:
 for budget in [0,1,2,20]:
  for frame in [1,3,7]:
   w,summary=run(policy,budget,frame);assert w.save()==base.save();results.append(summary)
assert all(p['state']=='HOME_DONE'for p in base.people.values())and base.work_units==36 and len(base.receipts)==3
assert [e['person']for e in base.log if e['event']=='WorkEntranceReached']==[e['person']for e in base.log if e['event']=='WorkBayReserved']
# A car stays parked while its owner walks/works; identities persist across the complete commute.
probe=World();probe.advance(20);p=probe.people['P1'];c=probe.cars['C1'];assert p['state']=='WORKING'and c['state']=='PARKED'and c['place']=='WORK_LOT'and c['driver']is None
assert probe.work_units==0 and not probe.receipts
# Save/load in the middle of actual work is equivalent to uninterrupted world evolution.
saved=World.load(probe.save());saved.advance(180);assert saved.save()==base.save()
# Missing demand/paths/capacity cannot be masked by visual activity.
nojob,_=run(['all'],20,world=World(has_jobs=False));assert nojob.work_units==0 and not nojob.receipts and all(c['state']=='PARKED'for c in nojob.cars.values())
blocked,_=run(['all'],20,world=World(work_capacity=0));assert blocked.work_units==0 and not blocked.receipts and len(blocked.wait)==3
nowalk,_=run(['all'],20,world=World(walk_route=False));assert nowalk.work_units==0 and not nowalk.receipts and nowalk.people['P1']['state']=='NEEDS_REPLAN'
# Corrupt/injected completion is rejected, not accepted as fake attendance.
wrong=World();wrong.advance(0)
try:wrong.handle('work','P1');raise RuntimeError('Invalid work arrival accepted')
except AssertionError:pass
# Read-only visibility never fabricates an entity even with a high budget.
assert len(World().visible(1000))==3
charged=World.load(base.save());before_charge=charged.save()
try:charged.handle('checkout','P1');raise RuntimeError('Duplicate checkout accepted')
except AssertionError:pass
assert charged.save()==before_charge
out={'status':'offline state/event design reference; no road dynamics or 3D rendering','assumptions':{'people':3,'cars':3,'work_parking_spaces':1,'durations':'abstract study ticks, not gameplay balance','work_duration':12,'parking_rate':2,'parking_billing_interval':10,'road_capacity_signal_geometry':False,'continuous_positions_animation_handoffs':False,'dynamic_edit_recovery':False},'checks':{'visibility_policy_variants':len(results),'world_invariant':True,'mid_work_save_load_equivalent':True,'parking_fifo':True,'no_jobs_no_trips':True,'full_lot_no_fake_work':True,'missing_walk_path_no_fake_work':True,'invalid_attendance_rejected':True,'render_reads_do_not_mutate_world':True,'duplicate_charge_rejected':True},'baseline':{'world_hash':base.digest(),'work_units':base.work_units,'total_parking_fees':sum(r['amount']for r in base.receipts.values()),'completed_commuters':sum(p['state']=='HOME_DONE'for p in base.people.values()),'events':len(base.log)},'variants':results,'events':base.log,'final_people':base.people,'final_cars':base.cars,'receipts':base.receipts}
(ROOT/'真實行程與抽樣檢查_v0.5.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
lines=['# 離線通勤事件紀錄','','本紀錄由獨立設計參考模型產生，非目前遊戲紀錄。時間為抽象模擬刻度。','','| 時間 | 事件 | 居民 | 車輛 | 計畫 |','|---:|---|---|---|---|']
for e in base.log:lines.append(f"| {e['time']} | {e['event']} | {e['person']} | {e['car']} | {e['plan']} |")
(ROOT/'通勤事件紀錄_v0.5.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
print(json.dumps({'visibility_variants':len(results),'same_world':True,'completed_commuters':out['baseline']['completed_commuters'],'events':len(base.log),'work_units':base.work_units,'parking_fees':out['baseline']['total_parking_fees'],'save_load_equivalent':True},ensure_ascii=False))
