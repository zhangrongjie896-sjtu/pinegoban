let current,full,reviewing=false,frameRequest=0,viewTab='records',lastReview='',following=true
const rating={ahead:'明显优势',slightly_ahead:'略有优势',even:'局势均衡',slightly_behind:'略有劣势',behind:'明显劣势'}
const moveName=m=>({PASS:'停一手',RESIGN:'认输'})[m]||m
const percent=x=>(x*100).toFixed(1)+'%'
const deltaText=x=>x==null?'':Math.abs(x)<.05?'0.0 目':(x>0?'+':'')+x.toFixed(1)+' 目'
const leadText=x=>Math.abs(x)<.05?'均势':(x>0?'黑':'白')+'领先 '+Math.abs(x).toFixed(1)+' 目'
function seatOptions(){
  const mode=$('opponent').value,arena=mode==='arena'
  $('participants').hidden=!arena
  $('sideRow').hidden=arena||mode==='local'
  const ids=[$('black').value,$('white').value]
  $('levelRow').hidden=mode!=='katago'&&!(arena&&ids.includes('kata'))
  const valid=ids[0]&&ids[1]&&ids[0]!==ids[1]&&ids.some(id=>id.startsWith('P-'))
  $('notice').textContent=valid?'可先开局再唤醒棋手。双方看不到对手解说、自评或引擎分析。':'请选择不同的黑白双方，至少一方为注册棋手。'
  if(!$('fresh').hidden)$('ok').disabled=arena&&!valid
}
async function loadSeats(seats){
  people=await api('/players')
  const list=people.filter(p=>p.status==='active')
  const choices=list.map(p=>[p.id,p.name+' · '+presence(p)]).concat([['human','我 · 网页落子'],['kata','KataGo · 本地']])
  const selected=[seats?.[1].id||$('black').value,seats?.[2].id||$('white').value]
  for(const [i,id] of ['black','white'].entries()){
    const select=$(id)
    select.replaceChildren(new Option('选择棋手',''),...choices.map(([id,name])=>new Option(name,id)))
    select.value=choices.some(([id])=>id===selected[i])?selected[i]:list.find(p=>p.id!==selected[1-i]&&(!i||p.id!==$('black').value))?.id||''
  }
  seatOptions()
}
$('black').onchange=$('white').onchange=seatOptions
$('swap').onclick=()=>{
  const black=$('black').value
  $('black').value=$('white').value
  $('white').value=black
  seatOptions()
}
function tab(name,refresh=true){
  viewTab=name
  enabled=name==='analysis'
  panel.hidden=!enabled
  $('list').hidden=enabled
  for(const id of ['talk','records','inspect'])$(id).setAttribute('aria-pressed',String(id==='inspect'?enabled:name===id))
  following=true
  if(!refresh)return
  renderList()
  refreshAnalysis()
  draw()
}
$('talk').onclick=()=>tab('talk')
$('records').onclick=()=>tab('records')
$('pause').onclick=()=>act('pause')
$('report').onclick=()=>report(full)
function renderArena(changed,redraw){
  const arena=!!g.seats
  if(changed){
    following=true
    if(arena||viewTab==='talk')tab(arena?'talk':'records',false)
  }
  $('board').classList.toggle('watch',!canPlay())
  $('replay').hidden=!reviewing
  if(reviewing){
    $('step').max=full.moves.length
    $('step').value=g.moves.length
    $('back').disabled=!g.moves.length
    $('forward').disabled=full.moves.length===g.moves.length
  }
  $('talk').hidden=!arena
  $('activity').hidden=!arena||reviewing
  $('control').hidden=!arena
  $('pause').hidden=reviewing||!!g.over
  $('undo').hidden=arena
  document.querySelector('.actions').hidden=reviewing||arena&&!g.seats.some(p=>p?.id==='human')
  $('odds').hidden=true
  $('connect').hidden=arena||reviewing
  if(arena){
    const side=g.seats[g.turn]
    $('count').textContent=(g.over?'终局 · ':'AI 对战 · ')+(g.over?'共 ':'第 ')+(g.moves.length+(g.over?0:1))+' 手'
    $('turn').textContent=g.over||(g.paused?'比赛暂停':'轮到'+side.name+'落子')
    const wait=elapsed(Math.max(0,Date.now()-g.since))
    $('status').textContent=g.over?'已计入完赛战绩':g.paused?'恢复后可继续落子':g.error||(
      side.id==='human'?'请在棋盘落子':side.id==='kata'?'KataGo 计算中':'等待 '+wait+' · 可在客户端唤醒棋手')
    if(g.error&&!reviewing){
      const b=document.createElement('button')
      b.textContent='重试';b.onclick=()=>act('retry');$('status').append(b)
    }
    $('pause').textContent=g.paused?'继续比赛':'暂停比赛'
    $('activity').replaceChildren(...g.seats.slice(1).map((p,index)=>{
      const el=document.createElement('span')
      el.textContent=p.id==='human'?'网页棋手':p.id==='kata'?'本地引擎':p.lastSeen?'访问 '+new Date(p.lastSeen).toLocaleTimeString('zh-CN',{hour12:false}):'本次尚未访问'
      const last=g.moves.findLast(m=>m.side===index+1&&m.evaluation)
      if(last){
        const label=document.createElement('b')
        label.textContent='自评 · '+rating[last.evaluation]
        label.title='第 '+(g.moves.indexOf(last)+1)+' 手的己方判断'
        el.prepend(label)
      }
      el.title=p.name+' · '+[p.family,p.model,p.client].filter(Boolean).join(' / ')
      if(p.color)el.style.borderColor=p.color
      return el
    }))
    for(const [i,id] of ['playerA','playerB'].entries()){
      const p=g.seats[i+1]
      $(id).title=p.name
      if(p.avatar){
        const mark=document.createElement('span')
        mark.className='crest';mark.textContent=p.avatar;mark.style.backgroundColor=p.color
        $(id).prepend(mark)
      }
    }
    const last=g.moves.at(-1)?.review
    if(g.engine){
      $('odds').hidden=false
      if(last)$('odds').innerHTML='<div class="row"><b>KataGo · '+leadText(last.lead)+'</b><span>黑 '+percent(last.black)+'　白 '+percent(1-last.black)+'</span></div><meter min="0" max="1" value="'+last.black+'"></meter>'
      else $('odds').textContent=g.reviewError?'逐手分析暂不可用':g.moves.length&&!g.over?'KataGo 正在分析本手…':'KataGo · 逐手分析'
      if(g.reviewError&&!reviewing){
        const retry=document.createElement('button')
        retry.textContent='重试分析';retry.title=g.reviewError;retry.onclick=()=>act('review');$('odds').append(retry)
      }
    }
    const summary=g.moves.filter(m=>m.review).length
    if(!redraw&&summary!==lastReview)renderList()
    if(!reviewing&&lib.open&&$('again')?.dataset.game===g.id&&(summary!==lastReview||redraw)){
      const scroll=lib.scrollTop
      report(g)
      lib.scrollTop=scroll
    }
    lastReview=summary
  }
  if(reviewing){
    $('count').textContent='复盘 · 第 '+g.moves.length+' / '+full.moves.length+' 手'
    $('turn').textContent=g.over||(g.moves.length?player(g.moves.at(-1).side)+' · '+moveName(g.moves.at(-1).move):'初始盘面')
    $('status').textContent='仅查看历史盘面，不影响当前对局'
  }
}
function notes(m){
  const a=[]
  if(m.commentary)a.push(m.commentary)
  if(m.tags?.length)a.push(m.tags.map(t=>'#'+t).join('　'))
  if(m.evaluation)a.push('棋手自评 · '+rating[m.evaluation])
  const r=m.review
  if(r)a.push('KataGo · 黑胜率 '+(r.before!=null?percent(r.before)+' → ':'')+percent(r.black)+
    (r.change==null?'':' · 本手 '+deltaText(r.change))+(r.best?' · 推荐 '+moveName(r.best):''))
  return a
}
function renderList(){
  const el=$('list'),talk=viewTab==='talk'
  $('follow').hidden=!talk||following||reviewing
  if(enabled)return
  const prior=el.scrollTop
  const items=full.moves.map((m,i)=>{
    const title='<em class="'+(m.side===1?'black':'white')+'"></em><b>'+escapeText(player(m.side))+'</b><strong>'+escapeText(moveName(m.move))+'</strong>'
    return '<button data-n="'+(i+1)+'" class="step '+(reviewing&&i===g.moves.length-1?'chosen':'')+'"><span class="entry"><span>'+(i+1)+'</span>'+title+'</span>'+
      (talk?notes(m).map((t,k)=>'<span class="'+(!k&&m.commentary?'words':'detail')+'">'+escapeText(t)+'</span>').join(''):'')+'</button>'
  })
  if(!talk)items.reverse()
  el.innerHTML=items.length?'<div>'+items.join('')+'</div>':'<div class="empty">黑棋先行<br>'+(talk?'落子后在这里查看棋评':'尚未落子')+'</div>'
  if(reviewing){
    const selected=el.querySelector('.chosen')
    if(selected)el.scrollTop=selected.offsetTop
  }else el.scrollTop=talk?(following?el.scrollHeight:prior):0
}
$('list').onscroll=()=>{
  if(reviewing||viewTab!=='talk')return
  const el=$('list')
  following=el.scrollHeight-el.scrollTop-el.clientHeight<20
  $('follow').hidden=following
}
$('follow').onclick=()=>{following=true;renderList()}
$('list').onclick=run(e=>{
  const b=e.target.closest('[data-n]')
  if(b)return replay(full,+b.dataset.n)
})
async function replay(source,n){
  const id=++frameRequest
  const frame=await api('/frame',{id:source.id,n,version:source.version})
  if(id!==frameRequest)return
  full={...source,version:frame.base}
  reviewing=true
  render({...source,...frame,moves:source.moves.slice(0,n),over:n===source.moves.length?source.over:'',error:'',busy:false},true)
}
function goLive(){
  frameRequest++
  reviewing=false
  following=true
  full=current
  render(current,true)
}
$('live').onclick=goLive
$('step').oninput=run(()=>replay(full,+$('step').value))
$('back').onclick=run(()=>replay(full,g.moves.length-1))
$('forward').onclick=run(()=>replay(full,g.moves.length+1))
function report(match){
  const {moves,seats}=match
  const biggest=moves.map((m,i)=>({i,m})).filter(({m})=>m.review?.change<=-.05).sort((a,b)=>a.m.review.change-b.m.review.change).slice(0,3)
  page('对局报告', '<p>'+escapeText(match.over||'尚未完赛')+'　·　'+moves.length+' 手　·　'+match.size+' 路</p>'+
    '<div class="pair">'+seats.slice(1).map((p,i)=>{
      const own=moves.filter(m=>m.side===i+1),graded=own.filter(m=>m.review?.change!=null)
      const avg=own.length?Math.round(own.reduce((s,m)=>s+m.elapsed,0)/own.length/1000)+' 秒':'—'
      const loss=graded.length?(graded.reduce((s,m)=>s+Math.max(0,-m.review.change),0)/graded.length).toFixed(1)+' 目':'—'
      const top=graded.filter(m=>m.review.best)
      return '<article><b>'+(i?'白 · ':'黑 · ')+escapeText(p.name)+'</b><p>平均用时　'+avg+'<br>平均损失　'+loss+'<br>首选吻合　'+(top.length?percent(top.filter(m=>m.move===m.review.best).length/top.length):'—')+'<br>损失 ≥ 5 目　'+(graded.length?graded.filter(m=>m.review.change<=-5).length+' 手':'—')+'</p></article>'
    }).join('')+'</div><p>用时含唤醒等待，扣除暂停时间。引擎统计只包含已获得前后评价的棋步。</p>'+
    (moves.some(m=>m.review)?'<b>黑方胜率变化</b><svg viewBox="0 0 460 120" class="chart"><path d="M0 60H460" stroke="#b0bda8" stroke-dasharray="3 4"/><polyline stroke="#286652" stroke-width="2" fill="none" points="'+moves.map((m,i)=>m.review?((i+1)/moves.length*458)+','+(110-m.review.black*100):'').join(' ')+'"/></svg>':match.engine?'<p>暂无分析数据，结果生成后会在直播报告中更新。</p>':'<p>开局时勾选「KataGo 逐手分析」可记录胜率变化和关键棋步。</p>')+
    (biggest.length?'<b>目差损失最大的棋步</b>':'')+biggest.map(({i,m})=>'<button class="match" data-index="'+i+'">第 '+(i+1)+' 手　'+escapeText(seats[m.side].name)+' · '+moveName(m.move)+'　'+deltaText(m.review.change)+'</button>').join('')+
    '<div class="buttons end"><button id="again" class="primary">交换黑白再战</button></div>')
  content.querySelectorAll('[data-index]').forEach(b=>b.onclick=run(()=>{lib.close();return replay(match,+b.dataset.index+1)}))
  $('again').dataset.game=match.id
  $('again').onclick=run(async()=>{
    lib.close()
    await $('newGame').onclick()
    $('opponent').value='arena'
    $('size').value=match.size
    $('difficulty').value=match.difficulty
    for(const key of ['engine','commentary','evaluate'])$(key).checked=match[key]
    await loadSeats([null,seats[2],seats[1]])
    if($('black').value!==seats[2].id||$('white').value!==seats[1].id){
      $('black').value=seats[2].id
      $('white').value=seats[1].id
      seatOptions()
      toast('有棋手已停用，请重新启用或选择替补。')
    }
  })
}
function exportSgf(match){
  const abc='abcdefghijklmnopqrs'
  const esc=s=>s.replace(/\\/g,'\\\\').replace(/\]/g,'\\]')
  const result=match.over?'RE['+(match.over.startsWith('黑')?'B':'W')+'+'+(match.over.includes('中盘')?'R':Math.abs(match.score.black-match.score.white))+']':''
  return '(;GM[1]FF[4]CA[UTF-8]RU[Chinese]KM[7.5]SZ['+match.size+']PB['+esc(player(1))+']PW['+esc(player(2))+']'+result+match.moves.map(m=>{
    const msg=notes(m)
    if(m.move==='RESIGN')msg.unshift(player(m.side)+'认输')
    return ';'+(m.move==='RESIGN'?'':(m.side===1?'B':'W')+'['+(m.i<0?'':abc[m.i%match.size]+abc[Math.floor(m.i/match.size)])+']')+(msg.length?'C['+esc(msg.join('\n'))+']':'')
  }).join('')+')'
}
poll()
