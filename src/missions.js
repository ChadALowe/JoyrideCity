function loadMissionState(saved,legacy,job,recovery){
  function cleanChoices(mission,choices){
    return Object.fromEntries(Object.entries(mission.steps)
      .filter(([id,s])=>s.type==='choice' && s.options.some(o=>o.id===choices?.[id]))
      .map(([id])=>[id,choices[id]]));
  }
  const completed={};
  for(const mission of MISSION_CONTENT){
    if (!mission.repeatable && Object.hasOwn(saved?.completed ?? {},mission.id))
      completed[mission.id]=cleanChoices(mission,saved.completed[mission.id]);
  }
  let incoming=saved?.active;
  // Older installs stored this chapter separately and used the same ride and recovery IDs.
  if(!saved){
    const old=legacy?.afterHours;
    const oldChoice=['recovery','fare'].includes(old?.choice) ? {choice:old.choice} : {};
    if(old?.stage==='done' && oldChoice.choice) completed['after-hours']=oldChoice;
    if(old?.stage==='debrief' && oldChoice.choice) incoming={id:'after-hours',step:'debrief',choices:oldChoice};
    else if(old?.stage==='choice') incoming={id:'after-hours',step:'choice',choices:{}};
    else if(recovery?.event==='after-hours') incoming={id:'after-hours',step:'recovery',choices:{choice:'recovery'}};
    else {
      const route=missionRoutes.find(r=>r.id===job?.id);
      if(route) incoming={id:route.mission,step:route.step,choices:route.step==='fare'?{choice:'fare'}:{}};
    }
  }
  const mission=missionById.get(incoming?.id);
  const step=Object.hasOwn(mission?.steps??{},incoming?.step) ? mission.steps[incoming.step] : null;
  const matchesAdapter=step && (['ride','haul'].includes(step.type) ? job?.id===step.route :
    step.type==='recover' ? recovery?.phase && recovery.event===step.call : !job && !recovery?.phase);
  const active=matchesAdapter && !Object.hasOwn(completed,mission.id) ?
    {id:mission.id,step:incoming.step,choices:cleanChoices(mission,incoming.choices),
      paid:Array.isArray(incoming.paid)?[...new Set(incoming.paid.filter(id=>Object.hasOwn(mission.steps,id)))]:[]} : null;
  return {active,completed};
}
function missionProgress(){ return wardrobe.career.missions; }
function currentMission(){
  const run=missionProgress().active;
  if(!run) return null;
  const mission=missionById.get(run.id);
  return {run,mission,step:mission.steps[run.step]};
}
function missionBetweenJobs(){ return ['choice','talk','drive'].includes(currentMission()?.step.type); }
function missionKeepsEvening(){ return currentMission()?.mission.time==='evening'; }
function missionCompleted(id){ return Object.hasOwn(missionProgress().completed,id); }
function missionOfferText(offer){
  const intro=offer.introduction;
  return intro?.lines[missionProgress().completed[intro.mission]?.[intro.choice]] ?? offer.text;
}
function missionAvailable(mission){
  if(missionProgress().active || Object.hasOwn(missionProgress().completed,mission.id)) return false;
  const requires=mission.offer.requires;
  if(requires && (!missionCompleted(requires.mission) || requires.choice && missionProgress().completed[requires.mission][requires.choice]!==requires.option)) return false;
  const chapter=chapterStep();
  return chapter==='complete' || mission.offer.after===chapter || !mission.offer.after;
}
function missionVenue(id){ return VENUES.find(v=>v.id===id && v.house); }
function missionContactPoint(id){
  const place=missionVenue(id);
  return place ? venueDoor(place) : findCrew(id);
}
function missionOfferBlocked(){ return !!wardrobe.recovery.phase || !!wardrobe.career.job || extraJobActive(); }

