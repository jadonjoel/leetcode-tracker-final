const renderLeaderboard=(()=>{
const key='loop-class-leaderboard';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function parseRows(text){
 const sep=text.split(/\r?\n/)[0].includes('\t')?'\t':',';
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
 else if(!quoted&&(c===sep||c==='\n'||c==='\r')){row.push(cell.trim());cell='';if(c!==sep){if(c==='\r'&&text[i+1]==='\n')i++;if(row.some(Boolean))rows.push(row);row=[]}}
 else cell+=c}
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);return rows;
}
const normalize=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
function parseLeaderboard(text){
 const rows=parseRows(text.replace(/^\uFEFF/,''));
 const aliases={name:['name','studentname','student','fullname','nameofstudent','candidatename'],total:['total','totalsolved','totalcount','leetcodequestions','leetcodequestionssolved','numberofproblemssolved','leetcodecount','leetcode','leetcodesolved','leetcodeproblems','problemsolved','problemssolved','totalproblems','totalproblemssolved','solved','solvedcount','totalleetcodecount','leetcodeproblemsolved','leetcodeproblemssolved','totalquestionssolved'],rating:['rating','contestrating','leetcodecontestrating','leetcoderating'],easy:['easy','easycount'],medium:['medium','mediumcount'],hard:['hard','hardcount'],username:['username','leetcodeusername','leetcodeid','leetcodeprofile','profilelink','leetcodeprofilelink','leetcodeprofileurl','leetcodeuserid','leetcodehandle','leetcodeurl','leetcodeuser','leetcodeaccount','leetcodeids']};
 const find=(row,field)=>row.findIndex(v=>aliases[field].includes(normalize(v)));
 const header=rows.findIndex(r=>find(r,'name')>=0&&(find(r,'total')>=0||find(r,'rating')>=0||find(r,'easy')>=0));
 if(header<0)throw Error('Could not identify columns. Use Name, Total Solved, Contest Rating (or Easy, Medium, Hard).');
 const columns=Object.fromEntries(Object.keys(aliases).map(k=>[k,find(rows[header],k)]));
 const num=v=>{const s=String(v??'').replace(/,/g,'').trim();return s&&/^\d+(\.\d+)?$/.test(s)&&Number.isFinite(Number(s))?Number(s):null};
 const result=rows.slice(header+1).map(r=>{const get=k=>r[columns[k]];const easy=num(get('easy')),medium=num(get('medium')),hard=num(get('hard'));return {name:get('name')||'',username:get('username')||'',total:num(get('total'))??([easy,medium,hard].every(v=>v!==null)?easy+medium+hard:null),rating:num(get('rating')),easy,medium,hard}}).filter(r=>r.name&&(r.total!==null||r.rating!==null||leetcodeId(r.username)));
 if(!result.length)throw Error('No student rows with numeric solved counts or ratings were found.');
 return result;
}
function liveValue(row,metric){
 const v=row.verification?.status==='verified'?row.verification[metric]:null;
 return Number.isFinite(v)?v:null;
}
function rankingValue(row,metric){
 const live=liveValue(row,metric);
 return live!==null?live:metric==='rating'?null:Number.isFinite(row[metric])?row[metric]:null;
}
function solvedDifference(row){
 const live=liveValue(row,'total');
 return live!==null&&Number.isFinite(row.total)?live-row.total:null;
}
function rankRows(rows,metric){
 const sorted=[...rows].sort((a,b)=>(rankingValue(b,metric)??-1)-(rankingValue(a,metric)??-1)||a.name.localeCompare(b.name));
 return sorted.map((r,i)=>{const value=rankingValue(r,metric);return {...r,rank:value===null?null:sorted.findIndex(x=>rankingValue(x,metric)===value)+1}});
}
function outlierBounds(rows,metric){
 const values=rows.map(r=>r[metric]).filter(Number.isFinite).sort((a,b)=>a-b);
 if(values.length<4)return null;
 const quantile=p=>{const i=(values.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return values[lo]+(values[hi]-values[lo])*(i-lo)};
 const q1=quantile(.25),q3=quantile(.75),iqr=q3-q1;
 return {lower:q1-1.5*iqr,upper:q3+1.5*iqr};
}
function outlierDirection(value,bounds){
 if(!bounds||!Number.isFinite(value))return null;
 return value<bounds.lower?'low':value>bounds.upper?'high':null;
}
function leetcodeId(value){
 const raw=String(value??'').trim().replace(/^@/,'');
 if(/^[A-Za-z0-9_-]{1,40}$/.test(raw))return raw;
 try{const url=new URL(raw);if(!['leetcode.com','www.leetcode.com'].includes(url.hostname)||!['https:','http:'].includes(url.protocol))return '';const match=url.pathname.match(/^\/(?:u\/)?([A-Za-z0-9_-]{1,40})\/?$/);return match?.[1]||''}catch{return ''}
}
function verifiedProfile(data){
 if(!data?.matchedUser?.username)throw Error('Profile not found');
 const counts=data.matchedUser.submitStatsGlobal?.acSubmissionNum||[];
 const count=d=>{const v=counts.find(c=>c.difficulty===d)?.count;return Number.isFinite(v)?v:null};
 const ranking=data.userContestRanking;
 return {status:'verified',total:count('All'),easy:count('Easy'),medium:count('Medium'),hard:count('Hard'),rating:Number.isFinite(ranking?.rating)?ranking.rating:null,globalRank:Number.isFinite(ranking?.globalRanking)?ranking.globalRanking:null,updated:new Date().toISOString()};
}
function comparisonStatus(sheet,live,metric){
 if(!Number.isFinite(sheet)||!Number.isFinite(live))return 'unavailable';
 return (metric==='rating'?Math.round(sheet)===Math.round(live):sheet===live)?'match':'different';
}
let state={rows:[],source:'',updated:''};try{const stored=JSON.parse(localStorage.getItem(key)||'null');if(Array.isArray(stored?.rows))state=stored}catch{}
let metric='total',query='',verifying=false,verificationMessage='',redrawCurrent=null;
function renderLeaderboard(root){
 root.innerHTML=`<div class="card leaderboard-import"><h2>Class leaderboard</h2><p class="small">Import a Google Sheet shared with anyone who has the link, or upload a CSV downloaded from Sheets. Your imported data stays in this browser.</p><form id="lb-link"><label for="lb-url">Google Sheets link</label><div class="lb-actions"><input id="lb-url" type="url" placeholder="https://docs.google.com/spreadsheets/d/..." value="${escape(state.source)}" required><button class="primary">Import sheet</button></div></form><div class="lb-actions"><label>Upload CSV <input id="lb-file" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values"></label></div><details><summary>Paste spreadsheet cells instead</summary><textarea id="lb-paste" rows="4" placeholder="Name, Total Solved, Contest Rating"></textarea><button id="lb-paste-button">Import pasted data</button></details><p id="lb-status" class="small" role="status"></p></div><div id="lb-ranking"></div>`;
 const el=s=>root.querySelector(s),status=el('#lb-status');
 redrawCurrent=()=>{if(status.isConnected)draw()};
 function draw(){
  const rows=rankRows(state.rows,metric),leaders=rows.filter(r=>r.rank!==null).slice(0,3);
  const bounds=Object.fromEntries(['total','rating','easy','medium','hard'].map(k=>[k,outlierBounds(state.rows.map(r=>({[k]:rankingValue(r,k)})),k)]));
  const fmt=v=>v==null?'—':Number(v).toLocaleString('en-IN',{maximumFractionDigits:2});

  const score=(r,k)=>{const direction=outlierDirection(rankingValue(r,k),bounds[k]);const label=direction==='high'?'Unusually high value':'Unusually low value';return fmt(rankingValue(r,k))+(direction?'<span class="lb-outlier" title="'+label+' (1.5 × IQR)" aria-label="'+label+'" role="img"> '+(direction==='high'?'▴':'▾')+'</span>':'')};
  const verifiedScore=(r,k)=>{const value=rankingValue(r,k),live=liveValue(r,k);return score(r,k)+(value!==null&&live===null&&k!=='rating'?'<div class="small lb-fallback" title="Live data unavailable">Sheet fallback</div>':'')};
  const difference=r=>{const delta=solvedDifference(r);return delta===null?'-':'<span class="'+(delta<0?'lb-difference':delta>0?'lb-verified':'small')+'">'+(delta>0?'+':'')+fmt(delta)+'</span>'};
  const verificationCell=r=>{const id=leetcodeId(r.username),v=r.verification;if(!id)return '<span class="small">No valid ID</span>';if(v?.status==='verified'){const changed=['total','easy','medium','hard'].some(k=>comparisonStatus(r[k],v[k],k)==='different');return '<span class="'+(changed?'lb-difference':'lb-verified')+'" title="'+escape(v.updated)+'">'+(changed?'Different':'Checked')+'</span>'}return '<span class="small" title="'+escape(v?.error||'')+'">'+(v?.status==='error'?'Unavailable':'Not checked')+'</span>'};
  const hasOutliers=rows.some(r=>Object.keys(bounds).some(k=>outlierDirection(rankingValue(r,k),bounds[k])));
  el('#lb-ranking').innerHTML=`<div class="card"><div class="lb-actions lb-heading"><div><h2>Rankings</h2><span class="small">${rows.length} classmates${state.updated?' · Imported '+escape(new Date(state.updated).toLocaleString()):''}</span></div><label>Rank by <select id="lb-metric"><option value="total" ${metric==='total'?'selected':''}>Total solved</option><option value="rating" ${metric==='rating'?'selected':''}>Contest rating</option></select></label></div>${leaders.length?'<div class="lb-podium">'+leaders.map(r=>`<div class="lb-leader"><span class="small">#${r.rank}</span><strong>${escape(r.name)}</strong><span class="number accent">${score(r,metric)}</span></div>`).join('')+'</div>':''}<div class="lb-actions"><button id="lb-verify" ${verifying||!rows.some(r=>leetcodeId(r.username))?'disabled':''}>${verifying?'Verifying…':'Verify LeetCode profiles'}</button><span class="small" role="status">${escape(verificationMessage||'Live counts rank first; sheet counts are fallback only. Contest rating is live-only.')}</span></div><label class="lb-search">Search classmates <input id="lb-search" placeholder="Name or username" value="${escape(query)}"></label><div class="lb-table"><table><thead><tr><th>Rank</th><th>Student</th><th>Total solved (ranked)</th><th>Entered solved</th><th>Difference (live − entered)</th><th>Contest rating (live)</th><th>Global contest rank</th><th>Verification</th>${['easy','medium','hard'].filter(k=>rows.some(r=>rankingValue(r,k)!==null)).map(k=>'<th>'+k+'</th>').join('')}</tr></thead><tbody id="lb-body"></tbody></table></div>${hasOutliers?'<p class="small lb-outlier-note"><span class="lb-outlier">▴ ▾</span> Statistical outlier (high / low; 1.5 × IQR). All scores remain ranked normally.</p>':''}<p class="small" id="lb-empty">${rows.length?'':'Import your spreadsheet to get started.'}</p></div>`;
  function table(){const filtered=rows.filter(r=>(r.name+' '+r.username).toLowerCase().includes(query.toLowerCase()));el('#lb-body').innerHTML=filtered.map(r=>`<tr><td>${r.rank??'—'}</td><td><strong>${escape(r.name)}</strong>${r.username?'<div class="small">'+(leetcodeId(r.username)?'<a target="_blank" rel="noopener noreferrer" href="https://leetcode.com/u/'+encodeURIComponent(leetcodeId(r.username))+'/">'+escape(leetcodeId(r.username))+'</a>':escape(r.username))+'</div>':''}</td><td>${verifiedScore(r,"total")}</td><td>${fmt(r.total)}</td><td>${difference(r)}</td><td>${verifiedScore(r,"rating")}</td><td>${r.verification?.status==="verified"&&r.verification.globalRank!=null?"#"+fmt(r.verification.globalRank):"-"}</td><td>${verificationCell(r)}</td>${['easy','medium','hard'].filter(k=>rows.some(x=>rankingValue(x,k)!==null)).map(k=>'<td>'+verifiedScore(r,k)+'</td>').join('')}</tr>`).join('');el('#lb-empty').textContent=filtered.length?'':rows.length?'No matching classmates.':'Import your spreadsheet to get started.'}
  el('#lb-verify').onclick=verifyAll;el('#lb-metric').onchange=e=>{metric=e.target.value;draw()};el('#lb-search').oninput=e=>{query=e.target.value;table()};table();
 }
 async function verifyAll(){
  if(verifying)return;const snapshot=state,ids=[...new Set(snapshot.rows.map(r=>leetcodeId(r.username).toLowerCase()).filter(Boolean))];if(!ids.length)return;
  verifying=true;let completed=0,failed=0;verificationMessage='Checking '+ids.length+' profiles…';redrawCurrent?.();
  try{for(const id of ids){if(state!==snapshot)break;let result;
   try{const response=await fetch('/api/profile?username='+encodeURIComponent(id)+'&refresh=1',{cache:'no-store'});const payload=await response.json();if(!response.ok)throw Error(payload.error||'Profile request failed');result=verifiedProfile(payload.data);if(payload.data.matchedUser.username.toLowerCase()!==id)throw Error('Profile ID mismatch')}
   catch(err){result={status:'error',error:err.message};failed++}
   if(state!==snapshot)break;for(const r of snapshot.rows){if(leetcodeId(r.username).toLowerCase()===id)r.verification=result}
   localStorage.setItem(key,JSON.stringify(snapshot));completed++;verificationMessage='Checked '+completed+' / '+ids.length+' profiles · '+failed+' unavailable';redrawCurrent?.();
   if(completed<ids.length)await new Promise(resolve=>setTimeout(resolve,450));
  }}finally{verifying=false;verificationMessage=state===snapshot?'Checked '+(completed-failed)+' / '+ids.length+' profiles · '+failed+' unavailable':'';redrawCurrent?.()}
 }
 function ingest(text,source=''){const rows=parseLeaderboard(text);const next={rows,source,updated:new Date().toISOString()};localStorage.setItem(key,JSON.stringify(next));state=next;query='';status.className='small accent';status.textContent='Imported '+rows.length+' classmates.';if(status.isConnected)draw();if(!verifying&&rows.some(r=>leetcodeId(r.username)))void verifyAll()}
 function error(err){status.className='small error';status.textContent=err.message}
 el('#lb-link').onsubmit=async e=>{e.preventDefault();const url=el('#lb-url').value;const btn=e.target.querySelector('button');btn.disabled=true;status.textContent='Loading sheet…';try{const response=await fetch('/api/leaderboard-sheet?url='+encodeURIComponent(url));if(!response.ok){if(response.status===404)throw Error('The tracker server needs a restart. Run Open Tracker.cmd -Restart, then retry. CSV upload and pasted cells still work.');const result=await response.json().catch(()=>({}));throw Error(result.error||'Unable to read sheet. Check access permissions, or upload a CSV.')}ingest(await response.text(),url)}catch(err){error(err)}finally{btn.disabled=false}};
 el('#lb-file').onchange=async e=>{try{const file=e.target.files[0];if(file){if(file.size>2000000)throw Error('Choose a file smaller than 2 MB.');ingest(await file.text())}}catch(err){error(err)}};
 el('#lb-paste-button').onclick=()=>{try{ingest(el('#lb-paste').value)}catch(err){error(err)}};draw();
}

return renderLeaderboard;
})();

