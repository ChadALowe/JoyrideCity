// District surfaces and structures use the same city layout as the map and traffic.
function paintExpansionRoads(rect){
  const canal=CITY_LAYOUT.canalExtension;
  rect(canal.x0-1,canal.z0,canal.x1+1,canal.z1,'#a99c81');
  rect(canal.x0,canal.z0,canal.x1,canal.z1,'#43798f');
  for(let z=canal.z0+2;z<canal.z1;z+=2.8){
    const x=canal.x0+(z-canal.z0)*3.7%(canal.x1-canal.x0-2);
    rect(x,z,x+1.7,z+.12,'#6c9bae');
  }
  for(const [name,x0,z0,x1,z1] of expansionRoads){
    const rural=['Farm Lane','Lookout Lane','Quarry Track'].includes(name);
    const hw=rural ? 4.4 : RHW;
    rect(x0-hw-1.4,z0-hw-1.4,x1+hw+1.4,z1+hw+1.4,rural?'#a49768':'#a9aaa1');
  }
  for(const [name,x0,z0,x1,z1] of expansionRoads){
    const hw=['Farm Lane','Lookout Lane','Quarry Track'].includes(name) ? 4.4 : RHW;
    rect(x0-hw,z0-hw,x1+hw,z1+hw,'#42484d');
  }
  for(const z of canal.crossings){
    rect(canal.x0-2,z-RHW,canal.x1+2,z+RHW,'#52565a');
    rect(canal.x0-2,z-RHW-1.3,canal.x1+2,z-RHW-.8,'#c3a984');
    rect(canal.x0-2,z+RHW+.8,canal.x1+2,z+RHW+1.3,'#c3a984');
  }
  for(const road of roadEdges){
    if(road.x1<=TIPTON_X.at(-1) && road.z1<=TIPTON_Z.at(-1)) continue;
    const {x0,z0,x1,z1}=road, dx=Number(x1>x0),dz=1-dx;
    for(let t=10;t<x1-x0+z1-z0-9;t+=7)
      rect(x0+dx*t-.085,z0+dz*t-.085,x0+dx*(t+3)+.085,z0+dz*(t+3)+.085,'#e4dfc6');
  }
}
const districtLots=CITY_LAYOUT.districts.flatMap(d=>d.lots);
const expansionTiles=new Map(), expansionGroundMaterials=new Set();
const expansionLamps=[];
for(const road of roadEdges){
  if(road.x1<=90 && road.z1<=78) continue;
  const vertical=road.x0===road.x1,length=road.x1-road.x0+road.z1-road.z0;
  for(let n=15;n<length-9;n+=22){
    const x=road.x0+(vertical?6.8:n),z=road.z0+(vertical?n:6.8);
    if(districtLots.some(l=>l.kind==='basin' && Math.abs(x-l.x)<l.w/2 && Math.abs(z-l.z)<l.d/2)) continue;
    expansionLamps.push({x,z,vertical});
  }
}
function expansionLightTexture(tile){
  return canvasTex(128,128,ctx=>{
    ctx.fillStyle='#000';ctx.fillRect(0,0,128,128);
    for(const lamp of expansionLamps){
      const x=(lamp.x-tile.x)*128/TILE,z=(lamp.z-tile.z)*128/TILE;
      for(const [radius,color] of [[4.5,'#2a1e11'],[3.2,'#493321'],[2,'#695132']]){
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,z,radius*128/TILE,0,2*Math.PI);ctx.fill();
      }
    }
  });
}

