-- Match percent-encoded editorial URLs to the actual UTF-8 object key.
-- Folder boundaries must remain explicit in a URL.
create function alchimie_private.media_gallery_decode(path text)
returns text language plpgsql immutable strict set search_path = '' as $$
declare decoded text;
begin
  if path ~* '%(2f|5c)' or strpos(regexp_replace(path, '%[[:xdigit:]]{2}', '', 'g'), '%') > 0 then return null; end if;
  select convert_from(string_agg(case when left(part[1],1) = '%' then decode(substr(part[1], 2), 'hex')
      else convert_to(part[1], 'UTF8') end, ''::bytea order by seq), 'UTF8') into decoded
    from regexp_matches(path, '(%[[:xdigit:]]{2}|[^%]+)', 'g') with ordinality as pieces(part, seq);
  if decoded ~ '(^|/)\.|(^/|//)|[[:cntrl:]\\]' or decoded ~* '%[[:xdigit:]]{2}' then return null; end if;
  return decoded;
exception when data_exception then return null;
end;
$$;

-- ref_kind 'object' refers to a direct link to this public bucket. Other
-- Supabase projects are external sites and cannot alias a local object.
create function alchimie_private.media_gallery_reference(url text)
returns table (ref_kind text, ref_path text, object_key text, file_name text)
language plpgsql immutable strict set search_path = '' as $$
declare
  host text;
  local_path text;
  decoded text;
  address text[];
begin
  if length(url) not between 1 and 2048 or url ~ '[[:space:][:cntrl:]\\]' or url ~* '%(0[0-9a-f]|1[0-9a-f]|7f)' then return; end if;
  if left(url,1) = '/' then
    local_path := regexp_replace(url, '[?#].*$', '');
  else
    address := regexp_match(url, '^https://([a-z0-9.-]+(:[0-9]{1,5})?)(/[^?#]*)?([?#].*)?$', 'i');
    if address is null then return; end if;
    host := regexp_replace(lower(address[1]), ':443$', '');
    local_path := coalesce(address[3], '/');
    if host = 'gloldwwmnxfxmuarhwvf.supabase.co' then
      if not starts_with(local_path, '/storage/v1/object/public/web-media/') then return; end if;
      ref_kind := 'object';
      local_path := '/media/' || substr(local_path,length('/storage/v1/object/public/web-media/')+1);
    elsif host not in ('alchimiejourney.com','www.alchimiejourney.com','alchimie-platform-01.web.app','alchimie-platform-01.firebaseapp.com') then
      -- Image CDNs used by a property can have an extensionless path.
      ref_kind := 'external';
      ref_path := url;
      decoded := alchimie_private.media_gallery_decode(ltrim(local_path, '/'));
      if decoded is null and local_path <> '/' then return; end if;
      file_name := coalesce(nullif(regexp_replace(decoded, '^.*/', ''), ''),host);
      return next;
      return;
    end if;
  end if;

  if local_path !~ '^/(assets|media)/.' then return; end if;
  decoded := alchimie_private.media_gallery_decode(ltrim(local_path, '/'));
  if decoded is null or decoded !~* '\.(jpe?g|png|webp)$' then return; end if;
  ref_kind := coalesce(ref_kind, 'site');
  ref_path := local_path;
  object_key := case when starts_with(decoded,'media/') then substr(decoded,7) end;
  file_name := regexp_replace(decoded, '^.*/', '');
  return next;
end;
$$;

-- Drafts can be partially filled. Extract only scalar display labels and
-- optional image descriptions, using the other translation when available.
create function alchimie_private.media_gallery_text(doc jsonb, lang text, keys text[])
returns text language sql immutable set search_path = '' as $$
  select left(btrim(doc->locale.code->>field.key),600)
  from unnest(array[lang,case lang when 'en' then 'it' else 'en' end]) with ordinality locale(code, priority)
  cross join unnest(keys) with ordinality field(key, priority)
  where jsonb_typeof(doc->locale.code->field.key) = 'string' and btrim(doc->locale.code->>field.key) <> ''
  order by locale.priority, field.priority limit 1
