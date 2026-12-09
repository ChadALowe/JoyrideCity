// JSON is validated before being embedded in the standalone build.
const missionById=new Map(MISSION_CONTENT.map(m=>[m.id,m]));
const missionRoutes=[], missionRecoveryCalls=new Map();
for(const mission of MISSION_CONTENT){
  for(const [id,step] of Object.entries(mission.steps)){
    if(['ride','haul'].includes(step.type)) missionRoutes.push({
      id:step.route,mission:mission.id,step:id,missionType:step.type,kind:step.type==='ride'?'taxi':'delivery',name:step.title,
      truck:step.type==='ride'?'taxi':step.vehicle??'transit',
      pickup:mission.locations[step.pickup],drop:mission.locations[step.drop],pay:step.pay??0,
      passenger:step.passenger,pickupButton:step.pickupButton,dropButton:step.dropButton,
      onPickup:step.onPickup,onComplete:step.onComplete,
    });
    if(step.type==='recover'){
      const [x,z]=mission.locations[step.at];
      missionRecoveryCalls.set(step.call,{id:step.call,mission:mission.id,step:id,x,z,heading:step.heading,car:step.car,variant:step.variant,pay:step.pay??0});
    }
  }
}
