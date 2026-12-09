// Each call has a curbside pickup, a compatible car and a flat fee.
const RECOVERY_CALLS = [
  { x:-9,  z:-34.7, heading:Math.PI/2, car:'mini', variant:1, pay:85 },
  { x:45.3,z:-56,   heading:Math.PI,   car:'hatch', variant:2, pay:105 },
  { x:70,  z:28.7,  heading:-Math.PI/2,car:'auditt', variant:0, pay:120 },
  { x:14.7,z:-5,    heading:0,        car:'saloon', variant:2, pay:95 },
];
const REPAIR_PRICE = 25;
const service = document.getElementById('recoveryHud');
const dispatchBtn = document.getElementById('dispatchBtn');
const jobCard = document.getElementById('recoveryJob');
const jobTitle = document.getElementById('jobTitle');
const jobDetail = document.getElementById('jobDetail');
const jobDetailsBtn = document.getElementById('jobDetailsBtn');
const jobDetailsPanel = document.getElementById('jobDetailsPanel');
function setJobDetails(open){
  jobDetailsPanel.hidden = !open;
  jobDetailsBtn.setAttribute('aria-expanded',String(open));
  jobDetailsBtn.textContent = open ? 'Less' : 'Details';
}
jobDetailsBtn.addEventListener('click',()=>setJobDetails(jobDetailsPanel.hidden));
const jobAction = document.getElementById('jobAction');
const cancelJob = document.getElementById('cancelJob');
const jobDirection = document.getElementById('jobDirection');
const repairBtn = document.getElementById('repairBtn');
const recoveryCash = document.getElementById('recoveryCash');
const towIndex = FLEET.findIndex(spec => spec.id==='tow')*4;
let dispatchOpen = false;
let stranded = null, recoveryTruck = null, recoveryLoad = null, winch = null;

const waypoint = new THREE.Group();
// Keep the objective on the ground so it can't cover the car or nearby traffic.
const markerMat = new THREE.MeshBasicMaterial({color:0xffc96b, depthWrite:false, transparent:true, opacity:.74});
const waypointRing = new THREE.Mesh(new THREE.RingGeometry(1.05,1.24,24).rotateX(-Math.PI/2),markerMat);
waypoint.add(waypointRing);
scene.add(waypoint);
waypoint.visible = false;

function restoreRecovery(saved){
  const completed = Number.isSafeInteger(saved?.completed) && saved.completed>=0 ? saved.completed : 0;
  const phase = ['garage','pickup','loaded'].includes(saved?.phase) ? saved.phase : null;
  const stop = saved?.checkpoint;
  const checkpoint = phase==='loaded' && stop && [stop.x,stop.z,stop.hd].every(Number.isFinite) &&
    Math.abs(stop.x)<HALF-1 && Math.abs(stop.z)<HALF-1 ? {x:stop.x,z:stop.z,hd:stop.hd} : null;
  return {completed, phase, checkpoint, event:phase && (saved?.event==='breakdown' || missionRecoveryCalls.has(saved?.event)) ? saved.event : null};
}

function recoveryCall(){
  if (missionRecoveryCalls.has(wardrobe.recovery.event)) return missionRecoveryCalls.get(wardrobe.recovery.event);
  return wardrobe.recovery.event ? streetRecoveryCall() : RECOVERY_CALLS[wardrobe.recovery.completed % RECOVERY_CALLS.length];
}
function recoveryVehicleIndex(call){
  return FLEET.findIndex(spec=>spec.id===call.car)*4+call.variant;
}
function setRecoveryPhase(phase,checkpoint=null){
  wardrobe.recovery.phase = phase;
  wardrobe.recovery.checkpoint = checkpoint;
  if (!phase) wardrobe.recovery.event=null;
  saveWardrobe();
}
function distanceTo(point,target){ return Math.hypot(point.x-target.x,point.z-target.z); }
function stationaryAt(point,radius){
  if (!active?.car) return false;
  const {position,velocity} = active.car.chassis;
  return distanceTo(position,point)<=radius && Math.hypot(velocity.x,velocity.z)<1.2;
}