function districtTerrainTexture(tile){
  return canvasTex(320,320,ctx=>{
    const px=320/TILE;
    function rect(x0,z0,x1,z1,color){
      if(x1<tile.x || z1<tile.z || x0>tile.x+TILE || z0>tile.z+TILE) return;
      ctx.fillStyle=color;
      const startX=Math.round((x0-tile.x)*px),startZ=Math.round((z0-tile.z)*px);
      ctx.fillRect(startX,startZ,Math.max(1,Math.round((x1-tile.x)*px)-startX),Math.max(1,Math.round((z1-tile.z)*px)-startZ));
    }
    for(let x=tile.x;x<tile.x+TILE;x+=4) for(let z=tile.z;z<tile.z+TILE;z+=4){
      const base=districtAt(x+2,z+2)?.ground ?? '#77a65c';
      rect(x,z,x+4,z+4,base);
      if((x/4+z/4)%2) rect(x,z,x+4,z+4,'#16211e0c');
    }
    for(const lot of districtLots){
      const {x,z,w,d,kind,color}=lot;
      if(kind==='basin'){
        rect(x-w/2-.8,z-d/2-.8,x+w/2+.8,z+d/2+.8,'#a49979');
        rect(x-w/2,z-d/2,x+w/2,z+d/2,color);
        for(let n=0;n<27;n++){
          const rx=x-w/2+1+n*3.91%(w-3),rz=z-d/2+1+n*1.3%(d-2);
          rect(rx,rz,rx+1.5,rz+.13,'#6f9bad');
        }
      }
      if(kind==='quarry' || kind==='containers' || kind==='plaza'){
        rect(x-w/2-2,z-d/2-2,x+w/2+2,z+d/2+2,kind==='quarry'?'#a48e69':'#9a9790');
        for(let n=-w/2;n<w/2;n+=2.6) rect(x+n,z-d/2,x+n+.11,z+d/2,'#c0b29a');
      }
    }
    paintExpansionRoads(rect);
  });
}

