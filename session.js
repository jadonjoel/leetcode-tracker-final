function createSessionRoute(){
let session=null;
let revision=0;
const identityQuery = {query:'query { userStatus { isSignedIn username } }'};
async function upstream(path, auth, body) {
  let response;
  try {
    response = await fetch('https://leetcode.com'+path, {
      method:body ? 'POST' : 'GET',
      redirect:'manual',
      headers:{'Content-Type':'application/json', Referer:'https://leetcode.com/', 'X-CSRFToken':auth.csrf,
        Cookie:`LEETCODE_SESSION=${auth.token}; csrftoken=${auth.csrf}`},
      ...(body ? {body:JSON.stringify(body)} : {}),
      signal:AbortSignal.timeout(20000),
    });
  } catch {
    throw Error('Could not reach LeetCode. Try again later.');
  }
  const challenge = response.headers?.get('cf-mitigated') === 'challenge';
  if (!response.ok || challenge) {
    const status = response.status;
    let error = Error(`LeetCode could not return this data (HTTP ${status}). Your saved history is kept.`);
    if (challenge || status === 403) {
      const operation = body === identityQuery ? 'the session check' : body ? 'per-problem submission history' :
        path === '/api/problems/all/' ? 'the solved-problem list' : 'the full submission feed';
      error = Object.assign(Error(`LeetCode blocked access to ${operation}. Try again later or import a submission backup in Accounts.`), {code:'leetcode_access_restricted'});
    } else if (status === 401 || (status >= 300 && status < 400)) {
      error = expiredSession();
    } else if (status === 429) {
      error = Object.assign(Error('LeetCode is rate limiting sync. Try again later. Your saved history is kept.'), {code:'leetcode_rate_limited'});
    }
    throw Object.assign(error, {status, challenge});
  }
  try { return await response.json(); }
  catch { throw Error('LeetCode returned an unexpected response. Try again later.'); }
}
function expiredSession() {
  return Object.assign(Error('Sign in at leetcode.com, then reconnect in Accounts with fresh LEETCODE_SESSION and csrftoken values.'), {code:'session_expired'});
}
async function route(req,res,url){if(!url.pathname.startsWith('/api/session'))return false;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');const host=req.headers.host,protocol=req.headers['x-forwarded-proto']?.split(',')[0]||'http';const localHosts=['127.0.0.1:3000','localhost:3000'];const origin=req.headers.origin;if((!localHosts.includes(host)&&!(process.env.VERCEL==='1'&&host&&(!origin||origin===`${protocol}://${host}`)))||(origin&&origin!==`http://${host}`&&origin!==`https://${host}`)||req.headers['x-loop-request']!=='1'){res.writeHead(403);res.end(JSON.stringify({error:'Only requests from this dashboard are allowed.'}));return true}try{if(url.pathname==='/api/session'&&req.method==='GET'){res.end(JSON.stringify({connected:!!session,username:session?.username}));return true}if(url.pathname==='/api/session'&&req.method==='DELETE'){revision++;session=null;res.end('{}');return true}if(url.pathname==='/api/session'&&req.method==='POST'){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw Error('Cookie input is too long.')}const values=JSON.parse(raw);raw='';if(![values.token,values.csrf].every(v=>typeof v==='string'&&/^[A-Za-z0-9_.%~+=/-]{10,12000}$/.test(v)))throw Error('Paste only the cookie values, without names, quotes, or semicolons.');if(values.username!==undefined && (typeof values.username!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(values.username)))throw Error('Enter a valid LeetCode username.');const version=++revision;session=null;const auth={token:values.token,csrf:values.csrf};const result=await upstream('/graphql/',auth,identityQuery);if(!result.data?.userStatus?.isSignedIn)throw expiredSession();if(values.username && result.data.userStatus.username?.toLowerCase()!==values.username.toLowerCase())throw Error('These cookies belong to a different username. Check the username and cookie values.');if(version!==revision)throw Error('Connection cancelled.');session={...auth,username:result.data.userStatus.username};res.end(JSON.stringify({connected:true,username:session.username}));return true}if(url.pathname==='/api/session/submissions'&&req.method==='POST'){const auth=session;if(!auth)throw Error('Connect your session first.');const offset=Number(url.searchParams.get('offset')||0);if(!Number.isInteger(offset)||offset<0||offset>100000)throw Error('Invalid submission offset.');const slug=url.searchParams.get('slug');if(!slug||!/^[a-z0-9-]+$/.test(slug))throw Error('Choose a valid problem.');const result=await upstream('/graphql/',auth,{query:'query History($offset:Int!,$slug:String!){questionSubmissionList(offset:$offset,limit:20,questionSlug:$slug){hasNext submissions{id timestamp statusDisplay}}}',variables:{offset,slug}});if(session!==auth)throw Error('Session disconnected.');const page=result.data?.questionSubmissionList;if(!Array.isArray(page?.submissions))throw Error('LeetCode could not return problem history. Your existing history has been preserved.');res.end(JSON.stringify({username:auth.username,hasNext:!!page.hasNext,submissions:page.submissions.map(s=>({id:s.id,titleSlug:slug,timestamp:s.timestamp,status:s.statusDisplay}))}));return true}if(url.pathname==='/api/session/feed'&&req.method==='POST'){
const offset = Number(url.searchParams.get('offset') || 0);
const cursor = url.searchParams.get('cursor') || '';
if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000 || cursor.length > 4096) throw Error('Invalid submission page.');
const auth = session;
if (!auth) throw Error('Connect your LeetCode session.');
const owner = auth.username;
const params = new URLSearchParams({offset:String(offset),limit:'20',lastkey:cursor});
let page;
try {
  page = await upstream('/api/submissions/?'+params,auth);
} catch (error) {
  if (error.challenge || ![403,404,405].includes(error.status)) throw error;
  if (error.status === 403) {
    const identity = await upstream('/graphql/',auth,identityQuery);
    const user = identity.data?.userStatus;
    if (user?.isSignedIn === false) throw expiredSession();
    if (user?.isSignedIn !== true || user.username?.toLowerCase() !== owner.toLowerCase()) throw error;
  }
  if (session !== auth) throw Error('Session disconnected.');
  throw Object.assign(Error('LeetCode did not make the full submission feed available.'), {code:'submission_feed_unavailable'});
}
if (session !== auth) throw Error('Session disconnected.');
if (!Array.isArray(page.submissions_dump) || typeof page.has_next !== 'boolean') throw Error('LeetCode could not return your submission history. Reconnect and retry.');
const response = {username:owner,hasNext:page.has_next,cursor:page.last_key || '',
  submissions:page.submissions_dump.map(s=>({id:s.id,titleSlug:s.title_slug,timestamp:s.timestamp,status:s.status_display}))};
res.end(JSON.stringify(response));return true;
}
if(url.pathname==='/api/session/difficulties'&&req.method==='POST'){const auth=session;if(!auth)throw Error('Connect your session first.');const result=await upstream('/api/problems/all/',auth);if(session!==auth)throw Error('Session disconnected.');if(!Array.isArray(result.stat_status_pairs))throw Error('Problem difficulty data is unavailable.');res.end(JSON.stringify(Object.fromEntries(result.stat_status_pairs.filter(p=>p.status==='ac').map(p=>[p.stat.question__title_slug,['','Easy','Medium','Hard'][p.difficulty.level]]))));return true}res.writeHead(404);res.end('{}');}catch(e){res.writeHead(400);res.end(JSON.stringify({error:e instanceof SyntaxError?'Invalid request.':e.message,...(e.code?{code:e.code}:{})}));}return true}