import {circleSolveDate,earliestCircleSolve,compareCircleSolveDates,makeDashboardBackup,readSubmissionBackup,mergeSubmissions,syncKnownProblems,normalizeHistory,dailyRows,streak,dayKey,countSolvedOnDay,parseSolvedList,solvedThrough,dateWindow,resizeWindow,moveWindow} from './history.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let saved;try{saved=JSON.parse(localStorage.getItem('loop')||'{}')}catch{saved={}}
let rememberedTab='overview';
try {
 const value=localStorage.getItem('loop-active-tab');
 if(['overview','contests','following','practice','daily','leaderboard','accounts'].includes(value))rememberedTab=value;
} catch {}
let username=saved.username||'',following=Array.isArray(saved.following)?saved.following:[],done=Array.isArray(saved.done)?saved.done:[],data=null,tab=rememberedTab,busy=false;
let practiceStates=saved.practiceStates||{},practiceDifficulty='All',practiceView='remaining',practiceNotice='';
let confirmedSolves=saved.confirmedSolves||{};
let otherAccountImporting=false;
let historySync=saved.historySync||{};let histories=saved.histories||{};let circleImports=saved.circleImports||{};let circleHistory=saved.circleHistory||{},circleLevels={},circleNumbers={},circleFilter='All',circleDifficulty='All';
let catalogRequest=null,catalogLoaded=false,catalogError='';
let recentLimit=5, selectedTopic='All topics', recentDifficulty='All';
let dailyLimit=10, solvedDate=dayKey(new Date()), refreshing=false;
const toast=document.createElement('div');toast.className='toast';toast.setAttribute('role','status');toast.hidden=true;document.body.append(toast);let toastTimer;
function showToast(text){toast.textContent=text;toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,6500)}
const refreshNotice=document.createElement('p');refreshNotice.id='refresh-status';refreshNotice.className='small';refreshNotice.setAttribute('role','status');$('header').after(refreshNotice);
function displayDate(value){const key=typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:dayKey(value instanceof Date?value:new Date(value));const [y,m,d]=key.split('-');return `${d}-${m}-${y.slice(-2)}`}
let chartStart=saved.viewState?.chartStart||'',lineStart=saved.viewState?.lineStart||'',chartEnd=saved.viewState?.chartEnd||'',chartRange=saved.viewState?.chartRange||'all',brushDragging=false;
const save=()=>localStorage.setItem('loop',JSON.stringify({username,following,done,histories,historySync,circleHistory,circleImports,confirmedSolves,practiceStates,viewState:{chartStart,lineStart,chartEnd,chartRange}}));
const problems=[
 ['Two Sum','two-sum','Easy','Array',1],['Contains Duplicate','contains-duplicate','Easy','Array',217],['Product of Array Except Self','product-of-array-except-self','Medium','Array',238],['Maximum Subarray','maximum-subarray','Medium','Array',53],['Merge Intervals','merge-intervals','Medium','Array',56],['Insert Interval','insert-interval','Medium','Array',57],
 ['Valid Anagram','valid-anagram','Easy','Hash Table',242],['Group Anagrams','group-anagrams','Medium','Hash Table',49],['Top K Frequent Elements','top-k-frequent-elements','Medium','Hash Table',347],['Longest Consecutive Sequence','longest-consecutive-sequence','Medium','Hash Table',128],
 ['Valid Palindrome','valid-palindrome','Easy','Two Pointers',125],['Move Zeroes','move-zeroes','Easy','Two Pointers',283],['3Sum','3sum','Medium','Two Pointers',15],['Container With Most Water','container-with-most-water','Medium','Two Pointers',11],['Trapping Rain Water','trapping-rain-water','Hard','Two Pointers',42],
 ['Best Time to Buy and Sell Stock','best-time-to-buy-and-sell-stock','Easy','Sliding Window',121],['Longest Substring Without Repeating Characters','longest-substring-without-repeating-characters','Medium','Sliding Window',3],['Permutation in String','permutation-in-string','Medium','Sliding Window',567],['Minimum Window Substring','minimum-window-substring','Hard','Sliding Window',76],
 ['Binary Search','binary-search','Easy','Binary Search',704],['Search Insert Position','search-insert-position','Easy','Binary Search',35],['Search in Rotated Sorted Array','search-in-rotated-sorted-array','Medium','Binary Search',33],['Find Minimum in Rotated Sorted Array','find-minimum-in-rotated-sorted-array','Medium','Binary Search',153],['Koko Eating Bananas','koko-eating-bananas','Medium','Binary Search',875],
 ['Valid Parentheses','valid-parentheses','Easy','Stack',20],['Min Stack','min-stack','Medium','Stack',155],['Daily Temperatures','daily-temperatures','Medium','Stack',739],['Evaluate Reverse Polish Notation','evaluate-reverse-polish-notation','Medium','Stack',150],['Largest Rectangle in Histogram','largest-rectangle-in-histogram','Hard','Stack',84],
 ['Reverse Linked List','reverse-linked-list','Easy','Linked List',206],['Merge Two Sorted Lists','merge-two-sorted-lists','Easy','Linked List',21],['Linked List Cycle','linked-list-cycle','Easy','Linked List',141],['Remove Nth Node From End of List','remove-nth-node-from-end-of-list','Medium','Linked List',19],['Reorder List','reorder-list','Medium','Linked List',143],['LRU Cache','lru-cache','Medium','Linked List',146],
 ['Invert Binary Tree','invert-binary-tree','Easy','Binary Tree',226],['Maximum Depth of Binary Tree','maximum-depth-of-binary-tree','Easy','Binary Tree',104],['Diameter of Binary Tree','diameter-of-binary-tree','Easy','Binary Tree',543],['Binary Tree Level Order Traversal','binary-tree-level-order-traversal','Medium','Binary Tree',102],['Validate Binary Search Tree','validate-binary-search-tree','Medium','Binary Tree',98],['Binary Tree Maximum Path Sum','binary-tree-maximum-path-sum','Hard','Binary Tree',124],
 ['Number of Islands','number-of-islands','Medium','Graph',200],['Clone Graph','clone-graph','Medium','Graph',133],['Course Schedule','course-schedule','Medium','Graph',207],['Rotting Oranges','rotting-oranges','Medium','Graph',994],['Pacific Atlantic Water Flow','pacific-atlantic-water-flow','Medium','Graph',417],
 ['Subsets','subsets','Medium','Backtracking',78],['Permutations','permutations','Medium','Backtracking',46],['Combination Sum','combination-sum','Medium','Backtracking',39],['Word Search','word-search','Medium','Backtracking',79],
 ['Climbing Stairs','climbing-stairs','Easy','Dynamic Programming',70],['Min Cost Climbing Stairs','min-cost-climbing-stairs','Easy','Dynamic Programming',746],['House Robber','house-robber','Medium','Dynamic Programming',198],['Coin Change','coin-change','Medium','Dynamic Programming',322],['Longest Increasing Subsequence','longest-increasing-subsequence','Medium','Dynamic Programming',300],['Longest Common Subsequence','longest-common-subsequence','Medium','Dynamic Programming',1143],
 ['Last Stone Weight','last-stone-weight','Easy','Heap',1046],['Kth Largest Element in an Array','kth-largest-element-in-an-array','Medium','Heap',215],['Task Scheduler','task-scheduler','Medium','Heap',621],['Find Median from Data Stream','find-median-from-data-stream','Hard','Heap',295]
];
const practiceProblems=problems;
const empty=(title,body)=>`<div class="card empty"><strong>${title}</strong>${body}</div>`;
const stat=(label,value,sub)=>`<div class="card"><div class="stat-label">${label}</div><div class="number">${value}</div><span class="small">${sub}</span></div>`;
const link=p=>`<a href="https://leetcode.com/problems/${encodeURIComponent(p.titleSlug)}/" target="_blank" rel="noopener noreferrer">${esc(p.title)} <svg class="external-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/></svg><span class="sr-only"> (opens in a new tab)</span></a>`;
async function profile(name){const r=await fetch('/api/profile?username='+encodeURIComponent(name)+'&refresh=1',{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error||'Unable to load profile');return j;}
async function connect(candidate=tab==='accounts'?$('#username').value.trim():username){if(accountChangeInProgress())return false;if(!candidate){$('#status').textContent='Enter your LeetCode username first.';return}busy=true;$('#status').className='';$('#status').textContent='Syncing with LeetCode…';try{const result=await profile(candidate);if(candidate.toLowerCase()!==username.toLowerCase()){
 const connection=await privateRequest();
 if(connection.connected&&connection.username?.toLowerCase()!==candidate.toLowerCase())await privateRequest('', 'DELETE');
 $('#username').value=candidate;
}data=result.data;username=candidate;updateAccountMenu();save();$('#status').textContent='Synced '+new Date(result.time).toLocaleTimeString();const catalogReady=loadProblemCatalog();if(tab!=='daily'||(!brushDragging&&!document.activeElement?.closest('[data-brush]')))render();catalogReady.then(()=>{if(tab==='overview')renderRecent();else if(tab==='following')renderCircleComparison()});return true;}catch(e){$('#status').className='error';$('#status').textContent=e.message;}finally{busy=false}}
$('#username').value=username;$('#connect').onsubmit=e=>{e.preventDefault();connect()};$('#refresh').onclick=()=>refreshAll();

let accountSigningOut = false;
let accountConnectingPrivately = false;

function updateAccountMenu() {
  $('#account-name').textContent = username || 'Connect account';
  $('#account-avatar').textContent = username ? username.slice(0, 1).toUpperCase() : 'LC';
  $('#account-menu summary').setAttribute('aria-label', username ? 'LeetCode account: ' + username : 'Connect LeetCode account');
  $('#account-identity').textContent = username ? 'LeetCode · ' + username : 'LeetCode account';
  $('#account-switch').textContent = username ? 'Switch account' : 'Connect account';
  $('#account-logout').hidden = !username;
}

function openAccountForm() {
  $('#account-menu').open = false;
  document.querySelector('nav [data-tab="accounts"]').click();
  $('#username').value = username;
  $('#username').focus();
  $('#username').select();
}

function accountChangeInProgress() {
  return busy || otherAccountImporting || importingHistory || historySyncing || accountSigningOut || accountConnectingPrivately;
}

async function signOutAccount() {
  if (!username) return;
  if (accountChangeInProgress()) {
    showToast('An account update is in progress. Try again when it finishes.');
    return;
  }
  accountSigningOut = true;
  const button = $('#account-logout');
  button.disabled = true;
  try {
    await privateRequest('', 'DELETE');
    username = '';
    data = null;
    $('#username').value = '';
    $('#status').textContent = 'Enter a LeetCode username to connect.';
    $('#status').className = '';
    refreshNotice.textContent = '';
    updateAccountMenu();
    save();
    openAccountForm();
    showToast('Logged out of Loop. Your saved progress is kept.');
  } catch (error) {
    showToast('Could not finish logging out: ' + error.message);
  } finally {
    accountSigningOut = false;
    button.disabled = false;
  }
}

$('#account-switch').onclick = openAccountForm;
$('#account-logout').onclick = signOutAccount;
document.addEventListener('pointerdown', event => {
  const menu = $('#account-menu');
  if (menu.open && !menu.contains(event.target)) menu.open = false;
});
$('#account-menu').addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !$('#account-menu').open) return;
  $('#account-menu').open = false;
  $('#account-menu summary').focus();
});

