import { element as el, button, field } from '../dom.js';

const labels = {
  title:['Blocks and columns','Blocchi e colonne'],
  current:['Current block','Blocco selezionato'],
  none:['Message body','Corpo del messaggio'],
  p:['Paragraph','Paragrafo'], h2:['Heading','Titolo'], blockquote:['Quotation','Citazione'],
  ul:['List','Elenco'], img:['Image','Immagine'], hr:['Divider','Separatore'], table:['HTML table','Tabella HTML'],
  content:['Content','Contenuto'], columns:['Column row','Riga di colonne'], column:['Column','Colonna'],
  type:['Block to insert','Blocco da inserire'], add:['Insert block','Inserisci blocco'],
  up:['Move up','Sposta su'], down:['Move down','Sposta giù'], remove:['Remove block','Rimuovi blocco'],
  widths:['Column widths out of 12','Larghezza delle colonne su 12'],
  insertRow:['Insert row','Inserisci riga'], apply:['Apply to selected row','Applica alla riga selezionata'],
  retained:['Content from the removed columns was kept in the last column.','Il contenuto delle colonne rimosse è stato conservato nell’ultima colonna.'],
  removed:['Block removed. Undo restores it.','Blocco rimosso. Annulla modifica permette di ripristinarlo.']
};
const presets = new Map([
  ['12',[100]], ['6 + 6',[50,50]], ['8 + 4',[67,33]], ['4 + 8',[33,67]], ['4 + 4 + 4',[34,33,33]]
]);
const signature = '[data-alchimie-signature]';
const tr = key => labels[key][document.documentElement.lang === 'it' ? 1 : 0];
const contentNodes = node => [...node.childNodes].filter(child => child.nodeType === 1 || (child.nodeType === 3 && child.data.trim()));
const protectsSignature = node => node.nodeType === 1 && (node.matches(signature) || node.querySelector(signature));

function emptyBlock(tag) {
  const block = el(tag);
  block.append(el('br'));
  return block;
}

function addCell(row) {
  const cell = row.insertCell();
  cell.setAttribute('valign','top');
  cell.style.padding = '8px';
  cell.style.verticalAlign = 'top';
  cell.append(emptyBlock('p'));
  return cell;
}

// Only the editor's simple presentation rows can be resized. Imported tables
// stay intact, including their captions, headers, merged cells and extra rows.
function rowPreset(table) {
  if (table?.localName !== 'table' || table.getAttribute('role') !== 'presentation' ||
      table.getAttribute('width') !== '100%' || table.getAttribute('cellpadding') !== '0' ||
      table.getAttribute('cellspacing') !== '0' || table.style.width !== '100%' ||
      table.style.borderCollapse !== 'collapse' || table.children.length !== 1 ||
      table.firstElementChild.localName !== 'tbody' || table.rows.length !== 1) return null;
  const cells = [...table.rows[0].cells];
  if (!cells.length || cells.some(cell => cell.localName !== 'td' || cell.hasAttribute('rowspan') || cell.hasAttribute('colspan'))) return null;
  if (table.style.tableLayout !== 'fixed' || table.getAttribute('border') !== '0') {
    // The original "Insert two columns" tool produced exactly this presentation table.
    const oldPair = table.attributes.length === 5 && table.style.length === 2 &&
      !table.firstElementChild.attributes.length && !table.rows[0].attributes.length &&
      cells.length === 2 && cells.every(cell => cell.attributes.length === 3 && cell.getAttribute('width') === '50%' &&
        cell.getAttribute('valign') === 'top' && [...cell.style].every(prop => /^(?:padding(?:-top|-right|-bottom|-left)?|vertical-align)$/.test(prop)) &&
        cell.style.padding === '8px' && cell.style.verticalAlign === 'top');
    return oldPair ? '6 + 6' : null;
  }
  return [...presets].find(([,widths]) => widths.length === cells.length && widths.every((n,i) => cells[i].getAttribute('width') === n+'%'))?.[0] || null;
}

