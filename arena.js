import {randomBytes,randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {start,play,describe,score} from './game.js'

export const dir=process.env.GO_DATA_DIR||fileURLToPath(new URL('data/',import.meta.url))
const history=join(dir,'history')
mkdirSync(history,{recursive:true})
export const read=file=>JSON.parse(readFileSync(file,'utf8'))
export function write(file,data){
  writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600})
  renameSync(file+'.tmp',file)
}
const file=join(dir,'players.json')
let people=existsSync(file)?read(file):[]
const seen=new Map()
const secret=()=>randomBytes(32).toString('hex')
function field(value,max,required=false){
  if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))throw Error('请检查必填项和文字长度')
  return value.trim()
}
function update(rows){
  write(file,rows)
  people=rows
}
function profile({id,name,family,model,client,avatar,color,style}){
  return {id,name,family,model,client,avatar,color,style}
}
export function roster(){
  return people.map(p=>({...profile(p),status:p.status,verified:p.verified,lastSeen:seen.get(p.id)||0}))
}
export function findPlayer(id){
  const p=people.find(p=>p.id===id)
  if(!p)throw Error('找不到棋手')
  return p
}
export function manage(body,g){
  const {op,id}=body
  const p=op==='create'?{id:'P-'+String(people.length+1).padStart(4,'0'),token:secret(),verified:false,status:'active'}:{...findPlayer(id)}
  if(op==='create'||op==='edit'){
    const name=field(body.name,32,true)
    if(people.some(q=>q.id!==p.id&&q.name.toLowerCase()===name.toLowerCase()))throw Error('棋手名称已使用，请换一个名字')
    Object.assign(p,{name,family:field(body.family,40,true),client:field(body.client,40,true),model:field(body.model??'',64),
      style:field(body.style??'',300),avatar:field(body.avatar??'松',4,true),color:field(body.color??'#286452',7)})
    if(!/^#[a-f\d]{6}$/i.test(p.color))throw Error('主题色无效')
  }else if(op==='reset'){
    p.token=secret()
    p.verified=false
  }else if(['active','disabled','archived'].includes(op)){
    if(op!=='active'&&!g.over&&seat(g,id))throw Error('参赛棋手不能停用，请先结束或更换对局')
    p.status=op
  }else throw Error('未知操作')
  update(op==='create'?[...people,p]:people.map(q=>q.id===id?p:q))
  if(op==='reset'||p.status!=='active')seen.delete(p.id)
  return {id:p.id}
}
export function authenticate(token){
  return people.find(p=>p.status==='active'&&p.token===token)?.id
}
export function visit(id){
  const p=findPlayer(id)
  if(!p.verified)update(people.map(q=>q.id===id?{...q,verified:true}:q))
  seen.set(id,Date.now())
}
export function seat(g,id){
  return g.seats?.[1].id===id?1:g.seats?.[2].id===id?2:0
}
export function match(body){
  const {black,white,size,difficulty}=body
  if(!black||!white||black===white)throw Error('请选择两位不同的棋手')
  const seats=[null,...[black,white].map(id=>{
    if(id==='human'||id==='kata')return {id,name:id==='human'?'你':'KataGo'}
    const p=findPlayer(id)
    if(p.status!=='active')throw Error('棋手已停用')
    return profile(p)
  })]
  if(!seats.some(p=>p?.id.startsWith('P-')))throw Error('请至少选择一位注册棋手')
  const now=Date.now()
  return {...start(size,1,'arena',difficulty),id:randomUUID(),seats,started:now,since:now,paused:false,
    commentary:body.commentary!==false,evaluate:body.evaluate!==false,engine:body.engine===true}
}
export function identity(g,id){
  const p=findPlayer(id),side=seat(g,id)
  return {playerId:id,name:side?g.seats[side].name:p.name,registered:true,status:!side?'idle':g.over?'finished':g.paused?'paused':'playing',
    match:side?{id:g.id,color:side===1?'BLACK':'WHITE',opponent:g.seats[3-side].name,boardSize:g.size,
      style:g.seats[side].style,commentaryEnabled:g.commentary,evaluationEnabled:g.evaluate,
      yourTurn:!g.over&&!g.paused&&side===g.turn,result:g.over}:null}
}
export function view(g,id){
  const side=seat(g,id),info=identity(g,id)
  if(!side)return {...info,yourTurn:false}
  return {...describe(g,side),...info,mode:'arena',ownComments:g.moves.flatMap((m,i)=>
    m.side===side&&m.commentary?[{number:i+1,commentary:m.commentary,evaluation:m.evaluation}]:[]).slice(-6)}
}
export const ratings=['ahead','slightly_ahead','even','slightly_behind','behind']
export function place(g,side,args){
  if(!side)throw Error('你没有参加本局')
  if(g.paused)throw Error('比赛已暂停')
  const next=play(g,args.move,side,args.version),m=next.moves.at(-1)
  if(g.seats[side].id.startsWith('P-')){
    if(g.commentary){
      if(!args.commentary?.trim())throw Error('请用 commentary 提交简短的公开棋评')
      m.commentary=field(args.commentary,500,true)
      if(args.tags!=null){
        if(!Array.isArray(args.tags)||args.tags.length>4)throw Error('最多 4 个标签')
        m.tags=args.tags.map(t=>field(t,16,true))
      }
    }
    if(g.evaluate&&args.evaluation){
      if(!ratings.includes(args.evaluation))throw Error('无效的形势自评')
      m.evaluation=args.evaluation
    }
  }
  const now=Date.now()
  m.elapsed=Math.max(0,now-g.since)
  m.at=now
  next.since=now
  return next
}
export function pause(g){
  if(!g.seats||g.over)throw Error('当前比赛无法暂停')
  const paused=g.paused?false:Date.now()
  return {...g,paused,since:paused?g.since:g.since+Date.now()-g.paused,version:randomUUID()}
}
export function publicGame(g){
  const seats=g.seats?.map(p=>p&&{...p,lastSeen:seen.get(p.id)||0})
  return {...g,seats,moves:g.moves.map(({position,...m})=>m),score:score(g)}
}
const path=id=>join(history,id+'.json')
export function archive(g){
  if(!g.moves.length)return
  const id=g.id||randomUUID()
  write(path(id),{...g,id,archivedAt:Date.now()})
}
export function stored(id,current){
  if(id===current.id)return current
  if(!/^[0-9a-f-]{36}$/.test(id)||!existsSync(path(id)))throw Error('找不到棋局')
  return read(path(id))
}
function metrics(moves,side){
  const stats={graded:0,loss:0,best:0,hits:0,rated:0,agree:0}
  for(const m of moves){
    const r=m.review
    if(m.side!==side||!r)continue
    if(r.change!=null){
      stats.graded++
      stats.loss+=Math.max(0,-r.change)
    }
    if(r.best){
      stats.best++
      if(m.move===r.best)stats.hits++
    }
    if(m.evaluation){
      const win=side===1?r.black:1-r.black
      const index=win>=.8?0:win>=.6?1:win>=.4?2:win>=.2?3:4
      stats.rated++
      if(ratings[index]===m.evaluation)stats.agree++
    }
  }
  return stats
}
export function games(current){
  const rows=[]
  function add(g,live){
    const {id,size,mode,seats,started,over}=g
    const stats=seats&&over?[null,metrics(g.moves,1),metrics(g.moves,2)]:null
    rows.push({id,size,mode,seats,stats,started,over,live,count:g.moves.length,at:g.moves.at(-1)?.at||started||g.archivedAt||0})
  }
  if(current.id)add(current,true)
  for(const name of readdirSync(history)){
    if(name.endsWith('.json')&&name!==current.id+'.json')add(read(join(history,name)),false)
  }
  return rows.sort((a,b)=>b.at-a.at)
}
export function position(g,n){
  if(!Number.isInteger(n)||n<0||n>g.moves.length)throw Error('手数无效')
  if(n===g.moves.length)return g
  const moves=g.moves.slice(0,n),captures=[0,0,0]
  for(const m of moves)captures[m.side]+=m.taken
  return {...g,moves,captures,over:'',turn:n%2+1,board:n?Array.from(moves.at(-1).position,Number):Array(g.size**2).fill(0),
    version:g.version+'/'+n}
}
