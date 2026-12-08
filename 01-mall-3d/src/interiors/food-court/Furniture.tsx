import {Component, Suspense, useLayoutEffect, useMemo, useRef, type ReactNode} from 'react';
import {ASSET_CATALOG,ModelAsset} from '../../assets';
import {useGLTF} from '@react-three/drei';
import {Box3, Object3D, Vector3, type InstancedMesh} from 'three';
import type {FoodCourtAsset, FoodCourtLayout} from './layout';

class AssetBoundary extends Component<{children:ReactNode;fallback:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed ? this.props.fallback : this.props.children;}
}
function ImportedModel({asset,size}:{asset:FoodCourtAsset;size:[number,number,number]}) {
  const {scene}=useGLTF(asset.url!);
  const model=useMemo(()=>{
    const copy=scene.clone(true);copy.rotation.y=asset.rotationY ?? 0;
    const bounds=new Box3().setFromObject(copy), extent=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3());
    const scale=Math.min(size[0]/Math.max(extent.x,.001),size[1]/Math.max(extent.y,.001),size[2]/Math.max(extent.z,.001));
    const finalScale=scale*(asset.scale ?? 1);copy.scale.multiplyScalar(finalScale);copy.position.set(-center.x*finalScale,-bounds.min.y*finalScale,-center.z*finalScale);
    copy.traverse(object=>{object.castShadow=true;object.receiveShadow=true;});
    return copy;
  },[scene,asset.rotationY,asset.scale,size[0],size[1],size[2]]);
  return <primitive object={model}/>;
}
function FittedCatalogModel({asset,size}:{asset:FoodCourtAsset;size:[number,number,number]}) {
  const meta=ASSET_CATALOG[asset.catalogId!];
  const {scene}=useGLTF(meta.url);
  const fit=useMemo(()=>{
    const extent=new Box3().setFromObject(scene).getSize(new Vector3());
    const cos=Math.abs(Math.cos(asset.rotationY ?? 0)),sin=Math.abs(Math.sin(asset.rotationY ?? 0));
    return Math.min(size[0]/Math.max(extent.x*cos+extent.z*sin,.001),size[1]/Math.max(extent.y,.001),size[2]/Math.max(extent.z*cos+extent.x*sin,.001))/meta.defaultScale;
  },[scene,meta.defaultScale,asset.rotationY,...size]);
  return <ModelAsset id={asset.catalogId!} scale={fit*(asset.scale ?? 1)} rotationY={asset.rotationY}/>;
}
export function Furniture({asset,size,fallback}:{asset?:FoodCourtAsset;size:[number,number,number];fallback:ReactNode}) {
  if(!asset) return <>{fallback}</>;
  if(asset.catalogId) return <AssetBoundary key={asset.catalogId} fallback={fallback}><Suspense fallback={fallback}><FittedCatalogModel asset={asset} size={size}/></Suspense></AssetBoundary>;
  if(!asset.url) return <>{fallback}</>;
  return <AssetBoundary key={asset.url} fallback={fallback}><Suspense fallback={fallback}><ImportedModel asset={asset} size={size}/></Suspense></AssetBoundary>;
}
export function PlantFallback() {
  return <group><mesh position={[0,.35,0]} castShadow><cylinderGeometry args={[.58,.45,.7,10]}/><meshStandardMaterial color="#dad2c1" roughness={.85}/></mesh><mesh position={[0,.73,0]}><cylinderGeometry args={[.5,.5,.06,10]}/><meshStandardMaterial color="#514a37"/></mesh><mesh position={[0,1.15,0]}><cylinderGeometry args={[.035,.05,.9,6]}/><meshStandardMaterial color="#6c7451"/></mesh>{Array.from({length:9},(_,index)=><mesh key={index} position={[Math.sin(index*2.4)*.35,1.15+(index%3)*.28,Math.cos(index*2.4)*.35]} rotation={[.4,index*2.4,.5]} castShadow><coneGeometry args={[.3,.95,4]}/><meshStandardMaterial color={index%2 ? '#9ebc99' : '#789c7b'} roughness={.9}/></mesh>)}</group>;
}
export function TableFallback({color='#ded1bb'}:{color?:string}) {
  return <group><mesh position={[0,1.03,0]} castShadow receiveShadow><cylinderGeometry args={[1.18,1.18,.12,32]}/><meshStandardMaterial color={color} roughness={.7}/></mesh><mesh position={[0,.52,0]} castShadow><cylinderGeometry args={[.12,.18,.98,10]}/><meshStandardMaterial color="#55545b" metalness={.35} roughness={.6}/></mesh><mesh position={[0,.06,0]}><cylinderGeometry args={[.6,.6,.08,16]}/><meshStandardMaterial color="#55545b"/></mesh></group>;
}
type ChairPlacement={x:number;z:number;angle:number;tableId:string};
function chairPlacements(layout:FoodCourtLayout):ChairPlacement[] {
  return layout.tables.flatMap(table=>Array.from({length:table.seats},(_,index)=>{const angle=index*Math.PI*2/table.seats;return {tableId:table.id,x:table.position.x+Math.sin(angle)*1.9,z:table.position.z+Math.cos(angle)*1.9,angle};}));
}
function ChairInstances({places,part}:{places:ChairPlacement[];part:'seat'|'back'|'legs'}) {
  const ref=useRef<InstancedMesh>(null);
  const count=places.length*(part === 'legs' ? 4 : 1);
  useLayoutEffect(()=>{
    if(!ref.current)return;const object=new Object3D();let number=0;
    for(const place of places) for(let leg=0;leg<(part === 'legs' ? 4 : 1);leg++){
      let x=0,z=part === 'back' ? .34 : 0,y=part === 'back' ? .99 : .59;
      if(part === 'legs'){x=leg%2 ? .27 : -.27;z=leg>1 ? .27 : -.27;y=.29;}
      object.position.set(place.x+x*Math.cos(place.angle)+z*Math.sin(place.angle),y,place.z-x*Math.sin(place.angle)+z*Math.cos(place.angle));object.rotation.set(0,place.angle,0);object.updateMatrix();ref.current.setMatrixAt(number++,object.matrix);
    }
    ref.current.instanceMatrix.needsUpdate=true;ref.current.computeBoundingSphere();
  },[places,part]);
  return <instancedMesh ref={ref} args={[undefined,undefined,count]} castShadow receiveShadow><boxGeometry args={part === 'seat' ? [.8,.13,.78] : part === 'back' ? [.8,.72,.1] : [.07,.58,.07]}/><meshStandardMaterial color={part === 'legs' ? '#56535c' : '#c4b4cc'} roughness={.72}/></instancedMesh>;
}
export function DiningChairs({layout,onSelect}:{layout:FoodCourtLayout;onSelect?:(id:string)=>void}) {
  const places=useMemo(()=>chairPlacements(layout),[layout]);
  return layout.assets.chair ? <group>{places.map((place,index)=><group key={index} position={[place.x,0,place.z]} rotation={[0,place.angle,0]} onClick={event=>{event.stopPropagation();onSelect?.(place.tableId);}}><Furniture asset={layout.assets.chair} size={[.9,1.4,.9]} fallback={<mesh position={[0,.6,0]}><boxGeometry args={[.75,1.2,.75]}/><meshStandardMaterial color="#c4b4cc"/></mesh>}/></group>)}</group> : <group><ChairInstances places={places} part="seat"/><ChairInstances places={places} part="back"/><ChairInstances places={places} part="legs"/></group>;
}
