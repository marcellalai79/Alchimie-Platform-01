-- Install the two linked drafts together on sites where their names and routes
-- are free. Editors keep their work if either example already exists.
do $seed$
declare
  conflict_name text;
  module_doc jsonb := $module$
  {
    "en": {"title": "Practice request form", "description": "Use an imaginary session to try a short answer, a longer note, a choice and a checkbox."},
    "it": {"title": "Modulo di richiesta di prova", "description": "Inventa una sessione per provare una risposta breve, una nota più lunga, un menu di scelta e una casella di spunta."},
    "fields": [
      {"id": "session-title", "type": "text", "required": true,
       "en": {"label": "Session title"}, "it": {"label": "Titolo della sessione"}},
      {"id": "session-notes", "type": "textarea", "required": false,
       "en": {"label": "What would you like to practise?"}, "it": {"label": "Che cosa vorresti provare?"}},
      {"id": "preferred-time", "type": "select", "required": true,
       "en": {"label": "Preferred time"}, "it": {"label": "Orario preferito"},
       "options": [
         {"id": "morning", "en": "Morning", "it": "Mattina"},
         {"id": "afternoon", "en": "Afternoon", "it": "Pomeriggio"},
         {"id": "evening", "en": "Evening", "it": "Sera"}
       ]},
      {"id": "bring-notebook", "type": "checkbox", "required": false,
       "en": {"label": "I will bring a notebook"}, "it": {"label": "Porterò un quaderno"}}
    ]
  }
  $module$::jsonb;
  page_doc jsonb := $page$
  {
    "schemaVersion": 1, "slug": "cms-practice-page", "showInMenu": false,
    "en": {"title": "CMS practice page", "description": "Use this draft to edit a bilingual caption, arrange blocks in columns and preview a request form."},
    "it": {"title": "Pagina di prova del CMS", "description": "Usa questa bozza per modificare una didascalia bilingue, disporre i blocchi in colonne e vedere l’anteprima di un modulo."},
    "blocks": [
      {"id": "practice-intro", "type": "text",
       "en": {"body": "The water photograph and the quote are children of this text block. Edit the caption in English and Italian, save the draft and compare the two previews."},
       "it": {"body": "La foto in acqua e la citazione sono blocchi figli di questo testo. Modifica la didascalia in inglese e in italiano, salva la bozza e confronta le due anteprime."}},
      {"id": "water-photo", "type": "image", "parentId": "practice-intro", "gridSpan": 6,
       "image": "/assets/travel-800.webp", "fit": "contain", "size": "large",
       "en": {"alt": "A black-and-white overhead photograph of a swimmer with arms outstretched among ripples.", "caption": "From above, the swimmer’s arms draw a line across the reflections."},
       "it": {"alt": "Foto in bianco e nero di una persona che nuota a braccia aperte, ripresa dall’alto tra le increspature.", "caption": "Viste dall’alto, le braccia disegnano una linea tra i riflessi sull’acqua."}},
      {"id": "editing-note", "type": "quote", "parentId": "practice-intro", "gridSpan": 6,
       "en": {"body": "Look at the ripples first. Then notice where the swimmer breaks the pattern.", "attribution": "Photo observation exercise"},
       "it": {"body": "Osserva prima le increspature. Poi cerca il punto in cui il corpo interrompe il disegno dell’acqua.", "attribution": "Esercizio di osservazione fotografica"}},
      {"id": "retreat-story", "type": "image-text", "gridSpan": 8, "image": "/assets/retreat-800.webp", "fit": "contain", "size": "large",
       "en": {"alt": "Alchimie collage with a woman facing the sea, arms open, mountains in the distance and a black-and-white swimmer.", "caption": "Two views of movement by the sea in the Alchimie retreat collage.", "body": "This image and its text share one block across eight columns. Change its width to six and compare the desktop and phone previews."},
       "it": {"alt": "Collage Alchimie con una donna di spalle a braccia aperte davanti al mare, montagne in lontananza e una figura che nuota in bianco e nero.", "caption": "Due sguardi sul movimento vicino al mare nel collage dei ritiri Alchimie.", "body": "L’immagine e il testo occupano insieme otto colonne. Riduci la larghezza a sei e confronta le anteprime per computer e telefono."}},
      {"id": "column-note", "type": "text", "gridSpan": 4,
       "en": {"body": "These four columns complete the row beside the retreat collage. In the phone preview, read down the page to find this note below the image."},
       "it": {"body": "Queste quattro colonne completano la riga accanto al collage. Nell’anteprima per telefono, scorri la pagina per ritrovare questa nota sotto l’immagine."}},
      {"id": "journal-link", "type": "button", "gridSpan": 4,
       "en": {"label": "Read the Journal", "href": "/journal/?lang=en"}, "it": {"label": "Leggi il Journal", "href": "/journal/?lang=it"}},
      {"id": "form-instructions", "type": "text", "gridSpan": 4, "newRow": true,
       "en": {"body": "This note starts a fresh row after the Journal button. Turn off the row break and compare the desktop preview. Open Request forms to edit the four sample questions."},
       "it": {"body": "Questa nota inizia su una nuova riga dopo il pulsante del Journal. Disattiva l’interruzione di riga e confronta l’anteprima per computer. Apri Moduli di richiesta per modificare le quattro domande di esempio."}},
      {"id": "practice-request", "type": "request-form", "moduleKey": "cms-practice-form", "gridSpan": 8, "en": {}, "it": {}}
    ]
  }
  $page$::jsonb;
begin
  if exists (select from alchimie_private.cms_items where kind = 'page' and
    (item_key = 'cms-practice-page' or draft->>'slug' = 'cms-practice-page' or published->>'slug' = 'cms-practice-page'
     or first_en_path = '/p/en/cms-practice-page/' or first_it_path = '/p/it/cms-practice-page/'))
    or exists (select from alchimie_private.page_redirects where slug = 'cms-practice-page') then
    raise notice 'Skipped practice drafts: the page key or route is already in use.';
    return;
  end if;

  insert into alchimie_private.request_modules(module_key, revision, draft)
    values ('cms-practice-form', 1, module_doc) on conflict (module_key) do nothing;
  if not found then
    raise notice 'Skipped practice drafts: the form key is already in use.';
    return;
  end if;
  perform alchimie_private.validate_request_module(module_doc, true);
  perform alchimie_private.validate_page_content(page_doc, true);
  insert into alchimie_private.cms_items(kind, item_key, draft) values ('page', 'cms-practice-page', page_doc);
  raise notice 'Created CMS practice page and practice request form as drafts.';
exception when unique_violation then
  -- If someone created this page concurrently, PostgreSQL rolls back the form
  -- insert in this block as well. Surface any unrelated constraint failure.
  get stacked diagnostics conflict_name = constraint_name;
  if conflict_name <> 'cms_items_pkey' then raise; end if;
  raise notice 'Skipped practice drafts: the page key was taken concurrently.';
end;
$seed$;
