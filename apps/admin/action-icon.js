// All action icons share the editor's 24-unit grid and inherit the control's colour.
const paths = {
  'add-page': 'M14 3H5v18h14V8z M14 3v5h5 M9 14h6m-3-3v6',
  'add-offer': 'M3 4h8l10 10-7 7L3 10z M7 7h.15 M11 13h6m-3-3v6',
  'add-article': 'M4 4h16v16H4z M7 8h10 M7 12h3 M7 16h3 M12 15h5m-2.5-2.5v5',
  add: 'M12 5v14 M5 12h14',
  edit: 'm4 15 11-11a1.8 1.8 0 0 1 2.5 0l2.5 2.5a1.8 1.8 0 0 1 0 2.5L9 20l-6 1z M13 6l5 5',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 10v7m4-7v7',
  restore: 'M4 4v5h5 M4.5 9a8 8 0 1 1-.2 6 M12 8v5l3 2',
  history: 'M3 7v5h5 M3.5 11a8.5 8.5 0 1 1 2 7 M12 7v5l4 2',
  refresh: 'M20 3v5h-5 M4 21v-5h5 M20 8a8.5 8.5 0 0 0-15-2 M4 16a8.5 8.5 0 0 0 15 2',
  back: 'M20 12H4 M10 6l-6 6 6 6',
  'arrow-right': 'M4 12h16 M14 6l6 6-6 6',
  preview: 'M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0z',
  save: 'M4 3h12l4 4v14H4z M8 3v6h7V3 M8 21v-7h8v7',
  publish: 'M4 15v5h16v-5 M12 16V3 M7 8l5-5 5 5',
  withdraw: 'M4 15v5h16v-5 M12 3v12 M7 10l5 5 5-5',
  duplicate: 'M8 3h12v13 M4 8h12v13H4z',
  up: 'M12 20V4 M6 10l6-6 6 6',
  down: 'M12 4v16 M6 14l6 6 6-6',
  undo: 'M4 5v6h6 M4 11h10a5 5 0 0 1 0 10h-3',
  image: 'M3 4h18v16H3z M3 17l5-5 4 4 4-6 5 7 M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0z',
  'block-section': 'M3 4h18v16H3z M3 9h18 M9 9v11',
  'block-text': 'M4 5h16 M4 10h13 M4 15h16 M4 20h9',
  'block-image-text': 'M3 4h18v16H3z M3 13l4-4 4 5 M13 9h5 M13 13h5 M13 17h3',
  'block-quote': 'M10 6C6 7 4 10 4 14h6v5H4v-5 M20 6c-4 1-6 4-6 8h6v5h-6v-5',
  'block-button': 'M3 6h18v12H3z M7 12h10m-3-3 3 3-3 3',
  'block-request-form': 'M4 3h16v18H4z M7 7h10 M7 11h2v2H7z M12 12h5 M7 16h2v2H7z M12 17h5',
  close: 'M6 6l12 12 M18 6 6 18',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0z M15 15l6 6',
  desktop: 'M2.5 4h19v13h-19z M12 17v4 M8 21h8',
  phone: 'M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z M11 18.5h2',
  grip: 'M9 6h.25m5.5 0H15 M9 12h.25m5.5 0H15 M9 18h.25m5.5 0H15',
  logout: 'M10 3H4v18h6 M9 12h12 M16 7l5 5-5 5'
};

export function withActionIcon(node, name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'action-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name === 'block-image' ? 'image' : name]);
  svg.append(path);
  node.classList.add('has-action-icon');
  node.prepend(svg);
  return node;
}