function makeCityTile(tile){
  const {x,z}=tile, legacy=x<TIPTON_HALF && z<TIPTON_HALF;
  const groundGeo=new THREE.PlaneGeometry(TILE,TILE,TILE/ELEM,TILE/ELEM).rotateX(-Math.PI/2);
  const positions=groundGeo.attributes.position, uv=groundGeo.attributes.uv;
  for(let i=0;i<positions.count;i++){
    const wx=x+TILE/2+positions.getX(i),wz=z+TILE/2+positions.getZ(i);
    positions.setY(i,hgt(wx,wz));
    if(legacy) uv.setXY(i,(wx+TIPTON_HALF)/TIPTON_SIZE,1-(wz+TIPTON_HALF)/TIPTON_SIZE);
  }
  groundGeo.computeVertexNormals();
  const map=legacy ? null : districtTerrainTexture(tile);
  const emissiveMap=legacy ? null : expansionLightTexture(tile);
  const material=legacy ? streetGroundMat : toon({map,emissive:0xffe9be,emissiveMap,emissiveIntensity:0});
  if(!legacy) expansionGroundMaterials.add(material);
  const ground=new THREE.Mesh(groundGeo,material);
  ground.position.set(x+TILE/2,0,z+TILE/2);ground.receiveShadow=true;
  const objects=new THREE.Group();
  scene.add(ground,objects);
  const solids=[], scenery=new GB(), lights=new GB();
  function box(x,y,z,w,h,d,color,collides=false){
    scenery.box(x,y,z,w,h,d,color);
    if(collides) solids.push({x,y:y+h/2,z,w,h,d});
  }
  const canal=CITY_LAYOUT.canalExtension;
  if(canal.x0>=x && canal.x0<x+TILE){
    const cuts=[canal.z0,...canal.crossings.flatMap(z=>[z-6.25,z+6.25]),canal.z1];
    for(let i=0;i<cuts.length-1;i+=2){
      const a=Math.max(z,cuts[i]),b=Math.min(z+TILE,cuts[i+1]);
      if(b<=a) continue;
      for(const bank of [canal.x0,canal.x1]) box(bank,0,(a+b)/2,.52,1.15,b-a,0x716957,true);
    }
    for(const bridge of canal.crossings){
      if(bridge<z || bridge>=z+TILE) continue;
      for(const side of [-1,1]){
        const railZ=bridge+side*6.2;
        box((canal.x0+canal.x1)/2,0,railZ,canal.x1-canal.x0+4,1.18,.47,0x887865,true);
        for(const bank of [canal.x0-2,canal.x1+2]) box(bank,0,railZ,.85,1.65,.85,0xb39d7f);
      }
    }
  }
  for(const lot of districtLots){
    if(lot.x<x || lot.x>=x+TILE || lot.z<z || lot.z>=z+TILE) continue;
    const {x:lx,z:lz,w,d,kind,color}=lot,y=hgt(lx,lz),col=parseInt(color.slice(1),16);
    if(kind==='basin'){
      for(const side of [-1,1]){
        for(let z0=lz-d/2+1;z0<lz+d/2;z0+=3) box(lx+side*w/2,hgt(lx+side*w/2,z0),z0,.26,1,.26,0x526267);
        // Keep railings clear of the bridge deck.
        if(roadDist(lx+side*w/2,lz)>5.8) box(lx+side*w/2,y+.72,lz,.18,.2,d,0x526267);
      }
      continue;
    }
    if(kind==='trees'){
      for(let i=0;i<11;i++){
        const tx=lx+(i*3.7%w)-w/2,tz=lz+(i*5.1%d)-d/2,ty=hgt(tx,tz);
        scenery.cyl(tx,ty,tz,.22,2.2,0x665041,5);
        scenery.pyramid(tx,ty+1.2,tz,3.7,3.4,3.7,col);
      }
      continue;
    }
    if(kind==='containers'){
      for(const side of [-1,1]) for(let n=0;n<3;n++){
        const px=lx+(n-1)*8.1,pz=lz+side*5.1,py=hgt(px,pz);
        box(px,py,pz,6.7,2.6,3.15,n%2 ? 0x627c83 : col,true);
        if((n+side)%3!==0) box(px,py+2.6,pz,6.7,2.6,3.15,n%2 ? col : 0x9d8959,true);
        for(let i=-3;i<=3;i++) box(px+i*.8,py+.2,pz+1.58,.12,2.2,.08,0x6d6e69);
      }
      continue;
    }
    if(kind==='crane'){
      for(const side of [-1,1]) box(lx+side*3,y,lz,.8,12,1.2,col,true);
      box(lx+2,y+11,lz,14,.65,1.4,col);
      box(lx+7,y+5,lz,.09,6,.09,0x46484c);
      box(lx+7,y+4.8,lz,.75,.32,.6,0x595d60);
      continue;
    }
    if(kind==='plaza'){
      scenery.cyl(lx,y,lz,3.3,.55,0xc0b7a1,10);
      scenery.cyl(lx,y+.55,lz,2.8,.045,0x638d95,10);
      scenery.cyl(lx,y+.55,lz,.55,1.3,col,8);
      for(const side of [-1,1]) box(lx+side*6,y,lz,2,.43,.55,0x906c4a,true);
      continue;
    }
    const h={freight:6,rank:4.3,flat:8,shops:6.5,quarry:4.5,beacon:15,farm:5,shed:6}[kind];
    box(lx,y-.35,lz,w,h+.35,d,col,true);
    if(['freight','shed','farm','quarry'].includes(kind)) scenery.prism(lx,y+h,lz,w+.3,2.1,d+.3,0x424c51,0);
    else box(lx,y+h,lz,w+.25,.35,d+.25,0x5d6160);
    const front=lz+d/2;
    for(let dx=-w/2+2;dx<w/2-1;dx+=3.2){
      box(lx+dx,y+2.5,front+.03,1.42,1.1,.09,0x3d5965);
      if(h>=6) box(lx+dx,y+h-2,front+.03,1.45,.96,.09,0x50717b);
    }
    box(lx,y,front+.045,1.48,2.34,.13,0x35454a);
    box(lx,y+.015,front+.55,2.8,.14,1.1,0xb6aa8d);
    if(kind==='shops' || kind==='rank'){
      box(lx,y+3.6,front+.38,w+.25,.36,1.2,kind==='shops'?0x7c4b5c:0x446978);
      for(let dx=-w/2+1.7;dx<w/2-1;dx+=2.9){
        box(lx+dx,y+.53,front+.075,2.15,1.4,.11,0x496579);
        box(lx+dx,y+3.47,front+1.04,.47,.11,.34,0xc19a72);
      }
    }
    if(kind==='beacon'){
      scenery.pyramid(lx,y+h+.35,lz,w,2.5,d,0x414b53);
      box(lx,y+h-2,front+.12,2.8,1.25,.14,0xd6c083);
    }
  }
  for(const lamp of expansionLamps){
    const {x:lx,z:lz,vertical}=lamp;
    if(lx<x || lx>=x+TILE || lz<z || lz>=z+TILE) continue;
    const y=hgt(lx,lz);
    box(lx,y,lz,.17,4.1,.17,0x495153);
    const ox=vertical ? -.5 : 0,oz=vertical ? 0 : -.5;
    box(lx+ox*.5,y+4,lz+oz*.5,vertical?.65:.18,.13,vertical?.18:.65,0x495153);
    lights.box(lx+ox,y+3.94,lz+oz,.32,.09,.26,0xffdda0);
  }
  if(scenery.p.length){
    const mesh=scenery.mesh(buildingMat);
    // Match Tipton's buildings: keep street shadows and avoid self-shadow patterns on flat walls.
    mesh.receiveShadow=false;
    objects.add(mesh);
  }
  if(lights.p.length) objects.add(lights.mesh(expansionLampMat,false));
  return {ground,objects,solids,bodies:[],map,emissiveMap};
}
const expansionLampMat=new THREE.MeshBasicMaterial({vertexColors:true,color:0xffffff});
let cityStreamTimer=0;
function updateCityStreaming(dt){
  if((cityStreamTimer-=dt)>0) return;
  cityStreamTimer=.16;
  const focus=inShop ? (venueInside ? venueDoor(venueInside) : clothingDoor()) : careerFocus();
  const points=[focus,...vehicles.filter(v=>v.car).map(v=>v.car.chassis.position)];
  phys.updateGround(points);
  // Walking and parked mission vehicles keep their local collision available.
  for(const tile of worldTiles){
    const visible=tileDistance(tile,focus)<71;
    let entry=expansionTiles.get(tile);
    if(!entry && !visible && !points.some(p=>tileDistance(tile,p)<27)) continue;
    if(!entry){entry=makeCityTile(tile);expansionTiles.set(tile,entry);}
    const collide=points.some(p=>tileDistance(tile,p)<27);
    if(!collide && tileDistance(tile,focus)>117){
      for(const body of entry.bodies) phys.world.removeBody(body);
      scene.remove(entry.ground,entry.objects);
      entry.ground.geometry.dispose();
      for(const obj of entry.objects.children) obj.geometry.dispose();
      if(entry.map){
        expansionGroundMaterials.delete(entry.ground.material);
        entry.ground.material.dispose();
        entry.map.dispose();
        entry.emissiveMap.dispose();
      }
      expansionTiles.delete(tile);
      continue;
    }
    entry.ground.visible=entry.objects.visible=visible;
    if(collide && entry.bodies.length===0){
      for(const solid of entry.solids){
        const body=new CANNON.Body({
          mass:0, material:phys.world.defaultMaterial,
          shape:new CANNON.Box(new CANNON.Vec3(solid.w/2,solid.h/2,solid.d/2)),
        });
        body.position.set(solid.x,solid.y,solid.z);
        phys.world.addBody(body);entry.bodies.push(body);
      }
    } else if(!collide && entry.bodies.length){
      for(const body of entry.bodies) phys.world.removeBody(body);
      entry.bodies.length=0;
    }
  }
}