function resizeRow(table, widths) {
  table.style.tableLayout = 'fixed';
  table.setAttribute('border','0');
  const row = table.rows[0];
  while (row.cells.length < widths.length) addCell(row);
  const last = row.cells[widths.length - 1];
  while (row.cells.length > widths.length) {
    const extra = row.cells[widths.length];
    // Browsers also allow typing directly in a cell, outside a paragraph.
    const blockTags = 'br,p,div,h1,h2,h3,h4,h5,h6,blockquote,table,ul,ol,hr,center';
    if (last.lastChild && extra.firstChild && !last.lastChild.matches?.(blockTags) && !extra.firstChild.matches?.(blockTags)) last.append(el('br'));
    last.append(...extra.childNodes);
    extra.remove();
  }
  widths.forEach((value,i) => row.cells[i].setAttribute('width',value+'%'));
}

function columnTable(widths) {
  const table = el('table');
  for (const [name,value] of Object.entries({role:'presentation',width:'100%',cellpadding:'0',cellspacing:'0'})) {
    table.setAttribute(name,value);
  }
  table.style.width = '100%';
  table.style.borderCollapse = 'collapse';
  table.createTBody().insertRow();
  resizeRow(table,widths);
  return table;
}

function blockName(node,preset) {
  const tag = node.localName;
  if (preset) return tr('columns')+' · '+preset;
  const key = /^h[1-6]$/.test(tag) ? 'h2' : tag === 'ol' ? 'ul' : labels[tag] ? tag : 'content';
  const excerpt = (node.textContent || node.alt || '').trim().replace(/\s+/g,' ').slice(0,42);
  return tr(key)+(excerpt ? ' · '+excerpt : '');
}

