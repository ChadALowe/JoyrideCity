// ---------- town.js: Tipton-ish town layout + living-town simulation (pure data, no three / cannon) ----------
const TIPTON_X=CITY_LAYOUT.tipton.x, TIPTON_Z=CITY_LAYOUT.tipton.z;
const expansionRoads=CITY_LAYOUT.districts.flatMap(d=>d.roads);
function streetAxis(tipton,indices){
  return [...new Set([...tipton,...expansionRoads.flatMap(road=>indices.map(i=>road[i]))])].sort((a,b)=>a-b);
}
export const XS=streetAxis(TIPTON_X,[1,3]), ZS=streetAxis(TIPTON_Z,[2,4]);
const NAMES_V=['Hurst Lane','Owen Street','Castle Hill Road','Tipton Road'];
const NAMES_H=['Dudley Road','Toll End Road','Park Lane','Bilston Road'];
const townRoads=[
  ...TIPTON_X.map((x,i)=>[NAMES_V[i],x,TIPTON_Z[0],x,TIPTON_Z.at(-1)]),
  ...TIPTON_Z.map((z,i)=>[NAMES_H[i],TIPTON_X[0],z,TIPTON_X.at(-1),z]),
];
const allRoads=[...townRoads,...expansionRoads];
const allArms=new Map();
const roadEdges=[];
for(const [name,x0,z0,x1,z1] of allRoads){
  const i=XS.indexOf(x0),j=ZS.indexOf(z0),ni=XS.indexOf(x1),nj=ZS.indexOf(z1);
  const direction=i===ni ? 1 : 0;
  const dx=1-direction,dz=direction,steps=ni-i+nj-j;
  for(let step=0;step<steps;step++){
    const a=i+step*dx,b=j+step*dz,c=a+dx,d=b+dz;
    const first=`${a},${b}`,last=`${c},${d}`;
    if(!allArms.has(first)) allArms.set(first,[]);
    if(!allArms.has(last)) allArms.set(last,[]);
    allArms.get(first).push(direction);
    allArms.get(last).push(direction+2);
    roadEdges.push({name,x0:XS[a],z0:ZS[b],x1:XS[c],z1:ZS[d]});
  }
}
const roadJunctions=[...allArms.keys()].map(key=>key.split(',').map(Number));
const depotRoad={name:'Fleet Depot',x0:-114,z0:0,x1:TIPTON_X[0],z1:0};
const navigationRoads=[...roadEdges,depotRoad];
function closestRoad(x,z,roads=navigationRoads){
  let closest=null,best=Infinity;
  for(const road of roads){
    const px=Math.max(road.x0,Math.min(road.x1,x)),pz=Math.max(road.z0,Math.min(road.z1,z));
    const gap=(x-px)**2+(z-pz)**2;
    if(gap<best){closest=road;best=gap;}
  }
  return {road:closest,distance:Math.sqrt(best)};
}
function districtAt(x,z){
  return CITY_LAYOUT.districts.find(({bounds:[x0,z0,x1,z1]})=>x>=x0 && x<x1 && z>=z0 && z<z1);
}
export const RHW = 5, LANE = 2.1, PC = 6.5, STOPD = 8.6, BLD = 8;
export const CASTLE = { x: 70, z: -57, P: 6, R: 12.5, H: 3.4, sy: 1.6 };
export function castleParts() {
  const c = CASTLE, h = 5, o = [];
  o.push({ k: 'wall', x: c.x, z: c.z - h, hx: h, hz: 0.45, h: 2.6 }, { k: 'wall', x: c.x - h, z: c.z, hx: 0.45, hz: h, h: 2.6 }, { k: 'wall', x: c.x + h, z: c.z, hx: 0.45, hz: h, h: 2.6 });
  o.push({ k: 'wall', x: c.x - (h + 1.8) / 2, z: c.z + h, hx: (h - 1.8) / 2, hz: 0.45, h: 2.6 }, { k: 'wall', x: c.x + (h + 1.8) / 2, z: c.z + h, hx: (h - 1.8) / 2, hz: 0.45, h: 2.6 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) o.push({ k: 'tower', x: c.x + sx * h, z: c.z + sz * h, hx: 1.5, hz: 1.5, h: 4.6 });
  o.push({ k: 'keep', x: c.x - 1.5, z: c.z - 1.8, hx: 2, hz: 2, h: 6 });
  return o;
}
export const CANAL = { z0: 48, z1: 54 };
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const lft = d => [DIRS[d][1], -DIRS[d][0]];
export const isRound = (i, j) => i === 1 && j === 1;
export const armsOf = (i,j) => allArms.get(`${i},${j}`) ?? [];
const isSignal=(i,j)=>!isRound(i,j) && i<TIPTON_X.length && j<TIPTON_Z.length;
const mulberry = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));

