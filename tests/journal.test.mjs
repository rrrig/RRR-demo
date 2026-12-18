// node tests/journal.test.mjs   (Node 22+). Без сети и рабочих проектов.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createClient } from '../r05/pro/github.js';
import * as M from '../r05/pro/model.js';
const source = await readFile(new URL('../r05/pro/app.js',import.meta.url),'utf8');
const block = (start,end) => source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const store = new Map(), C={get:async(_,k)=>store.get(k),put:async(_,k,v)=>store.set(k,v)}, S={head:{commit:'head'}};
const {describeSave,projectHistory,journalDiff}=Function('M','S','C',
  block('const journalNames =','async function send(op)')+
  block('const historyRequests =','function journalTitle')+
  'return {describeSave,projectHistory,journalDiff}')(M,S,C);
const path='projects/demo/cost.json', team='projects/demo';
const text=n=>JSON.stringify({items:[{id:'one',name:'Труба',qty:n,note:'private'}]});
let current=1, attempts=0, messages=[];
const client=createClient({owner:'local',repo:'test',token:'fake',fetch:async(url,opt)=>{
  const reply=(data,status=200)=>Response.json(data,{status});
  if (opt.method==='PATCH') {
    if (!attempts++) {current=2;return reply({},422);}
    current=3;return reply({});
  }
  if (opt.method==='POST') {
    if (url.endsWith('commits')) messages.push(JSON.parse(opt.body).message);
    return reply({sha:'abc'});
  }
  if (url.includes('/git/ref/')) return reply({object:{sha:'revision'+current}});
  if (url.includes('/git/commits/')) return reply({tree:{sha:'tree'}});
  if (url.includes('/git/trees/')) return reply({tree:[{path,type:'blob',sha:'v'+current}]});
  if (url.includes('/git/blobs/')) return reply({content:text(current)});
  throw Error('Неожиданный запрос');
}});
const save=()=>client.mutate('[Тест] Правка',async()=>[{path,text:text(3)}],{describe:describeSave('demo')});
assert.equal(await save(),'abc');
assert.equal(await save(),null);
assert.equal(messages.length,2);
assert.match(messages[0],/1 → 3/);
assert.match(messages[1],/2 → 3/);
assert.ok(!messages[1].includes('private'));
const doc=status=>({documents:[{id:'d',name:'А',revisions:[{id:'r',rev:'R01',status}]}]});
assert.match(journalDiff(doc('Черновик'),doc('Архив')).join(' '),/Черновик → Архив/);
assert.match(journalDiff({tasks:[{id:'t',title:'Пример'}]},{tasks:[]}).join(' '),/удалено/);
let calls=0;
const read=S.client={owner:'test',repo:'storage',branch:'main',req:async(_,url)=>{
  calls++;
  assert.match(url,/sha=head&path=projects%2Fdemo/);
  return [{sha:'abc',commit:{message:messages[1]}}];
}};
const get=()=>projectHistory(read,team,'head',1,false);
const [a,b]=await Promise.all([get(),get()]);
assert.equal(calls,1);
assert.deepEqual(a,b);
assert.equal(a.rows[0].project,'demo');
assert.match(a.rows[0].detail,/2 → 3/);
await get();
assert.equal(calls,1);
assert.equal((await projectHistory(read,team,'head',1,true)).cached,true);
await assert.rejects(projectHistory(read,'projects/other','head',1,true));
await assert.rejects(projectHistory({...read,repo:'other'},team,'head',1,true));
console.log('OK · сохранение, конфликт, повтор, статусы, удаление, кэш, разделение проектов');
