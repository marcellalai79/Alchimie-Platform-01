const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

function mp4Box(tag, ...parts) {
  const data = Buffer.concat(parts);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length + 8);
  header.write(tag, 4, 'ascii');
  return Buffer.concat([header, data]);
}

function mp4(track) {
  const ftyp = mp4Box('ftyp', Buffer.from('isom\0\0\0\0mp42', 'latin1'));
  const handler = mp4Box('hdlr', Buffer.alloc(8), Buffer.from(track));
  return Buffer.concat([ftyp, mp4Box('moov', mp4Box('trak', mp4Box('mdia', handler)))]);
}

function webm(trackType) {
  // EBML header with DocType webm, followed by a Segment, Tracks, TrackEntry and TrackType.
  return Buffer.from('1a45dfa3874282847765626d18538067ff1654ae6b85ae838381' + trackType, 'hex');
}

const ogg = Buffer.concat([Buffer.from('OggS\0\x02','latin1'), Buffer.alloc(20), Buffer.from([1, 8]), Buffer.from('OpusHead')]);
const mp3 = Buffer.from([0x49,0x44,0x33,4,0,0,0,0,0,0,0xff,0xfb,0x90,0x64]);
const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const examples = [
  ['film.mp4', 'video/mp4', mp4('vide')],
  ['film.webm', 'video/webm', webm('01')],
  ['track.mp3', 'audio/mpeg', mp3],
  ['track.m4a', 'audio/mp4', mp4('soun')],
  ['track.ogg', 'audio/ogg', ogg],
  ['sheet.pdf', 'application/pdf', pdf],
];

test('the media picker validates the file extension, reported type, signature, tracks and size', async () => {
  const { mediaFileType, mediaAccept } = await import('../apps/admin/api.js');
  for (const [filename, mime, bytes] of examples) {
    for (const type of [mime, '', 'application/octet-stream']) {
      const format = await mediaFileType(new File([bytes], filename.toUpperCase(), { type }));
      assert.equal(format.mime, mime);
      assert.equal(format.maxBytes, 25 * 1024 * 1024);
    }
    assert.ok(mediaAccept.split(',').includes(mime));
  }
  assert.equal((await mediaFileType(new File([mp4('soun')], 'album.m4a', {type:'audio/x-m4a'}))).mime, 'audio/mp4');
  assert.equal((await mediaFileType(new File([mp3.subarray(10)], 'frame.mp3'))).mime, 'audio/mpeg');
  for (const [name, type, content] of [
    ['sheet.html','application/pdf',pdf], ['sheet.pdf','text/html',pdf], ['image.svg','image/svg+xml','<svg/>'],
    ['sheet.pdf','application/pdf','<html>'], ['movie.mp4','video/mp4',mp4('soun')],
    ['audio.m4a','audio/mp4',mp4('vide')], ['movie.webm','video/webm',webm('02')],
    ['song.mp3','audio/mpeg',mp3.subarray(0,10)], ['s.ogg','audio/ogg',Buffer.from('OggS')],
  ]) await assert.rejects(mediaFileType(new File([content], name, {type})), /mediaFileType/);
  await assert.rejects(mediaFileType(new File([], 'empty.pdf')), /mediaFileSize/);
  await assert.rejects(mediaFileType({name:'large.mp4',type:'video/mp4',size:25 * 1024 * 1024 + 1}), /mediaFileSize/);
  await assert.rejects(mediaFileType({name:'large.png',type:'image/png',size:5 * 1024 * 1024 + 1}), /photoSize/);
});

test('standalone uploads retain the stem and UUID on a retry and use the canonical MIME for Storage', async t => {
  const { signIn, signOut, uploadMedia, uploadPhoto } = await import('../apps/admin/api.js');
  global.window = {AlchimieConfig:{supabaseUrl:'https://gallery.example.invalid',supabaseKey:'mock'}};
  t.after(() => { delete global.window; });
  const calls = [];
  t.mock.method(global,'fetch',async (url, options) => {
    if (url.includes('/auth/v1/token')) return Response.json({access_token:'access',refresh_token:'refresh',expires_in:3600});
    if (url.includes('/auth/v1/logout')) return new Response(null,{status:204});
    calls.push({url,options});
    if (calls.length === 1) throw new TypeError('Lost response');
    if (calls.length === 2) return Response.json({error:'KeyAlreadyExists'},{status:409});
    return Response.json({});
  });
  const file = new File([mp4('soun')], 'Lezione d’estate #2.M4A', {type:'audio/x-m4a'});
  const id = 'd471f288-1c94-4e31-b041-3ad4db8555ac';
  const name = id + '-lezione-d-estate-2.m4a';
  await signIn('author@example.invalid','mock');
  try {
    await assert.rejects(uploadPhoto(file,id), /photoType/);
    await assert.rejects(uploadMedia(file,'../wrong'), /mediaFileType/);
    await assert.rejects(uploadMedia(file,id), /network/);
    assert.equal(await uploadMedia(file,id,true), 'https://alchimiejourney.com/media/'+name);
    assert.equal(calls.length,2);
    for (const {url,options} of calls) {
      assert.equal(url, 'https://gallery.example.invalid/storage/v1/object/web-media/'+name);
      assert.equal(options.headers['Content-Type'],'audio/mp4');
      assert.equal(options.headers.Authorization,'Bearer access');
      assert.deepEqual(await options.body.arrayBuffer(),await file.arrayBuffer());
    }
    assert.equal(await uploadMedia(file,'another-id',false,''),'https://alchimiejourney.com/media/another-id.m4a');
  } finally { await signOut(); }
});

test('Hosting publishes each curated format under its original path and hashes the same bytes', async t => {
  const {syncPublishedMedia,getPublishedMediaRevision} = await import('../scripts/hosting/media.mjs');
  const staging = await mkdtemp(join(tmpdir(),'alchimie-media-types-'));
  t.after(()=>rm(staging,{recursive:true,force:true}));
  const config = {supabaseUrl:'https://gallery.example.invalid',supabaseKey:'fixture'};
  const list = examples.map(([name,mime,bytes])=>({name,id:'id-'+name,version:'v1',metadata:{mimetype:mime,size:bytes.length}}));
  let downloads = 0;
  t.mock.method(global,'fetch',async (target,options)=>{
    if (options.method === 'POST') return Response.json(list);
    const url = new URL(target);
    const [name,mime,bytes] = examples.find(([name])=>url.pathname.endsWith('/'+name));
    assert.equal(url.pathname, '/storage/v1/object/public/web-media/'+name);
    assert.equal(url.searchParams.get('v'),'v1');
    downloads++;
    return new Response(bytes,{headers:{'Content-Type':mime}});
  });
  const revision = await getPublishedMediaRevision(config);
  assert.equal(downloads,0);
  const manifest = await syncPublishedMedia(staging,config);
  assert.equal(manifest.revision,revision);
  assert.equal(manifest.version,1);
  assert.equal(downloads,examples.length);
  for (const [name,,bytes] of examples) {
    assert.deepEqual(await readFile(join(staging,'media',name)),bytes);
    assert.deepEqual(manifest.files.find(file=>file.path===name),{path:name,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  list[0].metadata.size=25*1024*1024+1;
  await assert.rejects(getPublishedMediaRevision(config),/media size/);
});
