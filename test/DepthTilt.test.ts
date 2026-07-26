import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DepthTilt, { depthTiltDefaults, initDepthTilt } from "../src";

class MockMediaQueryList extends EventTarget implements MediaQueryList {
  readonly media: string;
  matches: boolean;
  onchange: ((this: MediaQueryList, event: MediaQueryListEvent) => unknown) | null = null;

  constructor(media: string, matches: boolean) {
    super();
    this.media = media;
    this.matches = matches;
  }

  setMatches(matches: boolean): void {
    if (this.matches === matches) return;
    this.matches = matches;
    this.dispatchEvent(new Event("change"));
  }

  addListener(listener: ((this: MediaQueryList, event: MediaQueryListEvent) => unknown) | null): void {
    if (listener) this.addEventListener("change", listener as EventListener);
  }

  removeListener(listener: ((this: MediaQueryList, event: MediaQueryListEvent) => unknown) | null): void {
    if (listener) this.removeEventListener("change", listener as EventListener);
  }
}

const instances: DepthTilt[] = [];
const frames = new Map<number, FrameRequestCallback>();
const mediaQueries = new Map<string, MockMediaQueryList>();
let frameId = 0;
let frameTime = 0;

const media = (query: string): MockMediaQueryList => {
  const result = mediaQueries.get(query) ?? new MockMediaQueryList(query, false);
  mediaQueries.set(query, result);
  return result;
};

const flushFrames = (limit = 240): void => {
  let count = 0;
  while (frames.size && count < limit) {
    const callbacks = [...frames.values()];
    frames.clear();
    frameTime += 16.667;
    for (const callback of callbacks) callback(frameTime);
    count += 1;
  }
};

const makeCard = (markup = `<div data-depth="-20"></div><h3 data-depth="35">Title</h3>`): HTMLElement => {
  const card = document.createElement("article");
  card.setAttribute("data-depth-tilt", "");
  card.innerHTML = markup;
  document.body.appendChild(card);
  vi.spyOn(card, "getBoundingClientRect").mockReturnValue({
    x: 10,
    y: 20,
    left: 10,
    top: 20,
    right: 210,
    bottom: 120,
    width: 200,
    height: 100,
    toJSON: () => ({}),
  });
  return card;
};

beforeEach(() => {
  document.body.innerHTML = "";
  frames.clear();
  mediaQueries.clear();
  frameId = 0;
  frameTime = 0;

  vi.stubGlobal("matchMedia", media);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = ++frameId;
    frames.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
});

afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy();
  vi.unstubAllGlobals();
});

