import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {autoEngine,autoModel,envFile,kataGoPaths,projectPath} from '../src/paths.js'

const version='v1.19.0'
const builds=[
  {
    name:'eigenavx2',
    zip:'7588bd946392f8d7f6dc84bbf4420bcd03c6176bb31a2ca38e69db63a23a89ed',
    exe:'91490d567493956a6e45f058b1734739ebd09a32ebb08ecf8008c121ec4affb4'
  },
  {
    name:'eigen',
    zip:'8569413978595f8d5f4fa9be9a87fc279e9dd41a498d382dca6b38535a04d7d8',
    exe:'d930bbe3d8eda74ce0d2cb60fd3c9298b9f2e5ff43efe4e80788f98df07e1d46'
  }
]
const modelUrl='https://katagoarchive.org/g170/neuralnets/g170e-b10c128-s1141046784-d204142634.bin.gz'
const modelHash='1a8e05a4ea3fca20dab79410cbb566c760767fcdd2fa0b701cfe259a84cc8b04'
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex')

function windowsTool(name,args){
  const command=join(process.env.SystemRoot,'System32',name+'.exe')
  const result=spawnSync(command,args,{stdio:'inherit',windowsHide:true})
  if(result.error)throw result.error
  if(result.status!==0)throw Error(name+' 执行失败，退出码 '+result.status)
}
function download(url,file,expected){
  console.log('下载 '+url)
  windowsTool('curl',['-q','--fail','--location','--proto','=https','--proto-redir','=https',
    '--connect-timeout','15','--max-time','180','--retry','2','--progress-bar','--output',file,url])
  if(hash(file)!==expected)throw Error('SHA-256 校验失败，已拒绝安装该文件')
}

// A real position exercises the DLLs, CPU instruction set and network together.
function checkEngine(engine,model){
  const input=JSON.stringify({id:'setup',moves:[],rules:'chinese',komi:7.5,
    boardXSize:9,boardYSize:9,maxVisits:2,includeOwnership:true})+'\n'
  const run=spawnSync(engine,['analysis','-config',projectPath('engine/room.cfg'),'-model',model],{
    cwd:dirname(engine),input,encoding:'utf8',timeout:30000,windowsHide:true
  })
  if(run.status===0){
    for(const line of run.stdout.trim().split(/\r?\n/)){
      let result
      try{result=JSON.parse(line)}catch{continue}
      if(result.id==='setup'&&result.moveInfos?.length&&result.ownership?.length===81)return true
    }
  }
  console.warn('KataGo 自检未通过。',run.error?.message||run.stderr?.trim().slice(-400)||run.status)
  return false
}

function installEngine(temp,model){
  const destination=dirname(autoEngine)
  for(const build of builds){
    const name='katago-'+version+'-'+build.name+'-windows-x64.zip'
    const archive=join(temp,name),folder=join(temp,build.name)
    download('https://github.com/lightvector/KataGo/releases/download/'+version+'/'+name,archive,build.zip)
    mkdirSync(folder)
    windowsTool('tar',['-xf',archive,'-C',folder])
    const exe=join(folder,'katago.exe')
    if(hash(exe)!==build.exe)throw Error('KataGo 可执行文件校验失败')
    if(!checkEngine(exe,model))continue
    // Replace only a managed installation, after the new one has passed the check.
    const previous=join(temp,'previous')
    if(existsSync(destination))renameSync(destination,previous)
    try{renameSync(folder,destination)}catch(e){
      if(existsSync(previous))renameSync(previous,destination)
      throw e
    }
    console.log('KataGo '+version+' CPU ('+build.name+') 自检通过。')
    return
  }
  throw Error('CPU 引擎无法分析测试局面，请检查模型和 engine/room.cfg')
}

function install(){
  if(existsSync(envFile))process.loadEnvFile(envFile)
  const {engine,model}=kataGoPaths()
  for(const path of [engine,model]){
    if(path!==autoEngine&&path!==autoModel&&!existsSync(path))throw Error('找不到指定的文件 '+path)
  }
  if(engine!==autoEngine&&model!==autoModel){
    console.log('使用已有的 KataGo 引擎和模型。')
    return
  }
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('自动安装支持 Windows x64，其他平台请参阅 docs/guide.md')
  const base=dirname(autoModel)
  mkdirSync(base,{recursive:true})
  const temp=mkdtempSync(join(base,'.setup-'))
  try{
    if(model===autoModel&&(!existsSync(model)||hash(model)!==modelHash)){
      const file=join(temp,'model.bin.gz')
      download(modelUrl,file,modelHash)
      renameSync(file,model)
    }
    if(engine===autoEngine){
      const digest=existsSync(engine)&&hash(engine)
      if(!builds.some(b=>b.exe===digest)||!checkEngine(engine,model))installEngine(temp,model)
    }
    console.log('KataGo 已就绪。')
  }finally{
    rmSync(temp,{recursive:true,force:true,maxRetries:3})
  }
}

try{install()}catch(e){
  console.error('KataGo 安装失败。'+e.message+'\n检查网络后重新双击「安装KataGo.cmd」即可重试。')
  process.exitCode=1
}
