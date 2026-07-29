import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DepthTilt, { depthTiltDefaults } from "../src";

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

const makeFlipCard = (): HTMLElement =>
  makeCard(`
    <section data-depth-tilt-front style="transform: translateX(2px)">
      <h3 data-depth="24">Front</h3>
      <button type="button">Action</button>
    </section>
    <section data-depth-tilt-back style="transform: translateX(3px)" aria-label="Back">
      <p data-depth="18">Back</p>
    </section>
  `);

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
    expect(
      card.querySelector<HTMLElement>('[data-depth="35"]')?.style.backfaceVisibility,
    ).toBe("hidden");
    expect(depthTiltDefaults.maxTilt).toBe(14);
    expect(depthTiltDefaults.spring).toMatchObject({
      stiffness: 160,
      damping: 9,
    });
    expect(depthTiltDefaults.flipTrigger).toBe("manual");
    expect(depthTiltDefaults.flipDuration).toBe(600);
  });

  it("starts every default-selector match and reads per-element data attributes", () => {
    const first = makeCard();
    const second = makeCard();
    first.dataset.depthTiltMax = "10";
    second.dataset.depthTiltMax = "6";
    const tilt = new DepthTilt();
    instances.push(tilt);

    expect(tilt.element).toBe(first);
    expect(tilt.elements).toEqual([first, second]);
    expect(first.hasAttribute("data-depth-tilt-mounted")).toBe(true);
    expect(second.hasAttribute("data-depth-tilt-mounted")).toBe(true);

    first.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 70,
        pointerType: "mouse",
      }),
    );
    second.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 70,
        pointerType: "mouse",
      }),
    );
    flushFrames();
    expect(first.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("10.000deg");
    expect(second.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("6.000deg");

    tilt.destroy();
    expect(first.hasAttribute("data-depth-tilt-mounted")).toBe(false);
    expect(second.hasAttribute("data-depth-tilt-mounted")).toBe(false);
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

  it("flips front and back faces through the public methods without external CSS", () => {
    const card = makeFlipCard();
    const front = card.querySelector<HTMLElement>("[data-depth-tilt-front]")!;
    const back = card.querySelector<HTMLElement>("[data-depth-tilt-back]")!;
    front.style.overflow = "hidden";
    const tilt = new DepthTilt(card, { flipDuration: 480 });
    instances.push(tilt);

    expect(tilt.flipped).toBe(false);
    expect(front.style.position).toBe("relative");
    expect(back.style.position).toBe("absolute");
    expect(front.style.backfaceVisibility).toBe("hidden");
    expect(front.style.overflow).toBe("clip");
    expect(front.style.transform).toBe("translateX(2px)");
    expect(back.style.transform).toContain("translateX(3px) rotateY(180deg)");
    const flipper = card.querySelector<HTMLElement>("[data-depth-tilt-flip-inner]")!;
    expect(flipper).not.toBeNull();
    expect(flipper.contains(front)).toBe(true);
    expect(flipper.contains(back)).toBe(true);
    expect(flipper.style.transform).toBe("rotateY(0deg)");
    expect(flipper.style.transition).toBe("none");
    expect(back.inert).toBe(true);
    expect(back.getAttribute("aria-hidden")).toBe("true");

    tilt.flip();
    expect(tilt.flipped).toBe(true);
    expect(card.hasAttribute("data-depth-tilt-flipped")).toBe(true);
    expect(front.style.transform).toBe("translateX(2px)");
    expect(back.style.transform).toContain("rotateY(180deg)");
    expect(flipper.style.transform).toBe("rotateY(180deg)");
    expect(front.inert).toBe(true);
    expect(back.inert).toBe(false);
    expect(flipper.style.transition).toContain("480ms");

    tilt.toggleFlip();
    expect(tilt.flipped).toBe(false);

    tilt.flip();
    tilt.unflip();
    expect(tilt.flipped).toBe(false);
  });

  it("supports declarative hover and click flip triggers", () => {
    const hoverCard = makeFlipCard();
    hoverCard.setAttribute("data-depth-tilt-flip", "hover");
    const hoverTilt = new DepthTilt(hoverCard);
    instances.push(hoverTilt);

    hoverCard.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" }));
    expect(hoverTilt.flipped).toBe(true);
    hoverCard.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
    expect(hoverTilt.flipped).toBe(false);

    const clickCard = makeFlipCard();
    clickCard.setAttribute("data-depth-tilt-flip", "click");
    const clickTilt = new DepthTilt(clickCard);
    instances.push(clickTilt);

    expect(clickCard.getAttribute("role")).toBe("button");
    expect(clickCard.tabIndex).toBe(0);
    expect(clickCard.getAttribute("aria-pressed")).toBe("false");
    clickCard.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clickTilt.flipped).toBe(true);
    expect(clickCard.getAttribute("aria-pressed")).toBe("true");
    clickCard.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clickTilt.flipped).toBe(false);

    clickCard.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clickTilt.flipped).toBe(false);
    clickCard.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(clickTilt.flipped).toBe(true);
    clickCard.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(clickTilt.flipped).toBe(false);
  });

  it("restores flip face styles and accessibility state on destroy", () => {
    const card = makeFlipCard();
    card.setAttribute("data-depth-tilt-flipped", "");
    const front = card.querySelector<HTMLElement>("[data-depth-tilt-front]")!;
    const back = card.querySelector<HTMLElement>("[data-depth-tilt-back]")!;
    front.style.overflow = "hidden";
    const tilt = new DepthTilt(card);

    expect(tilt.flipped).toBe(true);
    const flipper = card.querySelector<HTMLElement>("[data-depth-tilt-flip-inner]")!;
    expect(flipper.style.transform).toBe("rotateY(180deg)");
    expect(flipper.style.transition).toBe("none");
    tilt.destroy();

    expect(front.style.transform).toBe("translateX(2px)");
    expect(front.style.position).toBe("");
    expect(front.style.overflow).toBe("hidden");
    expect(front.inert).toBe(false);
    expect(front.getAttribute("aria-hidden")).toBeNull();
    expect(back.style.transform).toBe("translateX(3px)");
    expect(back.style.position).toBe("");
    expect(back.getAttribute("aria-hidden")).toBeNull();
    expect(card.querySelector("[data-depth-tilt-flip-inner]")).toBeNull();
    expect(front.parentElement).toBe(card);
    expect(back.parentElement).toBe(card);
    expect(card.hasAttribute("data-depth-tilt-flipped")).toBe(true);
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

  it("updates spring options with deep feature merging", () => {
    const card = makeCard();
    const tilt = new DepthTilt(card, {
      spring: { stiffness: 220, damping: 30 },
    });
    instances.push(tilt);

    tilt.update({
      spring: { damping: 26 },
      maxTilt: 20,
    });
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
    const second = makeCard();

    const created = [...document.querySelectorAll<HTMLElement>("[data-depth-tilt]")].map(
      element => new DepthTilt(element, { spring: false }),
    );
    instances.push(...created);

    expect(created).toHaveLength(2);
    first.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 210,
        clientY: 70,
        pointerType: "mouse",
      }),
    );
    expect(first.style.getPropertyValue("--depth-tilt-rotate-y")).toBe("9.000deg");
  });

  it("restores pre-existing inline styles and layer transforms on destroy", () => {
    const card = makeCard(`<span data-depth="30" style="transform: rotate(2deg)">Layer</span>`);
    card.classList.add("depth-tilt");
    card.style.transform = "translateX(4px)";
    card.style.position = "absolute";
    const layer = card.querySelector<HTMLElement>("[data-depth]")!;
    const tilt = new DepthTilt(card);

    tilt.destroy();

    expect(card.style.transform).toBe("translateX(4px)");
    expect(card.style.position).toBe("absolute");
    expect(card.classList.contains("depth-tilt")).toBe(true);
    expect(card.hasAttribute("data-depth-tilt-mounted")).toBe(false);
    expect(layer.style.transform).toBe("rotate(2deg)");
    expect(layer.style.backfaceVisibility).toBe("");
    expect(layer.style.getPropertyValue("--depth-tilt-depth")).toBe("");
  });

  it("rejects invalid selectors and unsafe numeric options", () => {
    expect(() => new DepthTilt("[missing]")).toThrow(/not found/);
    const card = makeCard();
    expect(() => new DepthTilt(card, { perspective: 0 })).toThrow(/perspective/);
    expect(() => new DepthTilt(card, { axis: "z" as never })).toThrow(/axis/);
    expect(() => new DepthTilt(card, { flipDuration: -1 })).toThrow(/flipDuration/);

    const incompleteFlipCard = makeCard(`<div data-depth-tilt-front>Front</div>`);
    expect(() => new DepthTilt(incompleteFlipCard)).toThrow(/requires both/);
  });
});
