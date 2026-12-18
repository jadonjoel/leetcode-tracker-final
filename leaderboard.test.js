import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLeaderboard,rankRows,rankingValue,solvedDifference} from './public/leaderboard.js';
test('imports quoted CSV and preserves missing ratings',()=>{
 const rows=parseLeaderboard('Name,Total Solved,Contest Rating\n"Smith, Alex","1,200",1750.5\nSam,100,');
 assert.equal(rows[0].name,'Smith, Alex');assert.equal(rows[0].total,1200);assert.equal(rows[1].rating,null);
});
test('imports pasted cells and calculates totals',()=>{
 const rows=parseLeaderboard('Name\tEasy\tMedium\tHard\tContest Rating\nAda\t20\t30\t10\t1500');
 assert.equal(rows[0].total,60);
});
test('sorts ties fairly and leaves missing metrics unranked',()=>{
 const rows=parseLeaderboard('Name,Leetcode Count,Contest Rating\nA,10,1500\nB,20,1500\nC,30,\nD,15,1200');for(const r of rows)if(r.rating!==null)r.verification={status:'verified',rating:r.rating};
 assert.deepEqual(rankRows(rows,'rating').map(r=>[r.name,r.rank]),[['A',1],['B',1],['D',3],['C',null]]);
 assert.equal(rankRows(rows,'total')[0].name,'C');
});
test('rejects invalid sheet',()=>assert.throws(()=>parseLeaderboard('hello,world')));
import {outlierBounds,outlierDirection} from './public/leaderboard.js';
test('flags both tails without changing ranks or removing rows',()=>{
 const rows=[1,50,51,52,53,54,55,400].map((total,i)=>({name:String(i),total,rating:1500}));
 const bounds=outlierBounds(rows,'total');
 assert.equal(outlierDirection(1,bounds),'low');
 assert.equal(outlierDirection(400,bounds),'high');
 assert.equal(outlierDirection(52,bounds),null);
 assert.equal(outlierDirection(1500,outlierBounds(rows,'rating')),null);
 assert.equal(rankRows(rows,'total').length,rows.length);
 assert.equal(rankRows(rows,'total')[0].total,400);
});
test('missing values and small samples are not flagged',()=>{
 assert.equal(outlierBounds([{total:1},{total:500},{total:null}],'total'),null);
 assert.equal(outlierDirection(null,{lower:1,upper:4}),null);
});
import {leetcodeId,verifiedProfile,comparisonStatus} from './public/leaderboard.js';
test('recognizes handles and LeetCode profile URLs, but not unrelated links',()=>{
 assert.equal(leetcodeId('@jadonn'),'jadonn');
 assert.equal(leetcodeId('https://leetcode.com/u/jadonn/'),'jadonn');
 assert.equal(leetcodeId('https://leetcode.com/jadonn/'),'jadonn');
 assert.equal(leetcodeId('https://example.com/u/jadonn/'),'');
 assert.equal(parseLeaderboard('Name,LeetCode Profile URL,Total Solved\nA,https://leetcode.com/u/a/,10')[0].username,'https://leetcode.com/u/a/');
});
test('extracts live counts, contest rating and global contest rank',()=>{
 const result=verifiedProfile({matchedUser:{username:'a',submitStatsGlobal:{acSubmissionNum:[{difficulty:'All',count:50},{difficulty:'Easy',count:30}]}},userContestRanking:{rating:1500.4,globalRanking:12345}});
 assert.equal(result.total,50);assert.equal(result.easy,30);assert.equal(result.globalRank,12345);
 assert.equal(comparisonStatus(1500,result.rating,'rating'),'match');
 assert.equal(comparisonStatus(49,result.total,'total'),'different');
 assert.equal(comparisonStatus(null,result.total,'total'),'unavailable');
 assert.equal(verifiedProfile({matchedUser:{username:'a'}}).globalRank,null);
});

test('live scores determine order, with sheet-only fallback for solved and live-only contest ratings',()=>{
 const rows=[{name:'A',total:900,rating:3000,verification:{status:'verified',total:100,rating:1400}},{name:'B',total:200,rating:1800,verification:{status:'verified',total:400,rating:1600}},{name:'C',total:250,rating:2500},{name:'D',total:500,rating:2000,verification:{status:'verified',total:0,rating:null}}];
 assert.deepEqual(rankRows(rows,'total').map(r=>[r.name,r.rank]),[['B',1],['C',2],['A',3],['D',4]]);
 assert.deepEqual(rankRows(rows,'rating').map(r=>[r.name,r.rank]),[['B',1],['A',2],['C',null],['D',null]]);
 assert.equal(solvedDifference(rows[0]),-800);
 assert.equal(solvedDifference(rows[1]),200);
 assert.equal(solvedDifference(rows[2]),null);
 assert.equal(rankingValue(rows[3],'total'),0);
});