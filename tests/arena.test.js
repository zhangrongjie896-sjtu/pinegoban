import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {projectPath} from '../src/paths.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'

test('registered players, HTTP vs stdio, private commentary, restart and replay',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'go-match-'))
  let server,url
  const clients=[]
  async function boot(){
    server=spawn(process.execPath,[projectPath('src/server.js')],{cwd:dir,windowsHide:true,stdio:['ignore','pipe','inherit'],
      env:{...process.env,GO_DATA_DIR:dir,PORT:'0',QWEN_URL:'',QWEN_MODEL:''}})
    const [chunk]=await once(server.stdout,'data')
    url=chunk.toString().trim().split(' ').at(-1)
  }
  async function stop(){
    if(server?.exitCode===null){
      const done=once(server,'exit')
      server.kill()
      await done
    }
  }
  t.after(async()=>{
    for(const c of clients)await c.close()
    await stop()
    rmSync(dir,{recursive:true,force:true})
  })
  await boot()
  await t.test('the board and its assets load when started outside the project',async()=>{
    const home=await fetch(url)
    assert.equal(home.status,200)
    const html=await home.text()
    assert.match(html,/<canvas id="board"/)
    for(const [,path] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
      const asset=await fetch(new URL(path,url))
      assert.equal(asset.status,200,path)
      await asset.body.cancel()
    }
  })
  async function api(path,body,auth){
    const r=await fetch(url+'/'+path,{method:body?'POST':'GET',
      headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(body)})
    const result=await r.json()
    if(!r.ok)throw Error(result.error||'Failed')
    return result
  }
  async function register(name){
    const {id}=await api('players',{op:'create',name,family:'Example',client:'MCP'})
    return {id,...await api('connection',{id})}
  }
  const a=await register('松'),b=await register('竹'),c=await register('梅')
  await assert.rejects(register('松'),/名称/)
  const bridge=(p,name='go_state',args={})=>api('bridge',{name,args},p.token)
  const action=async(op,params={})=>api('action',{op,version:(await api('state')).version,...params})
  const duel={mode:'arena',size:9,black:a.id,white:b.id}
  await assert.rejects(action('new',{...duel,white:a.id}),/不同/)
  const match=await action('new',duel)
  assert(!JSON.stringify(match).includes(a.token))
  assert(!JSON.stringify(await api('players')).includes(a.token))
  assert.equal((await bridge(c)).match,null)
  await assert.rejects(bridge(c,'go_play',{move:'D4',version:match.version}),/参加/)
  await assert.rejects(action('play',{move:'A1'}),/参加/)
  await assert.rejects(action('undo'))
  await assert.rejects(api('players',{op:'disabled',id:b.id}),/参赛/)
  async function connect(transport){
    const client=new Client({name:'match-test',version:'1'})
    clients.push(client)
    await client.connect(transport)
    return async(name,args={})=>{
      const response=await client.callTool({name,arguments:args})
      if(response.isError)throw Error(response.content[0].text)
      return JSON.parse(response.content[0].text)
    }
  }
  const black=await connect(new StreamableHTTPClientTransport(new URL(url+'/mcp'),{
    requestInit:{headers:{Authorization:'Bearer '+a.token}}}))
  const white=await connect(new StdioClientTransport({command:b.command,args:[b.script],env:{GO_TOKEN:b.token,GO_URL:url}}))
  assert.equal((await black('go_identity')).match.color,'BLACK')
  assert.equal((await white('go_identity')).match.color,'WHITE')
  assert.equal((await black('go_state')).agent,'black X')
  const first={version:match.version,move:'D4',commentary:'黑棋专属解说',evaluation:'even',tags:['布局']}
  await assert.rejects(white('go_play',first),/还没轮到/)
  await assert.rejects(black('go_play',{...first,commentary:''}),/commentary/)
  const waiting=white('go_wait',{seconds:3})
  const after=await black('go_play',first)
  assert.equal(after.ownComments[0].commentary,first.commentary)
  const w=await waiting
  assert(w.yourTurn)
  assert(!JSON.stringify(w).includes(first.commentary))
  assert(!JSON.stringify(w).includes('even'))
  assert.equal((await api('state')).moves[0].commentary,first.commentary)
  await assert.rejects(black('go_play',first),/更新/)
  await action('pause')
  await assert.rejects(white('go_play',{...first,move:'PASS',version:w.version}),/暂停/)
  const resumed=await action('pause')
  const pass=await white('go_play',{...first,move:'PASS',version:resumed.version})
  const end=await black('go_play',{...first,move:'PASS',version:pass.version})
  assert(end.result)
  assert.equal((await api('history')).length,1)
  const next=await action('new',{...duel,black:b.id,white:a.id,commentary:false})
  assert.equal((await black('go_identity')).match.color,'WHITE')
  assert.equal((await api('history/'+match.id)).moves.length,3)
  assert.equal((await api('frame',{id:match.id,n:1})).board.filter(Boolean).length,1)
  await white('go_play',{move:'RESIGN',version:next.version})
  await api('players',{op:'reset',id:b.id})
  await assert.rejects(bridge(b),/Invalid token/)
  await api('players',{op:'archived',id:c.id})
  await assert.rejects(bridge(c),/Invalid token/)
  await stop()
  await boot()
  assert.equal((await api('state')).over,'白中盘胜')
  assert.equal((await api('history')).length,2)
  assert((await api('players'))[0].verified)
  assert.equal((await bridge(a,'go_identity')).match.color,'WHITE')
  await action('new',{...duel,black:'human',white:a.id})
  await action('play',{move:'A2'})
  await assert.rejects(action('play',{move:'B2'}),/轮到/)
  await action('new',{mode:'qwen',size:9,human:1})
  const settings=await api('settings')
  const legacy=settings.http.mcpServers.go.headers.Authorization.slice(7)
  const stdio=settings.stdio.mcpServers.go
  const opponent=await connect(new StdioClientTransport({...stdio,cwd:dir,env:{...stdio.env,GO_DATA_DIR:dir}}))
  assert.equal((await opponent('go_identity')).mode,'legacy')
  await action('play',{move:'C3'})
  const q=await bridge({token:legacy})
  assert(q.yourTurn)
  assert.equal((await bridge({token:legacy},'go_play',{version:q.version,move:'D4'})).moveCount,2)
})
