import { withActionIcon } from './action-icon.js';
import { button, element } from './dom.js';

// CSS viewport widths used by the page and email previews.
export const previewDevices = [
  { id: 'mobile', label: 'compactMobile', width: 320 },
  { id: 'iphone', label: 'iphone', width: 402 },
  { id: 'android', label: 'android', width: 360 },
  { id: 'desktop', label: 'desktop', width: 1200 }
];

export function previewDeviceButton({id, label, width}, name, chooseDevice) {
  const control = button(undefined, () => chooseDevice(id), 'quiet');
  const widthLabel = name('previewWidth') + ' ' + width + ' px';
  const deviceLabel = name(label);
  control.append(withActionIcon(element('span', deviceLabel), id === 'desktop' ? 'desktop' : 'phone'),
    element('small', widthLabel));
  control.setAttribute('aria-label', deviceLabel + ', ' + widthLabel);
  control.dataset.action = 'device';
  control.dataset.device = id;
  return control;
}

export function createPreviewViewport(canvas, className, label) {
  const tag = 'alchimie-device-preview';
  if (!customElements.get(tag)) {
    customElements.define(tag, class extends HTMLElement {
      connectedCallback() {
        this.observer = new ResizeObserver(() => this.fit());
        this.observer.observe(this);
        this.fit();
      }
      disconnectedCallback() { this.observer?.disconnect(); }
      setWidth(width) {
        this.firstElementChild.style.width = width + 'px';
        this.previewWidth = width;
        this.fit();
      }
      fit() {
        if (!this.clientWidth || !this.previewWidth) return;
        const style = getComputedStyle(this);
        const available = this.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        this.firstElementChild.style.zoom = String(Math.min(1, available / this.previewWidth));
      }
    });
  }
  const viewport = document.createElement(tag);
  viewport.className = className;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', label);
  viewport.tabIndex = 0;
  viewport.append(canvas);
  return viewport;
}
