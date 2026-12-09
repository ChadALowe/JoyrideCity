// The navigation map is independent of the world renderer and its textures.
const MAP_KEY={
  player:{label:'You',color:'#8ff4cb',shape:'circle'},
  job:{label:'Job objective',color:'#ffce76',shape:'diamond'},
  pin:{label:'Your waypoint',color:'#83bef9',shape:'diamond'},
  crew:{label:'Crew contact',color:'#f29d8d',shape:'square'},
  shop:{label:'Shops and venues',color:'#c7b5ff',shape:'square'},
  home:{label:'Safehouse',color:'#93dded',shape:'diamond'},
  depot:{label:'Fleet Depot',color:'#fff0c5',shape:'square'},
};
function loadMapWaypoint(point){
  return Number.isFinite(point?.x) && Number.isFinite(point?.z) &&
    inWorld(point.x,point.z,2) ? {x:point.x,z:point.z} : null;
}
function mapWaypoint(){ return wardrobe.career.waypoint; }
function setMapWaypoint(point){
  wardrobe.career.waypoint=loadMapWaypoint(point);
  mapPreview=null;
  mapRoute=null;
  saveWardrobe();
  updateMapStatus();
  queueMapDraw();
}
const mapCanvas=document.getElementById('careerMap');
const mapControls=document.getElementById('mapControls');
const mapStatus=document.getElementById('mapStatus');
const mapClear=document.getElementById('mapClear');
let mapPreview=null, mapZoom=1.65, mapCenter=null, mapDrawQueued=false, mapBase=null;
let mapRoute=null;
const mapPointers=new Map();
let mapGesture=false;
const MAP_TAP_RADIUS=7;

function mapLegend(){
  const list=document.createElement('ul');
  list.className='careerMapLegend';
  list.setAttribute('aria-label','Map legend');
  for(const item of Object.values(MAP_KEY)){
    const entry=document.createElement('li'),icon=document.createElement('i');
    icon.dataset.shape=item.shape; icon.style.backgroundColor=item.color;
    icon.setAttribute('aria-hidden','true');
    entry.append(icon,document.createTextNode(item.label));list.append(entry);
  }
  return list;
}
function mapPixelsPerUnit(){ return mapCanvas.width*mapZoom/SIZE; }
function clampMapCenter(){
  const limit=(SIZE/2)*(1-1/mapZoom);
  mapCenter.x=THREE.MathUtils.clamp(mapCenter.x,WORLD_CENTER-limit,WORLD_CENTER+limit);
  mapCenter.z=THREE.MathUtils.clamp(mapCenter.z,WORLD_CENTER-limit,WORLD_CENTER+limit);
}
function centerMap(point){
  mapCenter={x:point.x,z:point.z};
  clampMapCenter();queueMapDraw();
}
function toggleCareerMap(point){
  if(careerView==='map'){ closeCareerPanel();return; }
  if(inShop || !careerModal('City Map','map')) return;
  mapPreview=loadMapWaypoint(point);
  mapRoute=null;
  mapPointers.clear();mapGesture=false;
  // A key or stick held while opening a modal must not move the player on return.
  keys.clear();
  Object.assign(input,{steer:0,fwd:0,gas:false,brake:false,hb:false,horn:false});
  updateAudio(0,false,0,.1,null,false);
  careerContent.append(mapControls,mapCanvas,mapStatus,mapLegend());
  mapControls.hidden=mapCanvas.hidden=mapStatus.hidden=false;
  if(mapPreview || !mapCenter) centerMap(mapPreview ?? careerFocus());
  updateMapStatus();queueMapDraw();
  mapCanvas.focus({preventScroll:true});
}
function updateMapStatus(){
  const pin=mapWaypoint();
  mapClear.disabled=!pin;
  mapStatus.textContent=pin ? `Waypoint · ${streetAt(pin.x,pin.z)}` : 'Drag to pan. Pinch or use +/− to zoom. Tap the map to set a waypoint.';
}
function mapPoint(x,y){
  const px=mapPixelsPerUnit();
  return {x:mapCenter.x+(x-mapCanvas.width/2)/px,z:mapCenter.z+(y-mapCanvas.height/2)/px};
}
function panMap(dx,dy){
  const px=mapPixelsPerUnit();
  mapCenter.x-=dx/px; mapCenter.z-=dy/px;
  clampMapCenter();queueMapDraw();
}
function zoomMap(next,x=mapCanvas.width/2,y=mapCanvas.height/2){
  const fixed=mapPoint(x,y);
  mapZoom=THREE.MathUtils.clamp(next,1,4.5);
  const px=mapPixelsPerUnit();
  mapCenter.x=fixed.x-(x-mapCanvas.width/2)/px;
  mapCenter.z=fixed.z-(y-mapCanvas.height/2)/px;
  clampMapCenter();queueMapDraw();
}
function pinMapPoint(x,y){
  const point=mapPoint(x,y);
  point.x=THREE.MathUtils.clamp(Math.round(point.x*2)/2,WORLD_MIN+2,WORLD_MAX-2);
  point.z=THREE.MathUtils.clamp(Math.round(point.z*2)/2,WORLD_MIN+2,WORLD_MAX-2);
  setMapWaypoint(point);
}
function pointerOnMap(event){
  const r=mapCanvas.getBoundingClientRect();
  return {x:(event.clientX-r.left)*mapCanvas.width/r.width,y:(event.clientY-r.top)*mapCanvas.height/r.height};
}
function mapMid(a,b){ return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}; }
function mapSpan(a,b){ return Math.hypot(a.x-b.x,a.y-b.y); }

