import express from 'express'
import {analyze,kataMove} from './analysis.js'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import * as arena from './arena.js'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {projectPath,envFile,dataDir,tokenFile} from './paths.js'
import {setTimeout as sleep} from 'node:timers/promises'
import {createMcp} from './mcp.js'
import {start,play,undo,describe,score} from './game.js'
if(!process.env.GO_DATA_DIR&&existsSync(envFile))process.loadEnvFile(envFile)
let port=Number(process.env.PORT||8787),base
const gameFile=join(dataDir,'game.json'),stdioScript=projectPath('src/stdio.js')
if(!existsSync(tokenFile))writeFileSync(tokenFile,randomBytes(32).toString('hex'),{mode:0o600})
const token=readFileSync(tokenFile,'utf8').trim()
if(token.length<24)throw Error('Invalid token')
let config={url:process.env.QWEN_URL||'',model:process.env.QWEN_MODEL||'',key:process.env.QWEN_KEY||''}
let auto=!!(config.url&&config.model),task=null,error='',lastSeen=0
const firstMode=!auto&&process.env.PINEGOBAN_KATAGO_READY==='1'?'katago':'qwen'
let game=existsSync(gameFile)?arena.read(gameFile):start(9,1,firstMode)
game.mode??='qwen'
game.difficulty??='normal'
function stop(){
  task?.abort()
  task=null
  error=''
}
function save(next){
  arena.write(gameFile,next)
  stop()
  game=next
  void think()
  void review()
}
// Persist small per-move summaries, never pass engine output into MCP.
let reviewing=false,reviewError=''
const backlog=new Set()
async function review(){
  if(game.engine)backlog.add(game.id)
  if(reviewing)return
  reviewing=true
  try{
    while(backlog.size){
      const [id]=backlog
      const snapshot=arena.stored(id,game)
      const index=snapshot.moves.findIndex(m=>!m.review&&m.move!=='RESIGN')
      if(index<0){backlog.delete(id);continue}
      const {black,lead,change,before,best}=await analyze(arena.position(snapshot,index+1))
      const target=game.id===snapshot.id?game:arena.stored(snapshot.id,game)
      target.moves[index].review={black,lead,change,before,best}
      if(target===game)arena.write(gameFile,game)
      else arena.archive(target)
      reviewError=''
    }
  }catch(e){
    const [failed]=backlog
    backlog.delete(failed)
    if(failed===game.id)reviewError=e.message.slice(0,100)
    else console.error('历史分析失败',e.message)
  }finally{
    reviewing=false
    if(backlog.size)void review()
  }
}
async function think(){
  if(game.over||game.paused||task)return
  if(game.seats?game.seats[game.turn].id!=='kata':game.mode==='local'||(game.mode==='qwen'&&!auto)||game.turn===game.human)return
  const ctrl=task=new AbortController(),g=game
  error=''
  try{
    if(g.mode==='katago'||g.seats){
      const move=await kataMove(g)
      if(task===ctrl)save(g.seats?arena.place(g,g.turn,{move,version:g.version}):play(g,move,g.turn,g.version))
      return
    }
    const messages=[{role:'system',content:'Play Go as agent. X black, O white. Choose a strong move from legal. Respond only with one coordinate like D4 or PASS. Do not resign. /no_think'},{role:'user',content:JSON.stringify(describe(g))}]
    for(let attempt=0;attempt<3;attempt++){
      const res=await fetch(config.url.replace(/\/+$/,'')+'/chat/completions',{method:'POST',redirect:'error',
        headers:{'Content-Type':'application/json',...(config.key?{Authorization:'Bearer '+config.key}:{})},
        signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(120000)]),
        body:JSON.stringify({model:config.model,messages,max_tokens:2048,stream:false})})
      if(!res.ok)throw Error('模型接口返回 HTTP '+res.status+'，请检查地址、模型和密钥')
      const raw=(await res.json()).choices?.[0]?.message?.content||''
      if(ctrl!==task)return
      const move=raw.replace(/[\s\S]*?<\/think>/gi,'').trim().replace(/^[`"'*\s]+|[`"'*\s。.!]+$/g,'').toUpperCase()
      let next
      try{
        if(!/^(PASS|[A-T]\d{1,2})$/.test(move))throw Error()
        next=play(g,move,3-g.human,g.version)
      }catch{
        messages.push({role:'user',content:'Invalid answer. Return exactly one legal coordinate or PASS without explanation.'})
        continue
      }
      save(next)
      return
    }
    throw Error('连续三次未收到合法坐标，请重试或换用非思考模型')
  }catch(e){if(task===ctrl)error=e.message==='fetch failed'?'无法连接 Qwen，请检查网络和接口地址':e.message}
  finally{if(task===ctrl)task=null}
}
async function agent(auth,name,args={}){
  if(auth!==token){
    const id=arena.authenticate(auth)
    if(!id)throw Error('凭据已失效')
    arena.visit(id)
    if(name==='go_identity')return arena.identity(game,id)
    if(name==='go_wait'){
      const end=Date.now()+1000*Math.min(25,Number(args.seconds)||25),match=game.id
      while(game.id===match&&arena.seat(game,id)&&!game.over&&!game.paused&&game.turn!==arena.seat(game,id)&&Date.now()<end){
        await sleep(250)
        if(!arena.authenticate(auth))throw Error('凭据已失效')
      }
    }else if(name==='go_play')save(arena.place(game,arena.seat(game,id),args))
    else if(name!=='go_state')throw Error('Unknown tool')
    return arena.view(game,id)
  }
  if(name==='go_identity')return {name:'Qwen',registered:false,mode:'legacy'}
  if(game.seats)throw Error('参赛请使用棋手专属配置')

  lastSeen=Date.now()
  if(name==='go_wait'){
    const end=Date.now()+1000*Math.min(25,Number(args.seconds)||25)
    while(game.mode==='qwen'&&!game.over&&game.turn===game.human&&Date.now()<end)await sleep(250)
  }else if(name==='go_play'){
    if(game.mode!=='qwen')throw Error('当前不是 Qwen 对局')
    if(auto)throw Error('当前为 API 自动模式，请先切换到 MCP')
    save(play(game,args.move,3-game.human,args.version))
  }else if(name!=='go_state')throw Error('Unknown tool')
  if(game.seats)throw Error('参赛请使用棋手专属配置')
  return {...describe(game),mode:game.mode==='qwen'?(auto?'api':'mcp'):game.mode,yourTurn:game.mode==='qwen'&&!auto&&!game.over&&game.turn!==game.human}
}
const app=express()
app.enable('case sensitive routing')
app.enable('strict routing')
app.use((req,res,next)=>{
  res.set('Cache-Control','no-store')
  res.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'")
  if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host)||
    (req.headers.origin&&req.headers.origin!=='http://'+req.headers.host))return res.sendStatus(403)
  if(['/bridge','/mcp'].includes(req.path)){
    req.auth=req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
    if(req.auth!==token&&!arena.authenticate(req.auth))return res.status(401).json({error:'Invalid token'})
  }else if(req.headers.authorization&&req.headers.authorization!=='Bearer '+token)return res.sendStatus(403)
  if(req.method==='POST'&&!req.is('application/json'))return res.sendStatus(415)
  next()
})
app.use(express.json({limit:'64kb'}))
app.post('/mcp',async(req,res)=>{
  const server=createMcp((name,args)=>agent(req.auth,name,args))
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
  res.on('close',()=>{void transport.close();void server.close()})
  await server.connect(transport)
  await transport.handleRequest(req,res,req.body)
})
app.all('/mcp',(req,res)=>res.sendStatus(405))
app.post('/bridge',async(req,res)=>res.json(await agent(req.auth,req.body.name,req.body.args)))
function state(){
  return {...arena.publicGame(game),auto,busy:!!task,error,reviewError:game.engine?reviewError:'',recent:Date.now()-lastSeen<60000}
}
app.get('/state',(req,res)=>res.json(state()))
app.get('/players',(req,res)=>res.json(arena.roster()))
app.post('/players',(req,res)=>res.json(arena.manage(req.body,game)))
app.post('/connection',(req,res)=>{
  const p=arena.findPlayer(req.body.id)
  res.json({token:p.token,url:base,command:process.execPath,script:stdioScript})
})
app.get('/history',(req,res)=>res.json(arena.games(game)))
app.get('/history/:id',(req,res)=>res.json(arena.publicGame(arena.stored(req.params.id,game))))
app.post('/frame',(req,res)=>{
  const {id,n,version}=req.body
  const target=id?arena.stored(id,game):game
  if(!id&&version!==target.version)throw Error('棋局已更新，请返回直播')
  const frame=arena.position(target,n)
  res.json({version:frame.version,base:target.version,board:frame.board,turn:frame.turn,captures:frame.captures,score:score(frame)})
})
app.post('/analysis',async(req,res)=>{
  const {id,n,version}=req.body
  const target=id?arena.stored(id,game):game
  if(version!==target.version)return res.status(409).json({error:'棋局已更新'})
  res.json(await analyze(arena.position(target,n??target.moves.length)))
})
app.get('/settings',(req,res)=>res.json({model:config.model,url:config.url,auto,
  http:{mcpServers:{go:{type:'streamable-http',url:base+'/mcp',headers:{Authorization:'Bearer '+token}}}},
  stdio:{mcpServers:{go:{command:process.execPath,args:[stdioScript],env:{GO_URL:base}}}}}))
