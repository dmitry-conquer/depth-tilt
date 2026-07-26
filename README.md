# depth-tilt

Layered, spring-powered 3D tilt for the web with zero required CSS.

DepthTilt rotates a surface toward the pointer and gives any descendant an independent
Z-depth through `data-depth`. It includes optional cursor glare and directional surface
sheen, spring physics, touch detection, reduced-motion handling, and live CSS custom
properties.

## Install

```bash
npm install depth-tilt
```

## Quick start

```html
<article data-depth-tilt>
  <img src="cover.jpg" alt="" data-depth="-20" />
  <h3 data-depth="35">Title</h3>
  <span data-depth="55">Explore</span>
</article>
```

```ts
import DepthTilt from "depth-tilt";

const tilt = new DepthTilt();
```

With no arguments, the constructor uses the first `[data-depth-tilt]` element. Use
`initDepthTilt()` when the page contains a collection.

No stylesheet import is required. DepthTilt applies only the structural inline styles
needed for the effect. Your application remains responsible for the card's visual design.

## One element

Create a single instance when you need direct control:

```ts
import DepthTilt from "depth-tilt";

const tilt = new DepthTilt(".product-card", {
  maxTilt: 12,
  perspective: 1000,
  scale: 1.03,
  lift: 8,
});
```

A selector passed to the constructor resolves the first matching element. Use
`initDepthTilt()` for a collection.

## Layer depth

DepthTilt reads every descendant matching `[data-depth]`:

```html
<article class="card">
  <div class="card-background" data-depth="-24"></div>
  <p data-depth="18">Category</p>
  <h2 data-depth="38">Layered interface</h2>
  <a href="/details" data-depth="56">Open project</a>
</article>
```

Positive values move toward the viewer. Negative values recede into the card.

Existing inline transforms are preserved and composed with `translate3d()`:

```html
<span data-depth="32" style="transform: rotate(2deg)">Label</span>
```

When layers are added or their `data-depth` values change after initialization, rediscover
them explicitly:

```ts
tilt.refresh();
```

## Optional glare

Glare is disabled by default:

```ts
const tilt = new DepthTilt(".card", {
  glare: true,
});
```

Customize the generated overlay:

```ts
const tilt = new DepthTilt(".card", {
  glare: {
    opacity: 0.32,
    color: "rgba(255, 255, 255, 0.72)",
    size: 64,
  },
});
```

The generated overlay is marked with `data-depth-tilt-glare-layer` and
`aria-hidden="true"`.
It stays on the card plane: positive-depth content remains in front of the highlight,
while negative-depth artwork remains behind it.

## Directional surface sheen

Sheen is a separate, wide reflection that travels across the whole surface. It works well
for foil, glass, collectible, and payment-card treatments:

```ts
const card = new DepthTilt(".bank-card", {
  glare: {
    opacity: 0.2,
  },
  sheen: {
    opacity: 0.24,
    color: "rgba(255, 255, 255, 0.64)",
    width: 34,
  },
});
```

Glare and sheen are independent. Enable either effect or combine both:

```ts
new DepthTilt(".strict-card", {
  glare: false,
  sheen: false,
});

new DepthTilt(".foil-card", {
  glare: true,
  sheen: true,
});
```

The constructor and collection initializer recognize both public attributes:

```html
<article data-depth-tilt data-depth-tilt-glare data-depth-tilt-sheen>
  ...
</article>
```

Declarative collection initialization can enable glare per element:

```html
<article data-depth-tilt data-depth-tilt-glare>...</article>
<article data-depth-tilt>...</article>
```

```ts
initDepthTilt();
```

## Spring physics

The pointer response and return animation use one damped spring:

```ts
const tilt = new DepthTilt(".card", {
  spring: {
    stiffness: 180,
    damping: 22,
    mass: 1,
    precision: 0.001,
  },
});
```

Disable interpolation for direct pointer tracking:

```ts
const tilt = new DepthTilt(".card", {
  spring: false,
});
```

## Axis and direction

```ts
const horizontal = new DepthTilt(".card", {
  axis: "y",
});

const reversed = new DepthTilt(".other-card", {
  reverse: true,
});
```

Supported values:

```ts
type DepthTiltAxis = "both" | "x" | "y";
```

`axis: "x"` keeps only `rotateX`; `axis: "y"` keeps only `rotateY`.

## Touch and pointer detection

