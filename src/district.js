let venueInside=null, trial=null, dayClock=.375;
const shopHudLabel = document.getElementById('shopHudLabel');
const baseSky = new THREE.Color(0x8fc4e8);
const nightSky = new THREE.Color(0x182739);
const dayFill = new THREE.Color(0xe4edfa), nightFill = new THREE.Color(0xaac3ed);
const dayBounce = new THREE.Color(0x676253), nightBounce = new THREE.Color(0x414b68);
const daySun = new THREE.Color(0xffefdc), eveningSun = new THREE.Color(0xffc390);

function prepareVenueSites(){
  const works=Lo.houses.find(h=>h.kind==='shed' && h.f===3);
  const cafe=Lo.houses.find(h=>h.kind==='house' && h.f===1 && h.z>58 && h.x>15);
  const safehouse=Lo.houses.find(h=>h.kind==='house' && h.f===1 && h.z<-38 && h.z>-50 && h.x<0);
  const sites={workshop:works,cafe,safehouse};
  for(const lot of CITY_LAYOUT.districts.flatMap(d=>d.lots)){
    if(!lot.venue) continue;
    const house={...lot,f:1};
    if(lot.venue==='market-clothes') Lo.marketClothes=house;
    else sites[lot.venue]=house;
  }
  for(const venue of VENUES){
    const house=sites[venue.id];
    if (!house) continue;
    house.venue=venue;
    venue.house=house;
  }
}
function buildVenueSigns(){
  const mags=makeOutfitRig();
  fitOutfit(mags,{jeans:'starter-jeans',tops:'top-olive',shoes:'starter-shoes'});
  mags.g.position.set(CAREER_DESK.x,0,CAREER_DESK.z+.65);mags.g.rotation.y=Math.PI;
  scene.add(mags.g);
  for(const venue of VENUES){
    if(!venue.house) continue;
    const {x,z,hd}=venueDoor(venue);
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(4.5,.78),new THREE.MeshBasicMaterial({map:canvasTex(256,44,ctx=>{
      ctx.fillStyle='#243438';ctx.fillRect(0,0,256,44);ctx.fillStyle='#f6d69b';
      ctx.font='bold 25px monospace';ctx.textAlign='center';ctx.fillText(venue.name.toUpperCase(),128,30);
    })}));
    sign.position.set(x-Math.sin(hd)*1.68,hgt(x,z)+3.55,z-Math.cos(hd)*1.68);sign.rotation.y=hd;scene.add(sign);
  }
}
function venueDoor(venue){
  const h=venue.house, hd=ryOf(h.f), d=h.d/2+1.8;
  return {x:h.x+Math.sin(hd)*d,z:h.z+Math.cos(hd)*d,hd};
}
function nearbyVenue(){
  return VENUES.find(v=>v.house && distanceTo(venueDoor(v),walker.body.position)<2.8);
}
function venueEntry(){ return venueInside ? {x:venueInside.ox,z:venueInside.oz-3.7} : shopEntry; }

