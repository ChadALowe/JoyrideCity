// Fictional Tipton crews and game-only arcade equipment.
const CREWS=[
  {id:'rooks',name:'Canal Rooks',area:'Canal towpath',x:16.4,z:64,color:0x4e9c88,lead:'Kit'},
  {id:'foundry',name:'Foundry Rats',area:'Industrial quarter',x:16.4,z:-56,color:0xcb775b,lead:'Red'},
];
const GEAR=[
  {id:'fists',name:'Fists',action:'Punch',range:1.6,power:1,cooldown:.43},
  {id:'sidearm',name:'Sidearm',action:'Fire',range:10,power:1,cooldown:.36,magazine:6},
  {id:'scatter',name:'Scattergun',action:'Fire',range:5,power:2,cooldown:.82,magazine:2},
];
const CREW_PAY=85;
function loadCrews(saved){
  const group=['rooks','foundry'].includes(saved?.group) ? saved.group : null;
  const score=id=>Number.isSafeInteger(saved?.rep?.[id]) ? Math.max(0,Math.min(9999,saved.rep[id])) : 0;
  const kit=['fists'];
  if(group || saved?.kit?.includes?.('sidearm')) kit.push('sidearm');
  if(saved?.kit?.includes?.('scatter')) kit.push('scatter');
  const clip = id=>{
    const max=id==='sidearm'?6:2;
    return Number.isInteger(saved?.clips?.[id]) ? Math.max(0,Math.min(max,saved.clips[id])) : max;
  };
  const contract=group && saved?.contract && ['challenge','return'].includes(saved.contract.stage) ?
    {stage:saved.contract.stage,down:Number.isInteger(saved.contract.down)?saved.contract.down&7:0} : null;
  return {group,rep:{rooks:score('rooks'),foundry:score('foundry')},kit,
    equipped:kit.includes(saved?.equipped)?saved.equipped:'fists',
    clips:{sidearm:clip('sidearm'),scatter:clip('scatter')},contract};
}

const combatHud=document.getElementById('combatHud');
const weaponBtn=document.getElementById('weaponBtn');
const attackBtn=document.getElementById('attackBtn');
const healthText=document.getElementById('combatHealth');
const crewKey=()=>wardrobe.career.crews;
const findCrew=id=>CREWS.find(c=>c.id===id);
const rivalCrew=id=>CREWS.find(c=>c.id!==id);
const crewLocker=()=>crewKey().contract;
let fighters=[], health=100, attackWait=0, reloadTime=0, reloadGear=null, recoverTime=0, touchAttack=null;
for(const crew of CREWS){
  const rig=makeOutfitRig();
  fitOutfit(rig,{jeans:'denim-black',tops:'starter-top',shoes:'starter-shoes'});
  rig.slots.tops[0].children[0].material=paintMat(crew.color);
  rig.g.position.set(crew.x,hgt(crew.x,crew.z),crew.z);
  rig.g.rotation.y=-Math.PI/2;
  scene.add(rig.g);
  const post=wardrobePart(scene,crew.color,crew.x+.6,hgt(crew.x,crew.z)+.52,crew.z, .19,1.04,.19);
  post.receiveShadow=false;
}
const heldGear = new THREE.Group();
wardrobePart(heldGear,0x292e39,0,.005,.12,.102,.085,.30);
wardrobePart(heldGear,0x859598,0,.047,.12,.072,.03,.27);
heldGear.position.set(0,-.32,.07);
walker.arms[1].add(heldGear);
heldGear.visible=false;

const traceGeo=new THREE.BoxGeometry(.042,.045,1);
const trace=new THREE.Mesh(traceGeo,new THREE.MeshBasicMaterial({color:0xffd38f}));
scene.add(trace); trace.visible=false;
let traceTime=0;

function nearbyCrew(){
  if (!onFoot || inShop) return null;
  const p=walker.body.position;
  return CREWS.find(c=>distanceTo(c,p)<2.45) ?? null;
}
function crewContractActive(){ return !!crewLocker(); }
function crewBusy(){
  return !!wardrobe.recovery.phase || !!wardrobe.career.job || missionBetweenJobs() || !!eventJob() || !!trial;
}
function getGear(){ return GEAR.find(g=>g.id===crewKey().equipped) ?? GEAR[0]; }
function canFight(){
  return ready && onFoot && !inShop && !careerView && !garageVisible() && document.getElementById('start').style.display==='none';
}
function cycleGear(){
  if (!canFight()) return;
  const data=crewKey();
  data.equipped=data.kit[(data.kit.indexOf(data.equipped)+1)%data.kit.length];
  saveWardrobe();
}
weaponBtn.addEventListener('click',cycleGear);
attackBtn.addEventListener('pointerdown',e=>{
  if (!canFight() || touchAttack!==null) return;
  e.preventDefault(); touchAttack=e.pointerId;
  attackBtn.setPointerCapture(e.pointerId);
  fireGear();
});
function releaseAttack(e){ if(e.pointerId===touchAttack) touchAttack=null; }
for(const type of ['pointerup','pointercancel','lostpointercapture']) attackBtn.addEventListener(type,releaseAttack);
addEventListener('blur',()=>{touchAttack=null;});