function putRecoveryTruckAt(bay,hd){
  if (onFoot) phys.world.removeBody(walker.body);
  if (recoveryTruck && vehicles.includes(recoveryTruck)){
    resetCar(recoveryTruck.car,bay.x,bay.z,hd);
  } else recoveryTruck = spawnEntity(towIndex,bay.x,bay.z,hd);
  active = recoveryTruck;
  player = active.car;
  curIdx = active.idx;
  setMode(false);
  labelCar();
  markSel();
  speed = 0;
  camTarget.copy(player.chassis.position);
  look.copy(player.chassis.position);
}

function collectRecoveryTruck(){
  const pickupPads = [-5.5,-10.5,-16].map(z=>({x:RECOVERY_BAY.x,z}));
  // Leave the delivery bay clear, even when the player arrived in a long vehicle.
  const clearance = pad => vehicles.reduce((best,e)=>{
    if (e===recoveryTruck) return best;
    return Math.min(best,distanceTo(vehPos(e),pad)-e.spec.L/2);
  },Infinity);
  const clearPad = pickupPads.find(pad=>clearance(pad)>4);
  const fallback = pickupPads.reduce((best,pad)=>clearance(pad)>clearance(best) ? pad : best);
  putRecoveryTruckAt(clearPad ?? fallback,Math.PI/2);
}

function reserveStrandedCar(call){
  // Preserve the curb lane and remove any randomly parked car in the pickup space.
  for (const e of vehicles.slice()){
    if (e.static && !e.ai && distanceTo(e,call)<4.9) destroyEntity(e);
  }
  stranded = addParked(recoveryVehicleIndex(call),call.x,call.z,call.heading);
  stranded.recoveryTarget = true;
}

const WINCH_LOWER = 1.15, WINCH_ROLL = 2.55, WINCH_STOW = 1.15;
const RAMP_LIFT = .55;
const winchScratch = new THREE.Vector3();
const rampEase = t => { const u = THREE.MathUtils.clamp(t,0,1); return u*u*(3-2*u); };

function positionRecoveryDeck(slide,tilt,lift=0){
  const {spec,deck,car} = recoveryTruck;
  deck.position.y = spec.deck.height-car.G+lift;
  deck.position.z = spec.deck.front - slide*spec.deck.travel;
  deck.rotation.x = -tilt;
}

function mountRecoveryLoad(load,reverse){
  recoveryLoad = load;
  recoveryTruck.deck.add(load);
  load.position.set(0,.012,recoveryTruck.spec.deck.load);
  load.rotation.set(0,reverse ? Math.PI : 0,0);
}

function reverseLoad(call,heading){
  return Math.cos(call.heading-heading)<0;
}

function beginWinch(call){
  const truck = recoveryTruck, hd = vehYaw(truck);
  const pos = truck.car.chassis.position;
  const dx = call.x-pos.x, dz = call.z-pos.z;
  const rearSpace = -(dx*Math.sin(hd)+dz*Math.cos(hd));
  const lateral = Math.abs(dx*Math.cos(hd)-dz*Math.sin(hd));
  const reverse = reverseLoad(call,hd), sign = reverse ? -1 : 1;
  const leadingEnd = Math.max(...stranded.spec.hull.map(([back,front])=>reverse ? -back : front));
  const rampRear = truck.spec.deck.rear-truck.spec.deck.travel;
  if (lateral>1.65 || Math.abs(Math.cos(call.heading-hd))<.76 || rearSpace < -rampRear+leadingEnd+.12){
    toast('LEAVE ROOM AND LINE UP THE REAR OF THE TRUCK'); return;
  }

  const model = stranded.group;
  truck.group.attach(model);
  const start = model.position.clone();
  const {front,height} = truck.spec.deck;
  const pivotY = height-truck.car.G+RAMP_LIFT;
  const rampTip = truck.group.localToWorld(winchScratch.set(0,pivotY,rampRear));
  const drop = rampTip.y-hgt(rampTip.x,rampTip.z)-.035;
  const tilt = Math.asin(THREE.MathUtils.clamp(drop/(front-truck.spec.deck.rear),.12,.43));
  const axles = stranded.spec.axles.map(a=>a.y*sign);
  winch = {
    model, start, reverse, tilt, elapsed:0, previousZ:start.z, previousX:start.x,
    heading:Math.atan2(Math.sin(stranded.hd-hd),Math.cos(stranded.hd-hd)),
    backAxle:Math.min(...axles), frontAxle:Math.max(...axles),
  };
  phys.world.removeBody(stranded.body);
  vehicles.splice(vehicles.indexOf(stranded),1);
  stranded = null;
}

