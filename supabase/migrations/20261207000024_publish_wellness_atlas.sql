-- Publish the remaining original Wellness Atlas examples, keeping their current editorial copy.
update alchimie_private.catalogue_items
set status='published', revision=revision+1, updated_at=now()
where status='draft' and entry_kind='example' and id in (
  '18d990ac-fc1e-5308-b5d2-4c335fbe7277', -- Loggia dei Limoni
  'af85535b-a6ac-533c-8e4b-77be0ab0d3c3', -- Casa del Basalto
  'e14cdc00-d9c1-5155-8a28-cd7844ee3270', -- Tenda della Duna
  '30cdaa2a-1bfb-53cd-80a8-bf475785fd68', -- Terrazza del Tè
  'c908777d-ed47-59ba-8698-092f6f909d15', -- Casa delle Mangrovie
  '78ee4955-d0e9-5e8d-9de5-25db65d925ce'  -- Chiostro della Fonte
);