function updateNavigation() {
  for (const button of document.querySelectorAll('nav button')) {
    const selected = button.dataset.tab === tab;
    button.classList.toggle('active', selected);
    if (selected) {
      button.setAttribute('aria-current', 'page');
      $('#breadcrumb').textContent = button.dataset.label;
    } else {
      button.removeAttribute('aria-current');
    }
  }
}
for (const button of document.querySelectorAll('nav button')) {
  button.onclick = () => {
    const changed = tab !== button.dataset.tab;
    tab = button.dataset.tab;
    try { localStorage.setItem('loop-active-tab', tab); } catch {}
    updateNavigation();
    render();
    if (changed && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const content = $('#content');
      content.getAnimations().forEach(animation => animation.cancel());
      content.animate([{opacity: .88, transform: 'translateY(2px)'}, {opacity: 1, transform: 'none'}], {
        duration: 150, easing: 'ease-out'
      });
    }
  };
}
updateNavigation();
const inFocusLayout = () => document.documentElement.dataset.layout === 'focus';
const sessionSizes = [3, 5, 10];
let sessionSize = 5;
try {
  const storedSize = Number(localStorage.getItem('loop-session-size'));
  if (sessionSizes.includes(storedSize)) sessionSize = storedSize;
} catch {}
let dayListView = 'all';

function organizeSyncDetails() {
  const drawer = $('#sync-details');
  const notices = [refreshNotice, $('.cloud-notice')].filter(Boolean);
  drawer.hidden = !inFocusLayout();
  if (inFocusLayout()) drawer.querySelector('.sync-panel').append(...notices);
  else {
    drawer.open = false;
    $('header').after(...notices);
  }
}
organizeSyncDetails();
const cloudNotice = $('.cloud-notice');
if (cloudNotice) new MutationObserver(() => {
  if (inFocusLayout() && cloudNotice.querySelector('button')) $('#sync-details').open = true;
}).observe(cloudNotice, {childList:true});
document.addEventListener('loop-layout-change', () => {
  organizeSyncDetails();
  if (['overview', 'practice', 'daily', 'contests'].includes(tab)) render();
});
function recent(items,showBadge=true){return items.length?items.map(p=>`<div class="list-row"><div>${link(p)}<div class="small">${displayDate(new Date(Number(p.timestamp)*1000))+' '+new Date(Number(p.timestamp)*1000).toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})}</div></div>${showBadge?'<span class="pill">Accepted</span>':difficultyBadge(p.titleSlug)}</div>`).join(''):'<p class="muted">No public recent accepted submissions available.</p>'}
function chart(history){if(!history.length)return '<p class="empty">No attended contests yet.</p>';const values=history.map(h=>h.rating),min=Math.min(...values)-50,max=Math.max(...values)+50;const x=i=>history.length===1?350:55+i*590/(history.length-1),y=v=>170-(v-min)*140/(max-min);return `<svg class="contest-chart" viewBox="0 0 700 235" role="img" aria-label="Contest rating history with dates. Hover or focus each point for contest details."><path d="M 55 170 H 645 M 55 100 H 645 M 55 30 H 645" stroke="#303944" fill="none"/><polyline points="${history.map((h,i)=>`${x(i)},${y(h.rating)}`).join(' ')}" stroke="#c4ee97" stroke-width="3" fill="none"/>${history.map((h,i)=>{const date=displayDate(new Date(h.contest.startTime*1000)),label=`${h.contest.title} · ${date} · Rating ${Math.round(h.rating)} · Rank #${h.ranking}`;return `<g tabindex="0" class="contest-point" aria-label="${esc(label)}"><title>${esc(label)}</title><rect x="${x(i)-9}" y="20" width="18" height="160" fill="transparent"/><circle cx="${x(i)}" cy="${y(h.rating)}" r="5" fill="#c4ee97"/><text x="${x(i)}" y="${y(h.rating)-12}" text-anchor="middle" fill="#c4ee97" font-size="12">${Math.round(h.rating)}</text><text x="${x(i)}" y="200" text-anchor="middle" fill="#9ba5b3" font-size="11" transform="rotate(-20 ${x(i)} 200)">${date}</text></g>`}).join('')}</svg><p class="small">Hover over a point or its column for the rating, date, contest name, and rank.</p>`}

let overviewOwner = '', overviewQuery = '', overviewDay = '';

function overviewRecords() {
  const rows = records(), today = dayKey(new Date()), dates = new Map();
  if (!Array.isArray(rows)) return [];
  return rows.filter(row => {
    if (typeof row?.titleSlug !== 'string' || !row.titleSlug.trim() || typeof row.date !== 'string') return false;
    if (!dates.has(row.date)) {
      const date = new Date(row.date+'T00:00:00Z');
      dates.set(row.date, /^\d{4}-\d{2}-\d{2}$/.test(row.date) && row.date <= today &&
        Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === row.date);
    }
    return dates.get(row.date);
  });
}

function submissionActivity(profileData, history) {
  const calendarCounts = new Map(), savedCounts = new Map(), recentCounts = new Map();
  function add(counts, day, amount) {
    counts.set(day, (counts.get(day) || 0) + amount);
  }
  let calendar;
  try { calendar = JSON.parse(profileData.matchedUser.submissionCalendar || '{}'); } catch { calendar = {}; }
  for (const [stamp, count] of Object.entries(calendar || {})) {
    const date = new Date(Number(stamp) * 1000);
    if (Number.isFinite(date.getTime()) && Number.isFinite(Number(count)) && Number(count) > 0) add(calendarCounts, dayKey(date), Number(count));
  }
  for (const row of history) add(savedCounts, row.date, 1);
  for (const solve of Array.isArray(profileData.recentAcSubmissionList) ? profileData.recentAcSubmissionList : []) {
    const date = new Date(Number(solve?.timestamp) * 1000);
    if (Number.isFinite(date.getTime())) add(recentCounts, dayKey(date), 1);
  }
  // The sources can describe the same submissions. Keep the largest observed count for each day.
  for (const source of [savedCounts, recentCounts]) {
    for (const [date, count] of source) calendarCounts.set(date, Math.max(count, calendarCounts.get(date) || 0));
  }
  return calendarCounts;
}

function overviewSolvedToday(history, today) {
  const count = countSolvedOnDay(history, data?.recentAcSubmissionList || [], today);
  const goal = 10, progress = Math.min(count, goal);
  return `<section class="card overview-solved-today" aria-labelledby="solved-today-heading">
    <div class="daily-goal-heading"><h2 id="solved-today-heading">Daily goal <span>Problems solved today</span></h2>
    <strong>${count.toLocaleString()}<span>/${goal}</span></strong></div>
    <div class="daily-goal-track" role="progressbar" aria-label="Daily solved goal" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${progress}" aria-valuetext="${count} of ${goal} problems solved today${count>=goal?'; goal reached':''}"><div class="daily-goal-fill" style="width:${progress/goal*100}%"></div></div>
  </section>`;
}

function overviewWeek(activity, today) {
  const dates = [], date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - 6);
  for (let i = 0; i < 7; i++, date.setUTCDate(date.getUTCDate() + 1)) {
    const day = date.toISOString().slice(0, 10);
    dates.push({day, label:date.toLocaleDateString('en', {weekday:'short', timeZone:'UTC'}), count:activity.get(day) || 0});
  }
  const sum = dates.reduce((total, day) => total + day.count, 0), max = Math.max(1, ...dates.map(day => day.count));
  return `<section class="overview-week card" aria-labelledby="week-heading">
    <div class="week-summary"><h2 id="week-heading">Last 7 days</h2><span class="small">${sum.toLocaleString()} recorded ${sum === 1 ? 'submission' : 'submissions'} · IST</span></div>
    <div class="week-chart">${dates.map(({day, label, count}) => `<div class="week-day" title="${day} · ${count} recorded submissions"><b>${count}</b><div class="week-track" aria-hidden="true"><i style="height:${100*count/max}%"></i></div><time datetime="${day}">${label}</time></div>`).join('')}</div>
    <div class="overview-actions"><button type="button" class="overview-action" data-open-overview-tab="daily">View spreadsheet</button></div>
  </section>`;
}

function mountOverviewCalendar(activity, today) {
  const monthSelect = $('#overview-month'), calendar = $('#overview-days'), detail = $('#overview-day-info');
  const months = [...new Set([today.slice(0,7), ...[...activity.keys()].filter(key => key <= today).map(key => key.slice(0,7))])].sort().reverse();
  const labelDate = (date, options) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', {...options, timeZone:'UTC'});
  if (!months.includes(overviewDay.slice(0,7))) overviewDay = today;
  monthSelect.innerHTML = months.map(month => `<option value="${month}">${labelDate(month+'-01', {month:'long',year:'numeric'})}</option>`).join('');
  monthSelect.value = overviewDay.slice(0,7);
  function selectDay(key) {
    overviewDay = key;
    calendar.querySelectorAll('button').forEach(button => {
      const selected = button.value === key;
      button.setAttribute('aria-pressed', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    const count = activity.get(key) || 0;
    detail.textContent = `${labelDate(key, {day:'numeric',month:'long',year:'numeric'})} · ${count.toLocaleString()} recorded ${count === 1 ? 'submission' : 'submissions'}`;
  }
  function drawMonth() {
    const month = monthSelect.value, first = new Date(month+'-01T00:00:00Z');
    const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth()+1, 0)).getUTCDate();
    const offset = (first.getUTCDay()+6)%7+1;
    let cells = ['Mo','Tu','We','Th','Fr','Sa','Su'].map(d => `<span class="calendar-weekday" aria-hidden="true">${d}</span>`).join('');
    let lastActive = '';
    for (let day = 1; day <= days; day++) {
      const key = `${month}-${String(day).padStart(2,'0')}`, count = activity.get(key) || 0;
      if (count > 0 && key <= today) lastActive = key;
      const level = count > 5 ? 3 : count > 2 ? 2 : count > 0 ? 1 : 0;
      cells += `<button type="button" class="calendar-day" value="${key}" aria-label="${labelDate(key,{day:'numeric',month:'long',year:'numeric'})}, ${count} recorded submissions" data-level="${level}"${day === 1 ? ` style="grid-column-start:${offset}"` : ''}${key > today ? ' disabled' : ''}>${day}</button>`;
    }
    calendar.innerHTML = cells;
    const defaultDay = month === today.slice(0,7) ? today : lastActive || month+'-01';
    selectDay(overviewDay.startsWith(month+'-') ? overviewDay : defaultDay);
  }
  monthSelect.onchange = drawMonth;
  calendar.onclick = event => {
    const cell = event.target.closest('button');
    if (cell && !cell.disabled) selectDay(cell.value);
  };
  calendar.onkeydown = event => {
    const step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];
    if (!step || !event.target.matches('button')) return;
    event.preventDefault();
    const cells = [...calendar.querySelectorAll('button:enabled')];
    const target = cells[Math.min(cells.length-1, Math.max(0, cells.indexOf(event.target)+step))];
    if (target) { selectDay(target.value); target.focus(); }
  };
  drawMonth();
}

function renderStudioOverview(content) {
  const user = data?.matchedUser, owner = username.toLowerCase();
  if (overviewOwner !== owner) {
    overviewOwner = owner;
    overviewQuery = '';
    overviewDay = '';
    recentLimit=5;
  }
  $('#title').textContent = 'Overview';
  $('#connect').hidden = true;
  if (!user) {
    const history = overviewRecords();
    content.innerHTML = `${history.length ? overviewSolvedToday(history, dayKey(new Date())) : ''}<section class="overview-welcome card">
      <h2>${username ? 'Your profile overview' : 'Connect your LeetCode profile'}</h2>
      <p>${username ? `Refresh to load the latest activity for ${esc(username)}, or manage your connection in Accounts.` : 'See your solved problems, submission calendar, and contest rating together.'}</p>
      <div class="overview-actions"><button type="button" class="primary" data-open-overview-tab="accounts">${username ? 'Open accounts' : 'Connect profile'}</button><button type="button" data-open-overview-tab="practice">Browse practice plan</button></div>
    </section>`;
  } else {
    const focused = document.activeElement?.id, searchFocused = focused === 'overview-query';
    const searchSelection = searchFocused ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : [];
    const history = overviewRecords(), today = dayKey(new Date()), activity = submissionActivity(data, history), levels = ['Easy','Medium','Hard'];
    const counts = Array.isArray(user.submitStatsGlobal?.acSubmissionNum) ? user.submitStatsGlobal.acSubmissionNum : [], count = difficulty => Number(counts.find(row => row?.difficulty === difficulty)?.count) || 0;
    const total = count('All'), ranking = Number(user.profile?.ranking) || 0, contest = data.userContestRanking, solveStreak = getStreak(history);
    content.innerHTML = `<div class="overview-dashboard">${overviewSolvedToday(history, today)}<div class="overview-lead">
      <section class="overview-score card" aria-labelledby="solved-heading">
        <div class="overview-score-head"><span class="overview-account">${esc(user.username || username)}</span><div class="overview-total">${total.toLocaleString()}</div><h2 id="solved-heading" class="overview-figcaption">Problems solved</h2></div>
        <div class="overview-mix" aria-hidden="true">${levels.map(level => `<i class="mix-${level.toLowerCase()}" style="width:${total ? 100*count(level)/total : 0}%"></i>`).join('')}</div>
        <div class="overview-mix-legend">${levels.map(level => `<span><i class="mix-${level.toLowerCase()}" aria-hidden="true"></i>${level} <b>${count(level).toLocaleString()}</b></span>`).join('')}</div>
        <div class="overview-actions"><button type="button" class="overview-action" data-open-overview-tab="practice">Open practice plan</button></div>
      </section>${overviewWeek(activity,today)}</div>
      <div class="overview-metrics stats">${stat('Current solve streak',solveStreak.current === null ? '—' : solveStreak.current+' '+(solveStreak.current === 1 ? 'day' : 'days'),solveStreak.current === null ? 'Sync your history in Accounts' : 'From saved accepted solves')}${stat('Contest rating',contest ? Math.round(contest.rating).toLocaleString() : '—',contest ? `${Number(contest.attendedContestsCount)} ${Number(contest.attendedContestsCount) === 1 ? 'contest' : 'contests'} attended` : 'No rated contests yet')}${stat('Global problem rank',ranking ? '#'+ranking.toLocaleString() : '—','LeetCode profile ranking')}</div>
      <div class="overview-details"><section class="card overview-activity" aria-labelledby="activity-heading"><div class="overview-calendar-head"><h2 id="activity-heading">Activity calendar</h2><select id="overview-month" aria-label="Activity month"></select></div>
        <div class="overview-calendar" id="overview-days" role="group" aria-label="Recorded submissions by day, India Standard Time"></div>
        <p id="overview-day-info" class="small" aria-live="polite"></p>
        <div class="calendar-key" aria-label="Recorded submissions per day"><span>Submissions</span><span><i data-level="0"></i>0</span><span><i data-level="1"></i>1–2</span><span><i data-level="2"></i>3–5</span><span><i data-level="3"></i>6+</span></div></section>
      <section class="card overview-recent" aria-labelledby="recent-heading"><h2 id="recent-heading">Recently solved</h2>
        <div class="recent-filter"><label class="sr-only" for="overview-query">Search solved problems</label><input type="search" id="overview-query" placeholder="Search problems" value="${esc(overviewQuery)}"><label class="sr-only" for="recent-difficulty">Difficulty</label><select id="recent-difficulty"><option value="All">All difficulties</option>${levels.map(level => `<option>${level}</option>`).join('')}</select></div><div id="recent-list" tabindex="0" role="region" aria-label="Recently solved problems, scroll to see more"></div></section></div></div>`;
    mountOverviewCalendar(activity,today);
    renderStudioRecent($('#recent-list'),history);
    if (searchFocused) {
      const search = $('#overview-query');
      search.focus({preventScroll:true});
      search.setSelectionRange(...searchSelection);
    } else if (focused === 'overview-month' || focused === 'recent-difficulty') {
      document.getElementById(focused)?.focus({preventScroll:true});
    }
  }
  content.querySelectorAll('[data-open-overview-tab]').forEach(button => {
    button.onclick = () => {
      $(`nav [data-tab="${button.dataset.openOverviewTab}"]`).click();
      const destination = button.dataset.openOverviewTab === 'accounts' ? $('#username') : $('#title');
      if (destination.tagName === 'H1') destination.tabIndex = -1;
      destination.focus();
    };
  });
}

