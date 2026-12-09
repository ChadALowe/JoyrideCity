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
const jobAction = document.getElementById('jobAction');
const cancelJob = document.getElementById('cancelJob');
const jobDirection = document.getElementById('jobDirection');
const repairBtn = document.getElementById('repairBtn');
const recoveryCash = document.getElementById('recoveryCash');
const towIndex = FLEET.findIndex(spec => spec.id==='tow')*4;
let dispatchOpen = false;
let stranded = null, recoveryTruck = null, recoveryLoad = null, winch = null;

const waypoint = new THREE.Group();
const markerMat = new THREE.MeshBasicMaterial({color:0xffc96b, depthWrite:false, transparent:true, opacity:.87});
const waypointRing = new THREE.Mesh(new THREE.RingGeometry(2.55,2.72,24).rotateX(-Math.PI/2),markerMat);
waypoint.add(waypointRing);
const waypointArrow = new THREE.Mesh(new THREE.ConeGeometry(.38,.7,4).rotateX(Math.PI),markerMat);
waypoint.add(waypointArrow);
scene.add(waypoint);
waypoint.visible = false;

function restoreRecovery(saved){
  const completed = Number.isSafeInteger(saved?.completed) && saved.completed>=0 ? saved.completed : 0;
  const phase = ['garage','pickup','loaded'].includes(saved?.phase) ? saved.phase : null;
  const stop = saved?.checkpoint;
  const checkpoint = phase==='loaded' && stop && [stop.x,stop.z,stop.hd].every(Number.isFinite) &&
    Math.abs(stop.x)<HALF-1 && Math.abs(stop.z)<HALF-1 ? {x:stop.x,z:stop.z,hd:stop.hd} : null;
  return {completed, phase, checkpoint};
}

