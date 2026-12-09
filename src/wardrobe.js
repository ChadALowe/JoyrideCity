// Keep item IDs stable: saved outfits refer to them.
const CLOTHING_SLOTS = {
  jeans: { label:'Jeans', sign:'Denim', starter:'starter-jeans' },
  tops: { label:'Tops', sign:'Tops', starter:'starter-top' },
  shoes: { label:'Shoes', sign:'Footwear', starter:'starter-shoes' },
};
const CLOTHING = [
  { id:'starter-jeans', category:'jeans', name:'Everyday Blue Jeans', price:0, style:'straight', color:0x2b3a67, accent:0x536484 },
  { id:'starter-top', category:'tops', name:'Starter Tee', price:0, style:'tee', color:0xd8573c, accent:0x9a3c31 },
  { id:'starter-shoes', category:'shoes', name:'Everyday Trainers', price:0, style:'trainer', color:0x252832, accent:0x94978f },
  { id:'denim-blue', category:'jeans', name:'Indigo Jeans', price:45, style:'straight', color:0x285aa1, accent:0x89b9d4 },
  { id:'denim-black', category:'jeans', name:'Black Slim Jeans', price:40, style:'slim', color:0x282c38, accent:0x73798b },
  { id:'top-olive', category:'tops', name:'Olive Overshirt', price:38, style:'overshirt', color:0x4e7339, accent:0xb9ad70 },
  { id:'top-cream', category:'tops', name:'Cream Graphic Tee', price:32, style:'graphic', color:0xf0dcc0, accent:0x3f6183 },
  { id:'shoe-white', category:'shoes', name:'White Trainers', price:28, style:'trainer', color:0xf0ede1, accent:0x647181 },
  { id:'shoe-red', category:'shoes', name:'Red High Tops', price:36, style:'highTop', color:0xc9443d, accent:0xf0dcc0 },
];
const clothingById = new Map(CLOTHING.map(item => [item.id, item]));
const WARDROBE_KEY = 'joyridecity.wardrobe.v1';

function loadWardrobe(){
  const outfit = Object.fromEntries(Object.entries(CLOTHING_SLOTS).map(([slot, def]) => [slot, def.starter]));
  const owned = new Set(Object.values(outfit));
  let credits = 150, recovery = restoreRecovery(), career = loadCareer();
  try {
    const saved = JSON.parse(localStorage.getItem(WARDROBE_KEY));
    recovery = restoreRecovery(saved?.recovery);
    career = loadCareer(saved?.career,recovery);
    if (Number.isFinite(saved?.credits)) credits = Math.max(0, Math.floor(saved.credits));
    if (Array.isArray(saved?.owned)){
      for (const id of saved.owned) if (clothingById.has(id)) owned.add(id);
    }
    for (const slot of Object.keys(outfit)){
      const id = saved?.outfit?.[slot];
      if (owned.has(id) && clothingById.get(id)?.category === slot) outfit[slot] = id;
    }
  } catch (_) {}
  return { credits, owned:[...owned], outfit, recovery, career };
}

const wardrobe = loadWardrobe();
function saveWardrobe(){
  try { localStorage.setItem(WARDROBE_KEY, JSON.stringify(wardrobe)); return true; }
  catch (_) { return false; }
}

// Parts use one shared cube. Garments can be rebuilt without leaking geometry.
const wardrobeCube = new THREE.BoxGeometry(1,1,1);
function wardrobePart(group, color, x, y, z, w, h, d){
  const mesh = new THREE.Mesh(wardrobeCube, paintMat(color));
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,d);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

const skinColor = 0xefb994;
function makeOutfitRig(){
  const g = new THREE.Group();
  const pivot = (x,y) => {
    const p = new THREE.Group();
    p.position.set(x,y,0);
    g.add(p);
    return p;
  };
  const legs = [-.11,.11].map(x => pivot(x,.52));
  const arms = [-.30,.30].map(x => pivot(x,.94));
  const attach = parent => {
    const group = new THREE.Group();
    parent.add(group);
    return group;
  };
  const slots = {
    jeans:[attach(g), ...legs.map(attach)],
    tops:[attach(g), ...arms.map(attach)],
    shoes:legs.map(attach),
  };
  wardrobePart(g,skinColor,0,1.10,0,.28,.28,.26);
  wardrobePart(g,0x392820,0,1.245,-.015,.3,.09,.28);
  wardrobePart(g,0x392820,0,1.16,-.11,.29,.15,.065);
  for (const x of [-.065,.065]) wardrobePart(g,0x403534,x,1.13,.131,.028,.031,.01);
  return { g, legs, arms, slots };
}

const garmentBuilders = {
  jeans(groups, {style,color,accent}){
    const [waist,...legs] = groups;
    const w = style === 'slim' ? .164 : .199;
    wardrobePart(waist,color,0,.516,0,.422,.148,.255);
    wardrobePart(waist,accent,0,.567,.133,.397,.026,.015);
    legs.forEach((leg,i) => {
      wardrobePart(leg,color,0,-.158,0,w,.34,.217);
      wardrobePart(leg,accent,(i ? 1 : -1)*w/2,-.155,.032,.017,.31,.028);
      wardrobePart(leg,accent,0,-.323,0,w+.01,.051,.223);
    });
  },
  tops(groups, {style,color,accent}, {display=false}={}){
    const [body,...arms] = groups;
    const jacket = style === 'overshirt';
    wardrobePart(body,color,0,jacket ? .759 : .781,0,jacket ? .482 : .444,jacket ? .425 : .37,.28);
    if (!display) wardrobePart(body,skinColor,0,.982,0,.131,.101,.147);
    wardrobePart(body,accent,0,.932,.144,.156,.044,.022);
    if (jacket){
      wardrobePart(body,accent,0,.753,.147,.028,.33,.021);
      for (const x of [-.129,.129]) wardrobePart(body,accent,x,.81,.149,.084,.067,.023);
    }
    if (style === 'graphic'){
      wardrobePart(body,accent,0,.786,.149,.212,.116,.023);
      wardrobePart(body,0xf4ab57,.045,.80,.164,.063,.049,.012);
    }
    for (const arm of arms){
      const sleeve = jacket ? .31 : .158;
      wardrobePart(arm,color,0,-sleeve/2,0,jacket ? .147 : .133,sleeve,.164);
      if (!display) wardrobePart(arm,skinColor,0,-(sleeve+.365)/2,0,.104,.365-sleeve,.124);
    }
  },
  shoes(groups, {style,color,accent}){
    for (const foot of groups){
      wardrobePart(foot,color,0,-.456,.054,.215,.105,.313);
      wardrobePart(foot,accent,0,-.511,.056,.222,.043,.324);
      wardrobePart(foot,accent,0,-.398,.106,.118,.018,.068);
      if (style === 'highTop') wardrobePart(foot,color,0,-.37,-.017,.202,.124,.191);
    }
  },
};

function fitOutfit(rig, outfit){
  for (const [slot, groups] of Object.entries(rig.slots)){
    groups.forEach(group => group.clear());
    garmentBuilders[slot](groups, clothingById.get(outfit[slot]));
  }
}
