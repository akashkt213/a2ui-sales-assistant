import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";

/**
 * Animates from the last shown value to `target`. With reduced motion, or a
 * null target, it returns the target straight away.
 */
export function useCountUp(target: number | null, durationMs = 700): number | null {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  // Where the next animation starts: the last value actually drawn, so a
  // change mid-animation continues smoothly instead of jumping.
  const latest = useRef(0);

  useEffect(() => {
    if (target === null || reduced) {
      latest.current = target ?? latest.current;
      return;
    }
    const controls = animate(latest.current, target, {
      duration: durationMs / 1000,
      ease: "easeOut",
      onUpdate: (v) => {
        latest.current = v;
        setShown(v);
      },
    });
    return () => controls.stop();
  }, [target, reduced, durationMs]);

  return target === null || reduced ? target : shown;
}
