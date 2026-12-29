const lib=$('library'),content=$('content')
let people=[],rows=[],verifyTimer
const escapeText=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const stamp=at=>at?new Date(at).toLocaleString('zh-CN',{hour12:false}):'暂无记录'
const elapsed=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')
const presence=p=>p.status==='archived'?'已归档':p.status==='disabled'?'已停用':!p.verified?'待验证':Date.now()-p.lastSeen<60000?'近期活跃':'已验证'
async function api(url,body){
  const res=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  const result=await res.json()
  if(!res.ok)throw Error(result.error||'操作失败')
  return result
}
function feedback(msg){
  if(lib.open)$('feedback').textContent=msg
  else toast(msg)
}
function run(fn){return (...args)=>Promise.resolve().then(()=>fn(...args)).catch(e=>feedback(e.message))}
function page(title,html){
  clearInterval(verifyTimer)
  $('heading').textContent=title
  $('feedback').textContent=''
  content.innerHTML=html
  if(!lib.open)lib.showModal()
  lib.scrollTop=0
}
$('dismiss').onclick=()=>lib.close()
lib.onclose=()=>{
  clearInterval(verifyTimer)
  content.replaceChildren()
  if($('dialog').open&&$('opponent').value==='arena')run(loadSeats)()
}
async function loadRoster(){
  ;[people,rows]=await Promise.all([api('/players'),api('/history')])
}
function badge(p){
  return '<span class="badge" data-color="'+escapeText(p.color)+'">'+escapeText(p.avatar)+'</span>'
}
function tint(){
  content.querySelectorAll('[data-color]').forEach(b=>b.style.backgroundColor=b.dataset.color)
}
function results(id,games=rows){
  const done=games.filter(r=>r.over&&r.seats?.some(p=>p?.id===id))
  const won=done.filter(r=>r.seats[r.over.startsWith('黑')?1:2].id===id).length
  return {won,total:done.length,rate:done.length?won/done.length:0}
}
function record(id,games=rows){
  const {won,total}=results(id,games)
  return total?won+' 胜 '+(total-won)+' 负 · '+Math.round(won/total*100)+'%':'暂无完赛'
}
function performance(id,list){
  const stats=list.filter(r=>r.stats).map(r=>r.stats[r.seats[1].id===id?1:2])
  const sum=k=>stats.reduce((n,s)=>n+s[k],0)
  if(!sum('graded')&&!sum('rated'))return ''
  return '<details><summary>KataGo 对照 · 完赛统计</summary><p>平均损失　'+(sum('graded')?(sum('loss')/sum('graded')).toFixed(2)+' 目':'—')+
    '<br>首选吻合　'+(sum('best')?percent(sum('hits')/sum('best')):'—')+
    '<br>自评与引擎分档一致　'+(sum('rated')?percent(sum('agree')/sum('rated'))+'（'+sum('rated')+' 手）':'—')+
    '</p><p>按己方胜率 20%、40%、60%、80% 划分五档。仅作对照，未取得引擎数据的棋步不参与统计。</p></details>'
}
function rankings(){
  const ranked=people.map(p=>({...p,...results(p.id)})).filter(p=>p.total).sort((a,b)=>b.rate-a.rate||b.total-a.total)
  page('棋手胜率榜','<p>按完赛胜率排序，同胜率时场次多者优先。包含对阵人类和本地引擎的比赛。</p>'+
    (ranked.map((p,i)=>'<button class="match" data-player="'+p.id+'"><b>'+(i+1)+'　'+escapeText(p.name)+'</b><span>'+record(p.id)+'</span></button>').join('')||'<p class="blank">尚无完赛记录</p>')+
    '<div class="buttons end"><button id="directory">返回棋手列表</button></div>')
  $('directory').onclick=run(()=>directory())
  content.querySelectorAll('[data-player]').forEach(b=>b.onclick=()=>archiveList(people.find(p=>p.id===b.dataset.player)))
}
async function directory(filter=''){
  await loadRoster()
  page('棋手管理','<div class="row tools"><input type="search" id="query" placeholder="搜索棋手、模型或客户端"><button id="rank">胜率榜</button><button id="register" class="primary">＋ 注册棋手</button></div><div id="cards"></div>')
  $('rank').onclick=rankings
  $('register').onclick=()=>editor()
  $('query').value=filter
  function render(){
    const list=people.filter(p=>[p.name,p.model,p.client,p.family,p.id].join(' ').toLowerCase().includes($('query').value.toLowerCase()))
    $('cards').innerHTML=list.map(p=>`<article>
      <div class="identity">${badge(p)}<div><b>${escapeText(p.name)}</b> <small>${p.id}</small>
      <p>${escapeText([p.family,p.model,p.client].filter(Boolean).join(' · '))}</p></div>
      <span class="pill">${presence(p)}</span></div>
      <p>${record(p.id)}　最近访问　${stamp(p.lastSeen)}</p>
      <div class="buttons" data-id="${p.id}"><button data-do="config">MCP 配置</button><button data-do="profile">档案</button><button data-do="edit">编辑</button><button data-do="copy">复制</button>
      ${p.status==='active'?'<button data-do="disabled">停用</button>':'<button data-do="active">启用</button>'}
      ${p.status==='archived'?'':'<button data-do="archived">归档</button>'}</div>
    </article>`).join('')||'<p class="blank">'+(people.length?'没有匹配的棋手':'注册第一位棋手，获取专属 MCP 配置。')+'</p>'
    tint()
  }
  $('query').oninput=render
  $('cards').onclick=run(async e=>{
    const op=e.target.dataset.do
    if(!op)return
    const p=people.find(p=>p.id===e.target.parentNode.dataset.id)
    if(op==='edit')return editor(p)
    if(op==='copy')return editor({...p,id:null,name:p.name.slice(0,27)+' 副本'})
    if(op==='config')return connection(p)
    if(op==='profile')return archiveList(p)
    if(op!=='active'&&!confirm('确定'+e.target.textContent+'「'+p.name+'」？凭据将暂停使用，历史记录保留。'))return
    await api('/players',{op,id:p.id})
    await directory($('query').value)
  })
  render()
}
const options=values=>values.map(v=>'<option>'+escapeText(v)+'</option>').join('')
function editor(p={}){
  const edit=!!p.id
  page(edit?'编辑棋手':'注册棋手',`
    <p>${edit?'修改将在下一场比赛生效。':'① 棋手资料　 /　 ② MCP 配置　 /　 ③ 连接验证'}</p>
    <form id="editor">
    <label>棋手名称<input id="nickname" required maxlength="32" placeholder="例如　青松一号"></label>
    <div class="pair">
    <label>模型系列<input id="family" list="families" required maxlength="40" placeholder="选择或填写"><datalist id="families">${options(['GPT','Gemini','Claude','Qwen','DeepSeek'])}</datalist></label>
    <label>客户端<input id="client" list="clients" required maxlength="40" placeholder="选择或填写"><datalist id="clients">${options(['Codex','Antigravity','Claude Code','通用 MCP'])}</datalist></label>
    </div>
    <label>模型版本（选填）<input id="edition" maxlength="64" placeholder="实际模型请在客户端选择"></label>
    <div class="pair">
    <label>头像文字或符号<input id="avatar" required maxlength="4"></label>
    <label>主题色<input id="color" type="color"></label>
    </div>
    <label>棋风指令（选填）<input id="style" list="styles" maxlength="300" placeholder="选择或填写自定义指令">
    <datalist id="styles">${options(['主动进攻，争取先手','稳健防守，优先连接','注重实地，控制边角','重视外势，争夺中央'])}</datalist></label>
    <div class="buttons end"><button type="button" id="cancel">返回列表</button><button class="primary">${edit?'保存修改':'注册并获取配置'}</button></div>
    </form>`)
  for(const [id,v] of Object.entries({nickname:p.name,family:p.family,client:p.client,edition:p.model,avatar:p.avatar||'松',color:p.color||'#266753',style:p.style}))$(id).value=v||''
  $('nickname').focus()
  $('family').onchange=()=>{if(!$('client').value)$('client').value=({GPT:'Codex',Gemini:'Antigravity',Claude:'Claude Code'})[$('family').value]||''}
  $('cancel').onclick=run(()=>directory())
  $('editor').onsubmit=e=>{
    e.preventDefault()
    run(async()=>{
      const {id}=await api('/players',{op:edit?'edit':'create',id:p.id,name:$('nickname').value,family:$('family').value,model:$('edition').value,
        client:$('client').value,style:$('style').value,avatar:$('avatar').value,color:$('color').value})
      if(edit)return directory()
      people=await api('/players')
      await connection(people.find(p=>p.id===id))
    })()
  }
}
function configuration(p,c,format,http){
  const key='go_'+p.id.replace('-','_'),headers={Authorization:'Bearer '+c.token},url=c.url+'/mcp'
  const command=c.command,args=[c.script],env={GO_URL:c.url,GO_TOKEN:c.token}
  const q=JSON.stringify
  if(format==='Codex'){
    const table='mcp_servers.'+key
    return '['+table+']\n'+(http?'url = '+q(url)+'\n['+table+'.http_headers]\nAuthorization = '+q(headers.Authorization):
      'command = '+q(command)+'\nargs = '+q(args)+'\n['+table+'.env]\nGO_URL = '+q(c.url)+'\nGO_TOKEN = '+q(c.token))
  }
  const entry=http?(format==='Antigravity'?{serverUrl:url,headers}:{type:format==='Claude Code'?'http':'streamable-http',url,headers}):{command,args,env}
  return JSON.stringify({mcpServers:{[key]:entry}},null,2)
}
const instruction='请仅使用指定的围棋 MCP，调用 go_identity 确认身份。未参赛、暂停或终局就停止。用 go_state 读盘，按 match.color 和 style 独立下棋，不能查看观战页、对手解说、引擎或本地文件。yourTurn 为真时从 legal 选一步，带最新 version 调用 go_play。若 match.commentaryEnabled 为真，请同时提交 40～100 字中文公开棋评 commentary 和简短标签 tags，停一手或认输也需解说。若 match.evaluationEnabled 为真，用 evaluation 从己方视角自评落子后局势（ahead、slightly_ahead、even、slightly_behind、behind）。轮到对方时调用 go_wait，超时可继续等待，版本过期重新读盘。'
async function connection(p){
  const c=await api('/connection',{id:p.id})
  page('MCP 配置 · '+p.name,`
    <p>${p.id}　合并到对应客户端配置，保留其他工具。含独立凭据，请勿分享。</p>
    <div class="pair"><select id="format">${options(['Codex','Antigravity','Claude Code','通用 MCP'])}</select><select id="wire"><option>本机 stdio</option><option>Streamable HTTP</option></select></div>
    <p id="configHelp"></p><textarea id="configText" readonly rows="8"></textarea>
    <div class="buttons"><button id="copyConfig" class="primary">复制配置</button><button id="resetKey">重置凭据</button></div>
    <article><b id="verification"></b><p>在客户端加载配置后发送以下指令，首次成功访问即完成验证。</p>
    <div class="buttons"><button id="verify">复制验证指令</button><button id="startAgent">复制对弈指令</button></div>
    <details><summary>查看指令</summary><p id="verifyText"></p><p id="startText"></p></details></article>
    <div class="buttons end"><button id="returnList">棋手列表</button><button id="finish">完成 / 稍后验证</button></div>`)
  const name='go_'+p.id.replace('-','_')
  $('verifyText').textContent='请通过 '+name+' 调用 go_identity，确认棋手编号为 '+p.id+'，只验证身份。'
  $('startText').textContent='使用 '+name+'，编号 '+p.id+'。'+instruction
  $('format').value=['Codex','Antigravity','Claude Code'].find(s=>p.client.toLowerCase().includes(s.toLowerCase()))||'通用 MCP'
  const render=()=>{
    const fmt=$('format').value
    $('configText').value=configuration(p,c,fmt,$('wire').selectedIndex===1)
    $('configHelp').textContent=({Codex:'合并到用户目录 .codex/config.toml，保存后重新加载客户端。',Antigravity:'在 MCP 设置中编辑 mcp_config.json，合并 mcpServers 下的条目并刷新。','Claude Code':'将 mcpServers 中的条目合并到客户端配置。请勿将凭据提交到代码仓库。'})[fmt]||'将 mcpServers 中的条目合并到本机客户端配置。'
  }
  $('format').onchange=$('wire').onchange=render
  render()
  for(const [btn,id] of [['copyConfig','configText'],['verify','verifyText'],['startAgent','startText']])$(btn).onclick=run(async()=>{
    await navigator.clipboard.writeText($(id).value||$(id).textContent)
    feedback('已复制')
  })
  $('resetKey').onclick=run(async()=>{
    if(!confirm('旧凭据将立即失效。重置后需重新配置客户端，确定继续？'))return
    await api('/players',{op:'reset',id:p.id})
    await connection({...p,verified:false,lastSeen:0})
  })
  $('returnList').onclick=run(()=>directory())
  $('finish').onclick=()=>lib.close()
  const status=$('verification')
  function show(x){status.textContent=(x.status!=='active'?presence(x):x.verified?'✓ 已验证 · '+presence(x):'等待首次访问')+(x.lastSeen?'　'+stamp(x.lastSeen):'')}
  show(p)
  verifyTimer=setInterval(run(async()=>show((await api('/players')).find(q=>q.id===p.id))),2000)
}
$('manage').onclick=$('roster').onclick=run(()=>directory())
$('add').onclick=()=>editor()
$('history').onclick=run(async()=>{await loadRoster();archiveList()})
function archiveList(p){
  const list=p?rows.filter(r=>r.seats?.some(q=>q?.id===p.id)):rows
  const stats=p?`<article><div class="identity">${badge(p)}<b>${escapeText(p.name)}</b><span class="pill">${record(p.id)}</span></div>
  <p>${[1,2].map(s=>(s===1?'执黑':'执白')+'　'+record(p.id,list.filter(r=>r.seats[s].id===p.id))).join('　 /　 ')}</p>
  <p>${[9,13,19].map(n=>n+' 路　'+record(p.id,list.filter(r=>r.size===n))).join('<br>')}</p>
  ${[...new Set(list.map(r=>r.seats.find(q=>q&&q.id!==p.id).id))].map(id=>{
    const games=list.filter(r=>r.seats.some(q=>q?.id===id))
    return '<p>对阵 '+escapeText(games[0].seats.find(q=>q?.id===id).name)+'　'+record(p.id,games)+'</p>'
  }).join('')}${performance(p.id,list)}<button id="directory">返回棋手列表</button></article>`:''
  page(p?'棋手档案':'历史对局',stats+(list.map(r=>`<button class="match" data-match="${r.id}">
  <b>${r.seats?'黑 '+escapeText(r.seats[1].name)+'　 /　 白 '+escapeText(r.seats[2].name):({local:'同屏双人',katago:'人机 · KataGo',qwen:'人机 · Qwen'})[r.mode]}</b>
  <span>${r.size} 路 · ${r.count} 手　${r.over||(r.live?'当前对局':'未完局')}　${r.started?stamp(r.started):''}</span></button>`).join('')||'<p class="blank">暂无对局记录</p>'))
  tint()
  if(p)$('directory').onclick=run(()=>directory())
  content.querySelectorAll('[data-match]').forEach(btn=>btn.onclick=run(async()=>{
    const match=await api('/history/'+btn.dataset.match)
    lib.close()
    replay(match,match.moves.length)
  }))
}
