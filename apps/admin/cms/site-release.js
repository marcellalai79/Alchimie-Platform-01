import { rpc } from '../api.js';
import { button, element } from '../dom.js';
import { withActionIcon } from '../action-icon.js';

const copy = {
  it:{live:'Ultima pubblicazione visibile sul sito', waiting:'Pubblicazione in attesa', queued:'Pubblicazione in coda', building:'Pubblicazione in corso',
    scheduled:'In attesa della sincronizzazione programmata', failed:'La pubblicazione richiede un nuovo tentativo',
    retry:'Riprova pubblicazione', verified:'Ultima verifica', unknown:'Stato della pubblicazione non disponibile',
    maintenance:'Sito in manutenzione. I contenuti restano nascosti fino alla riapertura.'},
  en:{live:'Latest publication is live', waiting:'Requesting publication', queued:'Publication queued', building:'Publishing to the site',
    scheduled:'Waiting for the scheduled sync', failed:'Publication needs another attempt', retry:'Retry publication',
    verified:'Last verified', unknown:'Publication status unavailable',
    maintenance:'Site under maintenance. Content stays hidden until the site reopens.'}
};
class SiteRelease extends HTMLElement {
  connectedCallback() {
    const generation = (this.generation ?? 0) + 1;
    this.generation = generation;
    const lang = this.lang === 'it' ? 'it' : 'en';
    const words = copy[lang];
    if (globalThis.window?.AlchimieConfig?.siteMaintenance) {
      this.replaceChildren(element('span', words.maintenance));
      return;
    }
    const refresh = async (retry = false) => {
      clearTimeout(this.timer);
      let state;
      try { state = await rpc(retry ? 'admin_retry_cms_release' : 'admin_cms_release_status'); } catch {}
      if (!this.isConnected || this.generation !== generation) return;
      const phase = state?.phase === 'dispatching' ? 'waiting' : state?.phase;
      const label = element('span', words[phase] || words.unknown);
      this.replaceChildren(label);
      if (state?.verified_at) {
        const when = new Date(state.verified_at).toLocaleString(lang);
        this.append(element('small', words.verified + ' · ' + when, 'hint'));
      }
      if (phase === 'failed' || phase === 'scheduled') {
        const again = button(words.retry, () => { again.disabled = true; void refresh(true); }, 'quiet');
        this.append(withActionIcon(again,'refresh'));
      }
      this.timer = setTimeout(refresh, phase === 'live' ? 60000 : 15000);
    };
    void refresh();
  }
  disconnectedCallback() { clearTimeout(this.timer); }
}
customElements.define('cms-site-release', SiteRelease);
export function releaseStatus(lang) {
  const node = document.createElement('cms-site-release');
  node.className = 'actions'; node.lang = lang;
  node.setAttribute('role','status');
  return node;
}
