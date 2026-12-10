import { rpc } from '../api.js';
import { button, element as el, field } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { createMediaChooser } from '../media-library.js';
import { emptySiteSettings, resolveSiteSettings, siteSettingsGroups, siteSettingsIssue } from '../site-settings.mjs';
import { canonicalJson } from './book-revision.mjs';
import { releaseStatus } from './site-release.js';

const words = {
  group:['Section to edit','Sezione da modificare'], reset:['Use default','Usa valore predefinito'],
  reload:['Reload saved version','Ricarica la versione salvata'], publish:['Publish site settings','Pubblica impostazioni del sito'],
  ready:['Published settings','Impostazioni pubblicate'], draft:['Saved draft with unpublished changes','Bozza salvata con modifiche da pubblicare'],
  changed:['Unsaved changes','Modifiche da salvare'], invalid:['Check this field before saving.','Controlla questo campo prima di salvare.'],
  shared:['Shared by both languages','Comune a entrambe le lingue'],
  image:['Choose a JPG, PNG or WebP from the media library.', 'Scegli un file JPG, PNG o WebP dalla biblioteca multimediale.'],
  icon:['Choose a square PNG from the media library.','Scegli un PNG quadrato dalla biblioteca multimediale.'],
  amazon:['Enter the official Amazon product link. Clear it to turn off purchases.', 'Inserisci il link ufficiale alla pagina del libro su Amazon. Svuota il campo per sospendere gli acquisti.'],
  email:['Enter the email address visitors can use to contact you.','Inserisci l’indirizzo email che i visitatori possono usare per contattarti.'],
};

export function applyPublishedSettings(document) {
  window.AlchimieSiteOverrides = document || emptySiteSettings();
  window.AlchimieSiteSettings = resolveSiteSettings(document);
}

export async function loadPreviewSettings() {
  try {
    const record = await rpc('admin_site_settings');
    if (record && Object.hasOwn(record,'published')) applyPublishedSettings(record.published);
  } catch {
    // Older databases and offline previews use the original site labels.
    if (!window.AlchimieSiteSettings) applyPublishedSettings(null);
  }
}

