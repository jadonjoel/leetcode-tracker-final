const dateFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
export function dayKey(date){return dateFormatter.format(date)}
export function countSolvedOnDay(records, recentAccepted, day) {
  const solved = new Set();
  for (const record of records) {
    if (record.accepted && record.date === day) solved.add(record.titleSlug);
  }
  for (const submission of recentAccepted) {
    const timestamp = new Date(Number(submission?.timestamp) * 1000);
    if (submission?.titleSlug && Number.isFinite(timestamp.getTime()) && dayKey(timestamp) === day) {
      solved.add(submission.titleSlug);
    }
  }
  return solved.size;
}
export function dateWindow(rows,range='all',start='',end=''){if(range==='custom')return rows.filter(r=>(!start||r.date>=start)&&(!end||r.date<=end));return range==='all'?rows:rows.slice(-Number(range))}
export function resizeWindow(length,start,end,edge='start'){if(length<1)return {start:0,end:0};const min=Math.min(7,length);let a=Math.max(0,Math.min(length-1,Math.round(start))),b=Math.max(0,Math.min(length-1,Math.round(end)));if(edge==='end'){a=Math.min(a,length-min);b=Math.max(a+min-1,b)}else{b=Math.max(min-1,b);a=Math.min(a,b-min+1)}return {start:a,end:b}}
export function moveWindow(length,start,end,delta){if(length<1)return {start:0,end:0};const width=Math.min(length,Math.max(1,end-start+1)),a=Math.max(0,Math.min(length-width,Math.round(start+delta)));return {start:a,end:a+width-1}}
export function solvedThrough(records,date){const unique=new Map();for(const r of records){if(!r.accepted||r.date>date)continue;const previous=unique.get(r.titleSlug);if(!previous||r.date<previous.date)unique.set(r.titleSlug,r)}const totals={Easy:0,Medium:0,Hard:0,total:unique.size};for(const r of unique.values())if(Object.hasOwn(totals,r.difficulty))totals[r.difficulty]++;return totals}
export function normalizeHistory(input) {
  const rows = Array.isArray(input) ? input : input?.submissions;
  if (!Array.isArray(rows) || !rows.length || rows.length > 100000) throw Error('Provide between 1 and 100,000 submission rows.');
  const today = dayKey(new Date());
  return rows.map((row,i) => {
    const fail = () => { throw Error('Invalid submission at row '+(i+1)+'.'); };
    if (!row || typeof row !== 'object') fail();
    const titleSlug = row.titleSlug || row.title_slug || row.slug;
    const rawLevel = String(row.difficulty || row.question?.difficulty || 'Unknown').toLowerCase();
    const difficulty = rawLevel.charAt(0).toUpperCase()+rawLevel.slice(1);
    const status = row.statusDisplay ?? row.status_display ?? row.status;
    if (typeof row.accepted !== 'boolean' && (status == null || status === '')) fail();
    const accepted = typeof row.accepted === 'boolean' ? row.accepted : ['accepted','ac','10'].includes(String(status).toLowerCase());
    const rawTime = Number(row.timestamp);
    const timestamp = rawTime >= 1e12 ? Math.floor(rawTime/1000) : rawTime;
    if (row.timestamp != null && (!Number.isSafeInteger(timestamp) || timestamp <= 0 || !Number.isFinite(new Date(timestamp*1000).getTime()))) fail();
    const date = row.date ?? (timestamp ? dayKey(new Date(timestamp*1000)) : '');
    if (typeof titleSlug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(titleSlug) ||
        !['Easy','Medium','Hard','Unknown'].includes(difficulty) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0,10)!==date || date>today) fail();
    const id = row.id ?? row.submissionId;
    if (id != null && !/^\d+$/.test(String(id))) fail();
    return {date,titleSlug,difficulty,accepted,...(id != null ? {id:String(id)} : {}),...(timestamp ? {timestamp} : {}),
      ...(typeof status === 'string' ? {status:status.slice(0,100)} : {})};
  });
}
export function dailyRows(records,today=dayKey(new Date())){const map=new Map();for(const r of records.filter(r=>r.accepted)){if(!map.has(r.date))map.set(r.date,new Map());map.get(r.date).set(r.titleSlug,r.difficulty)}if(!map.size)return [];const start=[...map.keys()].sort()[0],rows=[];for(let d=new Date(start+'T00:00:00Z');d.toISOString().slice(0,10)<=today;d.setUTCDate(d.getUTCDate()+1)){const date=d.toISOString().slice(0,10),row={date,Easy:0,Medium:0,Hard:0,total:0};for(const difficulty of (map.get(date)||new Map()).values()){row[difficulty]++;row.total++}rows.push(row)}return rows}
export function streak(rows){let current=0,longest=0,run=0;for(const r of rows){run=r.total?run+1:0;longest=Math.max(longest,run)}let i=rows.length-1;if(i>=0&&!rows[i].total)i--;for(;i>=0&&rows[i].total;i--)current++;return {current,longest}}

