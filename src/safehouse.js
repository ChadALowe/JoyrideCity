const SAFEHOUSE_CAPACITY=48;
function loadSafehouse(saved){
  let room=SAFEHOUSE_CAPACITY;
  const stash={};
  for(const good of MARKET_GOODS){
    const amount=saved?.stash?.[good.id];
    stash[good.id]=Number.isInteger(amount) ? Math.max(0,Math.min(amount,room)) : 0;
    room-=stash[good.id];
  }
  const clock=saved?.checkpoint?.clock;
  const checkpoint=Number.isFinite(clock) && clock>=0 && clock<1 ? {clock,venue:saved.checkpoint.venue==='market-flat' ? 'market-flat' : 'safehouse'} : null;
  return {stash,checkpoint};
}
const safehouseData=()=>wardrobe.career.safehouse;
function isSafehouse(venue){ return venue?.id==='safehouse' || venue?.kind==='safehouse'; }
function atSafehouse(){ return isSafehouse(venueInside); }
function stashCount(){ return Object.values(safehouseData().stash).reduce((total,count)=>total+count,0); }
function safehouseStashLimits(id){
  const stash=safehouseData().stash,cargo=streetMarket().cargo;
  return {store:Math.min(cargo[id],SAFEHOUSE_CAPACITY-stashCount()),
    take:Math.min(stash[id],MARKET_LIMIT-marketCargoCount())};
}
function transferStash(id,direction,count){
  if(!atSafehouse() || careerView!=='safehouse' || !MARKET_GOODS.some(g=>g.id===id)) return false;
  if(direction!=='store' && direction!=='take') return false;
  if(!Number.isInteger(count) || count<1 || count>safehouseStashLimits(id)[direction]) return false;
  const stash=safehouseData().stash,cargo=streetMarket().cargo;
  const change=direction==='store'?count:-count;
  stash[id]+=change; cargo[id]-=change;
  if(!saveWardrobe()){
    stash[id]-=change; cargo[id]+=change; toast('SAVE UNAVAILABLE'); return false;
  }
  return true;
}

function saveAtSafehouse(){
  if(!atSafehouse() || trial) return;
  const data=safehouseData(), old=data.checkpoint;
  data.checkpoint={clock:dayClock,venue:venueInside.id};
  if(!saveWardrobe()){
    data.checkpoint=old; toast('SAVE UNAVAILABLE'); return;
  }
  toast('GAME SAVED AT THE SAFEHOUSE');
}
function restAtSafehouse(){
  if(!atSafehouse() || trial) return;
  health=100; recoverTime=0;
  const evening=missionKeepsEvening();
  if(!evening) dayClock=(dayClock+.25)%1;
  toast(evening?'RESTED · HEALTH RESTORED':'RESTED · SIX HOURS LATER');
  showSafehouse();
}
function showSafehouse(updated=null){
  if(!atSafehouse() || !careerModal(venueInside.name,'safehouse')) return;
  const menu=careerRow('Home',wardrobe.career.job || wardrobe.recovery.phase || currentDeliveryVehicle()
    ? 'Saving keeps your job checkpoint. It takes priority when you reload.'
    : 'Save here to return to this room on your next visit.');
  menu.classList.add('safehouseActions');
  careerButton(menu,'Save game',saveAtSafehouse,!!trial);
  careerButton(menu,'Rest',restAtSafehouse,!!trial);
  careerButton(menu,'Wardrobe',showSafehouseWardrobe);
  careerButton(menu,'Journal',toggleJournal);
  if(trial) careerRow('Time trial active','Finish or cancel the trial before resting or setting a home checkpoint.');
  careerRow(`Stash ${stashCount()}/${SAFEHOUSE_CAPACITY} · Bag ${marketCargoCount()}/${MARKET_LIMIT}`,
    'Stored goods stay here when you travel. Police confiscate only what you carry.');
  let updatedRow;
  for(const good of MARKET_GOODS){
    const row=careerRow(good.name,`Bag ${streetMarket().cargo[good.id]} · Stash ${safehouseData().stash[good.id]}`);
    row.classList.add('safehouseActions');
    const limits=safehouseStashLimits(good.id);
    for(const [direction,verb] of [['store','Store'],['take','Take']]){
      const transfer=count=>{ if(transferStash(good.id,direction,count)) showSafehouse(good.id); };
      careerButton(row,`${verb} 1`,()=>transfer(1),!limits[direction]);
      if(limits[direction]>1) careerButton(row,`${verb} ${limits[direction]}`,()=>transfer(limits[direction]));
    }
    if(updated===good.id) updatedRow=row;
  }
  if(updatedRow){
    updatedRow.scrollIntoView({block:'nearest',behavior:'instant'});
    updatedRow.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
  addMissionsAtVenue(venueInside);
}
function showSafehouseWardrobe(){
  if(!atSafehouse() || !careerModal('Safehouse Wardrobe','safehouse')) return;
  const row=careerRow('Your clothes','Try on and wear the items you already own.');
  row.classList.add('safehouseActions');
  for(const [category,slot] of Object.entries(CLOTHING_SLOTS)){
    careerButton(row,slot.label,()=>{closeCareerPanel();openWardrobe(category);});
  }
  careerButton(row,'Back to room',()=>showSafehouse());
}
function restoreSafehouseCheckpoint(){
  const checkpoint=safehouseData().checkpoint, venue=VENUES.find(v=>v.id===checkpoint?.venue && (!v.unlock || missionCompleted(v.unlock)));
  if(!checkpoint || !venue?.house || wardrobe.recovery.phase || wardrobe.career.job) return false;
  if(!missionKeepsEvening()) dayClock=checkpoint.clock;
  const door=venueDoor(venue);
  const candidates=[6,-6,11,-11,16].map(dx=>({x:door.x+dx,z:door.z+1.7}));
  const berth=candidates.find(p=>vehicles.every(e=>e===active || distanceTo(vehPos(e),p)>4.5));
  if(berth) resetCar(player,berth.x,berth.z,Math.PI/2);
  active=null; player=null;
  phys.world.addBody(walker.body);
  setMode(true);
  enterVenue(venue);
  return true;
}

function furnishSafehouse(box,fixture){
  // Desk and storage cabinet at the back, with the walkway clear from the door.
  fixture(0,3.23,2.7,.82,.78,0x624634);
  box(0,.88,3.23,2.82,.12,.92,0xa17a54);
  box(-.74,1.03,3.09,.36,.18,.28,0x727c75);
  fixture(-4.14,2.79,1.42,1.8,.87,0x495858);
  for(const y of [.46,.98,1.49]) box(-4.14,y,2.32,1.28,.043,.047,0xb39a6b);
  fixture(3.94,1.9,2.07,.45,2.9,0x75523e);
  box(3.94,.54,1.83,1.97,.23,2.78,0xd2b997);
  box(3.94,.69,2.82,1.58,.11,.55,0xf3e3c5);
  box(3.94,.69,1.33,1.95,.09,1.5,0x586e76);
  fixture(4.47,-2.55,1.52,1.92,.69,0x704b3d);
  box(4.47,1.03,-2.92,.06,.14,.051,0xc8a26d);
  box(0,.019,-.47,3.3,.031,4.5,0x576868);
  for(const x of [-1.46,1.46]) box(x,.039,-.47,.055,.012,4.32,0xd1ab72);
}
