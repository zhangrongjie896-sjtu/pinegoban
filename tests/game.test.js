import test from 'node:test'
import assert from 'node:assert/strict'
import {start,play,undo,legal,score} from '../src/game.js'
function line(moves,g=start()){
  for(const m of moves.split(' '))g=play(g,m,g.turn,g.version)
  return g
}
test('capture and suicide',()=>{
  const g=line('A2 A1 B1')
  assert.equal(g.captures[1],1)
  assert.throws(()=>line('A1',g),/无气/)
  assert(!legal(g).includes('A1'))
})
test('ko',()=>{
  const g=line('C4 C3 D3 B4 C2 B2 J9 A3 B3')
  assert.throws(()=>line('C3',g),/同形/)
})
test('undo, turn and versions',()=>{
  const g=line('D4 E5')
  assert.equal(undo(g).moves.length,0)
  assert.throws(()=>play(g,'D3',2,g.version))
  assert.throws(()=>play(g,'D3',1,'old'))
  assert.throws(()=>line('D4',g))
})
test('scoring, coordinates, finish',()=>{
  const g=line('T19 A1 PASS PASS',start(19))
  assert.equal(g.board[18],1)
  assert.deepEqual(score(g),{black:1,white:8.5})
  assert(g.over)
  assert.throws(()=>line('C3',g))
  assert.throws(()=>line('I1'))
  assert.equal(line('RESIGN').over,'白中盘胜')
})

test('local undo restores the last player, including after game end',()=>{
  const g=line('D4 E5',start(9,1,'local'))
  assert.equal(undo(g).turn,2)
  assert.equal(undo(g).moves.length,1)
  assert.equal(undo(line('RESIGN',g)).over,'')
})
test('opponent and difficulty survive undo',()=>{
  const g=undo(line('D4 E5',start(13,1,'katago','hard')))
  assert.equal(g.mode,'katago')
  assert.equal(g.difficulty,'hard')
  assert.equal(g.moves.length,0)
  assert.throws(()=>start(9,1,'other'))
  assert.throws(()=>start(9,1,'katago','invalid'))
})
