function loadAfterHours(saved){
  const stages=['ready','ride','choice','recovery','fare','debrief','done'];
  const stage=stages.includes(saved?.stage) ? saved.stage : 'ready';
  const choice=['recovery','fare'].includes(saved?.choice) ? saved.choice : null;
  if (['debrief','done'].includes(stage) && !choice) return {stage:'ready',choice:null};
  return {stage,choice};
}

const afterHoursCall = {x:54.7,z:-56,heading:0,car:'hatch',variant:2,pay:95};
function afterHoursRunning(){ return !['ready','done'].includes(wardrobe.career.afterHours.stage); }
function afterHoursBetweenJobs(){ return ['choice','debrief'].includes(wardrobe.career.afterHours.stage); }
function afterHoursRoute(kind){ return CAREER_ROUTES.find(route=>route.story===kind); }
function afterHoursCafe(){ return VENUES.find(venue=>venue.id==='cafe'); }

function addAfterHoursToDispatch(){
  if(chapterStep()!=='complete' || wardrobe.career.afterHours.stage!=='ready') return;
  const cafe=afterHoursCafe();
  if(!cafe?.house) return;
  careerButton(careerRow('After Hours','Jo has an evening favour. Find her at Canal Cup.'),'Show on map',()=>{
    closeCareerPanel();
    toggleCareerMap(venueDoor(cafe));
  });
}
function decorateAfterHoursPickup(group,nina){
  const {x,z}=nina.position;
  nina.position.x+=1.25;
  nina.rotation.y=-Math.PI/2;
  const guitar=wardrobePart(nina,0x352e37,-.38,.47,.02,.23,.64,.105);
  guitar.rotation.z=-.14;
  const idx=recoveryVehicleIndex(afterHoursCall);
  const hatch=staticVehicle(idx>>2,idx&3);
  hatch.position.set(x,hgt(x,z),z);
  hatch.rotation.y=afterHoursCall.heading;
  group.add(hatch);
}
function startAfterHours(){
  if (chapterStep()!=='complete' || afterHoursRunning() || wardrobe.career.job || wardrobe.recovery.phase || extraJobActive()) return;
  const door=venueDoor(venueInside);
  const z=ZS.at(-1)-3.7;
  const pads=[0,5,-5,10,-10].map(dx=>({x:door.x+dx,z,hd:Math.PI/2}));
  const park=pads.find(p=>vehicles.every(e=>distanceTo(vehPos(e),p)>4.5)) ?? pads[0];
  closeCareerPanel();
  leaveClothingShop();
  dayClock=20.4/24;
  startAfterHoursRide('ride',park);
  toast('AFTER HOURS · FIND NINA');
}
function startAfterHoursRide(kind,point){
  const route=afterHoursRoute(kind);
  wardrobe.career.afterHours.stage=kind;
  const checkpoint={x:point.x,z:point.z,hd:point.hd};
  wardrobe.career.job={id:route.id,stage:'pickup',checkpoint};
  careerSpawnLoaner(route,checkpoint);
  updateCareerCargo(route,wardrobe.career.job);
  saveWardrobe();
}
function afterHoursJobComplete(route){
  if (route.story==='ride') wardrobe.career.afterHours.stage='choice';
  else if (route.story==='fare') wardrobe.career.afterHours.stage='debrief';
}
function afterHoursJobCancelled(route){
  if(route?.story==='ride') wardrobe.career.afterHours={stage:'ready',choice:null};
  if(route?.story==='fare') wardrobe.career.afterHours={stage:'choice',choice:null};
}
function afterHoursRecoveryComplete(){
  wardrobe.career.afterHours.stage='debrief';
}
function afterHoursRecoveryCancelled(){
  wardrobe.career.afterHours={stage:'choice',choice:null};
}
function afterHoursJobInfo(){
  const {stage}=wardrobe.career.afterHours;
  if(stage==='choice') return {title:'After Hours · Your call',detail:'Mags needs a recovery. Jo has a better-paying fare.',action:'Choose the next job',enabled:true};
  if(stage==='debrief') return {target:venueDoor(afterHoursCafe()),title:'After Hours · Back to Jo',detail:'Park outside Canal Cup and speak to Jo at the counter.'};
  return null;
}
function handleAfterHours(){
  if(wardrobe.career.afterHours.stage!=='choice') return afterHoursBetweenJobs();
  if(!careerModal('After Hours · Your call','story')) return true;
  careerButton(careerRow('Mags · £95','Nina’s hatchback is still at Castle Hill. Bring it back on the flatbed.'),'Take the recovery',()=>{
    if(wardrobe.career.afterHours.stage!=='choice') return;
    wardrobe.career.afterHours={stage:'recovery',choice:'recovery'};
    wardrobe.recovery.event='after-hours';
    closeCareerPanel();setRecoveryPhase('garage');
  });
  careerButton(careerRow('Jo · £140','A passenger outside the gig needs a lift across town. Mags will send another driver for Nina’s car.'),'Take the fare',()=>{
    if(wardrobe.career.afterHours.stage!=='choice') return;
    const pickup=stopAt(afterHoursRoute('fare').pickup);
    const p=careerFocus();
    const pads=[0,-5,5,-10,10].map(dx=>({x:pickup.x+dx,z:pickup.z,hd:Math.PI/2}));
    const point=pads.find(pad=>distanceTo(p,pad)>4.5 && vehicles.every(e=>distanceTo(vehPos(e),pad)>4.5)) ??
      {x:pickup.x,z:pickup.z-4.7,hd:Math.PI/2};
    wardrobe.career.afterHours.choice='fare';
    closeCareerPanel();startAfterHoursRide('fare',point);
  });
  return true;
}
function addAfterHoursToCafe(){
  const {stage,choice}=wardrobe.career.afterHours;
  if(stage==='ready'){
    const row=careerRow('After Hours','Nina’s hatchback has packed in on Castle Hill. She’s due onstage at the pub. There’s a cab outside if you can give her a lift.');
    careerButton(row,'Give Nina a lift',startAfterHours,!!wardrobe.career.job || !!wardrobe.recovery.phase || extraJobActive());
  } else if(stage==='debrief' || stage==='done'){
    const line=choice==='recovery' ?
      'Nina made her set and wants to thank you for getting her car back. I sent Daz for the fare. He said they tipped him in chips.' :
      'Nina made her set. Mags sent Daz with the flatbed while you were on the fare. Her car’s back at the depot, and she’s coming in for coffee tomorrow.';
    const row=careerRow('Jo · Last orders',line);
    if(stage==='debrief') careerButton(row,'Finish After Hours',()=>{
      wardrobe.career.afterHours.stage='done'; saveWardrobe(); closeCareerPanel(); toast('AFTER HOURS COMPLETE');
    });
  }
}