function showCrew(crew){
  if(!careerModal(crew.name,'crew')) return;
  const data=crewKey();
  careerRow(`${crew.lead} · ${crew.area}`,data.group===crew.id ?
    `Your crew · ${data.rep[crew.id]} rep` : 'Pick a side to unlock crew work and equipment.');
  addMissionsAtContact(crew);
  const hot=report?.state==='pursuit';
  const market=careerButton(careerRow('Street market',hot?'The contact is closed during a pursuit.':'Trade contraband with this contact. No allegiance required.'),
    'Browse market',()=>showStreetMarket(crew),hot);
  market.classList.add('marketBack');
  if(data.group!==crew.id){
    careerButton(careerContent,data.group?'Switch allegiance':'Join crew',()=>{
      if(crewBusy() || crewContractActive()) return;
      data.group=crew.id;
      if(!data.kit.includes('sidearm')){ data.kit.push('sidearm'); data.equipped='sidearm'; }
      saveWardrobe(); showCrew(crew);
    },crewBusy() || crewContractActive());
    return;
  }
  if(data.contract?.stage==='return'){
    careerButton(careerRow('Claim reward','The other crew backed down. Bring the news to your contact.'),'Collect £85',finishCrewContract);
  } else if(!data.contract){
    careerButton(careerRow('Turf challenge',`Face three rivals in the ${rivalCrew(data.group).area.toLowerCase()} and return. £85 · +1 rep`),
      'Accept challenge',startCrewContract,crewBusy());
  }
  if(!data.kit.includes('scatter')){
    careerButton(careerRow('Scattergun','A close-range arcade weapon. Unlocks at 1 rep.'),
      'Buy · £60',()=>{
        if(data.rep[crew.id]<1 || wardrobe.credits<60 || data.kit.includes('scatter')) return;
        wardrobe.credits-=60; data.kit.push('scatter'); data.equipped='scatter'; saveWardrobe(); showCrew(crew);
      },data.rep[crew.id]<1 || wardrobe.credits<60);
  }
}

function restoreCrewFighters(){
  const data=crewKey();
  if(data.contract?.stage!=='challenge' || fighters.length) return;
  const turf=rivalCrew(data.group);
  for(const [i,dz] of [-3.7,2.6,5.7].entries()){
    if(data.contract.down&(1<<i)) continue;
    const rig=makeOutfitRig();
    fitOutfit(rig,{jeans:'denim-black',tops:'top-olive',shoes:'starter-shoes'});
    rig.slots.tops[0].children[0].material=paintMat(turf.color);
    const x=turf.x-.65,z=turf.z+dz;
    rig.g.position.set(x,hgt(x,z),z);
    rig.g.rotation.y=-Math.PI/2;
    scene.add(rig.g);
    fighters.push({i,rig,pos:rig.g.position,hp:3,cooldown:0,x,z});
  }
}
function removeCrewFighters(){
  fighters.forEach(f=>scene.remove(f.rig.g)); fighters=[];
}
function startCrewContract(){
  const data=crewKey();
  if(!data.group || data.contract || crewBusy()) return;
  data.contract={stage:'challenge',down:0};
  restoreCrewFighters(); saveWardrobe(); closeCareerPanel();
  toast('TURF CHALLENGE ACCEPTED');
}
function finishCrewContract(){
  const data=crewKey(), home=findCrew(data.group);
  if(data.contract?.stage!=='return' || nearbyCrew()!==home) return;
  data.rep[home.id]++; data.contract=null; wardrobe.credits+=CREW_PAY;
  saveWardrobe(); closeCareerPanel(); toast(`TURF CHALLENGE · +£${CREW_PAY} · +1 REP`);
}
function cancelCrewContract(){
  if(!crewContractActive()) return false;
  crewKey().contract=null; removeCrewFighters(); saveWardrobe();
  return true;
}
function crewJobInfo(){
  const data=crewKey();
  if(!data.contract) return null;
  if(data.contract.stage==='return') return {target:findCrew(data.group),title:'Return to your crew',detail:'Talk to your contact on foot to collect £85 and reputation.'};
  const target=rivalCrew(data.group);
  return {target,title:`Turf challenge · ${fighters.length} left`,detail:`${target.area} · Get out and use Attack or Z. Walls block shots.`};
}
function handleCrewJob(){ return crewContractActive(); }
function addCrewMapPins(mark){ for(const crew of CREWS) mark(crew,crew.name,'crew'); }

