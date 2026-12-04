import { element as el } from '../dom.js';

export const secondary = 'secondary brand-button brand-button--secondary';

export function button(text, onClick, className = secondary) {
  const node = el('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export function field(title, control) {
  const label = el('label');
  label.append(el('span', title), control);
  return label;
}

export function input(name, value, maxLength) {
  const node = el('input');
  node.name = name;
  node.value = value || '';
  node.maxLength = maxLength;
  node.required = true;
  return node;
}

export function select(name, value, options) {
  const node = el('select');
  node.name = name;
  for (const [id, label] of options) {
    const option = el('option', label);
    option.value = id;
    node.append(option);
  }
  node.value = value;
  return node;
}

export function header(t, key, actions) {
  const head = el('div', undefined, 'section-head');
  const heading = el('h1', t(key));
  heading.tabIndex = -1;
  head.append(heading);
  if (actions.length) {
    const group = el('div', undefined, 'actions');
    group.append(...actions);
    head.append(group);
  }
  return head;
}

export function requestState(root, { feedback, handleError, render }) {
  let pending = false, generation = 0;
  async function run(action, invalid = 'mailInvalid', conflict = 'mailConflict', duplicate = conflict) {
    if (pending) return;
    const token = generation;
    pending = true;
    feedback();
    render();
    try {
      await action(() => generation === token);
    } catch (error) {
      if (token !== generation) return;
      if (error.code === '22023') feedback(invalid, 'error');
      else if (error.code === '23505') feedback(duplicate, 'error');
      else if (error.code === '40001' || error.status === 409) feedback(conflict, 'error');
      else handleError(error);
    } finally {
      if (token === generation) {
        pending = false;
        render();
      }
    }
  }

  function lockView() {
    root.inert = pending;
    if (pending) {
      root.setAttribute('aria-busy', 'true');
      for (const control of root.querySelectorAll('button, input, select, textarea')) control.disabled = true;
    } else root.removeAttribute('aria-busy');
  }

  return {
    run, lockView, get pending() { return pending; },
    reset() { generation++; pending = false; lockView(); }
  };
}
