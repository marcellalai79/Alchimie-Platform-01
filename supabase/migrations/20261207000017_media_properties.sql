-- Storage keeps its byte length and MIME in metadata; binary uploads attach
-- measured dimensions and playback duration in user_metadata. Read the latter
-- without changing the object, its attachments or the editorial revision.
create function alchimie_private.media_properties(kind text, properties jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare w numeric; h numeric; seconds numeric;
begin
  if kind in ('image','video') and jsonb_typeof(properties->'width_px')='number'
    and jsonb_typeof(properties->'height_px')='number' then
    w := (properties->>'width_px')::numeric;
    h := (properties->>'height_px')::numeric;
    if w <> trunc(w) or h <> trunc(h) or w not between 1 and 2147483647 or h not between 1 and 2147483647 then
      w := null; h := null;
    end if;
  end if;
  if kind in ('audio','video') and jsonb_typeof(properties->'duration_seconds')='number' then
    seconds := (properties->>'duration_seconds')::numeric;
    if seconds <= 0 or seconds > 9007199254740991 then seconds := null; end if;
  end if;
  return jsonb_build_object('width_px',w::integer,'height_px',h::integer,'duration_seconds',seconds);
end;
$$;
revoke all on function alchimie_private.media_properties(text,jsonb) from public, anon, authenticated, service_role;

-- Keep the existing source discovery and pagination in one place. Both admin
-- RPCs use this projection, including the response to an editorial save.
alter view alchimie_private.media_asset_inventory rename to media_asset_sources;
create view alchimie_private.media_asset_inventory as
  select s.kind,s.path,s.identity_kind,s.identity_path,s.search_aliases,s.asset ||
    alchimie_private.media_properties(s.asset->>'media_type',o.user_metadata) as asset
  from alchimie_private.media_asset_sources s
  left join storage.objects o on s.kind='storage' and o.bucket_id='web-media' and o.name=s.path;
revoke all on alchimie_private.media_asset_inventory from public, anon, authenticated, service_role;
