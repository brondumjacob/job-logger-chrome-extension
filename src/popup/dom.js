export const $ = (id) => document.getElementById(id);

export function setText(element, text) {
  element.textContent = text;
  // Screen readers only announce changes to a live region that was already there.
  element.hidden = !text && element.getAttribute('role') !== 'status';
}

export function make(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}
