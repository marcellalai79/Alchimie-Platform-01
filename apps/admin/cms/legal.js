import { rpc } from '../api.js';
import { button, element as el, field } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { richField } from '../rich-editor.js';
import { legalDocumentIssue, legalSections, consentKeys, renderLegalSection } from '../legal-content.mjs';
import { canonicalJson } from './book-revision.mjs';
import { releaseStatus } from './site-release.js';

const labels = {
  page: ['Page and footer', 'Pagina e footer'], terms: ['Legal notice and terms', 'Note legali e condizioni'],
  privacy: ['Privacy notice', 'Informativa privacy'], cookies: ['Cookies', 'Cookie'],
  consent: ['Cookie preferences', 'Preferenze cookie'], preferences: ['Cookie preferences', 'Preferenze cookie'],
  footer: ['Footer link labels', 'Etichette nel footer'], sectionTitle: ['Section title', 'Titolo della sezione'],
  body: ['Section text', 'Testo della sezione'], title: ['Window title', 'Titolo della finestra'],
  about: ['Consent message', 'Messaggio di consenso'], details: ['Link to the cookie notice', 'Link all’informativa sui cookie'],
  accept: ['Accept button', 'Pulsante di accettazione'], reject: ['Reject button', 'Pulsante di rifiuto'],
  continueWithout: ['Close before choosing', 'Chiusura prima della scelta'], close: ['Close after choosing', 'Chiusura dopo la scelta'],
  granted: ['Analytics enabled message', 'Messaggio di analisi attive'], denied: ['Analytics disabled message', 'Messaggio di analisi disattivate'],
  unavailable: ['Preferences unavailable message', 'Messaggio per preferenze non disponibili'],
  select: ['Text to edit', 'Testo da modificare'], reload: ['Reload saved version', 'Ricarica la versione salvata'],
  preview: ['Preview', 'Anteprima'],
  language: ['Content language', 'Lingua del contenuto'], publish: ['Publish both languages', 'Pubblica entrambe le lingue'],
  draftOnly: ['Saved draft with unpublished changes', 'Bozza salvata con modifiche da pubblicare'],
  current: ['The saved text matches the published edition', 'Il testo salvato coincide con l’edizione pubblicata'],
  unsaved: ['Unsaved changes', 'Modifiche da salvare']
};

