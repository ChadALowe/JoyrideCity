import * as CANNON from 'cannon-es';

// ---------- world layout (shared by physics + rendering) ----------
const TIPTON_HALF=120, TIPTON_SIZE=240, ELEM=2, TILE=48;
const WORLD_MIN=CITY_LAYOUT.bounds.min, WORLD_MAX=CITY_LAYOUT.bounds.max;
const SIZE=WORLD_MAX-WORLD_MIN, WORLD_CENTER=(WORLD_MAX+WORLD_MIN)/2;
function inWorld(x,z,margin=0){
  return x>=WORLD_MIN+margin && x<=WORLD_MAX-margin && z>=WORLD_MIN+margin && z<=WORLD_MAX-margin;
}
const worldTiles=[];
for(let x=WORLD_MIN;x<WORLD_MAX;x+=TILE) for(let z=WORLD_MIN;z<WORLD_MAX;z+=TILE) worldTiles.push({x,z});
function tileDistance(tile,point){
  return Math.hypot(Math.max(tile.x-point.x,0,point.x-tile.x-TILE),Math.max(tile.z-point.z,0,point.z-tile.z-TILE));
}
export const DEPOT = { x0: -116, x1: -70, z0: -72, z1: 72 };
export const YARD = { x0: -118, x1: -33, z0: -82, z1: 82 };
const rectDist = (R, x, z) => Math.hypot(Math.max(R.x0 - x, 0, x - R.x1), Math.max(R.z0 - z, 0, z - R.z1));
export const depotDist = (x, z) => rectDist(DEPOT, x, z);
export const yardDist = (x, z) => rectDist(YARD, x, z);
const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const roadDist=(x,z)=>closestRoad(x,z).distance;
export function hgt(x, z) {
  const dd = Math.hypot(x - CASTLE.x, (z - CASTLE.z) / CASTLE.sy);
  const hill = CASTLE.H * (1 - sstep(CASTLE.P, CASTLE.R, dd));
  const ox=Math.max(-42-x,0,x-102), oz=Math.max(-96-z,0,z-90), out=Math.hypot(ox,oz);
  const roll = Math.max(0, Math.sin(x * 0.07) * Math.cos(z * 0.06) * 3 + Math.sin(x * 0.17 + 1.3) * Math.sin(z * 0.13) * 1.1 + 2);
  const edge=Math.max(0,WORLD_MIN+12-x,x-WORLD_MAX+12,WORLD_MIN+12-z,z-WORLD_MAX+12)*.9;
  const districtBlend=sstep(80,106,Math.max(x,z));
  const moor=sstep(100,170,x)*sstep(94,172,z);
  const ridge=moor*(3.5 + 3.8*sstep(171,230,x));
  const country=roll*sstep(2,18,out)*(1-.93*districtBlend);
  return hill+ridge+(country+edge)*sstep(2,14,yardDist(x,z));
}

