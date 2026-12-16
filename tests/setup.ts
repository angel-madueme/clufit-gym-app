// no database
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

vi.mock("server-only", () => ({}));

function createMockCanvasContext(): Partial<CanvasRenderingContext2D> {
  return {
    fillStyle: "",
    globalAlpha: 1,
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
  };
}

function installCanvasGetContextMock() {
  const contextCache = new WeakMap<
    HTMLCanvasElement,
    Partial<CanvasRenderingContext2D>
  >();

  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    writable: true,
    value: function mockGetContext(
      this: HTMLCanvasElement,
      contextId: string
    ) {
      if (contextId !== "2d") {
        return null;
      }
      let existing = contextCache.get(this);
      if (!existing) {
        existing = createMockCanvasContext();
        contextCache.set(this, existing);
      }
      return existing as CanvasRenderingContext2D;
    },
  });
}

function installDefaultMatchMediaMock() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === "(min-width: 768px)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  installCanvasGetContextMock();
  installDefaultMatchMediaMock();
});

afterEach(() => {
  cleanup();
});
