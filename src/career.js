function loadCareer(saved,recovery){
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
    inWorld(stop.x,stop.z) ? {x:stop.x,z:stop.z,hd:stop.hd} : null;
  return { deliveries:count('deliveries'), fares:count('fares'), cars,
    selected:Object.hasOwn(cars,saved?.selected) ? saved.selected : 'pickup',
    job:validJob ? {id:job.id,stage:job.stage,checkpoint} : null,
    event:['breakdown','blocked','spill'].includes(saved?.event) && !validJob ? saved.event : null,
    locals:Array.isArray(saved?.locals) ? [...new Set(saved.locals.filter(id=>CAREER_ROUTES.some(r=>r.contact && r.id===id)))] : [],
    missions:loadMissionState(saved?.missions,saved,validJob ? job : null,recovery),
    crews:loadCrews(saved?.crews),
    market:loadStreetMarket(saved?.market),
    safehouse:loadSafehouse(saved?.safehouse),
    waypoint:loadMapWaypoint(saved?.waypoint),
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
document.getElementById('careerJournalBtn').addEventListener('click',toggleJournal);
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
    if (route.contact || route.mission || step==='taxi') continue;
    if (step!==route.kind && step!=='complete') continue;
    if (step!=='complete' && CAREER_ROUTES.find(r=>r.kind===step && !r.mission && !r.contact)!==route) continue;
    careerButton(careerRow(route.name,`${streetAt(...route.drop)} · £${route.pay}`),'Accept job',()=>acceptCareerJob(route));
  }
  addMissionDispatch();
  addStreetMarketDispatch();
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
  if (wardrobe.recovery.phase || wardrobe.career.job || extraJobActive()) return false;
  wardrobe.career.job = {id:route.id,stage:'collect',checkpoint:null};
  saveWardrobe(); closeCareerPanel(); return true;
}
function careerSpawnLoaner(route,checkpoint){
  if (!checkpoint){
    const pads=[-10,-15,-20,-25].map(z=>({x:RECOVERY_BAY.x,z:RECOVERY_BAY.z+z,hd:Math.PI/2}));
    checkpoint=pads.find(p=>vehicles.every(e=>distanceTo(vehPos(e),p)>4)) ?? pads.at(-1);
  }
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
  careerCargo.removeFromParent(); careerCargo=null;
}
function updateCareerCargo(route,job){
  if (!job || !careerLoaner){ clearCareerCargo(); return; }
  if (route.kind==='taxi' && job.stage==='pickup'){
    if (careerCargo) return;
    const point=stopAt(route.pickup), rig=makeOutfitRig();
    fitOutfit(rig,{jeans:'starter-jeans',tops:route.passenger?.top??'top-cream',shoes:route.passenger?.shoes??'starter-shoes'});
    rig.g.position.set(point.x,hgt(point.x,point.z),point.z);
    careerCargo=new THREE.Group();
    careerCargo.add(rig.g);
    decorateMissionPassenger(careerCargo,rig.g,route.passenger);
    scene.add(careerCargo);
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
    toast(route.onPickup ?? (route.kind==='taxi' ? 'PASSENGER ON BOARD' : 'PARTS LOADED'));
  } else {
    const rewarded=claimMissionAdapter(route.missionType,route.id);
    if (rewarded){
      wardrobe.credits += route.pay;
      wardrobe.career[route.kind==='taxi' ? 'fares' : 'deliveries']++;
    }
    if (route.contact && !wardrobe.career.locals.includes(route.id)) wardrobe.career.locals.push(route.id);
    wardrobe.career.job=null; clearCareerCargo();
    toast((route.onComplete ?? 'JOB COMPLETE')+(rewarded ? ` · +£${route.pay}` : ''));
    completeMissionAdapter(route.missionType,route.id);
    saveWardrobe();
  }
}
function cancelCareerJob(){
  const route=currentCareerRoute();
  wardrobe.career.job=null; clearCareerCargo();
  cancelMissionAdapter(route?.missionType,route?.id); saveWardrobe(); toast('JOB CANCELLED');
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
    action:pickup ? (route.pickupButton ?? (taxi?'Pick up passenger':'Load parts')) : (route.dropButton ?? (taxi?'Drop off passenger':'Deliver parts')),
    enabled:stationaryAt(target,4.5)};
}

