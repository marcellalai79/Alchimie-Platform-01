import { mediaAccept, publicMedia, rpc, storagePhotoUrl, uploadMedia } from '../api.js';
import { button, element as el, field, secondary, select } from '../dom.js';
import { withActionIcon } from '../action-icon.js';
import { mediaAssetUrl, mediaMeasurements, mediaSortControl } from '../media-library.js';

const pageSize = 12;
const primary = 'primary brand-button';
const filters = () => ({ search_text:'', type_filter:'all', source_filter:'all', archive_filter:'active', sort_order:'used' });
const languages = ['en','it'];
const labels = {
  search:['Search by name or title','Cerca per nome o titolo'], searchAction:['Search','Cerca'],
  clear:['Clear filters','Cancella filtri'], type:['File type','Tipo di file'], source:['Source','Origine'],
  state:['Status','Stato'], allTypes:['All types','Tutti i tipi'], allSources:['All sources','Tutte le origini'],
  allStates:['All statuses','Tutti gli stati'], active:['Active','Attivi'], archived:['Archived','Archiviati'],
  image:['Image','Immagine'], video:['Video','Video'], audio:['Audio','Audio'], document:['PDF document','Documento PDF'],
  storage:['Uploaded files','File caricati'], site:['Website files','File del sito'], external:['External files','File esterni'],
  cms:['Referenced in the CMS','Presenti nel CMS'], used:['Used in the CMS','Presente nel CMS'],
  upload:['Upload file','Carica file'], choose:['Choose a file','Seleziona un file'],
  formats:['JPEG, PNG and WebP up to 5 MiB. MP4, WebM, MP3, M4A, Ogg and PDF up to 25 MiB. Uploaded files are public.',
    'JPEG, PNG e WebP fino a 5 MiB. MP4, WebM, MP3, M4A, Ogg e PDF fino a 25 MiB. I file caricati sono pubblici.'],
  uploading:['Uploading file…','Caricamento del file in corso…'], uploaded:['File uploaded.','File caricato.'],
  mediaFileType:['Choose one of the supported file formats.','Seleziona uno dei formati supportati.'],
  mediaFileSize:['Choose a file of up to 25 MiB.','Seleziona un file fino a 25 MiB.'],
  photoSize:['Choose an image of up to 5 MiB.','Seleziona un’immagine fino a 5 MiB.'],
  notListed:['The file was uploaded. Retry to open its library entry.','Il file è stato caricato. Riprova per aprire la relativa scheda.'],
  empty:['No files match these filters.','Nessun file corrisponde a questi filtri.'],
  listError:['The media library could not be loaded.','Impossibile caricare la libreria multimediale.'],
  back:['Back to library','Torna alla libreria'],
  previewDoc:['Open PDF preview','Apri l’anteprima PDF'], siteUrl:['Public URL','URL pubblico'],
  open:['Open file in a new tab','Apri il file in una nuova scheda'], copy:['Copy URL','Copia URL'],
  copied:['URL copied.','URL copiato.'], manualCopy:['Select and copy the public URL.','Seleziona e copia l’URL pubblico.'],
  publishing:['The preview uses the uploaded file. The website URL becomes available after the next media sync.',
    'L’anteprima usa il file caricato. L’URL del sito diventa disponibile dopo la prossima sincronizzazione dei media.'],
  title:['Title','Titolo'], alt:['Alternative text','Testo alternativo'], save:['Save details','Salva dettagli'],
  saved:['File details saved.','Dettagli del file salvati.'], archivedOne:['Archived','Archiviato'],
  archive:['Archive file','Archivia file'], restore:['Restore file','Ripristina file'],
  archivePrompt:['Archive this file in the library? Existing links will continue to work.',
    'Archiviare il file nella libreria? I collegamenti esistenti continueranno a funzionare.'],
  archiveDone:['File archived.','File archiviato.'], restoreDone:['File restored.','File ripristinato.'],
  conflict:['This file changed since you opened it. Copy the edits you want to keep, then reload the library.',
    'Il file è cambiato dopo l’apertura. Copia le modifiche da conservare, poi ricarica la libreria.'],
  reload:['Reload library','Ricarica la libreria'], metadata:['File details','Dettagli del file']
};

