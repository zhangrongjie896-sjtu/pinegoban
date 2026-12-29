let enabled=false,analysis=null,requestId=0
const layers={heat:true,moves:true,risk:true}
const inspect=document.getElementById('inspect')
const panel=document.createElement('div')
panel.id='review'
panel.hidden=true
inspect.closest('section').append(panel)
inspect.onclick=()=>tab(enabled?(g.seats?'talk':'records'):'analysis')
async function refreshAnalysis(){
  const id=++requestId
  analysis=null
  if(!enabled||!g)return
  panel.textContent='正在分析… 首次启动可能需要几分钟。'
  try{
    const res=await fetch('/analysis',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:full.version,id:full.id,n:g.moves.length})})
    const a=await res.json()
    if(id!==requestId)return
    if(!res.ok||a.version!==g.version)throw Error(a.error||'棋局已更新')
    analysis=a
    displayReview()
    draw()
  }catch(e){
    if(id!==requestId)return
    panel.textContent='分析暂不可用 · '+e.message.slice(0,100)+' '
    const b=document.createElement('button')
    b.textContent='重试';b.onclick=refreshAnalysis;panel.append(b)
  }
}
function displayReview(){
  const {black,lead,choices,change,visits}=analysis
  const pct=Math.round(black*1000)/10
  const score=Math.abs(lead)<.05?'双方均势':(lead>0?'黑':'白')+'领先 '+Math.abs(lead).toFixed(1)+' 目'
  const delta=change==null?'':player(g.moves.at(-1).side)+' 上一手 '+(change>0?'+':'')+change.toFixed(1)+' 目'
  panel.innerHTML='<div class="row"><strong>'+score+'</strong><span>'+escapeText(delta)+'</span></div>'+
    '<div class="row"><b>黑胜 '+pct.toFixed(1)+'%</b><span>'+visits+' 次搜索</span><b>白胜 '+(100-pct).toFixed(1)+'%</b></div>'+
    '<meter min="0" max="100" value="'+pct+'" aria-label="黑胜率"></meter>'+
    '<div id="layers"></div><div id="guide"></div>'
  for(const [key,label] of [['heat','归属'],['moves','推荐'],['risk','死活']]){
    const b=document.createElement('button')
    b.textContent=label
    b.disabled=g.over&&key==='moves'
    b.setAttribute('aria-pressed',String(layers[key]&&!b.disabled))
    b.onclick=()=>{layers[key]=!layers[key];displayReview();draw()}
    $('layers').append(b)
  }
  const parts=[]
  if(layers.moves&&choices.length)parts.push((g.turn===1?'黑':'白')+'推荐 '+choices.map((m,i)=>'①②③'[i]+' '+(m==='PASS'?'停一手':m)).join('  '))
  if(layers.heat)parts.push('深色归黑，浅色归白')
  if(layers.risk)parts.push('红圈疑死 '+g.board.filter((_,i)=>atRisk(i)).length+' 子')
  $('guide').textContent=parts.join(' · ')
  panel.title='以黑方为基准，含贴目。上一手变化按落子方视角计算。预测仅供参考。'
}
function atRisk(i){
  return g.board[i]&&analysis.ownership[i]*(g.board[i]===1?1:-1)<-.55
}
function paintOwnership(s){
  if(!analysis||!layers.heat)return
  ctx.save()
  analysis.ownership.forEach((v,i)=>{
    if(g.board[i]||Math.abs(v)<.12)return
    const width=s*(.16+.55*Math.abs(v))
    ctx.fillStyle=v>0?'#101b1a':'#fffef9'
    ctx.globalAlpha=.25+Math.abs(v)*.65
    ctx.fillRect(pad()+s*(i%g.size)-width/2,pad()+s*Math.floor(i/g.size)-width/2,width,width)
  })
  ctx.restore()
}
function paintMarks(s){
  if(!analysis)return
  ctx.save()
  if(layers.risk)g.board.forEach((_,i)=>{
    if(!atRisk(i))return
    ctx.strokeStyle='#e54532';ctx.lineWidth=s*.055
    ctx.beginPath();ctx.arc(pad()+s*(i%g.size),pad()+s*Math.floor(i/g.size),s*.405,0,2*Math.PI);ctx.stroke()
  })
  if(layers.moves)analysis.choices.forEach((m,j)=>{
    if(m==='PASS')return
    const x=pad()+s*letters.indexOf(m[0]),y=pad()+s*(g.size-Number(m.slice(1)))
    ctx.fillStyle=j===0?'#006859':'#386384';ctx.lineWidth=s*.026;ctx.strokeStyle='#fffae9'
    ctx.beginPath();ctx.arc(x,y,s*.315,0,2*Math.PI);ctx.fill();ctx.stroke()
    ctx.fillStyle='white';ctx.font='bold '+s*.4+'px Arial';ctx.fillText(j+1,x,y+s*.02)
  })
  ctx.restore()
}
