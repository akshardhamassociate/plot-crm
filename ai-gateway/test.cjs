const fs=require('fs'),vm=require('vm');
const src=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'Code.gs'),'utf8');
function make(props, responder){
  const rows=[], cache={}, calls=[];
  const ctx={console:{log(){},warn(){},error(){}},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>props[k]=v})},
    ContentService:{MimeType:{JSON:'j'},createTextOutput:s=>({s,setMimeType(){return this}})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    CacheService:{getScriptCache:()=>({get:k=>cache[k]??null,put:(k,v)=>cache[k]=v})},
    Utilities:{formatDate:()=>'2026-12-01',sleep(){},base64EncodeWebSafe:s=>'h'+String(s),computeDigest:(a,s)=>s,DigestAlgorithm:{}},
    SpreadsheetApp:{openById:()=>({getSheetByName:()=>({appendRow:r=>rows.push(r)})})},
    UrlFetchApp:{fetch:(url,o)=>{calls.push({url,body:JSON.parse(o.payload),headers:o.headers});const [code,body]=responder(calls.length,url,JSON.parse(o.payload));return {getResponseCode:()=>code,getContentText:()=>typeof body==='string'?body:JSON.stringify(body)}}}};
  vm.createContext(ctx);vm.runInContext(src,ctx);
  const post=o=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(o)}}).s);
  return {post,rows,calls,ctx};
}
const P={TEAM_ACCESS_CODE:'akd123',GEMINI_API_KEY:'k',LOG_SHEET_ID:'x',DAILY_LIMIT_PER_USER:'3'};
const good={short:'Namaste ji',medium:'m',detailed:'d'};
const gem=t=>({candidates:[{content:{parts:[{text:t}]}}]});
const A=require('assert');
// bad code
let g=make({...P},()=>[200,gem(JSON.stringify(good))]);
A.equal(g.post({action:'rewrite',accessCode:'no',user:'K',payload:{text:'x'}}).error,'Access code galat hai. Sahi code daalein.');
A.equal(g.post({action:'ping',accessCode:'akd123',user:''}).ok,false);
A.equal(g.post({action:'ping',accessCode:'akd123',user:'K'}).ok,true);
A.match(g.post({action:'crm_plan',accessCode:'akd123',user:'K'}).error,/Phase 3/);
A.match(g.post({action:'rewrite',accessCode:'akd123',user:'K',payload:{text:'  '}}).error,/likho/);
// success + prompt content
let r=g.post({action:'rewrite',accessCode:'akd123',user:'Kamna',tool:'quick-message',payload:{text:'main aaj chhutti pe',language:'hindi',recipient:'office',type:'leave',emoji:true,recipientName:'Sharma'}});
A.deepEqual(r,{ok:true,data:good});
const b=g.calls.at(-1).body;
A.ok(b.systemInstruction.parts[0].text.includes('Devanagari script ONLY'));
A.ok(b.systemInstruction.parts[0].text.includes('Sender name: Kamna'));
A.ok(b.systemInstruction.parts[0].text.includes('Sharma ji'));
A.equal(b.generationConfig.responseMimeType,'application/json');
A.equal(b.generationConfig.thinkingConfig.thinkingBudget,0);
A.equal(g.calls.at(-1).headers['x-goog-api-key'],'k');
A.ok(!g.calls.at(-1).url.includes('key='));
// rate limit 3 (1 rewrite already counted, failed-validation empty text didn't hit limit)
g.post({action:'rewrite',accessCode:'akd123',user:'Kamna',payload:{text:'a'}});g.post({action:'rewrite',accessCode:'akd123',user:'kamna',payload:{text:'a'}});
A.match(g.post({action:'rewrite',accessCode:'akd123',user:'Kamna',payload:{text:'a'}}).error,/limit/);
// log rows
A.equal(g.rows.length,9); A.equal(g.rows[5][1],'Kamna'); A.equal(g.rows[5][6],'ok'); A.match(g.rows[0][6],/^error/);
// bad JSON then good → retry
g=make({...P},n=>[200,gem(n===1?'not json':'```json\n'+JSON.stringify(good)+'\n```')]);
A.equal(g.post({action:'rewrite',accessCode:'akd123',user:'K',payload:{text:'a'}}).ok,true); A.equal(g.calls.length,2);
// busy: 503,503 then fallback model
g=make({...P},n=>n<3?[503,'overloaded']:[200,gem(JSON.stringify(good))]);
A.equal(g.post({action:'rewrite',accessCode:'akd123',user:'K',payload:{text:'a'}}).ok,true);
A.ok(g.calls[2].url.includes('gemini-2.0-flash'));
// hard error → friendly msg, real error in log
g=make({...P},()=>[400,'API key not valid']);
r=g.post({action:'rewrite',accessCode:'akd123',user:'K',payload:{text:'a'}});
A.equal(r.error,'AI abhi busy hai, 1 minute baad try karein.'); A.match(g.rows[0][6],/API key not valid/); A.equal(r._log,undefined);
// claude provider
g=make({...P,AI_PROVIDER:'claude',CLAUDE_API_KEY:'c'},()=>[200,{content:[{type:'text',text:JSON.stringify(good)}]}]);
A.equal(g.post({action:'rewrite',accessCode:'akd123',user:'K',payload:{text:'a'}}).ok,true);
A.equal(g.calls[0].body.model,'claude-haiku-5-5'); A.equal(g.calls[0].headers['x-api-key'],'c'); A.match(g.calls[0].body.system,/ONLY one valid JSON/);
// no access code configured → reject
g=make({GEMINI_API_KEY:'k',LOG_SHEET_ID:'x'},()=>[200,gem('{}')]);
A.equal(g.post({action:'ping',accessCode:'',user:'K'}).ok,false);
console.log('gateway tests OK');
// Firebase idt instead of access code
{
 let n=0;
 const g2=make({...P},(i,url)=>url.includes('identitytoolkit')?[200,{users:[{email:'Rupesh@x.com'}]}]:[200,gem(JSON.stringify(good))]);
 A.equal(g2.post({action:'rewrite',idt:'tok',user:'Rupesh',payload:{text:'a'}}).ok,true);
 A.equal(g2.post({action:'ping',idt:'tok',user:''}).ok,true);   // naam email se
 A.equal(g2.rows[1][1],'rupesh');
 const g3=make({...P},(i,url)=>url.includes('identitytoolkit')?[400,'bad']:[200,gem('{}')]);
 A.match(g3.post({action:'ping',idt:'bad',user:'X'}).error,/Login purana/);
 A.equal(g3.post({action:'ping',idt:'bad',accessCode:'akd123',user:'X'}).ok,true);   // code fallback
 console.log('idt tests OK');
}
// ── Phase 2A: crm_draft + crm_reply_analyze ──
{
 const idtOk=(i,url)=>url.includes('identitytoolkit')?[200,{users:[{email:'k@x.com'}]}]:null;
 const C={name:'Ramesh Sharma',type:'Agent/Partner',status:'warm',statusLabel:'Prospect',colony:'Vinayak Residency',lineOfAction:'Raghavendra se milwana',history:[{date:'2026-11-28',purpose:'Plot',response:'2 din baad',out:'think'}]};
 // draft
 let g=make({...P},(i,url,b)=>idtOk(i,url)||[200,gem(JSON.stringify(good))]);
 let r=g.post({action:'crm_draft',idt:'t',user:'K',payload:{contact:C}});
 A.deepEqual(r,{ok:true,data:good});
 let sys=g.calls.at(-1).body.systemInstruction.parts[0].text;
 A.ok(sys.includes('Ramesh Sharma')&&sys.includes('Prospect')&&sys.includes('Raghavendra se milwana'),'contact in prompt');
 A.ok(sys.includes('Do not mention or guess any price'),'no price rule');
 A.ok(!sys.includes('Call was not picked'));
 g.post({action:'crm_draft',idt:'t',user:'K',payload:{contact:C,outcome:'nopick'}});
 A.ok(g.calls.at(-1).body.systemInstruction.parts[0].text.includes('Call was not picked'),'nopick hint');
 A.equal(g.post({action:'crm_draft',idt:'t',user:'K',payload:{contact:{}}}).error,'Lead ka naam nahi mila.');
 // reply analyze
 const ans=o=>(i,url)=>idtOk(i,url)||[200,gem(JSON.stringify(Object.assign({summary:'Interested hai',sentiment:'positive',suggestedStatus:'hot',nextDays:2,nextAction:'Site visit',draft:'Dhanyavaad ji'},o)))];
 g=make({...P},ans({}));
 A.equal(g.post({action:'crm_reply_analyze',idt:'t',user:'K',payload:{contact:C,reply:'  '}}).error,'Customer ka reply paste karo.');
 r=g.post({action:'crm_reply_analyze',idt:'t',user:'K',payload:{contact:C,reply:'x'.repeat(5000)}});
 A.equal(r.ok,true); A.deepEqual(r.data,{summary:'Interested hai',sentiment:'positive',suggestedStatus:'hot',nextDate:'2026-12-03',nextAction:'Site visit',draft:'Dhanyavaad ji'});
 const um=g.calls.at(-1).body.contents[0].parts[0].text; A.ok(um.includes('x'.repeat(3000))&&!um.includes('x'.repeat(3001)),'reply sliced to 3000');
 g=make({...P},ans({suggestedStatus:'super',nextDays:90,sentiment:'angry'}));
 r=g.post({action:'crm_reply_analyze',idt:'t',user:'K',payload:{contact:C,reply:'nahi chahiye'}}).data;
 A.equal(r.suggestedStatus,''); A.equal(r.nextDate,'2027-01-30'); A.equal(r.sentiment,'neutral');
 g=make({...P},ans({nextDays:null}));
 A.equal(g.post({action:'crm_reply_analyze',idt:'t',user:'K',payload:{contact:C,reply:'ok'}}).data.nextDate,'');
 console.log('crm tests OK');
}
// ── Story Maker: story_create ──
{
 const idtOk=(i,url)=>url.includes('identitytoolkit')?[200,{users:[{email:'k@x.com'}]}]:null;
 const S={title:'Sutradhar',diagnosis:{current:'Shak',barrier:'Bharosa nahi',strategy:'Customer Transformation Story'},story:'एक बार की बात है…',summary:'Do line',tags:['referrer','bharosa','a','b','c','d','e']};
 const base={audience:'agent',situation:'Log site dekhne nahi aa rahe',goal:'Site visit pe aayein',length:'5m',style:'logical'};
 let g=make({...P,DAILY_LIMIT_PER_USER:'50'},(i,url)=>idtOk(i,url)||[200,gem(JSON.stringify(S))]);
 let r=g.post({action:'story_create',idt:'t',user:'K',payload:Object.assign({},base,{favorites:[{title:'Fav One',text:'f'.repeat(5000)},{title:'F2',text:'x'},{title:'F3',text:'y'},{title:'F4',text:'z'}]})});
 A.equal(r.ok,true); A.equal(r.data.title,'Sutradhar'); A.equal(r.data.diagnosis.barrier,'Bharosa nahi'); A.equal(r.data.story,'एक बार की बात है…');
 A.ok(Array.isArray(r.data.tags)&&r.data.tags.length===6,'tags max 6');
 const body=g.calls.at(-1).body, sys=body.systemInstruction.parts[0].text;
 ['Akshardham Associates','Character → Goal → Conflict','about 650 words','Devanagari','Fav One','LOGICAL'].forEach(k=>A.ok(sys.includes(k),'prompt has '+k));
 A.ok(!sys.includes('F4'),'max 3 favourites'); A.ok(!sys.includes('f'.repeat(1201)),'favourite sliced 1200');
 A.ok(body.generationConfig.maxOutputTokens>=8192,'long story tokens');
 g.post({action:'story_create',idt:'t',user:'K',payload:Object.assign({},base,{style:'weird'})});
 A.ok(g.calls.at(-1).body.systemInstruction.parts[0].text.includes('EMOTIONAL'),'unknown style → emotional');
 A.equal(g.post({action:'story_create',idt:'t',user:'K',payload:Object.assign({},base,{situation:' '})}).error,'Situation likho — kya atka hai.');
 A.equal(g.post({action:'story_create',idt:'t',user:'K',payload:Object.assign({},base,{goal:''})}).error,'CTA likho — kahani ke ant mein kya karne ko kahein.');
 console.log('story tests OK');
}
// ── Story Maker ext: full ASOS lists, desired line, refine ──
{
 const idtOk=(i,url)=>url.includes('identitytoolkit')?[200,{users:[{email:'k@x.com'}]}]:null;
 const S={title:'T',diagnosis:{current:'c',desired:'Bharosa ho jaaye',barrier:'b',strategy:'s'},story:'कहानी',summary:'x',tags:[]};
 const base={audience:'customer',situation:'s',goal:'g',length:'1m',style:'emotional'};
 let g=make({...P,DAILY_LIMIT_PER_USER:'50'},(i,url)=>idtOk(i,url)||[200,gem(JSON.stringify(S))]);
 let r=g.post({action:'story_create',idt:'t',user:'K',payload:base});
 A.equal(r.data.diagnosis.desired,'Bharosa ho jaaye');
 let sys=g.calls.at(-1).body.systemInstruction.parts[0].text;
 ['Identity','Curiosity Gap','Commitment & Consistency','Mental Simulation','Peak-End Effect','Future Self Visualization','Ownership','Status','Meaning','Purpose'].forEach(k=>A.ok(sys.includes(k),'principle '+k));
 ['Founder Story','Customer Transformation Story','Failure Story','Objection Story','Metaphor Story','Analogy Story','Historical Story','Decision Story','Problem-Solution Story','Hero Journey'].forEach(k=>A.ok(sys.includes(k),'category '+k));
 A.ok(sys.includes('"desired"'),'desired in output spec'); A.ok(!sys.includes('USER FEEDBACK'));
 g.post({action:'story_create',idt:'t',user:'K',payload:Object.assign({},base,{feedback:'Rural audience ke liye paperwork ka dar dikhao',prevDiagnosis:{current:'Purani soch',barrier:'Purani rukawat'}})});
 sys=g.calls.at(-1).body.systemInstruction.parts[0].text;
 A.ok(sys.includes('USER FEEDBACK')&&sys.includes('paperwork ka dar')&&sys.includes('Purani rukawat'),'refine prompt');
 console.log('story ext tests OK');
}
// ── story_log: Stories tab me upsert (AI limit me nahi gina jaata) ──
{
 const sheets={};
 function fakeSheet(){ const rows=[]; return { rows, appendRow:r=>rows.push(r.slice()), setFrozenRows(){}, getLastRow:()=>rows.length,
   getRange:(r,c,nr,nc)=>({ getValues:()=>rows.slice(r-1,r-1+nr).map(x=>x.slice(c-1,c-1+nc)), setValues:v=>{ v.forEach((row,i)=>{ rows[r-1+i]=row.slice(); }); } }) }; }
 const idtOk=(i,url)=>url.includes('identitytoolkit')?[200,{users:[{email:'k@x.com'}]}]:null;
 const g=make({...P,DAILY_LIMIT_PER_USER:'1'},(i,url)=>idtOk(i,url)||[200,gem('{}')]);
 g.ctx.SpreadsheetApp={openById:()=>({getSheetByName:n=>sheets[n]||null, insertSheet:n=>(sheets[n]=fakeSheet())})};
 const st={id:'s1',title:'सूत्रधार',text:'कहानी',status:'draft',audience:'agent',length:'5m',style:'emotional',situation:'=HYPERLINK("x")',goal:'judein',tags:['a','b'],diagnosis:{current:'c',desired:'d',barrier:'b',strategy:'s'},createdByName:'Rupesh Ji',createdAt:1,ts:2};
 let r=g.post({action:'story_log',idt:'t',user:'K',payload:{story:st}});
 A.equal(r.ok,true);
 const sh=sheets['Stories']; A.ok(sh,'Stories tab created'); A.equal(sh.rows[0][0],'Story ID'); A.equal(sh.rows.length,2);
 A.equal(sh.rows[1][0],'s1'); A.ok(sh.rows[1].includes('सूत्रधार')); A.ok(sh.rows[1].includes('Rupesh Ji'));
 A.ok(sh.rows[1].includes("'=HYPERLINK(\"x\")"),'formula-looking text escaped');
 r=g.post({action:'story_log',idt:'t',user:'K',payload:{story:Object.assign({},st,{status:'video',videoUrl:'https://youtu.be/a'})}});
 A.equal(r.ok,true,'2nd call not rate limited'); A.equal(sh.rows.length,2,'same id → same row');
 A.ok(sh.rows[1].includes('video')&&sh.rows[1].includes('https://youtu.be/a'),'row updated');
 g.post({action:'story_log',idt:'t',user:'K',payload:{story:Object.assign({},st,{id:'s2'})}}); A.equal(sh.rows.length,3,'new id → new row');
 A.equal(g.post({action:'story_log',idt:'t',user:'K',payload:{story:{title:'x'}}}).error,'Story ID nahi mili.');
 A.equal(g.post({action:'story_log',accessCode:'bad',user:'K',payload:{story:st}}).ok,false,'auth required');
 console.log('story_log tests OK');
}
// ── Meeting 2 (2026-12-03): do characters ki tulna, kaalpanik naam, apna draft, tag reuse ──
{
 const idtOk=(i,url)=>url.includes('identitytoolkit')?[200,{users:[{email:'k@x.com'}]}]:null;
 const S={title:'T',diagnosis:{},story:'कहानी',summary:'x',tags:[]};
 const base={audience:'customer',situation:'s',goal:'g',length:'1m',style:'emotional'};
 const g=make({...P,DAILY_LIMIT_PER_USER:'50'},(i,url)=>idtOk(i,url)||[200,gem(JSON.stringify(S))]);
 const sysOf=p=>{ g.post({action:'story_create',idt:'t',user:'K',payload:Object.assign({},base,p)}); return g.calls.at(-1).body.systemInstruction.parts[0].text; };
 let s=sysOf({});
 ['TWO-CHARACTER COMPARISON','FICTIONAL NAMES','TIME PERIOD','CHARACTER FIRST','SAY IT IS A STORY','Never exaggerate','intelligence','clichés','never generic','Business Result'].forEach(k=>A.ok(s.includes(k),'principle '+k));
 A.ok(!s.includes('OWN DRAFT')&&!s.includes('EXISTING TAGS'));
 A.ok(sysOf({style:'compare'}).includes('Style: TWO CHARACTERS'),'compare style');
 A.ok(!sysOf({incident:'Asli kissa'}).includes('change names only if asked'),'real names are always changed');
 s=sysOf({draft:'मेरा ड्राफ्ट '+'x'.repeat(9000)});
 A.ok(s.includes('OWN DRAFT')&&s.includes('मेरा ड्राफ्ट')&&!s.includes('x'.repeat(6001)),'draft used, capped');
 s=sysOf({knownTags:Array.from({length:60},(_,i)=>'tag'+i+'.')});
 A.ok(s.includes('EXISTING TAGS')&&s.includes('tag39.')&&!s.includes('tag40.'),'max 40 tags');
 console.log('story meeting-2 tests OK');
}
// ── 25 story principles: poori list, sahi ginti, aur likhne ke baad khud jaanch ──
{
 const src25=fs.readFileSync(require('path').join(__dirname,'Code.gs'),'utf8'), c={}; vm.createContext(c);
 vm.runInContext(src25.slice(src25.indexOf('const STORY_PLACES'),src25.indexOf('function actStoryCreate_'))+';this.S=STORY_SYSTEM;',c);
 const nums=[...c.S.matchAll(/^(\d+)\. /gm)].map(m=>+m[1]);
 A.equal(nums.join(),Array.from({length:33},(_,i)=>i+1).join(),'1..33 in order');
 ['ENDING FIRST','OPPOSITE START','BUT / THEREFORE','STAKES','NO LUCKY RESCUE','SAME WORRY','SELF-CHECK','UNDER 150 WORDS'].forEach(k=>A.ok(c.S.includes(k),k));
 console.log('25 principles tests OK');
}

