import {randomUUID} from 'node:crypto'
export const cols='ABCDEFGHJKLMNOPQRST'
export function start(size=9,human=1,mode='qwen',difficulty='normal'){
  if(!['local','qwen','katago','arena'].includes(mode)||!['easy','normal','hard'].includes(difficulty))throw Error('对局模式或难度无效')
  if(mode==='local')human=1
  if(![9,13,19].includes(size)||![1,2].includes(human)) throw Error('棋盘设置错误')
  return {size,human,mode,difficulty,turn:1,board:Array(size*size).fill(0),captures:[0,0,0],moves:[],over:'',version:randomUUID()}
}
function neighbors(i,n){
  const a=[]
  if(i%n)a.push(i-1)
  if(i%n<n-1)a.push(i+1)
  if(i>=n)a.push(i-n)
  if(i<n*n-n)a.push(i+n)
  return a
}
function group(b,i,n){
  const stones=new Set([i]),edge=new Set()
  for(const x of stones)for(const y of neighbors(x,n)){
    if(b[y]===b[i])stones.add(y)
    else edge.add(b[y])
  }
  return {stones,edge}
}
export function coord(i,n){return cols[i%n]+(n-Math.floor(i/n))}
function place(g,i){
  const {size:n,turn:t}=g,b=g.board.slice()
  if(b[i]!==0)throw Error('这里已有棋子')
  b[i]=t
  let taken=0
  for(const x of neighbors(i,n))if(b[x]===3-t){
    const {stones,edge}=group(b,x,n)
    if(!edge.has(0))for(const y of stones){ b[y]=0; taken++ }
  }
  if(!group(b,i,n).edge.has(0))throw Error('禁入点，落子后无气')
  if(taken && g.moves.some(m=>m.position===b.join('')))throw Error('禁止全局同形，请先在别处落子')
  return {board:b,taken}
}
export function legal(g){
  const list=[]
  if(!g.over)g.board.forEach((v,i)=>{
    if(!v)try{place(g,i);list.push(coord(i,g.size))}catch{}
  })
  return list
}
export function score(g){
  const {board:b,size:n}=g,seen=new Set(),points=[0,0,7.5]
  b.forEach((v,i)=>{
    if(v)points[v]++
    else if(!seen.has(i)){
      const {stones,edge}=group(b,i,n)
      for(const x of stones)seen.add(x)
      if(edge.size===1)points[[...edge][0]]+=stones.size
    }
  })
  return {black:points[1],white:points[2]}
}
export function play(g,raw,side,version){
  if(version!==g.version)throw Error('棋局已更新，请重新读盘')
  if(g.over)throw Error('本局已结束')
  if(g.turn!==side)throw Error('还没轮到你')
  const move=String(raw).trim().toUpperCase(),n=g.size
  const next={...g,version:randomUUID(),captures:g.captures.slice(),turn:3-side}
  let i=-1,taken=0
  if(move==='RESIGN')next.over=(side===1?'白':'黑')+'中盘胜'
  else if(move==='PASS'){
    if(g.moves.at(-1)?.move==='PASS'){
      const {black,white}=score(g)
      next.over=(black>white?'黑':'白')+'胜 '+Math.abs(black-white)+' 点'
    }
  }else{
    const x=cols.indexOf(move[0]),y=n-Number(move.slice(1))
    i=y*n+x
    if(x<0||x>=n||!Number.isInteger(y)||y<0||y>=n||coord(i,n)!==move)throw Error('坐标无效，例如 D4')
    const result=place(g,i)
    next.board=result.board
    taken=result.taken
    next.captures[side]+=taken
  }
  next.moves=[...g.moves,{move,i,side,taken,position:next.board.join('')}]
  return next
}
export function undo(g){
  const k=g.mode==='local'?g.moves.length-1:g.moves.findLastIndex(m=>m.side===g.human)
  if(k<0)throw Error('暂无可悔的手数')
  return g.moves.slice(0,k).reduce((a,m)=>play(a,m.move,m.side,a.version),start(g.size,g.human,g.mode,g.difficulty))
}
export function describe(g,side=3-g.human){
  const n=g.size
  return {version:g.version,agent:side===2?'white O':'black X',yourTurn:!g.over&&!g.paused&&g.turn===side,
    result:g.over,size:n,komi:7.5,moveCount:g.moves.length,recent:g.moves.slice(-12).map(m=>(m.side===1?'X ':'O ')+m.move),
    board:['   '+cols.slice(0,n).split('').join(' '),...Array.from({length:n},(_,r)=>String(n-r).padStart(2)+' '+g.board.slice(r*n,r*n+n).map(v=>'.XO'[v]).join(' '))].join('\n'),
    legal:g.over?[]:[...legal(g),'PASS','RESIGN']}
}