function buildVenueInteriors(){
  for(const venue of VENUES){
    const room=new THREE.Group(), cafe=venue.id==='cafe', safehouse=isSafehouse(venue);
    room.position.set(venue.ox,0,venue.oz);
    const box=(x,y,z,w,h,d,color)=>{
      const part=wardrobePart(room,color,x,y,z,w,h,d);
      part.receiveShadow = y <= .02;
      part.castShadow = y > .02;
      return part;
    };
    const fixture=(x,z,w,h,d,color)=>{
      box(x,h/2,z,w,h,d,color);
      const body=new CANNON.Body({mass:0,shape:new CANNON.Box(new CANNON.Vec3(w/2,h/2,d/2))});
      body.position.set(venue.ox+x,h/2,venue.oz+z);phys.world.addBody(body);
    };
    box(0,-.085,0,12,.17,9,cafe||safehouse?0xb28a60:0x697a81);
    for(let n=-5;n<=5;n++) box(n,.006,0,.028,.012,8.8,cafe||safehouse?0x80593a:0x495960);
    fixture(0,4.4,12,3.2,.2,0xd8d0b9);
    fixture(5.9,0,.2,3.2,9,0xd8d0b9);
    fixture(-5.9,0,.2,.3,9,0x344147);
    fixture(0,-4.4,12,.3,.2,0x344147);
    box(0,.46,4.25,11.8,.9,.06,venue.paint);
    if(!safehouse){
      fixture(0,3.3,4.3,1.05,.86,venue.paint);
      box(0,1.12,3.3,4.5,.13,1.02,cafe?0x674530:0x2b3840);
    }
    if(safehouse) furnishSafehouse(box,fixture);
    else if(cafe || venue.kind==='office'){
      for(const x of [-3.75,3.75]){
        for(const z of [-1.7,1.2]){
          fixture(x,z,1.38,.86,.96,0x6e513d);
          for(const side of [-1,1]) box(x,.23,z+.86*side,1.13,.45,.43,0x9e5342);
        }
      }
      box(1,1.32,3.25,.48,.36,.38,0x3d454a);
      for(const x of [-.68,-.43,-.18]) box(x,1.22,3.12,.13,.15,.13,0xe8d7b7);
    } else {
      for(const x of [-4.4,4.4]){
        fixture(x,2.35,1.65,1.2,1.15,0x3b595c);
        for(const y of [.34,.68,1.02]) box(x,y,1.76,1.1,.075,.04,0xb4b7ae);
      }
      for(const [i,x] of [-3.7,3.7].entries()){
        box(x,.012,-.5,2.7,.02,3.9,0x454c4c);
        const idx=fleetIndex(i ? 'auditt' : 'mini',i);
        const car=staticVehicle(idx>>2,idx&3);
        car.position.set(x,.035,-.45);car.rotation.y=i ? -.10 : .10;
        room.add(car);
      }
    }
    if(!safehouse){
      const rig=makeOutfitRig();
      fitOutfit(rig,{jeans:cafe?'denim-black':'starter-jeans',tops:cafe?'top-cream':'top-olive',shoes:'starter-shoes'});
      rig.g.position.set(0,0,3.95);rig.g.rotation.y=Math.PI;room.add(rig.g);
    }
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(4,.7),new THREE.MeshBasicMaterial({map:canvasTex(256,45,ctx=>{
      ctx.fillStyle='#223638';ctx.fillRect(0,0,256,45);
      ctx.fillStyle='#ffdda1';ctx.font='bold 25px monospace';ctx.textAlign='center';ctx.fillText(venue.name.toUpperCase(),128,31);
    })}));
    sign.position.set(0,2.62,4.26);sign.rotation.y=Math.PI;room.add(sign);
    room.traverse(o=>o.layers.set(1));scene.add(room);
  }
}
function enterVenue(venue){
  venueInside=venue; inShop=true;
  document.body.classList.add('shop');setShopLayers(1);
  scene.background=shopBackground;
  shopHudLabel.textContent=venue.name.toUpperCase();updateShopBalance();
  const entry=venueEntry(); walker.body.position.set(entry.x,WR+.04,entry.z);
  walker.body.velocity.setZero();walker.face=0;
  camTarget.copy(walker.body.position);look.copy(walker.body.position);frustTarget=11.8;
}
function venueInteract(){
  const v=venueInside, p=walker.body.position;
  if(distanceTo(p,venueEntry())<2.15){ leaveClothingShop();return; }
  if(distanceTo(p,{x:v.ox,z:v.oz+2})>2.4){ toast('WALK TO THE COUNTER'); return; }
  if(atSafehouse()){ showSafehouse(); return; }
  if(!careerModal(v.name,'venue')) return;
  careerRow(v.contact,v.greeting ?? (v.id==='cafe' ? 'Morning. Fancy a run for the café?' : 'Welcome to Hurst Works. Need a motor or fancy a parts run?'));
  if(v.id==='workshop') careerButton(careerContent,'Vehicle showroom',()=>showMyGarage(true));
  addMissionsAtVenue(v);
  if(chapterStep()!=='complete'){
    careerRow('Finish your first shifts','Mags at Fleet Depot will get you started.');
    return;
  }
  for(const id of LOCAL_JOBS[v.id] ?? []){
    const route=CAREER_ROUTES.find(r=>r.id===id);
    const unlocked=id===LOCAL_JOBS[v.id][0] || wardrobe.career.locals.includes(LOCAL_JOBS[v.id][0]);
    careerButton(careerRow(route.name,unlocked?`£${route.pay}`:'Complete the first local job to unlock.'),
      'Accept job',()=>{
        if(acceptCareerJob(route)) leaveClothingShop();
      },!unlocked || !!wardrobe.career.job || !!wardrobe.recovery.phase || extraJobActive());
  }
}

function addTrialsToDispatch(){
  if(chapterStep()!=='complete') return;
  for(const course of TRIALS){
    if(course.unlock && !missionCompleted(course.unlock)) continue;
    const best=wardrobe.career.best[course.id];
    const summary=Number.isFinite(best)?`Best time · ${best.toFixed(1)}s`:'Drive through each checkpoint in order.';
    careerButton(careerRow(course.name,summary),'Enter time trial',()=>{
      if(wardrobe.recovery.phase || wardrobe.career.job || extraJobActive()) return;
      trial={course,index:0,started:false,time:0};closeCareerPanel();
    });
  }
}
function trialUpdate(focus,dt){
  if(!trial || inShop || careerView) return;
  if(trial.started) trial.time+=dt;
  if(onFoot) return;
  if(!trial.started || distanceTo(focus,stopAt(trial.course.gates[trial.index]))>6) return;
  trial.index++;
  if(trial.index<trial.course.gates.length) return;
  const {id}=trial.course, old=wardrobe.career.best[id];
  if(!Number.isFinite(old) || trial.time<old) wardrobe.career.best[id]=trial.time;
  toast(`FINISH · ${trial.time.toFixed(1)}s`);trial=null;saveWardrobe();
}

