import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {syncKnownProblems} from './public/history.js';
const source=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
const profile=source.split('\n').find(s=>s.startsWith('async function profile('));
const sync=source.slice(source.indexOf('async function readHistory('),source.indexOf('async function importSubmissions('));
const readKnownProblems = options => syncKnownProblems({...options,pause:async()=>{}});

test('confirmed completions stay with their account and do not invent dated history',()=>{
 let stored,fail=false;
 const c=vm.createContext({$:()=>({textContent:''}),renderCircleComparison:()=>{},save:()=>{if(fail)throw Error('Storage full');stored=vm.runInContext('JSON.stringify(confirmedSolves)',c)}});
 vm.runInContext("let username='me',confirmedSolves={other:['two-sum']};"+source.slice(source.indexOf('function confirmComparisonSolves(')),c);
 vm.runInContext("confirmComparisonSolves(['majority-element','majority-element'])",c);
 assert.deepEqual(JSON.parse(stored),{other:['two-sum'],me:['majority-element']});
 fail=true;vm.runInContext("confirmComparisonSolves(['reverse-bits'])",c);
 assert.equal(vm.runInContext('confirmedSolves.me.length',c),1);
});

test('profile refresh bypasses browser and server caches',async()=>{
 let request;
 const c=vm.createContext({fetch:async(...args)=>{request=args;return {ok:true,json:async()=>({data:{}})}}});
 vm.runInContext(profile,c);await vm.runInContext("profile('my-name')",c);
 assert.equal(request[0],'/api/profile?username=my-name&refresh=1');
 assert.equal(request[1].cache,'no-store');
});

test('history refresh commits complete results and keeps saved history on failure',async()=>{
 const original=[{date:'2026-11-01',accepted:true,titleSlug:'old',difficulty:'Easy'}];
 let fail=false,saves=0;
 const c=vm.createContext({syncKnownProblems:readKnownProblems,loadProblemCatalog:async()=>{},privateRequest:async(path)=>{
  if(path==='/difficulties')return {'two-sum':'Easy'};
  if(path===undefined)return {connected:true,username:'me'};
  if(fail)throw Error('Network unavailable');
  return {username:'me',hasNext:false,submissions:path.endsWith('slug=two-sum') ? [{id:'121',titleSlug:'two-sum',timestamp:'1793530800',status:'Accepted'}] : []};
 },save:()=>saves++,$:()=>({value:''})});
 vm.runInContext("let username='me',histories={},historySync={},circleLevels={'two-sum':'Easy'},historyGeneration=0;",c);c.original=original;
 vm.runInContext('histories.me=original;'+sync,c);
 fail=true;
 await assert.rejects(vm.runInContext("readHistory('me',()=>{})",c),/Network unavailable/);
 assert.equal(vm.runInContext('histories.me',c),original);assert.equal(saves,0);
 fail=false;await vm.runInContext("readHistory('me',()=>{})",c);
 assert.ok(vm.runInContext("histories.me.some(row=>row.titleSlug==='two-sum')",c));assert.equal(vm.runInContext('histories.me.length',c),2);assert.equal(saves,1);
});

test('history sync goes directly to per-problem history and retains saved attempts',async()=>{
 const requests=[];
 const context=vm.createContext({
  syncKnownProblems:readKnownProblems,loadProblemCatalog:async()=>{},
  save:()=>{},$:()=>null,
  fetch:async url=>{
   const path=url.replace('/api/session','');
   requests.push(path);
   if(path==='/difficulties')return Response.json({'two-sum':'Easy'});
  if(path.startsWith('/submissions?'))return Response.json({username:'me',hasNext:false,
    submissions:[{id:'42',titleSlug:'two-sum',timestamp:'1767268800',status:'Accepted'}]});
   return Response.json({connected:true,username:'me'});
  }
 });
 const requestsSource=source.slice(source.indexOf('async function sessionResponse('),source.indexOf('async function mountSession('));
 vm.runInContext("let username='me',histories={me:[{date:'2026-01-01',timestamp:1767268800,titleSlug:'two-sum',difficulty:'Easy',accepted:true}]},historySync={},circleLevels={},historyGeneration=0;"+requestsSource+sync,context);
 const message=await vm.runInContext("readHistory('me',()=>{})",context);
 assert.match(message,/Attempts on other problems may be missing/);
 assert.deepEqual(requests,['','/difficulties','/submissions?offset=0&slug=two-sum']);
 assert.equal(vm.runInContext('histories.me.length',context),1);
 assert.equal(vm.runInContext('histories.me[0].id',context),'42');
});
