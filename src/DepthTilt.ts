/**
 * Layered, spring-powered 3D tilt with no required stylesheet.
 *
 * @example
 * const tilt = new DepthTilt("[data-depth-tilt]", {
 *   maxTilt: 14,
 * });
 */

export type DepthTiltTarget = HTMLElement | string;
export type DepthTiltAxis = "both" | "x" | "y";
export type DepthTiltFlipTrigger = "manual" | "hover" | "click";
export type DepthTiltReducedMotionBehavior = "disable" | "instant";

export interface DepthTiltSpringOptions {
  /** Spring tension. Higher values reach the target faster. */
  stiffness?: number;
  /** Spring friction. Higher values reduce overshoot. */
  damping?: number;
  /** Virtual mass of the card. */
  mass?: number;
  /** Stop threshold for position and velocity. */
  precision?: number;
}

export interface DepthTiltOptions {
  /** Maximum rotation in degrees. */
  maxTilt?: number;
  /** Perspective distance in CSS pixels. */
  perspective?: number;
  /** Scale while hovered. Use 1 to disable scaling. */
  scale?: number;
  /** Forward translation in CSS pixels while hovered. */
  lift?: number;
  /** Limit rotation to one axis. */
  axis?: DepthTiltAxis;
  /** Invert the pointer-to-rotation direction. */
  reverse?: boolean;
  /** How front/back faces are flipped. */
  flipTrigger?: DepthTiltFlipTrigger;
  /** Flip transition duration in milliseconds. */
  flipDuration?: number;
  /** Spring return and pointer response. Use false for immediate movement. */
  spring?: boolean | DepthTiltSpringOptions;
  /** Ignore touch pointer events. */
  disableOnTouch?: boolean;
  /** Respond to prefers-reduced-motion. */
  respectReducedMotion?: boolean;
  /** Disable interaction or update instantly when reduced motion is requested. */
  reducedMotionBehavior?: DepthTiltReducedMotionBehavior;
  /** Return to the resting position when the pointer leaves. */
  resetOnLeave?: boolean;
  /** Selector used to discover depth layers inside the card. */
  depthSelector?: string;
  /** Class added to the mounted card. */
  className?: string;
  /** Start immediately after construction. */
  autoStart?: boolean;
}

export type DepthTiltUpdateOptions = Omit<DepthTiltOptions, "autoStart">;

type Resolved<T> = { [Key in keyof T]-?: T[Key] };
type ResolvedFeature<T> = false | Resolved<T>;

export interface DepthTiltDefaults {
  readonly maxTilt: number;
  readonly perspective: number;
  readonly scale: number;
  readonly lift: number;
  readonly axis: DepthTiltAxis;
  readonly reverse: boolean;
  readonly flipTrigger: DepthTiltFlipTrigger;
  readonly flipDuration: number;
  readonly spring: Readonly<Resolved<DepthTiltSpringOptions>>;
  readonly disableOnTouch: boolean;
  readonly respectReducedMotion: boolean;
  readonly reducedMotionBehavior: DepthTiltReducedMotionBehavior;
  readonly resetOnLeave: boolean;
  readonly depthSelector: string;
  readonly className: string;
  readonly autoStart: boolean;
}

export const depthTiltDefaults: DepthTiltDefaults = Object.freeze({
  maxTilt: 14,
  perspective: 900,
  scale: 1.025,
  lift: 0,
  axis: "both",
  reverse: false,
  flipTrigger: "manual",
  flipDuration: 600,
  spring: Object.freeze({
    stiffness: 160,
    damping: 9,
    mass: 1,
    precision: 0.001,
  }),
  disableOnTouch: true,
  respectReducedMotion: true,
  reducedMotionBehavior: "disable",
  resetOnLeave: true,
  depthSelector: "[data-depth]",
  className: "depth-tilt",
  autoStart: true,
});

interface NormalizedOptions extends Omit<DepthTiltDefaults, "spring"> {
  spring: ResolvedFeature<DepthTiltSpringOptions>;
}

interface MotionValue {
  current: number;
  target: number;
  velocity: number;
}

interface SavedStyles {
  transform: string;
  transformStyle: string;
  transformOrigin: string;
  willChange: string;
  position: string;
}

interface DepthLayer {
  element: HTMLElement;
  depth: number;
  transform: string;
  transformStyle: string;
  backfaceVisibility: string;
  willChange: string;
}

interface FlipFace {
  element: HTMLElement;
  transform: string;
  position: string;
  inset: string;
  width: string;
  height: string;
  backfaceVisibility: string;
  transformStyle: string;
  transition: string;
  willChange: string;
  overflow: string;
  pointerEvents: string;
  ariaHidden: string | null;
  inert: boolean;
}

