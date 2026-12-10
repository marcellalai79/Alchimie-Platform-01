import { rpc } from '../api.js';
import { button, element } from '../dom.js';
import { withActionIcon } from '../action-icon.js';

const copy = {
  it:{live:'Ultima pubblicazione visibile sul sito', waiting:'Pubblicazione in attesa', queued:'Pubblicazione in coda', building:'Pubblicazione in corso',
    scheduled:'In attesa della sincronizzazione programmata', failed:'La pubblicazione richiede un nuovo tentativo',
    retry:'Riprova pubblicazione', verified:'Ultima verifica', unknown:'Stato della pubblicazione non disponibile',
    nextCheck:'Prossima verifica automatica', due:'Prevista ora', inTime:'tra',
    maintenance:'Sito in manutenzione. I contenuti restano nascosti fino alla riapertura.'},
  en:{live:'Latest publication is live', waiting:'Requesting publication', queued:'Publication queued', building:'Publishing to the site',
    scheduled:'Waiting for the scheduled sync', failed:'Publication needs another attempt', retry:'Retry publication',
    verified:'Last verified', unknown:'Publication status unavailable',
    nextCheck:'Next automatic check', due:'Due now', inTime:'in',
    maintenance:'Site under maintenance. Content stays hidden until the site reopens.'}
};

// UTC minutes used by the scheduled sync in .github/workflows/sync-web-media.yml.
const syncMinutes = [11, 41];

function showSchedule(host, lang, words) {
  const line = element('p', undefined, 'edition-sync');
  const remaining = element('strong');
  remaining.setAttribute('role','timer');
  remaining.setAttribute('aria-live','off');
  remaining.setAttribute('aria-label',words.nextCheck);
  const time = element('time');
  const localTime = new Intl.DateTimeFormat(lang, {hour:'numeric',minute:'2-digit'});
  line.append(element('span',words.nextCheck), remaining, time);
  host.append(line);
  let timer;
  function tick() {
    clearTimeout(timer);
    if (document.hidden) return;
    const now = new Date();
    const next = new Date(now);
    const minute = syncMinutes.find(slot => slot >= now.getUTCMinutes()) ?? 60 + syncMinutes[0];
    next.setUTCMinutes(minute,0,0);
    const seconds = Math.max(0, Math.ceil((next - now) / 1000));
    const value = seconds ? words.inTime + ' ' + Math.floor(seconds / 60) + ' min ' +
      String(seconds % 60).padStart(2,'0') + ' s' : words.due;
    if (remaining.textContent !== value) remaining.textContent = value;
    if (time.dateTime !== next.toISOString()) {
      time.dateTime = next.toISOString();
      time.textContent = localTime.format(next);
    }
    timer = setTimeout(tick, 1000 - now.getMilliseconds());
  }
  tick();
  document.addEventListener('visibilitychange',tick);
  return () => { clearTimeout(timer); document.removeEventListener('visibilitychange',tick); };
}

class SiteRelease extends HTMLElement {
  connectedCallback() {
    const generation = (this.generation ?? 0) + 1;
    this.generation = generation;
    const lang = this.lang === 'it' ? 'it' : 'en';
    const words = copy[lang];
    const status = element('div', undefined, 'actions');
    status.setAttribute('role','status');
    this.replaceChildren(status);
    if (this.hasAttribute('data-maintenance') || globalThis.window?.AlchimieConfig?.siteMaintenance) {
      status.textContent = words.maintenance;
      return;
    }
    const label = element('span');
    const verified = element('small', undefined, 'hint');
    const again = withActionIcon(button(words.retry, () => void refresh(true), 'quiet'),'refresh');
    verified.hidden = again.hidden = true;
    status.append(label, verified, again);
    if (this.hasAttribute('data-schedule')) this.stopClock = showSchedule(this, lang, words);
    let request = 0, retrying = false;
    const refresh = async (retry = false) => {
      if (retrying) return;
      const current = ++request;
      clearTimeout(this.timer);
      if (retry) { retrying = true; again.disabled = true; }
      let state;
      try { state = await rpc(retry ? 'admin_retry_cms_release' : 'admin_cms_release_status'); } catch {}
      if (!this.isConnected || this.generation !== generation || current !== request) return;
      retrying = again.disabled = false;
      const phase = state?.phase === 'dispatching' ? 'waiting' : state?.phase;
      const phaseText = words[phase] || words.unknown;
      if (label.textContent !== phaseText) label.textContent = phaseText;
      verified.hidden = !state?.verified_at;
      if (state?.verified_at) {
        const when = new Date(state.verified_at).toLocaleString(lang);
        const detail = words.verified + ' · ' + when;
        if (verified.textContent !== detail) verified.textContent = detail;
      }
      again.hidden = phase !== 'failed' && phase !== 'scheduled';
      this.timer = setTimeout(refresh, phase === 'live' ? 60000 : 15000);
    };
    this.refresh = refresh;
    void refresh();
  }
  disconnectedCallback() {
    clearTimeout(this.timer);
    this.stopClock?.();
    this.stopClock = this.refresh = null;
  }
}
customElements.define('cms-site-release', SiteRelease);
export function releaseStatus(lang, {schedule = false, maintenance = false} = {}) {
  const node = document.createElement('cms-site-release');
  node.className = 'actions'; node.lang = lang;
  node.toggleAttribute('data-schedule',schedule);
  node.toggleAttribute('data-maintenance',maintenance);
  return node;
}
