'use client';

import { type RefObject, useEffect } from 'react';

/**
 * Ties a horizontal row to the page scroll on wide screens: as the section travels up the viewport,
 * the row slides from its first card to its last, with no scrollbar to find. The section gets
 * `data-scroll-episodes` while this is active so its CSS can switch the row to overflow: hidden.
 * Phones, narrow windows and reduced motion keep an ordinary swipeable row.
 */
export function useScrollLinkedRow(sectionRef: RefObject<HTMLElement | null>, rowRef: RefObject<HTMLElement | null>, items: number) {
  useEffect(() => {
    const container = sectionRef.current;
    const track = rowRef.current;
    if (!container || !track) return;

    const canAnimate = window.matchMedia('(min-width: 900px) and (prefers-reduced-motion: no-preference)');
    let frame = 0;
    let travel = 0;
    let overflow = 0;
    let start = 0;

    const elapsed = () => start - container.getBoundingClientRect().top;
    const rowPosition = (distance: number) => Math.max(0, Math.min(1, distance / travel)) * overflow;

    const update = () => {
      frame = 0;
      if (!travel) return;
      track.scrollLeft = rowPosition(elapsed());
    };
    const onScroll = () => {
      if (!frame && travel) frame = requestAnimationFrame(update);
    };
    const measure = () => {
      container.toggleAttribute('data-scroll-episodes', canAnimate.matches);
      overflow = track.scrollWidth - track.clientWidth;
      // Start with the whole row in view and finish before it reaches the header.
      start = window.innerHeight - container.offsetHeight;
      const distance = start - Math.max(80, window.innerHeight * 0.18);
      travel = canAnimate.matches && overflow > 1 && distance >= 120 ? distance : 0;
      container.toggleAttribute('data-scroll-episodes', travel > 0);
      if (travel) onScroll();
      else track.scrollLeft = 0;
    };
    // Keyboard users tabbing along the row: scroll the page so the focused card comes into view.
    const keepFocusVisible = (event: FocusEvent) => {
      if (!travel || !(event.target instanceof HTMLElement) || !event.target.matches(':focus-visible')) return;
      const bounds = track.getBoundingClientRect();
      const card = event.target.getBoundingClientRect();
      const left = card.left - bounds.left + track.scrollLeft;
      const right = left + card.width;
      const distance = elapsed();
      const scrollLeft = rowPosition(distance);
      const target = Math.max(right - track.clientWidth + 8, Math.min(scrollLeft, left - 8));
      if (target !== scrollLeft) window.scrollBy({ top: (target / overflow) * travel - distance, behavior: 'instant' });
      onScroll();
    };

    const resize = new ResizeObserver(measure);
    resize.observe(track);
    canAnimate.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', onScroll, { passive: true });
    track.addEventListener('focusin', keepFocusVisible);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      canAnimate.removeEventListener('change', measure);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', onScroll);
      track.removeEventListener('focusin', keepFocusVisible);
      container.removeAttribute('data-scroll-episodes');
    };
  }, [sectionRef, rowRef, items]);
}
