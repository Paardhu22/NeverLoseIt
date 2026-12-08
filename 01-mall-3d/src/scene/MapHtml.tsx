import {createContext, useContext, type ComponentProps, type RefObject} from 'react';
import {Html} from '@react-three/drei';

export const MapHtmlTarget = createContext<RefObject<HTMLDivElement | null> | undefined>(undefined);

export function MapHtml(props:ComponentProps<typeof Html>) {
  const portal=useContext(MapHtmlTarget);
  return <Html {...props} portal={portal?.current ? portal as RefObject<HTMLDivElement> : undefined}/>;
}