// ---- traffic lights: axis 1 = traffic along z, axis 0 = traffic along x ----
export const CYC = 28;
export const sigOff = (i, j) => (i * 5 + j * 6) % CYC;
const phaseA = (i, j, axis, t) => { const tt = (((t + sigOff(i, j)) % CYC) + CYC) % CYC; return axis === 1 ? tt : (tt + 14) % CYC; };
export const sigState = (i, j, axis, t) => { const a = phaseA(i, j, axis, t); return a < 11 ? 'G' : a < 13 ? 'A' : 'R'; };
export const sigPedOK = (i, j, axis, t) => { const a = phaseA(i, j, axis, t); return a >= 14 && a <= 22; };

// ---- road pieces (polylines along lane centres) ----
const pcache = new Map();
const ptAt = (i, j, d, exit) => { const l = lft(d), s = exit ? 1 : -1; return [XS[i] + s * DIRS[d][0] * RHW + l[0] * LANE, ZS[j] + s * DIRS[d][1] * RHW + l[1] * LANE]; };
function mkPiece(kind, pts, o) { const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); return Object.assign({ kind, pts, cum, len: cum[cum.length - 1] }, o); }
export function atPiece(p, u) {
  u = Math.max(0, Math.min(p.len, u)); let k = 1; while (k < p.cum.length - 1 && p.cum[k] < u) k++;
  const a = p.pts[k - 1], b = p.pts[k], sl = (p.cum[k] - p.cum[k - 1]) || 1, f = (u - p.cum[k - 1]) / sl;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[0] - a[0], b[1] - a[1])];
}
function roadPiece(i, j, d) {
  const k = `r${i},${j},${d}`; let p = pcache.get(k); if (p) return p;
  const ni = i + DIRS[d][0], nj = j + DIRS[d][1];
  p = mkPiece('road', [ptAt(i, j, d, true), ptAt(ni, nj, d, false)], { i, j, d, ni, nj }); pcache.set(k, p); return p;
}
function juncPiece(i, j, din, dout) {
  const k = `j${i},${j},${din},${dout}`; let p = pcache.get(k); if (p) return p;
  const J = [XS[i], ZS[j]], E = ptAt(i, j, din, false), X = ptAt(i, j, dout, true); let pts;
  if (isRound(i, j)) {
    const r = Math.hypot(RHW, LANE), a0 = Math.atan2(E[1] - J[1], E[0] - J[0]), a1 = Math.atan2(X[1] - J[1], X[0] - J[0]);
    let da = a1 - a0; while (da <= 0.05) da += 2 * Math.PI;
    const n = Math.max(2, Math.ceil(da / 0.18)); pts = [E];
    for (let s = 1; s < n; s++) { const a = a0 + da * s / n; pts.push([J[0] + Math.cos(a) * r, J[1] + Math.sin(a) * r]); }
    pts.push(X);
  } else if (dout === din) pts = [E, X];
  else {
    const dd = DIRS[din], dt = (X[0] - E[0]) * dd[0] + (X[1] - E[1]) * dd[1], C = [E[0] + dd[0] * dt, E[1] + dd[1] * dt]; pts = [];
    for (let s = 0; s <= 9; s++) { const t = s / 9, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t; pts.push([a * E[0] + b * C[0] + c * X[0], a * E[1] + b * C[1] + c * X[1]]); }
  }
  p = mkPiece('junc', pts, { i, j, din, dout }); pcache.set(k, p); return p;
}

// ---- pedestrian graph: 4 pavement corners per junction ----
const nodePos = (i, j, cx, cz) => [XS[i] + (cx ? PC : -PC), ZS[j] + (cz ? PC : -PC)];
function pedNbrs(i, j, cx, cz) {
  const o = [], ar = armsOf(i, j);
  if (cx === 1 && ar.includes(0)) o.push({ to: [i + 1, j, 0, cz], type: 'walk' });
  if (cx === 0 && ar.includes(2)) o.push({ to: [i - 1, j, 1, cz], type: 'walk' });
  if (cz === 1 && ar.includes(1)) o.push({ to: [i, j + 1, cx, 0], type: 'walk' });
  if (cz === 0 && ar.includes(3)) o.push({ to: [i, j - 1, cx, 1], type: 'walk' });
  if (ar.includes(cz ? 1 : 3)) o.push({ to: [i, j, 1 - cx, cz], type: 'cross', axis: 1, J: [i, j] });
  if (ar.includes(cx ? 0 : 2)) o.push({ to: [i, j, cx, 1 - cz], type: 'cross', axis: 0, J: [i, j] });
  return o;
}

const CAR_W = { mini: 3, hatch: 4, saloon: 4, estate: 3, sports: 1, fourby: 2, taxi: 4, camper: 1, police: 1.2, transit: 2, post: 1, ambulance: 0.6, icecream: 0.5, riotvan: 0, milk: 1, pickup: 1, bin: 1, fire: 0.35, gritter: 0.3, tipper: 0.7, mixer: 0.5, tow: 0.5, tractor: 0.2, bus: 2.6, boxlorry: 1.5 };
const HEAVY = new Set(['bin', 'fire', 'gritter', 'tipper', 'mixer', 'tow', 'boxlorry', 'bus', 'tractor', 'milk', 'icecream']);