mapCanvas.addEventListener('pointerdown',e=>{
  if(e.button!==0 || mapPointers.size>=2) return;
  e.preventDefault();
  mapCanvas.setPointerCapture(e.pointerId);
  const point=pointerOnMap(e);
  if(!mapPointers.size) mapGesture=false;
  else mapGesture=true;
  mapPointers.set(e.pointerId,{point,start:point});
});
mapCanvas.addEventListener('pointermove',e=>{
  const tracked=mapPointers.get(e.pointerId);
  if(!tracked) return;
  const previous=tracked.point,next=pointerOnMap(e);
  tracked.point=next;
  if(mapPointers.size===2){
    const other=[...mapPointers.values()].find(p=>p!==tracked).point;
    const from=mapMid(previous,other),to=mapMid(next,other);
    zoomMap(mapZoom*mapSpan(next,other)/Math.max(1,mapSpan(previous,other)),from.x,from.y);
    panMap(to.x-from.x,to.y-from.y);
  } else if(mapGesture){
    panMap(next.x-previous.x,next.y-previous.y);
  } else if(mapSpan(next,tracked.start)>MAP_TAP_RADIUS){
    mapGesture=true;
    panMap(next.x-tracked.start.x,next.y-tracked.start.y);
  }
});
function finishMapPointer(e){
  const tracked=mapPointers.get(e.pointerId);
  if(!tracked) return;
  mapPointers.delete(e.pointerId);
  if(e.type==='pointerup' && !mapGesture && !mapPointers.size){
    const point=pointerOnMap(e);
    if(mapSpan(point,tracked.start)<=MAP_TAP_RADIUS) pinMapPoint(point.x,point.y);
  }
}
for(const type of ['pointerup','pointercancel','lostpointercapture']) mapCanvas.addEventListener(type,finishMapPointer);
mapCanvas.addEventListener('wheel',e=>{
  e.preventDefault();
  const point=pointerOnMap(e);
  zoomMap(mapZoom*Math.exp(-THREE.MathUtils.clamp(e.deltaY,-300,300)*.002),point.x,point.y);
},{passive:false});
mapCanvas.addEventListener('keydown',e=>{
  const shifts={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]};
  if(shifts[e.key]) panMap(...shifts[e.key]);
  else if(e.key==='+' || e.key==='=') zoomMap(mapZoom*1.35);
  else if(e.key==='-') zoomMap(mapZoom/1.35);
  else if(e.key==='Enter') pinMapPoint(mapCanvas.width/2,mapCanvas.height/2);
  else return;
  e.preventDefault();e.stopPropagation();
});
document.getElementById('mapZoomIn').addEventListener('click',()=>zoomMap(mapZoom*1.35));
document.getElementById('mapZoomOut').addEventListener('click',()=>zoomMap(mapZoom/1.35));
document.getElementById('mapCenter').addEventListener('click',()=>centerMap(careerFocus()));
mapClear.addEventListener('click',()=>setMapWaypoint(null));

