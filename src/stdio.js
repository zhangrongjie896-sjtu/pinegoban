import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {readFileSync} from 'node:fs'
import {createMcp} from './mcp.js'
import {tokenFile} from './paths.js'
const url=process.env.GO_URL||'http://127.0.0.1:8787'
const token=process.env.GO_TOKEN||readFileSync(tokenFile,'utf8').trim()
await createMcp(async(name,args)=>{
  const res=await fetch(url+'/bridge',{method:'POST',headers:{authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({name,args}),redirect:'error'})
  const data=await res.json()
  if(!res.ok)throw Error(data.error)
  return data
}).connect(new StdioServerTransport())
