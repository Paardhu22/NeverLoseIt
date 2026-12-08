import {buildNavGraph, findRoute, type Mall, type Point} from '@never-lose-it/recovery-logic';

export type FoodCourtZone = {id:string;name:string;color:string;bounds:{x:number;z:number;width:number;depth:number};marker:Point};
export type FoodCourtTable = {id:string;label:string;position:Point;zoneId:string;seats:number};
export type FoodCourtRestaurant = {id:string;name:string;subtitle:string;color:string;position:Point;zoneId:string;menu?:string[];style?:'garden'|'sushi'|'oven'|'cafe'|'noodles'};
export type FoodCourtAsset = {url?:string;catalogId?:import('../../assets').AssetId;scale?:number;rotationY?:number};
export type FoodCourtAssets = Partial<Record<'table'|'chair'|'counter'|'plant'|'bench'|'register'|'bread',FoodCourtAsset>>;
export type FoodCourtLayout = {
  venueId:string;name:string;width:number;depth:number;
  zones:FoodCourtZone[];tables:FoodCourtTable[];restaurants:FoodCourtRestaurant[];
  plants:Point[];waitingBenches:Point[];assets:FoodCourtAssets;
};
export type FoodCourtSelection = {kind:'table'|'restaurant'|'zone';id:string;label:string;zoneId:string};

export function createFoodCourtLayout(options:{venueId?:string;name?:string;assets?:FoodCourtAssets} = {}):FoodCourtLayout {
  const venueId=options.venueId ?? 'f4-dining';
  const zones:FoodCourtZone[]=[
    {id:`${venueId}-zone-nw`,name:'Garden dining',color:'#b7c9ac',bounds:{x:-14,z:-3,width:21,depth:9},marker:{x:-25,z:-7}},
    {id:`${venueId}-zone-ne`,name:'Market dining',color:'#c5b9d8',bounds:{x:14,z:-3,width:21,depth:9},marker:{x:25,z:-7}},
    {id:`${venueId}-zone-sw`,name:'Terrace dining',color:'#e2bba9',bounds:{x:-14,z:10,width:21,depth:13},marker:{x:-25,z:17}},
    {id:`${venueId}-zone-se`,name:'Family dining',color:'#afc9d3',bounds:{x:14,z:10,width:21,depth:13},marker:{x:25,z:17}},
  ];
  let number=0;
  const tables=[-3,7,13].flatMap(z=>[-21,-14,-7,7,14,21].map(x=>{
    number+=1;const label=`T${String(number).padStart(2,'0')}`;
    return {id:`${venueId}-${label}`,label,position:{x,z},zoneId:zones[(z<2 ? 0 : 2)+(x>0 ? 1 : 0)].id,seats:4};
  }));
  const restaurants=[
    ['Sage & Grain','Bowls · Greens','#a8c1a0'],['Tokyo Bowl','Rice · Sushi','#c1b1d7'],['Forno','Pizza · Pasta','#d5a48e'],['Daily Brew','Coffee · Bakery','#d2c4a4'],['Noodle House','Noodles · Broth','#a7c5d0'],
  ].map(([name,subtitle,color],index)=>({id:`${venueId}-restaurant-${index+1}`,name,subtitle,color,position:{x:-20+index*10,z:-15},zoneId:zones[index<2 ? 0 : 1].id,style:(['garden','sushi','oven','cafe','noodles'] as const)[index],menu:[['Seasonal bowls','Fresh greens'],['Sushi rolls','Rice bowls'],['Wood-fired pizza','Fresh pasta'],['Coffee','Bakery'],['Noodle bowls','Broth & sides']][index]}));
  return {venueId,name:options.name ?? 'Lexus food court',width:54,depth:38,zones,tables,restaurants,
    plants:[{x:-25,z:-14},{x:25,z:-14},{x:-25,z:1},{x:25,z:1},{x:-25,z:10},{x:25,z:10}],
    waitingBenches:[{x:-15,z:-10},{x:15,z:-10}],assets:options.assets ?? {table:{catalogId:'tableRound'},chair:{catalogId:'chairModern'},counter:{catalogId:'kitchenCabinet'},plant:{catalogId:'pottedPlant'},bench:{catalogId:'benchCushion'},register:{catalogId:'cashRegister'},bread:{catalogId:'displayBread'}}};
}

/** Local wayfinding only. These virtual zones are NEVER registered as staffed backend checkpoints. */
export function foodCourtNavigation(layout:FoodCourtLayout) {
  const floorId=`${layout.venueId}-interior`;
  const local:Mall={id:floorId,name:layout.name,floors:[{
    id:floorId,label:layout.name,level:0,width:layout.width,depth:layout.depth,origin:'center',connectors:[],
    stores:[
      ...layout.tables.map(table=>({id:table.id,name:table.label,floorId,center:table.position,width:4.8,depth:4.8,entrance:{x:table.position.x,z:table.position.z+2.8}})),
      ...layout.restaurants.map(restaurant=>({id:restaurant.id,name:restaurant.name,floorId,center:restaurant.position,width:7.4,depth:3.4,entrance:{x:restaurant.position.x,z:restaurant.position.z+2.2}})),
      ...layout.plants.map((point,index)=>({id:`${floorId}-planter-${index}`,name:'Planter',floorId,center:point,width:1.7,depth:1.7})),
      ...layout.waitingBenches.map((point,index)=>({id:`${floorId}-bench-${index}`,name:'Waiting bench',floorId,center:point,width:4,depth:1.3})),
    ],
    checkpoints:layout.zones.map(zone=>({id:zone.id,name:zone.name,floorId,position:zone.marker})),
  }]};
  return buildNavGraph(local,{clearance:.2});
}
export function getFoodCourtRoute(graph:ReturnType<typeof foodCourtNavigation>,selection:FoodCourtSelection,zoneId=selection.zoneId) {
  return findRoute(graph,selection.kind === 'zone' ? {checkpointId:selection.id} : {storeId:selection.id},zoneId);
}