function updateDistrictTime(dt){
  const timeHud=document.getElementById('timeHud');
  if (!inShop){
    if (missionKeepsEvening()) dayClock=Math.min(.995,Math.max(dayClock,20.4/24)+dt/5200);
    else dayClock=(dayClock+dt/300)%1;
  }
  const hours=dayClock*24;
  const daylight=THREE.MathUtils.smoothstep(hours,5.6,8.1)*(1-THREE.MathUtils.smoothstep(hours,18.1,20.55));
  const darkness=1-daylight;
  const lampGlow=THREE.MathUtils.smoothstep(darkness,.25,.9);
  const minutes=Math.floor(dayClock*1440);
  const time=`${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
  hudText(timeHud,time);
  if (inShop){
    hemi.color.copy(dayFill);hemi.groundColor.copy(dayBounce);hemi.intensity=1.55;
    sun.color.copy(daySun);sun.intensity=2.05;
    return;
  }
  scene.background=cityBackground;
  cityBackground.copy(baseSky).lerp(nightSky,darkness);
  hemi.color.copy(dayFill).lerp(nightFill,darkness);
  hemi.groundColor.copy(dayBounce).lerp(nightBounce,darkness);
  hemi.intensity=1.56-.57*darkness;
  sun.color.copy(daySun).lerp(eveningSun,Math.sin(daylight*Math.PI)*.8);
  sun.intensity=.28+1.85*daylight;
  town.night=darkness>.68;
  streetGroundMat.emissiveIntensity=lampGlow*.88;
  shopfrontGlass.emissiveIntensity=lampGlow*.64;
  lampBulbMat.color.copy(unlitBulb).lerp(litBulb,lampGlow);
  expansionLampMat.color.setScalar(.46+lampGlow*.54);
  for(const material of expansionGroundMaterials) material.emissiveIntensity=lampGlow*.8;
}
const unlitBulb=new THREE.Color(0xb3a58b),litBulb=new THREE.Color(0xffdf9b);
const lampBulbMat=new THREE.MeshBasicMaterial({color:unlitBulb});
const bulbs=new THREE.InstancedMesh(new THREE.BoxGeometry(.31,.047,.193),lampBulbMat,Lo.lamps.length);
{
  const matrix=new THREE.Matrix4();
  Lo.lamps.forEach((lamp,i)=>{
    const {x,z}=lampHead(lamp);
    bulbs.setMatrixAt(i,matrix.makeTranslation(x,lampHeight+.012,z));
  });
}
scene.add(bulbs);
let nextTrafficAdjust=0;
function updateTrafficDensity(dt,focus){
  if (inShop || (nextTrafficAdjust-=dt)>0) return;
  const district=districtAt(focus.x,focus.z)?.id;
  const target=(district==='moor' ? 13 : 26)-(town.night ? 5 : 0);
  nextTrafficAdjust=.45;
  town.relocatePedestrian(focus);
  const far=vehicles.find(e=>e.ai && distanceTo(e,focus)>128);
  if(far) destroyEntity(far);
  if(town.cars.length===target) return;
  if (town.cars.length>target){
    const distant=vehicles.find(e=>e.ai && distanceTo(e,focus)>47);
    if (distant) destroyEntity(distant);
  } else {
    const added=town.spawnTraffic(focus);
    if (added) addAIEntity(added);
  }
}
function currentTrialInfo(){
  if(!trial) return null;
  if(!trial.started) return {target:trialStart(),title:trial.course.name,detail:trial.course.start ? 'Stop at the start marker.' : 'Stop at Fleet Depot to start.',
    action:'Start trial',enabled:stationaryAt(trialStart(),8)};
  return {target:stopAt(trial.course.gates[trial.index]),title:trial.course.name,
    detail:`Checkpoint ${trial.index+1}/${trial.course.gates.length} · ${trial.time.toFixed(1)}s`};
}
function trialStart(){ return trial.course.start ? stopAt(trial.course.start) : RECOVERY_BAY; }
function handleTrial(){
  if (!trial) return false;
  if(!trial.started && stationaryAt(trialStart(),8)) trial.started=true;
  return true;
}
