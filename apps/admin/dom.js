export const byId = id => document.getElementById(id);

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export const secondary = 'secondary brand-button brand-button--secondary';

export function button(text, onClick, className = secondary) {
  const node = element('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export function field(title, control) {
  const label = element('label');
  label.append(element('span', title), control);
  return label;
}

export function select(name, value, options) {
  const node = element('select');
  node.name = name;
  for (const [id, label] of options) {
    const option = element('option', label);
    option.value = id;
    node.append(option);
  }
  node.value = value;
  return node;
}
