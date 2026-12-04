import { operationsFieldHelp } from './field-help-operations.js';
import { cmsFieldHelp } from './cms/field-help.js';
import { mailFieldHelp } from './mail/field-help.js';
import { marketingFieldHelp } from './marketing/field-help.js';

const definitions = [...operationsFieldHelp, ...cmsFieldHelp, ...marketingFieldHelp, ...mailFieldHelp];
const controls = 'input:not([type="hidden"]), select, textarea:not([hidden]), .rich-editable';

export function installFieldHelp(main) {
  const bindings = new WeakMap();
  const groups = new WeakMap();
  let active, pinned = false, closeTimer, sequence = 0;
  let language = document.documentElement.lang;
  const italian = () => document.documentElement.lang === 'it';

  function close() {
    clearTimeout(closeTimer);
    if (active) active.tip.hidden = true;
    active = null;
    pinned = false;
  }

  function position() {
    if (!active) return;
    const { button, tip } = active;
    if (!button.getClientRects().length) return close();
    const box = button.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(box.right - width, document.documentElement.clientWidth - width - 8)) + 'px';
    const below = box.bottom + 5;
    const top = below + height > window.innerHeight - 8 ? box.top - height - 5 : below;
    tip.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px';
  }

  function open(entry) {
    clearTimeout(closeTimer);
    if (active !== entry) close();
    active = entry;
    entry.tip.hidden = false;
    position();
  }

  function update(entry) {
    const { caption, label, tip, button, copy } = entry;
    const name = caption?.textContent.trim() || label?.getAttribute('aria-label');
    button.setAttribute('aria-label', name ? (italian() ? 'Aiuto per ' : 'Help for ') + name : italian() ? 'Aiuto sul campo' : 'Field help');
    tip.textContent = copy[italian() ? 3 : 2];
  }

  // Keep the help button outside the label so tapping it never selects,
  // submits or changes the associated field.
  function makeHelp(anchor, caption, label, copy) {
    const wrap = document.createElement('div');
    wrap.className = 'field-help';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'field-help-trigger';
    button.textContent = '?';
    const tip = document.createElement('span');
    tip.id = 'field-explanation-' + ++sequence;
    tip.className = 'field-help-tip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    button.setAttribute('aria-describedby', tip.id);
    const focused = anchor.contains(document.activeElement) ? document.activeElement : null;
    anchor.before(wrap);
    wrap.append(anchor, button, tip);
    focused?.focus({ preventScroll: true });
    const entry = { button, tip, caption, label, copy };
    const leave = () => {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        if (active === entry && !pinned && document.activeElement !== button) close();
      }, 180);
    };
    button.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') open(entry); });
    tip.addEventListener('pointerenter', () => clearTimeout(closeTimer));
    tip.addEventListener('pointerleave', leave);
    button.addEventListener('pointerleave', leave);
    button.addEventListener('focus', () => open(entry));
    button.addEventListener('blur', () => { if (active === entry) close(); });
    button.addEventListener('click', () => {
      if (active === entry && pinned) close();
      else { open(entry); pinned = true; }
    });
    update(entry);
    return entry;
  }

  function bind(control) {
    if (control.hidden || bindings.has(control)) return;
    const copy = definitions.find(([panel, field]) => control.matches(field) && control.closest(panel));
    if (!copy) return;
    let entry;
    const group = control.name === 'subscriber' && control.closest('.subscriber-directory');
    if (group) {
      entry = groups.get(group);
      if (!entry) {
        const caption = document.createElement('span');
        caption.textContent = italian() ? 'Selezione degli iscritti' : 'Subscriber selection';
        group.prepend(caption);
        entry = makeHelp(caption, caption, group, copy);
        entry.button.parentElement.classList.add('field-help-group');
        groups.set(group, entry);
      }
    } else {
      const label = control.labels?.[0] || control.closest('label');
      const caption = control.matches('.rich-editable')
        ? document.getElementById(control.getAttribute('aria-labelledby')) : label?.querySelector(':scope > span') || label;
      const anchor = label || caption;
      if (!anchor) return;
      if (caption instanceof Element && caption !== label && !control.hasAttribute('aria-labelledby') && !control.hasAttribute('aria-label')) {
        caption.id ||= 'field-caption-' + ++sequence;
        control.setAttribute('aria-labelledby', caption.id);
      }
      // Some standalone upload labels have other controls as siblings.
      entry = makeHelp(anchor, caption === label && label?.contains(control) ? null : caption, label, copy);
      if (!entry.caption && label) {
        entry.caption = [...label.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
        update(entry);
      }
    }
    bindings.set(control, entry);
    const ids = new Set((control.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
    ids.add(entry.tip.id);
    control.setAttribute('aria-describedby', [...ids].join(' '));
  }

  function scan(node) {
    if (!(node instanceof Element) || node.closest('.field-help-tip, .rich-editable [contenteditable="false"]')) return;
    if (node.matches(controls)) bind(node);
    node.querySelectorAll(controls).forEach(bind);
  }

  scan(main);
  new MutationObserver(changes => {
    if (active && !active.button.getClientRects().length) close();
    for (const change of changes) {
      for (const node of change.addedNodes) scan(node);
    }
  }).observe(main, { childList: true, subtree: true });

  new MutationObserver(() => {
    if (language === document.documentElement.lang) return;
    language = document.documentElement.lang;
    close();
    for (const group of main.querySelectorAll('.subscriber-directory')) {
      const entry = groups.get(group);
      if (entry) entry.caption.textContent = italian() ? 'Selezione degli iscritti' : 'Subscriber selection';
    }
    const visibleEntries = new Set([...main.querySelectorAll(controls)].map(control => bindings.get(control)).filter(Boolean));
    visibleEntries.forEach(update);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && active) close(); });
  document.addEventListener('pointerdown', event => {
    if (active && !active.button.contains(event.target) && !active.tip.contains(event.target)) close();
  }, true);
  window.addEventListener('scroll', position, true);
  window.addEventListener('resize', position);
}