app.post('/action',(req,res)=>{
  const {op,version,move,size,human,url,model,key}=req.body
  if(version!==game.version)throw Error('棋局已更新')
  if(op==='new'){
    const next=req.body.mode==='arena'?arena.match(req.body):start(size,human,req.body.mode,req.body.difficulty)
    arena.archive(game)
    reviewError=''
    save(next)
  }else if(op==='pause')save(arena.pause(game))
  else if(op==='review'){reviewError='';void review()}
  else if(op==='play'&&game.seats)save(arena.place(game,arena.seat(game,'human'),{move,version}))
  else if(op==='play')save(play(game,move,game.mode==='local'?game.turn:game.human,version))
  else if(op==='undo'&&!game.seats)save(undo(game))
  else if(op==='retry')void think()
  else if(op==='settings'){
    if(game.mode!=='qwen')throw Error('请先开启 Qwen 对局')
    if(req.body.auto){
      if(!/^https?:\/\//i.test(url)||!model.trim())throw Error('请填写完整的地址和模型名称')
      new URL(url)
      config={url,model,key:key||(url===config.url?config.key:'')}
    }
    stop()
    auto=!!req.body.auto
    void think()
  }else throw Error('未知操作')
  res.json(state())
})
app.use(express.static(projectPath('public')))
app.use((e,req,res,next)=>{if(!res.headersSent)res.status(400).json({error:e.message})})
app.post('/shutdown',(req,res)=>{
  if(req.headers.authorization!=='Bearer '+token)return res.sendStatus(403)
  res.end('OK',()=>process.exit(0))
})
const listener=app.listen(port,'127.0.0.1',()=>{
  port=listener.address().port
  base='http://127.0.0.1:'+port
  console.log('PineGoban  '+base)
  void think()
  void review()
})
