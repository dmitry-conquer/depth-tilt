# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

- Keep the optional glare on the card plane so positive-depth content remains visibly
  in front of the highlight.
- Add an independent directional surface sheen for foil and reflective card treatments.
- Let `new DepthTilt()` use the first declarative target and read public configuration
  attributes directly.
- Remove blend-mode compositing from generated light layers to preserve the 3D scene.
- Replace the experimental demo cards with a professional payment card and premium UI
  examples.

## 0.1.0

- Add pointer-driven perspective tilt with configurable maximum angle.
- Add independent `data-depth` layers.
- Add optional moving glare.
- Add spring physics, scale, lift, axis constraints, and reversed motion.
- Add touch filtering and reduced-motion fallbacks.
- Expose live transform and pointer values as CSS custom properties.
- Add declarative multi-element initialization.
- Add interactive Vite demo and test coverage.
