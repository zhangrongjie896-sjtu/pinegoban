import {existsSync,readFileSync,openSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
if(existsSync('.env'))process.loadEnvFile('.env')
const base='http://127.0.0.1:'+(process.env.PORT||8787)
async function ready(){
  try{
    const state=await (await fetch(base+'/state',{signal:AbortSignal.timeout(1000)})).json()
    return !!state.version&&!!state.board
  }catch{return false}
}
if(process.argv.includes('--stop')){
  if(await ready()){
    const token=readFileSync('data/token','utf8').trim()
    const result=await fetch(base+'/shutdown',{method:'POST',headers:{'Content-Type':'application/json',authorization:'Bearer '+token},body:'{}'})
    if(!result.ok)throw Error('Could not stop server')
  }
}else{
  if(!await ready()){
    const log=openSync('server.log','a')
    spawn(process.execPath,['server.js'],{stdio:['ignore',log,log],detached:true,windowsHide:true}).unref()
    for(let i=0;i<50&&!await ready();i++)await sleep(200)
    if(!await ready())throw Error('Server unavailable. Check server.log')
  }
  console.log(base)
  if(!process.argv.includes('--no-browser'))spawn('rundll32.exe',['url.dll,FileProtocolHandler',base],{windowsHide:true,stdio:'ignore'}).unref()
}
