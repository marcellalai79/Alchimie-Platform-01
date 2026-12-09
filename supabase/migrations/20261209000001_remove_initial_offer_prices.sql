-- Remove the launch prices from the two original offers. Work on each edition
-- separately so a private edit never becomes public as part of this release.
create function pg_temp.remove_initial_offer_price(doc jsonb, offer_key text, last_publication jsonb)
returns jsonb language plpgsql immutable strict set search_path = '' as $$
declare
  lang text; price_label text; amount text; duration text; amount_pattern text; card_price_pattern text;
  card text; clean_card text; facts jsonb; clean_facts jsonb; clear_empty_price boolean;
begin
  foreach lang in array array['en','it'] loop
    price_label := case lang when 'en' then 'From' else 'Da' end;
    if offer_key='earth-to-heart' then
      amount := case lang when 'en' then '€2,400' else '€2.400' end;
      duration := case lang when 'en' then '5 days' else '5 giorni' end;
      amount_pattern := '€[[:space:]]*2[,.]?400';
    else
      amount := case lang when 'en' then '€4,900' else '€4.900' end;
      duration := case lang when 'en' then '8 days' else '8 giorni' end;
      amount_pattern := '€[[:space:]]*4[,.]?900';
    end if;
    amount_pattern := amount_pattern || '([,.]00)?';
    card := doc#>>array[lang,'homePrice'];
    if card = price_label || ' ' || amount || ' · ' || duration then
      doc := jsonb_set(doc,array[lang,'homePrice'],'""');
    elsif jsonb_typeof(doc#>array[lang,'homePrice'])='string' then
      -- Keep any custom duration or other text on either side of the price.
      card_price_pattern := '(\m' || price_label || '[[:space:]]+)?' || amount_pattern || '(?![0-9]|[,.][0-9])';
      if card ~* card_price_pattern then
        clean_card := regexp_replace(card,card_price_pattern || '([[:space:]]*[·•|–—-][[:space:]]*)?', '', 'gi');
        clean_card := btrim(regexp_replace(btrim(clean_card),'[[:space:]]*[·•|–—-]$', ''));
        doc := jsonb_set(doc,array[lang,'homePrice'],to_jsonb(clean_card));
      end if;
    end if;

    facts := doc#>array[lang,'facts'];
    if jsonb_typeof(facts)='array' then
      -- A blank "From" may refer to a departure. Remove it only when each
      -- edition has a single matching label and its last public value was the price.
      select count(*)=1 and bool_and(btrim(pair->>1) ~ ('^' || amount_pattern || '$'))
        into clear_empty_price from jsonb_array_elements(last_publication#>array[lang,'facts']) pair
        where lower(btrim(pair->>0))=lower(price_label);
      if clear_empty_price then
        select count(*)=1 into clear_empty_price from jsonb_array_elements(facts) pair
          where lower(btrim(pair->>0))=lower(price_label);
      end if;
      select coalesce(jsonb_agg(pair order by position),'[]'::jsonb) into clean_facts
      from jsonb_array_elements(facts) with ordinality as rows(pair,position)
      where not coalesce(jsonb_typeof(pair)='array' and jsonb_typeof(pair->1)='string' and
        lower(btrim(pair->>0))=lower(price_label) and
        (btrim(pair->>1) ~ ('^' || amount_pattern || '$') or (clear_empty_price and btrim(pair->>1)='')), false);
      if clean_facts <> facts then doc := jsonb_set(doc,array[lang,'facts'],clean_facts); end if;
    end if;
  end loop;
  return doc;
end;
$$;

with locked as materialized (
  select kind,item_key,draft,published from alchimie_private.cms_items
  where kind='offer' and item_key in ('earth-to-heart','immersion')
  order by item_key for update
), corrected as materialized (
  select kind,item_key,pg_temp.remove_initial_offer_price(draft,item_key,coalesce(published,'{}')) as draft,
    pg_temp.remove_initial_offer_price(published,item_key,'{}') as published from locked
)
update alchimie_private.cms_items as c
set draft=f.draft, published=f.published, revision=c.revision+1
from corrected as f where (c.kind,c.item_key)=(f.kind,f.item_key)
  and (c.draft,c.published) is distinct from (f.draft,f.published);

drop function pg_temp.remove_initial_offer_price(jsonb,text,jsonb);
