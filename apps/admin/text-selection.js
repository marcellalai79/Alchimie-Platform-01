const editorialBlocks = 'p,h2,h3,blockquote,li,div';
const inlineTags = 'a,abbr,b,br,code,del,em,font,i,img,mark,s,small,span,strike,strong,sub,sup,u';

// Typing into an empty contenteditable can leave bare text next to normal blocks.
// Wrap only those inline siblings so paragraph formatting has a persistent target.
export function normaliseAlignmentRange(editor, range) {
  const children = [...editor.childNodes];
  const boundaries = [[range.startContainer, range.startOffset], [range.endContainer, range.endOffset]];
  const runs = [];
  let run;
  for (const child of children) {
    if (child.nodeType !== Node.TEXT_NODE && (!child.matches?.(inlineTags) || child.contentEditable === 'false')) {
      run = null;
      continue;
    }
    if (!run) { run = []; runs.push(run); }
    run.push(child);
  }
  const caretChild = range.collapsed && range.startContainer === editor &&
    (children[range.startOffset] || children.at(-1));
  const touched = runs.filter(nodes =>
    nodes.some(node => node.nodeType === Node.ELEMENT_NODE || node.textContent.trim() || node === range.startContainer) &&
    nodes.some(node => node === caretChild || range.intersectsNode(node)));
  for (const nodes of touched) {
    const paragraph = document.createElement('p');
    nodes[0].before(paragraph);
    for (const child of nodes) paragraph.append(child);
  }
  if (!children.length) {
    const paragraph = document.createElement('p');
    paragraph.append(document.createElement('br'));
    editor.append(paragraph);
    range.setStart(paragraph, 0);
    range.collapse(true);
  } else if (touched.length) {
    for (const [i, [node, offset]] of boundaries.entries()) {
      const end = i === 1;
      if (node !== editor) {
        if (end) range.setEnd(node, offset); else range.setStart(node, offset);
      } else if (children[offset]) {
        if (end) range.setEndBefore(children[offset]); else range.setStartBefore(children[offset]);
      } else {
        if (end) range.setEndAfter(children.at(-1)); else range.setStartAfter(children.at(-1));
      }
    }
  } else return range;
  const selection = editor.ownerDocument.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  return range;
}

export function selectedTextBlocks(editor, range, selector = editorialBlocks) {
  function containing(node) {
    const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    const block = element?.closest(selector);
    return block && block !== editor && editor.contains(block) && !element.closest('[contenteditable="false"]') ? block : null;
  }
  if (range.collapsed) {
    const point = range.startContainer;
    let block = containing(point);
    if (!block) {
      const child = point.childNodes[range.startOffset] || point.lastChild;
      block = containing(child);
      if (!block && child?.querySelectorAll) {
        const nested = child.querySelectorAll(selector);
        block = containing(point.childNodes[range.startOffset] ? nested[0] : nested[nested.length - 1]);
      }
    }
    return block ? [block] : [];
  }
  const blocks = new Set();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (!range.intersectsNode(node) || node.contentEditable === 'false') return NodeFilter.FILTER_REJECT;
      return node.nodeType === Node.TEXT_NODE || !node.hasChildNodes() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE && (node === range.endContainer && !range.endOffset ||
        node === range.startContainer && node.length === range.startOffset)) continue;
    const block = containing(node);
    if (block) blocks.add(block);
  }
  return [...blocks];
}