return route;
}
const primaryRoute=createSessionRoute();
const imports=new Map();
export async function sessionRoute(req,res,url){
  if(!url.pathname.startsWith('/api/session/import'))return primaryRoute(req,res,url);
  const match=url.pathname.match(/^\/api\/session\/import\/([a-f0-9-]{36})(\/.*)?$/);
  if(!match){res.writeHead(404);res.end('{}');return true;}
  const now=Date.now();
  for(const [id,value] of imports)if(now-value.used>30*60*1000)imports.delete(id);
  const [,id,suffix='']=match;
  let entry=imports.get(id);
  if(!entry && req.method==='POST' && !suffix && imports.size<20){
    entry={route:createSessionRoute(),used:now};imports.set(id,entry);
  }
  if(!entry){res.writeHead(400,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'Import connection expired. Start the import again.'}));return true;}
  entry.used=now;
  const target=new URL(url);target.pathname='/api/session'+suffix;
  // Require an explicit username for imports, and apply the same local-origin checks.
  const request=suffix || req.method!=='POST' ? req : {
    headers:req.headers,method:req.method,
    async *[Symbol.asyncIterator](){
      let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw Error('Cookie input is too long.');}
      const values=JSON.parse(raw);
      if(typeof values.username!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(values.username))throw Error('Enter a valid LeetCode username.');
      yield JSON.stringify(values);
    }
  };
  try{return await entry.route(request,res,target);}
  finally{if(!suffix && (req.method==='DELETE' || (req.method==='POST' && !await isConnected(entry))))imports.delete(id);}
}
async function isConnected(entry){
  let connected=false;
  await entry.route({headers:{host:'localhost:3000','x-loop-request':'1'},method:'GET'},
    {setHeader(){},writeHead(){},end(raw){connected=JSON.parse(raw).connected===true;}},new URL('http://localhost:3000/api/session'));
  return connected;
}
