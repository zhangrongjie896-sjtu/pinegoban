import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

// MCP clients and the launcher may run from a different working directory.
const root=fileURLToPath(new URL('../',import.meta.url))
export const projectPath=path=>resolve(root,path)
export const envFile=projectPath('.env')
export const dataDir=projectPath(process.env.GO_DATA_DIR||'data')
export const tokenFile=resolve(dataDir,'token')
