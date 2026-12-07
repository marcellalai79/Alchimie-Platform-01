const test = require('node:test');
const assert = require('node:assert/strict');

function browser(t) {
  const elements = [];
  function replace(key,value) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(() => original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
  }
  replace('location',new URL('https://admin.example.test'));
  replace('AlchimieConfig',{supabaseUrl:'https://storage.example.test'});
  replace('document',{createElement(tag) {
    const element = {
      localName:tag, removeAttribute(name) { delete this[name]; }, load() { this.reset = true; },
      complete(props) {
        Object.assign(this,props);
        (tag === 'img' ? this.onload : this.onloadedmetadata)();
      }
    };
    elements.push(element);
    return element;
  }});
  return elements;
}

test('reads intrinsic pixels and finite durations, retaining partial video metadata', async () => {
  const {propertiesFromElement: read} = await import('../apps/admin/media-properties.js');
  assert.deepEqual(read({localName:'img',width:100,height:100,naturalWidth:1200,naturalHeight:800},'image'),{width_px:1200,height_px:800});
  assert.deepEqual(read({localName:'video',videoWidth:1920,videoHeight:1080,duration:1.75},'video'),
    {width_px:1920,height_px:1080,duration_seconds:1.75});
  assert.deepEqual(read({localName:'audio',duration:0.00025},'audio'),{duration_seconds:0.00025});
  assert.deepEqual(read({localName:'video',videoWidth:1920,videoHeight:1080,duration:Infinity},'video'),{width_px:1920,height_px:1080});
  assert.deepEqual(read({localName:'video',videoWidth:0,videoHeight:1080,duration:4},'video'),{duration_seconds:4});
  for (const n of [0,-5,Infinity,NaN,Number.MAX_SAFE_INTEGER+1]) assert.equal(read({localName:'audio',duration:n},'audio'),null);
  for (const n of [0,-1,1.5,2147483648]) assert.equal(read({localName:'img',naturalWidth:n,naturalHeight:22},'image'),null);
  assert.equal(read({localName:'iframe',duration:20},'audio'),null);
});

test('rejects PDF and unsafe/unsolicited sources before allocating a decoder', async t => {
  const elements = browser(t);
  const {readMediaProperties: read} = await import('../apps/admin/media-properties.js');
  for (const [source,type,options] of [
    ['/assets/file.pdf','document'], ['https://outside.test/FILE.PDF?name=audio','audio',{allowExternal:true}],
    [new File(['%PDF'],'cover.jpg',{type:'application/pdf'}),'image'],
    [new Blob([]),'audio'], ['data:image/png;base64,abc','image'], ['blob:https://example.org/1','image'],
    ['https://user:pass@outside.test/a.mp4','video',{allowExternal:true}], ['//outside.test/a.png','image'],
    ['https://outside.test/a.mp3','audio'], ['https://outside.test/a.png','image'], ['https://outside.test/a.mp4','video'],
    ['http://outside.test/a.png','image',{allowExternal:true}],
    ['https://storage.example.test/auth/v1/user','image']
  ]) assert.equal(await read(source,type,options),null);
  assert.equal(elements.length,0);
  const explicit = read('https://outside.test/a.mp3','audio',{allowExternal:true});
  assert.equal(elements[0].crossOrigin,'anonymous');
  assert.equal(elements[0].autoplay,false);
  assert.equal(elements[0].preload,'metadata');
  elements[0].complete({duration:3.5});
  assert.deepEqual(await explicit,{duration_seconds:3.5});
});

test('deduplicates in-progress and cached results by URL version or File identity', async t => {
  const elements = browser(t);
  const {readMediaProperties: read} = await import('../apps/admin/media-properties.js');
  const url = 'https://storage.example.test/storage/v1/object/public/web-media/portrait.png';
  const page = read(url,'image',{version:'a'}), detail = read(url+'#fragment','image',{version:'a'});
  assert.equal(elements.length,1);
  assert.equal(elements[0].referrerPolicy,'no-referrer');
  elements[0].complete({naturalWidth:15,naturalHeight:27});
  const first = await page;
  first.height_px = 0;
  assert.deepEqual(await detail,{width_px:15,height_px:27});
  assert.deepEqual(await read(url,'image',{version:'a'}),{width_px:15,height_px:27});
  const newer = read(url,'image',{version:'b'});
  assert.equal(elements.length,2);
  elements[1].onerror();
  assert.equal(await newer,null);
  assert.equal(await read(url,'image',{version:'b'}),null);
  const file = new File(['mock bytes'],'clip.webm',{type:'video/webm'});
  const revoke = t.mock.method(URL,'revokeObjectURL');
  const uploading = read(file,'video'), retry = read(file,'video');
  assert.equal(elements.length,3);
  assert.match(elements[2].src,/^blob:/);
  elements[2].complete({videoWidth:20,videoHeight:10,duration:Infinity});
  const dims = {width_px:20,height_px:10};
  assert.deepEqual(await uploading,dims);
  assert.deepEqual(await retry,dims);
  assert.deepEqual(await read(file,'video'),dims);
  assert.equal(elements.length,3);
  assert.equal(revoke.mock.callCount(),1);
});

test('limits concurrent requests and cancels abandoned work without interrupting another viewer', async t => {
  const elements = browser(t);
  const {readMediaProperties: read} = await import('../apps/admin/media-properties.js');
  const controllers = Array.from({length:5},()=>new AbortController());
  const files = controllers.map((_,i)=>'/assets/cancel-'+i+'.ogg');
  const copies = controllers.map((c,i)=>read(files[i],'audio',{signal:c.signal}));
  const otherViewer = read(files[0],'audio');
  assert.equal(elements.length,3);
  controllers[0].abort();
  assert.equal(await copies[0],null);
  assert.ok(elements[0].src);
  controllers[3].abort();
  assert.equal(await copies[3],null);
  controllers[1].abort();
  assert.equal(await copies[1],null);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(elements.length,4);
  assert.match(elements[3].src,/cancel-4/);
  assert.ok(elements[1].reset && !elements[1].src);
  for (const i of [0,2,3]) elements[i].complete({duration:12});
  for (const promise of [otherViewer,copies[2],copies[4]]) assert.deepEqual(await promise,{duration_seconds:12});
});

test('times out a decoder that never responds and releases the active player', async t => {
  const elements = browser(t);
  let onTimeout;
  t.mock.method(globalThis,'setTimeout',callback => { onTimeout = callback; return 0; });
  const {readMediaProperties: read} = await import('../apps/admin/media-properties.js');
  const result = read('/assets/unavailable.mp4','video');
  assert.equal(typeof onTimeout,'function');
  onTimeout();
  assert.equal(await result,null);
  assert.equal(elements[0].reset,true);
  assert.equal(elements[0].src,undefined);
});
