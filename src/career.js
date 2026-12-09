function loadCareer(saved){
  const count = key => Number.isSafeInteger(saved?.[key]) && saved[key]>=0 ? saved[key] : 0;
  const cars = {pickup:0};
  for (const item of CAREER_VEHICLES){
    if (Number.isInteger(saved?.cars?.[item.id]) && saved.cars[item.id]>=0 && saved.cars[item.id]<4)
      cars[item.id] = saved.cars[item.id];
  }
  const job = saved?.job;
  const validJob = CAREER_ROUTES.some(route=>route.id===job?.id) && ['collect','pickup','drop'].includes(job?.stage);
  const stop = job?.checkpoint;
  const checkpoint = stop && [stop.x,stop.z,stop.hd].every(Number.isFinite) &&
    Math.abs(stop.x)<HALF && Math.abs(stop.z)<HALF ? {x:stop.x,z:stop.z,hd:stop.hd} : null;
  return { deliveries:count('deliveries'), fares:count('fares'), cars,
    selected:Object.hasOwn(cars,saved?.selected) ? saved.selected : 'pickup',
    job:validJob ? {id:job.id,stage:job.stage,checkpoint} : null,
    event:['breakdown','blocked','spill'].includes(saved?.event) && !validJob ? saved.event : null,
    best: saved?.best && typeof saved.best==='object' ? saved.best : {} };
}
function fleetIndex(id,variant=0){ return FLEET.findIndex(spec=>spec.id===id)*4+variant; }
function stopAt([x,z]){ return {x,z}; }
function currentCareerRoute(){ return CAREER_ROUTES.find(route=>route.id===wardrobe.career.job?.id); }
function chapterStep(){
  if (!wardrobe.recovery.completed) return 'recovery';
  if (!wardrobe.career.deliveries) return 'delivery';
  if (!wardrobe.career.fares) return 'taxi';
  return 'complete';
}
function careerJobCount(){ return wardrobe.recovery.completed+wardrobe.career.deliveries+wardrobe.career.fares; }
function careerFocus(){ return onFoot ? walker.body.position : active.car.chassis.position; }

const careerPanel = document.getElementById('careerPanel');
const careerTitle = document.getElementById('careerTitle');
const careerContent = document.getElementById('careerContent');
const mapCanvas = document.getElementById('careerMap');
let careerView = null, careerLoaner = null, careerCargo = null;
function careerModal(title,view){
  if (!ready || shopPanelOpen) return false;
  closeGarage();
  careerView = view;
  careerTitle.textContent = title;
  careerContent.replaceChildren();
  careerPanel.hidden = false;
  return true;
}
function closeCareerPanel(){ careerView = null; careerPanel.hidden = true; }
document.getElementById('careerClose').addEventListener('click',closeCareerPanel);
document.getElementById('careerMapBtn').addEventListener('click',toggleCareerMap);
document.getElementById('myGarageBtn').addEventListener('click',showMyGarage);
function careerRow(title,detail){
  const row = document.createElement('section'), name = document.createElement('strong'), copy = document.createElement('p');
  row.className='careerRow'; name.textContent=title; copy.textContent=detail;
  row.append(name,copy); careerContent.append(row); return row;
}
function careerButton(row,label,command,disabled=false){
  const button=document.createElement('button');
  button.textContent=label; button.disabled=disabled;
  button.addEventListener('click',command); row.append(button); return button;
}