// Use the earliest recorded solve day; undated imports stay undated.
export function circleSolveDate(problem) {
  const date = problem?.date;
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date) return date;
  const raw = Number(problem?.timestamp);
  const time = new Date(raw >= 1e12 ? raw : raw * 1000);
  return raw > 0 && Number.isFinite(time.getTime()) ? dayKey(time) : '';
}
export function earliestCircleSolve(a,b) {
  return [circleSolveDate(a),circleSolveDate(b)].filter(Boolean).sort()[0] || '';
}
export function compareCircleSolveDates(a,b) {
  return (circleSolveDate(a)||'9999-12-31').localeCompare(circleSolveDate(b)||'9999-12-31') || a.title.localeCompare(b.title);
}

export function parseSolvedList(text, filename, selectedOwner) {
  let input;
  if (filename.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(text.replace(/^\uFEFF/,''));
    if (parsed?.histories) {
      const {rows} = readSubmissionBackup(parsed, selectedOwner);
      input = rows.map(({titleSlug, accepted, difficulty, date, timestamp}) => ({
        titleSlug, accepted, date, timestamp, difficulty: difficulty === 'Unknown' ? undefined : difficulty,
      }));
    } else {
      input = Array.isArray(parsed) ? parsed : parsed?.problems || parsed?.submissions;
    }
    if(!Array.isArray(input))throw Error('JSON must contain an array, or a problems/submissions array.')}else input=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(!input.length||input.length>100000)throw Error('Provide between 1 and 100,000 rows.');const unique=new Map();let skipped=0;for(const [i,row] of input.entries()){const r=typeof row==='string'?{titleSlug:row}:row;if(!r||typeof r!=='object')throw Error(`Row ${i+1}: invalid problem.`);const status=r.statusDisplay??r.status_display??r.status;if(r.accepted===false||(status!==undefined&&!['accepted','ac','10','solved'].includes(String(status).toLowerCase()))){skipped++;continue}let slug=r.titleSlug||r.title_slug||r.slug||r.url||r.question?.titleSlug;if(typeof slug!=='string')throw Error(`Row ${i+1}: missing problem slug or URL.`);slug=slug.trim();if(slug.startsWith('https://')){const url=new URL(slug);if(!['leetcode.com','www.leetcode.com'].includes(url.hostname))throw Error(`Row ${i+1}: use a LeetCode problem URL.`);slug=url.pathname.match(/^\/problems\/([a-z0-9-]+)(?:\/|$)/)?.[1]}if(!slug||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))throw Error(`Row ${i+1}: invalid problem slug.`);const value=r.difficulty||r.question?.difficulty;const difficulty=value?String(value).charAt(0).toUpperCase()+String(value).slice(1).toLowerCase():undefined;if(difficulty&&!['Easy','Medium','Hard'].includes(difficulty))throw Error(`Row ${i+1}: difficulty must be Easy, Medium, or Hard.`);const previous=unique.get(slug);if(previous?.difficulty&&difficulty&&previous.difficulty!==difficulty)throw Error(`Conflicting difficulties for ${slug}.`);const date=earliestCircleSolve(previous,r);unique.set(slug,{titleSlug:slug,...(date?{date}:{}),title:typeof r.title==='string'?r.title:slug.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' '),...(previous?.difficulty||difficulty?{difficulty:previous?.difficulty||difficulty}:{})})}if(!unique.size)throw Error('No solved problems found.');return {problems:[...unique.values()],skipped,duplicates:input.length-skipped-unique.size}}

