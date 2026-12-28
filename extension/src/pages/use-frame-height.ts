import { useEffect, useRef } from 'react';
import type { Surface } from '../shared/protocol';
import { tellFrame } from './extension-app';

/** What an open list of choices needs: it can't reach past the frame's edges. */
const CHOICES_HEIGHT = 440;

/** The frame's height, told to the page as what it shows changes. */
export function useFrameHeight(surface: Surface, token: string) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let told = -1;
    const report = () => {
      const own = element.getBoundingClientRect().height;
      const height = document.querySelector('[role=menu]') ? Math.max(own, CHOICES_HEIGHT) : own;
      if (height === told) return;
      told = height;
      tellFrame(surface, token, { type: 'resize', height });
    };
    const resized = new ResizeObserver(report);
    resized.observe(element);
    const opened = new MutationObserver(report);
    opened.observe(document.body, { childList: true, subtree: true });
    return () => {
      resized.disconnect();
      opened.disconnect();
    };
  }, [surface, token]);
  return ref;
}