function renderStudioRecent(target, history = overviewRecords()) {
  const search = $('#overview-query'), filter = $('#recent-difficulty'), bySlug = new Map();
  function add(item) {
    if (typeof item?.titleSlug !== 'string' || !item.titleSlug.trim() || !Number.isFinite(new Date(Number(item.timestamp)*1000).getTime())) return;
    const previous = bySlug.get(item.titleSlug);
    if (!previous || Number(item.timestamp) > Number(previous.timestamp)) bySlug.set(item.titleSlug,{...item,title:item.title || item.titleSlug});
  }
  for (const item of Array.isArray(data?.recentAcSubmissionList) ? data.recentAcSubmissionList : []) add(item);
  for (const row of history) {
    if (row.accepted) add({titleSlug:row.titleSlug,title:row.titleSlug.split('-').map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(' '),date:row.date,difficulty:row.difficulty,timestamp:Date.parse(row.date+'T00:00:00+05:30')/1000});
  }
  const savedLevels = new Map(history.map(row => [row.titleSlug,row.difficulty]));
  const items = [...bySlug.values()].sort((a,b)=>Number(b.timestamp)-Number(a.timestamp)).map(item => ({
    ...item, level:circleLevels[item.titleSlug] || savedLevels.get(item.titleSlug) || problems.find(p=>p[1]===item.titleSlug)?.[2],
    keywords:(item.title+' '+item.titleSlug+' '+item.titleSlug.replace(/-/g,' ')).toLowerCase()
  }));
  filter.value = recentDifficulty;
  function draw() {
    const query = overviewQuery.toLowerCase().trim(), filtered = items.filter(item =>
      (!query || item.keywords.includes(query)) && (recentDifficulty === 'All' || item.level === recentDifficulty)
    );
    const rows = filtered.map(item => {
      const timestamp = new Date(Number(item.timestamp)*1000);
      const date = item.date ? displayDate(item.date) : displayDate(timestamp)+' · '+timestamp.toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'});
      const known = ['Easy','Medium','Hard'].includes(item.level);
      const badge = known ? `<span class="difficulty difficulty-${item.level.toLowerCase()}">${item.level}</span>` : '<span class="small">Difficulty unavailable</span>';
      return `<div class="list-row"><div>${link(item)}<div class="small">${date}</div></div>${badge}</div>`;
    });
    target.scrollTop = 0;
    target.innerHTML = rows.join('') || `<p class="muted" role="status">${items.length ? 'No problems match those filters.' : 'Sync your history in Accounts to see your solved problems.'}</p>`;
    if (rows.length) target.insertAdjacentHTML('beforeend', `<p class="small" role="status">${rows.length} of ${filtered.length} ${filtered.length === 1 ? 'problem' : 'problems'} · Times in IST</p>`);
    if (catalogError) {
      target.insertAdjacentHTML('afterbegin','<p class="small" role="status">Some difficulties are unavailable. <button type="button" id="retry-difficulties">Retry</button></p>');
      $('#retry-difficulties').onclick = async () => {
        $('#retry-difficulties').disabled = true;
        await loadProblemCatalog();
        if (tab === 'overview') renderRecent();
      };
    }
  }
  search.oninput = () => { overviewQuery = search.value; recentLimit=5; draw(); };
  filter.onchange = () => { recentDifficulty = filter.value; recentLimit=5; draw(); };
  draw();
}

