const key='loop-class-leaderboard';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function parseRows(text){
 const sep=text.split(/\r?\n/)[0].includes('\t')?'\t':',';
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
 else if(!quoted&&(c===sep||c==='\n'||c==='\r')){row.push(cell.trim());cell='';if(c!==sep){if(c==='\r'&&text[i+1]==='\n')i++;if(row.some(Boolean))rows.push(row);row=[]}}
 else cell+=c}
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);return rows;
}
const normalize=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
export function parseLeaderboard(text){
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
export function liveValue(row,metric){
 const v=row.verification?.status==='verified'?row.verification[metric]:null;
 return Number.isFinite(v)?v:null;
}
export function rankingValue(row,metric){
 const live=liveValue(row,metric);
 return live!==null?live:metric==='rating'?null:Number.isFinite(row[metric])?row[metric]:null;
}
export function solvedDifference(row){
 const live=liveValue(row,'total');
 return live!==null&&Number.isFinite(row.total)?live-row.total:null;
}
export function rankRows(rows,metric){
 const sorted=[...rows].sort((a,b)=>(rankingValue(b,metric)??-1)-(rankingValue(a,metric)??-1)||a.name.localeCompare(b.name));
 return sorted.map((r,i)=>{const value=rankingValue(r,metric);return {...r,rank:value===null?null:sorted.findIndex(x=>rankingValue(x,metric)===value)+1}});
}
export function outlierBounds(rows,metric){
 const values=rows.map(r=>r[metric]).filter(Number.isFinite).sort((a,b)=>a-b);
 if(values.length<4)return null;
 const quantile=p=>{const i=(values.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return values[lo]+(values[hi]-values[lo])*(i-lo)};
 const q1=quantile(.25),q3=quantile(.75),iqr=q3-q1;
 return {lower:q1-1.5*iqr,upper:q3+1.5*iqr};
}
export function outlierDirection(value,bounds){
 if(!bounds||!Number.isFinite(value))return null;
 return value<bounds.lower?'low':value>bounds.upper?'high':null;
}
export function leetcodeId(value){
 const raw=String(value??'').trim().replace(/^@/,'');
 if(/^[A-Za-z0-9_-]{1,40}$/.test(raw))return raw;
 try{const url=new URL(raw);if(!['leetcode.com','www.leetcode.com'].includes(url.hostname)||!['https:','http:'].includes(url.protocol))return '';const match=url.pathname.match(/^\/(?:u\/)?([A-Za-z0-9_-]{1,40})\/?$/);return match?.[1]||''}catch{return ''}
}
export function verifiedProfile(data){
 if(!data?.matchedUser?.username)throw Error('Profile not found');
 const counts=data.matchedUser.submitStatsGlobal?.acSubmissionNum||[];
 const count=d=>{const v=counts.find(c=>c.difficulty===d)?.count;return Number.isFinite(v)?v:null};
 const ranking=data.userContestRanking;
 return {status:'verified',total:count('All'),easy:count('Easy'),medium:count('Medium'),hard:count('Hard'),rating:Number.isFinite(ranking?.rating)?ranking.rating:null,globalRank:Number.isFinite(ranking?.globalRanking)?ranking.globalRanking:null,updated:new Date().toISOString()};
}
export function comparisonStatus(sheet,live,metric){
 if(!Number.isFinite(sheet)||!Number.isFinite(live))return 'unavailable';
 return (metric==='rating'?Math.round(sheet)===Math.round(live):sheet===live)?'match':'different';
}
let state={rows:[],source:'',updated:''};try{const stored=JSON.parse(localStorage.getItem(key)||'null');if(Array.isArray(stored?.rows))state=stored}catch{}
let metric='total',query='',verifying=false,verificationMessage='',redrawCurrent=null;
export function renderLeaderboard(root){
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
