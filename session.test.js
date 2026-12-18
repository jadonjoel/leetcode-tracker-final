import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionRoute} from './session.js';
async function call(headers,method='GET'){let status=200,body;const res={setHeader(){},writeHead(s){status=s},end(s){body=JSON.parse(s)}};await sessionRoute({headers,method},res,new URL('http://localhost:3000/api/session'));return {status,body}}
test('session blocks foreign origins and untrusted hosts',async()=>{assert.equal((await call({host:'localhost:3000',origin:'https://evil.example','x-loop-request':'1'})).status,403);assert.equal((await call({host:'evil.example','x-loop-request':'1'})).status,403);assert.equal((await call({host:'localhost:3000'})).status,403)});
test('local status never exposes cookies and disconnect works',async()=>{const h={host:'localhost:3000','x-loop-request':'1'};assert.deepEqual((await call(h)).body,{connected:false});assert.equal((await call(h,'DELETE')).status,200)});

test('sync reads solved problems and paginated GraphQL history',async()=>{const original=global.fetch;const calls=[];global.fetch=async(url,options)=>{calls.push({url,body:options.body?JSON.parse(options.body):null});return {ok:true,json:async()=>url.endsWith('/api/problems/all/')?{stat_status_pairs:[{status:'ac',stat:{question__title_slug:'two-sum'},difficulty:{level:1}},{status:null,stat:{question__title_slug:'other'},difficulty:{level:2}}]}:JSON.parse(options.body).query.includes('userStatus')?{data:{userStatus:{isSignedIn:true,username:'test'}}}:{data:{questionSubmissionList:{hasNext:true,submissions:[{id:'1',timestamp:'1234567890',statusDisplay:'Accepted'}]}}}}};const headers={host:'localhost:3000','x-loop-request':'1'};async function invoke(path,body){let out;const req={headers,method:'POST',async *[Symbol.asyncIterator](){yield JSON.stringify(body)}};await sessionRoute(req,{setHeader(){},writeHead(){},end(v){out=JSON.parse(v)}},new URL('http://localhost:3000/api/session'+path));return out}try{await invoke('',{token:'test-token-123',csrf:'test-csrf-123'});assert.deepEqual(await invoke('/difficulties'),{'two-sum':'Easy'});const page=await invoke('/submissions?offset=20&slug=two-sum');assert.equal(page.hasNext,true);assert.deepEqual(page.submissions[0],{id:'1',titleSlug:'two-sum',timestamp:'1234567890',status:'Accepted'});assert.deepEqual(calls.at(-1).body.variables,{offset:20,slug:'two-sum'});assert.ok(calls.at(-1).url.endsWith('/graphql/'));}finally{global.fetch=original;await call(headers,'DELETE')}});