function recoveryCall(){
  return RECOVERY_CALLS[wardrobe.recovery.completed % RECOVERY_CALLS.length];
}
function recoveryVehicleIndex(call){
  return FLEET.findIndex(spec=>spec.id===call.car)*4+call.variant;
}
function setRecoveryPhase(phase,checkpoint=null){
  wardrobe.recovery.phase = phase;
  wardrobe.recovery.checkpoint = checkpoint;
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

function mountRecoveryLoad(load){
  recoveryLoad = load;
  recoveryTruck.group.add(load);
  load.position.set(0,1.18-recoveryTruck.car.G,-1.19);
  load.rotation.set(0,0,0);
}

function clearRecoveryTarget(){
  if (stranded && vehicles.includes(stranded)) destroyEntity(stranded);
  stranded = null;
}
function clearRecoveryLoad(){
  if (winch) scene.remove(winch.model);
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
  mountRecoveryLoad(staticVehicle(idx>>2,idx&3));
}

function recoveryAction(){
  if (!ready || inShop || garageVisible()) return;
  const {phase} = wardrobe.recovery;
  const call = recoveryCall();
  const focus = onFoot ? walker.body.position : active.car.chassis.position;
  if (!phase && dispatchOpen){
    setRecoveryPhase('garage');
    toast('RECOVERY CALL ACCEPTED');
  } else if (phase==='garage' && distanceTo(focus,RECOVERY_BAY)<=9 &&
             (onFoot || stationaryAt(RECOVERY_BAY,9))){
    collectRecoveryTruck();
    reserveStrandedCar(call);
    setRecoveryPhase('pickup');
    toast('RECOVERY TRUCK READY');
  } else if (phase==='pickup' && !winch && active===recoveryTruck && stationaryAt(call,9.3)){
    const pos = player.chassis.position, heading = vehYaw(recoveryTruck);
    const forward = (call.x-pos.x)*Math.sin(heading)+(call.z-pos.z)*Math.cos(heading);
    const rearGap = distanceTo(call,{x:pos.x-3.2*Math.sin(heading),z:pos.z-3.2*Math.cos(heading)});
    if (forward > -.5 || rearGap > 6.3){ toast('BACK THE TRUCK TOWARD THE CAR'); return; }
    winch = {model:stranded.group, start:stranded.group.position.clone(), heading:stranded.hd, elapsed:0};
    scene.add(winch.model);
    phys.world.removeBody(stranded.body);
    vehicles.splice(vehicles.indexOf(stranded),1);
    stranded = null;
  } else if (phase==='loaded' && active===recoveryTruck && stationaryAt(RECOVERY_BAY,6.5)){
    clearRecoveryLoad();
    wardrobe.credits += call.pay;
    wardrobe.recovery = {completed:wardrobe.recovery.completed+1,phase:null};
    saveWardrobe();
    dispatchOpen = true;
    toast(`RECOVERED · +£${call.pay}`);
  }
}

function updateWinch(dt){
  if (!winch) return;
  winch.elapsed += dt;
  const t = Math.min(1,winch.elapsed/1.5);
  const destination = recoveryTruck.group.localToWorld(new THREE.Vector3(0,1.18-recoveryTruck.car.G,-1.19));
  winch.model.position.copy(winch.start).lerp(destination,t*t*(3-2*t));
  const hd = vehYaw(recoveryTruck), delta = hd-winch.heading;
  winch.model.rotation.y = winch.heading+Math.atan2(Math.sin(delta),Math.cos(delta))*t;
  if (t>=1){
    mountRecoveryLoad(winch.model);
    winch = null;
    const {x,z} = recoveryTruck.car.chassis.position;
    setRecoveryPhase('loaded',{x,z,hd:vehYaw(recoveryTruck)});
    toast('LOADED · RETURN TO THE GARAGE');
  }
}

function cancelRecovery(){
  if (!wardrobe.recovery.phase || winch) return;
  clearRecoveryTarget();
  clearRecoveryLoad();
  setRecoveryPhase(null);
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
function toggleDispatch(){
  if (!ready || inShop || garageVisible()) return;
  dispatchOpen = !dispatchOpen;
}
dispatchBtn.addEventListener('click',toggleDispatch);
jobAction.addEventListener('click',recoveryAction);
cancelJob.addEventListener('click',cancelRecovery);
repairBtn.addEventListener('click',repairAtRecovery);

const hudText = (element,text) => { if (element.textContent!==text) element.textContent=text; };
function updateRecoveryHud(focus,now){
  const {phase,completed} = wardrobe.recovery;
  const call = recoveryCall();
  const carrying = phase==='loaded';
  const usingTruck = active===recoveryTruck && !!active;
  const nearService = distanceTo(focus,RECOVERY_BAY)<=9;
  const repairAvailable = !winch && stationaryAt(RECOVERY_BAY,6.5) && active.damage>.001;
  service.hidden = inShop || garageVisible();
  jobCard.hidden = !dispatchOpen && !phase;
  dispatchBtn.hidden = !!phase;
  dispatchBtn.setAttribute('aria-expanded',String(!jobCard.hidden));
  cancelJob.hidden = !phase || !!winch;
  hudText(recoveryCash,`£${wardrobe.credits}`);
  repairBtn.hidden = !repairAvailable;
  repairBtn.disabled = wardrobe.credits<REPAIR_PRICE;
  hudText(repairBtn,repairBtn.disabled ? `Repair needs £${REPAIR_PRICE}` : `Repair · £${REPAIR_PRICE}`);
  let target, title, detail, action, enabled = false;
  if (!phase){
    title = completed ? 'Next recovery call' : 'Tipton Recovery';
    detail = `${streetAt(call.x,call.z)} · £${call.pay}`;
    action = 'Accept call'; enabled = true;
  } else if (phase==='garage'){
    target = RECOVERY_BAY;
    title = 'Collect your truck';
    detail = 'Head to the recovery bay at Fleet Depot.';
    action = 'Collect truck'; enabled = nearService && (onFoot || stationaryAt(target,9));
  } else if (winch){
    title = 'Winching car onto the bed';
    detail = 'Wait for the car to be secured.';
    action = 'Winching…';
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
    detail = `${streetAt(call.x,call.z)} · Back up near the car and stop.`;
    action = 'Winch car'; enabled = stationaryAt(target,9.3);
  }
  hudText(jobTitle,title);
  hudText(jobDetail,detail);
  jobAction.hidden = !action;
  jobAction.disabled = !enabled;
  if (action) hudText(jobAction,action);
  jobDirection.hidden = !target;
  waypoint.visible = !!target && !inShop;
  if (!target) return;
  const dx = target.x-focus.x, dz = target.z-focus.z;
  const distance = Math.hypot(dx,dz);
  const direction = Math.atan2(dx*cR.x+dz*cR.z,dx*cU.x+dz*cU.z);
  jobDirection.firstElementChild.style.transform = `rotate(${direction}rad)`;
  hudText(jobDirection.lastElementChild,`${Math.round(distance)} m`);
  waypoint.position.set(target.x,hgt(target.x,target.z)+.025,target.z);
  waypointArrow.position.y = (target===RECOVERY_BAY ? 1.2 : 2.35)+Math.sin(now/240)*.18;
  waypointArrow.rotation.y = now/500;
}
