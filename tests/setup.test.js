import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {projectPath} from '../src/paths.js'

// Exercise the installer in a fresh folder, without access to real download tools.
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'pinegoban setup-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const file=path=>join(root,path)
  for(const folder of ['src','scripts','engine'])mkdirSync(file(folder))
  for(const path of ['src/paths.js','scripts/install-katago.js','package.json'])copyFileSync(projectPath(path),file(path))
  const env={...process.env}
  for(const key of ['KATAGO_PATH','KATAGO_MODEL'])delete env[key]
  const setup="process.env.SystemRoot=process.cwd(); await import('./install-katago.js')"
  const run=()=>spawnSync(process.execPath,['--input-type=module','-e',setup],{
    env,cwd:file('scripts'),encoding:'utf8',windowsHide:true,timeout:10000
  })
  return {file,run}
}

test('setup reuses existing manual files and honors .env overrides',t=>{
  const {file,run}=fixture(t)
  writeFileSync(file('engine/katago.exe'),'existing engine')
  writeFileSync(file('engine/model.bin.gz'),'existing model')
  assert.equal(run().status,0)
  writeFileSync(file('.env'),'KATAGO_MODEL=engine/custom.bin.gz\n')
  const missing=run()
  assert.equal(missing.status,1)
  assert.match(missing.stderr,/custom\.bin\.gz/)
  writeFileSync(file('engine/custom.bin.gz'),'custom model')
  assert.equal(run().status,0)
  assert.equal(readFileSync(file('engine/model.bin.gz'),'utf8'),'existing model')
  assert.equal(existsSync(file('engine/auto')),false)
})

test('a failed download leaves the managed model and manual engine intact',t=>{
  const {file,run}=fixture(t)
  writeFileSync(file('engine/katago.exe'),'existing engine')
  mkdirSync(file('engine/auto'))
  writeFileSync(file('engine/auto/model.bin.gz'),'incomplete download')
  assert.equal(run().status,1)
  assert.equal(readFileSync(file('engine/auto/model.bin.gz'),'utf8'),'incomplete download')
  assert.equal(readFileSync(file('engine/katago.exe'),'utf8'),'existing engine')
})