// Older backups can contain several indistinguishable rows for a day. Keep their
// multiplicity until identified submissions can account for the same attempts.
export function mergeSubmissions(existing, incoming) {
  const identified = new Map(), buckets = new Map();
  function bucket(row) {
    const key = [row.date,row.titleSlug,row.accepted].join('|');
    if (!buckets.has(key)) buckets.set(key,{ids:[],timed:new Map(),legacy:[[],[]],exactCounts:[0,0]});
    return buckets.get(key);
  }
  for (const [source,rows] of [existing,incoming].entries()) {
    const seen = new Set();
    for (const row of rows) {
      const group = bucket(row);
      if (row.id != null) {
        const id = String(row.id);
        const previous = identified.get(id);
        identified.set(id, previous && row.difficulty === 'Unknown' ? {...row,difficulty:previous.difficulty} : row);
        if (!seen.has(id)) group.exactCounts[source]++;
        seen.add(id);
      } else if (row.timestamp) {
        const time = String(row.timestamp);
        if (!group.timed.has(time)) group.timed.set(time,{rows:[[],[]],ids:0});
        group.timed.get(time).rows[source].push(row);
        group.exactCounts[source]++;
      } else group.legacy[source].push(row);
    }
  }
  for (const row of identified.values()) {
    const group = bucket(row);
    group.ids.push(row);
    const timed = group.timed.get(String(row.timestamp));
    if (timed) timed.ids++;
  }
  const result = [];
  for (const group of buckets.values()) {
    let exact = group.ids.length;
    for (const row of group.ids) result.push(row);
    for (const {rows,ids} of group.timed.values()) {
      const longest = rows[0].length > rows[1].length ? rows[0] : rows[1];
      for (const row of longest.slice(ids)) { result.push(row); exact++; }
    }
    // Only unmatched, unidentified rows can add to the combined count.
    const leftovers = group.legacy.map((rows,i) => rows.slice(Math.max(0,exact-group.exactCounts[i])));
    const longest = leftovers[0].length > leftovers[1].length ? leftovers[0] : leftovers[1];
    for (const row of longest) result.push(row);
  }
  return result;
}

export function makeDashboardBackup(state) {
  const histories = {...(state.username ? {[state.username.toLowerCase()]:[]} : {}), ...state.histories};
  const counts = Object.fromEntries(Object.entries(histories).map(([owner, rows]) => [owner, rows.length]));
  return {...state,histories,backupVersion: 2, exportedAt: new Date().toISOString(),
    submissionCount: Object.values(counts).reduce((a,b) => a+b, 0), submissionCountsByAccount: counts};
}

export function readSubmissionBackup(input, currentUser) {
  const owner = (currentUser || input?.username || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(owner) || Object.hasOwn(Object.prototype,owner)) throw Error('Connect the LeetCode username for this backup first.');
  const key = Object.keys(input?.histories || {}).find(k => k.toLowerCase() === owner);
  const raw = key ? input.histories[key] : Array.isArray(input) ? input : input?.submissions;
  if (!Array.isArray(raw)) throw Error('This file contains no submission history for '+owner+'.');
  if (!key && input?.username && input.username.toLowerCase() !== owner) throw Error('This submission file belongs to another account.');
  const rows = raw.length ? normalizeHistory(raw) : [];
  if (key && input.backupVersion === 2 && input.submissionCountsByAccount?.[key] !== rows.length) throw Error('The saved count does not match the records in this file.');
  const checkpoint = key && input.historySync?.[key];
  const head = checkpoint?.feedHead;
  const verified = typeof head === 'string' && rows.some(row => row.id === head);
  return {owner, rows, checkpoint: verified ? {feedHead:head,lastSyncedAt:Number(checkpoint.lastSyncedAt)||0} : {}};
}

