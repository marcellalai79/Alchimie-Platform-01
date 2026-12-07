-- Let the page editor reuse site and Storage photos. Filter before pagination,
-- and keep both published and draft block references searchable by translated alt.
create or replace function public.admin_search_media(search_text text default '', source_filter text default 'all',
  language_code text default 'en', page_offset integer default 0, page_size integer default 17)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
declare needle text := lower(btrim(search_text));
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  if search_text is null or length(search_text) > 254 or source_filter is null or source_filter not in ('all','cms','storage','editorial','editorial-cms')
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
      select block.data->>'image',
        coalesce(alchimie_private.media_gallery_text(v.doc,language_code,array['title']), c.item_key),
        alchimie_private.media_gallery_text(block.data,language_code,array['alt']),
        v.priority, c.kind || '/' || c.item_key || '/' || (block.data->>'id')
      from alchimie_private.cms_items c
      cross join lateral (values (c.draft,1),(c.published,2)) v(doc,priority)
      cross join lateral jsonb_array_elements(case when jsonb_typeof(v.doc->'blocks')='array'
        then v.doc->'blocks' else '[]'::jsonb end) block(data)
      where c.kind='page' and not c.archived and block.data->>'type' in ('image','image-text')
        and jsonb_typeof(block.data->'image')='string'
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
      where source_filter = 'all' or source_filter = 'cms' and m.in_cms or source_filter = 'storage' and m.kind='storage'
         or source_filter in ('editorial','editorial-cms') and m.kind in ('site','storage')
              and (source_filter = 'editorial' or m.in_cms)
    ), filtered as (
      select distinct on (m.kind,m.path) m.* from matching m where m.hit
      order by m.kind,m.path,m.in_cms desc,(m.alt <> '') desc,m.priority,m.tie
    )
    select jsonb_build_object('kind',m.kind,'path',m.path,'name',m.name,'title',m.title,'alt',m.alt,'in_cms',m.in_cms)
    from filtered m order by m.in_cms desc,lower(m.title) collate "C",m.kind collate "C",m.path collate "C"
    limit page_size offset page_offset;
end;
$$;