$$;

revoke all on function alchimie_private.media_gallery_decode(text), alchimie_private.media_gallery_reference(text),
  alchimie_private.media_gallery_text(jsonb,text,text[]) from public, anon, authenticated, service_role;

create function public.admin_search_media(search_text text default '', source_filter text default 'all',
  language_code text default 'en', page_offset integer default 0, page_size integer default 17)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
declare needle text := lower(btrim(search_text));
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  if search_text is null or length(search_text) > 254 or source_filter is null or source_filter not in ('all','cms','storage')
     or language_code is null or language_code not in ('en','it') then
    raise exception using errcode = '22023', message = 'Invalid media library filter';
  end if;

  return query
    with objects as materialized (
      select o.name as key from storage.objects o join storage.buckets b on b.id=o.bucket_id
      where b.id='web-media' and b.public and length(o.name) <= 2048 and o.name ~* '\.(jpe?g|png|webp)$'
        and o.name !~ '(^|/)\.|(^/|//)|[[:cntrl:]\\]' and o.name !~* '%[[:xdigit:]]{2}'
    ), references_from_cms as (
      select v.doc->>f.key as url,
        coalesce(alchimie_private.media_gallery_text(v.doc,language_code,
          case f.key when 'founderImage' then array['founderLabel','founderTitle','title','heading','pageTitle']
          else array['title','heading','pageTitle','tagline','label'] end), c.item_key) as title,
        alchimie_private.media_gallery_text(v.doc,language_code,
          case f.key when 'founderImage' then array['founderAlt','founderPhoto'] else array['photo','alt'] end) as alt,
        v.priority, c.kind || '/' || c.item_key || '/' || f.key as tie
      from alchimie_private.cms_items c
      cross join lateral (values (c.draft,1),(c.published,2)) v(doc,priority)
      cross join (values ('image'),('founderImage')) f(key)
      where jsonb_typeof(v.doc->f.key) = 'string'
      union all
      select c.image_url, c.name, null::text, 3, c.id::text from alchimie_private.catalogue_items c
      where c.image_url is not null
    ), candidates as (
      select case when o.key is not null then 'storage' else f.ref_kind end as kind,
        coalesce(o.key,f.ref_path) as path, f.file_name as name, c.title, coalesce(c.alt,'') as alt,
        true as in_cms, c.priority, c.tie
      from references_from_cms c cross join lateral alchimie_private.media_gallery_reference(c.url) f
      left join objects o on o.key = f.object_key
      where f.ref_kind <> 'object' or o.key is not null
      union all
      select 'storage',o.key,regexp_replace(o.key,'^.*/',''), regexp_replace(o.key,'^.*/',''), '', false, 4, '' from objects o
    ), matching as (
      -- A photo can appear in several CMS items. Search all their titles while
      -- retaining the same representative photograph and its best available alt.
      select m.*,bool_or(strpos(lower(concat_ws(' ',m.path,m.name,m.title,m.alt)),needle)>0)
        over (partition by m.kind,m.path) as hit from candidates m
      where source_filter = 'all' or source_filter='cms' and m.in_cms or source_filter='storage' and m.kind='storage'
    ), filtered as (
      select distinct on (m.kind,m.path) m.* from matching m where m.hit
      order by m.kind,m.path,m.in_cms desc,(m.alt <> '') desc,m.priority,m.tie
    )
    select jsonb_build_object('kind',m.kind,'path',m.path,'name',m.name,'title',m.title,'alt',m.alt,'in_cms',m.in_cms)
    from filtered m order by m.in_cms desc,lower(m.title) collate "C",m.kind collate "C",m.path collate "C"
    limit page_size offset page_offset;
end;
$$;

revoke all on function public.admin_search_media(text,text,text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_search_media(text,text,text,integer,integer) to authenticated;