interface FlipStructure {
  element: HTMLDivElement;
  frontPlaceholder: Comment;
  backPlaceholder: Comment;
}

interface SavedFlipHostAttributes {
  role: string | null;
  tabIndex: string | null;
  ariaPressed: string | null;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const MOUNTED_ATTRIBUTE = "data-depth-tilt-mounted";
const POINTER_ATTRIBUTE = "data-depth-tilt-pointer";
const FLIP_ATTRIBUTE = "data-depth-tilt-flip";
const FLIPPED_ATTRIBUTE = "data-depth-tilt-flipped";
const FRONT_ATTRIBUTE = "data-depth-tilt-front";
const BACK_ATTRIBUTE = "data-depth-tilt-back";
const INTERACTIVE_SELECTOR =
  "a, button, input, select, textarea, [contenteditable], [data-depth-tilt-no-flip]";

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));

const finite = (value: number, fallback: number): number =>
  Number.isFinite(value) ? value : fallback;

const joinTransforms = (...values: string[]): string =>
  values.map(value => value.trim()).filter(Boolean).join(" ");

/**
 * Controls every matched tilt surface and all descendants carrying a data-depth value.
 */
export default class DepthTilt {
  private readonly document: Document;
  private readonly window: Window;
  private readonly target: HTMLElement;
  private readonly children: DepthTilt[];
  private options: NormalizedOptions;
  private readonly savedStyles: SavedStyles;
  private readonly x: MotionValue = { current: 0, target: 0, velocity: 0 };
  private readonly y: MotionValue = { current: 0, target: 0, velocity: 0 };
  private readonly hover: MotionValue = { current: 0, target: 0, velocity: 0 };
  private layers: DepthLayer[] = [];
  private frontFace: FlipFace | null = null;
  private backFace: FlipFace | null = null;
  private flipStructure: FlipStructure | null = null;
  private reducedMotionQuery: MediaQueryList | null = null;
  private frame = 0;
  private lastFrameTime = 0;
  private runningState = false;
  private destroyedState = false;
  private pointerInside = false;
  private flippedState = false;
  private readonly hadFlippedAttribute: boolean;
  private readonly savedFlipHostAttributes: SavedFlipHostAttributes;
  private addedClassNames: string[] = [];

  constructor(
    target: DepthTiltTarget = "[data-depth-tilt]",
    options: DepthTiltOptions = {},
  ) {
    this.document = document;
    this.window = window;
    const targets = this.resolveTargets(target);
    this.target = targets[0];
    this.flippedState = this.target.hasAttribute(FLIPPED_ATTRIBUTE);
    this.hadFlippedAttribute = this.flippedState;
    this.savedFlipHostAttributes = {
      role: this.target.getAttribute("role"),
      tabIndex: this.target.getAttribute("tabindex"),
      ariaPressed: this.target.getAttribute("aria-pressed"),
    };
    this.options = this.normalize(this.readDeclarativeOptions(options));
    this.validateFlipMarkup();
    this.savedStyles = {
      transform: this.target.style.transform,
      transformStyle: this.target.style.transformStyle,
      transformOrigin: this.target.style.transformOrigin,
      willChange: this.target.style.willChange,
      position: this.target.style.position,
    };
    this.children = targets
      .slice(1)
      .map(element => new DepthTilt(element, { ...options, autoStart: false }));

    if (this.options.autoStart) this.start();
  }

  /** First element controlled by this instance. */
  get element(): HTMLElement {
    return this.target;
  }

  /** All elements controlled by this instance. */
  get elements(): readonly HTMLElement[] {
    return [this.target, ...this.children.flatMap(child => child.elements)];
  }

  /** Whether pointer listeners and structural styles are mounted. */
  get active(): boolean {
    return this.runningState && this.children.every(child => child.active);
  }

  /** Whether reduced motion currently disables the effect. */
  get disabled(): boolean {
    return this.motionDisabled;
  }

  /** Whether the instance has been permanently destroyed. */
  get destroyed(): boolean {
    return this.destroyedState;
  }

  /** Whether the back face is currently visible. */
  get flipped(): boolean {
    return this.flippedState;
  }

  /** Mounts the effect. Safe to call repeatedly. */
  start(): void {
    if (this.destroyedState) {
      throw new Error("Cannot start a destroyed DepthTilt instance.");
    }
    this.startSelf();
    for (const child of this.children) child.start();
  }

