"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion, useTouchPrimary } from "./use-media-query";
import styles from "./welcome.module.css";

interface Dot {
  x: number;
  y: number;
  baseRadius: number;
  baseAlpha: number;
  currentScale: number;
  targetScale: number;
  currentAlpha: number;
  targetAlpha: number;
}

const GRID_SPACING = 18;
const BASE_DIAMOND_RADIUS = 1.7;
const HOVER_RADIUS = 90;
const MAX_HOVER_SCALE = 3;
const FAR_SCALE_FACTOR = 0.72;
const FAR_ALPHA_FACTOR = 0.55;
const HOVER_PEAK_ALPHA = 0.94;
const SETTLE_EPSILON = 0.004;
const EASE_SPEED = 12;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function deterministicHash(col: number, row: number): number {
  const hashed = ((col * 73856093) ^ (row * 19349663)) >>> 0;
  return (hashed % 1000) / 1000;
}

function resolveDiamondColor(canvas: HTMLCanvasElement): string {
  if (typeof window === "undefined") {
    return "currentColor";
  }
  const computed = window.getComputedStyle(canvas);
  const roleColor = computed.getPropertyValue("--color-primary").trim();
  if (roleColor) {
    return roleColor;
  }
  return computed.color || "currentColor";
}

function buildDots(width: number, height: number): Dot[] {
  if (width <= 0 || height <= 0) {
    return [];
  }

  const cols = Math.floor(width / GRID_SPACING);
  const rows = Math.floor(height / GRID_SPACING);
  const dots: Dot[] = [];

  for (let col = 0; col < cols; col += 1) {
    const x = width - (col + 0.5) * GRID_SPACING;
    if (x < 0) {
      continue;
    }
    const tx = x / width;

    for (let row = 0; row < rows; row += 1) {
      const y = height - (row + 0.5) * GRID_SPACING;
      if (y < 0) {
        continue;
      }
      const ty = y / height;

      // Fade density and opacity diagonally toward bottom-left; strongest sits at bottom-right.
      const leftCutoff = 0.42 - 0.3 * ty;
      const horizontalFade = smoothstep(leftCutoff, 1, tx);
      const verticalBias = 0.48 + 0.52 * ty;
      const strength = Math.pow(horizontalFade, 1.25) * verticalBias;

      if (strength < 0.03) {
        continue;
      }

      if (strength < 0.28) {
        const keepProbability = strength / 0.28;
        if (deterministicHash(col, row) > keepProbability) {
          continue;
        }
      }

      const baseRadius = BASE_DIAMOND_RADIUS * (0.65 + 0.35 * strength);
      const baseAlpha = 0.14 + 0.56 * strength;

      dots.push({
        x,
        y,
        baseRadius,
        baseAlpha,
        currentScale: 1,
        targetScale: 1,
        currentAlpha: baseAlpha,
        targetAlpha: baseAlpha,
      });
    }
  }

  return dots;
}

function drawDiamonds(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dpr: number,
  color: string,
  dots: readonly Dot[]
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color;

  for (let i = 0; i < dots.length; i += 1) {
    const dot = dots[i];
    if (!dot) {
      continue;
    }
    const radius = dot.baseRadius * dot.currentScale;
    if (radius <= 0.1 || dot.currentAlpha <= 0.005) {
      continue;
    }

    ctx.globalAlpha = dot.currentAlpha;
    ctx.beginPath();
    ctx.moveTo(dot.x, dot.y - radius);
    ctx.lineTo(dot.x + radius, dot.y);
    ctx.lineTo(dot.x, dot.y + radius);
    ctx.lineTo(dot.x - radius, dot.y);
    ctx.closePath();
    ctx.fill();
  }

  ctx.globalAlpha = 1;
}