// ---------- physics world ----------
export function createWorld(Lo) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -20, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  world.solver.iterations = 10;
  world.defaultContactMaterial.friction = 0.4;
  world.defaultContactMaterial.restitution = 0.1;

  const activeTiles=new Map();
  function updateGround(points){
    for(const tile of worldTiles){
      if(!points.some(point=>tileDistance(tile,point)<72)){
        const ground=activeTiles.get(tile);
        if(ground){world.removeBody(ground);activeTiles.delete(tile);}
        continue;
      }
      if(activeTiles.has(tile)) continue;
      const n=TILE/ELEM+1;
      const data=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>hgt(tile.x+i*ELEM,tile.z+TILE-j*ELEM)));
      // Streamed tiles are added after setup, so assign the material used by the walker and chassis contact pairs here.
      const ground=new CANNON.Body({
        mass:0, material:world.defaultMaterial,
        shape:new CANNON.Heightfield(data,{elementSize:ELEM}),
      });
      ground.quaternion.setFromEuler(-Math.PI/2,0,0);
      ground.position.set(tile.x,0,tile.z+TILE);
      ground.isGround=true;
      world.addBody(ground);
      activeTiles.set(tile,ground);
    }
  }
  const flat = new CANNON.Body({ mass: 0 }); flat.addShape(new CANNON.Plane()); flat.quaternion.setFromEuler(-Math.PI / 2, 0, 0); flat.isGround = true; world.addBody(flat);

  const box = (x, y, z, hx, hy, hz, ry = 0) => { const b = new CANNON.Body({ mass: 0 }); b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz))); b.position.set(x, y, z); if (ry) b.quaternion.setFromEuler(0, ry, 0); world.addBody(b); return b; };
  for (const h of Lo.houses) box(h.x, h.h / 2, h.z, (h.f & 1 ? h.w : h.d) / 2, h.h / 2, (h.f & 1 ? h.d : h.w) / 2);
  for (const w of Lo.walls) box(w.x, w.h / 2, w.z, w.hx, w.h / 2, w.hz);
  for (const p of castleParts()) box(p.x, CASTLE.H + p.h / 2 - 0.2, p.z, p.hx, p.h / 2 + 0.2, p.hz);
  for (let k = 0; k < 4; k++) box(XS[1], 0.9, ZS[1], 2.5, 0.9, 0.9, k * Math.PI / 4);
  for (const t of Lo.trees) { const b = new CANNON.Body({ mass: 0 }); b.addShape(new CANNON.Cylinder(0.35 * t.s, 0.35 * t.s, 4, 8)); b.position.set(t.x, hgt(t.x, t.z) + 2, t.z); world.addBody(b); }
  for (const l of Lo.lamps) box(l.x, 2, l.z, 0.2, 2, 0.2);
  for (const p of Lo.poles) box(p.x, 1.5, p.z, 0.2, 1.5, 0.2);
  for (const f of Lo.furn) { if (f.kind === 'bus') box(f.x, 1.2, f.z, 0.5, 1.2, 1.7); else if (f.kind === 'phone') box(f.x, 1.2, f.z, 0.5, 1.2, 0.5); else box(f.x, 0.8, f.z, 0.35, 0.8, 0.35); }
  for(const boundary of [WORLD_MIN+1.2,WORLD_MAX-1.2]){
    box(WORLD_CENTER,8,boundary,SIZE/2,8,.6);
    box(boundary,8,WORLD_CENTER,.6,8,SIZE/2);
  }

  const dyn = [];
  for (const p of Lo.props) {
    const sp = { cone: [0.22, 0.38, 0.22, 0.9], bin: [0.36, 0.55, 0.36, 3], bollard: [0.16, 0.5, 0.16, 7] }[p.kind];
    const b = new CANNON.Body({ mass: sp[3], linearDamping: 0.12, angularDamping: 0.2, allowSleep: true });
    b.addShape(new CANNON.Box(new CANNON.Vec3(sp[0], sp[1], sp[2]))); b.position.set(p.x, sp[1] + 0.02, p.z); b.sleepSpeedLimit = 0.25; b.sleepTimeLimit = 0.6;
    world.addBody(b); dyn.push({ body: b, kind: p.kind });
  }

  for (const b of world.bodies) if (!b.material) b.material = world.defaultMaterial;
  world.slick = new CANNON.Material('chassis');
  world.addContactMaterial(new CANNON.ContactMaterial(world.slick, world.defaultMaterial, { friction: 0.05, restitution: 0.05 }));
  return {world,dyn,updateGround,activeTiles};
}

// ---------- vehicles (any spec from fleet.json) ----------
export const REST = 0.45, STIFF = 36, GRAV = 20;
export function rideInfo(spec) {
  const n = spec.axles.length * 2, sag = GRAV / (n * STIFF);
  const Rmax = Math.max(...spec.axles.map(a => a.R));
  return { G: REST - sag + Rmax, Rmax, sag };
}

