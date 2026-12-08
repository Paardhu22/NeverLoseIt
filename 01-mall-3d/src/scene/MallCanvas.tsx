import {useRef} from 'react';
import {MapHtmlTarget} from './MapHtml';
import { Canvas } from '@react-three/fiber';
import { MallScene, type MallSceneProps } from './MallScene';

export default function MallCanvas({onContextLost, ...props}: MallSceneProps & {onContextLost:()=>void}) {
  const labels=useRef<HTMLDivElement>(null);
  return (
    <>
    <div ref={labels} style={{position:'absolute',inset:0,pointerEvents:'none',zIndex:2}}/>
    <Canvas
      orthographic
      shadows
      dpr={[1, 1.5]}
      style={{ width: '100%', height: '100%', display: 'block', background: '#000000' }}
      camera={{
        near: -200,
        far: 500,
        zoom: 6,
        position: [props.floor.width / 2 + 18, 110, props.floor.depth / 2 + 64],
      }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.setClearColor('#000000', 1);
        gl.domElement.addEventListener(
          'webglcontextlost',
          (event) => {
            event.preventDefault();
            onContextLost();
          },
          { once: true },
        );
      }}
    >
      <MapHtmlTarget.Provider value={labels}>
        <MallScene {...props}/>
      </MapHtmlTarget.Provider>
    </Canvas>
    </>
  );
}
