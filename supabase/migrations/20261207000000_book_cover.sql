-- Earlier editions have no display size and are rendered large.
alter table alchimie_private.cms_items add constraint cms_book_cover_size check (
  kind <> 'book' or not (published ? 'coverSize')
  or published->'coverSize' in ('"medium"'::jsonb, '"large"'::jsonb)
);

-- Only replace the seed photo's description on the specific uploaded cover.
-- Drafts may have a different image or a translation already edited by Marcella.
create function pg_temp.describe_book_cover(doc jsonb) returns jsonb
language plpgsql as $$
begin
  if doc->>'image' is distinct from '/media/f2d554b2-e049-41fa-bcbf-e9a63a63c38a.jpg' then
    return doc;
  end if;
  if doc#>>'{en,photo}' = 'A swimmer in sunlit water, seen from above' then
    doc := jsonb_set(doc, '{en,photo}', to_jsonb('Cover of Earth to Heart by Marcella Lai, featuring a black-and-white portrait with flowers.'::text));
  end if;
  if doc#>>'{it,photo}' = 'Una nuotatrice vista dall’alto nell’acqua illuminata dal sole' then
    doc := jsonb_set(doc, '{it,photo}', to_jsonb('Copertina di Earth to Heart di Marcella Lai, con un ritratto in bianco e nero e fiori.'::text));
  end if;
  return doc;
end;
$$;

update alchimie_private.cms_items set
  draft = pg_temp.describe_book_cover(draft),
  published = pg_temp.describe_book_cover(published),
  revision = revision + 1
where kind = 'book' and (
  draft is distinct from pg_temp.describe_book_cover(draft) or
  published is distinct from pg_temp.describe_book_cover(published)
);
drop function pg_temp.describe_book_cover(jsonb);
