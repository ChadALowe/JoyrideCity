const CAREER_DESK = {x:-59,z:5.8};
const CAREER_VEHICLES = [
  {id:'pickup', jobs:0, price:0}, {id:'mini', jobs:2, price:130},
  {id:'hatch', jobs:3, price:180}, {id:'auditt', jobs:5, price:360},
];
const CAREER_ROUTES = [
  {id:'parts-depot', kind:'delivery', name:'Workshop parts', truck:'transit', pickup:[-57,-14], drop:[29,-68], pay:75},
  {id:'parts-shops', kind:'delivery', name:'Shop supplies', truck:'transit', pickup:[-57,-14], drop:[-12,-25], pay:82},
  {id:'parts-market', kind:'delivery', name:'Market stock', truck:'transit', pickup:[-57,-14], drop:[73,73], pay:105},
  {id:'fare-market', kind:'taxi', name:'A lift to the market', truck:'taxi', pickup:[28,-25], drop:[72,73], pay:65},
  {id:'fare-castle', kind:'taxi', name:'Castle Hill fare', truck:'taxi', pickup:[72,29], drop:[54.7,-56], pay:72},
  {id:'fare-threads', kind:'taxi', name:'A ride to Threads', truck:'taxi', pickup:[85.3,52], drop:[-14,19.3], pay:80},
];
