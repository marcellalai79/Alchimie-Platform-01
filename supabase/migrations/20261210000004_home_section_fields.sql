-- The same ownership map drives individual publication and suppression of the
-- withdrawn sections in the public snapshot. The email field, sending state
-- and email/delivery errors are also used by the newsletter.
create or replace function alchimie_private.cms_native_block_fields(layout_kind text)
returns table (section_order integer, id text, localized text[], shared text[])
language sql immutable set search_path = '' as $$
  select pos, section_id, string_to_array(locale_fields, ' '), string_to_array(shared_fields, ' ')
    from (values
      ('home',1,'hero','h1a h1b heroDek ctaOffers ctaJournal worldwide established featuredLabel','image'),
      ('home',2,'founder','founderTitle founderBody bookLink',''),
      ('home',3,'offers','offeringsTitleA offeringsTitleB offeringsDek offerDetails requestPlace joinWaitlist',''),
      ('home',4,'conversation','consultTitle consultSummary fieldName fieldSeeking consultConsent modalCta consultReceived consentErr',''),
      ('home',5,'journal','journalMeta',''),
      ('journal',1,'stories','journalTitle journalDescription',''),
      ('offers',1,'intro','titleA titleB dek',''),
      ('offers',2,'listing','',''),
      ('offers',3,'founder','founderLabel quote quoteAttr founderBody bookLink consultLink','founderImage'),
      ('offers',4,'enquiry','closeLabel closeTitleA closeTitleB closeDek closeCta',''),
      ('book',1,'heading','heading',''),
      ('book',2,'cover','photo','image coverSize'),
      ('book',3,'intro','intro',''),
      ('book',4,'author','author',''),
      ('book',5,'purchase','buy availability',''),
      ('book',6,'retreat','retreat',''),
      ('article',1,'lead','title description photo','image'),
      ('article',2,'opening','opening',''),
      ('article',3,'sections','sections',''),
      ('article',4,'closing','closing','')
    ) fields(kind,pos,section_id,locale_fields,shared_fields)
    where kind = layout_kind
$$;

create or replace function alchimie_private.cms_visible_blocks(kind text, doc jsonb)
returns jsonb language plpgsql immutable strict set search_path = '' as $$
declare native record; field text; lang text;
begin
  if kind not in ('home','offers','book','article') or not (doc ? 'blocks') then return doc; end if;
  for native in select * from alchimie_private.cms_native_block_fields(kind) f
    where not (doc->'blocks' @> jsonb_build_array(jsonb_build_object('type','section','id',f.id))) loop
    doc := doc - native.shared;
    foreach field in array native.localized loop
      -- Other pages' story cards also use the title and description.
      if kind='article' and native.id='lead' and field in ('title','description') then continue; end if;
      foreach lang in array array['en','it'] loop doc := doc #- array[lang,field]; end loop;
    end loop;
  end loop;
  return doc;
end;
$$;
