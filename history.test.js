import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeHistory,dailyRows,streak,solvedThrough,dayKey,countSolvedOnDay} from './public/history.js';

test('cumulative solves include the cutoff day, skip failures and count repeats once',()=>{
 const rows=normalizeHistory([
  {titleSlug:'two-sum',difficulty:'Easy',status:'Accepted',date:'2026-11-01'},
  {titleSlug:'two-sum',difficulty:'Easy',status:'Accepted',date:'2026-11-03'},
  {titleSlug:'coin-change',difficulty:'Medium',status:'Accepted',date:'2026-11-03'},
  {titleSlug:'candy',difficulty:'Hard',status:'Accepted',date:'2026-11-04'},
  {titleSlug:'failed',difficulty:'Hard',status:'Wrong Answer',date:'2026-11-02'}
 ]);
 assert.deepEqual(solvedThrough(rows,'2026-10-31'),{Easy:0,Medium:0,Hard:0,total:0});
 assert.deepEqual(solvedThrough(rows,'2026-11-03'),{Easy:1,Medium:1,Hard:0,total:2});
 assert.deepEqual(solvedThrough(rows.slice().reverse(),'2026-11-04'),{Easy:1,Medium:1,Hard:1,total:3});
 assert.equal(dayKey(new Date('2026-11-02T18:30:00Z')),'2026-11-03');
});
test('daily counts deduplicate accepted problems and fill missed days',()=>{const a={titleSlug:'two-sum',difficulty:'Easy',status:'Accepted',date:'2026-11-01'};const records=normalizeHistory([a,a,{...a,date:'2026-11-03',difficulty:'Hard'},{...a,titleSlug:'failed',status:'Wrong Answer'}]);const rows=dailyRows(records,'2026-11-04');assert.deepEqual(rows.map(r=>r.total),[1,0,1,0]);assert.equal(rows[2].Hard,1);assert.deepEqual(streak(rows),{current:1,longest:1});assert.equal(streak(dailyRows(records,'2026-11-05')).current,0)});
test('invalid imports fail explicitly',()=>assert.throws(()=>normalizeHistory([{titleSlug:'x'}])));

import {parseSolvedList, earliestCircleSolve, compareCircleSolveDates} from './public/history.js';

test('follower import reads only the selected account in a dashboard backup', () => {
  const row = {date:'2026-01-01', titleSlug:'two-sum', difficulty:'Unknown', accepted:true};
  const backup = JSON.stringify({username:'Friend', backupVersion:2,
    histories:{friend:[row,{...row,difficulty:'Easy'},{...row,titleSlug:'coin-change',accepted:false}],other:[row]},
    submissionCountsByAccount:{friend:3,other:1}});
  const result = parseSolvedList(backup,'dashboard.json','FRIEND');
  assert.deepEqual(result, {problems:[{titleSlug:'two-sum',title:'Two Sum',difficulty:'Easy',date:'2026-01-01'}],skipped:1,duplicates:1});
  assert.throws(() => parseSolvedList(backup,'dashboard.json','someone-else'), /no submission history for someone-else/);
});
test('shared list accepts URLs and slugs and deduplicates',()=>{const result=parseSolvedList('two-sum\nhttps://leetcode.com/problems/two-sum/\ncoin-change','list.txt');assert.equal(result.problems.length,2);assert.equal(result.duplicates,1)});
test('shared JSON skips failures and retains difficulty',()=>{const result=parseSolvedList(JSON.stringify({submissions:[{titleSlug:'two-sum',difficulty:'easy',status:'Accepted'},{titleSlug:'coin-change',status:'Wrong Answer'}]}),'list.json');assert.equal(result.problems[0].difficulty,'Easy');assert.equal(result.skipped,1)});
test('shared list rejects invalid slugs and conflicting difficulty',()=>{assert.throws(()=>parseSolvedList('https://example.com/problems/two-sum','list.txt'));assert.throws(()=>parseSolvedList(JSON.stringify([{slug:'two-sum',difficulty:'Easy'},{slug:'two-sum',difficulty:'Hard'}]),'list.json'))});

test('solved today combines accepted sources by problem and uses the IST day boundary',()=>{
 const day = '2026-11-03';
 const records = [
  {titleSlug:'two-sum',date:day,accepted:true},
  {titleSlug:'two-sum',date:day,accepted:true},
  {titleSlug:'wrong-answer',date:day,accepted:false},
  {titleSlug:'earlier-solve',date:'2026-11-02',accepted:true},
 ];
 const recent = [
  {titleSlug:'two-sum',timestamp:Date.parse('2026-11-02T18:30:00Z')/1000},
  {titleSlug:'new-solve',timestamp:Date.parse('2026-11-02T18:30:01Z')/1000},
  {titleSlug:'before-midnight',timestamp:Date.parse('2026-11-02T18:29:59Z')/1000},
 ];
 assert.equal(countSolvedOnDay(records,recent,day),2);
 assert.equal(countSolvedOnDay(records,recent,'2026-11-04'),0);
});

test('circle sorting uses earliest known dates and puts undated problems last',()=>{
 const result=parseSolvedList(JSON.stringify([{slug:'z',date:'2026-11-03'},{slug:'z',date:'2026-11-01'},{slug:'a',timestamp:Date.parse('2026-11-02T18:30:00Z')/1000},{slug:'unknown'}]),'list.json');
 assert.deepEqual(result.problems.sort(compareCircleSolveDates).map(p=>p.titleSlug),['z','a','unknown']);
 assert.equal(earliestCircleSolve({date:'2026-11-05'},{date:'2026-11-01'}),'2026-11-01');
});
