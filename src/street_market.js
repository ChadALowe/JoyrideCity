// Fictional goods, prices and demand for the Tipton game economy.
const MARKET_GOODS=[
  {id:'nightglass',name:'Nightglass',prices:[18,32]},
  {id:'glow',name:'Glow',prices:[31,17]},
  {id:'hush',name:'Hush',prices:[21,24]},
];
const MARKET_LIMIT=12, MARKET_STOCK=5, MARKET_DEMAND=6, MARKET_SECONDS=100;
// Arrays above are ordered by district, independently of crew display order.
const MARKET_DISTRICTS=['rooks','foundry'];

function loadStreetMarket(saved){
  const capped=(value,max,otherwise=0)=>Number.isInteger(value)?Math.max(0,Math.min(max,value)):otherwise;
  const cargo={};
  let space=MARKET_LIMIT;
  for(const good of MARKET_GOODS){
    cargo[good.id]=capped(saved?.cargo?.[good.id],space);
    space-=cargo[good.id];
  }
  const districtAmounts=(source,max)=>Object.fromEntries(MARKET_DISTRICTS.map(id=>[id,
    Object.fromEntries(MARKET_GOODS.map(g=>[g.id,capped(source?.[id]?.[g.id],max,max)])),
  ]));
  return {cargo,stock:districtAmounts(saved?.stock,MARKET_STOCK),demand:districtAmounts(saved?.demand,MARKET_DEMAND),
    cycle:Number.isSafeInteger(saved?.cycle) && saved.cycle>=0 ? saved.cycle%48 : 0};
}

const streetMarket=()=>wardrobe.career.market;
function marketCargoCount(){
  return Object.values(streetMarket().cargo).reduce((n,amount)=>n+amount,0);
}
function marketQuote(district,good){
  const {cycle}=streetMarket();
  const index=MARKET_DISTRICTS.indexOf(district);
  const turn=cycle%2;
  const fluctuation=(cycle*5+(MARKET_GOODS.indexOf(good)+1)*3+index*5)%7-3;
  const buy=good.prices[index^turn]+fluctuation;
  return {buy,sell:buy-4};
}
let marketTimer=MARKET_SECONDS;
function updateStreetMarket(dt){
  // Keep quotes steady while players read a menu or choose a quantity.
  if(inShop || careerView || garageVisible() || document.getElementById('start').style.display!=='none') return;
  marketTimer-=dt;
  if(marketTimer>0) return;
  marketTimer=MARKET_SECONDS;
  const prev=streetMarket();
  wardrobe.career.market=loadStreetMarket({cargo:prev.cargo,cycle:(prev.cycle+1)%48});
  saveWardrobe();
}
function marketLimits(district,good,side){
  const data=streetMarket(), id=good.id, quote=marketQuote(district,good);
  return side==='buy'
    ? Math.min(data.stock[district][id],MARKET_LIMIT-marketCargoCount(),Math.floor(wardrobe.credits/quote.buy))
    : Math.min(data.cargo[id],data.demand[district][id]);
}
function marketTrade(district,good,side,count){
  const crew=nearbyCrew();
  if(side!=='buy' && side!=='sell') return false;
  if(careerView!=='market' || crew?.id!==district || report?.state==='pursuit') return false;
  if(!Number.isInteger(count) || count<1 || count>marketLimits(district,good,side)) return false;
  const data=streetMarket(), id=good.id, quote=marketQuote(district,good);
  if(side==='buy'){
    data.stock[district][id]-=count;
    data.cargo[id]+=count;
    wardrobe.credits-=count*quote.buy;
  } else {
    data.demand[district][id]-=count;
    data.cargo[id]-=count;
    wardrobe.credits+=count*quote.sell;
  }
  saveWardrobe();
  return true;
}
function seizeMarketCargo(){
  const count=marketCargoCount();
  for(const good of MARKET_GOODS) streetMarket().cargo[good.id]=0;
  return count;
}

function renderMarketTradeControls(row,crew,good){
  const controls=document.createElement('div');
  controls.className='marketControls';
  const selected=document.createElement('span');
  selected.setAttribute('aria-live','polite');
  let quantity=1;
  const update=()=>{
    selected.textContent=`Qty ${quantity}`;
    less.disabled=quantity<=1;
    more.disabled=quantity>=MARKET_LIMIT;
    buy.disabled=quantity>marketLimits(crew.id,good,'buy');
    sell.disabled=quantity>marketLimits(crew.id,good,'sell');
    const value=marketQuote(crew.id,good);
    buy.textContent=`Buy · £${quantity*value.buy}`;
    sell.textContent=`Sell · £${quantity*value.sell}`;
  };
  const move=change=>{ quantity+=change;update(); };
  const less=careerButton(controls,'−',()=>move(-1));
  less.setAttribute('aria-label',`Decrease ${good.name} quantity`);
  controls.append(selected);
  const more=careerButton(controls,'+',()=>move(1));
  more.setAttribute('aria-label',`Increase ${good.name} quantity`);
  const submit=side=>{
    if(marketTrade(crew.id,good,side,quantity)) showStreetMarket(crew,good.id);
  };
  const buy=careerButton(controls,'Buy',()=>submit('buy'));
  const sell=careerButton(controls,'Sell',()=>submit('sell'));
  row.append(controls);
  update();
}
function showStreetMarket(crew,updated=null){
  if(nearbyCrew()?.id!==crew.id || report?.state==='pursuit') return;
  if(!careerModal(`${crew.name} · Street market`,'market')) return;
  const data=streetMarket(), other=rivalCrew(crew.id);
  careerRow(`£${wardrobe.credits} · Bag ${marketCargoCount()}/${MARKET_LIMIT}`,
    'Contraband prices and stock change between market rounds. Police take your bag if you pull over and settle a pursuit.');
  const back=careerButton(careerContent,'Back to contact',()=>showCrew(crew));
  back.classList.add('marketBack');
  let updatedRow;
  for(const good of MARKET_GOODS){
    const here=marketQuote(crew.id,good), there=marketQuote(other.id,good);
    const row=careerRow(good.name,
      `Buy £${here.buy} / sell £${here.sell} each · Stock ${data.stock[crew.id][good.id]} · Buyer needs ${data.demand[crew.id][good.id]} · Carrying ${data.cargo[good.id]}`);
    const note=document.createElement('p');
    note.textContent=`${other.name} pays £${there.sell} each (needs ${data.demand[other.id][good.id]})`;
    row.append(note);
    renderMarketTradeControls(row,crew,good);
    if(updated===good.id) updatedRow=row;
  }
  if(updatedRow){
    updatedRow.scrollIntoView({block:'nearest',behavior:'instant'});
    updatedRow.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
}
function addStreetMarketDispatch(){
  const row=careerRow('Street market','Visit either crew contact to buy or sell contraband. Compare their prices before committing your cash.');
  for(const crew of CREWS){
    careerButton(row,crew.name,()=>{ closeCareerPanel();toggleCareerMap(crew); });
  }
}
