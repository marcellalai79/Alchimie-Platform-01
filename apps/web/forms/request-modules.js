(() => {
  const previewOnly = document.currentScript?.hasAttribute('data-preview-only');
  const website = 'https://alchimiejourney.com';
  const language = {
    en: {
      name: 'Name', email: 'Email', optional: 'optional', choose: 'Choose an option',
      consent: 'I agree to be contacted by Alchimie about this request.', privacy: 'Privacy policy',
      send: 'Send request', sending: 'Sending…', accepted: 'Thank you. We received your request.',
      loadError: 'The form could not be loaded.', retry: 'Try again', contact: 'Email Alchimie',
      deliveryErr: 'We could not confirm delivery. Try again or email us.',
      changed: 'The form has changed. Please review your answers and send it again.',
      unavailable: 'This form is no longer available.', emailErr: 'Enter a valid email address.',
      consentErr: 'Please confirm that we can contact you.', required: 'Please complete this field.',
      previewInfo: 'Test this form locally with sample answers.', previewSend: 'Simulate submission',
      previewAccepted: 'Simulation complete. Your sample answers stayed in this preview.', previewAgain: 'Try the form again',
      previewTitle: 'Untitled form', previewField: 'Field', previewOption: 'Option', previewMedia: 'Attachment',
    },
    it: {
      name: 'Nome', email: 'Email', optional: 'facoltativo', choose: 'Seleziona un’opzione',
      consent: 'Acconsento a essere contattato da Alchimie in merito a questa richiesta.', privacy: 'Informativa sulla privacy',
      send: 'Invia richiesta', sending: 'Invio in corso…', accepted: 'Grazie. Abbiamo ricevuto la tua richiesta.',
      loadError: 'Non è stato possibile caricare il modulo.', retry: 'Riprova', contact: 'Scrivi ad Alchimie',
      deliveryErr: 'Non è stato possibile confermare l’invio. Riprova o scrivici.',
      changed: 'Il modulo è cambiato. Controlla le tue risposte e invialo di nuovo.',
      unavailable: 'Questo modulo non è più disponibile.', emailErr: 'Inserisci un indirizzo email valido.',
      consentErr: 'Conferma il consenso per essere contattato.', required: 'Completa questo campo.',
      previewInfo: 'Prova il modulo in questa anteprima con dati di esempio.', previewSend: 'Simula invio',
      previewAccepted: 'Simulazione completata. I dati di prova sono rimasti in questa anteprima.', previewAgain: 'Prova di nuovo',
      previewTitle: 'Modulo senza titolo', previewField: 'Campo', previewOption: 'Opzione', previewMedia: 'Allegato',
    },
  };
  function formCopy(lang) {
    const settings = window.AlchimieSiteSettings?.[lang];
    return Object.fromEntries(Object.entries(language[lang]).map(([key,fallback]) => [key,settings?.['requestForm.'+key] ?? fallback]));
  }
  const contactHref = () => 'mailto:' + (window.AlchimieSiteSettings?.shared?.['contact.email'] ?? 'info@alchimiejourney.com');
  // DC may replace a first-paint block when it mounts. Keep its draft in this page only.
  const instances = new Map();
  const pending = new Map();
  const element = (tag, text) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const button = (text, type = 'button') => {
    const node = element('button', text);
    node.type = type;
    node.className = 'brand-button';
    return node;
  };
  const link = (text, href) => {
    const node = element('a', text);
    node.href = href;
    node.className = 'brand-link';
    return node;
  };
  const redraw = state => state.views.forEach(view => view.render());

  function previewDocument(doc, lang) {
    const copy = language[lang];
    const text = value => typeof value === 'string' ? value.trim() : '';
    const items = (value,count) => Array.isArray(value) ? value.slice(0,count) : [];
    function stableId(id, index, seen) {
      if (typeof id !== 'string' || id.length > 96 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || seen.has(id)) return 'preview:'+index;
      seen.add(id);
      return id;
    }
    const fields = new Set();
    return {
      [lang]: {title:text(doc?.[lang]?.title) || copy.previewTitle,description:text(doc?.[lang]?.description)},
      fields:items(doc?.fields,50).map((field,index) => {
        const options = new Set();
        return {
          type:['text','textarea','select','checkbox'].includes(field?.type) ? field.type : 'text',
          id:stableId(field?.id,index,fields), required:field?.required === true,
          [lang]:{label:text(field?.[lang]?.label) || copy.previewField+' '+(index+1)},
          options:items(field?.options,50).map((item,i) => ({
            id:stableId(item?.id,i,options), [lang]:text(item?.[lang]) || copy.previewOption+' '+(i+1)
          }))
        };
      }),
      media:items(doc?.media,12).map((item,i) => ({
        kind:item?.kind, url:item?.url, [lang]:{label:text(item?.[lang]?.label) || copy.previewMedia+' '+(i+1)}
      }))
    };
  }

  function formMedia(item, lang, preview) {
    const label = item?.[lang]?.label;
    if (typeof label !== 'string' || !label.trim() || typeof item.url !== 'string' ||
        !['image','audio','video','document'].includes(item.kind)) return null;
    let url;
    try {
      const address = preview?.resolveMedia ? preview.resolveMedia(item) : item.url;
      if (typeof address !== 'string' || /[\s\\]/.test(address)) return null;
      const local = /^\/(?:assets|media)\//.test(address);
      url = new URL(address, preview ? website : location.origin);
      const storage = preview && window.AlchimieConfig?.supabaseUrl && url.origin === new URL(window.AlchimieConfig.supabaseUrl).origin &&
        url.pathname.startsWith('/storage/v1/object/public/web-media/');
      const localStorage = storage && url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
      if ((!local && !/^https:\/\//i.test(address) && !localStorage) || url.username || url.password ||
          (local && !/^\/(?:assets|media)\//.test(url.pathname))) return null;
    } catch { return null; }

    if (item.kind === 'image') {
      const image = element('img');
      image.alt = label;
      image.loading = 'lazy';
      image.decoding = 'async';
      image.referrerPolicy = 'no-referrer';
      image.src = url.href;
      return image;
    }
    const open = link(label, url.href);
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    if (item.kind === 'document' || !/\.(?:mp4|webm|m4a|mp3|ogg)$/i.test(url.pathname)) return open;
    const figure = element('figure');
    const player = element(item.kind);
    player.controls = true;
    player.preload = 'none';
    player.setAttribute('aria-label', label);
    player.src = url.href;
    const caption = element('figcaption');
    caption.append(open);
    figure.append(player, caption);
    return figure;
  }

  async function refresh(state, changed = false) {
    if (state.loading) return;
    state.loading = true;
    try {
      if (!pending.has(state.key)) {
        const lookup = window.AlchimieSubmissions.loadModule(state.key).finally(() => pending.delete(state.key));
        pending.set(state.key, lookup);
      }
      const result = await pending.get(state.key);
      if (!changed && (state.sending || state.status === 'accepted')) return;
      if (result === null) {
        state.status = changed ? 'unavailable' : 'hidden';
        state.definition = null;
        state.draft.clear();
        state.attempt = {};
      } else {
        if (result.module_key !== state.key || !Number.isInteger(result.revision) || !Array.isArray(result.document?.fields)) {
          throw new Error('Invalid form');
        }
        if (changed || (state.definition && state.definition.revision !== result.revision)) {
          state.message = 'changed';
          state.draft.delete('consent');
          const current = new Map(result.document.fields.map(field => ['field-' + field.id, field]));
          for (const [name, stored] of state.draft) {
            if (!name.startsWith('field-')) continue;
            const field = current.get(name);
            if (field?.type !== stored.type || (field.type === 'select' && !field.options.some(option => option.id === stored.value))) {
              state.draft.delete(name);
            }
          }
          state.attempt = {};
        }
        state.definition = result;
        state.status = 'ready';
      }
    } catch {
      state.status = 'loadError';
    } finally {
      state.loading = false;
      redraw(state);
    }
  }

  class RequestForm extends HTMLElement {
    setPreview(doc, lang, {resolveMedia} = {}) {
      this.state?.views.delete(this);
      this.lang = lang === 'it' ? 'it' : 'en';
      this.copy = formCopy(this.lang);
      this.classList.add('page-request-form');
      this.state = {lang:this.lang, preview:{resolveMedia}, status:'ready', draft:new Map(), views:new Set(),
        definition:{document:previewDocument(doc,this.lang)}};
      if (this.isConnected) this.connectedCallback();
    }

    connectedCallback() {
      if (this.state?.preview) {
        this.state.views.add(this);
        this.render();
        return;
      }
      if (previewOnly) { this.hidden = true; return; }
      const key = this.dataset.moduleKey;
      const lang = this.lang;
      if (!key || !Object.hasOwn(language, lang)) return;
      const id = JSON.stringify([this.dataset.layout, this.dataset.blockId, key, lang]);
      if (!instances.has(id)) {
        instances.set(id, { key, lang, status: 'new', views: new Set(), draft: new Map(), attempt: {} });
      }
      this.state = instances.get(id);
      this.state.views.add(this);
      this.copy = formCopy(lang);
      if (this.state.status === 'new') refresh(this.state);
      this.render();
    }

    disconnectedCallback() { this.state?.views.delete(this); }

    render() {
      const { state, copy } = this;
      this.replaceChildren();
      this.hidden = state.status === 'new' || state.status === 'hidden';
      if (this.hidden) return;
      if (state.status !== 'ready') {
        const notice = element('p', copy[state.preview && state.status === 'accepted' ? 'previewAccepted' : state.status]);
        notice.setAttribute('role', state.status === 'accepted' ? 'status' : 'alert');
        notice.tabIndex = -1;
        this.append(notice);
        if (state.preview && state.status === 'accepted') {
          const again = button(copy.previewAgain);
          again.addEventListener('click', () => {
            state.status = 'ready';
            this.render();
            this.querySelector('input')?.focus();
          });
          this.append(again);
          return;
        }
        if (state.status === 'loadError') {
          const retry = button(copy.retry);
          retry.addEventListener('click', () => { retry.disabled = true; refresh(state, Boolean(state.message === 'changed')); });
          this.append(retry);
        }
        if (state.status !== 'accepted') this.append(link(copy.contact, contactHref()));
        return;
      }

      const { document: definition } = state.definition;
      const info = definition[state.lang];
      const heading = element('h2', info.title);
      this.append(heading);
      if (info.description) this.append(element('p', info.description));
      if (state.preview) this.append(element('p',copy.previewInfo));
      if (Array.isArray(definition.media)) {
        const attachments = definition.media.map(item => formMedia(item, state.lang, state.preview)).filter(Boolean);
        if (attachments.length) {
          const media = element('div');
          media.className = 'request-media';
          media.append(...attachments);
          this.append(media);
        }
      }
      const form = element('form');
      form.noValidate = true;
      form.method = state.preview ? 'dialog' : 'post';
      if (state.preview) form.autocomplete = 'off';
      form.setAttribute('aria-label', info.title);
      form.setAttribute('aria-busy', String(Boolean(state.sending)));
      const controls = new Map();
      const addField = (name, type, label, required, choices) => {
        const wrapper = element('label');
        const caption = element('span', label + (required ? '' : ' (' + copy.optional + ')'));
        const control = element(type === 'textarea' || type === 'select' ? type : 'input');
        control.name = name;
        control.required = required;
        control.disabled = Boolean(state.sending);
        if (control.tagName === 'INPUT') control.type = type;
        if (type === 'email') control.pattern = '.+@.+[.].+';
        if (type !== 'checkbox') control.className = 'brand-field';
        if (!state.preview && (name === 'email' || name === 'name')) control.autocomplete = name;
        if (type === 'text' || type === 'email' || type === 'textarea') {
          control.maxLength = { email: 254, name: 160 }[name] || (type === 'textarea' ? 4000 : 500);
        }
        if (type === 'select') {
          control.add(new Option(copy.choose, ''));
          for (const choice of choices) control.add(new Option(choice[state.lang], choice.id));
        }
        const stored = state.draft.get(name);
        if (type === 'checkbox') {
          control.checked = stored?.type === type && stored.value === true;
          wrapper.className = 'request-check';
          wrapper.append(control, caption);
        } else {
          if (stored?.type === type) control.value = stored.value;
          wrapper.append(caption, control);
        }
        controls.set(name, { control, type });
        form.append(wrapper);
      };
      addField('name', 'text', copy.name, false);
      addField('email', 'email', copy.email, true);
      for (const field of definition.fields) {
        addField('field-' + field.id, field.type, field[state.lang].label, field.required, field.options);
      }
      addField('consent', 'checkbox', copy.consent, true);
      const policy = state.lang === 'it' ? '/legal/it/#privacy' : '/legal/#privacy';
      const privacy = link(copy.privacy, state.preview ? website+policy : policy);
      if (state.preview) { privacy.target = '_blank'; privacy.rel = 'noopener noreferrer'; }
      const status = element('p', copy[state.message]);
      status.setAttribute('role', 'alert');
      status.tabIndex = -1;
      if (state.message === 'deliveryErr') status.append(' ', link(copy.contact, contactHref()));
      const send = button(state.preview ? copy.previewSend : state.sending ? copy.sending : copy.send, 'submit');
      send.disabled = Boolean(state.sending);
      form.append(privacy, status, send);
      const remember = control => {
        const item = controls.get(control.name);
        if (!item) return;
        const { type } = item;
        state.draft.set(control.name, { type, value: type === 'checkbox' ? control.checked : control.value });
        control.removeAttribute('aria-invalid');
      };
      for (const type of ['input','change']) form.addEventListener(type, event => {
        if (state.preview) event.stopPropagation();
        remember(event.target);
      });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (state.preview) event.stopPropagation();
        if (state.sending) return;
        const answers = Object.create(null);
        for (const [name, { control, type }] of controls) {
          remember(control); // Include browser autofill even without an input event.
          const value = type === 'checkbox' ? control.checked : control.value.trim();
          if (!control.validity.valid || (control.required && !value)) {
            const error = name === 'email' ? 'emailErr' : name === 'consent' ? 'consentErr' : 'required';
            status.textContent = copy[error];
            control.setAttribute('aria-invalid', 'true');
            control.focus();
            return;
          }
          if (name.startsWith('field-') && (value !== '' || type === 'checkbox')) answers[name.slice(6)] = value;
        }
        if (state.preview) {
          state.status = 'accepted';
          state.draft.clear();
          this.render();
          this.querySelector('[role="status"]').focus();
          return;
        }
        const fields = { moduleKey: state.key, moduleRevision: state.definition.revision, lang: state.lang, answers,
          name: controls.get('name').control.value, email: controls.get('email').control.value, consent: controls.get('consent').control.checked };
        state.sending = true;
        state.message = null;
        redraw(state);
        let result;
        try { result = await window.AlchimieSubmissions.submitModule(fields, state.attempt); }
        catch { result = 'deliveryErr'; }
        if (result === 'changed') {
          state.message = 'changed';
          await refresh(state, true);
        } else if (result === 'unavailable' || result === null) {
          state.status = result || 'accepted';
          state.draft.clear();
          state.attempt = {};
        } else {
          state.message = result;
        }
        state.sending = false;
        redraw(state);
        const view = [...state.views].find(node => node.getClientRects().length);
        view?.querySelector('[role="alert"], [role="status"]')?.focus();
      });
      this.append(form);
    }
  }

  customElements.define('alchimie-request-form', RequestForm);
  window.addEventListener('pageshow', event => {
    if (event.persisted) for (const state of instances.values()) {
      if (state.views.size && !state.sending && !state.attempt.delivery && state.status !== 'accepted') refresh(state);
    }
  });
})();
