const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gsf-test-'));
const file=path.join(dir,'fixture.html');
const source=fs.readFileSync('marketplace-ai.user.js','utf8').replaceAll('location.pathname','route').replace('document.cookie',"'c_user=123'").replace("mode:'closed'","mode:'open'");
fs.writeFileSync(file,`<!doctype html><meta charset=utf-8>
<meta http-equiv="Content-Security-Policy" content="require-trusted-types-for 'script'; trusted-types 'none'"><body>
<main><div role=row aria-label="Unread">Alice · Chair<br>Hello</div></main>
<label>Title<input></label><input aria-label="价格"><textarea aria-label="Description"></textarea>
<input type=file accept="image/*" multiple><button id="pub">Publish</button>
<pre id="result">pending</pre>
<script>
Object.defineProperty(navigator,'locks',{value:{request:(k,o,fn)=>fn(true)}});const db={},sent=[],timers=[];
window.onerror=m=>result.textContent=m;
let route='/', clicks=0,reset;
const GM_registerMenuCommand=(name,fn)=>reset=fn;
window.confirm=()=>true;
window.setInterval=fn=>timers.push(fn);
const GM_getValue=(k,d)=>db[k]??d,GM_setValue=(k,v)=>db[k]=structuredClone(v),GM_deleteValue=k=>delete db[k];
const ai=[];let delayed;
const GM_xmlhttpRequest=r=>{
 const data=JSON.parse(r.data);
 if(data.messages){
   ai.push({...r,data});
   if(data.messages.at(-1).content==='delay'){delayed=r;return;}
   r.onload({status:data.messages.at(-1).content==='fail'?401:200,responseText:JSON.stringify({choices:[{message:{content:'<b>arvo</b>'}}]})});
 }else{sent.push(data);r.onload({status:200});}
};
pub.onclick=()=>clicks++;
${source}
(async()=>{
const host=document.body.lastElementChild;
const root=host.shadowRoot;
const $=s=>root.getElementById(s);
function check(x,msg){if(!x)throw Error(msg)}
function visible(){
 const r=host.getBoundingClientRect();
 return r.width>0 && r.height>0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight && getComputedStyle(host).position==='fixed';
}
check(visible(),'home hidden');
$('tab-3').click();
$('aiBase').value='https://example.invalid/v1/';
$('aiModel').value='mock';$('aiKey').value='fake-key';$('aiConnect').click();
check(!JSON.stringify(db).includes('fake-key'),'temporary key persisted');
$('aiInput').value='下午';await $('aiSend').onclick();
check(ai[0].url==='https://example.invalid/v1/chat/completions' && ai[0].headers.Authorization==='Bearer fake-key' && ai[0].data.messages[0].content.includes('澳式'),'AI protocol');
check($('aiChat').lastChild.textContent==='<b>arvo</b>' && !$('aiChat').querySelector('b'),'safe AI output');
$('aiInput').value='再短些';await $('aiSend').onclick();
check(ai[1].data.messages.length===4,'context');
$('aiNew').click();$('aiName').value='test';$('aiPrompt').value='Custom instruction';$('aiSave').click();
$('aiInput').value='fail';await $('aiSend').onclick();
check(ai[2].data.messages.length===2 && ai[2].data.messages[0].content==='Custom instruction' && $('aiStatus').textContent.includes('401') && $('aiInput').value==='fail','role and errors');
$('aiConfig').click();$('aiRemember').checked=true;$('aiConnect').click();
check(db['mp.123.aiConnection'].key==='fake-key','persist');
// Simulate a Marketplace conversation with an explicit ID and a same-name Messenger buyer.
const pane=document.createElement('div'),grid=document.createElement('div');
const item=document.createElement('a');item.href='/marketplace/item/7';item.textContent='Desk';
pane.append(item,grid);document.body.append(pane);
grid.setAttribute('role','grid');grid.setAttribute('aria-label','Messages in conversation with Alex');
grid.dataset.threadId='101';route='/marketplace/inbox/';
function messages(tag){
 grid.replaceChildren();
 for(let i=0;i<24;i++){
   const row=document.createElement('div'),bubble=document.createElement('span');
   row.setAttribute('role','row');row.setAttribute('aria-label',i%2?'You sent':'Alex sent');
   bubble.dir='auto';bubble.textContent=tag+i;row.append(bubble);grid.append(row);
 }
}
messages('alpha');$('tab-3').click();$('readChat').click();
check($('chatPreview').textContent.startsWith('买家：alpha4') && $('chatPreview').textContent.endsWith('卖家：alpha23') && ai.length===3,'manual read limit');
$('aiInput').value='offer';await $('aiSend').onclick();
check(ai[3].data.messages[1].content.includes('Desk')&&!ai[3].data.messages[1].content.includes('alpha3'),'product and context');
$('aiInput').value='my draft';
delete grid.dataset.threadId;route='/messages/e2ee/t/202/';messages('bravo');$('tab-3').click();
check(!$('aiInput').value && !$('aiChat').textContent && $('chatPreview').hidden,'same name isolation');
$('chatLimit').value='2';$('readChat').click();await $('aiSend').onclick();
check(ai.length===5 && !JSON.stringify(ai[4].data).includes('alpha') && ai[4].data.messages[1].content.includes('bravo22') && !ai[4].data.messages[1].content.includes('bravo21'),'custom limit');
$('aiInput').value='delay';const pending=$('aiSend').onclick();
route='/';pane.setAttribute('role','dialog');grid.dataset.threadId='101';messages('alpha');$('tab-3').click();
delayed.onload({status:200,responseText:JSON.stringify({choices:[{message:{content:'stale'}}]})});await pending;
check($('aiInput').value==='my draft' && $('chatPreview').textContent.includes('alpha4') && !$('aiChat').textContent.includes('stale') && $('aiChat').textContent.includes('offer'),'restored popup and ignored stale response');
$('readChat').click();check($('chatPreview').textContent.startsWith('买家：alpha22'),'popup refresh');
const other=pane.cloneNode(true);other.lastChild.dataset.threadId='303';document.body.append(other);
$('tab-3').click();check($('readChat').disabled && $('chatPreview').hidden,'ambiguous chat');
other.lastChild.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
$('tab-3').click();check(!$('readChat').disabled && $('chatPreview').hidden,'focus second popup');
grid.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
$('tab-3').click();check($('chatPreview').textContent.includes('alpha22'),'focus first popup');
other.remove();delete grid.dataset.threadId;$('tab-3').click();check($('readChat').disabled,'missing thread');
pane.remove();$('tab-3').click();
check(!JSON.stringify(db).includes('alpha22'),'privacy');
$('aiForget').click();check(!db['mp.123.aiConnection'].key,'forget');
$('tab-0').click();
route='/marketplace/inbox/';host.remove();await timers[0]();
check(visible(),'failed remount');
reset();check(visible() && root.querySelector('details').open,'reset');
$('alias').value='Shop';$('topic').value='test';$('enabled').checked=true;$('save').click();
result.textContent='scanning';await timers[0]();result.textContent='scan2';await timers[0]();
check(sent.length===1 && !sent[0].message.includes('Hello'),'dedup/privacy '+$('scan').textContent);
$('body').checked=true;$('save').click();
document.querySelector('[role=row]').lastChild.textContent='New message';
await timers[0]();check(sent.length===2 && sent[1].message.includes('New message'),'preview');
route='/marketplace/create/item/';
$('title').value='Chair';$('price').value='25';$('desc').value='Blue';
const dt=new DataTransfer();dt.items.add(new File(['abc'],'chair.png',{type:'image/png'}));
$('pics').files=dt.files;await $('pics').onchange();
$('store').click();await $('fill').onclick();
check(document.querySelector('input').value==='Chair' && document.querySelector('[aria-label="价格"]').value==='25' && document.querySelector('textarea').value==='Blue' && document.querySelector('[type=file]').files[0]?.name==='chair.png','fill '+$('note').textContent);
$('time').value='2099-01-01T10:00';$('arm').click();
const now=Date.now;Date.now=()=>Date.parse($('time').value);
timers[1]();timers[1]();check(clicks===1,'schedule '+$('note').textContent);
Date.now=now;$('arm').click();pub.setAttribute('aria-disabled','true');timers[1]();check($('job').textContent.includes('取消'),'cancel');
result.textContent='PASS';
})().catch(e=>result.textContent=e.stack);
</script>`);
const edge=process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const r=spawnSync(edge,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+dir,'--virtual-time-budget=8000','--dump-dom',require('node:url').pathToFileURL(file).href],{encoding:'utf8',timeout:30000,windowsHide:true});
const outcome=r.stdout?.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
console.log(outcome||r.error||r.stderr?.slice(-600));
if(outcome!=='PASS')process.exitCode=1;
