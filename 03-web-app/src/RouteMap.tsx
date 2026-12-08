import { useEffect, useRef, useState } from 'react';
import { MallMap, type MallMapProps } from '@never-lose-it/mall-3d/map';

/** Drive the existing renderer's public progress prop, so pause and floor transitions agree. */
export function RouteMap({
  playing,
  step,
  replay,
  onSegmentEnd,
  ...props
}: MallMapProps & { playing: boolean; step: number; replay: number; onSegmentEnd: () => void }) {
  const [progress, setProgress] = useState(0);
  const current = useRef(0);
  const end = useRef(onSegmentEnd);
  end.current = onSegmentEnd;
  useEffect(() => {
    current.current = 0;
    setProgress(0);
  }, [props.route, step, replay]);
  useEffect(() => {
    const segment = props.route?.segments[step];
    if (!segment || !playing) return;
    let frame = 0,
      last = performance.now(),
      paint = last;
    const duration = Math.max((segment.distanceMetres ?? 25) / 9.5, 2.6) * 1000;
    function tick(now: number) {
      // A hidden tab must not skip the visitor past multiple floors.
      const delta = document.visibilityState === 'hidden' ? 0 : Math.min(now - last, 80);
      last = now;
      current.current = Math.min(1, current.current + delta / duration);
      if (now - paint > 40 || current.current === 1) {
        setProgress(current.current);
        paint = now;
      }
      if (current.current === 1) {
        end.current();
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [props.route, step, replay, playing]);
  return <MallMap {...props} routeProgress={props.route ? progress : undefined} />;
}