export function DotGrid() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const isTouchPrimary = useTouchPrimary();

  const isStaticMode = prefersReducedMotion || isTouchPrimary;

  useEffect(() => {
    const maybeCanvas = canvasRef.current;
    if (!maybeCanvas) {
      return;
    }
    const maybeCtx = maybeCanvas.getContext("2d");
    if (!maybeCtx) {
      return;
    }
    const canvas: HTMLCanvasElement = maybeCanvas;
    const ctx: CanvasRenderingContext2D = maybeCtx;

    const host = canvas.closest("[data-dot-grid-host]") ?? canvas;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let diamondColor = resolveDiamondColor(canvas);
    let dots: Dot[] = [];
    let isVisible = true;
    let pointerX = 0;
    let pointerY = 0;
    let pointerActive = false;
    let rafId: number | null = null;
    let lastTimestamp: number | null = null;

    function applyTargets() {
      for (let i = 0; i < dots.length; i += 1) {
        const dot = dots[i];
        if (!dot) {
          continue;
        }
        if (!pointerActive || isStaticMode) {
          dot.targetScale = 1;
          dot.targetAlpha = dot.baseAlpha;
          continue;
        }

        const dx = dot.x - pointerX;
        const dy = dot.y - pointerY;
        const dist = Math.hypot(dx, dy);

        if (dist >= HOVER_RADIUS) {
          dot.targetScale = FAR_SCALE_FACTOR;
          dot.targetAlpha = dot.baseAlpha * FAR_ALPHA_FACTOR;
        } else {
          const normalized = 1 - dist / HOVER_RADIUS;
          const falloff = normalized * normalized * (3 - 2 * normalized);
          dot.targetScale =
            FAR_SCALE_FACTOR + (MAX_HOVER_SCALE - FAR_SCALE_FACTOR) * falloff;
          const fadedAlpha = dot.baseAlpha * FAR_ALPHA_FACTOR;
          dot.targetAlpha =
            fadedAlpha + (HOVER_PEAK_ALPHA - fadedAlpha) * falloff;
        }
      }
    }

    function hasUnsettledDots(): boolean {
      for (let i = 0; i < dots.length; i += 1) {
        const dot = dots[i];
        if (!dot) {
          continue;
        }
        if (
          Math.abs(dot.currentScale - dot.targetScale) > SETTLE_EPSILON ||
          Math.abs(dot.currentAlpha - dot.targetAlpha) > SETTLE_EPSILON
        ) {
          return true;
        }
      }
      return false;
    }

    function stopLoop() {
      if (rafId !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
      rafId = null;
      lastTimestamp = null;
    }

    function renderFrame(timestamp: number) {
      rafId = null;
      if (!isVisible || isStaticMode) {
        lastTimestamp = null;
        return;
      }

      const dtSeconds =
        lastTimestamp === null
          ? 1 / 60
          : Math.min(0.05, Math.max(0.001, (timestamp - lastTimestamp) / 1000));
      lastTimestamp = timestamp;

      const easeFactor = 1 - Math.exp(-EASE_SPEED * dtSeconds);
      let stillMoving = false;

      for (let i = 0; i < dots.length; i += 1) {
        const dot = dots[i];
        if (!dot) {
          continue;
        }
        const scaleDiff = dot.targetScale - dot.currentScale;
        const alphaDiff = dot.targetAlpha - dot.currentAlpha;

        if (
          Math.abs(scaleDiff) > SETTLE_EPSILON ||
          Math.abs(alphaDiff) > SETTLE_EPSILON
        ) {
          dot.currentScale += scaleDiff * easeFactor;
          dot.currentAlpha += alphaDiff * easeFactor;
          stillMoving = true;
        } else {
          dot.currentScale = dot.targetScale;
          dot.currentAlpha = dot.targetAlpha;
        }
      }

      drawDiamonds(ctx, width, height, dpr, diamondColor, dots);

      if (stillMoving) {
        scheduleFrame();
      } else {
        lastTimestamp = null;
      }
    }

    function scheduleFrame() {
      if (
        rafId !== null ||
        !isVisible ||
        isStaticMode ||
        typeof window.requestAnimationFrame !== "function"
      ) {
        return;
      }
      rafId = window.requestAnimationFrame(renderFrame);
    }

    function syncCanvasSize() {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = Math.round(rect.width || canvas.clientWidth);
      const nextHeight = Math.round(rect.height || canvas.clientHeight);
      const nextDpr = window.devicePixelRatio || 1;

      if (nextWidth <= 0 || nextHeight <= 0) {
        return;
      }

      if (nextWidth !== width || nextHeight !== height || nextDpr !== dpr) {
        width = nextWidth;
        height = nextHeight;
        dpr = nextDpr;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        dots = buildDots(width, height);
        applyTargets();
      }

      diamondColor = resolveDiamondColor(canvas);
      drawDiamonds(ctx, width, height, dpr, diamondColor, dots);
    }

    syncCanvasSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof window.ResizeObserver === "function") {
      resizeObserver = new window.ResizeObserver(() => {
        syncCanvasSize();
      });
      resizeObserver.observe(canvas);
    }

    const handleWindowResize = () => {
      syncCanvasSize();
    };
    window.addEventListener("resize", handleWindowResize);

    const handleColorSchemeChange = () => {
      diamondColor = resolveDiamondColor(canvas);
      drawDiamonds(ctx, width, height, dpr, diamondColor, dots);
    };
    const colorSchemeQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    colorSchemeQuery?.addEventListener("change", handleColorSchemeChange);

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof window.IntersectionObserver === "function") {
      intersectionObserver = new window.IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) {
            return;
          }
          isVisible = entry.isIntersecting;
          if (!isVisible) {
            stopLoop();
          } else if (!isStaticMode && hasUnsettledDots()) {
            scheduleFrame();
          }
        },
        { threshold: 0.05 }
      );
      intersectionObserver.observe(canvas);
    }

    const handlePointerMove = (event: Event) => {
      if (isStaticMode) {
        return;
      }
      const pointerEvent = event as PointerEvent;
      if (pointerEvent.pointerType === "touch") {
        return;
      }
      const rect = canvas.getBoundingClientRect();
      pointerX = pointerEvent.clientX - rect.left;
      pointerY = pointerEvent.clientY - rect.top;
      pointerActive = true;
      applyTargets();
      if (hasUnsettledDots()) {
        scheduleFrame();
      }
    };

    const handlePointerLeave = () => {
      if (isStaticMode || !pointerActive) {
        return;
      }
      pointerActive = false;
      applyTargets();
      if (hasUnsettledDots()) {
        scheduleFrame();
      }
    };

    if (!isStaticMode) {
      host.addEventListener("pointermove", handlePointerMove);
      host.addEventListener("pointerleave", handlePointerLeave);
    }

    return () => {
      stopLoop();
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener("resize", handleWindowResize);
      colorSchemeQuery?.removeEventListener("change", handleColorSchemeChange);
      if (!isStaticMode) {
        host.removeEventListener("pointermove", handlePointerMove);
        host.removeEventListener("pointerleave", handlePointerLeave);
      }
    };
  }, [isStaticMode]);

  return (
    <div className={styles.dotGridLayer} aria-hidden="true">
      <canvas
        ref={canvasRef}
        className={styles.dotGridCanvas}
        aria-hidden="true"
      />
    </div>
  );
}