function copyMetadata(row) {
  return Object.fromEntries(languages.map(lang => [lang, {title:row[lang]?.title || '', alt:row[lang]?.alt || ''}]));
}

export function createMediaManager(root, { t, language, feedback, handleError }) {
  let view, query, search, offset, rows, hasNext, listedLanguage, loading, listFailed, epoch;
  let row, metadata, job, busy, notice, errorNotice, measurements;
  const word = key => labels[key]?.[language() === 'it' ? 1 : 0] ?? t(key);
  const title = item => item[language()]?.title || item.name || item.path;
  const updated = item => item.updated_at ? new Intl.DateTimeFormat(language(), {dateStyle:'medium',timeStyle:'short'}).format(new Date(item.updated_at)) : '';
  const dirty = () => view === 'upload' ? Boolean(job) : view === 'details' && JSON.stringify(metadata) !== JSON.stringify(copyMetadata(row));
  const canLeave = () => !busy && (!dirty() || window.confirm(t('confirmDiscard')));
  const control = (key, icon, click, style) => withActionIcon(button(word(key),click,style),icon);

  function reset() {
    measurements?.abort();
    epoch = (epoch || 0) + 1;
    view = 'list';
    query = filters();
    search = '';
    offset = 0;
    rows = [];
    hasNext = busy = loading = listFailed = false;
    row = metadata = job = listedLanguage = null;
    notice = '';
    errorNotice = false;
    root.removeAttribute('aria-busy');
    root.replaceChildren();
  }

  function message(key = '', error = false) {
    notice = key;
    errorNotice = error;
    const node = root.querySelector('.media-notice');
    if (node) {
      node.setAttribute('role', error ? 'alert' : 'status');
      node.textContent = key ? word(key) : '';
    }
  }

  async function load() {
    if (view !== 'list' || busy) return;
    const generation = ++epoch;
    const lang = language();
    feedback();
    listedLanguage = lang;
    loading = true;
    listFailed = false;
    render();
    try {
      let result;
      do {
        result = await rpc('admin_list_media_assets', {...query, language_code:lang, page_offset:offset, page_size:pageSize + 1});
        if (generation !== epoch) return;
        if (!Array.isArray(result)) throw new Error('requestFailed');
        if (result.length || !offset) break;
        offset = Math.max(0, offset - pageSize);
      } while (true);
      rows = result.slice(0,pageSize);
      hasNext = result.length > pageSize;
    } catch (error) {
      if (generation !== epoch) return;
      rows = [];
      listFailed = true;
      hasNext = false;
      handleError(error);
    } finally {
      if (generation === epoch) {
        loading = false;
        render();
      }
    }
  }

  function list() {
    if (!canLeave()) return;
    view = 'list';
    row = metadata = job = null;
    message();
    feedback();
    void load();
    root.querySelector('h1')?.focus();
  }

  function show(item) {
    row = item;
    metadata = copyMetadata(item);
    job = null;
    view = 'details';
    message();
    feedback();
    render();
    root.querySelector('h1').focus();
  }

  async function write(task) {
    if (busy) return;
    const generation = ++epoch;
    busy = true;
    message();
    feedback();
    render();
    const current = () => generation === epoch;
    try {
      await task(current);
    } catch (error) {
      if (!current()) return;
      if (['PT409','40001','23505'].includes(error.code) || error.status === 409) message('conflict',true);
      else if (['photoSize','mediaFileSize','mediaFileType','notListed'].includes(error.message)) message(error.message,true);
      else handleError(error);
    } finally {
      if (current()) {
        busy = false;
        render();
        root.querySelector(errorNotice ? '.media-notice' : 'h1')?.focus();
      }
    }
  }

  function upload() {
    if (!job) return;
    return write(async current => {
      const transfer = job;
      if (!transfer.url) {
        const retry = transfer.attempted;
        transfer.attempted = true;
        transfer.url = await uploadMedia(transfer.file, transfer.id, retry);
      }
      if (!current()) return;
      const path = decodeURIComponent(transfer.url.slice(publicMedia.length));
      const matches = await rpc('admin_list_media_assets', {
        ...filters(), search_text:transfer.id, source_filter:'storage', archive_filter:'all',
        language_code:language(), page_offset:0, page_size:pageSize
      });
      if (!current()) return;
      const uploaded = matches.find(item => item.kind === 'storage' && item.path === path);
      if (!uploaded) throw new Error('notListed');
      show(uploaded);
      message('uploaded');
    });
  }

  function save(action) {
    if (action === 'archive' && !window.confirm(word('archivePrompt'))) return;
    return write(async current => {
      const result = await rpc('admin_save_media_asset', {
        asset_kind:row.kind, asset_path:row.path, expected_revision:row.revision,
        metadata, action
      });
      if (!current()) return;
      if (result?.kind !== row.kind || result.path !== row.path || !Number.isInteger(result.revision)) throw new Error('requestFailed');
      row = result;
      metadata = copyMetadata(result);
      message({save:'saved', archive:'archiveDone', restore:'restoreDone'}[action]);
    });
  }

  function header(key, actions, text) {
    const group = el('div', undefined, 'section-head');
    const heading = el('h1',text ?? word(key));
    heading.tabIndex = -1;
    group.append(heading,actions);
    const status = el('p', notice ? word(notice) : '', 'media-notice');
    status.setAttribute('role',errorNotice ? 'alert' : 'status');
    status.tabIndex = -1;
    if (errorNotice) status.classList.add('error');
    root.replaceChildren(group,status);
  }

  function renderFilters() {
    const form = el('form',undefined,'inbox-filters');
    const text = el('input');
    text.type = 'search';
    text.name = 'search_text';
    text.maxLength = 200;
    text.value = search;
    text.addEventListener('input', () => { search = text.value; });
    form.append(field(word('search'),text));
    function apply() {
      query.search_text = search.trim();
      offset = 0;
      message();
      void load();
    }
    for (const [name,label,all,choices] of [
      ['type_filter','type','allTypes',['image','video','audio','document']],
      ['source_filter','source','allSources',['storage','site','external','cms']],
      ['archive_filter','state','allStates',['active','archived']]
    ]) {
      const choicesWithAll = [['all',word(all)],...choices.map(value => [value,word(value)])];
      const input = select(name,query[name],choicesWithAll);
      input.addEventListener('change', () => { query[name] = input.value; apply(); });
      form.append(field(word(label),input));
    }
    const sort = mediaSortControl(t,query.sort_order);
    sort.addEventListener('change', () => { query.sort_order = sort.value; apply(); });
    form.append(field(t('mediaSort'),sort));
    const actions = el('div',undefined,'actions');
    const submit = withActionIcon(el('button',word('searchAction'),secondary),'search');
    submit.name = 'apply_filters';
    submit.type = 'submit';
    form.addEventListener('submit', event => { event.preventDefault(); apply(); });
    const clear = button(word('clear'), () => { query = filters(); search = ''; apply(); });
    clear.name = 'clear_filters';
    actions.append(submit,clear);
    form.append(actions);
    return form;
  }

  function renderList() {
    const actions = el('div',undefined,'actions');
    const refresh = control('refresh','refresh',() => void load());
    refresh.name = 'refresh_media';
    actions.append(refresh, control('upload','add',() => {
      epoch++;
      loading = false;
      view = 'upload';
      message();
      feedback();
      render();
      root.querySelector('[name="media_file"]').focus();
    },primary));
    header('media',actions);
    root.append(renderFilters());
    if (loading || !listedLanguage || listFailed || !rows.length) {
      const status = el('p',word(loading || !listedLanguage ? 'loading' : listFailed ? 'listError' : 'empty'),'empty');
      status.setAttribute('role','status');
      root.append(status);
      return;
    }
    const grid = el('div',undefined,'media-asset-grid');
    for (const item of rows) {
      const tile = el('button',undefined,'media-asset');
      tile.type = 'button';
      const url = mediaAssetUrl(item);
      const previewUrl = url && item.kind === 'storage' ? storagePhotoUrl(item.path) : url;
      if (url && item.media_type === 'image') {
        const image = el('img');
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.referrerPolicy = 'no-referrer';
        image.src = previewUrl;
        tile.append(image);
      } else {
        tile.append(el('span',word(item.media_type),'media-type'));
      }
      const copy = el('span',undefined,'media-asset-copy');
      const sortedValue = ['newest','oldest'].includes(query.sort_order) ? updated(item) : '';
      copy.append(el('strong',title(item)), el('small',[word(item.kind), sortedValue, item.archived ? word('archivedOne') : ''].filter(Boolean).join(' · ')));
      copy.append(mediaMeasurements(item,{t,preview:tile.querySelector('img'),url:previewUrl,signal:measurements.signal}));
      tile.append(copy);
      tile.addEventListener('click',() => show(item));
      grid.append(tile);
    }
    root.append(grid);
    const nav = el('div',undefined,'actions media-pager');
    const prev = control('previous','back',() => { offset -= pageSize; void load(); });
    const next = control('next','arrow-right',() => { offset += pageSize; void load(); });
    prev.name = 'previous_page';
    next.name = 'next_page';
    prev.disabled = !offset;
    next.disabled = !hasNext;
    const range = el('span',t('range',{first:offset+1,last:offset+rows.length}),'meta');
    range.setAttribute('role','status');
    nav.append(prev,range,next);
    root.append(nav);
  }

  function renderUpload() {
    const actions = el('div',undefined,'actions');
    const back = control('back','back',list);
    back.disabled = busy;
    actions.append(back);
    header('upload',actions);
    const file = el('input');
    file.type = 'file';
    file.name = 'media_file';
    file.accept = mediaAccept;
    file.disabled = busy;
    const hint = el('p',word('formats'),'hint');
    hint.id = 'media-file-formats';
    file.setAttribute('aria-describedby',hint.id);
    const label = field(word('choose'),file);
    const chosen = el('p',job?.file.name || '', 'meta');
    const submit = control('upload','publish',() => void upload(),primary);
    submit.disabled = !job || busy;
    file.addEventListener('change',() => {
      const picked = file.files[0];
      if (!picked) return;
      job = {file:picked,id:crypto.randomUUID(),attempted:false,url:''};
      chosen.textContent = picked.name;
      submit.disabled = false;
      message();
    });
    const uploadStatus = el('p',busy ? word('uploading') : '','hint');
    uploadStatus.setAttribute('role','status');
    root.append(label,hint,chosen,submit,uploadStatus);
  }

  function externalLink(key,url) {
    const link = el('a',word(key),'brand-link');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.referrerPolicy = 'no-referrer';
    return link;
  }

  function fileDetails() {
    const box = el('div',undefined,'media-preview');
    const url = mediaAssetUrl(row);
    if (!url) {
      box.append(mediaMeasurements(row,{t,signal:measurements.signal}));
      return box;
    }
    const src = row.kind === 'storage' ? storagePhotoUrl(row.path) : url;
    if (row.media_type === 'image') {
      const image = el('img');
      image.alt = row[language()]?.alt || '';
      image.referrerPolicy = 'no-referrer';
      image.src = src;
      box.append(image);
    } else if (['video','audio'].includes(row.media_type) && row.kind !== 'external') {
      const media = el(row.media_type);
      media.controls = true;
      media.preload = 'metadata';
      media.setAttribute('aria-label', title(row));
      media.src = src;
      box.append(media);
    } else if (row.kind === 'storage' && row.media_type === 'document') {
      box.append(externalLink('previewDoc',src));
    }
    box.append(mediaMeasurements(row,{t,preview:box.querySelector('img,video,audio'),url:src,signal:measurements.signal,offerExternalRead:true}));
    const address = el('input');
    address.readOnly = true;
    address.value = url;
    const actions = el('div',undefined,'actions');
    actions.append(button(word('copy'),async () => {
      try {
        await navigator.clipboard.writeText(url);
        if (address.isConnected) message('copied');
      } catch {
        if (address.isConnected) { address.select(); message('manualCopy'); }
      }
    }),externalLink('open',url));
    box.append(field(word('siteUrl'),address),actions);
    if (row.kind === 'storage') box.append(el('p',word('publishing'),'hint'));
    return box;
  }

  function renderDetails() {
    const actions = el('div',undefined,'actions');
    actions.append(control('back','back',list));
    header(null,actions,title(row));
    if (notice === 'conflict') root.append(control('reload','refresh',list));
    const facts = [word(row.media_type),word(row.kind),row.name].filter(Boolean);
    if (row.updated_at) facts.push(t('updated') + ' ' + updated(row));
    if (row.in_cms) facts.push(word('used'));
    if (row.archived) facts.push(word('archivedOne'));
    root.append(el('p',facts.join(' · '),'meta'),fileDetails());
    const form = el('form',undefined,'media-details');
    const fields = el('fieldset');
    fields.disabled = busy;
    fields.append(el('legend',word('metadata')));
    const archive = control(row.archived ? 'restore' : 'archive',row.archived ? 'restore' : 'withdraw',
      () => void save(row.archived ? 'restore' : 'archive'));
    archive.disabled = busy || dirty();
    const submit = withActionIcon(el('button',word('save'),primary),'save');
    submit.type = 'submit';
    submit.disabled = busy || !dirty();
    for (const [name,maxLength] of [['title',200],['alt',600]]) {
      const pair = el('div',undefined,'form-pair');
      for (const lang of languages) {
        const input = el(name === 'alt' ? 'textarea' : 'input');
        input.name = name + '-' + lang;
        input.lang = lang;
        input.maxLength = maxLength;
        input.value = metadata[lang][name];
        input.addEventListener('input',() => {
          metadata[lang][name] = input.value;
          submit.disabled = !dirty();
          archive.disabled = dirty();
        });
        pair.append(field(word(name) + ' · ' + t(lang === 'en' ? 'english' : 'italian'),input));
      }
      fields.append(pair);
    }
    const buttons = el('div',undefined,'editor-actions');
    buttons.append(submit,archive);
    fields.append(buttons);
    form.append(fields);
    form.addEventListener('submit', event => { event.preventDefault(); if (dirty()) void save('save'); });
    root.append(form);
  }

  function render() {
    measurements?.abort();
    measurements = new AbortController();
    if (view === 'list' && listedLanguage && listedLanguage !== language()) {
      offset = 0;
      void load();
      return;
    }
    root.setAttribute('aria-busy',String(busy || loading));
    if (view === 'list') {
      const active = root.contains(document.activeElement) ? document.activeElement : null;
      const caret = active?.type === 'search' ? active.selectionStart : null;
      renderList();
      const replacement = active?.name ? root.querySelector('[name="' + CSS.escape(active.name) + '"]') : null;
      if (replacement && !replacement.disabled) {
        replacement.focus({preventScroll:true});
        if (caret !== null) replacement.setSelectionRange(caret,caret);
      } else if (active) root.querySelector('h1')?.focus({preventScroll:true});
    }
    else if (view === 'upload') renderUpload();
    else renderDetails();
  }

  reset();
  return { load, render, reset, canLeave, isBusy:() => busy };
}