function addMissionDispatch(){
  for(const mission of MISSION_CONTENT){
    if(!missionAvailable(mission)) continue;
    const offer=mission.offer;
    if(offer.at==='dispatch'){
      const step=mission.steps[mission.start];
      const detail=missionOfferText(offer) ?? (step.type==='ride' ? `${streetAt(...mission.locations[step.drop])} · £${step.pay??0}` : '');
      careerButton(careerRow(mission.title,detail),offer.button,()=>startMission(mission),missionOfferBlocked());
    } else {
      const point=missionContactPoint(offer.at);
      if(point && offer.hint) careerButton(careerRow(mission.title,offer.hint),'Show on map',()=>{
        closeCareerPanel();toggleCareerMap(point);
      });
    }
  }
}
function missionDialogue(step,choices){
  return step.dialogue?.lines[choices[step.dialogue.choice]] ?? step.text;
}
function addMissionsAtContact(contact){
  for(const mission of MISSION_CONTENT){
    const offer=mission.offer;
    if(offer.at===contact.id && missionAvailable(mission)){
      careerButton(careerRow(mission.title,missionOfferText(offer)),offer.button,()=>startMission(mission),missionOfferBlocked());
    }
  }
  const ctx=currentMission();
  if(ctx?.step.type==='choice')
    careerButton(careerRow(ctx.step.title,ctx.step.text),ctx.step.button,handleMissionAction);
  if(ctx?.step.type==='talk' && ctx.step.at===contact.id){
    const {run,step}=ctx;
    careerButton(careerRow(step.speaker,missionDialogue(step,run.choices)),step.button,()=>{
      if(currentMission()?.run!==run || currentMission()?.step!==step) return;
      closeCareerPanel(); advanceMission(ctx);
    });
  }
  for(const [id,choices] of Object.entries(missionProgress().completed)){
    const mission=missionById.get(id);
    for(const step of Object.values(mission.steps)){
      if(step.type==='talk' && step.at===contact.id && !step.next)
        careerRow(step.speaker,missionDialogue(step,choices));
    }
  }
}

function addMissionsAtVenue(venue){ addMissionsAtContact(venue); }
let missionDeliveryVehicle=null;
function currentDeliveryVehicle(){
  return currentMission()?.step.type==='drive' && currentMission().step.vehicle ? missionDeliveryVehicle : null;
}
function restoreMissionVehicle(){
  const step=currentMission()?.step;
  if (step?.type!=='drive' || !step.vehicle) return false;
  // Leave the collection bay open and avoid any cars the player parked in the yard.
  const pads=[-7,-13,-19,-24].map(n=>({x:RECOVERY_BAY.x,z:RECOVERY_BAY.z+n,hd:Math.PI/2}));
  const point=pads.find(p=>vehicles.every(e=>e===missionDeliveryVehicle || distanceTo(vehPos(e),p)>4.5)) ?? pads.at(-1);
  if (missionDeliveryVehicle && vehicles.includes(missionDeliveryVehicle) && missionDeliveryVehicle.spec.id===step.vehicle){
    if(onFoot) phys.world.removeBody(walker.body);
    active=missionDeliveryVehicle;player=active.car;curIdx=active.idx;
    resetCar(player,point.x,point.z,point.hd);
    setMode(false);labelCar();markSel();
  } else {
    careerSpawnLoaner({truck:step.vehicle},point);
    missionDeliveryVehicle=active;
  }
  return true;
}
function startMission(mission){
  if(!missionAvailable(mission) || missionOfferBlocked()) return;
  const run={id:mission.id,step:mission.start,choices:{},paid:[]};
  missionProgress().active=run;
  closeCareerPanel();
  activateMissionStep(currentMission());
  saveWardrobe();
  if(currentMission()?.step.type==='choice') handleMissionAction();
}
function missionCabPark(mission,step){
  const offer=step.spawn==='offer';
  const door=offer ? venueDoor(missionVenue(mission.offer.at)) : stopAt(mission.locations[step.pickup]);
  const snap=roadSnap(door);
  const horizontal=navNodes[snap.edge.a].z===navNodes[snap.edge.b].z;
  const side=horizontal ? Math.sign(door.z-snap.snap.z)||1 : Math.sign(door.x-snap.snap.x)||1;
  const base=offer ? {
    x:horizontal?door.x:snap.snap.x+3.7*side,
    z:horizontal?snap.snap.z+3.7*side:door.z,
  } : door;
  const hd=horizontal ? Math.PI/2 : 0;
  const pads=[0,-5,5,-10,10].map(n=>({x:base.x+(horizontal?n:0),z:base.z+(horizontal?0:n),hd}));
  return pads.find(p=>vehicles.every(e=>distanceTo(vehPos(e),p)>4.5)) ??
    {x:base.x+(horizontal?0:4.7),z:base.z+(horizontal?-4.7:0),hd};
}
function activateMissionStep({mission,step}){
  if(['ride','haul'].includes(step.type)){
    const route=missionRoutes.find(r=>r.id===step.route);
    if(step.spawn==='depot'){
      wardrobe.career.job={id:route.id,stage:'collect',checkpoint:null};
    } else {
      const checkpoint=missionCabPark(mission,step);
      if(inShop) leaveClothingShop();
      wardrobe.career.job={id:route.id,stage:'pickup',checkpoint};
      careerSpawnLoaner(route,checkpoint);
      updateCareerCargo(route,wardrobe.career.job);
    }
  } else if(step.type==='recover'){
    if(inShop) leaveClothingShop();
    Object.assign(wardrobe.recovery,{event:step.call,phase:'garage',checkpoint:null});
  } else if(step.type==='drive'){
    if(inShop) leaveClothingShop();
    if(step.vehicle) restoreMissionVehicle();
  }
}