export function spawnVehicle(world, spec, x, z, heading) {
  const { G, Rmax } = rideInfo(spec);
  const chassis = new CANNON.Body({ mass: spec.mass, material: world.slick, linearDamping: 0.02, angularDamping: 0.25, allowSleep: false });
  for (const [y0, y1, z0, z1, w] of spec.hull)
    chassis.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, (z1 - z0) / 2, (y1 - y0) / 2)), new CANNON.Vec3(0, (z0 + z1) / 2 - G, (y0 + y1) / 2));
  const vehicle = new CANNON.RaycastVehicle({ chassisBody: chassis, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
  const tall = spec.H > 2.6;
  const steerIdx = [], driveIdx = [];
  for (const a of spec.axles) for (const side of [1, -1]) {
    const i = vehicle.wheelInfos.length;
    vehicle.addWheel({
      radius: a.R, directionLocal: new CANNON.Vec3(0, -1, 0), axleLocal: new CANNON.Vec3(-1, 0, 0),
      suspensionStiffness: STIFF, suspensionRestLength: REST, dampingRelaxation: 2.6, dampingCompression: 3.2,
      maxSuspensionForce: 1e6, rollInfluence: tall ? 0.05 : 0.12, maxSuspensionTravel: spec.suspensionTravel ?? 0.35,
      customSlidingRotationalSpeed: -30, useCustomSlidingRotationalSpeed: true,
      frictionSlip: a.steer ? (spec.frontGrip ?? 2.6) : (spec.rearGrip ?? 2.1),
      chassisConnectionPointLocal: new CANNON.Vec3(side * a.x, a.R - Rmax, a.y),
    });
    if (a.steer) steerIdx.push(i);
    if (a.drive) driveIdx.push(i);
  }
  vehicle.addToWorld(world);
  const front = spec.axles.find(a => a.steer).y, rears = spec.axles.filter(a => !a.steer);
  const wb = front - rears.reduce((s, a) => s + a.y, 0) / rears.length;
  const car = { vehicle, chassis, spec, G, steerIdx, driveIdx, wb, world, state: { steer: 0, flipT: 0 } };
  resetCar(car, x, z, heading);
  return car;
}

export function removeVehicle(car) {
  car.vehicle.removeFromWorld(car.world);
}

export function resetCar(car, x, z, heading) {
  const c = car.chassis;
  c.position.set(x, hgt(x, z) + car.G + 0.3, z);
  c.quaternion.setFromEuler(0, heading, 0);
  c.velocity.setZero(); c.angularVelocity.setZero();
  car.state.steer = 0;
}

// ---------- driving ----------
export const TUNE = { g: 1.0, bk: 0, k: 30, kd: 6, k2: 4, beta: 1.4, decay: 2.2 };
const tmp = new CANNON.Vec3();
export function drive(car, input, dt) {
  const { vehicle, chassis, spec, state } = car;
  const fwd = chassis.quaternion.vmult(new CANNON.Vec3(0, 0, 1), tmp);
  const speed = chassis.velocity.dot(fwd);
  const steerMax = Math.max(0.2, 0.6 * Math.sqrt(2.7 / car.wb) - Math.abs(speed) * 0.01);
  state.steer += ((input.steer || 0) * steerMax - state.steer) * Math.min(1, dt * (spec.steeringResponse ?? 10));
  for (const i of car.steerIdx) vehicle.setSteeringValue(-state.steer, i);

  const nW = vehicle.wheelInfos.length, mk = spec.mass / 350;
  const dmgF = 1 - 0.75 * Math.min(1, car.damage || 0), hb = !!input.handbrake;
  const total = 4000 * mk * spec.power * dmgF, perW = total / car.driveIdx.length;
  const BR = 18 * mk * 4 / nW;
  let force = 0, brake = 0;
  if (input.gas) force = speed < spec.vmax * (0.4 + 0.6 * dmgF) ? perW : 0;
  if (input.brake) {
    if (speed > 1) brake = BR;
    else force = speed > -8 ? -perW * 0.6 : 0;
  }
  if (input.gas && speed < -1) { brake = BR; force = 0; }
  if (!input.gas && !input.brake) brake = 1.2 * mk * 4 / nW;
  // handbrake: locks and unglues the rear wheels so the tail swings out (drift); grip creeps back after release
  const rearGrip = spec.rearGrip ?? 2.1;
  const frontGrip = spec.frontGrip ?? 2.6;
  state.rear ??= rearGrip;
  state.rear += ((hb ? TUNE.g : rearGrip) - state.rear) * Math.min(1, dt * (hb ? 14 : 3.2));
  if (hb) force *= 0.3;
  if (input.park) { force = 0; brake = 4.5 * BR; }
  for (let i = 0; i < nW; i++) {
    const rear = !car.steerIdx.includes(i), wi = vehicle.wheelInfos[i];
    wi.frictionSlip = rear ? state.rear : frontGrip;
    vehicle.applyEngineForce(car.driveIdx.includes(i) ? -force : 0, i);
    vehicle.setBrake(rear && hb ? (input.gas ? 0.15 : TUNE.bk) * BR : brake, i);
  }
  { // drift controller: steer sets the slide angle you hold; stability torque stops the tail spinning round
    const f2 = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / f2, fz = fwd.z / f2, vx = chassis.velocity.x, vz = chassis.velocity.z, vf = vx * fx + vz * fz, vs = vx * fz - vz * fx, sp = Math.hypot(vx, vz);
    if (sp > 2.5) {
      const beta = Math.atan2(vs, vf), gate = Math.min(1, (sp - 3) / 5);
      if (hb) {
        const gasK = input.gas ? 1 : 0, brK = input.brake ? 1 : 0;
        if (!state.hbOn) { // initiation kick: the tail flicks out the way you're steering (or the way it's already leaning)
          state.hbOn = true; state.keepV = state.keepV0 = sp;
          const dir = Math.abs(input.steer || 0) > 0.08 ? Math.sign(input.steer) : (Math.abs(beta) > 0.05 ? Math.sign(beta) : 0);
          chassis.angularVelocity.y += dir * Math.min(3.6, 1.4 + sp * 0.09) * gate;
        }
        // throttle opens the angle up, brake tightens it
        const target = Math.max(-0.85, Math.min(0.85, state.steer * TUNE.beta * (1 + 0.3 * gasK - 0.4 * brK)));
        chassis.angularVelocity.y += Math.max(-16, Math.min(16, TUNE.k * (beta - target) - TUNE.kd * chassis.angularVelocity.y)) * dt * gate;
        { const over = Math.abs(beta) - 0.95; if (over > 0) chassis.angularVelocity.y += Math.sign(beta) * Math.min(1, over * 6) * 30 * dt * gate; } // hard stop on spinning round
        // arcade: a slide keeps its momentum; holding gas keeps it (even builds a little), lifting bleeds it
        state.keepV = Math.max(5, state.keepV - (gasK ? 0.8 : brK ? 9 : TUNE.decay) * dt);
        state.keepV = Math.min(state.keepV, state.keepV0);
        if (sp < state.keepV) { const m = state.keepV / sp; chassis.velocity.x *= m; chassis.velocity.z *= m; }
      }
      else if (state.rear < rearGrip - 0.05) {
        // grip coming back: straighten the car out along its travel (no snap-spin) and carry the speed out of the slide
        chassis.angularVelocity.y += Math.max(-14, Math.min(14, 14 * beta - 6 * chassis.angularVelocity.y)) * dt * gate;
        if (state.hbOn === false && state.keepV) { state.keepV = Math.max(4, state.keepV - (input.gas ? 3 : 8) * dt); if (sp < state.keepV && Math.abs(beta) > 0.12) { const m = Math.min(1.03, state.keepV / sp); chassis.velocity.x *= m; chassis.velocity.z *= m; } }
      }
      if (!hb) state.hbOn = false;
    }
  }

  if (!vehicle.wheelInfos.some(w => w.isInContact)) { chassis.angularVelocity.x *= 0.96; chassis.angularVelocity.z *= 0.96; }
  const up = chassis.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
  state.flipT = up.y < 0.3 && chassis.velocity.length() < 2 ? state.flipT + dt : 0;
  if (state.flipT > 1.5) { const p = chassis.position; resetCar(car, p.x, p.z, Math.atan2(fwd.x, fwd.z)); state.flipT = 0; }
  return speed;
}
