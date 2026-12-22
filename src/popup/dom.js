export const $ = (id) => document.getElementById(id);

export function setText(element, text) {
  element.textContent = text;
  element.hidden = !text;
}

export function make(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}