export function makeTown(specs, nCars = 28, nPeds = 46, seed = 5) {
  const rnd = mulberry(seed);
  const T = { t: 0, cars: [], peds: [], events: [], ext: [], nextId: 1 };
  const wts = specs.map(s => CAR_W[s.id] ?? 1), wsum = wts.reduce((a, b) => a + b, 0);
  const pickType = () => { let r = rnd() * wsum; for (let k = 0; k < wts.length; k++) { r -= wts[k]; if (r <= 0) return k; } return 0; };
  function pickDir(ni, nj, din) {
    const ar = armsOf(ni, nj), opts = [[din, 5], [(din + 3) % 4, 2], [(din + 1) % 4, 2]].filter(o => ar.includes(o[0]));
    if (!opts.length) return (din + 2) % 4; let s = 0; for (const o of opts) s += o[1]; let r = rnd() * s;
    for (const o of opts) { r -= o[1]; if (r <= 0) return o[0]; } return opts[0][0];
  }
  function newCar(away) {
    const t = pickType(), spec = specs[t], v = Math.floor(rnd() * 4);
    for (let tries = 0; tries < 60; tries++) {
      const [i,j]=roadJunctions[Math.floor(rnd()*roadJunctions.length)], ar=armsOf(i,j), d=ar[Math.floor(rnd()*ar.length)];
      const piece = roadPiece(i, j, d), u = 6 + rnd() * Math.max(1, piece.len - 18), [x, z, hd] = atPiece(piece, u);
      if ((away && (Math.hypot(away.x-x,away.z-z)<48 || Math.hypot(away.x-x,away.z-z)>115)) || T.cars.some(c => Math.hypot(c.x - x, c.z - z) < 9)) continue;
      const car = { id: T.nextId++, idx: t * 4 + v, L: spec.L, W: spec.W, x, z, hd, v: 0, vmax: (HEAVY.has(spec.id) ? 6.8 : 8.6) + rnd() * 1.8, piece, u, nextDir: pickDir(piece.ni, piece.nj, d), stuck: 0, ghost: 0, blocker: 0, _n: null, spin: 0 };
      T.cars.push(car); return car;
    }
    return null;
  }
  const nextPiece = c => c._n || (c._n = c.piece.kind === 'road' ? juncPiece(c.piece.ni, c.piece.nj, c.piece.d, c.nextDir) : roadPiece(c.piece.i, c.piece.j, c.piece.dout));
  const pathPt = (c, d) => { let u = c.u + d; if (u <= c.piece.len) return atPiece(c.piece, u); const n = nextPiece(c); u -= c.piece.len; return u <= n.len ? atPiece(n, u) : null; };
  function advance(c) {
    while (c.u >= c.piece.len) {
      c.u -= c.piece.len; const p = c.piece;
      if (p.kind === 'road') c.piece = juncPiece(p.ni, p.nj, p.d, c.nextDir);
      else { c.piece = roadPiece(p.i, p.j, p.dout); c.nextDir = pickDir(c.piece.ni, c.piece.nj, p.dout); }
      c._n = null;
    }
  }
  const near = (x, z, r, self) => { for (const c of T.cars) if (c !== self && (c.x - x) ** 2 + (c.z - z) ** 2 < r * r) return true; for (const e of T.ext) if ((e.x - x) ** 2 + (e.z - z) ** 2 < r * r) return true; return false; };
  function canGo(c, sd) {
    const p = c.piece, ni = p.ni, nj = p.nj, J = [XS[ni], ZS[nj]];
    if (isSignal(ni,nj)) {
      const s = sigState(ni, nj, p.d % 2 === 0 ? 0 : 1, T.t);
      if (s === 'R') { c.why = 'red'; return false; }
      if (s === 'A' && !(sd < c.v * c.v / 9 + 0.3)) { c.why = 'amber'; return false; }
    }
    if (sd < 7) {
      const out = ptAt(ni, nj, c.nextDir, true); if (near(out[0], out[1], 4.2 + c.L * 0.3, c)) { c.why = 'exit'; return false; }
      for (const e of T.ext) if ((e.x - J[0]) ** 2 + (e.z - J[1]) ** 2 < 49) { c.why = 'ext'; return false; }
      if (isRound(ni, nj)) { const E = ptAt(ni, nj, p.d, false); for (const o of T.cars) if (o !== c && o.piece.kind === 'junc' && o.piece.i === ni && o.piece.j === nj && (o.x - E[0]) ** 2 + (o.z - E[1]) ** 2 < 100) { c.why = 'ring'; return false; } }
      else if (c.nextDir === (p.d + 1) % 4) for (const o of T.cars) {
        if (o === c || o.v < 0.4) continue; const q = o.piece;
        if (q.kind === 'road' && q.ni === ni && q.nj === nj && q.d === (p.d + 2) % 4 && q.len - o.u < 20) { c.why = 'right'; return false; }
        if (q.kind === 'junc' && q.i === ni && q.j === nj && q.din === (p.d + 2) % 4) { c.why = 'right2'; return false; }
      }
    }
    return true;
  }
  const obsList = [];
  function stepCar(c, dt) {
    // obstacle scan along the path
    const rc = c.W / 2 + 0.2, L2 = c.L / 2; let best = 99, blk = 0, bk = '';
    const lim = Math.min(11.5, c.v * 1.5 + 3.2);
    for (const d of [0.7, 1.8, 3.2, 5, 7.4, 10.5]) {
      if (d > lim) break; const s = pathPt(c, L2 + d); if (!s) break;
      for (const o of obsList) {
        if (o.ref === c) continue; const dx = s[0] - o.x, dz = s[1] - o.z; if (dx * dx + dz * dz > 36) continue;
        if (c.ghost > 0 && o.k === 'car') continue;
        const sh = Math.sin(o.hd), ch = Math.cos(o.hd), al = dx * sh + dz * ch, la = dx * ch - dz * sh;
        if (Math.abs(al) < o.L / 2 + rc && Math.abs(la) < o.W / 2 + rc) {
          if (o.k === 'car' && o.ref.blocker === c.id && c.id < o.ref.id) continue; // break mutual standoffs
          if (d < best) { best = d; blk = o.id; bk = o.k; }
        }
      }
      if (best < 99) break;
    }
    c.blocker = blk;
    let stopGap = 99;
    if (c.piece.kind === 'road') { const sd = c.piece.len - c.u - (STOPD - RHW) - L2; if (sd >= 0 && !canGo(c, sd)) stopGap = sd; }
    let vc = c.vmax; const rem = c.piece.len - c.u;
    if (c.piece.kind === 'junc') vc = Math.min(vc, c.piece.din === c.piece.dout ? 8 : 5);
    else if (rem < 14 && c.nextDir !== c.piece.d) vc = Math.min(vc, 5.5);
    const gap = Math.min(best - 0.9, stopGap - 0.25), vd = Math.min(vc, Math.sqrt(12 * Math.max(0, gap)));
    c.v = vd > c.v ? Math.min(vd, c.v + 2.8 * dt) : Math.max(vd, c.v - 8 * dt);
    if (c.v < 0.15 && best < 4 && bk === 'car') { c.stuck += dt; if (c.stuck > 40) { c.ghost = 4; c.stuck = 0; } } else c.stuck = Math.max(0, c.stuck - dt);
    if (c.ghost > 0) c.ghost -= dt;
    c.u += c.v * dt; advance(c);
    const [x, z, hd] = atPiece(c.piece, c.u); c.x = x; c.z = z; c.hd += wrapA(hd - c.hd) * Math.min(1, dt * 9);
    c.spin += c.v * dt;
  }

  // ---- pedestrians ----
  function newPed(p,focus) {
    p = p || { id: T.nextId++, variant: Math.floor(rnd() * 12) };
    const nearby=focus && roadJunctions.filter(([i,j])=>{
      const distance=Math.hypot(XS[i]-focus.x,ZS[j]-focus.z);
      return distance>44 && distance<115;
    });
    const junctions=nearby?.length ? nearby : roadJunctions;
    do {
      [p.i,p.j]=junctions[Math.floor(rnd()*junctions.length)];
      p.cx=rnd()<.5 ? 1 : 0;
      p.cz=rnd()<.5 ? 1 : 0;
    } while(!pedNbrs(p.i,p.j,p.cx,p.cz).length);
    p.prev=null;
    p.speed = 1.1 + rnd() * 0.6; p.state = 'walk'; p.wait = 0; p.phase = rnd() * 6; p.y = 0; p.t = 0;
    const [x, z] = nodePos(p.i, p.j, p.cx, p.cz); p.x = x; p.z = z; p.edge = null; p.onRoad = false;
    chooseEdge(p); return p;
  }
  function chooseEdge(p) {
    const opts = pedNbrs(p.i, p.j, p.cx, p.cz).filter(o => !(p.prev && o.type === 'walk' && o.to[0] === p.prev[0] && o.to[1] === p.prev[1] && o.to[2] === p.prev[2] && o.to[3] === p.prev[3]));
    const list = opts.length ? opts : pedNbrs(p.i, p.j, p.cx, p.cz);
    let s = 0; for (const o of list) s += o.type === 'walk' ? 4 : 1.4; let r = rnd() * s, pick = list[0];
    for (const o of list) { r -= o.type === 'walk' ? 4 : 1.4; if (r <= 0) { pick = o; break; } }
    p.edge = pick; p.from = [p.i, p.j, p.cx, p.cz]; p.u = 0;
    const a = nodePos(p.i, p.j, p.cx, p.cz), b = nodePos(...pick.to); p.a = a; p.b = b; p.len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    p.state = pick.type === 'cross' ? 'wait' : 'walk'; p.wait = 0; p.hd = Math.atan2(b[0] - a[0], b[1] - a[1]);
  }
  function crossOK(p) {
    const e = p.edge, [i, j] = e.J, mx = (p.a[0] + p.b[0]) / 2, mz = (p.a[1] + p.b[1]) / 2;
    if (!isSignal(i,j)) return !near(mx,mz,11,null);
    return sigPedOK(i, j, e.axis, T.t) && !near(mx, mz, 6, null);
  }
  function stepPed(p, dt) {
    if (p.state === 'down') {
      p.t += dt; p.vy -= 18 * dt; p.y = Math.max(0, p.y + p.vy * dt); if (p.y > 0) { p.x += p.vx * dt; p.z += p.vz * dt; } else { p.vx *= 0.9; p.vz *= 0.9; p.vy = 0; }
      if (p.t > 6) newPed(p); return;
    }
    if (p.recoil>0){
      p.recoil-=dt;
      p.u=Math.max(0,Math.min(p.len-.01,p.u+p.retreat*dt*2.8));
      const f=p.u/Math.max(.01,p.len);
      p.x=p.a[0]+(p.b[0]-p.a[0])*f; p.z=p.a[1]+(p.b[1]-p.a[1])*f;
      p.phase+=dt*6;
      return;
    }
    if (p.state === 'wait') {
      p.wait += dt; if (crossOK(p)) { p.state = 'walk'; p.onRoad = true; } else if (p.wait > 16) { chooseEdgeNoCross(p); } return;
    }
    p.u += p.speed * dt; p.phase += p.speed * dt * 2.4;
    if (p.u >= p.len) {
      p.prev = p.from; [p.i, p.j, p.cx, p.cz] = p.edge.to; p.onRoad = false; chooseEdge(p);
      p.x = p.a[0]; p.z = p.a[1]; return;
    }
    const f = p.u / p.len; p.x = p.a[0] + (p.b[0] - p.a[0]) * f; p.z = p.a[1] + (p.b[1] - p.a[1]) * f;
  }
  function chooseEdgeNoCross(p) { const ws = pedNbrs(p.i, p.j, p.cx, p.cz).filter(o => o.type === 'walk'); if (!ws.length) { p.wait = 0; return; } p.edge = ws[0]; p.prev = null; const b = nodePos(...ws[0].to); p.b = b; p.len = Math.hypot(b[0] - p.a[0], b[1] - p.a[1]); p.state = 'walk'; p.u = 0; p.wait = 0; p.hd = Math.atan2(b[0] - p.a[0], b[1] - p.a[1]); }

  T.spawnTraffic = newCar;
  T.relocatePedestrian = focus => {
    const far=T.peds.find(p=>p.state!=='down' && Math.hypot(p.x-focus.x,p.z-focus.z)>120);
    if(far) newPed(far,focus);
  };
  T.reactToImpact = point => {
    for (const p of T.peds){
      if (p.state!=='walk' || Math.hypot(p.x-point.x,p.z-point.z)>7) continue;
      p.retreat = (p.x-point.x)*(p.b[0]-p.a[0])+(p.z-point.z)*(p.b[1]-p.a[1])>0 ? 1 : -1;
      p.recoil = .75;
    }
  };
  T.removeCar = c => { const k = T.cars.indexOf(c); if (k >= 0) T.cars.splice(k, 1); };
  T.update = function (dt, ext,focus) {
    dt = Math.min(dt, 0.1); T.t += dt; T.ext = ext || []; T.events.length = 0;
    obsList.length = 0;
    for (const c of T.cars) obsList.push({ x: c.x, z: c.z, hd: c.hd, L: c.L, W: c.W, id: c.id, k: 'car', ref: c });
    for (const e of T.ext) obsList.push({ x: e.x, z: e.z, hd: e.hd, L: e.L, W: e.W, id: -1, k: 'ext', ref: e });
    for (const p of T.peds) if (p.onRoad && p.state === 'walk') obsList.push({ x: p.x, z: p.z, hd: 0, L: 0.6, W: 0.6, id: p.id, k: 'ped', ref: p });
    for (const c of T.cars) if(!focus || Math.hypot(c.x-focus.x,c.z-focus.z)<125) stepCar(c,dt);
    for (const p of T.peds) {
      if(focus && Math.hypot(p.x-focus.x,p.z-focus.z)>125) continue;
      stepPed(p,dt);
      if (p.state === 'down') continue;
      for (const e of T.ext) {
        if (Math.abs(e.v) < 2.2) continue; const dx = p.x - e.x, dz = p.z - e.z, hx = Math.sin(e.hd), hz = Math.cos(e.hd);
        const lo = dx * hx + dz * hz, la = dx * hz - dz * hx;
        if (Math.abs(lo) < e.L / 2 + 0.3 && Math.abs(la) < e.W / 2 + 0.35) {
          p.state = 'down'; p.t = 0; p.vy = 4 + Math.abs(e.v) * 0.25; p.vx = hx * e.v * 0.9 - hz * la * 0.5; p.vz = hz * e.v * 0.9 + hx * la * 0.5; p.onRoad = false;
          T.events.push({ type: 'ped', x: p.x, z: p.z, v: Math.abs(e.v) }); break;
        }
      }
    }
  };
  for (let k = 0; k < nCars; k++) newCar();
  for (let k = 0; k < nPeds; k++) T.peds.push(newPed());
  return T;
}