test('a submission feed refusal is eligible for fallback only after verified identity', async () => {
  const headers = {host:'localhost:3000','x-loop-request':'1'};
  const originalFetch = global.fetch;
  let feedResponse, identityResponse, requests;
  const signedIn = () => Response.json({data:{userStatus:{isSignedIn:true,username:'test'}}});
  global.fetch = async url => {
    const path = new URL(url).pathname;
    if (path === '/api/problems/all/') return new Response(null,{status:403});
    const feed = path === '/api/submissions/';
    requests.push(feed ? 'feed' : 'identity');
    return feed ? feedResponse() : identityResponse();
  };
  async function post(path='', input={}) {
    let status = 200, body;
    const request = {headers,method:'POST',async *[Symbol.asyncIterator]() { yield JSON.stringify(input); }};
    const response = {setHeader(){},writeHead(value){status=value;},end(value){body=JSON.parse(value);}};
    await sessionRoute(request,response,new URL('http://localhost:3000/api/session'+path));
    return {status,body};
  }
  try {
    requests = [];
    identityResponse = signedIn;
    assert.equal((await post('',{token:'test-token-123',csrf:'test-csrf-123'})).body.connected,true);

    requests = [];
    feedResponse = () => new Response(null,{status:403});
    assert.equal((await post('/feed')).body.code,'submission_feed_unavailable');
    assert.deepEqual(requests,['feed','identity']);
    const blockedSolvedList = (await post('/difficulties')).body;
    assert.equal(blockedSolvedList.code,'leetcode_access_restricted');
    assert.match(blockedSolvedList.error,/solved-problem list/);

    identityResponse = () => Response.json({data:{userStatus:{isSignedIn:false}}});
    assert.equal((await post('/feed')).body.code,'session_expired');

    identityResponse = () => new Response(null,{status:403});
    const blockedIdentity = (await post('/feed')).body;
    assert.equal(blockedIdentity.code,'leetcode_access_restricted');
    assert.match(blockedIdentity.error,/session check/);

    requests = [];
    feedResponse = () => new Response(null,{status:403,headers:{'cf-mitigated':'challenge'}});
    const blockedFeed = (await post('/feed')).body;
    assert.equal(blockedFeed.code,'leetcode_access_restricted');
    assert.match(blockedFeed.error,/full submission feed/);
    assert.deepEqual(requests,['feed']);

    requests = [];
    feedResponse = () => new Response(null,{status:429});
    assert.equal((await post('/feed')).body.code,'leetcode_rate_limited');
    assert.deepEqual(requests,['feed']);
  } finally {
    global.fetch = originalFetch;
    await call(headers,'DELETE');
  }
});

test('another account import verifies username, isolates cookies, and disconnects independently', async () => {
  const original=global.fetch;
  const headers={host:'localhost:3000','x-loop-request':'1'};
  const id='12345678-1234-1234-1234-123456789abc';
  let calls=0;
  global.fetch=async (url,options)=>{
    calls++;
    const owner=options.headers.Cookie.includes('friend-token')?'friend':'main';
    if(new URL(url).pathname==='/api/problems/all/')return Response.json({stat_status_pairs:[{status:'ac',stat:{question__title_slug:owner+'-problem'},difficulty:{level:1}}]});
    return Response.json({data:{userStatus:{isSignedIn:true,username:owner}}});
  };
  async function invoke(path='',method='GET',values={},requestHeaders=headers){
    let status=200,body;
    await sessionRoute({headers:requestHeaders,method,async *[Symbol.asyncIterator](){yield JSON.stringify(values);}},
      {setHeader(){},writeHead(value){status=value;},end(value){body=JSON.parse(value);}},new URL('http://localhost:3000/api/session'+path));
    return {status,body};
  }
  try{
    await invoke('','POST',{token:'main-token-123',csrf:'main-csrf-123'});
    const before=calls;
    assert.equal((await invoke('/import/'+id,'POST',{username:'friend',token:'friend-token-123',csrf:'friend-csrf-123'},{...headers,origin:'https://evil.example'})).status,403);
    assert.equal(calls,before);
    const mismatch=await invoke('/import/'+id,'POST',{username:'someone-else',token:'friend-token-123',csrf:'friend-csrf-123'});
    assert.match(mismatch.body.error,/different username/);
    assert.equal((await invoke('/import/'+id)).body.connected,undefined);
    assert.equal((await invoke('/import/'+id,'POST',{token:'friend-token-123',csrf:'friend-csrf-123'})).status,400);
    assert.equal((await invoke('/import/'+id,'POST',{username:'Friend',token:'friend-token-123',csrf:'friend-csrf-123'})).body.username,'friend');
    assert.deepEqual((await invoke('/import/'+id+'/difficulties','POST')).body,{'friend-problem':'Easy'});
    assert.equal((await invoke()).body.username,'main');
    assert.deepEqual((await invoke('/difficulties','POST')).body,{'main-problem':'Easy'});
    assert.ok(!JSON.stringify((await invoke('/import/'+id)).body).includes('friend-token'));
    await invoke('/import/'+id,'DELETE');
    assert.equal((await invoke('/import/'+id)).status,400);
    assert.equal((await invoke()).body.username,'main');
  }finally{global.fetch=original;await call(headers,'DELETE');}
});