function render(){updateAccountMenu();const content=$('#content');$('#connect').hidden=tab!=='accounts';$('#title').textContent={accounts:'Your accounts',daily:'Daily solved problems',overview:'Your coding journey',contests:'Contests',following:'Following',practice:'Practice plan',leaderboard:'Leaderboard'}[tab];if(tab==='leaderboard'){renderLeaderboard(content);return}if(tab==='accounts'){renderAccounts();return}if(tab==='daily'){renderDaily();return}if(tab==='following'){renderFollowing();return}if(tab==='practice'){renderPractice();return}if(tab==='overview'&&document.documentElement.dataset.layout!=='classic'){renderStudioOverview(content);return}if(!data){const history=tab==='overview' ? overviewRecords() : [];content.innerHTML=(history.length ? overviewSolvedToday(history, dayKey(new Date())) : '')+empty('Your next chapter starts here','Connect your LeetCode username in Accounts to see solved counts, activity, and contest performance. No password needed.');return}const user=data.matchedUser,counts=user.submitStatsGlobal.acSubmissionNum,r=data.userContestRanking,history=(data.userContestRankingHistory||[]).filter(h=>h.attended),count=d=>counts.find(c=>c.difficulty===d)?.count||0;let calendar={};try{calendar=JSON.parse(user.submissionCalendar||'{}')}catch{}const active=Object.keys(calendar).filter(k=>calendar[k]>0).length;
content.innerHTML=`${tab==='overview' ? overviewSolvedToday(overviewRecords(), dayKey(new Date())) : ''}<div class="stats">${stat('Problems solved',count('All'),'Across all difficulties')}${stat('Contest rating',r?Math.round(r.rating):'—',r?`${r.attendedContestsCount} contests attended`:'No rated contests yet')}${stat('Global problem rank',user.profile.ranking?'#'+user.profile.ranking.toLocaleString():'—',esc(user.username))}${stat('Solve streak',getStreak().current===null?'—':getStreak().current+' days',getStreak().label)}</div>`;
if(tab==='contests'){content.innerHTML=`<div class="stats contest-stats">${stat('Contest rating',r?Math.round(r.rating):'—',r?`${r.attendedContestsCount} contests attended`:'No rated contests yet')}${r?`<div class="card standing-card"><span class="stat-label">Top</span><div class="number">${r.topPercentage.toFixed(1)}%</div><div class="standing-track"><i style="left:${Math.max(0,Math.min(100,100-r.topPercentage))}%"></i></div><p class="small">Contest percentile standing · Rank #${r.globalRanking.toLocaleString()}</p></div>`:''}</div>`;content.innerHTML+=`<div class="card"><h2>Rating over time</h2><p class="small">${r?`Contest rank #${r.globalRanking.toLocaleString()} · Top ${r.topPercentage.toFixed(1)}%`:'Enter your first contest to get started.'}</p>${chart(history)}${history.slice().reverse().map(h=>`<div class="list-row"><div>${esc(h.contest.title)}<div class="small">${displayDate(new Date(h.contest.startTime*1000))}</div></div><span>Rank #${h.ranking} &nbsp; <b class="accent">${Math.round(h.rating)}</b></span></div>`).join('')}</div>`;return}
const activity=new Map();for(const [timestamp,n] of Object.entries(calendar)){if(n>0){const date=dayKey(new Date(Number(timestamp)*1000));activity.set(date,(activity.get(date)||0)+n)}}const imported=new Map();for(const r of records())imported.set(r.date,(imported.get(r.date)||0)+1);for(const [date,n] of imported)activity.set(date,Math.max(n,activity.get(date)||0));const first=[...activity.keys()].sort()[0],last=dayKey(new Date());const cells=[];if(first){for(let d=new Date(first+'T00:00:00Z');d.toISOString().slice(0,10)<=last;d.setUTCDate(d.getUTCDate()+1)){const date=d.toISOString().slice(0,10),n=activity.get(date)||0;cells.push(`<div class="day" title="${displayDate(date)}: ${n} recorded submissions" style="${n?'background:'+(n>5?'#c4ee97':n>2?'#7dba67':'#426840'):''}"></div>`)}}const days=cells.join('');

content.innerHTML+=`<div class="grid"><div class="card"><h2>Submission activity</h2><span class="small">Submission activity · ${first?displayDate(first)+' to '+displayDate(last)+' · IST':'No recorded activity'}</span><div class="heatmap">${days}</div><span class="small">Less ▪ ▪ <span class="accent">▪ ▪</span> More · Recorded submissions, not unique solves</span></div><div class="card"><h2>A balanced practice</h2>${['Easy','Medium','Hard'].map((d,i)=>`<div class="list-row"><span>${d}</span><b>${count(d)} <span class="small">(${count('All')?(100*count(d)/count('All')).toFixed(1):'0.0'}%)</span></b></div><div class="bar"><div style="width:${count('All')?100*count(d)/count('All'):0}%;background:${['#bce98c','#eac578','#b899e9'][i]}"></div></div>`).join('')}</div><div class="card wide"><h2>Recently solved</h2><span class="small">Public recent solves + synced history</span><div class="recent-filter"><label for="recent-difficulty">Difficulty</label><select id="recent-difficulty"><option>All</option><option>Easy</option><option>Medium</option><option>Hard</option></select></div><div id="recent-list"></div></div></div>`;renderRecent();
}
let practiceQuery = '';

function practiceTopicStates() {
 const groups = $('#practice-results')?.querySelectorAll('details[data-practice-topic]') || [];
 return new Map(Array.from(groups, group => [group.dataset.practiceTopic, group.open]));
}

function renderPractice({preserveTopics = true} = {}) {
 const previousTopics = preserveTopics ? practiceTopicStates() : new Map();
 const size = inFocusLayout() ? sessionSize : 5;
 const sizePicker = inFocusLayout() ? `<label>Session size <select id="session-size">${sessionSizes.map(n => `<option value="${n}" ${n === size ? 'selected' : ''}>${n} problems</option>`).join('')}</select></label>` : '';
 const owner = username.toLowerCase();
 const cycle = practiceStates[owner] || {};
 const manual = cycle.completed || [...new Set([...done, ...(confirmedSolves[owner] || [])])];
 const bookmarks = new Set(Array.isArray(cycle.bookmarks) ? cycle.bookmarks : []);
 const plan = planState({records: records(), recent: data?.recentAcSubmissionList || [], manual,
   revision: !!cycle.revision, tags: Object.values(data?.matchedUser?.tagProblemCounts || {}).flat()});
 const levels = ['All', 'Easy', 'Medium', 'Hard'];
 const titles = {remaining: 'Browse your plan', all: 'All problems', manual: 'Completed in this plan', bookmarked: 'Bookmarked problems'};
 const card = ([title, slug, difficulty, topic, number]) => {
   const marked = plan.marked.has(slug);
   const verified = plan.verified.has(slug);
   const action = marked ? 'Undo practice mark' : cycle.revision ? 'Mark reviewed' : 'Mark solved';
   return `<div class="list-row practice-row"><div>${link({title: `${number}. ${title}`, titleSlug: slug})}<div class="small">${esc(topic)}${verified ? ' · Verified in LeetCode history' : ''}</div></div>
     <span class="difficulty difficulty-${difficulty.toLowerCase()}">${difficulty}</span>
     <div class="practice-actions"><button type="button" class="practice-bookmark" data-bookmark="${slug}" aria-label="Bookmark ${esc(title)}" aria-pressed="${bookmarks.has(slug)}" title="Bookmark">
       <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M6 4h12v16l-6-4-6 4z"/></svg></button>
       ${marked || cycle.revision || !verified ? `<button type="button" data-practice-slug="${slug}" data-practice-action="${marked ? 'undo' : 'done'}">${action}</button>` : ''}</div></div>`;
 };

 $('#content').innerHTML = `<div class="stats">
   ${stat('Ready to practice', plan.remaining.length, 'In your curated plan')}
   ${stat('Verified solved', problems.filter(p => plan.verified.has(p[1])).length, 'From saved history and recent solves')}
   ${stat('Completed in this plan', manual.length, cycle.revision ? 'Current revision round' : 'Saved practice marks')}
   ${stat('Next session', '<span id="practice-session-count">0</span>', 'Questions matching your filters')}
 </div><div class="card"><h2>Your practice plan</h2>
 <p class="muted">${problems.length} curated problems across ${plan.topics.length} topics. ${cycle.revision ? 'Revision mode includes previously solved questions.' : 'The remaining list skips previously solved questions.'}</p>
 <div class="practice-filters">
   <label>Search <input type="search" id="practice-query" placeholder="Problem name" autocomplete="off"></label>
   <label>Topic <select id="practice-topic">${['All topics', ...plan.topics].map(topic => `<option>${esc(topic)}</option>`).join('')}</select></label>
   <label>Difficulty <select id="practice-difficulty">${levels.map(level => `<option>${level}</option>`).join('')}</select></label>
   <label>Show <select id="practice-view"><option value="remaining">Remaining problems</option><option value="all">All problems</option><option value="manual">Completed in this plan</option><option value="bookmarked">Bookmarked problems</option></select></label>
   ${sizePicker}
   <button id="practice-clear" type="button" hidden>Clear filters</button>
 </div>
 <p id="practice-status" class="small" role="status">${esc(practiceNotice)}</p>
 <div id="practice-results"></div>
 <div class="practice-reset"><button id="reset" type="button">Restart practice plan</button><p class="small">Starts a fresh round with all ${problems.length} questions. Your LeetCode history and bookmarks are kept.</p></div></div>`;

 const queryInput = $('#practice-query'), topic = $('#practice-topic'), difficulty = $('#practice-difficulty');
 const view = $('#practice-view'), clear = $('#practice-clear'), results = $('#practice-results');
 const picker = $('#session-size');
 queryInput.value = practiceQuery;
 topic.value = selectedTopic;
 difficulty.value = practiceDifficulty;
 view.value = practiceView;

 function draw(openTopics = new Map()) {
   const query = practiceQuery.trim().toLowerCase().replace(/[-\s]+/g, ' ');
   const candidates = practiceView === 'remaining' ? plan.remaining : problems;
   const shown = candidates.filter(([title, slug, level, group]) =>
     (selectedTopic === 'All topics' || group === selectedTopic) &&
     (practiceDifficulty === 'All' || level === practiceDifficulty) &&
     (practiceView !== 'manual' || plan.marked.has(slug)) &&
     (practiceView !== 'bookmarked' || bookmarks.has(slug)) &&
     (title.toLowerCase().includes(query) || slug.replace(/-/g, ' ').includes(query))
   );
   const next = practiceView === 'remaining' ? shown.slice().sort((a, b) =>
     plan.topics.indexOf(a[3]) - plan.topics.indexOf(b[3]) || levels.indexOf(a[2]) - levels.indexOf(b[2])
   ).slice(0, picker ? sessionSize : size) : [];
   $('#practice-session-count').textContent = next.length;
   clear.hidden = !practiceQuery && selectedTopic === 'All topics' && practiceDifficulty === 'All' && practiceView === 'remaining';
   const expanded = Boolean(query) || selectedTopic !== 'All topics' || practiceView === 'bookmarked';
   const groups = plan.topics.map(group => {
     const rows = shown.filter(p => p[3] === group);
     const open = openTopics.get(group) ?? expanded;
     return rows.length ? `<details class="topic-group" data-practice-topic="${esc(group)}" ${open ? 'open' : ''}><summary>${esc(group)} · ${rows.length} problems</summary>${rows.map(card).join('')}</details>` : '';
   }).join('');
   const emptyMessage = practiceView === 'bookmarked' && !bookmarks.size
     ? 'Use the bookmark icon next to a problem to save it here.'
     : 'No problems match these filters.';
   results.innerHTML = `${next.length ? `<section class="practice-next"><h2>Next session</h2>${next.map(card).join('')}</section>` : ''}
     <h2>${titles[practiceView] || titles.remaining} <span class="small" role="status">${shown.length} matching problems</span></h2>
     ${groups || `<p class="muted">${emptyMessage}</p>`}`;
 }

 queryInput.oninput = () => { practiceQuery = queryInput.value; draw(); };
 const applyFilters = () => {
   selectedTopic = topic.value;
   practiceDifficulty = difficulty.value;
   practiceView = view.value;
   save();
   draw();
 };
 topic.onchange = difficulty.onchange = view.onchange = applyFilters;
 clear.onclick = () => {
   queryInput.value = practiceQuery = '';
   topic.value = 'All topics';
   difficulty.value = 'All';
   view.value = 'remaining';
   applyFilters();
   queryInput.focus();
 };
 if (picker) picker.onchange = () => {
   sessionSize = Number(picker.value);
   try { localStorage.setItem('loop-session-size', String(sessionSize)); } catch {}
   draw();
 };

 results.onclick = event => {
   const button = event.target.closest('button');
   if (button?.dataset.practiceSlug) {
     const {practiceAction, practiceSlug} = button.dataset;
     const group = button.closest('details[data-practice-topic]')?.dataset.practiceTopic;
     updatePractice(practiceAction, practiceSlug);
     const section = group ? $(`#practice-results [data-practice-topic="${CSS.escape(group)}"]`) : $('#practice-results .practice-next');
     const nextControl = section?.querySelector(`[data-practice-slug="${practiceSlug}"]`) ||
       section?.querySelector('[data-practice-slug]') || section?.querySelector('summary') || $('#practice-query');
     nextControl.focus({preventScroll: true});
     return;
   }
   const slug = button?.dataset.bookmark;
   if (!slug) return;
   if (!username) {
     showToast('Connect your username in Accounts to save bookmarks.');
     return;
   }
   const previous = practiceStates[owner];
   const adding = !bookmarks.has(slug);
   if (adding) bookmarks.add(slug);
   else bookmarks.delete(slug);
   practiceStates[owner] = {...previous, completed: manual, bookmarks: [...bookmarks]};
   try {
     save();
   } catch {
     if (previous) practiceStates[owner] = previous;
     else delete practiceStates[owner];
     if (adding) bookmarks.delete(slug);
     else bookmarks.add(slug);
     showToast('Could not save this bookmark change.');
     return;
   }
   if (practiceView === 'bookmarked') {
     draw(practiceTopicStates());
     (results.querySelector('[data-bookmark]') || view).focus({preventScroll: true});
   } else {
     for (const control of results.querySelectorAll(`[data-bookmark="${slug}"]`)) {
       control.setAttribute('aria-pressed', String(adding));
     }
   }
   showToast(adding ? 'Problem bookmarked.' : 'Bookmark removed.');
 };
 $('#reset').onclick = () => { practiceQuery = ''; updatePractice('reset'); };
 draw(previousTopics);
}
function updatePractice(action,slug){
 if(!username){practiceNotice='Connect your username in Accounts first.';renderPractice();return}
 const key=username.toLowerCase(),old=practiceStates[key],cycle=old||{completed:[...new Set([...done,...(confirmedSolves[key]||[])])],revision:false};
 const marks=new Set(cycle.completed||[]);
 if(action==='reset')marks.clear();else if(action==='undo')marks.delete(slug);else marks.add(slug);
 practiceStates[key]={...cycle,completed:[...marks],revision:action==='reset'||!!cycle.revision,updatedAt:Date.now()};
 if(action==='reset'){selectedTopic='All topics';practiceDifficulty='All';practiceView='remaining'}
 try{save();practiceNotice=action==='reset'?'Practice restarted: all 60 questions are available again. Your actual solve history is unchanged.':action==='undo'?'Practice mark removed.':'Practice progress saved.'}
 catch(e){practiceStates[key]=old;practiceNotice='Could not save this change: '+e.message}
 renderPractice({preserveTopics: action !== 'reset'});showToast(practiceNotice);
}

function renderRecent(){const target=$('#recent-list');if(!target)return;if($('#overview-query')){renderStudioRecent(target);return}const unique=new Map();const items=[...(data?.recentAcSubmissionList||[]),...records().filter(r=>r.accepted).map(r=>({titleSlug:r.titleSlug,title:r.titleSlug.split('-').map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(' '),timestamp:Date.parse(r.date+'T00:00:00+05:30')/1000}))].sort((a,b)=>Number(b.timestamp)-Number(a.timestamp));for(const item of items)if(!unique.has(item.titleSlug))unique.set(item.titleSlug,item);const filter=$('#recent-difficulty');if(filter){filter.value=recentDifficulty;filter.onchange=()=>{recentDifficulty=filter.value;recentLimit=5;renderRecent()}}const all=[...unique.values()].filter(p=>recentDifficulty==='All'||problemDifficulty(p.titleSlug)===recentDifficulty);target.innerHTML=recent(all.slice(0,recentLimit),false)+`<p class="small">Showing ${Math.min(recentLimit,all.length)} of ${all.length} available solved problems.</p>`+(all.length>recentLimit?'<button id="more-recent">Show up to 20 more</button>':'<p class="small">No more loaded solves. Sync history in Accounts to include older problems.</p>');if(catalogError){target.insertAdjacentHTML('afterbegin','<p class="small" role="status">Difficulty lookup failed. <button id="retry-difficulties">Retry</button></p>');$('#retry-difficulties').onclick=()=>{const request=loadProblemCatalog();renderRecent();request.then(()=>{if(tab==='overview')renderRecent()})}}if($('#more-recent'))$('#more-recent').onclick=()=>{recentLimit+=20;renderRecent()}}

let feedVersion=0, circleVisibleLimit=20, circleFollower='';
async function renderFollowing(){const version=++feedVersion;$('#content').innerHTML=`<div class="card"><h2>Your coding circle <span class="small">${following.length}/20</span></h2><p class="muted">Add usernames to follow here. This comparison uses your local Following list. Public results cover up to 20 recent accepted submissions per person per refresh, accumulated here over time—not complete lifetime histories.</p><form id="follow-form"><input aria-label="Username to follow" placeholder="LeetCode username" required pattern="[a-zA-Z0-9_-]{1,40}"><button class="primary">+ Follow</button></form><div id="feed-status" role="status"></div><div id="circle-comparison"></div><div id="feed">${following.length?'Loading recent activity…':'Your circle is empty. Add someone to see their recent solves.'}</div><div id="circle-import"></div></div>`;$('#follow-form').onsubmit=async e=>{e.preventDefault();const input=e.target.querySelector('input'),name=input.value.trim();if(following.some(n=>n.toLowerCase()===name.toLowerCase())||following.length>=20){$('#feed-status').textContent='Already following, or the 20-user limit has been reached.';return}$('#feed-status').textContent='Checking username…';try{await profile(name);following.push(name);save();if(tab==='following')renderFollowing()}catch(err){if(tab==='following')$('#feed-status').textContent=err.message}};mountCircleImport();mountOtherAccountImport();renderCircleComparison();const results=[];await loadProblemCatalog();for(const name of following){try{const result=await profile(name);results.push({name,data:result.data});const key=name.toLowerCase(),known=new Map((circleHistory[key]||[]).map(p=>[p.titleSlug,p]));for(const p of result.data.recentAcSubmissionList||[])known.set(p.titleSlug,{...known.get(p.titleSlug),...p,date:earliestCircleSolve(known.get(p.titleSlug),p)});circleHistory[key]=[...known.values()]}catch(e){results.push({name,error:e.message})}}if(tab!=='following'||version!==feedVersion)return;try{save()}catch{$('#feed-status').textContent='Could not save observed history: browser storage is full.'}renderCircleComparison();$('#feed').innerHTML=results.length?`<div class="followers-table-wrap"><table class="followers-table"><caption>Followed accounts</caption><thead><tr><th scope="col">Username</th><th scope="col">Saved solves</th><th scope="col">Not solved by me</th><th scope="col">Recent submissions</th><th scope="col">Action</th></tr></thead><tbody>${results.map(x=>`<tr><th scope="row">${esc(x.name)}</th><td>${mergedCircleProblems(x.name).length}</td><td data-follower-missing="${esc(x.name)}">${followerMissingCount(x.name)}</td><td>${x.error?`<span class="error">${esc(x.error)}</span>`:(x.data.recentAcSubmissionList||[]).length}</td><td><button type="button" data-remove="${esc(x.name)}" aria-label="Unfollow ${esc(x.name)}">Unfollow</button></td></tr>`).join('')}</tbody></table><p class="small">Saved solves include unique public and imported problems. �Not solved by me� excludes your saved, recent, and manually confirmed solves; incomplete history may overcount. Recent submissions are those returned by the latest profile refresh.</p></div>`:'Your circle is empty. Add someone to see their recent solves.';document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{following=following.filter(n=>n!==b.dataset.remove);save();renderFollowing()})}
render();queueMicrotask(refreshAll);

function records(){return histories[username.toLowerCase()]||[]}
function getStreak(history=records()){if(!history.length)return {current:null,longest:null,label:'Sync submission history in Accounts'};return {...streak(dailyRows(history)),label:'Based on synced accepted solves · IST'}}
function renderAccounts(){queueMicrotask(()=>{mountSession();mountOtherAccountImport();$('#submission-import').onchange=importSubmissions;$('#retry-import-sync').onclick=retryImportedSync;$('#backup-dashboard').onclick=exportDashboard});$('#content').innerHTML=`<div class="card"><h2>${username?'Connected: '+esc(username):'Connect your LeetCode account'}</h2><p class="muted">Public stats sync using your username. Connect your private session below and select Sync submission history for daily counts and streaks. No JSON file is needed.</p><p class="small"><span id="saved-submission-count">${records().length}</span> submission records saved for this account.</p><button id="backup-dashboard">Download dashboard backup</button>
 <section class="topic-group"><h2>Import submission history</h2><p class="small">Merge a Loop JSON backup into this profile. A connected LeetCode session checks for newer attempts after import.</p>
 <label>Submission backup <input id="submission-import" type="file" accept=".json,application/json"></label>
 <p id="submission-import-status" role="status"></p><button type="button" id="retry-import-sync" ${records().length ? '' : 'hidden'}>Retry sync</button></section></div>`}