export function createSiteSettingsEditor(root, {t, language, feedback, handleError}) {
  const defaults = resolveSiteSettings();
  defaults.shared['book.amazonUrl'] = window.AlchimieConfig?.bookAmazonUrl || '';
  const word = key => words[key][language() === 'it' ? 1 : 0];
  const action = (label,icon,click,style) => withActionIcon(button(label,click,style),icon);
  let record, draft, baseline, lang, group, busy, conflict, generation = 0;
  const dirty = () => draft && canonicalJson(draft) !== baseline;
  const canLeave = () => !busy && (!dirty() || window.confirm(t('confirmDiscard')));

  function reset() {
    generation++;
    record = draft = baseline = null;
    busy = conflict = false;
    lang = language();
    group = siteSettingsGroups[0];
    root.inert = false;
    root.replaceChildren();
  }
  function accept(result) {
    if (!result || !Number.isSafeInteger(result.revision) || !Object.hasOwn(result,'draft') ||
        !Object.hasOwn(result,'published')) throw new Error('requestFailed');
    record = result;
    draft = structuredClone(result.draft ?? result.published ?? emptySiteSettings());
    baseline = canonicalJson(draft);
    applyPublishedSettings(record.published);
    conflict = false;
  }
  async function load() {
    if (!canLeave()) return;
    const turn = ++generation;
    busy = true;
    feedback();
    render();
    try {
      const result = await rpc('admin_site_settings');
      if (turn === generation) accept(result);
    } catch (error) { if (turn === generation) handleError(error); }
    finally { if (turn === generation) { busy = false; render(); } }
  }
  function status() {
    const output = root.querySelector('[data-settings-status]');
    if (output) output.textContent = word(dirty() ? 'changed' :
      baseline === canonicalJson(record.published ?? emptySiteSettings()) ? 'ready' : 'draft');
  }
  async function save(mode) {
    if (!record || busy || conflict) return;
    const issue = siteSettingsIssue(draft,{complete:mode === 'publish'});
    if (issue) {
      group = siteSettingsGroups.find(item => item.fields.some(f => f.key === issue.key)) || group;
      if (['en','it'].includes(issue.lang)) lang = issue.lang;
      render();
      const input = root.querySelector('[name="'+CSS.escape(issue.key)+'"]');
      if (input) { input.focus(); input.setCustomValidity(word('invalid')); input.reportValidity(); }
      else feedback('siteSettingsInvalid','error');
      return;
    }
    const turn = generation;
    busy = root.inert = true;
    feedback('saving');
    try {
      const result = await rpc('admin_save_site_settings',{expected_revision:record.revision,document:draft,action:mode});
      if (generation !== turn) return;
      accept(result);
      feedback(mode === 'publish' ? 'cmsDeliveryRequested' : 'savedDraft');
    } catch (error) {
      if (turn !== generation) return;
      if (error.status === 409 || ['PT409','40001'].includes(error.code)) { conflict = true; feedback('legalConflict','error'); }
      else if (error.code === '22023') feedback('siteSettingsInvalid','error');
      else handleError(error);
    } finally { if (turn === generation) { busy = false; render(); } }
  }
  function editor(setting) {
    const scope = setting.type ? 'shared' : lang;
    const fallback = defaults[scope][setting.key];
    const label = setting.label?.[language()] || setting[language()];
    const wrap = el('div',undefined,'site-setting');
    const input = el(!setting.type && Math.max(setting.en.length,setting.it.length) > 85 ? 'textarea' : 'input');
    input.name = setting.key;
    input.lang = setting.type ? language() : lang;
    input.value = draft[scope][setting.key] ?? fallback;
    if (setting.type === 'email') input.type = 'email';
    if (setting.type === 'amazon') input.type = 'url';
    if (setting.type === 'image' || setting.type === 'amazon') input.spellcheck = false;
    const restore = button(word('reset'),() => {
      delete draft[scope][setting.key]; input.value = fallback; input.setCustomValidity(''); update(); input.focus();
    },'quiet');
    function update() { restore.disabled = !Object.hasOwn(draft[scope],setting.key); status(); }
    input.addEventListener('input',() => {
      input.setCustomValidity('');
      draft[scope][setting.key] = input.value;
      update();
    });
    const control = field(label,input);
    const hint = ['brand.appIcon','brand.favicon'].includes(setting.key) ? 'icon' : setting.type;
    if (['icon','image','amazon','email'].includes(hint)) control.append(el('small',word(hint),'hint'));
    wrap.append(control,restore);
    if (setting.type === 'image') {
      wrap.append(createMediaChooser({t,language:() => lang,type:'image',editorialOnly:true,choose(item) {
        input.value = new URL(item.url,location.origin).pathname;
        input.dispatchEvent(new Event('input',{bubbles:true}));
      }}));
    }
    update();
    return wrap;
  }
  function render() {
    lang ||= language();
    group ||= siteSettingsGroups[0];
    root.replaceChildren();
    root.inert = !!busy;
    root.setAttribute('aria-busy',String(!!busy));
    const head = el('div',undefined,'section-head');
    head.append(el('h1',t('siteSettings')),action(record ? word('reload') : t('retry'),'refresh',load));
    root.append(head);
    if (!record) { if (busy) root.append(el('p',t('loading'))); return; }
    root.append(releaseStatus(language()));
    const select = el('select');
    for (const item of siteSettingsGroups) { const opt = el('option',item[language()]); opt.value = item.id; select.append(opt); }
    select.value = group.id;
    select.addEventListener('change',() => { group = siteSettingsGroups.find(item => item.id === select.value); render(); root.querySelector('select').focus(); });
    root.append(field(word('group'),select));
    if (group.fields.some(f => !f.type)) {
      const choices = el('div',undefined,'languages');
      for (const code of ['en','it']) {
        const toggle = button(code === 'en' ? 'English' : 'Italiano',() => {
          lang = code; render(); root.querySelector('[data-settings-lang="'+code+'"]').focus();
        },'quiet');
        toggle.lang = code; toggle.dataset.settingsLang = code;
        toggle.setAttribute('aria-pressed',String(code === lang)); choices.append(toggle);
      }
      root.append(choices);
    }
    const fields = el('div',undefined,'legal-edit-fields');
    let previous;
    for (const setting of group.fields) {
      if (setting.type && !previous?.type) fields.append(el('h3',word('shared')));
      fields.append(editor(setting)); previous = setting;
    }
    root.append(el('h2',group[language()]),fields);
    const output = el('p',undefined,'hint');
    output.dataset.settingsStatus = ''; output.setAttribute('role','status');
    const actions = el('div',undefined,'editor-actions');
    for (const mode of ['draft','publish']) {
      const b = action(mode === 'draft' ? t('saveDraft') : word('publish'), mode === 'draft' ? 'save' : 'publish',() => save(mode),mode === 'publish' ? 'primary brand-button' : undefined);
      b.disabled = !!conflict; b.dataset.settingsSave = mode; actions.append(b);
    }
    root.append(output,actions); status();
  }
  return {load,render,reset,canLeave};
}
