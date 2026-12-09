const POLICE_STATES={reported:'Reported',pursuit:'Pursuit',searching:'Searching'};
const POLICE_FINE=45;
let report=null, patrol=null, lastPoliceClear=-Infinity;
const policeHud=document.getElementById('policeHud');
const policeStatus=document.getElementById('policeStatus');
const policeSettle=document.getElementById('policeSettle');

function cityVisibleBetween(a,b){
  const from=new CANNON.Vec3(a.x,1.3,a.z), to=new CANNON.Vec3(b.x,1.3,b.z);
  let blocked=false;
  phys.world.raycastAll(from,to,{skipBackfaces:true},hit=>{
    if (!hit.body.entity && !hit.body.isGround && hit.body.mass===0) blocked=true;
  });
  return !blocked;
}
function reportCityIncident(position,kind){
  if (inShop || report || performance.now()-lastPoliceClear<8000) return;
  const witnessed=town.peds.some(p=>distanceTo(p,position)<16 && cityVisibleBetween(p,position));
  if (!witnessed) return;
  report={state:'reported',last:{x:position.x,z:position.z},time:0,lost:0};
  toast(kind==='weapon'?'WEAPON REPORTED':kind==='theft'?'VEHICLE THEFT REPORTED':'COLLISION REPORTED');
}
function clearPolice(){
  if (patrol){ destroyEntity(patrol); patrol=null; }
  report=null; lastPoliceClear=performance.now();
}
function startPatrol(focus){
  const junctions=roadJunctions.map(([i,j])=>({x:XS[i],z:ZS[j]+2}));
  const choices=junctions.filter(p=>distanceTo(p,focus)>28 && distanceTo(p,focus)<62 &&
    vehicles.every(e=>distanceTo(vehPos(e),p)>5));
  choices.sort((a,b)=>distanceTo(a,report.last)-distanceTo(b,report.last));
  if (!choices.length) return false;
  patrol=addParked(fleetIndex('police'),choices[0].x,choices[0].z,0);
  patrol.policeDuty=true;
  patrol.body.type=CANNON.Body.KINEMATIC;
  return true;
}
function movePatrol(target,dt){
  const next=turnStep(patrol,target), dx=next.x-patrol.x,dz=next.z-patrol.z;
  const d=Math.hypot(dx,dz);
  const nearPlayer=report.state==='pursuit' && distanceTo(patrol,target)<5.8;
  const pace=nearPlayer || d<2 ? 0 : Math.min(d,(report.state==='pursuit'?13:8)*dt);
  if (pace){
    patrol.x+=dx/d*pace; patrol.z+=dz/d*pace;
    patrol.hd=Math.atan2(dx,dz);
  }
  const {x,z,hd,group,body}=patrol;
  group.position.set(x,hgt(x,z),z); group.rotation.y=hd;
  body.position.copy(group.position); body.quaternion.setFromAxisAngle(Y_AXIS,hd); body.aabbNeedsUpdate=true;
  for(const {m,R} of group.userData.wheels) m.rotation.x+=pace/R;
}
function canSettlePolice(){
  if(report?.state!=='pursuit' || !patrol || inShop) return false;
  const p=careerFocus();
  const v=onFoot ? walker.body.velocity : active.car.chassis.velocity;
  return distanceTo(p,patrol)<8 && Math.hypot(v.x,v.z)<1.2;
}
function settlePolice(){
  if(!canSettlePolice()) return;
  const fine=Math.min(POLICE_FINE,wardrobe.credits);
  const cargo=seizeMarketCargo();
  wardrobe.credits-=fine; saveWardrobe(); clearPolice();
  toast(cargo ? `FINE £${fine} · ${cargo} UNITS SEIZED` : `FINE PAID · £${fine}`);
}
policeSettle.addEventListener('click',settlePolice);
function updatePolice(focus,dt){
  policeHud.hidden=!report || inShop;
  if (!report) return;
  report.time+=dt;
  if (!patrol && report.time>3 && !inShop) startPatrol(focus);
  if (!patrol && report.time>25){ clearPolice(); return; }
  if (patrol){
    const sees=!inShop && distanceTo(patrol,focus)<21 && cityVisibleBetween(patrol,focus);
    if (sees){
      report.state='pursuit'; report.time=0; report.lost=0;
      report.last={x:focus.x,z:focus.z};
    } else if (report.state==='pursuit'){
      report.lost+=dt;
      if (report.lost>=3.5){ report.state='searching'; report.time=0; }
    }
    movePatrol(report.last,dt);
    if ((report.state==='searching' && report.time>=14) ||
        (report.state==='reported' && report.time>=25)){
      clearPolice(); toast('POLICE RESPONSE CLEARED'); return;
    }
  }
  policeSettle.hidden=!canSettlePolice();
  hudText(policeStatus,POLICE_STATES[report.state]+
    (report.state==='searching' ? ` · ${Math.ceil(14-report.time)}s` : ''));
}