DepthTilt uses Pointer Events and records the active device type:

```html
<article data-depth-tilt-pointer="mouse"></article>
```

Touch events are ignored by default while mouse and pen input remain enabled. This works
correctly on hybrid devices that have both a touchscreen and a mouse.

Allow touch input if the surrounding interaction is designed for it:

```ts
const tilt = new DepthTilt(".card", {
  disableOnTouch: false,
});
```

## Reduced motion

When `prefers-reduced-motion: reduce` matches, the effect is disabled by default:

```ts
const tilt = new DepthTilt(".card", {
  respectReducedMotion: true,
  reducedMotionBehavior: "disable",
});
```

Keep pointer response but remove spring animation:

```ts
const tilt = new DepthTilt(".card", {
  reducedMotionBehavior: "instant",
});
```

## CSS custom properties

Every render exposes the current values on the card:

```css
--depth-tilt-rotate-x
--depth-tilt-rotate-y
--depth-tilt-pointer-x
--depth-tilt-pointer-y
--depth-tilt-progress-x
--depth-tilt-progress-y
--depth-tilt-scale
--depth-tilt-lift
--depth-tilt-glare-opacity
--depth-tilt-sheen-opacity
--depth-tilt-sheen-angle
```

Each layer also receives:

```css
--depth-tilt-depth
```

Use them for effects that remain owned by your stylesheet:

```css
.card-label {
  background-position:
    var(--depth-tilt-pointer-x)
    var(--depth-tilt-pointer-y);
}

.card::after {
  transform-origin:
    var(--depth-tilt-pointer-x)
    var(--depth-tilt-pointer-y);
}
```

## Declarative overrides

`initDepthTilt()` recognizes a small set of element-level overrides:

```html
<article
  data-depth-tilt
  data-depth-tilt-glare
  data-depth-tilt-sheen
  data-depth-tilt-max="10"
  data-depth-tilt-perspective="1200"
>
  ...
</article>
```

Common JavaScript options still apply to the whole collection.

## Update and reset

```ts
tilt.update({
  maxTilt: 18,
  scale: 1.05,
  glare: { opacity: 0.2 },
});

tilt.reset();
tilt.reset(true); // immediate
```

Feature objects are deeply merged. Updating only `glare.opacity` or `spring.damping` keeps
the other current feature values.

## Lifecycle

Instances start immediately unless `autoStart` is false:

```ts
const tilt = new DepthTilt(".card", {
  autoStart: false,
});

tilt.start();
tilt.stop();
tilt.start();
tilt.destroy();
```

`stop()` restores the original inline styles and can be followed by `start()`. `destroy()`
permanently removes listeners, generated glare, CSS variables, classes, and structural
styles.

## Options

```ts
interface DepthTiltOptions {
  maxTilt?: number;                // 14
  perspective?: number;            // 900
  scale?: number;                  // 1.025
  lift?: number;                   // 0
  axis?: "both" | "x" | "y";       // "both"
  reverse?: boolean;               // false
  glare?: boolean | {
    opacity?: number;              // 0.28
    color?: string;                // rgba(255, 255, 255, 0.72)
    size?: number;                 // 58
  };
  sheen?: boolean | {
    opacity?: number;              // 0.24
    color?: string;                // rgba(255, 255, 255, 0.64)
    width?: number;                // 34
  };
  spring?: boolean | {
    stiffness?: number;            // 180
    damping?: number;              // 22
    mass?: number;                 // 1
    precision?: number;            // 0.001
  };
  disableOnTouch?: boolean;        // true
  respectReducedMotion?: boolean;  // true
  reducedMotionBehavior?: "disable" | "instant";
  resetOnLeave?: boolean;          // true
  depthSelector?: string;          // [data-depth]
  className?: string;              // depth-tilt
  autoStart?: boolean;             // true
}
```

## Layout notes

Use the tilt element as a dedicated visual surface. DepthTilt composes with existing
**inline** transforms, but it cannot safely discover and preserve every transform created
by external stylesheets or animations.

Avoid `overflow: hidden` and other CSS grouping properties on the element containing the
3D layers. Browsers flatten `transform-style: preserve-3d` in those cases. Apply rounded
backgrounds to the card and its background layer instead of clipping the 3D container.

## Browser support

DepthTilt targets modern browsers with Pointer Events, CSS transforms, CSS custom
properties, `matchMedia`, and `requestAnimationFrame`.