// ── Meeting 3 (26-34): naam list, uddeshya/seekh, CTA, mind blender, SPIN, Change Formula, purpose ──
{
 const idtOk=(i,url)=>url.includes('identitytoolkit')?[200,{users:[{email:'k@x.com'}]}]:null;
 const S={title:'T',diagnosis:{},story:'कहानी',summary:'x',tags:[]};
 const base={audience:'customer',situation:'s',goal:'Aaj hi Akshardham ko call karke site visit book kijiye',length:'3m',style:'emotional'};
 const g=make({...P,DAILY_LIMIT_PER_USER:'50'},(i,url)=>idtOk(i,url)||[200,gem(JSON.stringify(S))]);
 const sysOf=p=>{ g.post({action:'story_create',idt:'t',user:'K',payload:Object.assign({},base,p)}); return g.calls.at(-1).body.systemInstruction.parts[0].text; };
 let s=sysOf({purpose:'Taalne ki aadat chhudana'});
 ['MIND BLENDER','SPIN Story','Change Formula Story','उद्देश्य:','सीख:','next generation','CTA ALWAYS'].forEach(k=>A.ok(s.includes(k),'has '+k));
 A.ok(s.includes('Purpose of this story: Taalne ki aadat chhudana'),'purpose line');
 A.ok(s.includes('CTA (the very last line'),'cta line'); A.ok(s.includes('Aaj hi Akshardham ko call karke site visit book kijiye'));
 A.ok(sysOf({}).includes('Purpose: not given'),'purpose optional');
 const src=fs.readFileSync(require('path').join(__dirname,'Code.gs'),'utf8'), c={}; vm.createContext(c);
 vm.runInContext(src.slice(src.indexOf('const STORY_NAMES'),src.indexOf('const STORY_SYSTEM'))+';this.N=STORY_NAMES;this.pick=pickNames_;',c);
 A.ok(c.N.men.length+c.N.women.length>=100,'100+ adult names'); A.ok(c.N.kids.length>=15,'kids names');
 const all=[...c.N.men,...c.N.women,...c.N.kids];
 ['रमेश','मोहन','सुरेश','राजेश','महेश','दिनेश','सुनील','राम','श्याम','गीता','सीता'].forEach(n=>A.ok(!all.includes(n),'no common name '+n));
 A.equal(new Set(all).size,all.length,'no duplicate names');
 ['धन्नालाल','धापू','रामप्यारी','गिरधारी','केसरीमल','भैरव','हुकमचंद','भंवरी'].forEach(n=>A.ok(!all.includes(n),'modern names only, not '+n));
 ['रूपेश','कामना','पंकज','लीलाधर','कृष्ण','राघवेंद्र','भावेश','राशिद','अंकुश','राहुल'].forEach(n=>A.ok(!all.includes(n),'no team-member name '+n));
 const p=c.pick(); A.equal(p.men.length,3); A.equal(p.women.length,2); A.equal(p.kids.length,2);
 const m=/NAMES for this story — use only these: men (.+); women (.+); children (.+)\./.exec(s); A.ok(m,'names line');
 m[1].split(', ').forEach(n=>A.ok(c.N.men.includes(n),'man '+n)); m[3].split(', ').forEach(n=>A.ok(c.N.kids.includes(n),'kid '+n));
 const pl=sysOf({});
 A.ok(pl.includes('Vinayak Residency (विनायक रेजीडेंसी) — Jhalawar (झालावाड़)'),'places table');
 A.ok(pl.includes('Tejas Vihar (तेजस विहार) — Sarola (सरोला)'),'tejas in sarola');
 A.ok(!/Colonies include/.test(pl),'old loose colony list gone');
 A.ok(pl.includes('Gopal Vihar (गोपाल विहार) — Khanpur (खानपुर)')&&pl.includes('New Dwarika Nagar (न्यू द्वारिका नगर) — Khanpur (खानपुर)'),'khanpur colonies');
 A.ok(pl.includes('Any other Akshardham colony is in Khanpur'),'rest in khanpur');
 A.ok(sysOf({colony:'Tejas Vihar'}).includes('Colony for this story: Tejas Vihar (तेजस विहार), Sarola (सरोला)'),'chosen colony with its town');
 A.ok(!sysOf({colony:'Fake Nagar'}).includes('Colony for this story: '),'unknown colony ignored');
 console.log('meeting-3 story tests OK');
}