function showCareerDispatch(){
  if (inShop || !careerModal('Fleet Depot Dispatch','jobs')) return;
  const step = chapterStep();
  const intro = {recovery:'First shift: recover a stranded car.', delivery:'Next shift: collect parts and deliver them to the workshop.',
    taxi:'Final shift: take your first passenger.', complete:'Choose your next shift.'};
  careerRow('Mags · Dispatcher',intro[step]);
  if (step==='recovery' || step==='complete'){
    const call = recoveryCall();
    careerButton(careerRow('Vehicle recovery',`${streetAt(call.x,call.z)} · £${call.pay}`),'Accept call',()=>{
      closeCareerPanel(); dispatchOpen = true; recoveryAction();
    });
  }
  for (const route of CAREER_ROUTES){
    if (step!==route.kind && step!=='complete') continue;
    if (step!=='complete' && CAREER_ROUTES.find(r=>r.kind===step)!==route) continue;
    careerButton(careerRow(route.name,`${streetAt(...route.drop)} · £${route.pay}`),'Accept job',()=>acceptCareerJob(route));
  }
  appendExtraDispatch();
}
function handleJobs(){
  if (!ready || inShop || garageVisible()) return;
  if (careerView==='jobs'){ closeCareerPanel(); return; }
  if (careerView) return;
  if (wardrobe.recovery.phase) recoveryAction();
  else if (wardrobe.career.job) careerJobAction();
  else if (!handleExtraJob()) showCareerDispatch();
}
function acceptCareerJob(route){
  if (wardrobe.recovery.phase || wardrobe.career.job || extraJobActive()) return;
  wardrobe.career.job = {id:route.id,stage:'collect',checkpoint:null};
  saveWardrobe(); closeCareerPanel();
}
function careerSpawnLoaner(route,checkpoint={x:RECOVERY_BAY.x,z:RECOVERY_BAY.z-10,hd:Math.PI/2}){
  if (onFoot) phys.world.removeBody(walker.body);
  const idx = fleetIndex(route.truck);
  careerLoaner = spawnEntity(idx,checkpoint.x,checkpoint.z,checkpoint.hd);
  careerLoaner.careerLoaner = true;
  active = careerLoaner; player = active.car; curIdx = idx;
  setMode(false); labelCar(); markSel(); speed = 0;
  camTarget.copy(player.chassis.position); look.copy(player.chassis.position);
}
function clearCareerCargo(){
  if (!careerCargo) return;
  careerCargo.traverse(o=>{ if (o.userData.careerBox) o.geometry.dispose(); });
  careerCargo.removeFromParent(); careerCargo=null;
}
function updateCareerCargo(route,job){
  if (!job || !careerLoaner){ clearCareerCargo(); return; }
  if (route.kind==='taxi' && job.stage==='pickup'){
    if (careerCargo) return;
    const point=stopAt(route.pickup), rig=makeOutfitRig();
    fitOutfit(rig,{jeans:'starter-jeans',tops:'top-cream',shoes:'starter-shoes'});
    rig.g.position.set(point.x,hgt(point.x,point.z),point.z);
    careerCargo=rig.g; scene.add(careerCargo);
  } else if (careerCargo) clearCareerCargo();
}
function restoreCareerJob(){
  const job = wardrobe.career.job, route = currentCareerRoute();
  if (!route || job.stage==='collect') return;
  careerSpawnLoaner(route,job.checkpoint ?? undefined);
  updateCareerCargo(route,job);
}
function careerJobAction(){
  const job = wardrobe.career.job, route = currentCareerRoute();
  if (!job || !route || inShop || careerView || garageVisible()) return;
  if (job.stage==='collect'){
    if (!(onFoot ? distanceTo(careerFocus(),RECOVERY_BAY)<9 : stationaryAt(RECOVERY_BAY,9))) return;
    careerSpawnLoaner(route);
    job.stage='pickup'; saveWardrobe(); updateCareerCargo(route,job);
    return;
  }
  if (active!==careerLoaner || !stationaryAt(stopAt(route[job.stage]),4.5)) return;
  if (job.stage==='pickup'){
    const {x,z}=player.chassis.position;
    job.checkpoint={x,z,hd:vehYaw(active)};
    job.stage='drop'; saveWardrobe(); updateCareerCargo(route,job);
    toast(route.kind==='taxi' ? 'PASSENGER ON BOARD' : 'PARTS LOADED');
  } else {
    wardrobe.credits += route.pay;
    wardrobe.career[route.kind==='taxi' ? 'fares' : 'deliveries']++;
    wardrobe.career.job=null; clearCareerCargo(); saveWardrobe();
    toast(`JOB COMPLETE · +£${route.pay}`);
  }
}
function cancelCareerJob(){
  wardrobe.career.job=null; clearCareerCargo(); saveWardrobe(); toast('JOB CANCELLED');
}
function careerJobInfo(focus){
  const job=wardrobe.career.job, route=currentCareerRoute();
  if (!job) return extraJobInfo(focus);
  if (job.stage==='collect') return {target:RECOVERY_BAY,title:`Collect your ${route.kind==='taxi'?'cab':'van'}`,
    detail:'Fleet Depot · Stop at the recovery bay.',action:'Collect vehicle',
    enabled:onFoot ? distanceTo(focus,RECOVERY_BAY)<9 : stationaryAt(RECOVERY_BAY,9)};
  if (active!==careerLoaner) return {target:vehPos(careerLoaner),title:'Return to your job vehicle',detail:route.name};
  const target=stopAt(route[job.stage]), pickup=job.stage==='pickup', taxi=route.kind==='taxi';
  return {target,title:route.name,detail:`${streetAt(target.x,target.z)} · ${pickup ? 'Collect' : 'Drop off'} ${taxi?'passenger':'parts'}`,
    action:pickup ? (taxi?'Pick up passenger':'Load parts') : (taxi?'Drop off passenger':'Deliver parts'),
    enabled:stationaryAt(target,4.5)};
}

