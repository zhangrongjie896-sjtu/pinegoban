import {resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

// MCP clients and the launcher may run from a different working directory.
const root=fileURLToPath(new URL('../',import.meta.url))
export const projectPath=path=>resolve(root,path)
export const envFile=projectPath('.env')
export const dataDir=projectPath(process.env.GO_DATA_DIR||'data')
export const tokenFile=resolve(dataDir,'token')

// Keep managed downloads separate from manually installed engines and models.
export const autoEngine=projectPath('engine/auto/bin/katago.exe')
export const autoModel=projectPath('engine/auto/model.bin.gz')
export function kataGoPaths(){
  const engine=projectPath('engine/katago.exe'),model=projectPath('engine/model.bin.gz')
  return {
    engine:process.env.KATAGO_PATH||(existsSync(engine)?engine:autoEngine),
    model:process.env.KATAGO_MODEL?projectPath(process.env.KATAGO_MODEL):existsSync(model)?model:autoModel
  }
}
