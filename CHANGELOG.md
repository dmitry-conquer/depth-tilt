# Changelog

All notable changes to this project will be documented in this file.

## 0.2.2 - 2026-07-30

- Added pnpm, npm, and Yarn installation commands to the README.
- Added a browser-ready CDN example.

## 0.2.1 - 2026-07-29

- Let `new DepthTilt()` and selector targets initialize every matching tilt element.
- Add the `elements` getter and apply lifecycle methods across all matched elements.

## 0.2.0 - 2026-07-27

- Remove the generated cursor-highlight effect and its public API, layer, CSS variable,
  demo controls, documentation, and tests.
- Remove the collection helper; use `DepthTilt` as the single public initializer.
- Make the package explicitly browser-only by removing server-rendering guards.
- Update the enabled spring defaults and demo controls to stiffness 160 and damping 9.
- Add zero-CSS front/back flipping with a generated full-surface flipper, manual methods,
  and declarative hover or accessible click triggers. Initial mounting never animates.
- Let `new DepthTilt()` use the first declarative target and read public configuration
  attributes directly.
- Replace the experimental demo cards with a professional payment card and premium UI
  examples.

## 0.1.0

- Add pointer-driven perspective tilt with configurable maximum angle.
- Add independent `data-depth` layers.
- Add spring physics, scale, lift, axis constraints, and reversed motion.
- Add touch filtering and reduced-motion fallbacks.
- Expose live transform and pointer values as CSS custom properties.
- Add declarative multi-element initialization.
- Add interactive Vite demo and test coverage.