function queueMapDraw(){
  if(mapDrawQueued) return;
  mapDrawQueued=true;
  requestAnimationFrame(()=>{
    mapDrawQueued=false;
    if(careerView==='map') drawCareerMap();
  });
}
function buildMapBase(){
  const layer=document.createElement('canvas');
  layer.width=layer.height=mapCanvas.width;
  const ctx=layer.getContext('2d'), px=layer.width/SIZE;
  const X=x=>(x-WORLD_MIN)*px;
  ctx.fillStyle='#253e3b';ctx.fillRect(0,0,layer.width,layer.height);
  for(const district of CITY_LAYOUT.districts){
    const [x0,z0,x1,z1]=district.bounds;
    ctx.fillStyle=district.mapColor;
    ctx.fillRect(X(x0),X(z0),(x1-x0)*px,(z1-z0)*px);
  }
  ctx.fillStyle='#376481';ctx.fillRect(X(-30),X(CANAL.z0),80*px,(CANAL.z1-CANAL.z0)*px);
  const canal=CITY_LAYOUT.canalExtension;
  ctx.fillRect(X(canal.x0),X(canal.z0),(canal.x1-canal.x0)*px,(canal.z1-canal.z0)*px);
  for(const lot of districtLots) if(lot.kind==='basin') ctx.fillRect(X(lot.x-lot.w/2),X(lot.z-lot.d/2),lot.w*px,lot.d*px);
  ctx.strokeStyle='#879087';ctx.lineWidth=7*px;ctx.lineCap='square';
  ctx.beginPath();
  for(const road of navigationRoads){
    ctx.moveTo(X(road.x0),X(road.z0));ctx.lineTo(X(road.x1),X(road.z1));
  }
  ctx.stroke();
  return layer;
}
function drawCareerMap(){
  const ctx=mapCanvas.getContext('2d'), w=mapCanvas.width,h=mapCanvas.height, px=mapPixelsPerUnit();
  const X=x=>w/2+(x-mapCenter.x)*px, Z=z=>h/2+(z-mapCenter.z)*px;
  const player=careerFocus(), pin=mapWaypoint(), destination=mapPreview ?? pin ?? careerWaypoint;
  const scale=mapCanvas.clientWidth ? w/mapCanvas.clientWidth : 1;
  const labels=[], fontSize=Math.max(12,9*scale);
  mapBase??=buildMapBase();
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(mapBase,X(WORLD_MIN),Z(WORLD_MIN),SIZE*px,SIZE*px);
  ctx.font=`${fontSize}px monospace`;
  ctx.textAlign='left';ctx.textBaseline='top';
  function mark(point,label,group){
    const x=X(point.x),y=Z(point.z),style=MAP_KEY[group];
    if(x<0 || y<0 || x>w || y>h) return;
    const r=2.5*scale;
    ctx.fillStyle=style.color;
    if(style.shape==='square') ctx.fillRect(x-r,y-r,2*r,2*r);
    else {
      ctx.beginPath();
      if(style.shape==='circle') ctx.arc(x,y,r,0,Math.PI*2);
      else {ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();}
      ctx.fill();
    }
    if(mapZoom<1.45 && ['crew','shop','home','depot'].includes(group)) return;
    const width=ctx.measureText(label).width, gap=5*scale;
    const left=x+gap+width<=w ? x+gap : Math.max(0,x-gap-width);
    for(const offset of [0,-1,1]){
      const top=y+offset*(fontSize+scale)-fontSize/2;
      if(top<0 || top+fontSize>h || labels.some(b=>left<b.right && left+width>b.left && top<b.bottom && top+fontSize>b.top)) continue;
      labels.push({left,right:left+width,top,bottom:top+fontSize});
      ctx.fillText(label,left,top);
      break;
    }
  }
  if(destination){
    ctx.strokeStyle=mapPreview || !pin ? MAP_KEY.job.color : MAP_KEY.pin.color;
    ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(X(player.x),Z(player.z));
    mapRoute??=roadRoute(player,destination);
    for(const step of mapRoute) ctx.lineTo(X(step.x),Z(step.z));
    ctx.stroke();
  }
  ctx.fillStyle='#ede7d0';
  for(const district of [{name:'Tipton',label:[15,-72]},...CITY_LAYOUT.districts]){
    const [x,z]=district.label;
    ctx.fillText(district.name,X(x)-ctx.measureText(district.name).width/2,Z(z));
  }
  mark(player,'You','player');
  if(careerWaypoint) mark(careerWaypoint,'Objective','job');
  if(mapPreview) mark(mapPreview,'Destination','job');
  if(pin) mark(pin,'Waypoint','pin');
  mark(RECOVERY_BAY,'Fleet Depot','depot');
  if(mapZoom>1.35) mark(clothingDoor(),'Threads','shop');
  mapExtraPlaces(mark);
  if(document.activeElement===mapCanvas && mapCanvas.matches(':focus-visible')){
    ctx.fillStyle='#fff0c5';
    ctx.fillRect(w/2-5,h/2,11,1);ctx.fillRect(w/2,h/2-5,1,11);
  }
}

const customNav=document.getElementById('customNav');
let navCache=null;
function updateNavigationHud(objective,jobOpen,jobDirection){
  const pin=mapWaypoint(), target=pin ?? objective;
  const visible=!!target && !inShop;
  customNav.hidden=!pin || jobOpen || !visible;
  jobDirection.hidden=!jobOpen || !visible;
  jobDirection.classList.toggle('personalPin',!!pin);
  return {pin,target};
}
function paintNavigationDirection(focus,target,pin,jobOpen,jobDirection){
  const now=performance.now();
  if(!navCache || navCache.x!==target.x || navCache.z!==target.z || now-navCache.when>=200){
    navCache={x:target.x,z:target.z,when:now,next:turnStep(focus,target)};
  }
  const next=navCache.next,dx=next.x-focus.x,dz=next.z-focus.z;
  const direction=Math.atan2(dx*cR.x+dz*cR.z,dx*cU.x+dz*cU.z);
  const indicator=jobOpen ? jobDirection : customNav;
  const distance=distanceTo(focus,target);
  indicator.firstElementChild.style.transform=`rotate(${direction}rad)`;
  const turn=next.x!==target.x || next.z!==target.z;
  hudText(indicator.lastElementChild,pin
    ? (distance<5 ? 'At waypoint' : `Pin ${Math.round(distance)} m`)
    : (turn ? `Turn ${Math.round(distanceTo(focus,next))} m` : `${Math.round(distance)} m`));
}
