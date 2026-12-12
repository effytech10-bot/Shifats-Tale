"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

// three.js is only downloaded once the scene is actually needed.
const HeroScene = dynamic(() => import("./HeroScene"), {
  ssr: false,
  loading: () => null,
});

const INTERACTION_EVENTS = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

/**
 * Shows the decorative 3D scene without slowing down the first load:
 * - never on small screens or when the visitor prefers reduced motion
 * - only after the visitor first moves the mouse, scrolls, taps or types,
 *   so the page is usable before three.js starts
 * - only while the scene is on screen; it stops drawing when scrolled away
 */
export default function LazyHeroScene() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [allowed, setAllowed] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setAllowed(desktop.matches && !reducedMotion.matches);
    update();
    desktop.addEventListener("change", update);
    reducedMotion.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      reducedMotion.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    if (!allowed || interacted) return;
    const onInteract = () => setInteracted(true);
    INTERACTION_EVENTS.forEach((name) =>
      window.addEventListener(name, onInteract, { once: true, passive: true })
    );
    return () => {
      INTERACTION_EVENTS.forEach((name) => window.removeEventListener(name, onInteract));
    };
  }, [allowed, interacted]);

  useEffect(() => {
    const node = containerRef.current;
    if (!allowed || !node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { rootMargin: "200px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [allowed]);

  // Once shown, keep the scene mounted (it just pauses when off screen).
  const [mounted, setMounted] = useState(false);
  if (!mounted && allowed && interacted && inView) {
    setMounted(true);
  }

  return (
    <div ref={containerRef} className="w-full h-full">
      {allowed && mounted ? <HeroScene active={inView} /> : null}
    </div>
  );
}
