import { useLayoutEffect, useRef, useState } from 'react';
import type { RinkView } from '../../../shared/types';
import { viewBoxFor } from '../rink/Rink';

/**
 * Measures the box the ice has to fit in and decides whether turning the rink 90° would make it
 * bigger (a full-length rink on a portrait phone). `override` lets the coach force either way.
 */
export function useFitRotation(view: RinkView, override: boolean | null = null, ready = true) {
  const ref = useRef<HTMLDivElement>(null);
  const [auto, setAuto] = useState(false);
  const [fit, setFit] = useState({ upright: 0, turned: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const [, , vw, vh] = viewBoxFor(view);
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      const upright = Math.min(width / vw, height / vh);
      const turned = Math.min(width / vh, height / vw);
      setAuto(turned > upright * 1.05);
      setFit((f) => (f.upright === upright && f.turned === turned ? f : { upright, turned }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, ready]);

  const rotated = override ?? auto;
  const pxPerFt = rotated ? fit.turned : fit.upright;
  return { ref, rotated, auto, pxPerFt, tokenScale: tokenScaleFor(pxPerFt) };
}

/**
 * How much to enlarge players and the puck so they stay big enough to read and grab with a finger
 * (about 13 px radius) when the rink is drawn small, as on a phone. Never shrinks them.
 */
export function tokenScaleFor(pxPerFt: number) {
  if (!pxPerFt) return 1;
  return Math.round(Math.min(1.7, Math.max(1, 13 / (2.9 * pxPerFt))) * 100) / 100;
}