function startGearReload(weapon){
  if (!weapon.magazine || reloadGear) return;
  reloadGear=weapon; reloadTime=weapon.id==='scatter'?1.2:.86;
}
function fireGear(){
  if (!canFight() || attackWait>0) return;
  const w=getGear(), data=crewKey(), pos=walker.body.position;
  if (w.magazine && reloadGear?.id===w.id) return;
  if (w.magazine && !data.clips[w.id]){startGearReload(w);return;}
  attackWait=w.cooldown;
  const candidates=fighters.filter(f=>distanceTo(f.pos,pos)<=w.range && cityVisibleBetween(pos,f.pos));
  candidates.sort((a,b)=>distanceTo(a.pos,pos)-distanceTo(b.pos,pos));
  const hit=candidates[0];
  if(hit) walker.face=Math.atan2(hit.pos.x-pos.x,hit.pos.z-pos.z);
  if(w.magazine){
    data.clips[w.id]--; saveWardrobe();
    const landing=hit?.pos ?? {x:pos.x+Math.sin(walker.face)*w.range,z:pos.z+Math.cos(walker.face)*w.range};
    const length=distanceTo(pos,landing);
    const y=pos.y+.45;
    trace.position.set((pos.x+landing.x)/2,y,(pos.z+landing.z)/2);
    trace.rotation.y=walker.face; trace.scale.z=length;
    trace.visible=true; traceTime=.075;
    spawnSparks(new THREE.Vector3(pos.x+Math.sin(walker.face)*.46,y,pos.z+Math.cos(walker.face)*.46),3,1.9);
    reportCityIncident(pos,'weapon');
    if(!data.clips[w.id]) startGearReload(w);
  }
  if(!hit) return;
  hit.hp-=w.power;
  spawnSparks(new THREE.Vector3(hit.pos.x,hit.pos.y+.68,hit.pos.z),4,1.8);
  if(hit.hp>0) return;
  scene.remove(hit.rig.g); fighters=fighters.filter(f=>f!==hit);
  data.contract.down|=1<<hit.i;
  if(!fighters.length){
    data.contract.stage='return';
    toast('RIVALS BACKED DOWN · RETURN TO YOUR CREW');
  }
  saveWardrobe();
}

function updateCrewCombat(dt){
  const available=canFight(), weapon=getGear(), pos=walker.body.position;
  combatHud.hidden=!available;
  heldGear.visible=available && !!weapon.magazine;
  if (available && attackWait>0){
    const swing=Math.min(1,attackWait/(weapon.cooldown*.65));
    walker.arms[1].rotation.x=-swing*(weapon.magazine ? 1.12 : 1.38);
  }
  if(traceTime>0 && (traceTime-=dt)<=0) trace.visible=false;
  attackWait=Math.max(0,attackWait-dt);
  if(reloadGear && (reloadTime-=dt)<=0){
    crewKey().clips[reloadGear.id]=reloadGear.magazine;
    reloadGear=null; saveWardrobe();
  }
  if(!available){ touchAttack=null; return; }
  if(touchAttack!==null || keys.has('KeyZ')) fireGear();
  for(const rival of fighters){
    const d=distanceTo(pos,rival.pos);
    rival.cooldown=Math.max(0,rival.cooldown-dt);
    if(d>9 || !cityVisibleBetween(rival.pos,pos)) continue;
    rival.rig.g.rotation.y=Math.atan2(pos.x-rival.pos.x,pos.z-rival.pos.z);
    if(d>1.25){
      const move=Math.min(d-1.25,dt*1.8);
      rival.pos.x+=(pos.x-rival.pos.x)*move/d;
      rival.pos.z+=(pos.z-rival.pos.z)*move/d;
      rival.pos.y=hgt(rival.pos.x,rival.pos.z);
    }else if(!rival.cooldown){
      rival.cooldown=1.05; health=Math.max(0,health-11);recoverTime=4;
      spawnSparks(new THREE.Vector3(pos.x,pos.y+.34,pos.z),3,1.1);
      if(!health){
        cancelCrewContract();
        walker.body.position.set(CAREER_DESK.x,WR+.08,CAREER_DESK.z-2.8);
        walker.body.velocity.setZero(); health=100; touchAttack=null;
        toast('KNOCKED OUT · BACK AT THE DEPOT');
        break;
      }
    }
  }
  if(recoverTime>0) recoverTime-=dt;
  else health=Math.min(100,health+12*dt);
  const ammo=weapon.magazine ? (reloadGear?.id===weapon.id?'Reloading…':` ${crewKey().clips[weapon.id]}/${weapon.magazine}`) : '';
  hudText(weaponBtn,weapon.name+ammo);
  hudText(attackBtn,weapon.action);
  hudText(healthText,`HP ${Math.ceil(health)}`);
}