function rampSurfaceAt(truck,x,z){
  const world = truck.group.localToWorld(winchScratch.set(x,0,z));
  world.y = hgt(world.x,world.z);
  const ground = truck.group.worldToLocal(world).y;
  const {deck,spec} = truck;
  const angle = -deck.rotation.x;
  const tip = deck.position.z+(spec.deck.rear-spec.deck.front)*Math.cos(angle);
  return z<tip ? ground : Math.max(ground,deck.position.y+(z-deck.position.z)*Math.tan(angle));
}
function clearRecoveryTarget(){
  if (stranded && vehicles.includes(stranded)) destroyEntity(stranded);
  stranded = null;
}
function clearRecoveryLoad(){
  winch?.model.removeFromParent();
  if (recoveryTruck?.deck) positionRecoveryDeck(0,0);
  winch = null;
  recoveryLoad?.removeFromParent();
  recoveryLoad = null;
}

function restoreRecoveryJob(){
  const phase = wardrobe.recovery.phase;
  if (phase==='pickup'){
    collectRecoveryTruck();
    reserveStrandedCar(recoveryCall());
  }
  if (phase!=='loaded') return;
  const call = recoveryCall();
  const pickupBay = wardrobe.recovery.checkpoint ?? {
    x:call.x+Math.sin(call.heading)*7.5,z:call.z+Math.cos(call.heading)*7.5,hd:call.heading,
  };
  putRecoveryTruckAt(pickupBay,pickupBay.hd);
  const idx = recoveryVehicleIndex(call);
  mountRecoveryLoad(staticVehicle(idx>>2,idx&3),reverseLoad(call,pickupBay.hd));
}

function recoveryAction(){
  if (!ready || inShop || garageVisible()) return;
  const {phase} = wardrobe.recovery;
  const call = recoveryCall();
  const focus = onFoot ? walker.body.position : active.car.chassis.position;
  if (!phase && dispatchOpen && !wardrobe.career.job && !extraJobActive()){
    setRecoveryPhase('garage');
    toast('RECOVERY CALL ACCEPTED');
  } else if (phase==='garage' && distanceTo(focus,RECOVERY_BAY)<=9 &&
             (onFoot || stationaryAt(RECOVERY_BAY,9))){
    collectRecoveryTruck();
    reserveStrandedCar(call);
    setRecoveryPhase('pickup');
    toast('RECOVERY TRUCK READY');
  } else if (phase==='pickup' && !winch && active===recoveryTruck && stationaryAt(call,9.3)){
    beginWinch(call);
  } else if (phase==='loaded' && active===recoveryTruck && stationaryAt(RECOVERY_BAY,6.5)){
    clearRecoveryLoad();
    const event=wardrobe.recovery.event;
    const rewarded=claimMissionAdapter('recover',event);
    if (rewarded) wardrobe.credits+=call.pay;
    wardrobe.recovery = {completed:wardrobe.recovery.completed+Number(rewarded),phase:null};
    completeMissionAdapter('recover',event);
    saveWardrobe();
    dispatchOpen = false;
    toast(rewarded && call.pay ? `RECOVERED · +£${call.pay}` : 'RECOVERED');
  }
}

