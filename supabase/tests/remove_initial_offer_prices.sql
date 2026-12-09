begin;

-- A freshly migrated database has both original offers, their two translations
-- and the previous editions available for editorial history.
do $$
declare item record; lang text;
begin
  if (select count(*) from alchimie_private.cms_items where kind='offer' and item_key in ('earth-to-heart','immersion')) <> 2 then
    raise exception 'Missing an original offer';
  end if;
  for item in select c.*,v.document as original from alchimie_private.cms_items c
    join alchimie_private.cms_versions v on (c.kind,c.item_key)=(v.kind,v.item_key) and v.version=1
    where c.kind='offer' and c.item_key in ('earth-to-heart','immersion') loop
    foreach lang in array array['en','it'] loop
      if item.publication_version <> 2 or item.draft is distinct from item.published or
         item.published#>>array[lang,'homePrice'] is distinct from '' or
         item.published#>array[lang,'facts'] is distinct from (item.original#>array[lang,'facts']) - 1 then
        raise exception 'Incorrect launch price removal for %.%',item.item_key,lang;
      end if;
    end loop;
  end loop;
end;
$$;

-- Replay the real migration over independent publications and pending changes.
-- Exercise a partially erased price row, a departure, and a withdrawn offer.
with originals as (
  select item_key,document from alchimie_private.cms_versions
  where kind='offer' and version=1 and item_key in ('earth-to-heart','immersion')
)
update alchimie_private.cms_items c set
  published=case when c.item_key='immersion' then null else
    jsonb_set(o.document,'{en,facts,1,1}','"Cagliari"') end,
  draft=case when c.item_key='earth-to-heart' then
    jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(o.document,
      '{it,homeDesc}','"Descrizione privata"'),'{it,homePrice}','"Da €2.400 · 6 giorni in Sardegna"'),
      '{en,homePrice}','"Five autumn days"'),'{en,facts,1,1}','""'),'{it,facts}',
      '[["Durata","6 giorni"],["Da"," "],["Per","Il nostro gruppo"]]')
  else jsonb_set(jsonb_set(jsonb_set(o.document,
    '{it,homePrice}','"Viaggio di settembre · Da €4.900"'),'{en,homePrice}','"From €4,900.50 · private proposal"'),
    '{en,facts}','[["From","Alghero"],["From","€4,950"],["From","€4,900"]]') end,
  revision=c.revision+1
from originals o where c.kind='offer' and c.item_key=o.item_key;
insert into alchimie_private.cms_items(kind,item_key,draft,published)
  select 'offer','unrelated-price-test',document,document from alchimie_private.cms_versions
  where kind='offer' and item_key='earth-to-heart' and version=1;

create temporary table before_prices as select c.*,to_jsonb(c) as full_row from alchimie_private.cms_items c;
create temporary table before_release as select desired from alchimie_private.cms_release;
\ir ../migrations/20261209000001_remove_initial_offer_prices.sql

do $$
declare earth alchimie_private.cms_items; immersion alchimie_private.cms_items; before_earth before_prices; before_immersion before_prices;
begin
  select * into strict earth from alchimie_private.cms_items where kind='offer' and item_key='earth-to-heart';
  select * into strict before_earth from before_prices where kind='offer' and item_key='earth-to-heart';
  select * into strict immersion from alchimie_private.cms_items where kind='offer' and item_key='immersion';
  select * into strict before_immersion from before_prices where kind='offer' and item_key='immersion';
  if earth.draft is distinct from jsonb_set(jsonb_set(before_earth.draft,
       '{it,homePrice}','"6 giorni in Sardegna"'),'{it,facts}',(before_earth.draft#>'{it,facts}') - 1) or
     earth.published is distinct from jsonb_set(jsonb_set(jsonb_set(before_earth.published,
       '{it,homePrice}','""'),'{en,homePrice}','""'),'{it,facts}',(before_earth.published#>'{it,facts}') - 1) or
     earth.revision <> before_earth.revision+1 or earth.publication_version <> before_earth.publication_version+1 then
    raise exception 'Price release replaced editorial changes or mixed up the public and private editions';
  end if;
  if immersion.draft is distinct from jsonb_set(jsonb_set(jsonb_set(before_immersion.draft,
       '{it,homePrice}','"Viaggio di settembre"'),'{it,facts}',(before_immersion.draft#>'{it,facts}') - 1),
       '{en,facts}',(before_immersion.draft#>'{en,facts}') - 2) or
     immersion.published is not null or immersion.revision <> before_immersion.revision+1 or
     immersion.publication_version <> before_immersion.publication_version then
    raise exception 'Withdrawn offer became public or lost unrelated draft values';
  end if;
  if (select desired from alchimie_private.cms_release) <> (select desired+1 from before_release) or
     exists(select from before_prices b join alchimie_private.cms_items c using(kind,item_key)
       where (c.kind <> 'offer' or c.item_key not in ('earth-to-heart','immersion')) and to_jsonb(c) <> b.full_row) then
    raise exception 'Unexpected CMS release or changes to unrelated content';
  end if;
end;
$$;

-- A genuine old price in the publication still cannot identify the intended
-- private row when the draft contains two "Da" labels, including a departure.
update alchimie_private.cms_items set
  published=jsonb_set(published,'{it,facts}','[["Da","€2.400"]]'),
  draft=jsonb_set(draft,'{it,facts}','[["Da",""],["Da","Cagliari"]]')
  where kind='offer' and item_key='earth-to-heart';
\ir ../migrations/20261209000001_remove_initial_offer_prices.sql
do $$
begin
  if (select draft#>'{it,facts}' from alchimie_private.cms_items where kind='offer' and item_key='earth-to-heart')
       is distinct from '[["Da",""],["Da","Cagliari"]]'::jsonb then
    raise exception 'Ambiguous private departure fields were modified';
  end if;
end;
$$;

create temporary table after_prices as select kind,item_key,to_jsonb(c) as full_row from alchimie_private.cms_items c;
create temporary table after_release as select desired from alchimie_private.cms_release;
\ir ../migrations/20261209000001_remove_initial_offer_prices.sql
do $$
begin
  if exists(select from after_prices a full join alchimie_private.cms_items c using(kind,item_key)
       where a.full_row is distinct from to_jsonb(c)) or
     (select desired from alchimie_private.cms_release) <> (select desired from after_release) then
    raise exception 'Repeating this migration changed a document, revision or release';
  end if;
end;
$$;
rollback;