// ---------- street names ----------
export function streetAt(x, z) {
  const district=districtAt(x,z);
  if(district){
    const {road,distance}=closestRoad(x,z);
    return distance<8 ? road.name : district.name;
  }
  const XS=TIPTON_X, ZS=TIPTON_Z;
  let bv = 99, iv = 0, bh = 99, ih = 0;
  for (let i = 0; i < XS.length; i++) if (Math.abs(x - XS[i]) < bv) { bv = Math.abs(x - XS[i]); iv = i; }
  for (let j = 0; j < ZS.length; j++) if (Math.abs(z - ZS[j]) < bh) { bh = Math.abs(z - ZS[j]); ih = j; }
  const inX = x > XS[0] - 9 && x < XS[3] + 9, inZ = z > ZS[0] - 9 && z < ZS[3] + 9;
  if (x < XS[0] - 9) return 'Fleet Depot';
  if (inX && inZ) {
    if (bv < 8 && bv <= bh) return NAMES_V[iv];
    if (bh < 8) return NAMES_H[ih];
    if (z > CANAL.z0 - 3 && z < CANAL.z1 + 3 && x < 44) return 'Tipton Canal';
    if (Math.hypot(x - CASTLE.x, z - CASTLE.z) < 22) return 'Castle Hill';
    return 'Tipton';
  }
  return 'Black Country';
}