function finishMission({mission,run}){
  const data=missionProgress();
  if(!mission.repeatable) data.completed[mission.id]={...run.choices};
  data.active=null;
  if(!mission.repeatable) toast(`${mission.title.toUpperCase()} COMPLETE`);
}
function advanceMission(ctx,next=ctx.step.next){
  const {run,step}=ctx;
  if((step.type==='drive' || step.type==='talk') && claimMissionStep(ctx)) wardrobe.credits+=step.pay??0;
  if(next){
    run.step=next;
    activateMissionStep(currentMission());
  } else finishMission(ctx);
  saveWardrobe();
  if(currentMission()?.step.type==='choice') handleMissionAction();
}
function claimMissionStep({run}){
  if(run.paid.includes(run.step)) return false;
  run.paid.push(run.step);
  return true;
}
function claimMissionAdapter(type,id){
  const ctx=currentMission();
  if(!ctx || ctx.step.type!==type || (ctx.step.route ?? ctx.step.call)!==id) return true;
  return claimMissionStep(ctx);
}
function completeMissionAdapter(type,id){
  const ctx=currentMission();
  if(!ctx || ctx.step.type!==type || (ctx.step.route ?? ctx.step.call)!==id) return;
  advanceMission(ctx);
}
function cancelMissionAdapter(type,id){
  const ctx=currentMission();
  if(!ctx || ctx.step.type!==type || (ctx.step.route ?? ctx.step.call)!==id) return;
  if(ctx.step.cancel){
    ctx.run.step=ctx.step.cancel;
    delete ctx.run.choices[ctx.step.cancel];
    activateMissionStep(currentMission());
  } else missionProgress().active=null;
}
function missionCanCancelWorld(){ return currentMission()?.step.type==='drive'; }
function cancelMissionWorld(){
  const ctx=currentMission();
  if(ctx?.step.type!=='drive') return false;
  if(ctx.step.cancel){
    ctx.run.step=ctx.step.cancel;
    delete ctx.run.choices[ctx.step.cancel];
    activateMissionStep(currentMission());
  } else missionProgress().active=null;
  saveWardrobe(); toast('MISSION CANCELLED');
  return true;
}
function missionWorldInfo(){
  const ctx=currentMission();
  if(!ctx) return null;
  const {step,mission}=ctx;
  if(step.type==='choice') return {title:step.title,detail:step.text,action:step.button,enabled:true};
  if(step.type==='talk') return {target:missionContactPoint(step.at),title:step.title,detail:step.text};
  if(step.type==='drive'){
    if(step.vehicle && active!==missionDeliveryVehicle)
      return {target:missionDeliveryVehicle ? vehPos(missionDeliveryVehicle) : RECOVERY_BAY,
        title:'Return to the delivery car',detail:step.text};
    const target=stopAt(mission.locations[step.at]);
    return {target,title:step.title,detail:step.text,action:step.button,enabled:stationaryAt(target,5)};
  }
  return null;
}
function handleMissionAction(){
  const ctx=currentMission();
  if(!ctx || !missionBetweenJobs()) return false;
  if(ctx.step.type==='drive'){
    if(missionWorldInfo().enabled) advanceMission(ctx);
  } else if(ctx.step.type==='choice' && careerModal(ctx.step.title,'story')){
    for(const option of ctx.step.options){
      careerButton(careerRow(option.title,option.text),option.button,()=>{
        if(currentMission()?.step!==ctx.step || currentMission()?.run!==ctx.run) return;
        ctx.run.choices[ctx.run.step]=option.id;
        closeCareerPanel(); advanceMission(ctx,option.next);
      });
    }
  }
  return true;
}

function decorateMissionPassenger(group,rig,look){
  if(!look) return;
  const {x,z}=rig.position;
  if(look.vehicle) rig.position.x+=1.25;
  rig.rotation.y=-Math.PI/2;
  if(look.prop==='guitar'){
    const guitar=wardrobePart(rig,0x352e37,-.38,.47,.02,.23,.64,.105);
    guitar.rotation.z=-.14;
  }
  if(look.vehicle){
    const idx=fleetIndex(look.vehicle,look.variant??0), car=staticVehicle(idx>>2,idx&3);
    car.position.set(x,hgt(x,z),z);
    group.add(car);
  }
}