const STREET_EVENTS=[
  {id:'breakdown',name:'Park Lane breakdown',x:32,z:25.9,car:'hatch',hd:Math.PI/2,pay:95},
  {id:'blocked',name:'Blocked lane',x:51.8,z:-4,pay:50},
  {id:'spill',name:'Delivery spill',x:65,z:79.8,pay:58},
];
let streetEvent=null, streetEventNext=42, eventSequence=0;
function streetRecoveryCall(){
  const e=STREET_EVENTS[0];
  return {x:e.x,z:e.z,heading:e.hd,car:e.car,variant:0,pay:e.pay};
}
function eventJob(){ return STREET_EVENTS.find(event=>event.id===wardrobe.career.event); }
function makeStreetEvent(event){
  const model=new THREE.Group();
  if (event.car){
    const idx=fleetIndex(event.car);
    const car=staticVehicle(idx>>2,idx&3);car.rotation.y=event.hd;model.add(car);
  }
  for(let i=0;i<3;i++){
    const cone=new THREE.Mesh(eventConeGeo,paintMat(0xe5872b));
    cone.position.set(event.car ? -2.5 : i*.9-.9,.34,event.car ? 1.35-i*.48 : i%2*.65);
    model.add(cone);
  }
  if (event.id==='spill'){
    for(let i=0;i<3;i++){
      wardrobePart(model,0x916744,i*.48-.6,.19,-.66,.36,.34,.42);
    }
  }
  model.position.set(event.x,hgt(event.x,event.z),event.z);scene.add(model);
  streetEvent={event,model,life:90};
}
const eventConeGeo=new THREE.ConeGeometry(.23,.68,6);
function clearStreetEvent(){
  if (streetEvent) scene.remove(streetEvent.model);
  streetEvent=null; streetEventNext=40;
}
function updateStreetEvents(dt,focus){
  if (inShop || chapterStep()!=='complete') return;
  if (streetEvent){
    if (!eventJob() && (streetEvent.life-=dt)<=0) clearStreetEvent();
    return;
  }
  if (wardrobe.recovery.event || ((streetEventNext-=dt)>0 && !eventJob())) return;
  const e=eventJob() ?? STREET_EVENTS[eventSequence++%STREET_EVENTS.length];
  if (!eventJob() && distanceTo(focus,e)<17){ streetEventNext=5; return; }
  makeStreetEvent(e);
}
function eventTrafficObstacle(list){
  if(streetEvent){
    const e=streetEvent.event;
    list.push({x:e.x,z:e.z,hd:e.hd??0,L:e.car?4:2.5,W:1.4,v:0});
  }
}
function appendStreetDispatch(){
  if (chapterStep()!=='complete' || !streetEvent) return;
  const e=streetEvent.event;
  careerButton(careerRow(e.name,`Roadside assistance · £${e.pay}`),'Respond',()=>{
    if (wardrobe.career.job || wardrobe.recovery.phase || extraJobActive()) return;
    if (e.car){
      wardrobe.recovery.event=e.id;
      clearStreetEvent();
      setRecoveryPhase('garage');
    } else {
      wardrobe.career.event=e.id;
      saveWardrobe();
    }
    closeCareerPanel();
  });
}
function eventJobInfo(){
  const e=eventJob();
  if (!e) return null;
  return {target:e,title:e.name,detail:`Stop nearby to clear the incident · £${e.pay}`,
    action:'Clear incident',enabled:stationaryAt(e,6)};
}
function finishEventJob(){
  const e=eventJob();
  if (!e) return false;
  if (stationaryAt(e,6)){
    wardrobe.credits+=e.pay; wardrobe.career.event=null;
    clearStreetEvent(); saveWardrobe(); toast(`ROAD CLEARED · +£${e.pay}`);
  }
  return true;
}
function cancelEventJob(){
  if (!eventJob()) return false;
  wardrobe.career.event=null;saveWardrobe();clearStreetEvent();return true;
}
