import { rpc } from '../api.js';
import { byId } from '../dom.js';

const locales = ['en','it'];
const limits = {title:200,intro:2000};

function sameCopy(a,b) {
  return locales.every(lang => Object.keys(limits).every(key => a?.[lang]?.[key] === b?.[lang]?.[key]));
}

export function createCatalogueIntro({t, canEdit, showEditor, loadPage, feedback, handleError, lock}) {
  const trigger = byId('edit-catalogue-intro'), root = byId('catalogue-intro');
  const form = root.querySelector('form'), status = root.querySelector('[data-intro-status]');
  const action = name => root.querySelector('[data-intro-action="'+name+'"]');
  const controls = [...form.querySelectorAll('input,textarea')];
  let state = null;

  function documentCopy() {
    return Object.fromEntries(locales.map(lang => [lang,Object.fromEntries(Object.keys(limits)
      .map(key => [key,form.elements[key+'_'+lang].value]))]));
  }

  function protectTab(event) {
    event.preventDefault();
    event.returnValue = '';
  }

  function reset() {
    state = null;
    window.removeEventListener('beforeunload',protectTab);
    form.reset();
    for (const control of controls) control.setCustomValidity('');
  }

  function accept(record) {
    if (!Number.isInteger(record?.revision) || !locales.every(lang => Object.keys(limits)
      .every(key => typeof record.draft?.[lang]?.[key] === 'string'))) throw new Error('requestFailed');
    state.record = record;
    state.dirty = state.conflict = false;
    for (const control of controls) {
      const [key,lang] = control.name.split('_');
      control.value = record.draft[lang][key];
      control.setCustomValidity('');
    }
    window.removeEventListener('beforeunload',protectTab);
  }

  function render(busy) {
    trigger.disabled = busy;
    root.hidden = !state;
    if (!state) return;
    const {record,dirty,conflict,loading} = state;
    root.setAttribute('aria-busy',String(loading || busy));
    const locked = !record || loading || busy;
    for (const control of controls) control.disabled = locked;
    action('back').disabled = busy;
    action('reload').hidden = loading || Boolean(record && !conflict);
    action('reload').disabled = busy;
    action('draft').disabled = locked || conflict || !dirty;
    action('publish').disabled = locked || conflict || (!dirty && sameCopy(record?.draft,record?.published));
    const key = loading ? 'loading' : dirty ? 'catalogueIntroChanged' : !record ? '' :
      !record.published ? 'draft' : sameCopy(record.draft,record.published) ? 'published' : 'changedDraft';
    status.textContent = key ? t(key) : '';
  }

  function canLeave() {
    return !state?.dirty || window.confirm(t('confirmDiscard'));
  }

  async function load() {
    if (!canEdit() || !state || state.loading) return;
    const current = state;
    current.loading = true;
    feedback();
    render(false);
    try {
      const record = await rpc('admin_get_catalogue_intro');
      if (state === current) accept(record);
    } catch (error) {
      if (state === current) handleError(error,'catalogueIntroLoadFailed');
    } finally {
      if (state === current) { current.loading = false; render(false); }
    }
  }

  function validate(publishing) {
    for (const control of controls) {
      const limit = limits[control.name.split('_')[0]];
      control.setCustomValidity(Array.from(control.value).length > limit ? t('catalogueIntroLength',{count:limit}) :
        publishing && !control.value.trim() ? t('required') : '');
    }
    return form.reportValidity();
  }

  form.addEventListener('input', () => {
    if (!state?.record) return;
    state.dirty = !sameCopy(documentCopy(),state.record.draft);
    if (state.dirty) window.addEventListener('beforeunload',protectTab);
    else window.removeEventListener('beforeunload',protectTab);
    if (!state.conflict) feedback();
    render(false);
  });

  form.addEventListener('submit',async event => {
    event.preventDefault();
    const mode = event.submitter?.dataset.introAction || 'draft';
    if (!canEdit() || !state?.record || state.loading || state.conflict || !validate(mode === 'publish')) return;
    const current = state, document = documentCopy();
    lock(true);
    feedback('saving');
    try {
      const result = await rpc('admin_save_catalogue_intro',{expected_revision:current.record.revision,document,action:mode});
      if (state !== current) return;
      accept(result);
      feedback(mode === 'publish' ? 'catalogueIntroPublished' : 'savedDraft');
    } catch (error) {
      if (state !== current) return;
      if (error.status === 409 || ['PT409','40001'].includes(error.code)) {
        current.conflict = true;
        feedback('catalogueIntroConflict','error');
      } else if (error.code === '22023') feedback('catalogueIntroInvalid','error');
      else handleError(error);
    } finally {
      if (state === current) lock(false);
    }
  });

  trigger.addEventListener('click',() => {
    if (!canEdit() || state) return;
    state = {record:null,dirty:false,conflict:false,loading:false};
    showEditor();
    root.querySelector('h1').focus();
    void load();
  });
  action('reload').addEventListener('click',() => { if (canLeave()) void load(); });
  action('back').addEventListener('click',() => {
    if (!canEdit() || !canLeave()) return;
    reset();
    void loadPage();
    trigger.focus();
  });
  return {render,reset,canLeave,get isOpen() { return Boolean(state); }};
}
