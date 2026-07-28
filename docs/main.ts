import DepthTilt, {
  depthTiltDefaults,
  type DepthTiltAxis,
  type DepthTiltOptions,
  type DepthTiltUpdateOptions,
} from "../src";

const toolbar = document.querySelector<HTMLFormElement>("[data-toolbar]");
const resetButton = document.querySelector<HTMLButtonElement>("[data-reset]");
const capabilityCards = [
  ...document.querySelectorAll<HTMLElement>("[data-depth-tilt][data-capability]"),
];
const playgroundCards = [
  ...document.querySelectorAll<HTMLElement>("[data-depth-tilt]:not([data-capability])"),
];

if (!toolbar || !resetButton || !playgroundCards.length || !capabilityCards.length) {
  throw new Error("DepthTilt demo elements are missing.");
}

const getCapabilityOptions = (card: HTMLElement): DepthTiltOptions => {
  switch (card.dataset.capability) {
    case "layers":
      return { scale: 1.015, lift: 3 };
    case "spring":
      return { scale: 1.02, spring: { stiffness: 95, damping: 6 } };
    case "axis":
      return { axis: "y", scale: 1.015 };
    case "click":
    case "hover":
      return { scale: 1.01, flipDuration: 560 };
    default:
      return { scale: 1.02 };
  }
};

const capabilityInstances = capabilityCards.map(
  card => new DepthTilt(card, getCapabilityOptions(card)),
);
const playgroundInstances = playgroundCards.map(card => new DepthTilt(card));
const instances = [...capabilityInstances, ...playgroundInstances];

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

  field<HTMLInputElement>("stiffness").disabled = !springEnabled;
  field<HTMLInputElement>("damping").disabled = !springEnabled;

  playgroundInstances.forEach(instance => {
    instance.update(options);
  });

  updateText("[data-output='maxTilt']", `${options.maxTilt}°`);
  updateText("[data-output='perspective']", `${options.perspective}px`);
  updateText("[data-output='scale']", `${options.scale}×`);
  updateText("[data-output='lift']", `${options.lift}px`);
  updateText("[data-output='stiffness']", field<HTMLInputElement>("stiffness").value);
  updateText("[data-output='damping']", field<HTMLInputElement>("damping").value);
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

Object.assign(window, {
  depthTilt: instances,
  depthTiltDefaults,
});