export function createEmailLayout({editor,syncVisual,remember,isLocked}) {
  const root = el('details',undefined,'email-layout');
  root.open = true;
  root.append(el('summary',tr('title')));
  const controls = el('div',undefined,'email-layout-controls');
  const current = el('select'), kinds = el('select'), widths = el('select');
  const status = el('p','','hint');
  status.setAttribute('role','status');
  function option(value,label) { const opt = el('option',label); opt.value = value; return opt; }
  for (const kind of ['p','h2','blockquote']) kinds.append(option(kind,tr(kind)));
  for (const choice of presets.keys()) widths.append(option(choice,choice));
  widths.value = '6 + 6';
  let selected = null, entries = [], currentRow = null, activePreset = null;
  function action(key,fn) {
    const ctrl = button(tr(key), () => { if (!isLocked()) fn(); }, 'quiet email-layout-action');
    ctrl.dataset.layoutAction = key;
    return ctrl;
  }
  const up = action('up',()=>move(-1)), down = action('down',()=>move(1)), remove = action('remove',discard);
  const add = action('add',()=>insert(emptyBlock(kinds.value)));
  const insertRow = action('insertRow',()=>insert(columnTable(presets.get(widths.value)),true));
  const apply = action('apply',()=> {
    const table = selectedRow(), choice = presets.get(widths.value);
    if (!table || !rowPreset(table)) return;
    const merged = table.rows[0].cells.length > choice.length;
    resizeRow(table,choice);
    finish(table);
    if (merged) status.textContent = tr('retained');
  });
  const commands = (label,select,...buttons) => {
    const line = el('div',undefined,'email-layout-line');
    line.append(field(tr(label),select),...buttons);
    return line;
  };
  controls.append(commands('current',current,up,down,remove),commands('type',kinds,add),commands('widths',widths,insertRow,apply));
  root.append(controls,status);

  function identify(node) {
    while (node && node !== editor) {
      if (entries.some(item => item.node === node)) return node;
      node = node.parentNode;
    }
    return null;
  }
  function selectedRow() {
    return entries.find(item => item.node === selected)?.table || null;
  }
  function neighbor(delta) {
    if (!selected || !editor.contains(selected) || selected.localName === 'table' && !rowPreset(selected)) return null;
    const siblings = contentNodes(selected.parentNode), target = siblings[siblings.indexOf(selected)+delta];
    return target && !protectsSignature(target) ? target : null;
  }
  function move(delta) {
    const adjacent = neighbor(delta);
    if (!adjacent) return;
    if (delta < 0) adjacent.before(selected); else adjacent.after(selected);
    finish(selected);
  }
  function discard() {
    if (!selected || !editor.contains(selected) || protectsSignature(selected) || selected.localName === 'table' && !rowPreset(selected)) return;
    const parent = selected.parentNode, next = neighbor(1) || neighbor(-1);
    selected.remove();
    // A keyboard user can still place the caret in the last empty column.
    if (parent.localName === 'td' && !contentNodes(parent).length) parent.append(emptyBlock('p'));
    finish(next || (parent.localName === 'td' ? parent.firstChild : null));
    status.textContent = tr('removed');
  }
  function insert(node, row = false) {
    const anchor = (row ? selectedRow() : null) || selected;
    if (anchor && editor.contains(anchor)) anchor.after(node);
    else editor.insertBefore(node,contentNodes(editor).find(protectsSignature) || null);
    finish(node);
  }
  function position(node, returnTo) {
    const range = document.createRange();
    const target = rowPreset(node) ? node.rows[0].cells[0] : node;
    if (!target) {
      const footer = contentNodes(editor).find(protectsSignature);
      if (footer) range.setStartBefore(footer); else { range.selectNodeContents(editor); range.collapse(false); }
    } else if (['img','hr','br','table'].includes(target.localName)) range.setStartAfter(target);
    else { range.selectNodeContents(target); range.collapse(true); }
    range.collapse(true);
    editor.focus({preventScroll:true});
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    remember?.();
    returnTo?.focus({preventScroll:true});
  }
  function select(node) {
    if (selected !== node) {
      selected?.classList?.remove('email-layout-current');
      selected = node;
    }
    selected?.classList?.add('email-layout-current');
  }
  function finish(node) {
    select(node);
    status.textContent = '';
    position(node);
    syncVisual();
    refresh();
  }
  function refresh() {
    entries = [];
    function collect(parent,prefix,table = null) {
      contentNodes(parent).filter(node => !protectsSignature(node)).forEach((node,index) => {
        const number = prefix+(index+1), preset = rowPreset(node);
        entries.push({node, title:number+'. '+blockName(node,preset), table:preset ? node : table});
        if (preset) Array.from(node.rows[0].cells).forEach((cell,i) => collect(cell,number+' / '+tr('column')+' '+(i+1)+' / ',node));
      });
    }
    collect(editor,'');
    if (!entries.some(item=>item.node === selected)) select(null);
    const titles = [tr('none'), ...entries.map(item => item.title)];
    if (current.length !== titles.length || titles.some((title,i)=>current.options[i].textContent !== title)) {
      current.replaceChildren(...titles.map((title,i)=>option(String(i-1),title)));
    }
    current.value = String(entries.findIndex(item => item.node === selected));
    const table = selectedRow(), preset = rowPreset(table);
    if (preset && (table !== currentRow || preset !== activePreset)) widths.value = preset;
    currentRow = table;
    activePreset = preset;
    const locked = editor.contentEditable === 'false';
    controls.inert = locked;
    up.disabled = locked || !neighbor(-1);
    down.disabled = locked || !neighbor(1);
    remove.disabled = locked || !selected || selected.localName === 'table' && !preset;
    apply.disabled = locked || !preset || widths.value === preset;
  }
  current.addEventListener('change',()=> {
    if (isLocked()) return;
    select(entries[Number(current.value)]?.node ?? null);
    position(selected,current);
    refresh();
  });
  widths.addEventListener('change',refresh);
  function fromCanvas(node) {
    if (!node || !editor.contains(node)) return;
    select(identify(node));
    refresh();
  }
  editor.addEventListener('click',event=>fromCanvas(event.target === editor ? document.getSelection()?.focusNode : event.target));
  editor.addEventListener('keyup',()=>fromCanvas(document.getSelection()?.focusNode));
  refresh();
  return {root,refresh};
}
