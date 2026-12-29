import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {projectPath,kataGoPaths,autoEngine,autoModel} from './paths.js'
import {randomUUID} from 'node:crypto'
import {legal} from './game.js'

let engine,idle,latest
const jobs=new Map()
function shutdown(){
  clearTimeout(idle)
  const old=engine
  engine=null
  old?.kill()
  for(const job of jobs.values())job.reject(Error('KataGo 已停止，请查看 server.log 后重试'))
  jobs.clear()
}
process.on('exit',shutdown)
function launch(){
  const files=kataGoPaths()
  if((files.engine===autoEngine&&!existsSync(files.engine))||(files.model===autoModel&&!existsSync(files.model))){
    const help=process.platform==='win32'?'请双击「安装KataGo.cmd」，完成后重试':'请按 docs/guide.md 配置引擎和模型'
    throw Error('缺少 KataGo 引擎或模型，'+help)
  }
  const child=spawn(files.engine,
    ['analysis','-config',projectPath('engine/room.cfg'),'-model',files.model],{windowsHide:true,cwd:projectPath('engine')})
  engine=child
  const failed=e=>{
    if(engine!==child)return
    console.error('KataGo:',e)
    shutdown()
  }
  child.on('error',failed)
  child.on('exit',failed)
  child.stdin.on('error',failed)
  child.stderr.pipe(process.stderr,{end:false})
  createInterface({input:child.stdout}).on('line',line=>{
    let data
    try{data=JSON.parse(line)}catch{return}
    const job=jobs.get(data.id)
    if(!job)return
    if(data.error)return job.reject(Error(data.error))
    if(data.rootInfo&&!data.isDuringSearch)job.accept(data)
  })
}
export async function kataMove(g){
  const visits={easy:4,normal:32,hard:160}[g.difficulty]
  const {choices}=await run(g,visits)
  if(!choices.length)throw Error('KataGo 未返回合法落点')
  if(g.difficulty==='easy'&&choices[0]!=='PASS'){
    const options=choices.filter(m=>m!=='PASS')
    return options[Math.floor(Math.random()*options.length)]
  }
  return choices[0]
}
function run(g,maxVisits){
  clearTimeout(idle)
  if(!engine)launch()
  const moves=g.moves.filter(m=>m.move!=='RESIGN').map(m=>[m.side===1?'B':'W',m.move.toLowerCase()])
  const id=randomUUID(),n=moves.length,turns=!maxVisits&&n&&!g.over?[n-1,n]:[n]
  return new Promise((done,fail)=>{
    const responses=new Map()
    const timeout=setTimeout(shutdown,600000)
    function clear(){
      jobs.delete(id)
      clearTimeout(timeout)
      if(!jobs.size)idle=setTimeout(shutdown,180000)
    }
    jobs.set(id,{
      reject(e){clear();fail(e)},
      accept(r){
        responses.set(r.turnNumber,r)
        if(responses.size!==turns.length)return
        clear()
        try{
          const {rootInfo,ownership,moveInfos}=responses.get(n)
          if(ownership?.length!==g.size*g.size||!Number.isFinite(rootInfo.scoreLead)||!Number.isFinite(rootInfo.winrate))throw Error('引擎未返回完整形势')
          const valid=new Set([...legal(g),'PASS'])
          const choices=g.over?[]:moveInfos.sort((a,b)=>a.order-b.order).map(m=>m.move.toUpperCase()).filter(m=>valid.has(m)).slice(0,3)
          const prev=responses.get(n-1),before=prev?.rootInfo
          done({version:g.version,black:rootInfo.winrate,lead:rootInfo.scoreLead,before:before?.winrate,best:prev?.moveInfos.find(m=>m.order===0)?.move.toUpperCase(),ownership,choices,visits:rootInfo.visits,
            change:before?(rootInfo.scoreLead-before.scoreLead)*(g.moves.at(-1).side===1?1:-1):null})
        }catch(e){fail(e)}
      }
    })
    engine.stdin.write(JSON.stringify({id,moves,maxVisits,analyzeTurns:turns,rules:'chinese',komi:7.5,boardXSize:g.size,boardYSize:g.size,includeOwnership:true})+'\n')
  })
}
export function analyze(g){
  if(latest?.version===g.version)return latest.result
  const result=run(g).catch(e=>{
    if(latest?.version===g.version)latest=null
    throw e
  })
  latest={version:g.version,result}
  return result
}