function showMyGarage(){
  if (inShop || !careerModal('My Garage','cars')) return;
  careerRow(`£${wardrobe.credits} · ${careerJobCount()} jobs completed`,'Buy and repaint at Fleet Depot. Your personal car is available from anywhere.');
  for (const offer of CAREER_VEHICLES){
    const spec = FLEET[fleetIndex(offer.id)>>2], variant = wardrobe.career.cars[offer.id];
    const owned = variant!==undefined;
    const row = careerRow(spec.name,owned ? spec.variants[variant].name :
      careerJobCount()<offer.jobs ? `Unlocks after ${offer.jobs} jobs` : `£${offer.price}`);
    if (owned){
      careerButton(row,'Drive',()=>{
        if (jobBlocksSwap()) return;
        closeCareerPanel();
        wardrobe.career.selected=offer.id; saveWardrobe();
        selectVehicle(fleetIndex(offer.id,variant),offer.id);
      },jobBlocksSwap(false));
      careerButton(row,'Next paint · £20',()=>{
        if (wardrobe.credits<20 || !atCareerShop()) return;
        wardrobe.credits-=20;
        const next=(wardrobe.career.cars[offer.id]+1)%spec.variants.length;
        wardrobe.career.cars[offer.id]=next;
        if (active?.personalId===offer.id) repaintPersonalVehicle(active,next);
        saveWardrobe(); showMyGarage();
      },wardrobe.credits<20 || !atCareerShop());
    } else careerButton(row,'Buy',()=>{
      if (!atCareerShop() || wardrobe.credits<offer.price || careerJobCount()<offer.jobs) return;
      wardrobe.credits-=offer.price; wardrobe.career.cars[offer.id]=0;
      saveWardrobe(); showMyGarage();
    },!atCareerShop() || wardrobe.credits<offer.price || careerJobCount()<offer.jobs);
  }
  careerButton(careerContent,'Free Drive',()=>{ closeCareerPanel(); openGarage(); });
}
function atCareerShop(){ return distanceTo(careerFocus(),RECOVERY_BAY)<12; }
function repaintPersonalVehicle(entity,variant){
  const type=entity.idx>>2;
  entity.idx=type*4+variant; curIdx=entity.idx;
  entity.mesh.material=vehicleMats(type,variant);
  labelCar(); markSel();
}
function jobBlocksSwap(show=true){
  const blocked=!!(winch || (wardrobe.recovery.phase && active===recoveryTruck && active) || wardrobe.career.job || extraJobActive());
  if (blocked && show) toast('FINISH OR CANCEL THE JOB FIRST');
  return blocked;
}
function turnStep(point,target){
  const nearest = (p,axis,key) => axis.reduce((best,n)=>Math.abs(n-p[key])<Math.abs(best-p[key])?n:best,axis[0]);
  const x=nearest(target,XS,'x'), z=nearest(target,ZS,'z');
  if (Math.abs(point.x-target.x)<7 || Math.abs(point.z-target.z)<7 || distanceTo(point,target)<14) return target;
  const vertical = Math.abs(point.x-nearest(point,XS,'x'))<=Math.abs(point.z-nearest(point,ZS,'z'));
  return vertical ? {x:nearest(point,XS,'x'),z} : {x,z:nearest(point,ZS,'z')};
}
function toggleCareerMap(){
  if (careerView==='map'){ closeCareerPanel(); return; }
  if (inShop || !careerModal('Tipton Map','map')) return;
  careerContent.append(mapCanvas);
  mapCanvas.hidden=false;
  drawCareerMap();
}
function drawCareerMap(){
  const ctx=mapCanvas.getContext('2d'), w=mapCanvas.width,h=mapCanvas.height;
  const X=x=>(x+HALF)/SIZE*w, Z=z=>(z+HALF)/SIZE*h;
  const p=careerFocus(), target=careerWaypoint;
  ctx.fillStyle='#253e3b'; ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#376481'; ctx.fillRect(X(-30),Z(CANAL.z0),X(50)-X(-30),Z(CANAL.z1)-Z(CANAL.z0));
  ctx.fillStyle='#6f7778';
  for(const x of XS) ctx.fillRect(X(x-4),Z(ZS[0]),X(8)-X(0),Z(ZS.at(-1))-Z(ZS[0]));
  for(const z of ZS) ctx.fillRect(X(XS[0]),Z(z-4),X(XS.at(-1))-X(XS[0]),Z(8)-Z(0));
  ctx.fillRect(X(-114),Z(-4),X(-30)-X(-114),Z(8)-Z(0));
  function mark(point,label,color){
    const x=X(point.x),y=Z(point.z); ctx.fillStyle=color;
    ctx.fillRect(x-3,y-3,6,6); ctx.font='12px monospace'; ctx.fillText(label,x+7,y+4);
  }
  if (target){
    const next=turnStep(p,target);
    ctx.strokeStyle='#ffce76'; ctx.lineWidth=2; ctx.beginPath();
    ctx.moveTo(X(p.x),Z(p.z)); ctx.lineTo(X(next.x),Z(next.z));
    if (next!==target){
      if (Math.abs(next.x-p.x)<Math.abs(next.z-p.z)) ctx.lineTo(X(target.x),Z(next.z));
      else ctx.lineTo(X(next.x),Z(target.z));
    }
    ctx.lineTo(X(target.x),Z(target.z)); ctx.stroke();
    mark(target,'Objective','#ffce76');
  }
  mark(RECOVERY_BAY,'Fleet Depot','#fff0c5');
  mark(clothingDoor(),'Threads','#c0b0ff');
  mapExtraPlaces(mark);
  mark(p,'You','#8ff4cb');
}
let careerWaypoint=null;

// Extension hooks for district activities.
function appendExtraDispatch(){ appendStreetDispatch(); }
function handleExtraJob(){ return finishEventJob(); }
function extraJobActive(){ return !!eventJob(); }
function extraJobInfo(){ return eventJobInfo(); }
function cancelExtraJob(){ cancelEventJob(); }
function mapExtraPlaces(mark){ if(streetEvent) mark(streetEvent.event,'Incident','#ffc770'); }