function selectDailyRows(rows, view) {
 const newestFirst = rows.slice().reverse();
 if (view === 'active') return newestFirst.filter(row => row.total > 0);
 if (view === 'most') return newestFirst.filter(row => row.total > 0).sort((a,b) => b.total - a.total);
 return newestFirst;
}
function renderDaily(){const rows=dailyRows(records()),s=getStreak();
 const tableRows = selectDailyRows(rows, inFocusLayout() ? dayListView : 'all');
 const dayPicker = inFocusLayout() && rows.length ? '<label class="day-list-view">Show days <select id="day-list-view"><option value="all">All days</option><option value="active">Active days</option><option value="most">Most solves first</option></select></label>' : '';
 $('#content').innerHTML=`<div class="stats">${stat('Current streak',s.current===null?'—':s.current+' days','Today or yesterday · Asia/Kolkata')}${stat('Longest streak',s.longest===null?'—':s.longest+' days','Within saved history')}</div>${solvedDateCard()}${dailyChart(rows)}<div class="card"><h2>Daily solved problems</h2><p class="muted">Unique accepted problems per day, grouped by difficulty. Repeated accepted submissions of the same problem on the same day count once. A problem solved again on another day counts on that day. Bold dates mark more than 10 total solves, at least 3 Mediums, or at least 2 Hards. A dash means zero. Counts cover your saved history.</p>${dayPicker}<button id="export-daily" ${rows.length?'':'disabled'}>Download spreadsheet (.csv)</button>${rows.length?`<div style="overflow:auto"><table><thead><tr><th>Date (IST)</th><th>Easy</th><th>Medium</th><th>Hard</th><th class="total-column">Total</th></tr></thead><tbody>${tableRows.slice(0,dailyLimit).map(r=>`<tr><td>${r.total>10||r.Medium>=3||r.Hard>=2?`<strong>${displayDate(r.date)}</strong>`:displayDate(r.date)}</td><td>${r.Easy||'—'}</td><td>${r.Medium||'—'}</td><td>${r.Hard||'—'}</td><td class="total-column">${r.total}</td></tr>`).join('')}</tbody></table></div><p class="small">Showing ${Math.min(dailyLimit,tableRows.length)} of ${tableRows.length} days</p>${tableRows.length>dailyLimit?'<button id="more-days">Show 10 more days</button>':''}`:'<p>Sync submission history in Accounts to populate this spreadsheet.</p>'}</div>`;
 const picker = $('#day-list-view');
 if (picker) {
   picker.value = dayListView;
   picker.onchange = () => {
     dayListView = picker.value;
     renderDaily();
     $('#day-list-view').focus();
   };
 }
 $('#solved-through').onchange=e=>{if(e.target.value&&e.target.checkValidity()){solvedDate=e.target.value;$('#solved-through-results').innerHTML=solvedDateTotals()}};wireChartBrushes();if($('#more-days'))$('#more-days').onclick=()=>{dailyLimit+=10;renderDaily()};wireLineChart();$('#export-daily').onclick=()=>{const csv='Date (Asia/Kolkata),Easy,Medium,Hard,Total\r\n'+rows.map(r=>[displayDate(r.date),r.Easy||'—',r.Medium||'—',r.Hard||'—',r.total].join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='leetcode-daily-solves.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}

async function sessionResponse(path, options) {
  let response;
  try { response = await fetch('/api/session'+path, options); }
  catch { throw Error('Could not reach the tracker. Check your connection and retry sync.'); }
  const payload = await response.json().catch(()=>null);
  if (!response.ok) {
    const detail = typeof payload?.error === 'string' ? payload.error : '';
    const message = response.status === 401 || response.status === 403
      ? 'Reconnect your private session in Accounts, then retry sync.'
      : 'The tracker returned HTTP '+response.status+'. Retry sync from Accounts.';
    throw Error(detail || message);
  }
  if (!payload || typeof payload !== 'object') throw Error('The tracker returned an unreadable response. Reload the page and retry sync.');
  return payload;
}
async function privateRequest(path='',method='GET',body){
 return sessionResponse(path,{method,headers:{'Content-Type':'application/json','X-Loop-Request':'1'},...(body?{body:JSON.stringify(body)}:{})});
}
async function mountSession(){if(tab!=='accounts')return;const card=document.createElement('div');card.className='card';card.style.marginTop='20px';card.innerHTML=`<h2>Private session connection</h2><p class="muted">Cookies stay in server memory until Disconnect or restart. Synced submission records are saved in this browser. This connection reads your identity and submission history; it does not change your LeetCode account.</p><details><summary>Where to find the two cookie values</summary><ol><li>Sign in at leetcode.com in Chrome or Edge.</li><li>Press F12, then open Application → Storage → Cookies → https://leetcode.com.</li><li>Copy the Value of LEETCODE_SESSION and paste it below.</li><li>Copy the Value of csrftoken into the second field. Paste only each value, not the entire Cookie header.</li></ol></details><form id="session-form" autocomplete="off" style="display:grid;gap:12px;margin:20px 0"><label>LEETCODE_SESSION <input style="width:100%" id="session-token" type="password" autocomplete="off" required></label><label>csrftoken <input style="width:100%" id="session-csrf" type="password" autocomplete="off" required></label><button class="primary">Connect private session</button></form><div style="display:flex;gap:12px"><button id="session-sync" disabled>Sync submission history</button><button id="session-disconnect">Disconnect</button></div><p id="session-message" role="status">Checking connection…</p>`;$('#content').append(card);const message=card.querySelector('#session-message'),sync=card.querySelector('#session-sync');const update=s=>{message.textContent=s.connected?'Connected as '+s.username+'. Ready to sync.':'Not connected.';sync.disabled=!s.connected};privateRequest().then(update).catch(e=>message.textContent=e.message);card.querySelector('#session-form').onsubmit=async e=>{e.preventDefault();if(accountChangeInProgress()){showToast('An account update is already in progress.');return}accountConnectingPrivately=true;const token=card.querySelector('#session-token'),csrf=card.querySelector('#session-csrf'),body={token:token.value.trim(),csrf:csrf.value.trim()};token.value='';csrf.value='';message.textContent='Verifying session…';sync.disabled=true;try{const result=await privateRequest('','POST',body);username=result.username;updateAccountMenu();$('#username').value=username;data=null;save();update(result);queueMicrotask(refreshAll)}catch(err){message.textContent=err.message}finally{accountConnectingPrivately=false;body.token='';body.csrf=''}};card.querySelector('#session-disconnect').onclick=async()=>{try{await privateRequest('','DELETE');update({connected:false})}catch(e){message.textContent=e.message}};sync.onclick=async()=>{sync.disabled=true;try{await syncHistory(username,text=>message.textContent=text);if(tab!=='accounts')render()}catch(e){message.textContent=e.message}finally{sync.disabled=false}}}



function problemDifficulty(slug){return circleLevels[slug]||records().find(r=>r.titleSlug===slug)?.difficulty||problems.find(p=>p[1]===slug)?.[2]}
function difficultyBadge(slug){const difficulty=problemDifficulty(slug);return difficulty?`<span class="difficulty difficulty-${difficulty.toLowerCase()}">${difficulty}</span>`:`<span class="small">${catalogRequest?'Loading difficulty…':'Difficulty unavailable'}</span>`}


function wireLineChart(){const tooltip=$('.line-tooltip');document.querySelectorAll('.daily-point').forEach(p=>{const show=()=>{tooltip.innerHTML=`<strong>${p.dataset.total} problems</strong><span>${displayDate(p.dataset.date)}</span>`;tooltip.hidden=false;const dot=p.querySelector('circle').getBoundingClientRect(),section=p.closest('.line-section').getBoundingClientRect();tooltip.style.left=(dot.left+dot.width/2-section.left)+'px';tooltip.style.top=(dot.top-section.top-10)+'px'};p.onmouseenter=show;p.onfocus=show;p.onclick=show;p.onmouseleave=()=>tooltip.hidden=true;p.onblur=()=>tooltip.hidden=true})}

function myComparisonSolves(){return new Set([...records().filter(r=>r.accepted).map(r=>r.titleSlug),...(data?.recentAcSubmissionList||[]).map(r=>r.titleSlug),...done,...(confirmedSolves[username.toLowerCase()]||[])])}
function followerMissingCount(name){const mine=myComparisonSolves();return mergedCircleProblems(name).filter(p=>!mine.has(p.titleSlug)).length}
function renderCircleComparison(){const target=$('#circle-comparison');if(!target)return;for(const cell of document.querySelectorAll('[data-follower-missing]'))cell.textContent=followerMissingCount(cell.dataset.followerMissing);if(circleFollower&&!following.includes(circleFollower)){circleFollower='';circleVisibleLimit=20;}const mine=myComparisonSolves();const unique=new Map();for(const name of following){if(circleFollower&&name!==circleFollower)continue;for(const p of mergedCircleProblems(name)){if(!unique.has(p.titleSlug))unique.set(p.titleSlug,{...p,people:[]});const entry=unique.get(p.titleSlug);entry.date=earliestCircleSolve(entry,p);entry.people.push(name)}}const totals=[...unique.values()];const missingLabel='Completion not yet verified';const groups=[['Completed by me',true],[missingLabel,false]];const filtered=totals.filter(p=>(circleFilter==='All'||(circleFilter==='Completed')===mine.has(p.titleSlug))&&(circleDifficulty==='All'||(p.difficulty||circleLevels[p.titleSlug]||problemDifficulty(p.titleSlug)||'Unknown')===circleDifficulty));const visible=filtered.slice().sort((a,b)=>(circleSolveDate(b)||'').localeCompare(circleSolveDate(a)||'')||a.title.localeCompare(b.title)).slice(0,circleVisibleLimit);target.innerHTML=`<section class="comparison"><h2>Compare solved problems <span class="small">${totals.length} unique loaded problems</span></h2><p class="small">Showing the latest ${visible.length} of ${filtered.length} matching problems.</p><p id="confirmation-status" class="small" role="status"></p><div class="topic-bar"><label>My progress <select id="circle-progress"><option value="All">All</option><option value="Completed">Completed by me</option><option value="Incomplete">Completion not yet verified</option></select></label><label>Difficulty <select id="circle-difficulty">${['All','Easy','Medium','Hard','Unknown'].map(d=>`<option>${d}</option>`).join('')}</select></label><label>Follower <select id="circle-follower"><option value="">All followers</option>${following.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('')}</select></label></div>${groups.map(([title,isDone])=>{const rows=visible.filter(p=>mine.has(p.titleSlug)===isDone);if(circleFilter!=='All'&&(circleFilter==='Completed')!==isDone)return '';return `<section class="topic-group"><header class="comparison-section-heading"><h2>${title} <span class="comparison-count">${filtered.filter(p=>mine.has(p.titleSlug)===isDone).length}</span></h2>${!isDone?'<p>Oldest known solve date first; unknown dates last.</p>':''}</header>${!isDone?`${rows.sort(compareCircleSolveDates).map(p=>`<div class="list-row"><div>${link({...p,title:circleNumbers[p.titleSlug]?circleNumbers[p.titleSlug]+'. '+p.title:p.title})}<div class="small">Solved by ${p.people.map(esc).join(', ')} · ${circleSolveDate(p)?displayDate(circleSolveDate(p)):'Date unknown'} · ${esc(p.difficulty||circleLevels[p.titleSlug]||problemDifficulty(p.titleSlug)||'Unknown')}</div></div><button data-confirm-solve="${esc(p.titleSlug)}">I solved this</button></div>`).join('')||'<p class="small">No matching problems</p>'}`:['Easy','Medium','Hard','Unknown'].map(d=>{const subset=rows.filter(p=>(p.difficulty||circleLevels[p.titleSlug]||problemDifficulty(p.titleSlug)||'Unknown')===d);if(!subset.length)return '';return `<details open><summary class="difficulty difficulty-${d.toLowerCase()}">${d} (${subset.length})</summary>${subset.sort((a,b)=>a.title.localeCompare(b.title)).map(p=>`<div class="list-row"><div>${link({...p,title:circleNumbers[p.titleSlug]?circleNumbers[p.titleSlug]+'. '+p.title:p.title})}<div class="small">Solved by ${p.people.map(esc).join(', ')}</div></div>${!isDone?`<button data-confirm-solve="${esc(p.titleSlug)}">I solved this</button>`:''}</div>`).join('')}</details>`}).join('')||'<p class="small">No matching problems</p>'}</section>`}).join('')}${visible.length<filtered.length?'<button type="button" id="circle-show-more">Show 20 more</button>':''}</section>`;const more=$('#circle-show-more');if(more)more.onclick=()=>{circleVisibleLimit+=20;renderCircleComparison()};$('#circle-follower').value=circleFollower;$('#circle-follower').onchange=e=>{circleFollower=e.target.value;circleVisibleLimit=20;renderCircleComparison()};$('#circle-progress').value=circleFilter;$('#circle-difficulty').value=circleDifficulty;$('#circle-progress').onchange=e=>{circleFilter=e.target.value;circleVisibleLimit=20;renderCircleComparison()};$('#circle-difficulty').onchange=e=>{circleDifficulty=e.target.value;circleVisibleLimit=20;renderCircleComparison()};document.querySelectorAll('[data-confirm-solve]').forEach(b=>b.onclick=()=>confirmComparisonSolves([b.dataset.confirmSolve]));}

function mergedCircleProblems(name){const key=name.toLowerCase(),map=new Map((circleHistory[key]||[]).map(p=>[p.titleSlug,p]));for(const p of circleImports[key]?.problems||[])map.set(p.titleSlug,{...map.get(p.titleSlug),...p,date:earliestCircleSolve(map.get(p.titleSlug),p)});return [...map.values()]}
function mountCircleImport(){const host=$('#circle-import');if(!host)return;host.innerHTML=`<section class="topic-group follower-import"><h2>Import solved history</h2><label class="import-method-label">Import method <select id="circle-import-method"><option value="file">Upload a shared file</option><option value="cookies">Use LeetCode cookies</option></select></label><div id="circle-file-panel"><p class="small">Choose someone from Following. Import their Loop dashboard backup, a solved-problem JSON file, or a text file with one problem slug or LeetCode problem URL per line. No cookies or dates are needed. Files stay in this browser. Import replaces that person's previous imported list while keeping observed public solves.</p><div class="topic-bar"><label>Person <select id="import-person" ${following.length?'':'disabled'}>${following.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></label><label>Problem list <input id="circle-file" type="file" accept=".json,.txt" ${following.length?'':'disabled'}></label></div><details><summary>File format example</summary><pre>[{"titleSlug":"two-sum","difficulty":"Easy"},
 {"titleSlug":"coin-change","difficulty":"Medium"}]</pre><p class="small">Difficulty is optional when it can be found in the catalog. Records without a status are treated as solved; explicit failed submissions are skipped.</p></details><label><input id="circle-complete" type="checkbox"> The person sharing this file says it contains their complete solved list</label><p id="circle-import-status" role="status">${following.length?'Choose a file to preview it.':'Add a username above first.'}</p><button id="apply-circle-import" disabled>Import list</button><div>${following.map(n=>{const item=circleImports[n.toLowerCase()];return item?`<p class="small">${esc(n)}: ${item.problems.length} imported problems · ${item.complete?'Declared complete':'Partial / completeness unknown'} · ${displayDate(new Date(item.importedAt))}</p>`:''}).join('')}</div></div><div id="circle-cookie-panel" hidden></div></section>`;const method=$('#circle-import-method');method.onchange=()=>{$('#circle-file-panel').hidden=method.value!=='file';$('#circle-cookie-panel').hidden=method.value!=='cookies';};let pending=null;const file=$('#circle-file'),person=$('#import-person'),button=$('#apply-circle-import'),status=$('#circle-import-status');file.onchange=async()=>{pending=null;button.disabled=true;const f=file.files[0],owner=person.value;if(!f)return;try{if(f.size>10000000)throw Error('Choose a file smaller than 10 MB.');const parsed=parseSolvedList(await f.text(),f.name,owner);if(file.files[0]!==f||person.value!==owner)return;pending={owner,...parsed};status.textContent=`Preview for ${owner}: ${parsed.problems.length} unique solved problems; ${parsed.duplicates} duplicates removed; ${parsed.skipped} failed submissions skipped. Ready to import.`;button.disabled=false}catch(e){status.textContent=e.message}};person.onchange=()=>{pending=null;file.value='';button.disabled=true;status.textContent='Choose a file for this person.'};button.onclick=()=>{if(!pending)return;const key=pending.owner.toLowerCase(),previous=circleImports[key];circleImports[key]={problems:pending.problems,complete:$('#circle-complete').checked,importedAt:Date.now()};try{save()}catch{if(previous)circleImports[key]=previous;else delete circleImports[key];status.textContent='Browser storage is full. Existing imported data was preserved.';return}status.textContent=`Imported ${pending.problems.length} problems for ${pending.owner}. Comparison updated below.`;button.disabled=true;pending=null;file.value='';renderCircleComparison()}}

async function loadProblemCatalog(){if(catalogLoaded)return;if(catalogRequest)return catalogRequest;catalogError='';catalogRequest=(async()=>{try{const response=await fetch('/api/catalog?details=1');if(!response.ok)throw Error('Difficulty lookup failed');const catalog=await response.json();const entries=Object.entries(catalog).filter(([,p])=>p&&['Easy','Medium','Hard'].includes(p.difficulty));if(!entries.length)throw Error('Empty difficulty catalog');circleLevels=Object.fromEntries(entries.map(([slug,p])=>[slug,p.difficulty]));circleNumbers=Object.fromEntries(entries.map(([slug,p])=>[slug,p.number]));catalogLoaded=true;}catch{catalogError='Difficulty lookup failed';}finally{catalogRequest=null;}})();return catalogRequest}

let historySyncing = false, historyGeneration = 0, activeSync = null, importingHistory = false;
async function syncHistory(expected, report) {
  if (activeSync) throw Error('History sync is already running.');
  historySyncing = true;
  activeSync = readHistory(expected, report);
  try { return await activeSync; }
  finally { historySyncing = false; activeSync = null; }
}
async function readHistory(expected, report) {
  const owner = expected.toLowerCase(), generation = historyGeneration;
  const assertCurrent = () => {
    if (generation !== historyGeneration || username.toLowerCase() !== owner) throw Error('History sync superseded by an account change or import.');
  };
  await loadProblemCatalog();
  assertCurrent();
  report('Checking submission history for solved and previously saved problems.');
  return syncKnownProblems({owner, records:histories[owner] || [], checkpoint:historySync[owner], levels:circleLevels, report,
    request:async (...args) => { assertCurrent(); const page=await privateRequest(...args); assertCurrent(); return page; },
    commit:async (rows, checkpoint) => { assertCurrent(); await storeSubmissionHistory(owner, rows, checkpoint); }
  });
}

async function storeSubmissionHistory(owner, rows, checkpoint) {
  const previousRows = histories[owner], previousCheckpoint = historySync[owner];
  histories[owner] = rows;
  historySync[owner] = checkpoint;
  try { save(); }
  catch (error) {
    if (previousRows) histories[owner] = previousRows; else delete histories[owner];
    if (previousCheckpoint) historySync[owner] = previousCheckpoint; else delete historySync[owner];
    throw error;
  }
  const counter = $('#saved-submission-count');
  if (counter) counter.textContent = String(rows.length);

}

async function retryImportedSync(event) {
  const button = event.currentTarget, expected = username;
  const report = message => {
    if (username === expected) ($('#submission-import-status') || refreshNotice).textContent = message;
  };
  button.disabled = true;
  try {
    report('Checking for newer submissions…');
    const result = activeSync ? await activeSync : await syncHistory(expected, report);
    report(result || ('History synced. '+records().length+' records saved for '+expected+'.'));
  } catch (error) {
    report('Your saved history is kept. '+error.message);
  } finally { button.disabled = false; }
}

async function importSubmissions(event) {
  const input = event.currentTarget, file = input.files[0];
  if (!file || importingHistory) return;
  importingHistory = true;
  input.disabled = true;
  const report = message => {
    const output = $('#submission-import-status');
    if (output) output.textContent = message;
    else refreshNotice.textContent = message;
  };
  let imported = false;
  try {
    if (file.size > 10000000) throw Error('Choose a JSON backup up to 10 MB.');
    if (busy || accountSigningOut || accountConnectingPrivately) throw Error('An account change is in progress. Choose the file again when it finishes.');
    const originalUser = username;
    const backup = readSubmissionBackup(JSON.parse((await file.text()).replace(/^\uFEFF/,'')), username);
    historyGeneration++;
    if (activeSync) await activeSync.catch(()=>{});
    if (username !== originalUser) throw Error('Account changed. Choose the file again.');
    if (!username) { username=backup.owner; $('#username').value=username; updateAccountMenu(); }
    const previous = histories[backup.owner] || [];
    const merged = mergeSubmissions(previous, backup.rows);
    const current = historySync[backup.owner] || {};
    const checkpoint = current.feedHead && merged.some(row => row.id === current.feedHead) ? current : {...current,...backup.checkpoint};
    await storeSubmissionHistory(backup.owner, merged, checkpoint);
    imported = true;
    if ($('#retry-import-sync')) $('#retry-import-sync').hidden = false;
    const count = $('#saved-submission-count');
    if (count) count.textContent = String(merged.length);
    const summary = 'Imported '+backup.rows.length+' records from the file. '+merged.length+' saved for '+backup.owner+'.';
    report(summary);
    const connection = await privateRequest();
    if (!connection.connected || connection.username?.toLowerCase() !== backup.owner) {
      report(summary+' Connect this profile’s private session to sync newer submissions.');
      return;
    }
    report(summary+' Checking LeetCode…');
    await syncHistory(backup.owner, report);
  } catch (error) {
    report((imported ? 'Your import is saved. Sync incomplete. ' : 'Import could not finish. ')+error.message);
  } finally { input.value=''; input.disabled=false; importingHistory=false; }
}

async function refreshAll(){
 if(refreshing)return;
 refreshing=true;$('#refresh').disabled=true;refreshNotice.textContent='Refreshing your data…';
 const issues=[];
 try{
  if(username){const ok=await connect(username);if(!ok)issues.push('Profile refresh failed; check Accounts.');}
  for(const name of [...following]){
   try{const result=await profile(name),key=name.toLowerCase(),known=new Map((circleHistory[key]||[]).map(p=>[p.titleSlug,p]));for(const p of result.data.recentAcSubmissionList||[])known.set(p.titleSlug,{...known.get(p.titleSlug),...p,date:earliestCircleSolve(known.get(p.titleSlug),p)});circleHistory[key]=[...known.values()];}catch{issues.push('Could not refresh '+name+'.');}
  }
  save();
  if(username){
   refreshNotice.textContent='Updating recent solves and problem difficulties…';
   await loadProblemCatalog();
   const recent=(data?.recentAcSubmissionList||[]).filter(p=>problemDifficulty(p.titleSlug)).map(p=>({...p,status:'Accepted',difficulty:problemDifficulty(p.titleSlug)}));
   if(recent.length){const key=username.toLowerCase(),previous=histories[key],merged=mergeSubmissions(records(),normalizeHistory(recent));histories[key]=merged;try{save()}catch(e){histories[key]=previous;throw e}}
   const state=await privateRequest();
   if(!importingHistory&&state.connected&&state.username.toLowerCase()===username.toLowerCase()){const result=await syncHistory(username,text=>refreshNotice.textContent=text);if(result)issues.push(result);}
   else issues.push('Reconnect your private session in Accounts to refresh spreadsheet history.');
  }
  if(tab!=='daily'||(!brushDragging&&!document.activeElement?.closest('[data-brush]')))render();
  refreshNotice.textContent=(username?'Public data refreshed at '+new Date().toLocaleTimeString()+'. ':'Connect your username in Accounts. ')+issues.join(' ');
 }catch(e){refreshNotice.textContent='Refresh incomplete: '+e.message+' Saved history is kept.';}
 finally{refreshing=false;$('#refresh').disabled=false;}
}
function solvedDateCard(){return `<div class="card" style="margin-bottom:20px"><h2>Solved up to a date</h2><label for="solved-through">Include solves through the end of this day (IST)</label> <input id="solved-through" type="date" max="${dayKey(new Date())}" value="${solvedDate}"><div id="solved-through-results" class="stats" style="margin-top:16px" aria-live="polite">${solvedDateTotals()}</div><p class="small">Based on saved submission history. Each problem counts once, even if solved on multiple days. Sync history in Accounts for complete counts; public recent activity alone cannot establish lifetime totals.</p></div>`}

function confirmComparisonSolves(slugs){
 const key=username.toLowerCase();
 if(!key){$('#confirmation-status').textContent='Connect your username in Accounts first.';return}
 const previous=confirmedSolves[key];
 confirmedSolves[key]=[...new Set([...(previous||[]),...slugs])];
 try{save()}catch{confirmedSolves[key]=previous;$('#confirmation-status').textContent='Could not save confirmations. Browser storage may be full.';return}
 renderCircleComparison();$('#confirmation-status').textContent=`Saved ${slugs.length} completion confirmations for ${username}. No solve dates were added.`;
}

function solvedDateTotals(){const totals=solvedThrough(records(),solvedDate);return `${stat('Unique problems',totals.total,'Through '+displayDate(solvedDate))}${['Easy','Medium','Hard'].map(d=>stat(d,totals[d],'Unique accepted problems')).join('')}`}

function exportDashboard(){const backup=makeDashboardBackup(JSON.parse(localStorage.getItem('loop')||'{}'));const blob=new Blob([JSON.stringify(backup)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='loop-dashboard-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}

function planState({records=[],recent=[],manual=[],tags=[],revision=false}){
 const verified=new Set([...records.filter(r=>r.accepted).map(r=>r.titleSlug),...recent.map(r=>r.titleSlug)]),marked=new Set(manual);
 const aliases={Graph:['Graph','Depth-First Search','Breadth-First Search'],Heap:['Heap (Priority Queue)','Heap'],Array:['Array','Sorting'], 'Binary Tree':['Binary Tree','Tree']};
 const strength=topic=>Math.max(0,...tags.filter(t=>(aliases[topic]||[topic]).includes(t.tagName)).map(t=>Number(t.problemsSolved)||0));
 const topics=[...new Set(practiceProblems.map(p=>p[3]))].sort((a,b)=>strength(a)-strength(b)||a.localeCompare(b));
 return {verified,marked,topics,strength,remaining:practiceProblems.filter(p=>(revision||!verified.has(p[1]))&&!marked.has(p[1]))};
}

function visibleChartRows(all){const rows=dateWindow(all,chartRange,chartStart,chartEnd);return rows.length?rows:all}
function chartBrush(kind,all){
 const rows=visibleChartRows(all),a=Math.max(0,all.findIndex(r=>r.date===rows[0]?.date)),b=Math.max(a,all.findIndex(r=>r.date===rows.at(-1)?.date)),n=all.length,max=Math.max(1,...all.map(r=>r.total));
 const left=n>1?a/(n-1)*100:0,right=n>1?b/(n-1)*100:100,name=kind==='bar'?'Bar chart':'Line chart';
 const bins=Array.from({length:Math.min(100,n)},(_,i)=>{const lo=Math.floor(i*n/Math.min(100,n)),hi=Math.max(lo+1,Math.floor((i+1)*n/Math.min(100,n)));return Math.max(...all.slice(lo,hi).map(r=>r.total))});
 return `<div class="chart-brush-control" data-brush="${kind}"><p class="small">Drag either handle to zoom. Drag the selected middle to move through dates.</p><div class="chart-brush-track"><svg viewBox="0 0 1000 48" preserveAspectRatio="none" aria-hidden="true">${bins.map((v,i)=>`<rect x="${i*1000/bins.length}" y="${46-v/max*40}" width="${Math.max(1,1000/bins.length-2)}" height="${Math.max(1,v/max*40)}" fill="currentColor"/>`).join('')}</svg><div class="chart-brush-selection" data-brush-pan role="slider" tabindex="${n>1?'0':'-1'}" aria-label="Move ${name.toLowerCase()} date range" aria-valuemin="0" aria-valuemax="${Math.max(0,n-(b-a+1))}" aria-valuenow="${a}" aria-valuetext="${displayDate(all[a].date)} to ${displayDate(all[b].date)}" style="left:${left}%;width:${right-left}%"></div><input class="chart-brush-handle" type="range" min="0" max="${Math.max(0,n-1)}" step="1" value="${a}" data-brush-edge="start" aria-label="${name} start date" aria-valuetext="${displayDate(all[a].date)}" ${n<=1?'disabled':''}><input class="chart-brush-handle" type="range" min="0" max="${Math.max(0,n-1)}" step="1" value="${b}" data-brush-edge="end" aria-label="${name} end date" aria-valuetext="${displayDate(all[b].date)}" ${n<=1?'disabled':''}></div><div class="chart-brush-caption"><span data-brush-dates>${displayDate(all[a].date)} to ${displayDate(all[b].date)} · ${b-a+1} days</span><a href="#" data-brush-reset>Show all history</a></div></div>`;
}
function barPlot(rows){
 if(!rows.length)return '<p class="muted">No dated history available.</p>';
 const max=Math.max(1,...rows.map(r=>r.total)),width=880,height=220,left=42,right=12,top=16,bottom=34,plotW=width-left-right,plotH=height-top-bottom,step=plotW/rows.length,colors={Easy:'#bce98c',Medium:'#eac578',Hard:'#b899e9'};
 const bars=rows.map((r,i)=>{let base=height-bottom;return ['Easy','Medium','Hard'].map(d=>{const h=r[d]/max*plotH;base-=h;return h?`<rect x="${left+i*step}" y="${base}" width="${Math.max(.5,step*.8)}" height="${h}" fill="${colors[d]}"><title>${displayDate(r.date)}: ${r.Easy} Easy, ${r.Medium} Medium, ${r.Hard} Hard · Total ${r.total}</title></rect>`:''}).join('')}).join('');
 return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Daily solved problems from ${displayDate(rows[0].date)} to ${displayDate(rows.at(-1).date)}.">${[...new Set([0,Math.ceil(max/2),max])].map(t=>{const y=height-bottom-t/max*plotH;return `<line x1="${left}" y1="${y}" x2="${width-right}" y2="${y}" stroke="#303944"/><text x="${left-10}" y="${y+4}" text-anchor="end" fill="#9ba5b3" font-size="12">${t}</text>`}).join('')}${bars}<text x="${left}" y="${height-8}" fill="#9ba5b3" font-size="12">${displayDate(rows[0].date)}</text><text x="${width-right}" y="${height-8}" text-anchor="end" fill="#9ba5b3" font-size="12">${displayDate(rows.at(-1).date)}</text></svg>`;
}
function dailyChart(all){
 if(!all.length)return '<div class="card daily-chart"><h2>Daily solve trend</h2><p class="muted">Sync submission history in Accounts to see your chart.</p></div>';
 return `<div class="card daily-chart"><div class="chart-heading"><div><h2>Daily solve trend</h2><span class="small">Unique problems solved each day · IST · Hover over a bar for counts</span></div><div class="chart-legend">${Object.entries({Easy:'#bce98c',Medium:'#eac578',Hard:'#b899e9'}).map(([d,c])=>`<span><i style="background:${c}"></i>${d}</span>`).join('')}</div></div>${chartBrush('bar',all)}<div class="chart-scroll" data-chart-plot="bar">${barPlot(visibleChartRows(all))}</div>${lineChart(all)}</div>`;
}
function linePlot(rows){
 if(!rows.length)return '';
 const max=Math.max(1,...rows.map(r=>r.total)),x=i=>42+(i+.5)*826/rows.length,y=n=>186-n/max*160;
 return `<svg viewBox="0 0 880 220" aria-label="Daily total solves line chart from ${displayDate(rows[0].date)} to ${displayDate(rows.at(-1).date)}" role="img">${[...new Set([0,Math.ceil(max/2),max])].map(n=>`<line x1="42" y1="${y(n)}" x2="868" y2="${y(n)}" stroke="#303944"/><text x="30" y="${y(n)+4}" text-anchor="end" fill="#9ba5b3" font-size="12">${n}</text>`).join('')}<polyline points="${rows.map((r,i)=>`${x(i)},${y(r.total)}`).join(' ')}" fill="none" stroke="#91baff" stroke-width="2"/>${rows.map((r,i)=>`<g tabindex="0" class="daily-point" data-total="${r.total}" data-date="${r.date}" aria-label="${r.total} problems solved on ${displayDate(r.date)}"><rect x="${42+i*826/rows.length}" y="16" width="${826/rows.length}" height="174" fill="transparent"/><circle cx="${x(i)}" cy="${y(r.total)}" r="3" fill="#91baff"/></g>`).join('')}<text x="42" y="214" fill="#9ba5b3" font-size="12">${displayDate(rows[0].date)}</text><text x="868" y="214" text-anchor="end" fill="#9ba5b3" font-size="12">${displayDate(rows.at(-1).date)}</text></svg>`;
}
function lineChart(all){return `<section class="line-section"><h2 class="line-chart-title">Daily solves over time</h2><span class="small">Total problems solved each day · IST</span>${chartBrush('line',all)}<div class="line-tooltip" role="status" hidden></div><div class="chart-scroll" data-chart-plot="line">${linePlot(visibleChartRows(all))}</div></section>`}
function applyChartWindow(all,window){
 const full=window.start===0&&window.end===all.length-1;
 chartRange=full?'all':'custom';chartStart=full?'':all[window.start].date;lineStart=chartStart;chartEnd=full?'':all[window.end].date;
 document.querySelectorAll('[data-brush]').forEach(control=>{
  const a=control.querySelector('[data-brush-edge="start"]'),b=control.querySelector('[data-brush-edge="end"]'),pan=control.querySelector('[data-brush-pan]'),n=Math.max(1,all.length-1);
  a.value=window.start;b.value=window.end;a.setAttribute('aria-valuetext',displayDate(all[window.start].date));b.setAttribute('aria-valuetext',displayDate(all[window.end].date));
  pan.style.left=window.start/n*100+'%';pan.style.width=(window.end-window.start)/n*100+'%';pan.setAttribute('aria-valuenow',window.start);pan.setAttribute('aria-valuemax',all.length-(window.end-window.start+1));pan.setAttribute('aria-valuetext',displayDate(all[window.start].date)+' to '+displayDate(all[window.end].date));
  control.querySelector('[data-brush-dates]').textContent=displayDate(all[window.start].date)+' to '+displayDate(all[window.end].date)+' · '+(window.end-window.start+1)+' days';
 });
 const rows=all.slice(window.start,window.end+1);
 $('[data-chart-plot="bar"]').innerHTML=barPlot(rows);$('[data-chart-plot="line"]').innerHTML=linePlot(rows);
 if($('#chart-range'))$('#chart-range').value=chartRange;
 wireLineChart();
}
function wireChartBrushes(){
 const all=dailyRows(records());if(!all.length)return;
 document.querySelectorAll('[data-brush]').forEach(control=>{
  const start=control.querySelector('[data-brush-edge="start"]'),end=control.querySelector('[data-brush-edge="end"]'),pan=control.querySelector('[data-brush-pan]');
  for(const input of [start,end]){
   input.onpointerdown=()=>brushDragging=true;
   input.oninput=()=>applyChartWindow(all,resizeWindow(all.length,Number(start.value),Number(end.value),input.dataset.brushEdge));
   input.onchange=()=>{brushDragging=false;save()};input.onpointerup=()=>brushDragging=false;input.onpointercancel=()=>brushDragging=false;
  }
  let drag=null;
  pan.onpointerdown=e=>{if(e.button!==0||all.length<2)return;e.preventDefault();brushDragging=true;drag={id:e.pointerId,x:e.clientX,start:Number(start.value),end:Number(end.value),width:control.querySelector('.chart-brush-track').getBoundingClientRect().width};pan.setPointerCapture(e.pointerId);pan.classList.add('dragging')};
  pan.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;e.preventDefault();applyChartWindow(all,moveWindow(all.length,drag.start,drag.end,(e.clientX-drag.x)/drag.width*(all.length-1)))};
  const finish=e=>{if(!drag||drag.id!==e.pointerId)return;drag=null;brushDragging=false;pan.classList.remove('dragging');save()};pan.onpointerup=finish;pan.onpointercancel=finish;pan.onlostpointercapture=finish;
  pan.onkeydown=e=>{const a=Number(start.value),b=Number(end.value),step=e.shiftKey?7:1;let delta;if(e.key==='ArrowLeft')delta=-step;else if(e.key==='ArrowRight')delta=step;else if(e.key==='PageUp')delta=-(b-a+1);else if(e.key==='PageDown')delta=b-a+1;else if(e.key==='Home')delta=-all.length;else if(e.key==='End')delta=all.length;else return;e.preventDefault();applyChartWindow(all,moveWindow(all.length,a,b,delta));save()};
  control.querySelector('[data-brush-reset]').onclick=e=>{e.preventDefault();applyChartWindow(all,{start:0,end:all.length-1});save()};
 });
}


function mountOtherAccountImport(){
 const panel=$('#circle-cookie-panel');
 const host=panel||document.createElement('section');
 if(!panel){host.className='card';host.style.marginTop='20px';}
 host.innerHTML=`${panel?'':"<h2>Import another account's solved history</h2>"}<p class="small">Enter their username and the two cookie values from their signed-in LeetCode account. The cookies must match that username. Imported solves and dates are saved in this browser and included in Following comparisons. Your current profile stays connected. Cookies are cleared after import.</p><form class="other-account-import-form" autocomplete="off">
 <label>LeetCode username <input name="owner" required pattern="[A-Za-z0-9_-]{1,40}" maxlength="40" placeholder="Their username"></label>
 <label>LEETCODE_SESSION <input name="token" type="password" autocomplete="off" required></label>
 <label>csrftoken <input name="csrf" type="password" autocomplete="off" required></label>
 <button class="primary" ${otherAccountImporting?'disabled':''}>Import solved history</button></form><p role="status"></p>`;
 if(!panel)$('#content').append(host);
 const form=host.querySelector('form'),message=host.querySelector('[role="status"]'),button=form.querySelector('button');
 form.onsubmit=async event=>{
  event.preventDefault();if(accountChangeInProgress()){message.textContent='An account update is already in progress. Try again when it finishes.';return;}
  const owner=form.elements.owner.value.trim().toLowerCase();
  if(!following.some(n=>n.toLowerCase()===owner)&&following.length>=20){message.textContent='Your Following list is full. Remove someone before importing another account.';return;}
  otherAccountImporting=true;button.disabled=true;
  const id=crypto.randomUUID(),body={username:owner,token:form.elements.token.value.trim(),csrf:form.elements.csrf.value.trim()};
  form.elements.token.value='';form.elements.csrf.value='';
  const request=(path='',method='GET',payload)=>sessionResponse('/import/'+id+path,{method,headers:{'Content-Type':'application/json','X-Loop-Request':'1'},...(payload?{body:JSON.stringify(payload)}:{})});
  let savedProgress=false;
  try{
   message.textContent='Verifying username and cookies...';
   await request('','POST',body);body.token='';body.csrf='';
   await loadProblemCatalog();
   const result=await syncKnownProblems({owner,records:histories[owner]||[],checkpoint:historySync[owner],levels:circleLevels,report:text=>message.textContent=text,request,
    commit:async(rows,checkpoint)=>{
     const previous={history:histories[owner],checkpoint:historySync[owner],import:circleImports[owner],following:[...following]};
     histories[owner]=rows;historySync[owner]=checkpoint;
     const accepted=rows.filter(row=>row.accepted);
     const problems=accepted.length?parseSolvedList(JSON.stringify(accepted),'history.json',owner).problems:[];
     circleImports[owner]={problems,complete:false,importedAt:Date.now()};
     if(!following.some(n=>n.toLowerCase()===owner))following.push(owner);
     try{save();savedProgress=true;}catch(error){
      for(const [map,key] of [[histories,'history'],[historySync,'checkpoint'],[circleImports,'import']]){if(previous[key]===undefined)delete map[owner];else map[owner]=previous[key];}
      following=previous.following;throw error;
     }
     if(tab==='following')renderCircleComparison();
    }});
   message.textContent=result+' Following comparison updated.';
  }catch(error){message.textContent=(savedProgress?'Imported progress is saved. ':'')+error.message;}
  finally{body.token='';body.csrf='';try{await request('','DELETE');}catch{}otherAccountImporting=false;button.disabled=false;}
 };
}
