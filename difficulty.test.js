import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
const lookup=source.split('\n').find(line=>line.startsWith('function problemDifficulty('));
const loader=source.split('\n').find(line=>line.startsWith('async function loadProblemCatalog('));
function context(fetch){const c=vm.createContext({fetch});vm.runInContext("let circleLevels={},circleNumbers={},catalogLoaded=false,catalogRequest=null,catalogError='';const records=()=>[];const problems=[];"+lookup+'\n'+loader,c);return c}
test('new recent solves receive catalog difficulty without saved history',async()=>{let requests=0;const c=context(async()=>{requests++;return {ok:true,json:async()=>({'new-problem':{difficulty:'Medium',number:'4000'}})}});await Promise.all([vm.runInContext('loadProblemCatalog()',c),vm.runInContext('loadProblemCatalog()',c)]);assert.equal(vm.runInContext("problemDifficulty('new-problem')",c),'Medium');assert.equal(requests,1)});
test('catalog failure allows retry and does not invent difficulty',async()=>{let requests=0;const c=context(async()=>{requests++;return requests===1?{ok:false}:{ok:true,json:async()=>({'new-problem':{difficulty:'Hard'}})}});await vm.runInContext('loadProblemCatalog()',c);assert.equal(vm.runInContext("problemDifficulty('new-problem')",c),undefined);await vm.runInContext('loadProblemCatalog()',c);assert.equal(vm.runInContext("problemDifficulty('new-problem')",c),'Hard')});
