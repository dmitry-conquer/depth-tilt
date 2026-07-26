import DepthTilt, {
  depthTiltDefaults,
  type DepthTiltAxis,
  type DepthTiltUpdateOptions,
} from "../src";

const toolbar = document.querySelector<HTMLFormElement>("[data-toolbar]");
const resetButton = document.querySelector<HTMLButtonElement>("[data-reset]");
const cards = [...document.querySelectorAll<HTMLElement>("[data-depth-tilt]")];
const variableSource = document.querySelector<HTMLElement>("[data-variable-source]");

if (!toolbar || !resetButton || !cards.length || !variableSource) {
  throw new Error("DepthTilt demo elements are missing.");
}

const instances = cards.map(card => new DepthTilt(card));

const field = <T extends HTMLInputElement | HTMLSelectElement>(name: string): T => {
  const element = toolbar.elements.namedItem(name);
  if (!(element instanceof HTMLElement)) throw new Error(`Missing demo field: ${name}`);
  return element as T;
};

const updateText = (selector: string, value: string): void => {
  document.querySelectorAll<HTMLElement>(selector).forEach(element => {
    element.textContent = value;
  });
};

const readOptions = (): DepthTiltUpdateOptions => ({
  maxTilt: Number(field<HTMLInputElement>("maxTilt").value),
  perspective: Number(field<HTMLInputElement>("perspective").value),
  scale: Number(field<HTMLInputElement>("scale").value),
  lift: Number(field<HTMLInputElement>("lift").value),
  axis: field<HTMLSelectElement>("axis").value as DepthTiltAxis,
  reverse: field<HTMLInputElement>("reverse").checked,
  resetOnLeave: field<HTMLInputElement>("resetOnLeave").checked,
  spring: field<HTMLInputElement>("springEnabled").checked
    ? {
        stiffness: Number(field<HTMLInputElement>("stiffness").value),
        damping: Number(field<HTMLInputElement>("damping").value),
      }
    : false,
});

const render = (): void => {
  const options = readOptions();
  const springEnabled = field<HTMLInputElement>("springEnabled").checked;
  const glareEnabled = field<HTMLInputElement>("glareEnabled").checked;
  const glareOpacity = Number(field<HTMLInputElement>("glareOpacity").value);
  const glareSize = Number(field<HTMLInputElement>("glareSize").value);
  const sheenEnabled = field<HTMLInputElement>("sheenEnabled").checked;
  const sheenOpacity = Number(field<HTMLInputElement>("sheenOpacity").value);
  const sheenWidth = Number(field<HTMLInputElement>("sheenWidth").value);

  field<HTMLInputElement>("stiffness").disabled = !springEnabled;
  field<HTMLInputElement>("damping").disabled = !springEnabled;
  field<HTMLInputElement>("glareOpacity").disabled = !glareEnabled;
  field<HTMLInputElement>("glareSize").disabled = !glareEnabled;
  field<HTMLInputElement>("sheenOpacity").disabled = !sheenEnabled;
  field<HTMLInputElement>("sheenWidth").disabled = !sheenEnabled;

  instances.forEach((instance, index) => {
    const supportsGlare =
      cards[index]?.hasAttribute("data-depth-tilt-glare") ?? false;
    const supportsSheen =
      cards[index]?.hasAttribute("data-depth-tilt-sheen") ?? false;
    instance.update({
      ...options,
      glare:
        glareEnabled && supportsGlare
          ? {
              opacity: glareOpacity,
              size: glareSize,
              color: "rgba(255, 255, 255, 0.72)",
            }
          : false,
      sheen:
        sheenEnabled && supportsSheen
          ? {
              opacity: sheenOpacity,
              width: sheenWidth,
              color: "rgba(255, 255, 255, 0.64)",
            }
          : false,
    });
  });

  updateText("[data-output='maxTilt']", `${options.maxTilt}°`);
  updateText("[data-output='perspective']", `${options.perspective}px`);
  updateText("[data-output='scale']", `${options.scale}×`);
  updateText("[data-output='lift']", `${options.lift}px`);
  updateText("[data-output='stiffness']", field<HTMLInputElement>("stiffness").value);
  updateText("[data-output='damping']", field<HTMLInputElement>("damping").value);
  updateText("[data-output='glareOpacity']", glareOpacity.toFixed(2));
  updateText("[data-output='glareSize']", `${glareSize}%`);
  updateText("[data-output='sheenOpacity']", sheenOpacity.toFixed(2));
  updateText("[data-output='sheenWidth']", `${sheenWidth}%`);
};

const renderVariables = (): void => {
  const style = variableSource.style;
  updateText(
    "[data-live='rotateX']",
    style.getPropertyValue("--depth-tilt-rotate-x") || "0deg",
  );
  updateText(
    "[data-live='rotateY']",
    style.getPropertyValue("--depth-tilt-rotate-y") || "0deg",
  );
  updateText(
    "[data-live='pointerX']",
    style.getPropertyValue("--depth-tilt-pointer-x") || "50%",
  );
  updateText(
    "[data-live='pointerY']",
    style.getPropertyValue("--depth-tilt-pointer-y") || "50%",
  );
  requestAnimationFrame(renderVariables);
};

toolbar.addEventListener("input", render);
resetButton.addEventListener("click", () => {
  toolbar.reset();
  render();
});

window.addEventListener(
  "pagehide",
  () => {
    instances.forEach(instance => instance.destroy());
  },
  { once: true },
);

render();
renderVariables();

Object.assign(window, {
  depthTilt: instances,
  depthTiltDefaults,
});
