import { button, element } from './dom.js';

const copy = {
  en:{ viewer:'Enlarged screenshot', region:'Screenshot', fit:'Fit to screen', actual:'Actual size', close:'Close' },
  it:{ viewer:'Schermata ingrandita', region:'Schermata', fit:'Adatta allo schermo', actual:'Dimensioni reali', close:'Chiudi' }
};

export function installHelpReader(panel) {
  panel.addEventListener('change', event => {
    if (!event.target.matches('.help-tutorial-filter input')) return;
    for (const input of panel.querySelectorAll('.help-tutorial-filter input')) input.checked = event.target.checked;
  });
  // Browsers without dialog support can still open the original local image.
  if (!globalThis.HTMLDialogElement?.prototype.showModal) return;
  for (const link of panel.querySelectorAll('.help-image-link')) link.setAttribute('aria-haspopup','dialog');

  panel.addEventListener('click', event => {
    const link = event.target.closest('.help-image-link');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const text = copy[link.closest('article').lang];
    const dialog = element('dialog',undefined,'help-image-dialog');
    dialog.setAttribute('aria-label',text.viewer);
    const tools = element('div',undefined,'help-image-tools');
    const viewport = element('div',undefined,'help-image-scroll');
    viewport.setAttribute('role','region');
    viewport.setAttribute('aria-label',text.region);
    viewport.tabIndex = 0;
    viewport.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const step = 64;
      const offset = {ArrowLeft:[-step,0], ArrowRight:[step,0], ArrowUp:[0,-step], ArrowDown:[0,step]}[event.key];
      if (offset) {
        event.preventDefault();
        viewport.scrollBy(...offset);
      }
    });
    const image = element('img');
    image.alt = link.querySelector('img').alt;
    image.src = link.href;
    const resize = button(text.fit,() => {
      const fitted = viewport.toggleAttribute('data-fit');
      resize.textContent = fitted ? text.actual : text.fit;
      viewport.tabIndex = fitted ? -1 : 0;
      viewport.scrollTo(0,0);
    },'quiet');
    const close = button(text.close,() => dialog.close(),'brand-button brand-button--secondary');
    close.autofocus = true;
    tools.append(resize,close);
    viewport.append(image);
    dialog.append(tools,viewport);
    panel.append(dialog);

    const visibility = new MutationObserver(() => {
      if (link.closest('[hidden]')) dialog.close();
    });
    dialog.addEventListener('close', () => {
      visibility.disconnect();
      dialog.remove();
      if (link.isConnected && !link.closest('[hidden]')) link.focus({preventScroll:true});
    },{once:true});
    dialog.showModal();
    visibility.observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['hidden']});
  });
}