export function createLegalEditor(root, {t, language, feedback, handleError}) {
  let record, draft, defaults, originals, baseline;
  let lang, group = 'page', preview = false, busy = false, conflict = false, generation = 0;
  const word = key => labels[key][language() === 'it' ? 1 : 0];
  const dirty = () => draft && canonicalJson(draft) !== baseline;
  const canLeave = () => !busy && (!dirty() || window.confirm(t('confirmDiscard')));
  const action = (label, icon, fn, primary) => withActionIcon(button(label, fn, primary ? 'primary brand-button' : undefined), icon);

  function reset() {
    generation++;
    record = draft = defaults = originals = baseline = null;
    preview = busy = conflict = false;
    group = 'page';
    lang = language();
    root.inert = false;
    root.replaceChildren();
  }

  function accept(result) {
    if (!result || !Number.isSafeInteger(result.revision) || result.revision < 0 ||
        !Object.hasOwn(result,'draft') || !Object.hasOwn(result,'published')) throw new Error('requestFailed');
    const saved = result.draft ?? result.published ?? defaults;
    if (!saved?.en || !saved.it) throw new Error('requestFailed');
    record = result;
    draft = structuredClone(saved);
    baseline = canonicalJson(saved);
    conflict = false;
  }

  async function load() {
    if (busy || (dirty() && !window.confirm(t('confirmDiscard')))) return;
    const turn = ++generation;
    busy = true;
    feedback();
    render();
    try {
      const [result, initial] = await Promise.all([
        rpc('admin_legal_content'),
        fetch(new URL('../legal-defaults.json',import.meta.url), {cache:'no-cache'}).then(response => {
          if (!response.ok) throw new Error('requestFailed');
          return response.json();
        })
      ]);
      if (turn !== generation) return;
      defaults = initial.document;
      originals = initial.originals;
      accept(result);
    } catch (error) {
      if (turn === generation) handleError(error);
    } finally {
      if (turn === generation) { busy = false; render(); }
    }
  }

  function updateStatus() {
    const status = root.querySelector('.legal-edit-status');
    if (!status || !draft) return;
    const key = dirty() ? 'unsaved' : baseline === canonicalJson(record.published ?? defaults) ? 'current' : 'draftOnly';
    if (status.dataset.state !== key) { status.dataset.state = key; status.textContent = word(key); }
  }

  async function save(mode) {
    if (!record || busy || conflict) return;
    if (mode === 'publish') {
      const issue = legalDocumentIssue(draft);
      if (issue) {
        lang = issue.lang;
        group = issue.group === 'sections' ? issue.key : issue.group === 'footer' ? 'page' : issue.group;
        preview = false;
        render();
        feedback('legalInvalid','error');
        const id = (issue.group === 'sections' ? issue.key : issue.group) + '-' + (issue.field || issue.key);
        const control = root.querySelector('[data-field="'+id+'"], [name="'+id+'"]');
        control?.focus();
        return;
      }
    }
    const turn = generation;
    busy = true;
    root.inert = true;
    feedback('saving');
    try {
      const result = await rpc('admin_save_legal_content',{expected_revision:record.revision,document:draft,action:mode});
      if (turn !== generation) return;
      accept(result);
      feedback(mode === 'publish' ? 'legalPublished' : 'savedDraft');
    } catch (error) {
      if (turn !== generation) return;
      if (error.status === 409 || ['PT409','40001'].includes(error.code)) {
        conflict = true;
        feedback('legalConflict','error');
      } else handleError(error);
    } finally {
      if (turn === generation) {
        busy = root.inert = false;
        render();
        root.querySelector(conflict ? '[data-legal-reload]' : '[data-legal-save="'+mode+'"]')?.focus({preventScroll:true});
      }
    }
  }

  function textField(owner, key, prefix, label, max, multiline = false) {
    const input = el(multiline ? 'textarea' : 'input');
    input.name = prefix+'-'+key;
    input.lang = lang;
    input.maxLength = max;
    input.value = owner[key];
    input.addEventListener('input', () => { owner[key] = input.value; updateStatus(); });
    return field(label,input);
  }

  function editFields(locale) {
    const fields = el('div', undefined, 'legal-edit-fields');
    if (group === 'page') {
      fields.append(textField(locale,'title','page',t('pageTitle'),200), el('h3',word('footer')));
      for (const id of [...legalSections,'preferences']) fields.append(textField(locale.footer,id,'footer',word(id),120));
    } else if (group === 'consent') {
      for (const key of consentKeys) {
        const long = ['about','unavailable'].includes(key);
        fields.append(textField(locale.consent,key,'consent',word(key),long ? 1000 : 200,long));
      }
    } else {
      const section = locale.sections[group];
      fields.append(textField(section,'title',group,word('sectionTitle'),200),
        richField({name:group+'-body', label:word('body'), value:section.body, lang, t, maxLength:30000,
          onInput(value) { section.body = value; updateStatus(); }}).root);
    }
    return fields;
  }

  function showGroup(key, focus = true) {
    group = key;
    render();
    if (focus) root.querySelector('[data-legal-group="'+group+'"]')?.focus({preventScroll:true});
  }

  function previewFields(locale) {
    const view = el('article',undefined,'legal-copy-preview');
    view.lang = lang;
    if (group === 'consent') {
      const c = locale.consent;
      const status = el('p',undefined,'hint');
      const controls = el('div',undefined,'actions');
      const close = action(c.continueWithout,'close',() => showGroup('page'));
      const choose = (key,message) => button(c[key],() => {
        status.textContent = c[message];
        close.lastChild.textContent = c.close;
        close.setAttribute('aria-label',c.close);
      });
      const link = button(c.details,() => showGroup('cookies'),'quiet');
      controls.append(choose('reject','denied'),choose('accept','granted'));
      view.append(el('h2',c.title),el('p',c.about),link,status,controls,close);
    } else if (group === 'page') {
      view.append(el('h2',locale.title));
      for (const key of legalSections) {
        view.append(button(locale.sections[key].title,() => showGroup(key),'quiet'));
      }
      const foot = el('footer');
      for (const key of [...legalSections,'preferences']) {
        foot.append(button(locale.footer[key],() => showGroup(key === 'preferences' ? 'consent' : key),'quiet'));
      }
      view.append(foot);
    } else {
      view.innerHTML = renderLegalSection(locale,group,originals[lang][group]);
      const preferences = view.querySelector('[data-analytics-preferences]');
      preferences?.addEventListener('click',() => showGroup('consent'));
      const unavailable = view.querySelector('[data-analytics-unavailable]');
      if (unavailable) unavailable.hidden = true;
      for (const link of view.querySelectorAll('a[href]')) {
        const href = link.getAttribute('href');
        const internal = href.match(/^(?:\/legal\/(?:it\/)?)?#(terms|privacy|cookies|operator)$/);
        if (internal) {
          link.addEventListener('click',event => {
            event.preventDefault();
            const id = internal[1];
            showGroup(id === 'operator' ? 'terms' : id,false);
            root.querySelector('.legal-copy-preview [id="'+id+'"]')?.scrollIntoView({block:'center'});
          });
        } else { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      }
    }
    return view;
  }

  function render() {
    lang ||= language();
    root.replaceChildren();
    root.inert = busy;
    root.setAttribute('aria-busy',String(busy));
    const header = el('div',undefined,'section-head');
    const heading = el('h1',t(preview ? 'moduleDraftPreview' : 'legalContent'));
    heading.tabIndex = -1;
    const toolbar = el('div',undefined,'actions');
    header.append(heading,toolbar); root.append(header);
    if (!record) {
      if (busy) root.append(el('p',t('loading')));
      else toolbar.append(action(t('retry'),'refresh',load));
      return;
    }
    const refresh = action(word('reload'),'refresh',load);
    refresh.dataset.legalReload = '';
    const toggle = action(preview ? t('resumeEditing') : word('preview'),preview ? 'edit' : 'preview',() => {
      preview = !preview; render(); root.querySelector('h1').focus({preventScroll:true});
    });
    toggle.dataset.legalPreview = '';
    toolbar.append(refresh,toggle);
    root.append(releaseStatus(language()));
    const languages = el('div',undefined,'languages');
    languages.setAttribute('role','group'); languages.setAttribute('aria-label',word('language'));
    for (const code of ['en','it']) {
      const choice = button(code === 'en' ? 'English' : 'Italiano',() => {
        lang = code; render(); root.querySelector('[data-legal-lang="'+code+'"]').focus({preventScroll:true});
      },'quiet');
      choice.lang = code; choice.dataset.legalLang = code;
      choice.setAttribute('aria-pressed',String(lang === code));
      languages.append(choice);
    }
    const groups = el('div',undefined,'legal-edit-sections');
    groups.setAttribute('role','group'); groups.setAttribute('aria-label',word('select'));
    for (const key of ['page',...legalSections,'consent']) {
      const choice = button(word(key),() => showGroup(key),'quiet');
      choice.dataset.legalGroup = key;
      choice.setAttribute('aria-pressed',String(key === group));
      groups.append(choice);
    }
    root.append(languages,groups);
    if (preview) { root.append(previewFields(draft[lang])); return; }
    root.append(el('h2',word(group)),editFields(draft[lang]));
    const actions = el('div',undefined,'editor-actions');
    for (const mode of ['draft','publish']) {
      const control = action(mode === 'draft' ? t('saveDraft') : word('publish'),mode === 'draft' ? 'save' : 'publish',() => void save(mode),mode === 'publish');
      control.disabled = conflict || busy;
      control.dataset.legalSave = mode;
      actions.append(control);
    }
    const status = el('p',undefined,'hint legal-edit-status');
    status.setAttribute('role','status');
    root.append(status,actions);
    updateStatus();
  }

  return {load,render,reset,canLeave};
}
