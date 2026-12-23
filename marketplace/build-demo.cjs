const fs=require('node:fs');
const source=fs.readFileSync('marketplace-ai.user.js','utf8');
const page=`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:">
<title>Marketplace · 本地体验</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f6fa;color:#172944;font:15px/1.65 "Microsoft YaHei",system-ui,sans-serif}
header{background:white;border-bottom:1px solid #dfe6ee}nav,.layout{width:min(1150px,94%);margin:auto;display:flex;align-items:center;gap:22px}
nav{padding:16px 0;flex-wrap:wrap}nav strong{font:700 21px system-ui;letter-spacing:-.6px}nav strong:before{content:"M";display:inline-grid;place-items:center;width:35px;height:35px;background:#2359d5;color:white;border-radius:11px;margin-right:10px}
a{text-decoration:none;color:#52617b}a.active{color:#184fcd;font-weight:bold;border-bottom:2px solid;padding:5px 0}
nav span{margin-left:auto;background:#e2f6ee;color:#07654f;border-radius:24px;padding:4px 12px;font-size:13px}
.layout{align-items:start;margin-top:28px;margin-bottom:40px}.left{flex:1;min-width:0}aside{width:335px;position:sticky;top:16px}
h1{font-size:27px;letter-spacing:-.5px;margin:0}h2{font-size:17px;margin:0 0 13px}p{margin:5px 0 18px;color:#576882}
article{background:white;border:1px solid #dfe6ee;padding:21px;border-radius:16px;margin-bottom:16px;box-shadow:0 3px 10px #17395804}
.line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.line>*{min-width:0}.grow{flex:1}
button,select,input,textarea{font:inherit;border-radius:9px;padding:9px 12px;color:inherit;border:1px solid #ced8e6;background:white;max-width:100%}
button{cursor:pointer;background:#eaf0ff;border-color:transparent;color:#204caa;font-weight:600}button:hover{filter:brightness(.95)}button.primary{background:#2359d5;color:white}
button:disabled{opacity:.5;cursor:default}small{color:#60718a}label{display:block;margin:12px 0}label>*{display:block;width:100%;margin-top:5px}
.thread{display:flex;align-items:center;padding:14px 0;gap:12px;border-top:1px solid #edf1f5;overflow-wrap:anywhere}
.thread:before{content:attr(data-initial);width:44px;height:44px;display:grid;place-items:center;background:#fce7d7;color:#87442a;border-radius:50%;font-weight:700}
.thread:nth-child(2):before{background:#e3edff;color:#254f97}
[role=row]{flex:1;min-width:0;color:#546582}[role=row] b{color:#152e4d}[aria-label=Unread]{font-weight:bold;color:#194bbb}
[aria-label=Unread]:after{content:"";display:inline-block;background:#2760e9;width:8px;height:8px;border-radius:50%;margin-left:8px}
#log>div{border-left:3px solid #16a280;background:#f4f9f9;padding:10px 14px;margin-top:9px;border-radius:6px;overflow-wrap:anywhere;white-space:pre-line}
#gallery img{width:100px;height:100px;object-fit:cover;border-radius:10px;margin-right:8px}
#summary{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:14px}
@media(max-width:820px){.layout{display:block}aside{width:100%;position:static}nav{gap:12px}nav span{margin:0}article{padding:15px}.line input{flex-basis:100%}}
</style>
<header><nav><strong>Marketplace</strong><a href="inbox.html">收件箱</a><a href="listing.html">商品发布</a><span>● 本地模拟 · 无网络发送</span></nav></header>
<div class="layout"><div class="left"><main></main>
<article><div class="line"><h2 class="grow" id="logTitle"></h2><button id="wipe">清空记录</button></div><div id="log"></div></article>
<small>演示数据仅保留在当前浏览器。请使用虚构信息和小图片，勿输入真实令牌。</small></div>
<aside id="dock"></aside></div>`;
const inbox=`
<div class="line"><h1 class="grow">出售 · 收件箱</h1><select id="shop"><option value="101">A 店 · 九龙</option><option value="202">B 店 · 港岛</option></select></div>
<p>选一位买家，模拟发来消息。约 5 秒后查看下方通知，切换店铺可测试账号标签。</p>
<article><h2>模拟客户来信</h2>
<div class="line"><select id="buyer"><option>Alice · 橡木椅</option><option>Ben · 台灯</option><option>Chris · 书架</option></select>
<input class="grow" id="message" value="你好，请问还在吗？" maxlength="300"><button class="primary" id="send">模拟来信</button></div>
<div class="line" style="margin-top:12px"><button id="repeat">重复上一条</button><button id="own">模拟我的回复</button><button id="reset">重置本店案例</button></div></article>
<article><div class="line"><h2 class="grow">当前客户对话</h2><select id="layout"><option>Marketplace 收件箱</option><option>Messenger</option><option>弹出聊天窗口</option></select></div>
<div id="conversation"><h3 id="person"></h3><a id="item" href="/marketplace/item/123"></a><div id="chatRows" role="grid"></div></div>
<small>切换上方买家，打开「AI 助手」→「读取当前对话」。生成回复只返回固定示例。</small></article>
<article><h2>最近会话</h2><div id="threads"></div><small>蓝点表示未读。重复预览、已读消息和自己的回复应被过滤。</small></article>`;
const listing=`
<h1>新建商品</h1><p>点击“载入示例草稿”，再在助手里点“一键填入”。核对后进入确认页，测试手动或定时发布。</p>
<article><div class="line"><h2 class="grow">商品信息</h2><button id="example">载入示例草稿</button></div>
<div id="editor"><label>标题<input aria-label="标题" id="product" placeholder="例：原木餐椅"></label>
<label>价格<input aria-label="价格" type="number" min="0" id="amount" placeholder="HKD"></label>
<label>商品描述<textarea aria-label="商品描述" id="description" rows="3"></textarea></label>
<label>商品图片<input id="images" type="file" accept="image/*" multiple></label></div>
<div id="summary" hidden></div><div id="gallery"></div>
<div class="line" id="actions"><button class="primary" id="next">下一步</button><button id="empty">清空表单</button></div>
<div id="review" hidden><div class="line"><button id="back">返回编辑</button><button id="soon">设为 15 秒后</button><button id="pub" class="primary">发布</button></div>
<p>设置时间后，仍需在助手内点击“预约点击发布”并确认。预约后操作页面会取消任务。</p></div>
<small id="hint"></small></article>`;
function setup(isInbox){
  const el=id=>document.getElementById(id);
  const shop=location.hash==='#202'?'202':'101';
  let route=isInbox?'/marketplace/inbox/':'/marketplace/create/item/';
  const cache=new Map();
  function GM_getValue(key,d){
    if(cache.has(key))return structuredClone(cache.get(key));
    try{return JSON.parse(localStorage.getItem('lab.'+key))??d;}catch{return d;}
  }
  function GM_setValue(key,v){
    try{localStorage.setItem('lab.'+key,JSON.stringify(v));cache.delete(key);}
    catch{cache.set(key,structuredClone(v));el('logTitle').textContent='存储空间不足，修改仅本次有效';}
  }
  function GM_deleteValue(key){
    cache.delete(key);
    try{localStorage.removeItem('lab.'+key);}catch{}
  }
  const prefix='mp.'+shop+'.';
  const defaults={enabled:true,body:true,alias:shop==='101'?'A 店 · 九龙':'B 店 · 港岛',topic:'local-demo'};
  if(!GM_getValue(prefix+'config'))GM_setValue(prefix+'config',defaults);
  const logKey=isInbox?'notifications':'published';
  el('logTitle').textContent=isInbox?'模拟手机 · 通知记录':'模拟发布记录';
  function renderLog(){
    const list=GM_getValue(logKey,[]);
    el('log').textContent=list.length?'':isInbox?'等待第一条通知…':'还没有发布商品';
    for(const item of list){
      const row=document.createElement('div');
      row.textContent=item;el('log').append(row);
    }
  }
  function record(msg){
    GM_setValue(logKey,[new Date().toLocaleTimeString()+'  '+msg,...GM_getValue(logKey,[])].slice(0,30));
    renderLog();
  }
  function GM_xmlhttpRequest(req){
    const data=JSON.parse(req.data);
    if(data.messages){
      const reply='No worries! Would this arvo work for pick-up?';
      req.onload({status:200,responseText:JSON.stringify({choices:[{message:{content:reply}}]})});
      return;
    }
    record(data.title+'  /  '+data.topic+'\n'+data.message);
    req.onload({status:200});
  }
  el('wipe').onclick=()=>{GM_deleteValue(logKey);renderLog();};
  window.addEventListener('storage',renderLog);
  renderLog();
  document.querySelectorAll('nav a')[isInbox?0:1].className='active';
  if(isInbox){
    el('shop').value=shop;
    el('shop').onchange=()=>{location.hash=el('shop').value;location.reload();};
    const initial=()=>['请问可以自取吗？','有其他颜色吗？','谢谢，周末见！'].map(msg=>({msg,unread:false}));
    let items=GM_getValue(prefix+'rows',initial());
    function showChat(){
      const index=el('buyer').selectedIndex;
      const [person,item]=el('buyer').value.split(' · ');
      const mode=el('layout').selectedIndex;
      const thread=String(1000+index);
      route=mode===1?'/messages/t/'+thread+'/':'/marketplace/inbox/';
      const scope=el('conversation'),grid=el('chatRows');
      scope.setAttribute('role',mode===2?'dialog':'group');
      el('person').textContent=person;
      el('item').textContent=item;
      el('item').onclick=e=>e.preventDefault();
      if(mode===1)grid.removeAttribute('data-thread-id');
      else grid.dataset.threadId=thread;
      grid.setAttribute('aria-label','Messages in conversation with '+person);
      grid.replaceChildren();
      for(const [mine,text] of [[false,'Is the '+item+' available?'],[true,'Yes, it is.'],[items[index].msg.startsWith('你：'),items[index].msg]]){
        const row=document.createElement('div'),bubble=document.createElement('span');
        row.setAttribute('role','row');row.setAttribute('aria-label',mine?'You sent':person+' sent');
        row.style.cssText='margin:8px 0;text-align:'+(mine?'right;color:#2359d5':'left');
        bubble.dir='auto';bubble.textContent=text;row.append(bubble);grid.append(row);
      }
    }
    el('buyer').onchange=el('layout').onchange=showChat;
    function draw(){
      showChat();
      GM_setValue(prefix+'rows',items);
      el('threads').replaceChildren();
      items.forEach((item,i)=>{
        const name=el('buyer').options[i].text;
        const box=document.createElement('div'),row=document.createElement('div'),title=document.createElement('b'),btn=document.createElement('button');
        box.className='thread';box.dataset.initial=name[0];
        row.setAttribute('role','row');row.setAttribute('aria-label',item.unread?'Unread':'Read');
        title.textContent=name;row.append(title,document.createElement('br'),item.msg);
        btn.textContent=item.unread?'标为已读':'标为未读';
        btn.onclick=()=>{item.unread=!item.unread;draw();};
        box.append(row,btn);el('threads').append(box);
      });
    }
    draw();
    function receive(msg){
      const i=el('buyer').selectedIndex;
      items[i]={msg,unread:true};draw();
    }
    el('send').onclick=()=>{
      const msg=el('message').value.trim();
      if(msg)receive(msg);
      el('message').value='可以约在地铁站吗？ '+new Date().toLocaleTimeString();
    };
    el('repeat').onclick=()=>receive(items[el('buyer').selectedIndex].msg);
    el('own').onclick=()=>receive('你：好的，明天见！');
    el('reset').onclick=()=>{GM_deleteValue(prefix+'seen');items=initial();draw();};
  }
  // USERSCRIPT
  const root=el('dock').firstElementChild.shadowRoot;
  const field=k=>root.getElementById(k);
  root.querySelector('details').open=true;
  field('token').disabled=true;field('token').placeholder='本地模拟，无需令牌';
  field('body').closest('label').nextElementSibling.textContent='通知只显示在本页，修改选项后请保存。';
  if(!isInbox){
    field('tab-1').click();
    field('time').step='1';
    const pics=el('images'),product=el('product'),amount=el('amount'),desc=el('description');
    let urls=[];
    pics.onchange=()=>{
      urls.forEach(url=>URL.revokeObjectURL(url));el('gallery').replaceChildren();
      urls=Array.from(pics.files,file=>URL.createObjectURL(file));
      for(const url of urls){const img=new Image();img.src=url;el('gallery').append(img);}
    };
    el('example').onclick=async()=>{
      field('tab-1').click();
      const canvas=document.createElement('canvas');canvas.width=480;canvas.height=360;
      const c=canvas.getContext('2d');
      c.fillStyle='#f6ebdd';c.fillRect(0,0,480,360);
      c.fillStyle='#e1ceba';c.fillRect(0,264,480,96);
      c.fillStyle='#bea48e';c.beginPath();c.ellipse(245,296,125,19,0,0,7);c.fill();
      c.lineCap='round';c.strokeStyle='#855031';c.lineWidth=16;
      for(const [x,y,u,v] of [[164,61,180,289],[316,61,300,289],[191,189,169,301],[289,189,311,301],[240,102,240,190]]){
        c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
      }
      c.fillStyle='#be8052';c.beginPath();c.roundRect(150,53,180,54,18);c.fill();
      c.fillStyle='#186961';c.beginPath();c.roundRect(142,170,196,43,16);c.fill();
      const blob=await new Promise(done=>canvas.toBlob(done));
      const dt=new DataTransfer();dt.items.add(new File([blob],'chair.png',{type:'image/png'}));
      field('list').value='';field('list').onchange();
      field('title').value='原木餐椅 · 松绿色坐垫';field('price').value='180';
      field('desc').value='九成新，实木椅架，坐垫可拆洗。\n九龙自取，周末可约。';
      field('pics').files=dt.files;await field('pics').onchange();
      el('hint').textContent='已载入助手，点“一键填入”即可检查文字和图片。';
    };
    function review(on){
      el('editor').hidden=el('actions').hidden=el('example').hidden=on;
      el('summary').hidden=el('review').hidden=!on;
      el('hint').textContent='';
      el('summary').textContent=product.value+' · HK$ '+amount.value+'\n'+desc.value;
      field(on?'tab-2':'tab-1').click();
    }
    el('next').onclick=()=>{
      if(!product.value.trim()||!amount.value||!amount.validity.valid){el('hint').textContent='请填写商品标题和非负价格';return;}
      review(true);
    };
    el('back').onclick=()=>review(false);
    el('empty').onclick=()=>{product.value=amount.value=desc.value=pics.value='';pics.onchange();review(false);};
    el('soon').onclick=()=>{
      const date=new Date(Date.now()+15000);
      field('time').value=new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,19);
      el('hint').textContent='请在助手中确认预约，目标时间 '+date.toLocaleTimeString();
    };
    el('pub').onclick=()=>{
      record('已模拟发布 · '+pics.files.length+' 张图片\n'+el('summary').textContent);
      review(false);el('hint').textContent='模拟发布成功，详情见下方记录。';
    };
  }
}
for(const isInbox of [true,false]){
  const script=source.replaceAll('location.pathname','route')
    .replace('const demo=false;','const demo=true;')
    .replace(/^const account = .*$/m,'const account = () => shop;')
    .replace("mode:'closed'","mode:'open'")
    .replace('document.body.append(host);',"host.style.cssText='';el('dock').append(host);")
    .replace('"href":"/marketplace/inbox/"','"href":"inbox.html"')
    .replace('"href":"/marketplace/create/item/"','"href":"listing.html"')
    .replace("await navigator.locks.request","if(!navigator.locks) await scan();else await navigator.locks.request");
  const code=setup.toString().replace('// USERSCRIPT',()=>script);
  fs.writeFileSync(isInbox?'inbox.html':'listing.html',page.replace('<main></main>','<main>'+(isInbox?inbox:listing)+'</main>')+'<script>('+code+')('+isInbox+');</script></html>');
}