function updateWinch(dt){
  if (!winch) return;
  const {model,tilt,start,reverse,backAxle,frontAxle} = winch;
  const truck = recoveryTruck;
  const t = winch.elapsed += dt;
  if (t<WINCH_LOWER){
    const lower = rampEase((t-.26)/(WINCH_LOWER-.26));
    positionRecoveryDeck(rampEase(t/.68),tilt*lower,RAMP_LIFT*lower);
    return;
  }
  const rollTime = t-WINCH_LOWER;
  if (rollTime<WINCH_ROLL){
    positionRecoveryDeck(1,tilt,RAMP_LIFT);
    const u = rampEase(rollTime/WINCH_ROLL);
    const x = start.x*(1-rampEase(u*2.6));
    const destZ = truck.deck.position.z+truck.spec.deck.load*Math.cos(tilt);
    const z = THREE.MathUtils.lerp(start.z,destZ,u);
    const back = rampSurfaceAt(truck,x,z+backAxle);
    const front = rampSurfaceAt(truck,x,z+frontAxle);
    const angle = Math.atan2(front-back,frontAxle-backAxle);
    const y = back - backAxle*Math.tan(angle);
    model.position.set(x,y+.01,z);
    const endYaw = reverse ? (winch.heading<0 ? -Math.PI : Math.PI) : 0;
    model.rotation.set(-angle,THREE.MathUtils.lerp(winch.heading,endYaw,rampEase(u*2.6)),0);
    const distance = Math.hypot(z-winch.previousZ,x-winch.previousX);
    for (const {m,R} of model.userData.wheels) m.rotation.x += distance*(reverse ? -1 : 1)/R;
    winch.previousZ = z;
    winch.previousX = x;
    return;
  }

  if (!recoveryLoad) mountRecoveryLoad(model,reverse);
  const stow = rollTime-WINCH_ROLL;
  const lower = 1-rampEase(stow/.82);
  positionRecoveryDeck(1-rampEase((stow-.4)/(WINCH_STOW-.4)),tilt*lower,RAMP_LIFT*lower);
  if (stow>=WINCH_STOW){
    winch = null;
    const {x,z} = truck.car.chassis.position;
    setRecoveryPhase('loaded',{x,z,hd:vehYaw(truck)});
    toast('LOADED · RETURN TO THE GARAGE');
  }
}

function cancelRecovery(){
  if (!wardrobe.recovery.phase || winch) return;
  clearRecoveryTarget();
  clearRecoveryLoad();
  const event=wardrobe.recovery.event;
  Object.assign(wardrobe.recovery,{phase:null,event:null,checkpoint:null});
  cancelMissionAdapter('recover',event);
  saveWardrobe();
  dispatchOpen = false;
  toast('RECOVERY CALL CANCELLED');
}
function repairAtRecovery(){
  if (!ready || winch || inShop || garageVisible() || !stationaryAt(RECOVERY_BAY,6.5) || active.damage<=.001) return;
  if (wardrobe.credits<REPAIR_PRICE) return;
  wardrobe.credits-=REPAIR_PRICE;
  repairEntity(active);
  saveWardrobe();
  toast(`REPAIRED · £${REPAIR_PRICE}`);
}

function garageVisible(){ return gEl.style.display==='flex'; }
dispatchBtn.addEventListener('click',handleJobs);
jobAction.addEventListener('click',handleJobs);
cancelJob.addEventListener('click',()=>{
  if (wardrobe.recovery.phase) cancelRecovery();
  else if (wardrobe.career.job) cancelCareerJob();
  else cancelExtraJob();
});
repairBtn.addEventListener('click',repairAtRecovery);