describe("DepthTilt", () => {
  it("mounts with no stylesheet and applies depth to child layers", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card);
    instances.push(tilt);

    expect(tilt.active).toBe(true);
    expect(card.hasAttribute("data-depth-tilt-mounted")).toBe(true);
    expect(card.classList.contains("depth-tilt")).toBe(true);
    expect(card.style.transformStyle).toBe("preserve-3d");
    expect(card.style.transform).toContain("perspective(900px)");
    expect(card.style.getPropertyValue("--depth-tilt-rotate-x")).toBe("0.000deg");
    expect(card.querySelector<HTMLElement>('[data-depth="-20"]')?.style.transform).toContain(
      "translate3d(0, 0, -20px)",
    );
    expect(card.querySelector<HTMLElement>('[data-depth="35"]')?.style.transform).toContain(
      "translate3d(0, 0, 35px)",
    );
    expect(depthTiltDefaults.maxTilt).toBe(14);
  });

  it("starts from the default selector and reads public data attributes", () => {
    const card = makeCard();
    card.dataset.depthTiltMax = "10";
    card.setAttribute("data-depth-tilt-glare", "");
    card.setAttribute("data-depth-tilt-sheen", "");
    const tilt = new DepthTilt();
    instances.push(tilt);

    expect(tilt.element).toBe(card);
    expect(card.querySelector("[data-depth-tilt-glare-layer]")).not.toBeNull();
    expect(card.querySelector("[data-depth-tilt-sheen-layer]")).not.toBeNull();

    card.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 70,
        pointerType: "mouse",
      }),
    );
    flushFrames();
    expect(card.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("10.000deg");
  });

  it("maps pointer position to limited rotations and public CSS variables", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card, { spring: false, maxTilt: 12 });
    instances.push(tilt);

    card.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 20,
        pointerType: "mouse",
      }),
    );

    expect(card.style.getPropertyValue("--depth-tilt-rotate-x")).toBe("12.000deg");
    expect(card.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("12.000deg");
    expect(card.style.getPropertyValue("--depth-tilt-pointer-x")).toBe("100.000%");
    expect(card.style.getPropertyValue("--depth-tilt-pointer-y")).toBe("0.000%");
    expect(card.style.transform).toContain("rotateX(12.000deg)");
    expect(card.style.transform).toContain("rotateY(12.000deg)");
  });

  it("springs toward the pointer and softly returns after leave", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card);
    instances.push(tilt);

    card.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 70,
        pointerType: "mouse",
      }),
    );
    flushFrames(8);

    expect(Number.parseFloat(card.style.getPropertyValue("--depth-tilt-rotate-y"))).toBeGreaterThan(0);

    card.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
    flushFrames();

    expect(card.style.getPropertyValue("--depth-tilt-rotate-x")).toBe("0.000deg");
    expect(card.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("0.000deg");
    expect(card.style.getPropertyValue("--depth-tilt-scale")).toBe("1.00000");
    expect(frames.size).toBe(0);
  });

  it("supports scale, lift, axis limits, and reversed motion", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card, {
      spring: false,
      scale: 1.08,
      lift: 18,
      axis: "y",
      reverse: true,
    });
    instances.push(tilt);

    card.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 20,
        pointerType: "mouse",
      }),
    );

    expect(card.style.getPropertyValue("--depth-tilt-rotate-x")).toBe("0.000deg");
    expect(card.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("-14.000deg");
    expect(card.style.getPropertyValue("--depth-tilt-scale")).toBe("1.08000");
    expect(card.style.getPropertyValue("--depth-tilt-lift")).toBe("18.000px");
  });

  it("keeps glare opt-in and moves it with inherited pointer variables", () => {
    const plainCard = makeCard();
    const plain = new DepthTilt(plainCard, { spring: false });
    instances.push(plain);
    expect(plainCard.querySelector("[data-depth-tilt-glare-layer]")).toBeNull();

    const glareCard = makeCard();
    const glare = new DepthTilt(glareCard, {
      spring: false,
      glare: { opacity: 0.4, color: "white", size: 65 },
    });
    instances.push(glare);
    const overlay = glareCard.querySelector<HTMLElement>("[data-depth-tilt-glare-layer]");

    expect(overlay).not.toBeNull();
    expect(overlay?.style.zIndex).toBe("");
    expect(overlay?.style.transform).toBe("translate3d(0, 0, 0.1px)");
    expect(overlay?.style.background).toContain("var(--depth-tilt-pointer-x)");
    expect(overlay?.style.background).toContain("white");

    glareCard.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 160,
        clientY: 45,
        pointerType: "mouse",
      }),
    );
    expect(glareCard.style.getPropertyValue("--depth-tilt-glare-opacity")).toBe("0.4000");
  });

  it("supports an independent directional surface sheen", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card, {
      spring: false,
      glare: true,
      sheen: {
        opacity: 0.36,
        color: "rgba(180, 220, 255, 0.8)",
        width: 40,
      },
    });
    instances.push(tilt);
    const sheen = card.querySelector<HTMLElement>("[data-depth-tilt-sheen-layer]");

    expect(card.querySelector("[data-depth-tilt-glare-layer]")).not.toBeNull();
    expect(sheen).not.toBeNull();
    expect(sheen?.style.zIndex).toBe("");
    expect(sheen?.style.transform).toBe("translate3d(0, 0, 0.2px)");
    expect(sheen?.style.backgroundImage).toContain("--depth-tilt-sheen-angle");
    expect(sheen?.style.backgroundPosition).toContain("--depth-tilt-pointer-x");

    card.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 180,
        clientY: 40,
        pointerType: "mouse",
      }),
    );

    expect(card.style.getPropertyValue("--depth-tilt-sheen-opacity")).toBe("0.3600");
    expect(card.style.getPropertyValue("--depth-tilt-sheen-angle")).not.toBe("0deg");
  });

  it("ignores touch by default while accepting pen and mouse pointers", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card, { spring: false });
    instances.push(tilt);

    card.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 20,
        pointerType: "touch",
      }),
    );
    expect(card.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("0.000deg");
    expect(card.getAttribute("data-depth-tilt-pointer")).toBeNull();

    card.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 20,
        pointerType: "pen",
      }),
    );
    expect(card.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("14.000deg");
    expect(card.getAttribute("data-depth-tilt-pointer")).toBe("pen");
  });

  it("supports disabled and instant reduced-motion fallbacks", () => {
    media("(prefers-reduced-motion: reduce)").setMatches(true);
    const disabledCard = makeCard();
    const disabled = new DepthTilt(disabledCard);
    instances.push(disabled);

    disabledCard.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 20,
        pointerType: "mouse",
      }),
    );
    expect(disabled.disabled).toBe(true);
    expect(disabledCard.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("0.000deg");

    const instantCard = makeCard();
    const instant = new DepthTilt(instantCard, { reducedMotionBehavior: "instant" });
    instances.push(instant);
    instantCard.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 20,
        pointerType: "mouse",
      }),
    );
    expect(instant.disabled).toBe(false);
    expect(instantCard.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("14.000deg");
    expect(frames.size).toBe(0);
  });

  it("updates options with deep feature merging", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card, {
      spring: { stiffness: 220, damping: 30 },
      glare: { opacity: 0.5, color: "red" },
    });
    instances.push(tilt);

    tilt.update({
      spring: { damping: 26 },
      glare: { size: 72 },
      maxTilt: 20,
    });
    const overlay = card.querySelector<HTMLElement>("[data-depth-tilt-glare-layer]");

    expect(overlay?.style.background).toContain("red");
    expect(overlay?.style.background).toContain("72%");
    card.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 70,
        pointerType: "mouse",
      }),
    );
    flushFrames();
    expect(card.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("20.000deg");
  });

  it("refreshes layers added after initialization", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card);
    instances.push(tilt);
    const lateLayer = document.createElement("span");
    lateLayer.dataset.depth = "48";
    card.appendChild(lateLayer);

    tilt.refresh();
    expect(lateLayer.style.transform).toContain("translate3d(0, 0, 48px)");
    expect(lateLayer.style.getPropertyValue("--depth-tilt-depth")).toBe("48px");
  });

  it("initializes collections and reads declarative overrides", () => {
    const first = makeCard();
    first.dataset.depthTiltMax = "9";
    first.setAttribute("data-depth-tilt-glare", "");
    first.setAttribute("data-depth-tilt-sheen", "");
    const second = makeCard();

    const created = initDepthTilt("[data-depth-tilt]", { spring: false });
    instances.push(...created);

    expect(created).toHaveLength(2);
    expect(first.querySelector("[data-depth-tilt-glare-layer]")).not.toBeNull();
    expect(first.querySelector("[data-depth-tilt-sheen-layer]")).not.toBeNull();
    first.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 70,
        pointerType: "mouse",
      }),
    );
    expect(first.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("9.000deg");
    expect(second.querySelector("[data-depth-tilt-glare-layer]")).toBeNull();
  });

  it("restores pre-existing inline styles and layer transforms on destroy", () => {
    const card = makeCard(`<span data-depth="30" style="transform: rotate(2deg)">Layer</span>`);
    card.classList.add("depth-tilt");
    card.style.transform = "translateX(4px)";
    card.style.position = "absolute";
    const layer = card.querySelector<HTMLElement>("[data-depth]")!;
    const tilt = new DepthTilt(card, { glare: true, sheen: true });

    tilt.destroy();

    expect(card.style.transform).toBe("translateX(4px)");
    expect(card.style.position).toBe("absolute");
    expect(card.classList.contains("depth-tilt")).toBe(true);
    expect(card.hasAttribute("data-depth-tilt-mounted")).toBe(false);
    expect(card.querySelector("[data-depth-tilt-glare-layer]")).toBeNull();
    expect(card.querySelector("[data-depth-tilt-sheen-layer]")).toBeNull();
    expect(layer.style.transform).toBe("rotate(2deg)");
    expect(layer.style.getPropertyValue("--depth-tilt-depth")).toBe("");
  });

  it("rejects invalid selectors and unsafe numeric options", () => {
    expect(() => new DepthTilt("[missing]")).toThrow(/not found/);
    const card = makeCard();
    expect(() => new DepthTilt(card, { perspective: 0 })).toThrow(/perspective/);
    expect(() => new DepthTilt(card, { axis: "z" as never })).toThrow(/axis/);
  });
});