  private startSelf(): void {
    if (this.runningState) return;
    this.runningState = true;
    this.reducedMotionQuery = this.window.matchMedia?.(REDUCED_MOTION_QUERY) ?? null;
    this.reducedMotionQuery?.addEventListener("change", this.handleMotionPreference);
    this.target.addEventListener("pointerenter", this.handlePointerEnter);
    this.target.addEventListener("pointermove", this.handlePointerMove);
    this.target.addEventListener("pointerleave", this.handlePointerLeave);
    this.target.addEventListener("pointercancel", this.handlePointerLeave);
    this.target.addEventListener("click", this.handleClick);
    this.target.addEventListener("keydown", this.handleKeyDown);
    this.mount();
  }

  /** Stops listening and returns the card to its initial inline styles. */
  stop(): void {
    this.stopSelf();
    for (const child of this.children) child.stop();
  }

  private stopSelf(): void {
    if (!this.runningState) return;

    this.runningState = false;
    this.cancelFrame();
    this.target.removeEventListener("pointerenter", this.handlePointerEnter);
    this.target.removeEventListener("pointermove", this.handlePointerMove);
    this.target.removeEventListener("pointerleave", this.handlePointerLeave);
    this.target.removeEventListener("pointercancel", this.handlePointerLeave);
    this.target.removeEventListener("click", this.handleClick);
    this.target.removeEventListener("keydown", this.handleKeyDown);
    this.reducedMotionQuery?.removeEventListener("change", this.handleMotionPreference);
    this.reducedMotionQuery = null;
    this.unmount();
  }

  /** Updates behavior without replacing the instance. */
  update(update: DepthTiltUpdateOptions): void {
    if (this.destroyedState) {
      throw new Error("Cannot update a destroyed DepthTilt instance.");
    }

    const nextOptions = this.normalize({ ...this.options, ...update }, this.options);
    this.validateFlipMarkup(nextOptions);
    const wasRunning = this.runningState;
    if (wasRunning) this.stopSelf();
    this.options = nextOptions;
    if (wasRunning) this.startSelf();
    for (const child of this.children) child.update(update);
  }

  /** Rediscovers data-depth descendants after DOM changes. */
  refresh(): void {
    if (this.runningState) {
      this.restoreLayers();
      this.unmountFlip();
      this.mountFlip();
      this.layers = this.collectLayers();
      this.applyLayerStyles();
    }
    for (const child of this.children) child.refresh();
  }

  /** Returns to the resting position using the configured spring. */
  reset(immediate = false): void {
    for (const child of this.children) child.reset(immediate);
    this.pointerInside = false;
    this.x.target = 0;
    this.y.target = 0;
    this.hover.target = 0;
    this.target.removeAttribute(POINTER_ATTRIBUTE);

    if (immediate || this.motionIsInstant || this.options.spring === false) {
      this.snapToTargets();
      this.render();
      return;
    }

    this.requestFrame();
  }

  /** Shows the back face. */
  flip(): void {
    this.assertCanFlip();
    if (!this.flippedState) {
      this.flippedState = true;
      this.applyFlipState(true);
    }
    for (const child of this.children) child.flip();
  }

  /** Shows the front face. */
  unflip(): void {
    this.assertCanFlip();
    if (this.flippedState) {
      this.flippedState = false;
      this.applyFlipState(true);
    }
    for (const child of this.children) child.unflip();
  }

  /** Toggles between the front and back faces. */
  toggleFlip(): void {
    if (this.flippedState) {
      this.unflip();
    } else {
      this.flip();
    }
  }

  /** Permanently removes listeners and structural changes. */
  destroy(): void {
    if (this.destroyedState) return;
    this.stop();
    this.destroyedState = true;
    for (const child of this.children) child.destroy();
  }

  private get motionDisabled(): boolean {
    return Boolean(
      this.options.respectReducedMotion &&
        this.options.reducedMotionBehavior === "disable" &&
        this.reducedMotionQuery?.matches,
    );
  }

  private get motionIsInstant(): boolean {
    return Boolean(
      this.options.spring === false ||
        (this.options.respectReducedMotion &&
          this.options.reducedMotionBehavior === "instant" &&
          this.reducedMotionQuery?.matches),
    );
  }