// ---------- static layout: houses, shops, furniture ----------
export function makeLayout() {
  const XS=TIPTON_X, ZS=TIPTON_Z;
  const r = mulberry(4242), pick = a => a[Math.floor(r() * a.length)], ra = (a, b) => a + (b - a) * r();
  const Lo = { houses: [], walls: [], trees: [], lamps: [], poles: [], props: [], parked: [], boats: [], blocks: [], stripes: [], bays: [], clothingShop: null };
  const BRICK = [0xa8432f, 0xb5653a, 0x8a3b2c, 0xc9a56b, 0xb04a34, 0x9c5a3c, 0xd8cfb8], ROOF = [0x4a4f5a, 0xb8582f, 0x5a5e68, 0x6b4a3a], DOOR = [0xc0392b, 0x2a5db0, 0x2e8b57, 0x1b1b1f, 0xe0b020, 0x7a3fa0, 0xeeeeee];
  const FASC = [0xd23b3b, 0x2d6cdf, 0x2fa84f, 0xf2b01e, 0x8a3fc7, 0xe8e0c8, 0x1f2a44, 0xe36d1e];
  const terrace = () => ({ kind: 'house', w: ra(4.6, 5.8), h: ra(5.0, 5.6), brick: pick(BRICK), roof: pick(ROOF), door: pick(DOOR), chim: r() < 0.6, bay: r() < 0.45 });
  const shop = () => ({ kind: 'shop', w: ra(5.2, 7), h: ra(7.0, 8.4), brick: pick(BRICK), fascia: pick(FASC), awning: r() < 0.5 ? pick(FASC) : 0, door: pick(DOOR) });
  function row(side, B, depth, a, b, gen) {
    let cur = a;
    while (b - cur > 3.2) {
      const g = gen(); let w = g.w; if (b - cur - w < 3.2) w = b - cur; const c = cur + w / 2; cur += w;
      const rec = Object.assign({}, g, { w, d: depth });
      if (side === 'N') { rec.x = c; rec.z = B[2] + depth / 2; rec.f = 3; } else if (side === 'S') { rec.x = c; rec.z = B[3] - depth / 2; rec.f = 1; }
      else if (side === 'W') { rec.z = c; rec.x = B[0] + depth / 2; rec.f = 2; } else { rec.z = c; rec.x = B[1] - depth / 2; rec.f = 0; }
      if (rec.kind === 'shop' && !Lo.clothingShop) {
        rec.store = 'threads'; rec.fascia = 0x7a3fc7; rec.awning = 0xffd34d;
        Lo.clothingShop = rec;
      }
      Lo.houses.push(rec);
    }
  }
  const TYPES = [['terraces', 'industrial', 'castle'], ['shops', 'park', 'flats'], ['canal', 'canal', 'super']];
  for (let bj = 0; bj < 3; bj++) for (let bi = 0; bi < 3; bi++) {
    const B = [XS[bi] + BLD, XS[bi + 1] - BLD, ZS[bj] + BLD, ZS[bj + 1] - BLD], type = TYPES[bj][bi]; Lo.blocks.push({ bi, bj, type, B });
    const dpt = 8;
    if (type === 'terraces') { row('N', B, dpt, B[0], B[1], terrace); row('S', B, dpt, B[0], B[1], terrace); row('W', B, dpt, B[2] + dpt, B[3] - dpt, terrace); row('E', B, dpt, B[2] + dpt, B[3] - dpt, terrace); }
    if (type === 'shops') {
      row('N', B, 9, B[0], B[1], shop); row('S', B, 9, B[0], B[1] - 14, shop); row('W', B, 9, B[2] + 9, B[3] - 9, shop); row('E', B, 9, B[2] + 9, B[3] - 9, shop);
      Lo.houses.push({ kind: 'pub', x: B[1] - 7, z: B[3] - 5.5, w: 13, d: 10, h: 8.2, f: 1, brick: 0x7a3a2a, roof: 0x4a4f5a, door: 0x1b1b1f });
    }
    if (type === 'canal') {
      row('N', B, dpt, B[0], B[1], terrace); row('S', B, dpt, B[0], B[1], terrace);
      for (const s of [CANAL.z0, CANAL.z1]) { Lo.walls.push({ x: (B[0] + B[1]) / 2, z: s, hx: (B[1] - B[0]) / 2, hz: 0.25, h: 1.3 }); }
      Lo.walls.push({ x: B[0], z: (CANAL.z0 + CANAL.z1) / 2, hx: 0.25, hz: 3.2, h: 1.3 }, { x: B[1], z: (CANAL.z0 + CANAL.z1) / 2, hx: 0.25, hz: 3.2, h: 1.3 });
      const cols = [[0x2a5db0, 0xe8e0c8], [0xb03030, 0x1f2a44], [0x2e8b57, 0xe0b020], [0xe0b020, 0x7a3fa0]];
      for (let k = 0; k < 2; k++) { const c = pick(cols); Lo.boats.push({ x: B[0] + 6 + k * 10.5 + r() * 2, z: k % 2 ? CANAL.z1 - 1.3 : CANAL.z0 + 1.3, len: ra(6.5, 8.5), hull: c[0], cabin: c[1] }); }
    }
    if (type === 'industrial') {
      Lo.houses.push({ kind: 'shed', x: B[0] + 8.5, z: B[2] + 9, w: 15, d: 11, h: 7.5, f: 1, brick: 0x7d8e99, roof: 0x5c6870 }, { kind: 'shed', x: B[0] + 8.5, z: B[3] - 9, w: 15, d: 11, h: 7, f: 3, brick: 0x6e8a74, roof: 0x4a5a50 }, { kind: 'stack', x: B[1] - 4, z: (B[2] + B[3]) / 2, w: 3.4, d: 3.4, h: 24, f: 0, brick: 0xa8432f });
      Lo.houses.push({ kind: 'tank', x: B[1] - 5, z: B[2] + 8, w: 7, d: 7, h: 6.5, f: 0, brick: 0xb8bcc4 });
    }
    if (type === 'flats') for (const [dx, dz, h] of [[-5.5, -11, 28], [3, 0, 24], [-5.5, 11, 28]]) Lo.houses.push({ kind: 'flat', x: (B[0] + B[1]) / 2 + dx, z: (B[2] + B[3]) / 2 + dz, w: 8.5, d: 8.5, h, f: 0, brick: 0xc4bfb2 });
    if (type === 'park') {
      const cx = (B[0] + B[1]) / 2;
      Lo.houses.push({ kind: 'church', x: cx, z: B[2] + 10, w: 8, d: 17, h: 7, f: 1, brick: 0xb9ae96, roof: 0x4a4f5a }, { kind: 'tower', x: cx, z: B[2] + 21.2, w: 5.6, d: 5.6, h: 15, f: 1, brick: 0xb9ae96 });
    }
    if (type === 'super') {
      Lo.houses.push({ kind: 'super', x: (B[0] + B[1]) / 2, z: B[2] + 8, w: 22, d: 13, h: 8, f: 1, brick: 0xd9d4c8, fascia: 0xe36d1e });
      for (let k = 0; k < 4; k++) for (let m = 0; m < 3; m++) Lo.bays.push({ x: B[0] + 3.5 + k * 5.2, z: B[2] + 20 + m * 6 });
    }
  }
  // ---- roads: lamps, parking spots, poles ----
  const roadSegs = [];
  for (let j = 0; j < ZS.length; j++) for (let i = 0; i < XS.length - 1; i++) roadSegs.push({ ax: 0, a: XS[i], b: XS[i + 1], c: ZS[j], i, j });
  for (let i = 0; i < XS.length; i++) for (let j = 0; j < ZS.length - 1; j++) roadSegs.push({ ax: 1, a: ZS[j], b: ZS[j + 1], c: XS[i], i, j });
  for (const s of roadSegs) {
    for (let p = s.a + 18; p < s.b - 14; p += 15) {
      const side = ((Math.round((p - s.a) / 15)) & 1) ? 1 : -1, o = 7.3 * side;
      Lo.lamps.push(s.ax === 0 ? { x: p, z: s.c + o, side, axis:s.ax } : { x: s.c + o, z: p, side, axis:s.ax });
    }
    for (let p = s.a + 17; p < s.b - 17; p += 7.8) {
      if (r() > 0.38) continue;
      if (s.ax === 1 && s.i === 1 && s.j === 2 && p > CANAL.z0 - 6 && p < CANAL.z1 + 6) continue;
      for (const dir of [1, -1]) {
        if (r() > 0.55) continue;
        if (s.ax === 0) Lo.parked.push({ x: p, z: s.c + (dir === 1 ? -4 : 4), hd: dir === 1 ? Math.PI / 2 : -Math.PI / 2 });
        else Lo.parked.push({ x: s.c + (dir === 1 ? 4 : -4), z: p, hd: dir === 1 ? 0 : Math.PI });
      }
    }
  }
  for (let i = 0; i < XS.length; i++) for (let j = 0; j < ZS.length; j++) {
    if (isRound(i, j)) { for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) Lo.poles.push({ kind: 'beacon', x: XS[i] + sx * 7.6, z: ZS[j] + sz * 7.6 }); continue; }
    const ar = armsOf(i, j);
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const axis = sx === -sz ? 1 : 0, arm = axis === 1 ? (sz > 0 ? 1 : 3) : (sx > 0 ? 0 : 2);
      if (ar.includes(arm)) Lo.poles.push({ kind: 'signal', x: XS[i] + sx * 7.4, z: ZS[j] + sz * 7.4, i, j, axis, face: axis === 1 ? (sz > 0 ? 0 : Math.PI) : (sx > 0 ? Math.PI / 2 : -Math.PI / 2) });
    }
  }
  // ---- dynamic street clutter ----
  for (const l of Lo.lamps) if (r() < 0.3) Lo.props.push({ kind: r() < 0.6 ? 'bin' : 'bollard', x: l.x + (l.side > 0 ? 0 : 0) + (r() - 0.5) * 1.5, z: l.z + (r() - 0.5) * 1.5 });
  const zonesCones = [[10, 8, 22], [50, -56, 4]];
  for (const [cx, cz] of [[28, -30], [-30, 52]]) for (let k = 0; k < 7; k++) Lo.props.push({ kind: 'cone', x: cx + (k - 3) * 1.6, z: cz - 2.6 + (k % 2) * 0.01 });
  for (let k = 0; k < 8; k++) Lo.props.push({ kind: 'cone', x: -30 + 2 + k * 1.5, z: ZS[1] + 12 });
  // post boxes / phone boxes / bus shelters (static)
  Lo.furn = [];
  for (const [x, z, k] of [[-24.5, -8, 'post'], [-24.5, 10, 'phone'], [4, -20, 'post'], [4, 4, 'phone'], [14.6, -30 + 12, 'bus'], [-25.2, 40, 'bus'], [54.5, 5, 'bus'], [46.2, 60, 'post'], [2.5, 60, 'phone']]) Lo.furn.push({ kind: k, x, z });
  // ---- trees ----
  const nearRoad = (x, z, m) => { const inZ = z > ZS[0] - 9 - m && z < ZS[3] + 9 + m, inX = x > XS[0] - 9 - m && x < XS[3] + 9 + m; for (const a of XS) if (Math.abs(x - a) < RHW + 3 + m && inZ) return true; for (const b of ZS) if (Math.abs(z - b) < RHW + 3 + m && inX) return true; return false; };
  const hit = (x, z, m) => { for (const h of Lo.houses) { const ex = (h.f & 1 ? h.w : h.d) / 2 + m, ez = (h.f & 1 ? h.d : h.w) / 2 + m; if (Math.abs(x - h.x) < ex && Math.abs(z - h.z) < ez) return true; } return false; };
  const free = (x, z, m) => !nearRoad(x, z, m) && !hit(x, z, m + 1) && !(x < -34 && x > -120) && !(z > CANAL.z0 - 4 && z < CANAL.z1 + 4 && x > -26 && x < 46) && Math.hypot(x - CASTLE.x, z - CASTLE.z) > 4 && !Lo.trees.some(t => Math.hypot(t.x - x, t.z - z) < 3.2);
  const tryTrees = (n, x0, x1, z0, z1, m = 0) => { for (let k = 0; k < n * 6 && n > 0; k++) { const x = ra(x0, x1), z = ra(z0, z1); if (free(x, z, m)) { Lo.trees.push({ x, z, s: ra(0.8, 1.3) }); n--; } } };
  for (const b of Lo.blocks) {
    const B = b.B; if (b.type === 'castle') continue;
    tryTrees(b.type === 'park' ? 22 : b.type === 'terraces' ? 5 : 3, B[0], B[1], B[2], B[3]);
  }
  tryTrees(8, CASTLE.x - 20, CASTLE.x + 20, CASTLE.z - 22, CASTLE.z + 20);
  tryTrees(60, -34, 118, -118, -96); tryTrees(60, -34, 118, 90, 118); tryTrees(40, 98, 118, -96, 90); tryTrees(16, -34, -26, -92, 90);
  return Lo;
}
