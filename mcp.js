import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {z} from 'zod'
export function createMcp(call){
  const server=new McpServer({name:'pinegoban',version:'1.0.0'})
  function register(name,description,inputSchema){
    server.registerTool(name,{description,inputSchema},async args=>{
      try{return {content:[{type:'text',text:JSON.stringify(await call(name,args))}]}}
      catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
    })
  }
  register('go_identity','Check your registered identity, assigned game, color and commentary settings. If idle, wait for the user to start a game.',{})
  register('go_state','Read Go board, legal moves and version. X black, O white. Coordinates start at A1 bottom left, skip I. White komi 7.5.',{})
  register('go_wait','Wait for your turn up to 25 seconds. If idle or paused stop and await the user.',{seconds:z.number().int().min(1).max(25).optional()})
  register('go_play','Play one legal move as the agent using the latest version. PASS twice ends play. Only resign deliberately. When commentaryEnabled include a short public Chinese Go comment, including for PASS or RESIGN. When evaluationEnabled give your own assessment after playing.',{
    version:z.string(),move:z.string().max(10),commentary:z.string().max(500).optional(),
    tags:z.array(z.string().max(16)).max(4).optional(),evaluation:z.enum(['ahead','slightly_ahead','even','slightly_behind','behind']).optional()
  })
  return server
}