export async function syncSubmissionFeed({owner, records, checkpoint, request, levels, report, commit}) {
  const session = await request();
  if (!session.connected || session.username?.toLowerCase() !== owner) throw Error('Connect the private LeetCode session for '+owner+' to sync.');
  let rows = records;
  const knownIds = new Set(records.map(row => row.id));
  let boundary = checkpoint?.feedHead && knownIds.has(checkpoint.feedHead) ? checkpoint.feedHead : '';
  const resume = checkpoint?.resume;
  let continued = !!(resume && knownIds.has(resume.head) && Number.isSafeInteger(resume.offset) &&
    resume.offset > 0 && resume.offset < 100000 && typeof resume.cursor === 'string');
  let cursor = continued ? resume.cursor : '', head = continued ? resume.head : '', offset = continued ? resume.offset : 0;
  let retryFromStart = continued, checked = 0;
  const visited = new Set();
  while (true) {
    const query = new URLSearchParams({offset:String(offset), cursor});
    let page;
    try { page = await request('/feed?'+query,'POST'); }
    catch (error) {
      if (!retryFromStart || error.feedUnavailable || error.stopSync) throw error;
      // A provider cursor can expire between sessions. Retain all saved rows.
      retryFromStart = false; continued = false; offset = 0; cursor = ''; head = '';
      continue;
    }
    retryFromStart = false;
    if (page.username?.toLowerCase() !== owner) throw Error('Account changed during sync.');
    if (!Array.isArray(page.submissions) || (page.hasNext && !page.submissions.length)) throw Error('LeetCode returned an incomplete page. Retry the sync.');
    let reached = false;
    const fresh = [];
    for (const item of page.submissions) {
      const id = String(item.id ?? '');
      if (!/^\d+$/.test(id)) throw Error('LeetCode returned a submission without a valid ID.');
      if (!head) head = id;
      if (id === boundary) { reached = true; break; }
      if (visited.has(id)) continue;
      visited.add(id);
      fresh.push({...item,id,difficulty:levels[item.titleSlug] || 'Unknown'});
    }
    if (fresh.length) rows = mergeSubmissions(rows,normalizeHistory(fresh));
    checked += fresh.length;
    report('Checking LeetCode history · '+checked+' attempts read.');
    if (reached || !page.hasNext) {
      await commit(rows,{feedHead:head || boundary,lastSyncedAt:Math.floor(Date.now()/1000)});
      if (!continued) break;
      // Check the newest page once more for attempts made during an interruption.
      continued = false; boundary = head; head = ''; offset = 0; cursor = ''; visited.clear();
      continue;
    }
    if (!fresh.length || offset + page.submissions.length >= 100000) throw Error('Could not finish paging through submissions. Previous progress is kept.');
    offset += page.submissions.length;
    cursor = String(page.cursor || '');
    await commit(rows,{feedHead:boundary,lastSyncedAt:checkpoint?.lastSyncedAt || 0,resume:{head,offset,cursor}});
  }
  report('History synced. '+rows.length+' saved submission records for '+owner+'.');
}

// Read the authenticated history for each solved or previously saved problem.
export async function syncKnownProblems({owner, records, checkpoint = {}, levels, report, request, commit, pause = ms=>new Promise(resolve=>setTimeout(resolve,ms))}) {
  const identity = await request();
  if (!identity.connected || identity.username?.toLowerCase() !== owner) throw Error('Connect the private session for '+owner+' in Accounts.');
  const solved = await request('/difficulties','POST');
  if (!solved || typeof solved !== 'object' || Array.isArray(solved)) throw Error('LeetCode did not return the solved problem list.');
  const slugs = new Set([...Object.keys(solved), ...records.map(row=>row.titleSlug)]);
  const checked = {...checkpoint.knownProblemTimes};
  let rows = records;
  for (const slug of slugs) {
    const previousTime = checked[slug] || 0;
    const incoming = [];
    for (let offset=0;;offset+=20) {
      if (offset >= 100000) throw Error('LeetCode history exceeded the page limit.');
      const page = await request('/submissions?offset='+offset+'&slug='+encodeURIComponent(slug),'POST');
      if (page.username?.toLowerCase() !== owner) throw Error('Account changed during sync.');
      if (!Array.isArray(page.submissions) || (page.hasNext && !page.submissions.length)) throw Error('Incomplete LeetCode history page.');
      const batch = page.submissions.length ? normalizeHistory(page.submissions.map(item=>({...item,difficulty:solved[slug] || levels[slug] || 'Unknown'}))) : [];
      for (const row of batch) {
        if (row.titleSlug !== slug || !row.timestamp) throw Error('Unexpected LeetCode history row.');
        if (row.timestamp >= previousTime) incoming.push(row);
      }
      if (!page.hasNext || batch.some(row=>row.timestamp < previousTime)) break;
      await pause(300);
    }
    if (incoming.length) {
      rows = mergeSubmissions(rows,incoming);
      checked[slug] = incoming.reduce((latest,row)=>Math.max(latest,row.timestamp),previousTime);
      await commit(rows,{...checkpoint,knownProblemTimes:{...checked}});
    }
    report('Checking solved and saved problems · '+rows.length+' submission records saved.');
    await pause(160);
  }
  const message = 'Synced solved and previously saved problems. '+rows.length+' records saved for '+owner+'. Attempts on other problems may be missing.';
  report(message);
  return message;
}
