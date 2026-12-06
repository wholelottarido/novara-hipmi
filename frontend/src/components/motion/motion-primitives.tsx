"use client";

import { inView, motion, stagger, useAnimate, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import type { CSSProperties, PropsWithChildren } from "react";
import { createElement, useEffect, useRef } from "react";

const easeOut = [0.22, 1, 0.36, 1] as const;

/*
 * Entrance animations are CSS keyframes (see globals.css) so the server HTML is
 * never hidden behind JavaScript and SSR/client markup is identical. The
 * prefers-reduced-motion media query disables them.
 */
export function PageEntrance({ children }: PropsWithChildren) {
  return <div className="page-entrance">{children}</div>;
}

export function HeroSequence({ children }: PropsWithChildren) {
  return <div className="hero-copy hero-sequence">{children}</div>;
}

export function HeroSequenceItem({ children, index }: PropsWithChildren<{ index: number }>) {
  return (
    <div className="hero-sequence-item" style={{ "--i": index } as CSSProperties}>
      {children}
    </div>
  );
}

type RevealVariant = "rise" | "stagger" | "clip" | "lines";

/**
 * Scroll-triggered reveal as progressive enhancement: content is visible in the
 * server HTML, for reduced-motion users and when JavaScript fails. Only elements
 * that start below the fold are hidden on the client (and marked
 * `data-reveal="pending"` so CSS accents can wait), then animated once they
 * enter the viewport.
 *
 * - rise:    the element fades and rises.
 * - stagger: direct children fade/rise one after another.
 * - clip:    the element wipes open from the bottom while its image settles.
 * - lines:   `[data-line]` spans (see SplitLines) slide up from a mask.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  variant = "rise",
  as: Tag = "div"
}: PropsWithChildren<{
  className?: string;
  delay?: number;
  variant?: RevealVariant;
  as?: "div" | "article" | "li" | "ol" | "ul";
}>) {
  const [scope, animate] = useAnimate<HTMLElement>();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const element = scope.current;
    if (!element || reduceMotion) return;
    if (element.getBoundingClientRect().top <= window.innerHeight * 0.92) return;

    const instant = { duration: 0 };
    const items = variant === "stagger" ? Array.from(element.children) : [];
    const lines = variant === "lines" ? Array.from(element.querySelectorAll<HTMLElement>("[data-line]")) : [];
    const media = variant === "clip" ? element.querySelector("img") : null;

    element.setAttribute("data-reveal", "pending");
    if (variant === "rise") void animate(element, { opacity: 0, y: 28 }, instant);
    if (variant === "stagger" && items.length) void animate(items, { opacity: 0, y: 24 }, instant);
    // Clip the inner image, never the observed element: Chromium's IntersectionObserver
    // honours clip-path, so a fully clipped target would never report as visible.
    if (variant === "clip" && media) void animate(media, { clipPath: "inset(100% 0% 0% 0%)", scale: 1.12 }, instant);
    if (variant === "lines") {
      if (lines.length) void animate(lines, { y: "105%" }, instant);
      const rest = Array.from(element.querySelectorAll<HTMLElement>("[data-reveal-fade]"));
      if (rest.length) void animate(rest, { opacity: 0, y: 12 }, instant);
    }

    return inView(
      element,
      () => {
        element.setAttribute("data-reveal", "shown");
        const ease = easeOut;
        if (variant === "rise") void animate(element, { opacity: 1, y: 0 }, { duration: 0.6, delay, ease });
        if (variant === "stagger" && items.length) {
          void animate(items, { opacity: 1, y: 0 }, { duration: 0.5, delay: stagger(0.08, { startDelay: delay }), ease });
        }
        if (variant === "clip" && media) {
          void animate(media, { clipPath: "inset(0% 0% 0% 0%)" }, { duration: 0.9, delay, ease });
          void animate(media, { scale: 1 }, { duration: 1.2, delay, ease });
        }
        if (variant === "lines") {
          if (lines.length) void animate(lines, { y: "0%" }, { duration: 0.75, delay: stagger(0.09, { startDelay: delay }), ease });
          const rest = Array.from(element.querySelectorAll<HTMLElement>("[data-reveal-fade]"));
          if (rest.length) void animate(rest, { opacity: 1, y: 0 }, { duration: 0.5, delay: delay + 0.25, ease });
        }
      },
      { amount: variant === "clip" ? 0.25 : 0.2 }
    );
  }, [animate, delay, reduceMotion, scope, variant]);

  return createElement(Tag, { ref: scope, className }, children);
}

/** Renders heading lines wrapped in masks so `Reveal variant="lines"` can slide them up. */
export function SplitLines({ lines }: { lines: ReadonlyArray<string | { text: string; className: string }> }) {
  return (
    <>
      {lines.map((line, index) => {
        const text = typeof line === "string" ? line : line.text;
        const className = typeof line === "string" ? undefined : line.className;
        return (
          <span className="line-mask" key={index}>
            <span className={["line-inner", className ?? ""].filter(Boolean).join(" ")} data-line>
              {text}
            </span>
          </span>
        );
      })}
    </>
  );
}

export function ParallaxLayer({
  children,
  className = "hero-art",
  entranceClassName = "hero-art-entrance",
  range = 22
}: PropsWithChildren<{ className?: string; entranceClassName?: string; range?: number }>) {
  const target = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ target, offset: ["start end", "end start"] });
  // Starts at 0 on both server and client to keep hydration identical.
  const parallaxY = useMotionValue(0);

  useMotionValueEvent(scrollYProgress, "change", (progress) => {
    parallaxY.set(reduceMotion ? 0 : range - progress * range * 2);
  });

  return (
    <motion.div ref={target} className={className} style={{ y: parallaxY }} aria-hidden="true">
      <div className={entranceClassName}>{children}</div>
    </motion.div>
  );
}
