const CAREER_DESK = {x:-59,z:5.8};
const CAREER_VEHICLES = [
  {id:'pickup', jobs:0, price:0}, {id:'mini', jobs:2, price:130},
  {id:'hatch', jobs:3, price:180}, {id:'auditt', jobs:5, price:360},
];
const CAREER_ROUTES = [
  {id:'parts-depot', kind:'delivery', name:'Workshop parts', truck:'transit', pickup:[-57,-14], drop:[29,-68], pay:75},
  {id:'parts-shops', kind:'delivery', name:'Shop supplies', truck:'transit', pickup:[-57,-14], drop:[-12,-25], pay:82},
  {id:'parts-market', kind:'delivery', name:'Market stock', truck:'transit', pickup:[-57,-14], drop:[73,73], pay:105},
  {id:'fare-castle', kind:'taxi', name:'Castle Hill fare', truck:'taxi', pickup:[72,29], drop:[54.7,-56], pay:72},
  {id:'works-tools', contact:'workshop', kind:'delivery',name:'Tools for Ravi',truck:'transit',pickup:[-57,-14],drop:[26,-46],pay:95},
  {id:'works-panels', contact:'workshop', kind:'delivery',name:'Body panels for the workshop',truck:'transit',pickup:[73,73],drop:[26,-46],pay:120},
  {id:'cafe-stock', contact:'cafe', kind:'delivery',name:'Canal Cup supplies',truck:'transit',pickup:[73,73],drop:[25,73.5],pay:82},
  {id:'cafe-round', contact:'cafe', kind:'delivery',name:'The café lunch run',truck:'transit',pickup:[25,73.5],drop:[29,-68],pay:100},
  {id:'fare-threads', kind:'taxi', name:'A ride to Threads', truck:'taxi', pickup:[85.3,52], drop:[-14,19.3], pay:80},
];
CAREER_ROUTES.push(...missionRoutes);
const VENUES=[
  {id:'safehouse',name:'Toll End Safehouse',paint:0x627777,ox:414,oz:300},
  {id:'workshop',name:'Hurst Works',contact:'Ravi · Mechanic',paint:0x548586,ox:338,oz:300},
  {id:'cafe',name:'Canal Cup',contact:'Jo · Café owner',paint:0xb46843,ox:376,oz:300},
  {id:'docks',name:'East Docks Dispatch',contact:'Ellis · Dock dispatcher',kind:'office',greeting:'The yard works around the tide. Check the board for the next run.',paint:0x51737d,ox:338,oz:332},
  {id:'market-rank',name:'Crown Taxi Rank',contact:'Nina · Rank operator',kind:'office',greeting:'There is usually a fare waiting at the square.',paint:0x9e6c4f,ox:376,oz:332},
  {id:'quarry',name:'Beacon Quarry Works',contact:'Isha · Workshop foreman',kind:'office',greeting:'The track is open. Watch the bends above the reservoir.',paint:0x7e795d,ox:414,oz:332},
  {id:'market-flat',name:'Market Flat',kind:'safehouse',unlock:'market-meter',paint:0x766574,ox:452,oz:332},
];
const TRIALS=[
  {id:'depot-sprint',name:'Depot Sprint',gates:[[-37,0],[-30,-22],[-12,-30],[10,-8],[15,24]]},
  {id:'beacon-hillclimb',name:'Beacon Hillclimb',unlock:'quarry-supply',start:[137,128],gates:[[158,126],[186,143],[207,174],[234,191],[234,219],[207,222]]},
  {id:'canal-loop',name:'Canal Run',gates:[[-30,17],[-12,24],[10,59],[30,78],[50,56],[72,24]]},
];
const LOCAL_JOBS={
  workshop:['works-tools','works-panels'],
  cafe:['cafe-stock','cafe-round'],
};