function showMyGarage(showroom=false){
  const inside=showroom===true && venueInside?.id==='workshop';
  if ((inShop && !inside) || !careerModal(inside?'Vehicle showroom':'My Garage','cars')) return;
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
      },inside || jobBlocksSwap(false));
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
  if (!inside) careerButton(careerContent,'Free Drive',()=>{ closeCareerPanel(); openGarage(); });
}
function atCareerShop(){ return venueInside?.id==='workshop' || distanceTo(careerFocus(),RECOVERY_BAY)<12; }
function repaintPersonalVehicle(entity,variant){
  const type=entity.idx>>2;
  entity.idx=type*4+variant; curIdx=entity.idx;
  entity.mesh.material=vehicleMats(type,variant);
  labelCar(); markSel();
}
function jobBlocksSwap(show=true){
  const blocked=!!(winch || (wardrobe.recovery.phase && active===recoveryTruck && active) || (active && active===currentDeliveryVehicle()) || wardrobe.career.job || eventJob() || trial);
  if (blocked && show) toast('FINISH OR CANCEL THE JOB FIRST');
  return blocked;
}
// Use the same road segments that paint the map and feed traffic.
const navNodes=[], navEdges=[];
{
  const split=roadEdges.flatMap(road=>road.x0===depotRoad.x1 && road.x1===road.x0 && road.z0<0 && road.z1>0
    ? [{...road,z1:0},{...road,z0:0}] : [road]);
  const ids=new Map();
  function node(x,z){
    const key=`${x},${z}`;
    if(!ids.has(key)){ids.set(key,navNodes.length);navNodes.push({x,z});}
    return ids.get(key);
  }
  for(const road of [...split,depotRoad]){
    const a=node(road.x0,road.z0),b=node(road.x1,road.z1);
    navEdges.push({a,b,length:distanceTo(navNodes[a],navNodes[b])});
  }
}
function roadSnap(point){
  let best=null;
  for(const edge of navEdges){
    const a=navNodes[edge.a], b=navNodes[edge.b], dx=b.x-a.x,dz=b.z-a.z;
    const t=THREE.MathUtils.clamp(((point.x-a.x)*dx+(point.z-a.z)*dz)/(edge.length**2),0,1);
    const snap={x:a.x+t*dx,z:a.z+t*dz}, gap=distanceTo(point,snap);
    if(!best || gap<best.gap) best={edge,snap,gap,t};
  }
  return best;
}
function roadRoute(point,target){
  if(distanceTo(point,target)<9) return [target];
  const from=roadSnap(point), to=roadSnap(target);
  if(from.edge===to.edge) return [from.snap,to.snap,target];
  const cost=navNodes.map(()=>Infinity), prev=navNodes.map(()=>-1), done = new Set();
  cost[from.edge.a]=from.edge.length*from.t;
  cost[from.edge.b]=from.edge.length*(1-from.t);
  while(done.size<navNodes.length){
    let next=-1;
    for(let j=0;j<cost.length;j++) if(!done.has(j) && (next<0 || cost[j]<cost[next])) next=j;
    done.add(next);
    for(const e of navEdges){
      const other=e.a===next?e.b:e.b===next?e.a:-1;
      if(other>=0 && cost[next]+e.length<cost[other]){
        cost[other]=cost[next]+e.length;prev[other]=next;
      }
    }
  }
  const {a,b,length}=to.edge;
  let n=cost[a]+length*to.t<cost[b]+length*(1-to.t)?a:b;
  const path=[];
  while(n>=0){path.unshift(navNodes[n]);n=prev[n];}
  return [from.snap,...path,to.snap,target];
}
function turnStep(point,target){
  return roadRoute(point,target).find(p=>distanceTo(point,p)>6) ?? target;
}
let journalObjective=null;
function toggleJournal(){
  if(careerView==='journal'){ closeCareerPanel(); return; }
  if(!careerModal('Tipton Journal','journal')) return;
  if(journalObjective){
    const {title,detail,target}=journalObjective;
    const row=careerRow(title,detail);
    if(target && !inShop) careerButton(row,'Show objective on map',()=>toggleCareerMap(target));
  } else {
    const chapter=chapterStep();
    const next={recovery:'Start at Fleet Depot. Take a recovery call from Mags.',
      delivery:'Take the workshop parts run from Dispatch.',taxi:'Take your first taxi fare from Dispatch.',
      complete:'Visit a contact for work, or pick a repeatable job from Dispatch.'};
    const row=careerRow('Nothing active',next[chapter]);
    if(!inShop) careerButton(row,'Open dispatch',showCareerDispatch);
  }
  const story=missionById.get('crossing-the-canal');
  if(story && missionAvailable(story)){
    const row=careerRow(story.title,story.offer.hint);
    if(!inShop) careerButton(row,'Find Kit on the map',()=>toggleCareerMap(missionContactPoint(story.offer.at)));
  }
  for(const mission of MISSION_CONTENT){
    if(!mission.offer.requires || !missionAvailable(mission)) continue;
    const row=careerRow(`New work · ${mission.title}`,mission.offer.text);
    const point=missionContactPoint(mission.offer.at);
    if(!inShop && point) careerButton(row,'Find the contact',()=>toggleCareerMap(point));
  }
  for(const [id,choices] of Object.entries(missionProgress().completed)){
    const mission=missionById.get(id);
    if(!mission) continue;
    const outcomes=Object.entries(choices).map(([step,choice])=>
      mission.steps[step]?.options?.find(o=>o.id===choice)?.button).filter(Boolean);
    careerRow(`Completed · ${mission.title}`,outcomes.length ? outcomes.join(' · ') : 'Finished');
  }
}
let careerWaypoint=null;

// Extension hooks for district activities.
function appendExtraDispatch(){ appendStreetDispatch(); addTrialsToDispatch(); }
function handleExtraJob(){ return handleMissionAction() || handleCrewJob() || finishEventJob() || handleTrial(); }
function extraJobActive(){ return missionBetweenJobs() || crewContractActive() || !!eventJob() || !!trial; }
function extraJobInfo(){ return missionWorldInfo() ?? crewJobInfo() ?? eventJobInfo() ?? currentTrialInfo(); }
function cancelExtraJob(){ if(!cancelMissionWorld() && !cancelCrewContract() && !cancelEventJob()) trial=null; }
function mapExtraPlaces(mark){
  if(streetEvent) mark(streetEvent.event,'Incident','job');
  for(const venue of VENUES)
    if(venue.house) mark(venueDoor(venue),venue.name,isSafehouse(venue)?'home':'shop');
  if(Lo.marketClothes) mark(clothingDoor(Lo.marketClothes),'Crown Threads','shop');
  addCrewMapPins(mark);
}