const hudText = (element,text) => { if (element.textContent!==text) element.textContent=text; };
function updateRecoveryHud(focus){
  const {phase,completed} = wardrobe.recovery;
  const call = recoveryCall();
  const carrying = phase==='loaded';
  const usingTruck = active===recoveryTruck && !!active;
  const nearService = distanceTo(focus,RECOVERY_BAY)<=9;
  const repairAvailable = !winch && stationaryAt(RECOVERY_BAY,6.5) && active.damage>.001;
  const info = !phase && careerJobInfo(focus);
  service.hidden = inShop || garageVisible() || !!careerView;
  jobCard.hidden = !info && !phase;
  if (jobCard.hidden && !jobDetailsPanel.hidden) setJobDetails(false);
  dispatchBtn.hidden = !!phase || !!info;
  dispatchBtn.setAttribute('aria-expanded',String(!jobCard.hidden));
  cancelJob.hidden = (!phase && (!info || (missionBetweenJobs() && !missionCanCancelWorld()))) || !!winch;
  hudText(recoveryCash,`£${wardrobe.credits}`);
  repairBtn.hidden = !repairAvailable;
  repairBtn.disabled = wardrobe.credits<REPAIR_PRICE;
  hudText(repairBtn,repairBtn.disabled ? `Repair needs £${REPAIR_PRICE}` : `Repair · £${REPAIR_PRICE}`);
  let target, title, detail, action, enabled = false;
  if (info){ ({target,title,detail,action,enabled=false} = info); }
  else if (!phase){
    title = completed ? 'Next recovery call' : 'Tipton Recovery';
    detail = `${streetAt(call.x,call.z)} · £${call.pay}`;
    action = 'Accept call'; enabled = true;
  } else if (phase==='garage'){
    target = RECOVERY_BAY;
    title = 'Collect your truck';
    detail = 'Head to the recovery bay at Fleet Depot.';
    action = 'Collect truck'; enabled = nearService && (onFoot || stationaryAt(target,9));
  } else if (winch){
    title = winch.elapsed<WINCH_LOWER ? 'Lowering the flatbed' :
      winch.elapsed<WINCH_LOWER+WINCH_ROLL ? 'Rolling car onto the ramp' : 'Raising the flatbed';
    detail = 'The truck will stay parked until the car is secured.';
  } else if (!usingTruck){
    target = recoveryTruck && vehicles.includes(recoveryTruck) ? vehPos(recoveryTruck) : RECOVERY_BAY;
    title = 'Return to your truck';
    detail = 'Get back in the recovery truck to continue.';
  } else if (carrying){
    target = RECOVERY_BAY;
    title = 'Deliver to Fleet Depot';
    detail = `Stop in the recovery bay · £${call.pay}`;
    action = 'Deliver car'; enabled = stationaryAt(target,6.5);
  } else {
    target = call;
    title = `Recover the ${stranded.spec.name}`;
    detail = `${streetAt(call.x,call.z)} · Line up the rear of the truck with the car and stop.`;
    action = 'Winch car'; enabled = stationaryAt(target,9.3);
  }
  const nearby = target && distanceTo(focus,target)<10;
  const summary = action && nearby && !enabled ? `Stop nearby · ${title}` : title;
  hudText(jobTitle,summary);
  hudText(jobDetail,detail);
  jobAction.hidden = !action || !enabled;
  jobAction.disabled = !enabled;
  if (action) hudText(jobAction,action);
  careerWaypoint = target;
  journalObjective = jobCard.hidden ? null : {title,detail,target};
  jobDirection.hidden = !target;
  waypoint.visible = !!target && !service.hidden;
  if (!target) return;
  const next = turnStep(focus,target);
  const dx = next.x-focus.x, dz = next.z-focus.z;
  const distance = distanceTo(focus,target);
  const direction = Math.atan2(dx*cR.x+dz*cR.z,dx*cU.x+dz*cU.z);
  jobDirection.firstElementChild.style.transform = `rotate(${direction}rad)`;
  hudText(jobDirection.lastElementChild,next===target ? `${Math.round(distance)} m` : `Turn ${Math.round(distanceTo(focus,next))} m`);
  waypoint.position.set(target.x,hgt(target.x,target.z)+.045,target.z);
}
