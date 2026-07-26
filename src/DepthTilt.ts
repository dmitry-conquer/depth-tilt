/**
 * Layered, spring-powered 3D tilt with no required stylesheet.
 *
 * @example
 * const tilt = new DepthTilt("[data-depth-tilt]", {
 *   glare: true,
 *   maxTilt: 14,
 * });
 */

export type DepthTiltTarget = HTMLElement | string;
export type DepthTiltAxis = "both" | "x" | "y";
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

export interface DepthTiltGlareOptions {
  /** Peak glare opacity from 0 to 1. */
  opacity?: number;
  /** CSS color at the center of the highlight. */
  color?: string;
  /** Radius of the highlight as a percentage. */
  size?: number;
}

export interface DepthTiltSheenOptions {
  /** Peak opacity of the moving surface reflection from 0 to 1. */
  opacity?: number;
  /** CSS color used through the center of the reflection band. */
  color?: string;
  /** Width of the reflection band as a percentage. */
  width?: number;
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
  /** Optional generated glare overlay. */
  glare?: boolean | DepthTiltGlareOptions;
  /** Optional directional reflection that travels across the whole surface. */
  sheen?: boolean | DepthTiltSheenOptions;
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
  readonly glare: false | Readonly<Resolved<DepthTiltGlareOptions>>;
  readonly sheen: false | Readonly<Resolved<DepthTiltSheenOptions>>;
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
  glare: false,
  sheen: false,
  spring: Object.freeze({
    stiffness: 180,
    damping: 22,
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

interface NormalizedOptions
  extends Omit<DepthTiltDefaults, "glare" | "sheen" | "spring"> {
  glare: ResolvedFeature<DepthTiltGlareOptions>;
  sheen: ResolvedFeature<DepthTiltSheenOptions>;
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
  willChange: string;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const MOUNTED_ATTRIBUTE = "data-depth-tilt-mounted";
const POINTER_ATTRIBUTE = "data-depth-tilt-pointer";
const GLARE_ATTRIBUTE = "data-depth-tilt-glare-layer";
const SHEEN_ATTRIBUTE = "data-depth-tilt-sheen-layer";
const DECLARATIVE_GLARE_ATTRIBUTE = "data-depth-tilt-glare";
const DECLARATIVE_SHEEN_ATTRIBUTE = "data-depth-tilt-sheen";
const EPSILON = 0.000001;

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value));

const finite = (value: number, fallback: number): number =>
  Number.isFinite(value) ? value : fallback;

const joinTransforms = (...values: string[]): string =>
  values.map(value => value.trim()).filter(Boolean).join(" ");

/**
 * Controls one tilt surface and all descendants carrying a data-depth value.
 */
export default class DepthTilt {
  private readonly document: Document;
  private readonly window: Window;
  private readonly target: HTMLElement;
  private options: NormalizedOptions;
  private readonly savedStyles: SavedStyles;
  private readonly x: MotionValue = { current: 0, target: 0, velocity: 0 };
  private readonly y: MotionValue = { current: 0, target: 0, velocity: 0 };
  private readonly hover: MotionValue = { current: 0, target: 0, velocity: 0 };
  private layers: DepthLayer[] = [];
  private glareElement: HTMLDivElement | null = null;
  private sheenElement: HTMLDivElement | null = null;
  private reducedMotionQuery: MediaQueryList | null = null;
  private frame = 0;
  private lastFrameTime = 0;
  private runningState = false;
  private destroyedState = false;
  private pointerInside = false;
  private addedClassNames: string[] = [];

  constructor(
    target: DepthTiltTarget = "[data-depth-tilt]",
    options: DepthTiltOptions = {},
  ) {
    const currentDocument = typeof document === "undefined" ? null : document;
    const currentWindow = currentDocument?.defaultView;

    if (!currentDocument || !currentWindow) {
      throw new Error("DepthTilt requires a browser DOM.");
    }

    this.document = currentDocument;
    this.window = currentWindow;
    this.target = this.resolveTarget(target);
    this.options = this.normalize(this.readDeclarativeOptions(options));
    this.savedStyles = {
      transform: this.target.style.transform,
      transformStyle: this.target.style.transformStyle,
      transformOrigin: this.target.style.transformOrigin,
      willChange: this.target.style.willChange,
      position: this.target.style.position,
    };

    if (this.options.autoStart) this.start();
  }

  /** Element controlled by this instance. */
  get element(): HTMLElement {
    return this.target;
  }

  /** Whether pointer listeners and structural styles are mounted. */
  get active(): boolean {
    return this.runningState;
  }

  /** Whether reduced motion currently disables the effect. */
  get disabled(): boolean {
    return this.motionDisabled;
  }

  /** Whether the instance has been permanently destroyed. */
  get destroyed(): boolean {
    return this.destroyedState;
  }

  /** Mounts the effect. Safe to call repeatedly. */
  start(): void {
    if (this.destroyedState) {
      throw new Error("Cannot start a destroyed DepthTilt instance.");
    }
    if (this.runningState) return;

    this.runningState = true;
    this.reducedMotionQuery = this.window.matchMedia?.(REDUCED_MOTION_QUERY) ?? null;
    this.reducedMotionQuery?.addEventListener("change", this.handleMotionPreference);
    this.target.addEventListener("pointerenter", this.handlePointerEnter);
    this.target.addEventListener("pointermove", this.handlePointerMove);
    this.target.addEventListener("pointerleave", this.handlePointerLeave);
    this.target.addEventListener("pointercancel", this.handlePointerLeave);
    this.mount();
  }

  /** Stops listening and returns the card to its initial inline styles. */
  stop(): void {
    if (!this.runningState) return;

    this.runningState = false;
    this.cancelFrame();
    this.target.removeEventListener("pointerenter", this.handlePointerEnter);
    this.target.removeEventListener("pointermove", this.handlePointerMove);
    this.target.removeEventListener("pointerleave", this.handlePointerLeave);
    this.target.removeEventListener("pointercancel", this.handlePointerLeave);
    this.reducedMotionQuery?.removeEventListener("change", this.handleMotionPreference);
    this.reducedMotionQuery = null;
    this.unmount();
  }

  /** Updates behavior without replacing the instance. */
  update(update: DepthTiltUpdateOptions): void {
    if (this.destroyedState) {
      throw new Error("Cannot update a destroyed DepthTilt instance.");
    }

    const wasRunning = this.runningState;
    if (wasRunning) this.stop();
    this.options = this.normalize({ ...this.options, ...update }, this.options);
    if (wasRunning) this.start();
  }

  /** Rediscovers data-depth descendants after DOM changes. */
  refresh(): void {
    if (!this.runningState) return;
    this.restoreLayers();
    this.layers = this.collectLayers();
    this.applyLayerStyles();
  }

  /** Returns to the resting position using the configured spring. */
  reset(immediate = false): void {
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

  /** Permanently removes listeners, generated glare, and structural changes. */
  destroy(): void {
    if (this.destroyedState) return;
    this.stop();
    this.destroyedState = true;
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
    if (this.motionDisabled) {
      this.reset(true);
      return;
    }

    if (this.pointerInside) this.hover.target = 1;
    this.requestFrame();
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
    const glareOpacity = this.options.glare === false ? 0 : this.options.glare.opacity * hover;
    const sheenOpacity = this.options.sheen === false ? 0 : this.options.sheen.opacity * hover;
    const sheenAngle =
      Math.atan2(this.y.current || EPSILON, this.x.current || EPSILON) * (180 / Math.PI) + 90;

    this.target.style.setProperty("--depth-tilt-rotate-x", `${rotateX.toFixed(3)}deg`);
    this.target.style.setProperty("--depth-tilt-rotate-y", `${rotateY.toFixed(3)}deg`);
    this.target.style.setProperty("--depth-tilt-pointer-x", `${pointerX.toFixed(3)}%`);
    this.target.style.setProperty("--depth-tilt-pointer-y", `${pointerY.toFixed(3)}%`);
    this.target.style.setProperty("--depth-tilt-scale", scale.toFixed(5));
    this.target.style.setProperty("--depth-tilt-lift", `${lift.toFixed(3)}px`);
    this.target.style.setProperty("--depth-tilt-progress-x", this.x.current.toFixed(5));
    this.target.style.setProperty("--depth-tilt-progress-y", this.y.current.toFixed(5));
    this.target.style.setProperty("--depth-tilt-glare-opacity", glareOpacity.toFixed(4));
    this.target.style.setProperty("--depth-tilt-sheen-opacity", sheenOpacity.toFixed(4));
    this.target.style.setProperty("--depth-tilt-sheen-angle", `${sheenAngle.toFixed(3)}deg`);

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
    this.layers = this.collectLayers();
    this.applyLayerStyles();
    this.syncGlare();
    this.syncSheen();
    this.snapToTargets();
    this.render();

    if (this.motionDisabled) this.reset(true);
  }

  private unmount(): void {
    this.resetMotionValues();
    this.restoreLayers();
    this.removeGlare();
    this.removeSheen();
    this.target.removeAttribute(MOUNTED_ATTRIBUTE);
    this.target.removeAttribute(POINTER_ATTRIBUTE);
    this.removeAddedClassName();
    this.target.style.transform = this.savedStyles.transform;
    this.target.style.transformStyle = this.savedStyles.transformStyle;
    this.target.style.transformOrigin = this.savedStyles.transformOrigin;
    this.target.style.willChange = this.savedStyles.willChange;
    this.target.style.position = this.savedStyles.position;

    for (const property of [
      "--depth-tilt-rotate-x",
      "--depth-tilt-rotate-y",
      "--depth-tilt-pointer-x",
      "--depth-tilt-pointer-y",
      "--depth-tilt-scale",
      "--depth-tilt-lift",
      "--depth-tilt-progress-x",
      "--depth-tilt-progress-y",
      "--depth-tilt-glare-opacity",
      "--depth-tilt-sheen-opacity",
      "--depth-tilt-sheen-angle",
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

    return [...elements]
      .filter(
        element =>
          !element.hasAttribute(GLARE_ATTRIBUTE) && !element.hasAttribute(SHEEN_ATTRIBUTE),
      )
      .map(element => ({
        element,
        depth: finite(Number(element.dataset.depth), 0),
        transform: element.style.transform,
        transformStyle: element.style.transformStyle,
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
      layer.element.style.willChange = "transform";
      layer.element.style.setProperty("--depth-tilt-depth", `${layer.depth}px`);
    }
  }

  private restoreLayers(): void {
    for (const layer of this.layers) {
      layer.element.style.transform = layer.transform;
      layer.element.style.transformStyle = layer.transformStyle;
      layer.element.style.willChange = layer.willChange;
      layer.element.style.removeProperty("--depth-tilt-depth");
    }
    this.layers = [];
  }

  private syncGlare(): void {
    this.removeGlare();
    if (this.options.glare === false) return;

    const glare = this.document.createElement("div");
    glare.setAttribute(GLARE_ATTRIBUTE, "");
    glare.setAttribute("aria-hidden", "true");
    Object.assign(glare.style, {
      position: "absolute",
      inset: "0",
      borderRadius: "inherit",
      pointerEvents: "none",
      transform: "translate3d(0, 0, 0.1px)",
      transformStyle: "preserve-3d",
      opacity: "var(--depth-tilt-glare-opacity)",
      background: `radial-gradient(circle at var(--depth-tilt-pointer-x) var(--depth-tilt-pointer-y), ${this.options.glare.color} 0%, transparent ${this.options.glare.size}%)`,
    });
    this.target.appendChild(glare);
    this.glareElement = glare;
  }

  private removeGlare(): void {
    this.glareElement?.remove();
    this.glareElement = null;
  }

  private syncSheen(): void {
    this.removeSheen();
    if (this.options.sheen === false) return;

    const halfWidth = this.options.sheen.width / 2;
    const start = clamp(50 - halfWidth, 0, 49);
    const innerStart = clamp(50 - halfWidth * 0.28, start, 49.5);
    const innerEnd = clamp(50 + halfWidth * 0.28, 50.5, 100 - start);
    const end = clamp(50 + halfWidth, 51, 100);
    const sheen = this.document.createElement("div");
    sheen.setAttribute(SHEEN_ATTRIBUTE, "");
    sheen.setAttribute("aria-hidden", "true");
    Object.assign(sheen.style, {
      position: "absolute",
      inset: "0",
      borderRadius: "inherit",
      pointerEvents: "none",
      transform: "translate3d(0, 0, 0.2px)",
      transformStyle: "preserve-3d",
      opacity: "var(--depth-tilt-sheen-opacity)",
      backgroundImage: `linear-gradient(var(--depth-tilt-sheen-angle), transparent ${start}%, ${this.options.sheen.color} ${innerStart}%, ${this.options.sheen.color} ${innerEnd}%, transparent ${end}%)`,
      backgroundPosition:
        "var(--depth-tilt-pointer-x) var(--depth-tilt-pointer-y)",
      backgroundRepeat: "no-repeat",
      backgroundSize: "220% 220%",
    });
    this.target.appendChild(sheen);
    this.sheenElement = sheen;
  }

  private removeSheen(): void {
    this.sheenElement?.remove();
    this.sheenElement = null;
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

  private resolveTarget(target: DepthTiltTarget): HTMLElement {
    if (target instanceof HTMLElement) return target;
    if (typeof target !== "string" || !target.trim()) {
      throw new TypeError("DepthTilt target must be an HTMLElement or a non-empty selector.");
    }

    let element: Element | null;
    try {
      element = this.document.querySelector(target);
    } catch {
      throw new TypeError(`Invalid DepthTilt selector: ${target}`);
    }

    if (!(element instanceof HTMLElement)) {
      throw new Error(`DepthTilt target was not found: ${target}`);
    }
    return element;
  }

  private readDeclarativeOptions(options: DepthTiltOptions): DepthTiltOptions {
    const maxTilt = this.target.dataset.depthTiltMax;
    const perspective = this.target.dataset.depthTiltPerspective;

    return {
      ...(maxTilt === undefined ? {} : { maxTilt: Number(maxTilt) }),
      ...(perspective === undefined ? {} : { perspective: Number(perspective) }),
      ...(this.target.hasAttribute(DECLARATIVE_GLARE_ATTRIBUTE) ? { glare: true } : {}),
      ...(this.target.hasAttribute(DECLARATIVE_SHEEN_ATTRIBUTE) ? { sheen: true } : {}),
      ...options,
    };
  }

  private normalize(
    options: DepthTiltOptions,
    previous?: NormalizedOptions,
  ): NormalizedOptions {
    const springSource = options.spring ?? previous?.spring ?? depthTiltDefaults.spring;
    const glareSource = options.glare ?? previous?.glare ?? depthTiltDefaults.glare;
    const sheenSource = options.sheen ?? previous?.sheen ?? depthTiltDefaults.sheen;
    const previousSpring =
      previous?.spring === false || previous?.spring === undefined
        ? depthTiltDefaults.spring
        : previous.spring;
    const previousGlare =
      previous?.glare === false || previous?.glare === undefined
        ? { opacity: 0.28, color: "rgba(255, 255, 255, 0.72)", size: 58 }
        : previous.glare;
    const previousSheen =
      previous?.sheen === false || previous?.sheen === undefined
        ? { opacity: 0.24, color: "rgba(255, 255, 255, 0.64)", width: 34 }
        : previous.sheen;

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

    const glare =
      glareSource === false
        ? false
        : {
            opacity: finite(
              glareSource === true ? 0.28 : glareSource.opacity ?? previousGlare.opacity,
              0.28,
            ),
            color:
              glareSource === true
                ? "rgba(255, 255, 255, 0.72)"
                : glareSource.color ?? previousGlare.color,
            size: finite(
              glareSource === true ? 58 : glareSource.size ?? previousGlare.size,
              58,
            ),
          };

    const sheen =
      sheenSource === false
        ? false
        : {
            opacity: finite(
              sheenSource === true ? 0.24 : sheenSource.opacity ?? previousSheen.opacity,
              0.24,
            ),
            color:
              sheenSource === true
                ? "rgba(255, 255, 255, 0.64)"
                : sheenSource.color ?? previousSheen.color,
            width: finite(
              sheenSource === true ? 34 : sheenSource.width ?? previousSheen.width,
              34,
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
      glare,
      sheen,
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
    if (!options.depthSelector.trim()) throw new TypeError("depthSelector cannot be empty.");
    if (options.spring !== false) {
      if (options.spring.stiffness <= 0) throw new RangeError("spring.stiffness must be greater than 0.");
      if (options.spring.damping < 0) throw new RangeError("spring.damping must be at least 0.");
      if (options.spring.mass <= 0) throw new RangeError("spring.mass must be greater than 0.");
      if (options.spring.precision <= 0) throw new RangeError("spring.precision must be greater than 0.");
    }
    if (options.glare !== false) {
      options.glare.opacity = clamp(options.glare.opacity, 0, 1);
      if (options.glare.size <= 0) throw new RangeError("glare.size must be greater than 0.");
    }
    if (options.sheen !== false) {
      options.sheen.opacity = clamp(options.sheen.opacity, 0, 1);
      if (options.sheen.width <= 0 || options.sheen.width >= 100) {
        throw new RangeError("sheen.width must be greater than 0 and less than 100.");
      }
    }
  }
}

/**
 * Creates one instance per matching element.
 *
 * Data attributes can override the common options:
 * data-depth-tilt-glare, data-depth-tilt-sheen, data-depth-tilt-max,
 * and data-depth-tilt-perspective.
 */
export const initDepthTilt = (
  targets: string | HTMLElement | Iterable<HTMLElement> = "[data-depth-tilt]",
  options: DepthTiltOptions = {},
): DepthTilt[] => {
  const currentDocument = typeof document === "undefined" ? null : document;
  if (!currentDocument) throw new Error("DepthTilt requires a browser DOM.");

  let elements: HTMLElement[];
  if (typeof targets === "string") {
    elements = [...currentDocument.querySelectorAll<HTMLElement>(targets)];
  } else if (targets instanceof HTMLElement) {
    elements = [targets];
  } else {
    elements = [...targets];
  }

  return elements.map(element => new DepthTilt(element, options));
};
