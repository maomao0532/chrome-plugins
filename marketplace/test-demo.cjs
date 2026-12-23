const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gsf-demo-'));
for(const name of ['inbox','listing']){
 const file=path.join(dir,name+'.html');
 const tests=name==='inbox'?`
 for(let i=0;i<3;i++){
   get('layout').selectedIndex=i;get('layout').onchange();field('tab-3').click();
   field('readChat').click();
   check(field('chatPreview').textContent.includes('卖家：Yes') && field('customer').textContent.includes('Alice'),'chat mode '+i);
 }
 get('buyer').selectedIndex=1;get('buyer').onchange();field('tab-3').click();
 check(field('chatPreview').hidden,'demo switch');
 get('layout').selectedIndex=0;get('layout').onchange();field('tab-0').click();
 click('send');
 await wait(6100);
 check(log.textContent.includes('你好'),'message');
 click('repeat');await wait(5000);click('own');await wait(5000);
 check(log.children.length===1,'dedup');
 `:`
 await get('example').onclick();
 field('store').click();await field('fill').onclick();
 check(get('amount').value==='180' && get('gallery').children.length===1,'fill');
 click('next');click('soon');field('arm').click();
 check(field('job').textContent.includes('已预约'),'arm');
 await wait(17500);
 check(log.children.length===1 && log.textContent.includes('原木餐椅'),'publish');
 `;
 fs.writeFileSync(file,fs.readFileSync(name+'.html','utf8').replace('<script>',`<pre id="result">pending</pre><script>window.onerror=m=>result.textContent=m;window.confirm=()=>true;Object.defineProperty(navigator,'locks',{value:undefined});`).replace('</html>',`<script>
 (async()=>{
 const get=k=>document.getElementById(k),click=k=>get(k).click(),field=k=>get('dock').firstElementChild.shadowRoot.getElementById(k);
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,msg)=>{if(!ok)throw Error(msg+' '+field('note').textContent+' '+field('scan')?.textContent)};
 const host=get('dock').firstElementChild,root=host.shadowRoot,handle=root.querySelector('summary');
 const panel=root.querySelector('section'),details=root.querySelector('details');
 // Synthetic pointer events don't create a native pointer capture session.
 handle.setPointerCapture=()=>{};
 const pointer=(type,x,y)=>handle.dispatchEvent(new PointerEvent('pointer'+type,{isPrimary:true,pointerId:1,clientX:x,clientY:y}));
 const clickHeader=()=>handle.dispatchEvent(new MouseEvent('click',{detail:1,cancelable:true,bubbles:true}));
 const rect=panel.getBoundingClientRect();
 pointer('down',rect.left+10,rect.top+10);pointer('move',40,50);pointer('up',40,50);clickHeader();
 check(details.open && Math.abs(panel.getBoundingClientRect().left-30)<1 && Math.abs(panel.getBoundingClientRect().top-40)<1,'drag');
 check(JSON.parse(localStorage.getItem('lab.mp.101.position')).x===30,'saved position');
 pointer('down',40,50);pointer('up',40,50);clickHeader();check(!details.open,'collapse');
 pointer('down',40,50);pointer('move',5000,5000);pointer('up',5000,5000);clickHeader();
 check(!details.open && panel.getBoundingClientRect().right<=innerWidth+1,'clamp');
 clickHeader();await wait(100);
 check(details.open && panel.getBoundingClientRect().bottom<=innerHeight+1,'expand');
 field('tab-3').click();
 field('aiInput').value='今天下午方便自取吗？';await field('aiSend').onclick();
 check(field('aiChat').textContent.includes('arvo'),'demo AI');
 field('tab-0').click();
 ${tests}
 result.textContent='PASS';
 })().catch(e=>result.textContent=e.stack);
 </script></html>`));
 const r=spawnSync(process.env.EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+dir,'--virtual-time-budget=25000','--dump-dom',require('node:url').pathToFileURL(file).href],{encoding:'utf8',timeout:30000,windowsHide:true});
 const status=r.stdout?.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
 console.log(name,status||r.error||r.stderr.slice(-400));
 if(status!=='PASS')process.exitCode=1;
}