  private readonly handlePointerEnter = (event: PointerEvent): void => {
    if (this.options.flipTrigger === "hover" && event.pointerType !== "touch") {
      this.flip();
    }
    if (!this.acceptsPointer(event)) return;
    this.pointerInside = true;
    this.hover.target = 1;
    this.target.setAttribute(POINTER_ATTRIBUTE, event.pointerType || "mouse");
    this.updatePointerTarget(event);
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.acceptsPointer(event)) return;
    this.pointerInside = true;
    this.hover.target = 1;
    this.target.setAttribute(POINTER_ATTRIBUTE, event.pointerType || "mouse");
    this.updatePointerTarget(event);
  };

  private readonly handlePointerLeave = (event: PointerEvent): void => {
    if (this.options.disableOnTouch && event.pointerType === "touch") return;
    if (this.options.flipTrigger === "hover") this.unflip();
    this.pointerInside = false;
    this.target.removeAttribute(POINTER_ATTRIBUTE);
    this.hover.target = 0;

    if (this.options.resetOnLeave) {
      this.x.target = 0;
      this.y.target = 0;
    }

    if (this.motionIsInstant) {
      this.snapToTargets();
      this.render();
    } else {
      this.requestFrame();
    }
  };

  private readonly handleMotionPreference = (): void => {
    this.applyFlipState(false);
    if (this.motionDisabled) {
      this.reset(true);
      return;
    }

    if (this.pointerInside) this.hover.target = 1;
    this.requestFrame();
  };

  private readonly handleClick = (event: MouseEvent): void => {
    if (this.options.flipTrigger !== "click" || !this.frontFace || !this.backFace) return;
    const origin = event.target;
    if (origin instanceof Element && origin.closest(INTERACTIVE_SELECTOR)) return;
    this.toggleFlip();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (
      this.options.flipTrigger !== "click" ||
      !this.frontFace ||
      !this.backFace ||
      (event.key !== "Enter" && event.key !== " ")
    ) {
      return;
    }
    const origin = event.target;
    if (origin !== this.target && origin instanceof Element && origin.closest(INTERACTIVE_SELECTOR)) {
      return;
    }
    event.preventDefault();
    this.toggleFlip();
  };

  private readonly animate = (time: number): void => {
    this.frame = 0;
    if (!this.runningState) return;

    const elapsed = this.lastFrameTime ? (time - this.lastFrameTime) / 1000 : 1 / 60;
    const delta = clamp(elapsed, 1 / 240, 1 / 30);
    this.lastFrameTime = time;

    if (this.options.spring === false) {
      this.snapToTargets();
    } else {
      this.step(this.x, delta);
      this.step(this.y, delta);
      this.step(this.hover, delta);
    }

    this.render();

    if (!this.settled) {
      this.frame = this.window.requestAnimationFrame(this.animate);
    } else {
      this.snapToTargets();
      this.render();
      this.lastFrameTime = 0;
    }
  };

  private acceptsPointer(event: PointerEvent): boolean {
    if (!this.runningState || this.motionDisabled) return false;
    if (this.options.disableOnTouch && event.pointerType === "touch") return false;
    return true;
  }

  private updatePointerTarget(event: PointerEvent): void {
    const rect = this.target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.x.target = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    this.y.target = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);

    if (this.motionIsInstant) {
      this.snapToTargets();
      this.render();
    } else {
      this.requestFrame();
    }
  }

  private step(value: MotionValue, delta: number): void {
    if (this.options.spring === false) return;
    const { stiffness, damping, mass } = this.options.spring;
    const acceleration = ((value.target - value.current) * stiffness) / mass;
    value.velocity += acceleration * delta;
    value.velocity *= Math.exp((-damping / mass) * delta);
    value.current += value.velocity * delta;
  }

  private get settled(): boolean {
    const precision = this.options.spring === false ? 0 : this.options.spring.precision;
    return [this.x, this.y, this.hover].every(
      value =>
        Math.abs(value.target - value.current) <= precision &&
        Math.abs(value.velocity) <= precision,
    );
  }

  private snapToTargets(): void {
    for (const value of [this.x, this.y, this.hover]) {
      value.current = value.target;
      value.velocity = 0;
    }
  }

  private render(): void {
    const direction = this.options.reverse ? -1 : 1;
    const rotateX =
      this.options.axis === "y" ? 0 : -this.y.current * this.options.maxTilt * direction;
    const rotateY =
      this.options.axis === "x" ? 0 : this.x.current * this.options.maxTilt * direction;
    const hover = clamp(this.hover.current, 0, 1);
    const scale = 1 + (this.options.scale - 1) * hover;
    const lift = this.options.lift * hover;
    const pointerX = clamp((this.x.current + 1) * 50, 0, 100);
    const pointerY = clamp((this.y.current + 1) * 50, 0, 100);
    this.target.style.setProperty("--depth-tilt-rotate-x", `${rotateX.toFixed(3)}deg`);
    this.target.style.setProperty("--depth-tilt-rotate-y", `${rotateY.toFixed(3)}deg`);
    this.target.style.setProperty("--depth-tilt-pointer-x", `${pointerX.toFixed(3)}%`);
    this.target.style.setProperty("--depth-tilt-pointer-y", `${pointerY.toFixed(3)}%`);
    this.target.style.setProperty("--depth-tilt-scale", scale.toFixed(5));
    this.target.style.setProperty("--depth-tilt-lift", `${lift.toFixed(3)}px`);
    this.target.style.setProperty("--depth-tilt-progress-x", this.x.current.toFixed(5));
    this.target.style.setProperty("--depth-tilt-progress-y", this.y.current.toFixed(5));

    const effectTransform = [
      `perspective(${this.options.perspective}px)`,
      `rotateX(${rotateX.toFixed(3)}deg)`,
      `rotateY(${rotateY.toFixed(3)}deg)`,
      `translateZ(${lift.toFixed(3)}px)`,
      `scale3d(${scale.toFixed(5)}, ${scale.toFixed(5)}, ${scale.toFixed(5)})`,
    ].join(" ");

    this.target.style.transform = joinTransforms(this.savedStyles.transform, effectTransform);
  }

  private mount(): void {
    this.target.setAttribute(MOUNTED_ATTRIBUTE, "");
    this.target.style.transformStyle = "preserve-3d";
    this.target.style.transformOrigin = "center center";
    this.target.style.willChange = "transform";

    if (this.window.getComputedStyle(this.target).position === "static") {
      this.target.style.position = "relative";
    }

    this.syncClassName();
    this.mountFlip();
    this.layers = this.collectLayers();
    this.applyLayerStyles();
    this.snapToTargets();
    this.render();

    if (this.motionDisabled) this.reset(true);
  }

  private unmount(): void {
    this.resetMotionValues();
    this.restoreLayers();
    this.unmountFlip();
    this.target.removeAttribute(MOUNTED_ATTRIBUTE);
    this.target.removeAttribute(POINTER_ATTRIBUTE);
    this.removeAddedClassName();
    this.target.style.transform = this.savedStyles.transform;
    this.target.style.transformStyle = this.savedStyles.transformStyle;
    this.target.style.transformOrigin = this.savedStyles.transformOrigin;
    this.target.style.willChange = this.savedStyles.willChange;
    this.target.style.position = this.savedStyles.position;
    if (this.hadFlippedAttribute) {
      this.target.setAttribute(FLIPPED_ATTRIBUTE, "");
    } else {
      this.target.removeAttribute(FLIPPED_ATTRIBUTE);
    }

    for (const property of [
      "--depth-tilt-rotate-x",
      "--depth-tilt-rotate-y",
      "--depth-tilt-pointer-x",
      "--depth-tilt-pointer-y",
      "--depth-tilt-scale",
      "--depth-tilt-lift",
      "--depth-tilt-progress-x",
      "--depth-tilt-progress-y",
    ]) {
      this.target.style.removeProperty(property);
    }
  }

  private collectLayers(): DepthLayer[] {
    let elements: NodeListOf<HTMLElement>;
    try {
      elements = this.target.querySelectorAll<HTMLElement>(this.options.depthSelector);
    } catch {
      throw new TypeError(`Invalid depthSelector: ${this.options.depthSelector}`);
    }

    return [...elements].map(element => ({
      element,
      depth: finite(Number(element.dataset.depth), 0),
      transform: element.style.transform,
      transformStyle: element.style.transformStyle,
      backfaceVisibility: element.style.backfaceVisibility,
      willChange: element.style.willChange,
    }));
  }

  private applyLayerStyles(): void {
    for (const layer of this.layers) {
      layer.element.style.transform = joinTransforms(
        layer.transform,
        `translate3d(0, 0, ${layer.depth}px)`,
      );
      layer.element.style.transformStyle = "preserve-3d";
      layer.element.style.backfaceVisibility = "hidden";
      layer.element.style.willChange = "transform";
      layer.element.style.setProperty("--depth-tilt-depth", `${layer.depth}px`);
    }
  }

  private restoreLayers(): void {
    for (const layer of this.layers) {
      layer.element.style.transform = layer.transform;
      layer.element.style.transformStyle = layer.transformStyle;
      layer.element.style.backfaceVisibility = layer.backfaceVisibility;
      layer.element.style.willChange = layer.willChange;
      layer.element.style.removeProperty("--depth-tilt-depth");
    }
    this.layers = [];
  }

  private mountFlip(): void {
    const front = this.target.querySelector<HTMLElement>(`[${FRONT_ATTRIBUTE}]`);
    const back = this.target.querySelector<HTMLElement>(`[${BACK_ATTRIBUTE}]`);
    if (!front && !back) {
      if (this.options.flipTrigger !== "manual") {
        throw new Error(
          `DepthTilt flip requires both [${FRONT_ATTRIBUTE}] and [${BACK_ATTRIBUTE}].`,
        );
      }
      return;
    }
    if (!front || !back) {
      throw new Error(
        `DepthTilt flip requires both [${FRONT_ATTRIBUTE}] and [${BACK_ATTRIBUTE}].`,
      );
    }

    this.frontFace = this.captureFlipFace(front);
    this.backFace = this.captureFlipFace(back);
    this.flipStructure = this.createFlipStructure(front, back);
    if (this.options.flipTrigger === "click") {
      if (!this.target.hasAttribute("role")) this.target.setAttribute("role", "button");
      if (!this.target.hasAttribute("tabindex")) this.target.tabIndex = 0;
    }
    this.applyFlipBaseStyles(this.frontFace, false);
    this.applyFlipBaseStyles(this.backFace, true);
    this.applyFlipState(false);
  }

  private unmountFlip(): void {
    for (const face of [this.frontFace, this.backFace]) {
      if (!face) continue;
      const { element } = face;
      element.style.transform = face.transform;
      element.style.position = face.position;
      element.style.inset = face.inset;
      element.style.width = face.width;
      element.style.height = face.height;
      element.style.backfaceVisibility = face.backfaceVisibility;
      element.style.transformStyle = face.transformStyle;
      element.style.transition = face.transition;
      element.style.willChange = face.willChange;
      element.style.overflow = face.overflow;
      element.style.pointerEvents = face.pointerEvents;
      element.inert = face.inert;
      if (face.ariaHidden === null) {
        element.removeAttribute("aria-hidden");
      } else {
        element.setAttribute("aria-hidden", face.ariaHidden);
      }
    }
    if (this.flipStructure && this.frontFace && this.backFace) {
      const { element, frontPlaceholder, backPlaceholder } = this.flipStructure;
      frontPlaceholder.parentNode?.insertBefore(this.frontFace.element, frontPlaceholder);
      backPlaceholder.parentNode?.insertBefore(this.backFace.element, backPlaceholder);
      frontPlaceholder.remove();
      backPlaceholder.remove();
      element.remove();
    }
    this.frontFace = null;
    this.backFace = null;
    this.flipStructure = null;
    this.restoreFlipHostAttributes();
  }

  private createFlipStructure(front: HTMLElement, back: HTMLElement): FlipStructure {
    const frontPlaceholder = this.document.createComment("depth-tilt-front");
    const backPlaceholder = this.document.createComment("depth-tilt-back");
    front.parentNode?.insertBefore(frontPlaceholder, front);
    back.parentNode?.insertBefore(backPlaceholder, back);

    const element = this.document.createElement("div");
    element.setAttribute("data-depth-tilt-flip-inner", "");
    Object.assign(element.style, {
      position: "relative",
      width: "100%",
      height: "100%",
      borderRadius: "inherit",
      transformStyle: "preserve-3d",
      transformOrigin: "center center",
      transition: "none",
      willChange: "transform",
    });
    frontPlaceholder.parentNode?.insertBefore(element, frontPlaceholder);
    element.append(front, back);

    return { element, frontPlaceholder, backPlaceholder };
  }

  private captureFlipFace(element: HTMLElement): FlipFace {
    return {
      element,
      transform: element.style.transform,
      position: element.style.position,
      inset: element.style.inset,
      width: element.style.width,
      height: element.style.height,
      backfaceVisibility: element.style.backfaceVisibility,
      transformStyle: element.style.transformStyle,
      transition: element.style.transition,
      willChange: element.style.willChange,
      overflow: element.style.overflow,
      pointerEvents: element.style.pointerEvents,
      ariaHidden: element.getAttribute("aria-hidden"),
      inert: element.inert,
    };
  }

  private applyFlipBaseStyles(face: FlipFace, back: boolean): void {
    Object.assign(face.element.style, {
      position: back ? "absolute" : "relative",
      inset: back ? "0" : face.inset,
      width: "100%",
      height: "100%",
      backfaceVisibility: "hidden",
      transformStyle: "preserve-3d",
      transition: "none",
      willChange: "transform",
    });
    face.element.style.transform = joinTransforms(
      face.transform,
      back ? "rotateY(180deg)" : "",
    );
    const overflow = this.window.getComputedStyle(face.element).overflow;
    if (overflow && overflow !== "visible" && overflow !== "clip") {
      face.element.style.overflow = "clip";
    }
  }

  private applyFlipState(animate: boolean): void {
    if (!this.frontFace || !this.backFace || !this.flipStructure) return;
    const duration =
      this.options.respectReducedMotion && this.reducedMotionQuery?.matches
        ? 0
        : this.options.flipDuration;
    this.flipStructure.element.style.transition =
      animate && duration > 0
        ? `transform ${duration}ms cubic-bezier(0.2, 0.75, 0.25, 1)`
        : "none";
    this.flipStructure.element.style.transform = `rotateY(${this.flippedState ? 180 : 0}deg)`;
    this.setFaceVisible(this.frontFace, !this.flippedState);
    this.setFaceVisible(this.backFace, this.flippedState);
    if (this.flippedState) {
      this.target.setAttribute(FLIPPED_ATTRIBUTE, "");
    } else {
      this.target.removeAttribute(FLIPPED_ATTRIBUTE);
    }
    if (this.options.flipTrigger === "click") {
      this.target.setAttribute("aria-pressed", String(this.flippedState));
    }
  }

  private setFaceVisible(face: FlipFace, visible: boolean): void {
    face.element.style.pointerEvents = visible ? face.pointerEvents : "none";
    face.element.inert = visible ? face.inert : true;
    if (visible && face.ariaHidden === null) {
      face.element.removeAttribute("aria-hidden");
    } else {
      face.element.setAttribute("aria-hidden", visible ? (face.ariaHidden ?? "false") : "true");
    }
  }

  private assertCanFlip(): void {
    if (this.destroyedState) {
      throw new Error("Cannot flip a destroyed DepthTilt instance.");
    }
    if (this.frontFace && this.backFace) return;
    const front = this.target.querySelector(`[${FRONT_ATTRIBUTE}]`);
    const back = this.target.querySelector(`[${BACK_ATTRIBUTE}]`);
    if (!front || !back) {
      throw new Error(
        `DepthTilt flip requires both [${FRONT_ATTRIBUTE}] and [${BACK_ATTRIBUTE}].`,
      );
    }
  }

  private restoreFlipHostAttributes(): void {
    for (const [attribute, value] of [
      ["role", this.savedFlipHostAttributes.role],
      ["tabindex", this.savedFlipHostAttributes.tabIndex],
      ["aria-pressed", this.savedFlipHostAttributes.ariaPressed],
    ] as const) {
      if (value === null) {
        this.target.removeAttribute(attribute);
      } else {
        this.target.setAttribute(attribute, value);
      }
    }
  }

  private syncClassName(): void {
    this.removeAddedClassName();
    if (!this.options.className) return;
    const classNames = this.options.className.split(/\s+/).filter(Boolean);
    this.addedClassNames = classNames.filter(className => !this.target.classList.contains(className));
    this.target.classList.add(...classNames);
  }

  private removeAddedClassName(): void {
    if (!this.addedClassNames.length) return;
    this.target.classList.remove(...this.addedClassNames);
    this.addedClassNames = [];
  }

  private requestFrame(): void {
    if (this.frame || !this.runningState) return;
    this.frame = this.window.requestAnimationFrame(this.animate);
  }

  private cancelFrame(): void {
    if (this.frame) this.window.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.lastFrameTime = 0;
  }

  private resetMotionValues(): void {
    for (const value of [this.x, this.y, this.hover]) {
      value.current = 0;
      value.target = 0;
      value.velocity = 0;
    }
    this.pointerInside = false;
  }

  private resolveTargets(target: DepthTiltTarget): HTMLElement[] {
    if (target instanceof HTMLElement) return [target];
    if (typeof target !== "string" || !target.trim()) {
      throw new TypeError("DepthTilt target must be an HTMLElement or a non-empty selector.");
    }

    let elements: Element[];
    try {
      elements = [...this.document.querySelectorAll(target)];
    } catch {
      throw new TypeError(`Invalid DepthTilt selector: ${target}`);
    }

    if (!elements.length || elements.some(element => !(element instanceof HTMLElement))) {
      throw new Error(`DepthTilt target was not found: ${target}`);
    }
    return elements as HTMLElement[];
  }

  private readDeclarativeOptions(options: DepthTiltOptions): DepthTiltOptions {
    const maxTilt = this.target.dataset.depthTiltMax;
    const perspective = this.target.dataset.depthTiltPerspective;
    const flipTrigger = this.target.getAttribute(FLIP_ATTRIBUTE) as
      | DepthTiltFlipTrigger
      | ""
      | null;

    return {
      ...(maxTilt === undefined ? {} : { maxTilt: Number(maxTilt) }),
      ...(perspective === undefined ? {} : { perspective: Number(perspective) }),
      ...(flipTrigger === null ? {} : { flipTrigger: flipTrigger || "click" }),
      ...options,
    };
  }

  private normalize(
    options: DepthTiltOptions,
    previous?: NormalizedOptions,
  ): NormalizedOptions {
    const springSource = options.spring ?? previous?.spring ?? depthTiltDefaults.spring;
    const previousSpring =
      previous?.spring === false || previous?.spring === undefined
        ? depthTiltDefaults.spring
        : previous.spring;
    const spring =
      springSource === false
        ? false
        : {
            stiffness: finite(
              springSource === true
                ? depthTiltDefaults.spring.stiffness
                : springSource.stiffness ?? previousSpring.stiffness,
              depthTiltDefaults.spring.stiffness,
            ),
            damping: finite(
              springSource === true
                ? depthTiltDefaults.spring.damping
                : springSource.damping ?? previousSpring.damping,
              depthTiltDefaults.spring.damping,
            ),
            mass: finite(
              springSource === true
                ? depthTiltDefaults.spring.mass
                : springSource.mass ?? previousSpring.mass,
              depthTiltDefaults.spring.mass,
            ),
            precision: finite(
              springSource === true
                ? depthTiltDefaults.spring.precision
                : springSource.precision ?? previousSpring.precision,
              depthTiltDefaults.spring.precision,
            ),
          };

    const normalized: NormalizedOptions = {
      maxTilt: finite(options.maxTilt ?? previous?.maxTilt ?? depthTiltDefaults.maxTilt, depthTiltDefaults.maxTilt),
      perspective: finite(
        options.perspective ?? previous?.perspective ?? depthTiltDefaults.perspective,
        depthTiltDefaults.perspective,
      ),
      scale: finite(options.scale ?? previous?.scale ?? depthTiltDefaults.scale, depthTiltDefaults.scale),
      lift: finite(options.lift ?? previous?.lift ?? depthTiltDefaults.lift, depthTiltDefaults.lift),
      axis: options.axis ?? previous?.axis ?? depthTiltDefaults.axis,
      reverse: options.reverse ?? previous?.reverse ?? depthTiltDefaults.reverse,
      flipTrigger:
        options.flipTrigger ?? previous?.flipTrigger ?? depthTiltDefaults.flipTrigger,
      flipDuration: finite(
        options.flipDuration ?? previous?.flipDuration ?? depthTiltDefaults.flipDuration,
        depthTiltDefaults.flipDuration,
      ),
      spring,
      disableOnTouch:
        options.disableOnTouch ?? previous?.disableOnTouch ?? depthTiltDefaults.disableOnTouch,
      respectReducedMotion:
        options.respectReducedMotion ??
        previous?.respectReducedMotion ??
        depthTiltDefaults.respectReducedMotion,
      reducedMotionBehavior:
        options.reducedMotionBehavior ??
        previous?.reducedMotionBehavior ??
        depthTiltDefaults.reducedMotionBehavior,
      resetOnLeave:
        options.resetOnLeave ?? previous?.resetOnLeave ?? depthTiltDefaults.resetOnLeave,
      depthSelector:
        options.depthSelector ?? previous?.depthSelector ?? depthTiltDefaults.depthSelector,
      className: options.className ?? previous?.className ?? depthTiltDefaults.className,
      autoStart: options.autoStart ?? previous?.autoStart ?? depthTiltDefaults.autoStart,
    };

    this.validate(normalized);
    return normalized;
  }

  private validate(options: NormalizedOptions): void {
    if (options.maxTilt < 0) throw new RangeError("maxTilt must be at least 0.");
    if (options.perspective <= 0) throw new RangeError("perspective must be greater than 0.");
    if (options.scale <= 0) throw new RangeError("scale must be greater than 0.");
    if (!["both", "x", "y"].includes(options.axis)) {
      throw new TypeError('axis must be "both", "x", or "y".');
    }
    if (!["manual", "hover", "click"].includes(options.flipTrigger)) {
      throw new TypeError('flipTrigger must be "manual", "hover", or "click".');
    }
    if (options.flipDuration < 0) {
      throw new RangeError("flipDuration must be at least 0.");
    }
    if (!options.depthSelector.trim()) throw new TypeError("depthSelector cannot be empty.");
    if (options.spring !== false) {
      if (options.spring.stiffness <= 0) throw new RangeError("spring.stiffness must be greater than 0.");
      if (options.spring.damping < 0) throw new RangeError("spring.damping must be at least 0.");
      if (options.spring.mass <= 0) throw new RangeError("spring.mass must be greater than 0.");
      if (options.spring.precision <= 0) throw new RangeError("spring.precision must be greater than 0.");
    }
  }

  private validateFlipMarkup(options = this.options): void {
    const front = this.target.querySelector(`[${FRONT_ATTRIBUTE}]`);
    const back = this.target.querySelector(`[${BACK_ATTRIBUTE}]`);
    if ((!front && !back && options.flipTrigger === "manual") || (front && back)) return;
    throw new Error(
      `DepthTilt flip requires both [${FRONT_ATTRIBUTE}] and [${BACK_ATTRIBUTE}].`,
    );
  }
}
