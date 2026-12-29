const $=id=>document.getElementById(id),canvas=$('board'),ctx=canvas.getContext('2d'),letters='ABCDEFGHJKLMNOPQRST'
let g,settings,hover=-1,showNumbers=false,callback,timer,pending=false,seq=0
const wood=document.createElement('canvas')
wood.width=wood.height=1600
const w=wood.getContext('2d')
const grad=w.createLinearGradient(0,0,1550,1600)
;['#e3ac61','#f2cc8a','#eab975','#dba05a'].forEach((v,i)=>grad.addColorStop(i/3,v))
w.fillStyle=grad;w.fillRect(0,0,1600,1600)
for(let i=0;i<2800;i++){
  let x=Math.random()*1600
  w.strokeStyle=i%3?'rgba(116,62,12,.038)':'rgba(255,244,188,.11)'
  w.lineWidth=Math.random()*3
  w.beginPath();w.moveTo(x,0)
  w.bezierCurveTo(x+Math.sin(x/45)*14,400,x+Math.cos(x/90)*22,900,x+6,1600);w.stroke()
}
w.strokeStyle='#855226';w.lineWidth=14;w.strokeRect(0,0,1600,1600)
function pad(){return g.size===9?150:g.size===13?126:108}
function pointer(e){
  const box=canvas.getBoundingClientRect(),s=(1600-2*pad())/(g.size-1)
  const x=Math.round(((e.clientX-box.left)*1600/box.width-pad())/s),y=Math.round(((e.clientY-box.top)*1600/box.height-pad())/s)
  return Math.min(x,y)<0||Math.max(x,y)>=g.size?-1:y*g.size+x
}
function canPlay(){return !reviewing&&!g.paused&&!g.over&&(g.seats?g.seats[g.turn].id==='human':g.mode==='local'||g.turn===g.human)}
function player(side){
  if(g.seats)return g.seats[side].name
  if(g.mode==='local')return side===1?'黑方':'白方'
  return side===g.human?'你':g.mode==='katago'?'KataGo':'Qwen'
}
function draw(){
  const n=g.size,s=(1600-2*pad())/(n-1),r=s*.467
  ctx.drawImage(wood,0,0)
  ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.font='500 '+(n===19?30:36)+'px Arial'
  ctx.strokeStyle=ctx.fillStyle='#553717';ctx.lineWidth=2.4
  for(let j=0;j<n;j++){
    const v=pad()+j*s
    ctx.beginPath();ctx.moveTo(v,pad());ctx.lineTo(v,1600-pad());ctx.moveTo(pad(),v);ctx.lineTo(1600-pad(),v);ctx.stroke()
    for(const a of [48,1552]){ctx.fillText(letters[j],v,a);ctx.fillText(n-j,a,v)}
  }
  function circle(x,y,r){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
  const d=n===9?2:3,mid=(n-1)/2
  for(const x of [d,mid,n-1-d])for(const y of [d,mid,n-1-d])
    if(n===19||(x===mid)===(y===mid))circle(pad()+s*x,pad()+s*y,n===19?8:11)
  paintOwnership(s)
  g.board.forEach((stone,i)=>{
    const ghost=!stone&&i===hover&&canPlay()
    if(!stone&&!ghost)return
    const dark=(stone||g.turn)===1,x=pad()+s*(i%n),y=pad()+s*Math.floor(i/n)
    ctx.save()
    if(ghost)ctx.globalAlpha=.42
    const shine=ctx.createRadialGradient(x-r*.33,y-r*.4,0,x,y,r)
    ;(dark?['#616463','#272a29','#101211','#030504']:['#fff','#fffef9','#eeeae1','#bdb8aa']).forEach((c,k)=>shine.addColorStop([0,.47,.87,1][k],c))
    ctx.shadowColor='#30180088';ctx.shadowOffsetY=r*.1;ctx.shadowBlur=r*.15
    ctx.fillStyle=shine;circle(x,y,r);ctx.restore()
    if(ghost)return
    if(showNumbers){
      ctx.fillStyle=dark?'white':'#222';ctx.font='bold '+r*.76+'px Arial'
      ctx.fillText(g.moves.findLastIndex(m=>m.i===i)+1,x,y)
    }else if(g.moves.at(-1)?.i===i){
      ctx.fillStyle=dark?'#ffac82':'#b83f25';circle(x,y,r*.17)
    }
  })
  paintMarks(s)
}
function toast(t){
  if($('dialog').open){$('message').textContent=t;return}
  $('toast').textContent=t;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3000)
}
function update(next){
  current=next
  if(reviewing)return
  full=next
  render(next)
}
function render(next,force=false){
  const redraw=force||g?.version!==next.version
  const changed=g?.id!==next.id||g?.mode!==next.mode
  g=next
  const my=canPlay(),local=g.mode==='local',kata=g.mode==='katago'
  const level={easy:'简单',normal:'普通',hard:'困难'}[g.difficulty]
  $('playerA').textContent=player(g.human)
  $('playerB').textContent=player(3-g.human)
  $('mode').textContent=local?'同屏双人':kata?'KataGo · '+level:g.auto?'Qwen · API':g.recent?'MCP 已访问':'连接 Qwen'
  document.querySelector('i').className=(local||kata&&!g.error||g.mode==='qwen'&&(g.auto&&!g.error||!g.auto&&g.recent))?'on':''
  $('count').textContent=g.over?'终局 · 共 '+g.moves.length+' 手':'第 '+(g.moves.length+1)+' 手'
  $('turn').textContent=g.over||(local?'轮到'+player(g.turn)+'落子':my?'轮到你落子':g.busy?player(g.turn)+' 思考中':g.error?'回棋失败':'等待 Qwen')
  $('status').textContent=g.over?'本局已结束':g.error||(local?'同屏双人 · 黑白交替落子':my?(g.human===1?'你执黑棋':'你执白棋'):kata?'本地引擎计算中':(g.auto?'正在请求模型回棋':'请让 Agent 调用 MCP 落子'))
  if(g.error||(g.mode==='qwen'&&!g.auto&&!my&&!g.recent&&!g.over)){
    const b=document.createElement('button');b.textContent=g.error?'重试':'接入';b.onclick=g.error?()=>act('retry'):setup;$('status').append(b)
  }
  renderArena(changed,redraw)
  if(!redraw)return
  hover=-1;refreshAnalysis();draw()
  $('info').textContent=g.size+' 路围棋'
  $('hint').textContent=reviewing?'复盘 · 第 '+g.moves.length+' 手':g.over?'对局结束':my?'点击交叉点落子':g.seats?'观战中':'等待对方落子'
  for(const [id,c] of [['mine',g.human],['bot',3-g.human]]){
    $(id).className=c===1?'black':'white'
    $(id==='mine'?'myScore':'botScore').textContent=(c===1?'黑棋':'白棋')+' · 提 '+g.captures[c]+' 子'
  }
  $('pass').disabled=$('resign').disabled=!my
  $('undo').disabled=!g.moves.some(m=>m.side===g.human)
  $('download').disabled=!full.moves.length
  renderList()
}
async function act(op,params={}){
  if(pending)return false
  pending=true;seq++
  try{
    const res=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,version:g.version,...params})})
    const data=await res.json()
    if(!res.ok)throw Error(data.error)
    if(op==='new'){reviewing=false;frameRequest++}
    update(data);return true
  }catch(e){toast(e.message);return false}finally{pending=false}
}
async function poll(){
  if(!pending){
    const k=seq
    try{const next=await (await fetch('/state')).json();if(k===seq)update(next)}
    catch{$('turn').textContent='服务连接中断'}
  }
  setTimeout(poll,850)
}
canvas.onpointermove=e=>{if(!g||e.pointerType==='touch')return;const i=pointer(e);if(hover!==i){hover=i;draw()}}
canvas.onpointerleave=()=>{hover=-1;if(g)draw()}
canvas.onclick=e=>{
  if(!g||!canPlay())return
  const i=pointer(e)
  if(i>=0)act('play',{move:letters[i%g.size]+(g.size-Math.floor(i/g.size))})
}
function modal(title,message,fn,id){
  $('ok').disabled=false
  $('title').textContent=title;$('message').textContent=message
  for(const name of ['setup','fresh'])$(name).hidden=name!==id
  callback=fn;$('ok').textContent=id==='setup'?'保存设置':id==='fresh'?'开始对局':'确定'
  $('dialog').showModal()
}
$('ok').onclick=async()=>{if(!callback||await callback())$('dialog').close()}
$('close').onclick=()=>$('dialog').close()
$('numbers').onclick=()=>{showNumbers=!showNumbers;$('numbers').classList.toggle('active',showNumbers);draw()}
$('pass').onclick=()=>modal('停一手','双方连续停一手将直接按当前盘面数子，死子请先提净。',()=>act('play',{move:'PASS'}))
$('undo').onclick=()=>act('undo')
$('resign').onclick=()=>modal('确认认输？','本局将以对方中盘胜结束。',()=>act('play',{move:'RESIGN'}))
$('estimate').onclick=()=>modal('局势估算','黑棋 '+g.score.black+' 点　白棋 '+g.score.white+' 点（含贴 7.5）\n按活子与单方围空计算，不自动判死活。终局前请提净死子。')
$('opponent').onchange=()=>{
  seatOptions()
}
$('newGame').onclick=async()=>{
  if(reviewing)goLive()
  const initial=current.id
  $('opponent').value=g.mode;$('difficulty').value=g.difficulty
  $('size').value=g.size;$('human').value=g.human
  for(const id of ['commentary','evaluate','engine'])$(id).checked=g[id]??(id!=='engine')
  modal('新对局','',()=>{
    if(initial!==current.id){toast('比赛已更换，请重新打开新对局');return false}
    return act('new',{mode:$('opponent').value,difficulty:$('difficulty').value,size:+$('size').value,human:+$('human').value,
      black:$('black').value,white:$('white').value,commentary:$('commentary').checked,evaluate:$('evaluate').checked,engine:$('engine').checked})
  },'fresh')
  seatOptions()
  await run(()=>loadSeats(g.seats))()
}
$('method').onchange=()=>{$('api').hidden=$('method').value==='mcp';$('mcp').hidden=!$('api').hidden}
$('transport').onchange=()=>{$('json').value=JSON.stringify(settings[$('transport').value],null,2)}
for(const [btn,field] of [['copy','json'],['copyPrompt','prompt']])$(btn).onclick=async()=>{
  try{await navigator.clipboard.writeText($(field).value||$(field).textContent);toast('已复制')}
  catch{toast('请手动选择并复制')}
}
async function setup(){
  settings=await (await fetch('/settings')).json()
  $('method').value=settings.auto?'api':'mcp';$('method').onchange()
  $('url').value=settings.url;$('model').value=settings.model;$('key').value='';$('transport').onchange()
  modal('连接 Qwen','',()=>act('settings',{auto:$('method').value==='api',url:$('url').value.trim(),model:$('model').value.trim(),key:$('key').value}),'setup')
}
$('connect').onclick=()=>g.mode==='qwen'?setup():$('newGame').click()
$('download').onclick=()=>{
  const sgf=exportSgf(full)
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([sgf]));a.download='PineGoban-'+Date.now()+'.sgf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
