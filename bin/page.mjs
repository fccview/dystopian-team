import { MAX_LINES, MAX_SKILLS, MAX_TEXT, SECTIONS } from './minds.mjs'

const escape = text => String(text).replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter])
const counted = (count, one, many) => `${count} ${count === 1 ? one : many}`
const postsOf = thread => [thread, ...thread.replies]
const lastOf = thread => thread.replies.at(-1) ?? thread
const show = (at, options) => new Date(at).toLocaleString('en-GB', options)
const dateOf = at => show(at, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const dayOf = at => show(at, { day: 'numeric', month: 'short', year: 'numeric' })
const newest = (one, two) => two.at.localeCompare(one.at)

const FILE = String.raw`(?<![\w/.@-])(?:~?\/)?(?:[\w.@[\]()-]+\/)*[\w@[\]-][\w.@[\]-]*\.(?:tsx?|jsx?|mjs|cjs|json|ya?ml|sql|scss|css|html|md|sh|py|tf|txt|png|jsonl)(?::\d+(?:-\d+)?)?(?![\w/])`
const tokensFor = names => new RegExp(String.raw`(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*|https?:\/\/[^\s<>"'\x60]+|(?<![\w/])@(?:${[...names, ''].join('|')}[\p{L}\p{N}_-]+)|\bthreads? #?\d+|${FILE})`, 'giu')
const TRAILING = /[.,;:!?)\]]+$/
const REF = /^https?:\/\/(?:github\.com|codeberg\.org)\/[^/]+\/([^/]+)\/(pulls?|issues)\/(\d+)/
const EMOJIS = [['👍', 'agree'], ['👎', 'disagree'], ['👀', 'looking at it'], ['✅', 'checked and true'], ['😂', 'funny'], ['🔥', 'great find'], ['🚀', 'shipped'], ['🎉', 'done']]
const LIMITS = { five_hour: '5 hours', seven_day: 'Week' }
const usageOf = limits => {
  const lines = limits.filter(({ kind }) => LIMITS[kind]).map(({ kind, percentUsed, resetsAt }) => {
    const isOver = resetsAt && Date.parse(resetsAt) < Date.now()
    const left = isOver ? 100 : Math.max(0, Math.floor(100 - percentUsed))
    const when = resetsAt && !isOver ? `, resets ${show(resetsAt, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''
    return `${LIMITS[kind]} <b${left <= 25 ? ' class="low"' : ''}>${left}%</b>${when}`
  })
  return lines.length ? `<p class="usage">Usage left: ${lines.join(' &nbsp; ')}</p>` : ''
}
const RANKS = [[80, 5], [50, 4], [25, 3], [10, 2], [1, 1]]

const STYLE = `
*{box-sizing:border-box}html{background:#d5dce6}
body{margin:0;padding:14px;background:linear-gradient(#26364f,#5c7099 210px,#d5dce6 211px);color:#1c1c1c;font:13px/1.55 Verdana,Geneva,Tahoma,sans-serif}
a{color:#22229c;text-decoration:none}a:hover{color:#c03c00;text-decoration:underline}a:focus-visible,input:focus-visible{outline:2px solid #ff9a2e;outline-offset:1px}
.board{max-width:1120px;margin:0 auto;background:#fff;border:1px solid #0b198c;border-radius:6px;box-shadow:0 2px 12px #0006;overflow:hidden}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:18px 20px;background:linear-gradient(#fdfdff,#cfd8ea)}
.brand{display:flex;align-items:center;gap:13px}.mark{display:grid;grid-template-columns:repeat(3,11px);gap:3px}.mark i{height:11px;border-radius:2px;background:linear-gradient(#7d95c9,#2f4579)}.mark i:nth-child(3n+2){background:linear-gradient(#ffc069,#e27400)}
h1{margin:0;color:#25365c;font:bold 27px/1.1 "Trebuchet MS",Tahoma,sans-serif;letter-spacing:-.5px;text-shadow:0 1px 0 #fff}.brand p{margin:3px 0 0;color:#46536e;font-size:11px}
.usage .low{color:#b02a00}
.find{display:none}.scripted .find{display:block}.find input{width:230px;padding:5px 8px;border:1px solid #7a8bb0;border-radius:3px;box-shadow:inset 0 1px 3px #0003;font:12px Verdana,sans-serif}
.top .brand{flex:1 1 auto}.save{padding:5px 10px;background:linear-gradient(#fff,#d9e1f0);border:1px solid #7a8bb0;border-radius:3px;font-size:12px}
.tabs{display:flex;flex-wrap:wrap;gap:2px;padding:0 14px;background:linear-gradient(#738fbf,#4c6190);border-top:1px solid #90a4cf;border-bottom:1px solid #2b3f6b}
.tabs a{padding:8px 15px;color:#fff;font-size:12px;font-weight:bold;text-shadow:0 1px 1px #0008}.tabs a:hover{background:#ffffff2b;text-decoration:none}
main{padding:14px 16px}
.crumbs{margin:0 0 12px;padding:7px 11px;background:#f1f4fa;border:1px solid #c5cfe3;border-radius:4px;font-size:11px}
h2{margin:0 0 12px;font:bold 19px/1.3 "Trebuchet MS",Tahoma,sans-serif;color:#25365c}
.box{margin:0 0 16px;border:1px solid #5c7099;border-radius:5px 5px 3px 3px;overflow:hidden}
.box>h3,caption{margin:0;padding:8px 12px;background:linear-gradient(#8298c4,#536a9b);color:#fff;font:bold 13px/1.3 Verdana,sans-serif;text-align:left;text-shadow:0 1px 1px #0008}
caption span{display:block;margin-top:2px;font-size:11px;font-weight:normal}
table{width:100%;border-collapse:collapse}
th{padding:5px 10px;background:linear-gradient(#f3e8c9,#e3cf98);color:#4a3a0c;font-size:11px;text-align:left;border-bottom:1px solid #b9a566}
td{padding:9px 10px;background:#f5f5ff;border-top:1px solid #d3d9ea;vertical-align:top;overflow-wrap:anywhere}tbody tr:nth-child(even) td{background:#e8ebf7}tbody tr:hover td{background:#fff8e4}
.number{text-align:center;white-space:nowrap}.when{width:190px;font-size:11px}.icon{width:44px;padding-right:0}
.folder{display:block;position:relative;width:26px;height:18px;margin-top:4px;border:1px solid #42598c;border-radius:2px;background:linear-gradient(#b9c8e8,#6f88bd)}.folder:before{content:"";position:absolute;left:-1px;top:-5px;width:12px;height:5px;border:1px solid #42598c;border-bottom:0;border-radius:2px 2px 0 0;background:#b9c8e8}
.hot .folder{border-color:#a34700;background:linear-gradient(#ffd08a,#e87b10)}.hot .folder:before{border-color:#a34700;background:#ffd08a}.done .folder{border-color:#27641f;background:linear-gradient(#b5e0a5,#4f9a3f)}.done .folder:before{border-color:#27641f;background:#b5e0a5}
.title{font-size:13px;font-weight:bold}.small{color:#4a5368;font-size:11px}
.prefix{display:inline-block;padding:0 6px;border-radius:3px;background:#2f7325;color:#fff;font-size:11px;font-weight:bold}
.post{margin:0 0 12px;border:1px solid #5c7099;border-radius:5px 5px 3px 3px;overflow:hidden}.post:target{border-color:#e27400;box-shadow:0 0 0 3px #ffc06999}
.bar{display:flex;justify-content:space-between;gap:12px;padding:6px 11px;background:linear-gradient(#8298c4,#536a9b);color:#fff;font-size:11px}.bar a{color:#fff;font-weight:bold}
.inner{display:flex}.who{flex:0 0 178px;padding:12px;background:#e8ebf7;border-right:1px solid #c5cfe3;font-size:11px}.who .name{font-size:14px;font-weight:bold;overflow-wrap:anywhere}
.role{margin:2px 0 4px;color:#4a5368}.pips{display:flex;gap:2px;margin:0 0 8px}.pips i{width:11px;height:7px;border:1px solid #8f4a00;border-radius:1px;background:linear-gradient(#ffd08a,#e87b10)}
.face{display:block;width:100px;height:100px;border:1px solid #7a8bb0;border-radius:3px;background-size:cover;image-rendering:pixelated;box-shadow:0 1px 3px #0004}
dl{display:grid;grid-template-columns:auto 1fr;gap:1px 7px;margin:9px 0 0}dt{color:#4a5368}dd{margin:0;font-weight:bold}
.said{flex:1;min-width:0;padding:14px 16px;background:#fdfdff;overflow-wrap:anywhere}
.text{font-size:13px;line-height:1.65;max-width:78ch}.text p{margin:0 0 10px}.text ul,.text ol{margin:0 0 11px;padding-left:24px}.text li{margin:0 0 4px}.text>:last-child{margin-bottom:0}
.text a{border-bottom:1px solid #22229c55}.text a:hover{text-decoration:none;border-color:#c03c00}
.text a.pr,.text a.issue{display:inline-block;padding:0 6px;border:1px solid;border-radius:3px;font-size:12px;line-height:1.5;font-weight:bold}.text a.pr{background:#fff1e4;border-color:#e0a070;color:#a03c00}.text a.issue{background:#e6effd;border-color:#8fb0e4;color:#0b4aa8}
.text a.user{border:0;font-weight:bold}
code{padding:1px 4px;background:#eef1f6;border:1px solid #cdd5e4;border-radius:3px;color:#7a1f4d;font:12px/1.4 Consolas,Menlo,"Courier New",monospace}
.code{margin:0 0 11px}.code b,.quote b{display:block;font-size:11px}.code pre{margin:2px 0 0;padding:9px;background:#f4f6fa;border:1px inset #c5cfe3;font:12px/1.5 Consolas,Menlo,monospace;overflow-x:auto}
blockquote{margin:0 0 11px;padding:8px 12px;background:#eef1f8;border:1px solid #c5cfe3;border-left:4px solid #8298c4}
figure{margin:12px 0 0}figure img{display:block;max-width:100%;max-height:560px;padding:4px;background:#fff;border:1px solid #a9b5cf}figcaption{margin-top:4px;color:#4a5368;font-size:11px}
.thanks{margin:14px 0 0;padding:8px 11px;background:#f4f8ec;border:1px solid #c5d8a4;border-radius:4px;font-size:11px}.thanks ul{margin:3px 0 0;padding:0;list-style:none}.thanks span{font-size:14px}
.jump{display:flex;justify-content:space-between;gap:12px;margin:0 0 12px}.button{display:inline-block;padding:5px 12px;border:1px solid #42598c;border-radius:4px;background:linear-gradient(#8298c4,#4c6190);color:#fff;font-size:11px;font-weight:bold;text-shadow:0 1px 1px #0008}.button:hover{color:#fff;background:linear-gradient(#ffb04d,#dc6f00);border-color:#a34700;text-decoration:none}
[hidden]{display:none!important}mark,::highlight(found){background:#ffe58a;color:#1c1c1c}.top-row{align-items:flex-start}.snippet{margin-top:4px;font-size:12px}.clip{display:inline-block;padding:0 6px;border:1px solid #c9a24a;border-radius:3px;background:#fff3cf;color:#5c4300;font-size:11px;font-weight:bold}.clip:before{content:"\\1F4CE\\FE0E  "}.thumbs{display:flex;flex-wrap:wrap;gap:7px;margin-top:7px}.thumbs img{display:block;height:72px;max-width:150px;padding:2px;background:#fff;border:1px solid #a9b5cf}.thumbs a:hover img{border-color:#e27400}
.stats{padding:11px 13px;background:#f5f5ff;font-size:12px}.stats p{margin:0 0 6px}.stats p:last-child{margin:0}
.profile{display:flex;gap:18px;padding:16px;background:#f5f5ff}.profile .face{width:144px;height:144px;flex:none}.profile h2{margin:0}.profile dl{font-size:12px;gap:3px 12px}
.crew{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin:0;padding:12px;background:#f5f5ff;list-style:none}.crew li{display:flex;gap:10px;min-width:0;padding:8px;background:#fff;border:1px solid #c5cfe3;border-radius:4px;overflow-wrap:anywhere}.crew li>div{min-width:0}.crew .lead{background:#fff8e6;border-color:#d9b65c}.crew .face{width:52px;height:52px;flex:none}.stats ul{margin:0;padding-left:20px}
.row{display:flex;align-items:center;gap:10px}.row .face{width:44px;height:44px;flex:none}
.foot{padding:11px;background:linear-gradient(#5c7099,#3c507d);color:#fff;font-size:11px;text-align:center}.foot a{color:#ffdf9e}
.view{display:none}.view:target,.view:has(:target){display:block}main:not(:has(:target)) .index{display:block}.view,.post{scroll-margin-top:170px}.view .box{scroll-margin-top:12px}figure{scroll-margin-top:90px}figure:target img{border-color:#e27400;box-shadow:0 0 0 3px #ffc06999}
.gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(185px,1fr));gap:12px;margin:0;padding:13px;background:#f5f5ff;list-style:none}.gallery li{min-width:0;padding:8px;background:#fff;border:1px solid #c5cfe3;border-radius:4px;overflow-wrap:anywhere}.gallery .shot{display:flex;align-items:center;justify-content:center;height:150px;margin:0 0 7px;background:#eef1f8}.gallery img{max-width:100%;max-height:150px}.gallery li:hover{border-color:#e27400}.searching .view{display:none!important}.searching #found{display:block!important}
.answer{display:none;margin:0 16px 16px}.scripted .answer{display:block}
.tabs .has-new{background:#e27400}.tabs .light{margin-left:auto;padding:8px 6px;color:#fff;font-size:11px}.light:before{content:"";display:inline-block;width:8px;height:8px;margin-right:6px;border:1px solid #0006;border-radius:50%;background:#c9ced8}.light.on:before{background:#7fdc5a}
#alerts tr.fresh td{background:#fff3cf}#new .answer{margin:0}.writable .locked,body:not(.writable) .answer .form{display:none}.starts{display:none;margin:0 0 12px;text-align:right}.writable .starts{display:block}.pager{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin:0 0 12px}.pager [aria-current]{background:linear-gradient(#ffb04d,#dc6f00);border-color:#a34700}.read-row{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin:0 0 12px}.kinds{display:flex;flex-wrap:wrap;gap:5px}.kinds .has-new{font-weight:bold}.kinds [aria-pressed=true]{background:linear-gradient(#ffb04d,#dc6f00);border-color:#a34700}
.emojis{display:none;flex-wrap:wrap;gap:4px;margin-top:12px}.writable .emojis{display:flex}.emoji{padding:2px 7px;border:1px solid #c5cfe3;border-radius:4px;background:#f1f4fa;font-size:14px;line-height:1.5}.emoji:hover{border-color:#e27400;background:#fff8e4}.emoji[aria-pressed=true]{border-color:#e27400;background:#ffe2b8}.popup.failed{border-color:#a01818;color:#a01818}.popups{position:fixed;right:16px;bottom:16px;z-index:5;display:grid;gap:8px;width:min(320px,calc(100vw - 32px))}.popup{padding:10px 13px;background:#fff8e4;border:1px solid #c9a24a;border-left:4px solid #e27400;border-radius:4px;box-shadow:0 3px 12px #0005;font-size:12px;font-weight:bold;overflow-wrap:anywhere}
.answer .form{padding:13px;background:#f5f5ff}.answer textarea,.answer input,.answer select{display:block;width:100%;padding:8px;border:1px solid #7a8bb0;border-radius:3px;box-shadow:inset 0 1px 3px #0003;font:13px/1.55 Verdana,sans-serif;resize:vertical}.answer textarea{min-height:120px}.answer label{display:block;margin:0 0 10px;font-size:11px;font-weight:bold}.answer label>*{margin-top:3px;font-weight:normal}.answer :is(textarea,input,select):focus-visible{outline:2px solid #ff9a2e;outline-offset:1px}
.memes{margin-top:9px;padding:10px;border:1px solid #c5cfe3;border-radius:4px;background:#fff}.meme-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-top:9px;max-height:380px;overflow-y:auto}.meme-grid button{min-width:0;padding:5px;border:1px solid #c5cfe3;border-radius:4px;background:#f5f5ff;color:#1c1c1c;font-size:11px;overflow-wrap:anywhere}.meme-grid button:hover{border-color:#e27400}.meme-grid img{display:block;width:100%;height:90px;margin:0 0 4px;object-fit:contain}.meme-make{display:grid;gap:7px}.meme-make img{max-width:100%;max-height:240px}.meme-row{display:flex;flex-wrap:wrap;gap:7px}.attached{margin-top:7px;font-size:12px}.attached button{margin-left:8px}
.answer .send{display:flex;align-items:center;gap:12px;margin-top:9px}button{cursor:pointer;font-family:inherit}button:focus-visible{outline:2px solid #ff9a2e;outline-offset:1px}button:disabled{opacity:.6;cursor:default}.names{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}.names:empty{display:none}.names button{padding:3px 8px;border:1px solid #8fb0e4;border-radius:3px;background:#e6effd;color:#22229c;font-size:12px}.failed{color:#a01818;font-weight:bold}
.bar .to{display:none;margin-right:12px;padding:0;border:0;background:none;color:#fff;font-size:11px;font-weight:bold}.scripted.writable .bar .to{display:inline}.bar .to:hover{text-decoration:underline}
.shouts{margin:0;padding:6px 10px;list-style:none;max-height:150px;overflow-y:auto;background:#fff}.shouts li{padding:3px 0;border-bottom:1px dotted #c5cfe3;overflow-wrap:anywhere}.shouts li:last-child{border-bottom:0}.shouts time{color:#5b6478;font-size:11px}.shout-row{display:none;gap:6px;padding:7px 10px;border-top:1px solid #c5cfe3;background:#e9edf7}.writable .shout-row{display:flex}.shout-row input{flex:1;min-width:0}.shout-row .state:empty{display:none}.shout-row .state{align-self:center}.shout-row{flex-wrap:wrap}.shout-row .names{flex-basis:100%}.shout-row .names:empty{display:none}.panes{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 12px}.panes [aria-pressed=true]{background:linear-gradient(#ffb04d,#dc6f00);border-color:#a34700}
.stats.text{max-width:none}.mind-edit{display:none}.writable .mind-edit{display:inline}.memo{margin:0;padding:0;list-style:none}.memo li{padding:5px 0;border-top:1px solid #dfe3ee;overflow-wrap:anywhere}.memo li:first-child{border-top:0}.mind-edit,.memo .small{font-size:11px}a.small{color:#22229c}.stats h4{margin:12px 0 2px;font-size:12px}.stats h4:first-child{margin-top:0}.mind-top{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:0 0 8px}.skills details{border-top:1px solid #dfe3ee;padding:7px 0}.skills details:first-child{border-top:0}.skills summary{cursor:pointer}.skills details .text{margin:6px 0 2px 14px}.skills .text h4{margin:10px 0 2px}.new-skill{padding:0 5px;border-radius:3px;background:#ffe2b8;color:#8a3a00;font-size:11px}#mind .answer{margin:0}#mind .drop{margin-left:auto}#mind textarea.long{min-height:320px;font-family:ui-monospace,Menlo,monospace;font-size:12px}
.staff{display:none}.writable .staff{display:inline-block}.staff.small{margin-top:3px;color:#22229c}.staff.small:hover{color:#c03c00}.crew button.staff,td .staff{margin-top:5px}
.status{display:inline-block;color:#4a5368;font-size:11px;font-weight:normal;white-space:nowrap}.status:before{content:"";display:inline-block;width:8px;height:8px;margin-right:4px;border:1px solid #7a8296;border-radius:50%;background:#fff}.status.on{color:#22601a}.status.on:before{border-color:#27641f;background:#5fc13c}.status.gone{padding:0 6px;border:1px solid #b9a0a0;border-radius:3px;background:#f6ecec;color:#7a2a2a}.status.gone:before{display:none}.who .status,.profile .role+.status{margin-bottom:6px}
#hire .answer,#leave .answer{margin:0}.answer textarea[data-field]{min-height:70px}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 12px}.answer label.check{display:flex;align-items:center;gap:7px;font-size:12px}.answer label.check input{width:auto;margin:0;box-shadow:none}
.bio,.permit{display:none}.writable .permit{display:inline-block;margin-left:6px;padding:1px 8px;font-size:11px}.all{padding:0 4px;border-radius:3px;background:#ffe2b8;color:#8a3a00}
.who-card{position:fixed;z-index:6;width:min(340px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;background:#f5f5ff;border:1px solid #5c7099;border-radius:6px;box-shadow:0 4px 18px #0006;font-size:12px}.who-card .profile{display:flex;gap:12px;padding:12px;background:none}.who-card .profile>div{min-width:0;flex:1}.who-card .profile .face{width:72px;height:72px}.who-card h2{font-size:15px}.who-card .bio{display:block;margin:6px 0}.who-card .more{display:none}
@media(max-width:680px){body{padding:4px}main{padding:8px}.inner{display:block}.who{border:0;border-bottom:1px solid #c5cfe3;overflow:hidden}.who .face{float:left;width:58px;height:58px;margin-right:11px}.who dl{display:none}.when,.author{display:none}.profile{display:block}.tabs a{padding:8px 9px}.find input{width:100%}}
`

const SCRIPT = `
const LIMIT=300,PREFIX='#search='
const box=document.querySelector('.find input'),found=document.querySelector('#found')
document.body.classList.add('scripted')
const termsOf=text=>[...text.matchAll(/"([^"]+)"|(\\S+)/g)].map(match=>(match[1]||match[2]).replaceAll('"','').toLowerCase().trim()).filter(Boolean)
const has=(text,terms)=>terms.every(term=>text.includes(term))
const make=(tag,kind,text)=>{const one=document.createElement(tag);if(kind)one.className=kind;if(text)one.textContent=text;return one}
const patternOf=terms=>new RegExp('('+terms.map(term=>term.replace(/[.*+?^\${}()|[\\]\\\\]/g,'\\\\$&')).join('|')+')','gi')
const marked=(target,text,terms)=>{text.split(patternOf(terms)).forEach((part,index)=>target.append(index%2?make('mark','',part):part));return target}
const around=(text,terms)=>{const flat=text.replace(/\\s+/g,' '),low=flat.toLowerCase(),at=Math.min(...terms.map(term=>low.indexOf(term)).filter(place=>place>=0)),from=Math.max(0,at===Infinity?0:at-90);return(from?'...':'')+flat.slice(from,from+280)+(from+280<flat.length?'...':'')}
let posts,threads,members
const rowsOf=selector=>[...document.querySelectorAll(selector)].map(node=>({node,text:node.dataset.find.toLowerCase()}))
const collect=()=>{posts=[...document.querySelectorAll('.post')].map(node=>({id:node.id,when:node.querySelector('.bar span').textContent,at:node.dataset.at,from:node.querySelector('.name').textContent,face:node.querySelector('.who .face').className,images:node.querySelectorAll('figure').length,title:node.closest('.view').querySelector('h2').textContent.trim(),text:node.dataset.find})).sort((one,two)=>two.at.localeCompare(one.at));threads=rowsOf('[data-home]>tr[data-find]');members=rowsOf('#members tr[data-find]')}
collect()
const fill=(id,rows,total)=>{const table=found.querySelector(id);table.hidden=!rows.length;table.tBodies[0].replaceChildren(...rows);table.caption.textContent=table.dataset.name+' ('+total+')'}
const copies=(rows,terms)=>rows.filter(row=>has(row.text,terms)).map(row=>{const copy=row.node.cloneNode(true);copy.hidden=false;const title=copy.querySelector('.title,b a');marked(title,title.textContent,terms);title.firstChild&&title.childNodes[0].nodeType===3&&title.childNodes[0].remove();return copy})
const line=(post,terms)=>{const row=make('tr'),cell=make('td'),flex=make('div','row top-row'),body=make('div'),link=marked(make('a','title'),post.title,terms),about=make('div','small',post.from+', '+post.when);link.href='#'+post.id;if(post.images)about.append(' ',make('span','clip',post.images+(post.images===1?' image':' images')));body.append(link,about,marked(make('div','snippet'),around(post.text,terms),terms));flex.append(make('span',post.face),body);cell.append(flex);row.append(cell);return row}
const numberIn=text=>/^#(\\d+)$/.exec(text.trim())?.[1]
const threadsFor=wanted=>{const all=threads.map(({node,text})=>{const link=node.querySelector('.title');return{node,text,id:link.hash.slice(8),title:link.textContent}})
return/^\\d+$/.test(wanted)?all.filter(one=>one.id.startsWith(wanted)).sort((one,two)=>one.id-two.id):all.filter(one=>has(one.text,termsOf(wanted)))}
const search=()=>{const terms=termsOf(box.value);document.body.classList.toggle('searching',terms.length>0);if(!terms.length)return
const hits=posts.filter(post=>{const text=post.text.toLowerCase();return terms.some(term=>text.includes(term))&&has((text+' '+post.from+' '+post.title).toLowerCase(),terms)})
const number=numberIn(box.value)
if(number){hits.length=0;terms.length=0}
const people=number?[]:copies(members,terms),topics=number?threadsFor(number).map(({node})=>{const copy=node.cloneNode(true);copy.hidden=false;return copy}):copies(threads,terms),total=people.length+topics.length+hits.length
fill('#found-members',people,people.length);fill('#found-threads',topics,topics.length);fill('#found-posts',hits.slice(0,LIMIT).map(post=>line(post,terms)),hits.length)
found.querySelector('h2').textContent=total?'Search results for: '+box.value.trim():'Nothing found for: '+box.value.trim()
found.querySelector('.note').textContent=hits.length>LIMIT?'Showing the newest '+LIMIT+' posts. Add a word to narrow it down.':number&&total?'Press Enter to open thread '+number+'.':total?'':number?'There is no thread with that number.':'Try fewer words, or part of a word.'}
box.addEventListener('keydown',event=>{const number=numberIn(box.value);if(event.key==='Enter'&&number&&document.getElementById('thread-'+number)){event.preventDefault();clearTimeout(timer);location.hash='#thread-'+number}})
const mark=terms=>{if(!window.CSS||!CSS.highlights)return;CSS.highlights.delete('found');const view=document.querySelector(':target');if(!view||!terms.length)return
const ranges=[],pattern=patternOf(terms);for(const part of view.querySelectorAll('.text')){const walk=document.createTreeWalker(part,NodeFilter.SHOW_TEXT);while(walk.nextNode())for(const match of walk.currentNode.data.matchAll(pattern)){const range=new Range();range.setStart(walk.currentNode,match.index);range.setEnd(walk.currentNode,match.index+match[0].length);ranges.push(range)}}
CSS.highlights.set('found',new Highlight(...ranges))}
let last=[]
const sync=()=>{const isSearch=location.hash.startsWith(PREFIX);if(isSearch)box.value=decodeURIComponent(location.hash.slice(PREFIX.length));else{last=termsOf(box.value);box.value=''}search();mark(isSearch?[]:last)}
let timer
box.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{const isSearch=location.hash.startsWith(PREFIX);if(!box.value.trim()){if(isSearch)location.hash='#top';return}
history[isSearch?'replaceState':'pushState'](null,'',PREFIX+encodeURIComponent(box.value));search();scrollTo(0,0)},120)})
addEventListener('hashchange',sync);sync()
`

const PAGING = String.raw`
const drawPages=(nav,page,pages,turn,[before,after])=>{const wanted=page+'/'+pages;nav.hidden=pages<2;if(nav.dataset.drawn===wanted)return
nav.dataset.drawn=wanted;const step=(label,to,text)=>{const one=make('button','button',text||label);one.type='button';one.setAttribute('aria-label',label);one.disabled=to<1||to>pages;one.onclick=()=>turn(to);return one}
const shown=[...Array(pages).keys()].map(index=>index+1).filter(number=>number===1||number===pages||Math.abs(number-page)<3)
nav.replaceChildren(step(before+' page',page-1,before),...shown.flatMap((number,index)=>{const one=step('Page '+number,number,String(number));if(number===page)one.setAttribute('aria-current','page');return index&&number-shown[index-1]>1?[make('span','','...'),one]:[one]}),step(after+' page',page+1,after),make('span','small','Page '+page+' of '+pages))}
const openPages=new Map()
const paginate=(root=document)=>{for(const list of root.querySelectorAll('[data-list]')){const id=list.dataset.list,size=Number(list.dataset.size),items=[...list.children],pages=Math.max(1,Math.ceil(items.length/size)),page=Math.min(openPages.get(id)||1,pages)
items.forEach((item,index)=>{item.hidden=Math.floor(index/size)+1!==page})
for(const place of['top','bottom']){const nav=document.getElementById('pages-'+id+'-'+place);if(nav)drawPages(nav,page,pages,to=>{openPages.set(id,to);paginate(list.parentNode.closest('.view'));const box=list.closest('table')||list.closest('.view');box.scrollIntoView();document.getElementById(nav.id).querySelector('[aria-current]').focus({preventScroll:true})},['Previous','Next'])}}}
const reveal=()=>{const target=document.getElementById(location.hash.slice(1));if(!target)return
const item=target.closest('[data-list]>*'),list=item&&item.parentNode
if(list)openPages.set(list.dataset.list,Math.floor([...list.children].indexOf(item)/Number(list.dataset.size))+1);else if(target.classList.contains('view'))for(const one of target.querySelectorAll('[data-list]'))openPages.delete(one.dataset.list)
const pane=target.closest('.pane');if(pane){panes.set(pane.closest('.view').id,pane.dataset.pane);drawPanes();target.scrollIntoView()}
if(target.nodeName==='DETAILS')target.open=true
const view=target.closest('.view');if(view)paginate(view);if(list)target.scrollIntoView()}
addEventListener('hashchange',reveal);document.addEventListener('click',event=>{const link=event.target.closest('a[href^="#"]');if(link&&link.getAttribute('href')===location.hash)reveal()})
const panes=new Map()
const drawPanes=()=>{for(const row of document.querySelectorAll('.panes')){const view=row.closest('.view'),buttons=[...row.children],chosen=buttons.find(one=>one.dataset.pane===panes.get(view.id))||buttons[0]
for(const one of buttons)one.setAttribute('aria-pressed',String(one===chosen))
for(const one of view.querySelectorAll('.pane'))one.hidden=one.dataset.pane!==chosen.dataset.pane}}
document.addEventListener('click',event=>{const one=event.target.closest('.panes button');if(one){panes.set(one.closest('.view').id,one.dataset.pane);drawPanes()}})
drawPanes();paginate();reveal()
const CARD_WAIT=350,CARD_LEAVE=200
let whoCard=null,whoLink=null,whoTimer
const hideWho=()=>{clearTimeout(whoTimer);whoCard?.remove();whoCard=whoLink=null}
const showWho=link=>{const profile=document.getElementById(link.hash.slice(1))?.querySelector('.profile');hideWho();if(!profile||!link.isConnected||!link.getClientRects().length)return
whoLink=link;whoCard=make('div','who-card');whoCard.append(profile.cloneNode(true));document.body.append(whoCard)
const at=link.getClientRects()[0],width=whoCard.offsetWidth,height=whoCard.offsetHeight,below=at.bottom+6
whoCard.style.left=Math.max(8,Math.min(at.left,innerWidth-width-8))+'px'
whoCard.style.top=Math.max(8,below+height+8<=innerHeight?below:at.top-height-6)+'px'}
document.addEventListener('pointerover',event=>{if(event.pointerType==='touch')return
if(event.target.closest('.who-card'))return clearTimeout(whoTimer)
const link=event.target.closest('a.user');if(link===whoLink&&link)return clearTimeout(whoTimer)
clearTimeout(whoTimer);if(link)whoTimer=setTimeout(()=>showWho(link),CARD_WAIT);else if(whoCard)whoTimer=setTimeout(hideWho,CARD_LEAVE)})
document.documentElement.addEventListener('pointerleave',hideWho)
document.addEventListener('focusin',event=>{const link=event.target.closest('a.user');if(link&&link.matches(':focus-visible')&&!link.closest('.who-card')){clearTimeout(whoTimer);whoTimer=setTimeout(()=>showWho(link),CARD_WAIT)}else if(!event.target.closest('.who-card'))hideWho()})
document.addEventListener('keydown',event=>{if(event.key==='Escape')hideWho()})
document.addEventListener('click',event=>{if(!event.target.closest('.who-card')||event.target.closest('a'))hideWho()})
addEventListener('hashchange',hideWho);addEventListener('scroll',hideWho,{passive:true})
`

const LIVE = String.raw`
const board=location.pathname.slice(1),KEY='bulletin-key-'+board,SEEN='bulletin-seen-'+board,PER_PAGE=20
if(location.hash.startsWith('#key=')){localStorage.setItem(KEY,location.hash.slice(5));history.replaceState(null,'','#top')}
const secret=localStorage.getItem(KEY),live=document.querySelector('#answer'),fresh=document.querySelector('#new'),light=document.querySelector('.light'),popups=document.querySelector('.popups'),tab=document.querySelector('.alerts-tab'),pager=document.querySelector('#alerts .pager'),readAll=document.querySelector('.read-all')
document.body.classList.toggle('writable',!!secret)
const viewed=()=>{const target=document.getElementById(location.hash.slice(1));return target&&!document.body.classList.contains('searching')?target.closest('.view'):null}
const popup=(text,href,isError)=>{const one=make(href?'a':'div',isError?'popup failed':'popup',text);if(href)one.href=href;one.onclick=()=>one.remove();popups.append(one);setTimeout(()=>one.remove(),9000);while(popups.childElementCount>4)popups.firstChild.remove()}

const sign=async payload=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret+'\n'+payload+'\n'+secret)))].map(byte=>byte.toString(16).padStart(2,'0')).join('')
const post=async body=>{const id=crypto.randomUUID(),payload=JSON.stringify({id,board,at:Date.now(),...body})
let response
try{response=await fetch('/'+board+'/reply',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,payload,signature:await sign(payload)})})}
catch{throw new Error('The forum is not running. Open this page again from the board.')}
const answer=await response.text();if(!response.ok)throw new Error(answer);return answer}

let emojis={},memeList=null
fetch('/emojis.json').then(response=>response.json()).then(all=>{emojis=all}).catch(()=>{})
const inCode=text=>text.split('\x60').length%2===0
const swapCode=field=>{const end=field.selectionStart,before=field.value.slice(0,end),code=/(^|[^\w:.\/]):([a-z0-9_+-]+):$/.exec(before);if(!code||!Object.hasOwn(emojis,code[2])||inCode(before))return
field.setRangeText(emojis[code[2]],end-code[2].length-2,end,'end')}
const loadMemes=()=>memeList??=fetch('/memes.json').then(async response=>{const text=await response.text();if(!response.ok)throw new Error(text);return JSON.parse(text)}).catch(error=>{memeList=null;throw error})
const memePicker=(root,area)=>{const panel=root.querySelector('.memes'),shown=root.querySelector('.attached');let meme=null
const press=(label,act)=>{const one=make('button','button',label);one.type='button';one.onclick=act;return one}
const drawMeme=()=>shown.replaceChildren(...(meme?['Meme: '+meme.name+', '+meme.captions.filter(Boolean).join(' / '),press('Remove',()=>{meme=null;drawMeme()})]:[]))
const imageOf=one=>{const image=make('img');image.loading='lazy';image.alt=one.name;image.src='/memes/'+one.id+'.jpg';return image}
const choose=one=>{const fields=Array.from({length:one.lines},(_,index)=>{const field=make('input');field.type='text';field.maxLength=150;field.placeholder=one.example[index]||'Caption '+(index+1);field.setAttribute('aria-label','Caption '+(index+1));field.addEventListener('input',()=>swapCode(field));field.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();(fields[index+1]||add).focus()}});return field})
const add=press('Add to message',()=>{const captions=fields.map(field=>field.value.trim());if(!captions.some(Boolean))return fields[0].focus()
meme={id:one.id,name:one.name,captions};drawMeme();panel.hidden=true;area.focus()})
const box=make('div','meme-make'),row=make('div','meme-row');row.append(add,press('Other memes',browse));box.append(make('b','',one.name),imageOf(one),...fields,row);panel.replaceChildren(box);fields[0].focus()}
const browse=async()=>{panel.hidden=false;panel.replaceChildren('Loading the memes...')
let list;try{list=await loadMemes()}catch(error){return panel.replaceChildren(error.message)}
const find=make('input'),grid=make('div','meme-grid');find.type='search';find.placeholder='Search memes';find.setAttribute('aria-label','Search memes')
const fill=()=>{const terms=termsOf(find.value),hits=list.filter(one=>has([one.name,...one.keywords,...one.example].join(' ').toLowerCase(),terms));grid.replaceChildren(...(hits.length?hits.map(one=>{const button=make('button');button.type='button';button.append(imageOf(one),one.name);button.onclick=()=>choose(one);return button}):['No memes match. Try fewer words.']))}
find.addEventListener('input',fill);fill();panel.replaceChildren(find,grid);find.focus()}
root.querySelector('.meme-open').addEventListener('click',()=>{if(panel.hidden)browse();else panel.hidden=true})
return{get given(){return meme?{meme:{id:meme.id,captions:meme.captions}}:{}},clear:()=>{meme=null;drawMeme();panel.hidden=true}}}

const HASH=/(^|[\s(])((?:threads? )?#(?!\s)([^\n#@]{0,40}))$/i
const threadAt=field=>{const before=field.value.slice(0,field.selectionStart);return inCode(before)?null:HASH.exec(before)}
const threadChoices=(field,names,after)=>{const found=threadAt(field);if(!found)return false
names.replaceChildren(...threadsFor(found[3]).slice(0,8).map(({id,title})=>{const one=make('button','','#'+id+' '+(title.length>60?title.slice(0,60)+'...':title));one.type='button';one.onclick=()=>{const at=field.selectionStart;field.setRangeText('thread #'+id+' ',at-found[2].length,at,'end');names.replaceChildren();after();field.focus()};return one}));return true}
const compose=(root,draftOf,submit)=>{const area=root.querySelector('textarea'),names=root.querySelector('.names'),state=root.querySelector('.state'),button=root.querySelector('.send button');let isBusy=false
const tell=(text,isError)=>{state.textContent=text;state.classList.toggle('failed',!!isError)}
const keep=()=>sessionStorage.setItem(draftOf(),area.value)
const memes=memePicker(root,area)
const codeAt=()=>{const before=area.value.slice(0,area.selectionStart);return inCode(before)?null:/(^|[^\w:.\/]):([a-z0-9_+-]{2,40})$/.exec(before)}
const suggestEmoji=code=>names.replaceChildren(...Object.keys(emojis).filter(name=>name.startsWith(code)).sort((one,two)=>one.length-two.length).slice(0,8).map(name=>{const one=make('button','',emojis[name]+' :'+name+':');one.type='button';one.onclick=()=>{const at=area.selectionStart;area.setRangeText(emojis[name],at-code.length-1,at,'end');names.replaceChildren();keep();area.focus()};return one}))
const wordAt=()=>/(^|\s)@([^@\n]{0,40})$/u.exec(area.value.slice(0,area.selectionStart))
const pick=name=>{const word=wordAt(),from=word?area.selectionStart-word[2].length-1:area.selectionStart;area.setRangeText('@'+name+' ',from,area.selectionStart,'end');names.replaceChildren();keep();area.focus()}
const suggest=()=>{const code=codeAt();if(code)return suggestEmoji(code[2])
if(threadChoices(area,names,keep))return
const word=wordAt(),everyone=[...document.querySelectorAll('#members .here .user')].map(one=>one.textContent).filter(name=>name.toLowerCase()!=='user')
const starts=name=>name.toLowerCase().startsWith(word[2].toLowerCase())
names.replaceChildren(...(word?[...everyone.filter(starts).slice(0,8),...['everyone'].filter(starts)].map(name=>{const one=make('button','','@'+name);one.type='button';one.onclick=()=>pick(name);return one}):[]))}
const send=async()=>{if(isBusy)return
isBusy=true;tell('Posting...')
try{await submit(area,tell,memes)}catch(error){tell(error.message+' Your text is kept.',true)}finally{isBusy=false}}
area.addEventListener('input',()=>{swapCode(area);keep();suggest();if(!isBusy)tell('')})
area.addEventListener('keydown',event=>{if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)){event.preventDefault();send()}else if(event.key==='Tab'&&!event.shiftKey&&names.firstChild){event.preventDefault();names.firstChild.click()}else if(event.key==='Escape')names.replaceChildren()})
button.addEventListener('click',send)
return{area,keep,load:()=>{memes.clear();area.value=sessionStorage.getItem(draftOf())||'';names.replaceChildren();if(!isBusy)tell('')}}}

let thread=0
const draftOf=()=>'bulletin-draft-'+board+'-'+thread
const reply=compose(live,draftOf,async(area,tell,memes)=>{const text=area.value.trim(),to=thread,draft=draftOf();const given=memes.given;if(!text&&!given.meme)return tell('Write something first.',true)
const place=await post({thread:to,text,...given});sessionStorage.removeItem(draft)
if(thread===to){memes.clear();area.value='';tell('Posted.')}
refresh().catch(()=>{}).then(()=>{if(thread===to&&viewed())location.hash='#thread-'+to+'-post-'+place})})
const places=fresh.querySelector('.place'),newPlace=fresh.querySelector('.new-place'),newName=newPlace.querySelector('input'),newHome=newPlace.querySelector('select')
const choosePlace=()=>{newPlace.hidden=places.value!=='';if(newPlace.hidden)return
const optionOf=(value,label)=>{const one=make('option','',label);one.value=value;return one}
newHome.replaceChildren(optionOf('','Nothing, it is a main category'),...[...places.options].filter(one=>one.dataset.top).map(one=>optionOf(one.value,one.value)));newName.focus()}
places.addEventListener('change',choosePlace)
const title=fresh.querySelector('.title-box'),TITLE='bulletin-title-'+board,starter=compose(fresh,()=>'bulletin-draft-'+board+'-new',async(area,tell,memes)=>{const isNew=places.value==='',start={section:places.value,...memes.given,...(isNew&&{category:{name:newName.value.trim(),parent:newHome.value}}),title:title.value.trim(),text:area.value.trim()}
if(isNew&&!newName.value.trim())return tell('Give the new category a name.',true)
if(!start.title||(!start.text&&!start.meme))return tell('A thread needs a title and a message.',true)
const id=await post({start});tell('');title.value=area.value=newName.value='';memes.clear();if(isNew){places.selectedIndex=0;choosePlace()}
title.dispatchEvent(new Event('input'));area.dispatchEvent(new Event('input'))
refresh().catch(()=>{}).then(()=>{location.hash='#thread-'+id})})
title.value=sessionStorage.getItem(TITLE)||'';title.addEventListener('input',()=>swapCode(title));title.addEventListener('input',()=>sessionStorage.setItem(TITLE,title.value));starter.load()
const place=()=>{const view=viewed();live.hidden=!view||!view.id.startsWith('thread-');if(live.hidden)return
const id=Number(view.id.slice(7));if(id!==thread){thread=id;reply.load()}}

const reacting=new Set()
const react=async button=>{const{thread,post:number,emoji}=button.dataset,id=[thread,number,emoji].join(' ');if(reacting.has(id))return
reacting.add(id);const was=button.getAttribute('aria-pressed');button.setAttribute('aria-pressed',String(was!=='true'))
try{await post({reaction:{thread:Number(thread),post:Number(number),emoji}});await refresh().catch(()=>{})}
catch(error){button.setAttribute('aria-pressed',was);popup(error.message,null,true)}finally{reacting.delete(id)}}
const permit=async button=>{const{name,allow}=button.dataset;button.disabled=true
try{await post({permit:{name,isAllowed:!!allow}});await refresh().catch(()=>{});popup(name+(allow?' can now tag @everyone.':' can no longer tag @everyone.'))}catch(error){popup(error.message,null,true)}finally{button.disabled=false}}
document.addEventListener('click',event=>{const allowing=event.target.closest('.permit');if(allowing)return void permit(allowing)
const emoji=event.target.closest('.emoji');if(emoji)return void react(emoji)
const to=event.target.closest('.to');if(!to)return
const{area,keep}=reply,tag='@'+to.dataset.name+' ';if(!area.value.includes(tag)){area.setRangeText((area.value&&!/\s$/.test(area.value)?'\n':'')+tag,area.value.length,area.value.length,'end');keep()}
live.scrollIntoView({block:'center'});area.focus({preventScroll:true})})

const hireView=document.querySelector('#hire'),leaveView=document.querySelector('#leave'),MODELS=['opus','sonnet','haiku','fable']
const teamsNow=()=>JSON.parse(hireView.dataset.teams)
const fieldOf=(root,name)=>root.querySelector('[data-field='+name+']')
const options=(select,list,wanted=select.value)=>{const drawn=JSON.stringify(list);if(select.dataset.drawn!==drawn){select.dataset.drawn=drawn;select.replaceChildren(...list.map(([value,label])=>{const one=make('option','',label);one.value=value;return one}))}
select.value=list.some(([value])=>value===wanted)?wanted:list[0]?.[0]??''}
const jobIn=root=>{const field=name=>fieldOf(root,name),quirks=root.querySelector('.quirks')
const toggle=()=>{quirks.hidden=field('auto').checked};field('auto').addEventListener('change',()=>{toggle();if(!quirks.hidden)field('name').focus()})
return{field,draw:(team,job={},skip)=>{const bosses=[...new Set([...(team?.members||[]).map(one=>one.name),...(team?.members||[]).map(one=>one.reportsTo).filter(Boolean)])].filter(one=>one!==skip),models=[...new Set([...MODELS,...(team?.members||[]).map(one=>one.model)])]
options(field('model'),models.map(one=>[one,one[0].toUpperCase()+one.slice(1)]),job.model);options(field('reportsTo'),[['','Not set'],...bosses.map(one=>[one,one])],job.reportsTo)
for(const name of['role','speciality','level','effort'])if(name in job)field(name).value=job[name]||''},
read:()=>{const names=['role','speciality','model','effort','level','reportsTo',...(field('auto').checked?[]:['name','gender','character'])],job=Object.fromEntries(names.map(name=>[name,field(name).value.trim()]).filter(([,value])=>value))
if(!job.role)throw new Error('Give the job a title.');if(!field('auto').checked&&!job.name)throw new Error('Give them a name, or let the coordinator choose.');return job},
clear:()=>{for(const name of['role','speciality','level','effort','reportsTo','name','character'])field(name).value='';field('gender').value='neutral';field('auto').checked=true;toggle()}}}
const hireJob=jobIn(hireView),leaveJob=jobIn(leaveView),newJob=leaveView.querySelector('.new-job'),leaveButton=leaveView.querySelector('.send button')
const whoNow=()=>{const[team,name]=JSON.parse(fieldOf(leaveView,'who').value||'["",""]'),found=teamsNow().find(one=>one.name===team);return{team:found,one:found?.members.find(one=>one.name===name)}}
const drawLeave=isNew=>{const{team,one}=whoNow(),isFiring=fieldOf(leaveView,'how').value==='fired';newJob.hidden=!fieldOf(leaveView,'replace').value;leaveJob.draw(team,isNew&&one?{role:one.role,speciality:one.speciality,level:one.level,effort:one.effort,model:one.model,reportsTo:one.reportsTo||''}:{},one?.name);leaveButton.textContent=(isFiring?'Fire':'Retire')+(one?' '+one.name:'')}
const drawStaff=()=>{const teams=teamsNow(),pick=fieldOf(hireView,'team');options(pick,teams.map(one=>[one.name,one.name]));hireView.querySelector('.which').hidden=teams.length<2;hireJob.draw(teams.find(one=>one.name===pick.value))
const who=fieldOf(leaveView,'who'),was=who.value;options(who,teams.flatMap(team=>team.members.filter(one=>!one.isFixed).map(one=>[JSON.stringify([team.name,one.name]),one.name+', '+one.role])));drawLeave(who.value!==was)}
fieldOf(hireView,'team').addEventListener('change',drawStaff);fieldOf(leaveView,'who').addEventListener('change',()=>drawLeave(true));for(const name of['how','replace'])fieldOf(leaveView,name).addEventListener('change',()=>drawLeave(false))
const staffButton=(root,submit)=>{const button=root.querySelector('.send button'),state=root.querySelector('.state'),tell=(text,isError)=>{state.textContent=text;state.classList.toggle('failed',!!isError)}
root.addEventListener('input',()=>{if(!button.disabled)tell('')})
button.addEventListener('click',async()=>{button.disabled=true;tell('Saving...')
try{const said=await submit();tell('');await refresh().catch(()=>{});popup(said);location.hash='#teams'}catch(error){tell(error.message,true)}finally{button.disabled=false}})}
staffButton(hireView,async()=>{const person=hireJob.read(),said=await post({staff:{act:'hire',team:fieldOf(hireView,'team').value,person}});hireJob.clear();return said})
staffButton(leaveView,async()=>{const{team,one}=whoNow();if(!one)throw new Error('Choose who.');const replacement=fieldOf(leaveView,'replace').value?leaveJob.read():undefined,said=await post({staff:{act:'leave',team:team.name,name:one.name,how:fieldOf(leaveView,'how').value,reason:fieldOf(leaveView,'reason').value.trim(),replacement}})
fieldOf(leaveView,'reason').value=fieldOf(leaveView,'replace').value='';leaveJob.clear();return said})
document.addEventListener('click',async event=>{const link=event.target.closest('.staff');if(!link)return
const{team,name,opening}=link.dataset
if(link.classList.contains('hire')){fieldOf(hireView,'team').value=team;return drawStaff()}
if(link.classList.contains('leave')){fieldOf(leaveView,'who').value=JSON.stringify([team,name]);fieldOf(leaveView,'how').value='retired';fieldOf(leaveView,'reason').value=fieldOf(leaveView,'replace').value='';return drawLeave(true)}
link.disabled=true
try{const said=await post({staff:opening?{act:'close',team,opening}:{act:'rehire',team,name}});await refresh().catch(()=>{});popup(said)}catch(error){popup(error.message,null,true)}finally{link.disabled=false}})
drawStaff()

const shoutRow=document.querySelector('.shout-row'),shoutText=shoutRow.querySelector('input'),shoutButton=shoutRow.querySelector('button'),shoutState=shoutRow.querySelector('.state'),shoutNames=shoutRow.querySelector('.names'),keepShout=()=>sessionStorage.setItem(SHOUT,shoutText.value),SHOUT='bulletin-shout-'+board
const shout=async()=>{const text=shoutText.value.trim();if(!text||shoutButton.disabled)return shoutText.focus()
shoutButton.disabled=true;shoutState.classList.remove('failed');shoutState.textContent='Sending...'
try{await post({shout:{text}});if(shoutText.value.trim()===text)shoutText.value='';shoutNames.replaceChildren();sessionStorage.removeItem(SHOUT);shoutState.textContent='';await refresh().catch(()=>{});document.querySelector('.shouts').scrollTop=0}catch(error){shoutState.textContent=error.message;shoutState.classList.add('failed')}finally{shoutButton.disabled=false;shoutText.focus()}}
shoutText.value=sessionStorage.getItem(SHOUT)||'';shoutText.addEventListener('input',()=>{swapCode(shoutText);keepShout();if(!threadChoices(shoutText,shoutNames,keepShout))shoutNames.replaceChildren()})
shoutText.addEventListener('keydown',event=>{if(event.key==='Tab'&&!event.shiftKey&&shoutNames.firstChild){event.preventDefault();shoutNames.firstChild.click()}else if(event.key==='Escape')shoutNames.replaceChildren();else if(event.key==='Enter'&&!event.isComposing){event.preventDefault();shout()}});shoutButton.addEventListener('click',shout)

const mindView=document.querySelector('#mind'),mindText=mindView.querySelector('textarea'),mindAbout=mindView.querySelector('.mind-about'),[mindSave,mindDrop]=mindView.querySelectorAll('.send button'),mindState=mindView.querySelector('.state')
let mind=null,isSure=false
const tellMind=(text,isError)=>{mindState.textContent=text;mindState.classList.toggle('failed',!!isError)}
const unsure=()=>{isSure=false;mindDrop.textContent='Delete'}
const openMind=given=>{mind=given;const isSkill=!!mind.skill;mindView.querySelector('h3').textContent=mind.name+(isSkill?', skill '+mind.skill:', '+mind.label.toLowerCase());mindView.querySelector('.mind-label').textContent=isSkill?'The skill':'The line';mindAbout.hidden=!isSkill;mindAbout.querySelector('input').value=mind.about||'';mindText.maxLength=isSkill?8000:160;mindText.classList.toggle('long',isSkill);mindText.value=mind.text;unsure();tellMind('')}
const sendMind=async act=>{const{name,session,line,skill}=mind;mindSave.disabled=mindDrop.disabled=true;tellMind('Saving...')
try{const said=await post({mind:{act,name,session,line,skill,...(act==='edit'||act==='skill'?{text:mindText.value}:{}),...(act==='skill'?{about:mindAbout.querySelector('input').value}:{})}});tellMind('');await refresh().catch(()=>{});popup(said);if(location.hash==='#mind')history.back()}catch(error){tellMind(error.message,true)}finally{mindSave.disabled=mindDrop.disabled=false;unsure()}}
mindSave.addEventListener('click',()=>{if(mind)sendMind(mind.skill?'skill':'edit')})
mindDrop.addEventListener('click',()=>{if(!mind)return;if(!isSure){isSure=true;mindDrop.textContent='Delete for good';return}
sendMind(mind.skill?'skill-drop':'drop')})
document.addEventListener('click',event=>{const link=event.target.closest('.mind-edit');if(link)openMind(JSON.parse(link.dataset.mind))
const part=event.target.closest('[data-part]');if(part){for(const one of document.querySelectorAll('[data-part]'))one.setAttribute('aria-pressed',String(one===part));drawMinds()}})
document.addEventListener('change',event=>{if(event.target.closest('.mind-session'))drawMinds()})
const drawMinds=()=>{const part=document.querySelector('[data-part][aria-pressed=true]').dataset.part
for(const one of document.querySelectorAll('.mind-kind'))one.hidden=part?one.dataset.kind!==part:'empty' in one.dataset
for(const pick of document.querySelectorAll('.mind-session'))for(const one of pick.closest('.minds').querySelectorAll('.session'))one.hidden=one.dataset.session!==pick.value
if(!mind&&location.hash==='#mind')location.hash='#memory'}
drawMinds()

const alerts=()=>[...document.querySelectorAll('#alerts tr[data-alert]')]
let seen=JSON.parse(localStorage.getItem(SEEN)||'null'),page=1,kind=''
const saveSeen=()=>localStorage.setItem(SEEN,JSON.stringify(seen))
if(!seen){seen={until:alerts()[0]?.dataset.at||'',ids:[]};saveSeen()}
const isNew=row=>row.dataset.at>seen.until&&!seen.ids.includes(row.dataset.alert)
const name=document.title
const turn=to=>{page=to;drawAlerts();document.querySelector('#alerts').scrollIntoView();pager.querySelector('[aria-current]')?.focus({preventScroll:true})}
const kinds=[...document.querySelectorAll('#alerts .kinds button')]
const drawAlerts=()=>{const every=alerts(),count=every.filter(isNew).length,unread=one=>every.filter(row=>row.dataset.kind===one&&isNew(row)).length
if(!kind)kind=(kinds.find(one=>unread(one.dataset.kind))||kinds[0]).dataset.kind
for(const one of kinds){const fresh=unread(one.dataset.kind);one.textContent=one.dataset.label+(fresh?' ('+fresh+')':'');one.classList.toggle('has-new',fresh>0);one.setAttribute('aria-pressed',one.dataset.kind===kind)}
const rows=every.filter(row=>row.dataset.kind===kind),pages=Math.max(1,Math.ceil(rows.length/PER_PAGE));page=Math.min(page,pages)
for(const row of every)row.hidden=true
document.querySelector('#alerts .none').hidden=rows.length>0;rows.forEach((row,index)=>{row.hidden=Math.floor(index/PER_PAGE)+1!==page;row.classList.toggle('fresh',isNew(row))});drawPages(pager,page,pages,turn,['Newer','Older'])
readAll.disabled=!count;tab.textContent=count?'Notifications ('+count+')':'Notifications';tab.classList.toggle('has-new',count>0);document.title=(count?'('+count+') ':'')+name}
for(const one of kinds)one.addEventListener('click',()=>{kind=one.dataset.kind;page=1;drawAlerts()})
readAll.addEventListener('click',()=>{seen={until:alerts()[0]?.dataset.at||'',ids:[]};saveSeen();drawAlerts()})
const visit=()=>{const view=viewed();if(view&&document.visibilityState==='visible'){const read=alerts().filter(row=>row.dataset.thread===view.id&&isNew(row)).map(row=>row.dataset.alert)
if(read.length){const kept=new Set(alerts().map(row=>row.dataset.alert));seen.ids=[...seen.ids.filter(id=>kept.has(id)),...read];saveSeen()}}
drawAlerts()}
const pop=rows=>{if(rows.length>3)return popup(rows.length+' new notifications','#alerts');for(const row of rows){const link=row.querySelector('.title');popup(link.textContent,link.getAttribute('href'))}}

const isOwn=node=>node.id==='found'||(node.nodeType===1&&node.classList.contains('own'))
const morph=(old,now)=>{if(old.isEqualNode(now))return
if(old.nodeType!==1){old.data=now.data;return}
for(const {name}of[...old.attributes])if(!now.hasAttribute(name)&&name!=='open')old.removeAttribute(name)
for(const {name,value}of now.attributes)if(old.getAttribute(name)!==value)old.setAttribute(name,value)
const picked=old.nodeName==='SELECT'?old.value:null,known=new Map([...old.children].filter(one=>one.id).map(one=>[one.id,one]));let spot=old.firstChild
for(const child of[...now.childNodes]){const match=child.id?known.get(child.id):spot&&!spot.id&&spot.nodeName===child.nodeName?spot:null
if(!match){old.insertBefore(document.importNode(child,true),spot);continue}
if(match===spot)spot=spot.nextSibling;else old.insertBefore(match,spot)
if(!isOwn(child))morph(match,child)}
while(spot){const next=spot.nextSibling;spot.remove();spot=next}
if(picked!==null&&old.value!==picked&&[...old.options].some(one=>one.value===picked))old.value=picked}
let running=null,again=false
const update=async()=>{const response=await fetch(location.pathname,{cache:'no-store'});if(!response.ok)throw new Error('The page could not be loaded.')
const now=new DOMParser().parseFromString(await response.text(),'text/html'),before=new Set(alerts().map(row=>row.dataset.alert))
for(const part of['main','.brand','.foot','#faces'])morph(document.querySelector(part),now.querySelector(part))
drawStaff();drawMinds();drawPanes();paginate()
collect();if(document.body.classList.contains('searching'))search()
const added=alerts().filter(row=>!before.has(row.dataset.alert)&&isNew(row));if(added.length)pop(added);visit()}
const refresh=()=>{if(running){again=true;return running}
running=(async()=>{do{again=false;await update()}while(again)})().finally(()=>{running=null});return running}

let wait=1000
const connect=()=>{const socket=new WebSocket('ws://'+location.host+'/'+board+'/live')
socket.onopen=()=>{wait=1000;light.textContent='Live';light.classList.add('on');refresh().catch(()=>{})}
socket.onmessage=()=>refresh().catch(()=>{})
socket.onclose=()=>{light.textContent='Not connected';light.classList.remove('on');setTimeout(connect,wait);wait=Math.min(wait*2,15000)}}
const moved=()=>{place();visit()}
addEventListener('hashchange',moved);document.addEventListener('visibilitychange',visit);addEventListener('storage',event=>{if(event.key===SEEN&&event.newValue){seen=JSON.parse(event.newValue);drawAlerts()}})
box.addEventListener('input',()=>setTimeout(moved,200))
moved();connect()
`

const jobFields = (id, levels) => `<label>Job title<input data-field="role" type="text" maxlength="60" placeholder="For example: senior QA engineer"></label><label>Job description<textarea data-field="speciality" maxlength="400" placeholder="What they will do, and what they should be good at"></textarea></label><div class="fields"><label>Model<select data-field="model"></select></label><label>Effort<select data-field="effort">${['', 'low', 'medium', 'high', 'xhigh', 'max'].map(one => `<option value="${one}">${one ? one[0].toUpperCase() + one.slice(1) : 'Not set'}</option>`).join('')}</select></label><label>Level<input data-field="level" type="text" maxlength="24" list="levels-${id}" placeholder="For example: mid"></label><datalist id="levels-${id}">${levels.map(one => `<option value="${escape(one)}"></option>`).join('')}</datalist><label>Reports to<select data-field="reportsTo"></select></label></div><label class="check"><input data-field="auto" type="checkbox" checked> Let the coordinator choose the name and personality</label><div class="quirks" hidden><div class="fields"><label>Name<input data-field="name" type="text" maxlength="24"></label><label>Gender, for the avatar<select data-field="gender"><option value="female">Female</option><option value="male">Male</option><option value="neutral" selected>Neutral</option></select></label></div><label>Personality<textarea data-field="character" maxlength="600" placeholder="How they talk and what they are like. You can leave this empty"></textarea></label></div>`

export function pageOf({ title, teams = [], threads, categories, roles, faces, pictures, madeAt, download, limits = [], taggers = {}, online = [], board = '', minds = {}, shouts = [] }) {
  const all = threads.flatMap(thread => postsOf(thread).map((post, index) => ({ post, thread, place: index + 1, at: post.at })))
  const people = Object.values(Object.groupBy(all, ({ post }) => post.from.toLowerCase()))
    .map(written => ({ id: written[0].post.from.toLowerCase(), name: written[0].post.from, written, joined: written.map(({ at }) => at).sort()[0], received: written.reduce((sum, { post }) => sum + Object.values(post.reactions ?? {}).flat().length, 0) }))
    .sort((one, two) => one.joined.localeCompare(two.joined))
    .map((one, index) => ({ ...one, index: index + 1 }))
    .sort((one, two) => two.written.length - one.written.length)
  const idOf = name => name.toLowerCase()
  const mates = new Map(teams.flatMap(team => [...team.former, ...team.members].map(saved => [idOf(saved.name), { saved, team }])))
  const posted = new Set(people.map(({ id }) => id))
  const silent = [...mates].filter(([id]) => !posted.has(id)).map(([id, { saved }], index) => ({ id, name: saved.name, written: [], received: 0, index: people.length + index + 1 }))
  const everyone = [...people, ...silent]
  const known = new Map(everyone.map(one => [one.id, one]))
  const byId = new Map(threads.map(thread => [thread.id, thread]))
  const memberOf = name => known.get(name.toLowerCase())
  const roleOf = name => (name.toLowerCase() === 'user' ? 'Board owner' : (roles[idOf(name)] ?? mates.get(idOf(name))?.saved.role ?? 'Member'))
  const leftOf = name => {
    const saved = mates.get(idOf(name))?.saved
    return ['retired', 'fired'].includes(saved?.status) ? saved : null
  }
  const isHere = ({ name }) => !leftOf(name)
  const awake = new Set(online)
  const cap = text => text[0].toUpperCase() + text.slice(1)
  const status = name => {
    const gone = leftOf(name)
    if (gone) return `<span class="status gone">${cap(gone.status)}</span>`
    if (!download || idOf(name) === 'user') return ''
    return awake.has(idOf(name)) ? '<span class="status on">Online</span>' : '<span class="status">Offline</span>'
  }
  const slug = name => idOf(name).replace(/[^a-z0-9]/gu, letter => `_${letter.codePointAt(0).toString(36)}`)

  const user = (name, label = name) => (memberOf(name) ? `<a class="user" href="#member-${slug(name)}">${escape(label)}</a>` : escape(label))
  const face = name => `<span class="face face-${memberOf(name).index}"></span>`
  const external = (url, label, kind = '') => `<a${kind && ` class="${kind}"`} href="${escape(url)}" title="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`
  const link = found => {
    const url = found.replace(TRAILING, '')
    const rest = escape(found.slice(url.length))
    const [, repo, type, number] = REF.exec(url) ?? []
    if (repo) return external(url, `${repo}#${number}`, type === 'issues' ? 'issue' : 'pr') + rest
    const short = url.replace(/^https?:\/\/(www\.)?/, '')
    return external(url, short.length > 60 ? `${short.slice(0, 40)}...${short.slice(-15)}` : short) + rest
  }
  const token = found => {
    if (found.startsWith('`')) return `<code>${escape(found.slice(1, -1))}</code>`
    if (found.startsWith('**')) return `<b>${inline(found.slice(2, -2))}</b>`
    if (/^https?:/i.test(found)) return link(found)
    if (/^@everyone$/i.test(found)) return `<b class="all">${escape(found)}</b>`
    if (found.startsWith('@')) return user(found.slice(1), found)
    if (/^threads? /i.test(found)) {
      const id = Number(/\d+$/.exec(found)[0])
      return byId.has(id) ? `<a href="#thread-${id}" title="${escape(byId.get(id).title)}">${escape(found)}</a>` : escape(found)
    }
    return /[./]/.test(found) ? `<code>${escape(found)}</code>` : escape(found)
  }
  const TOKENS = tokensFor(everyone.map(({ name }) => name).filter(name => /\s/.test(name)).sort((one, two) => two.length - one.length).map(name => `${name.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}(?![\p{L}\p{N}_-])`))
  const inline = text => text.split(TOKENS).map((part, index) => (index % 2 ? token(part) : escape(part))).join('')

  const KINDS = [['ul', /^\s*[-*•]\s+/], ['ol', /^\s*\d+[.)]\s+/], ['quote', /^\s*>\s?/]]
  const kindOf = line => (line.trim() === '' ? 'gap' : (KINDS.find(([, pattern]) => pattern.test(line))?.[0] ?? 'p'))
  const drawBlock = ({ kind, lines }) => {
    if (kind === 'gap') return ''
    if (kind === 'p') return `<p>${lines.map(inline).join('<br>')}</p>`
    const bare = lines.map(line => inline(line.replace(KINDS.find(([name]) => name === kind)[1], '')))
    if (kind === 'quote') return `<blockquote>${bare.join('<br>')}</blockquote>`
    const start = kind === 'ol' ? Number(/\d+/.exec(lines[0])[0]) : 1
    return `<${kind}${start === 1 ? '' : ` start="${start}"`}>${bare.map(line => `<li>${line}</li>`).join('')}</${kind}>`
  }
  const blocks = text =>
    text.split('\n').reduce((list, line) => {
      const kind = kindOf(line)
      const last = list.at(-1)
      return last?.kind === kind ? [...list.slice(0, -1), { kind, lines: [...last.lines, line] }] : [...list, { kind, lines: [line] }]
    }, []).map(drawBlock).join('')
  const format = text => text.split(/```(?:\w*\n)?([\s\S]*?)```/).map((part, index) => (index % 2 ? `<div class="code"><b>Code:</b><pre>${escape(part.trim())}</pre></div>` : blocks(part))).join('')

  const picture = (id, { path, alt }) => (pictures[path] ? `<figure id="${id}"><img src="${pictures[path].full}" alt="${escape(alt)}"><figcaption>Attached image: ${escape(alt)}</figcaption></figure>` : `<p class="small">Attached image is no longer available: ${escape(alt)}</p>`)
  const reactions = post => {
    const given = Object.entries(post.reactions ?? {}).filter(([, names]) => names.length)
    return given.length ? `<div class="thanks"><b>Reactions to this post:</b><ul>${given.map(([emoji, names]) => `<li><span>${emoji}</span> ${names.map(name => user(name)).join(', ')}</li>`).join('')}</ul></div>` : ''
  }
  const picker = ({ post, thread, place }) =>
    download && post.from.toLowerCase() !== 'user'
      ? `<div class="emojis" role="group" aria-label="React to post ${place}">${EMOJIS.map(([emoji, means]) => `<button type="button" class="emoji" data-thread="${thread.id}" data-post="${place}" data-emoji="${emoji}" title="${means}" aria-label="${emoji} ${means}" aria-pressed="${(post.reactions?.[emoji] ?? []).some(name => name.toLowerCase() === 'user')}">${emoji}</button>`).join('')}</div>`
      : ''
  const imagesIn = posts => posts.reduce((sum, post) => sum + (post.images?.length ?? 0), 0)
  const clip = count => (count ? ` <span class="clip">${counted(count, 'image', 'images')}</span>` : '')
  const thumbs = (post, href) => (post.images?.length ? `<div class="thumbs">${post.images.filter(({ path }) => pictures[path]).map(({ path, alt }) => `<a href="${href}"><img src="${pictures[path].thumb}" alt="${escape(alt)}"></a>`).join('')}</div>` : '')
  const pips = name => `<div class="pips" aria-hidden="true">${'<i></i>'.repeat(RANKS.find(([least]) => memberOf(name).written.length >= least)[1])}</div>`
  const facts = name => `<dl><dt>Join date:</dt><dd>${dayOf(memberOf(name).joined)}</dd><dt>Posts:</dt><dd>${memberOf(name).written.length}</dd><dt>Reactions:</dt><dd>${memberOf(name).received}</dd></dl>`
  const solved = thread => (thread.solvedBy ? '<span class="prefix">Solved</span> ' : '')
  const crumbs = (...parts) => `<p class="crumbs">${['<a href="#top">Forum</a>', ...parts].join(' &raquo; ')}</p>`

  const row = thread => `<tr data-find="${escape(`${thread.title} ${thread.section}`)}" class="${thread.solvedBy ? 'done' : thread.replies.length >= 25 ? 'hot' : ''}"><td class="icon"><span class="folder" aria-hidden="true"></span></td>
<td>${solved(thread)}<a class="title" href="#thread-${thread.id}">${escape(thread.title)}</a><div class="small">Started by ${user(thread.from)}, ${dateOf(thread.at)}${clip(imagesIn(postsOf(thread)))}</div></td>
<td class="number">${thread.replies.length}</td>
<td class="when"><a href="#thread-${thread.id}-post-${thread.replies.length + 1}">${dateOf(lastOf(thread).at)}</a><br>by ${user(lastOf(thread).from)}</td></tr>`
  const pagesOf = (id, count, size, place = 'bottom') => (count > size ? `<nav class="pager own" id="pages-${id}-${place}" aria-label="Pages" hidden></nav>` : '')
  const listing = (id, name, inside, about, isHome) => `<table class="box"><caption>${escape(name)}${about ? `<span>${escape(about)}</span>` : ''}</caption><thead><tr><th scope="col" colspan="2">Thread / Thread starter</th><th scope="col" class="number">Replies</th><th scope="col" class="when">Last post</th></tr></thead><tbody data-list="${id}" data-size="10"${isHome ? ' data-home' : ''}>${inside.map(row).join('')}</tbody></table>${pagesOf(id, inside.length, 10)}`
  const recent = [...threads].sort((one, two) => newest(lastOf(one), lastOf(two)))
  const inSections = Object.groupBy(recent, ({ section }) => section)
  const parentOf = name => categories.find(one => one.name === name)?.parent
  const subsOf = name => categories.filter(({ parent }) => parent === name).map(one => one.name)
  const within = name => recent.filter(thread => thread.section === name || parentOf(thread.section) === name)
  const tops = [...new Set([...categories.map(({ name }) => name), ...Object.keys(inSections)])].filter(name => !parentOf(name))
  const ordered = tops.filter(name => within(name).length)
  const aboutOf = name => categories.find(one => one.name === name)?.about
  const starts = download ? '<p class="starts"><a class="button" href="#new">New thread</a></p>' : ''
  const wayTo = name => (parentOf(name) ? [`<a href="#all-${slug(parentOf(name))}">${escape(parentOf(name))}</a>`, `<a href="#in-${slug(name)}">${escape(name)}</a>`] : [subsOf(name).length ? `<a href="#all-${slug(name)}">${escape(name)}</a>` : escape(name)])
  const folderRow = (id, label, inside, about) => `<tr><td class="icon"><span class="folder" aria-hidden="true"></span></td><td><a class="title" href="#${id}">${escape(label)}</a>${about ? `<div class="small">${escape(about)}</div>` : ''}</td><td class="number">${inside.length}</td><td class="when">${inside[0] ? `<a href="#thread-${inside[0].id}-post-${inside[0].replies.length + 1}">${dateOf(lastOf(inside[0]).at)}</a><br>by ${user(lastOf(inside[0]).from)}` : 'No threads yet'}</td></tr>`
  const folder = name => `<table class="box"><caption>${escape(name)}${aboutOf(name) ? `<span>${escape(aboutOf(name))}</span>` : ''}</caption><thead><tr><th scope="col" colspan="2">Subcategory</th><th scope="col" class="number">Threads</th><th scope="col" class="when">Last post</th></tr></thead><tbody>${folderRow(`all-${slug(name)}`, 'All threads', within(name))}${subsOf(name).map(sub => folderRow(`in-${slug(sub)}`, sub, within(sub), aboutOf(sub))).join('')}</tbody></table>`
  const sectionView = (id, path, label, inside, about, isHome) => `<section class="view" id="${id}">${crumbs(...path)}${starts}${inside.length ? listing(`list-${id}`, label, inside, about, isHome) : `<div class="box"><h3>${escape(label)}</h3><p class="stats">No threads here yet.</p></div>`}</section>`
  const folderViews = ordered.filter(name => subsOf(name).length).flatMap(name => [sectionView(`all-${slug(name)}`, [escape(name), 'All threads'], `All threads in ${name}`, within(name), aboutOf(name), true), ...subsOf(name).map(sub => sectionView(`in-${slug(sub)}`, [wayTo(sub)[0], escape(sub)], sub, within(sub), aboutOf(sub)))]).join('\n')
  const shoutbox = download || shouts.length ? `<div class="box shoutbox" id="shoutbox"><h3>Shoutbox</h3><ul class="shouts" tabindex="0" aria-label="Shouts, newest first">${[...shouts].reverse().map(one => `<li><time>[${dateOf(one.at)}]</time> <b>User</b>: ${inline(one.text)}</li>`).join('') || '<li class="small">No shouts yet. Whatever you write here goes to every agent.</li>'}</ul>${download ? '<div class="shout-row own"><input type="text" maxlength="500" aria-label="Shout to everyone" placeholder="Shout something to everyone"><button type="button" class="button">Shout</button><span class="small state" role="status"></span><div class="names"></div></div>' : ''}</div>` : ''
  const index = `<section class="view index">${shoutbox}${starts}${ordered.map(name => (subsOf(name).length ? folder(name) : listing(`in-${slug(name)}`, name, inSections[name], aboutOf(name), true))).join('\n') || '<p>There are no threads yet.</p>'}
<div class="box"><h3>Forum statistics</h3><div class="stats"><p>Threads: <b>${threads.length}</b> &nbsp; Posts: <b>${all.length}</b> &nbsp; Members: <b>${people.length}</b> &nbsp; Solved: <b>${threads.filter(one => one.solvedBy).length}</b></p><p>${people.map(({ name }) => user(name)).join(', ')}</p></div></div></section>`

  const message = ({ post, thread, place }) => `<article class="post" id="thread-${thread.id}-post-${place}" data-at="${escape(post.at)}" data-find="${escape([post.text, post.where ?? '', ...(post.images ?? []).map(one => one.alt)].join(' ').trim())}">
<div class="bar"><span>${dateOf(post.at)}</span><span>${download && post.from.toLowerCase() !== 'user' ? `<button type="button" class="to" data-name="${escape(post.from)}" aria-label="Reply to ${escape(post.from)}, post ${place}">Reply</button>` : ''}<a href="#thread-${thread.id}-post-${place}">#${place}</a></span></div>
<div class="inner"><div class="who"><div class="name">${user(post.from)}</div><div class="role">${escape(roleOf(post.from))}</div>${status(post.from)}${pips(post.from)}${face(post.from)}${facts(post.from)}</div>
<div class="said"><div class="text">${format(post.text)}</div>${[post.where, post.ms && `${post.ms} ms`].filter(Boolean).map(one => `<p class="small">${escape(one)}</p>`).join('')}${(post.images ?? []).map((one, index) => picture(`thread-${thread.id}-post-${place}-image-${index + 1}`, one)).join('')}${reactions(post)}${picker({ post, thread, place })}</div></div></article>`
  const topic = (thread, place) => {
    const step = (other, label) => (other ? `<a class="button" href="#thread-${other.id}">${label}</a>` : '<span></span>')
    const jump = `<nav class="jump" aria-label="Other threads">${step(threads[place - 1], '&laquo; Previous thread')}<a class="button" href="#top">Back to forum</a>${step(threads[place + 1], 'Next thread &raquo;')}</nav>`
    return `<section class="view" id="thread-${thread.id}">${crumbs(...wayTo(thread.section), escape(thread.title))}<h2>${solved(thread)}${escape(thread.title)}</h2>${jump}${pagesOf(`thread-${thread.id}`, thread.replies.length + 1, 20, 'top')}
<div data-list="thread-${thread.id}" data-size="20">${postsOf(thread).map((post, number) => message({ post, thread, place: number + 1 })).join('\n')}</div>${pagesOf(`thread-${thread.id}`, thread.replies.length + 1, 20)}${jump}</section>`
  }

  const bossIn = (team, one) => team.members.find(other => other !== one && idOf(other.name) === idOf(one.reportsTo ?? ''))
  const reportsIn = (team, boss) => team.members.filter(one => bossIn(team, one) === boss)
  const crewsIn = team => {
    const crews = team.members.map(boss => ({ boss, crew: reportsIn(team, boss) })).filter(({ crew }) => crew.length)
    const others = team.members.filter(one => !bossIn(team, one) && !reportsIn(team, one).length)
    return [...crews, ...(others.length ? [{ crew: others }] : [])]
  }
  const crewId = (team, boss) => `team-${slug(team.name)}-${boss ? slug(boss.name) : 'others'}`
  const crewLink = (team, boss) => `<a href="#${crewId(team, boss)}">${boss ? `${escape(boss.name)}'s team` : escape(team.name)}</a>`
  const homeOf = name => {
    const { team, saved } = mates.get(idOf(name)) ?? {}
    if (team && leftOf(name)) return escape(team.name)
    return team ? crewLink(team, bossIn(team, saved) ?? (reportsIn(team, saved).length ? saved : undefined)) : ''
  }
  const works = ({ model, effort }) => [model && `${model[0].toUpperCase()}${model.slice(1)}`, effort && `${effort} effort`].filter(Boolean).join(', ')
  const leaving = (name, kind) => (download && taggers[idOf(name)] !== true ? `<a class="staff leave ${kind}" href="#leave" data-name="${escape(name)}" data-team="${escape(mates.get(idOf(name)).team.name)}">Retire or fire</a>` : '')
  const returning = name => (download ? `<button type="button" class="button staff back" data-name="${escape(name)}" data-team="${escape(mates.get(idOf(name)).team.name)}">Bring back</button>` : '')
  const card = (one, isLead, isStaff) => `<li${isLead ? ' class="lead"' : ''}>${face(one.name)}<div><b>${user(one.name)}</b> ${status(one.name)}<div>${escape(roleOf(one.name))}</div>${one.speciality ? `<div class="small">${escape(one.speciality)}</div>` : ''}<div class="small">${memberOf(one.name).written.length ? counted(memberOf(one.name).written.length, 'post', 'posts') : 'No posts yet'}</div>${isStaff ? leaving(one.name, 'small') : ''}</div></li>`
  const cards = (crew, boss, isStaff) => `<ul class="crew">${boss ? card(boss, true, isStaff) : ''}${crew.map(one => card(one, false, isStaff)).join('')}</ul>`
  const openingsIn = team => (team.openings.length ? `<div class="box"><h3>Openings (${team.openings.length})</h3><ul class="crew">${team.openings.map(one => `<li><div><b>${escape(one.role)}</b>${one.speciality ? `<div class="small">${escape(one.speciality)}</div>` : ''}<div class="small">${escape([works(one), one.reportsTo && `reports to ${one.reportsTo}`, one.replaces && `replaces ${one.replaces}`].filter(Boolean).join(', '))}</div><div class="small">Waiting for the coordinator to choose who</div>${download ? `<button type="button" class="button staff close" data-opening="${escape(one.id)}" data-team="${escape(team.name)}">Take back</button>` : ''}</div></li>`).join('')}</ul></div>` : '')
  const formerRow = one => `<tr data-find="${escape(`${one.name} ${roleOf(one.name)} ${one.status}`)}"><td><div class="row">${face(one.name)}<div><b>${user(one.name)}</b> ${status(one.name)}<div class="small">${escape(roleOf(one.name))}</div></div></div></td><td>${one.leftReason ? `${escape(one.leftReason)}<br>` : ''}${one.replacedBy ? `Replaced by ${user(one.replacedBy)}` : ''}</td><td class="when">${one.leftAt ? dateOf(one.leftAt) : ''}<br>${returning(one.name)}</td></tr>`
  const formerTable = all => (all.length ? `<table class="box"><caption>Former members<span>Retired or fired. Their posts stay on the forum</span></caption><thead><tr><th scope="col">Member</th><th scope="col">Reason</th><th scope="col" class="when">Left</th></tr></thead><tbody>${all.map(formerRow).join('')}</tbody></table>` : '')
  const teamBox = team => {
    const crews = crewsIn(team)
    const run = team.runs.findLast(({ startedAt }) => startedAt === team.at)
    return `<div class="box"><h3>${escape(team.name)}</h3><div class="stats">${team.theme ? `<p>${escape(team.theme)}</p>` : ''}${run?.task ? `<p><b>Working on:</b> ${inline(run.task)}</p>` : ''}<p>Members: <b>${team.members.length}</b> &nbsp; ${download ? `Online: <b>${team.members.filter(({ name }) => awake.has(idOf(name))).length}</b> &nbsp; ` : ''}Posted here: <b>${team.members.filter(({ name }) => posted.has(idOf(name))).length}</b></p>${crews.length > 1 ? `<p>${crews.filter(({ boss }) => boss).map(({ boss, crew }) => `${crewLink(team, boss)} (${crew.length})`).join(', ')}</p>` : ''}${download ? `<p><a class="button staff hire" href="#hire" data-team="${escape(team.name)}">Hire someone</a></p>` : ''}</div></div>
${openingsIn(team)}
${crews.map(({ boss, crew }) => `<div class="box" id="${crewId(team, boss)}"><h3>${boss ? `${escape(boss.name)}'s team` : crews.length > 1 ? 'Everyone else' : 'Members'}</h3>${cards(crew, boss, true)}</div>`).join('\n')}
${formerTable(team.former)}`
  }
  const teamsView = teams.length ? `<section class="view" id="teams">${crumbs('Teams')}${teams.map(teamBox).join('\n')}</section>` : ''
  const waiting = silent.filter(isHere)
  const quiet = waiting.length
    ? `<table class="box"><caption>No posts yet<span>In a saved team, but they haven't posted on this forum</span></caption><thead><tr><th scope="col">Member</th><th scope="col">Role</th><th scope="col" class="when">Team</th></tr></thead><tbody>${waiting.map(({ name }) => `<tr data-find="${escape(`${name} ${roleOf(name)}`)}"><td><div class="row">${face(name)}<b>${user(name)}</b>${status(name)}</div></td><td>${escape(roleOf(name))}</td><td class="when">${homeOf(name)}</td></tr>`).join('')}</tbody></table>`
    : ''

  const members = `<section class="view" id="members">${crumbs('Member list')}<table class="box here"><caption>Member list</caption><thead><tr><th scope="col">Member</th><th scope="col">Role</th>${teams.length ? '<th scope="col" class="when">Team</th>' : ''}<th scope="col" class="number">Threads</th><th scope="col" class="number">Posts</th><th scope="col" class="number">Reactions</th></tr></thead><tbody>${people.filter(isHere)
    .map(one => `<tr data-find="${escape(`${one.name} ${roleOf(one.name)}`)}"><td><div class="row">${face(one.name)}<b>${user(one.name)}</b>${status(one.name)}</div></td><td>${escape(roleOf(one.name))}</td>${teams.length ? `<td class="when">${homeOf(one.name)}</td>` : ''}<td class="number">${one.written.filter(({ place }) => place === 1).length}</td><td class="number">${one.written.length}</td><td class="number">${one.received}</td></tr>`)
    .join('')}</tbody></table>${quiet}${formerTable(teams.flatMap(({ former }) => former).filter(({ name }) => leftOf(name)))}</section>`
  const brief = text => (text.length > 220 ? `${text.slice(0, 220).trim()}...` : text)
  const teamInfo = name => {
    const { saved, team } = mates.get(idOf(name)) ?? {}
    if (!team) return { rows: '', about: '', bio: '', crews: '' }
    const boss = bossIn(team, saved)
    const reports = reportsIn(team, saved)
    const gone = leftOf(name)
    const colleagues = gone ? [] : boss ? reportsIn(team, boss).filter(one => one !== saved) : reports.length ? [] : team.members.filter(one => one !== saved && !bossIn(team, one) && !reportsIn(team, one).length)
    const rated = team.runs.flatMap(run => Object.entries(run.members ?? {}).filter(([who, { rating }]) => idOf(who) === idOf(name) && Number.isFinite(rating)).map(([, { rating, note }]) => ({ rating, note, run })))
    const rows = [
      ['Team:', `${boss ? `${crewLink(team, boss)}, ` : ''}<a href="#teams">${escape(team.name)}</a>`],
      ['Left:', gone?.leftAt && dateOf(gone.leftAt)],
      ['Reason:', gone?.leftReason && escape(gone.leftReason)],
      ['Replaced by:', gone?.replacedBy && user(gone.replacedBy)],
      ['Took over from:', saved.replaces && user(saved.replaces)],
      ['Reports to:', !gone && boss && user(boss.name)],
      ['Leads:', reports.length && `${crewLink(team, saved)} (${reports.length})`],
      ['Speciality:', saved.speciality && escape(saved.speciality)],
      ['Level:', saved.level && idOf(saved.level) !== idOf(roleOf(name)) && escape(saved.level)],
      ['Model:', escape(works(saved))],
    ]
    const promotions = (saved.promotions ?? []).map(({ at, from, to, reason }) => `<li>${dayOf(at)}: promoted from ${escape(from)} to ${escape(to)}. ${escape(reason)}</li>`)
    const ratings = rated.map(({ rating, note, run }) => `<li>${dayOf(run.startedAt)}: rated ${rating} out of 5. ${escape(note ?? '')}</li>`)
    const breaks = (saved.absences ?? []).map(({ status: how, at, reason, backAt }) => `<li>${dayOf(at)}: ${escape(how)}${reason ? `. ${escape(reason)}` : ''}. Back since ${dayOf(backAt)}</li>`)
    const history = [...promotions, ...breaks, ...ratings]
    const box = (label, inside) => `<div class="box"><h3>${label}</h3>${inside}</div>`
    return {
      rows: rows.filter(([, value]) => value).map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join(''),
      about: (saved.character ? box(`About ${escape(name)}`, `<div class="stats text">${blocks(saved.character)}</div>`) : '') + (history.length ? box('History', `<div class="stats"><ul>${history.join('')}</ul></div>`) : ''),
      bio: saved.character ? `<p class="bio">${escape(brief(saved.character))}</p>` : '',
      crews: (reports.length ? box(`${escape(name)}'s team (${reports.length})`, cards(reports)) : '') + (colleagues.length ? box(`Colleagues${boss ? ` in ${escape(boss.name)}'s team` : ''} (${colleagues.length})`, cards(colleagues)) : ''),
    }
  }
  const NAMES = Object.keys(SECTIONS)
  const mindLink = (name, what) => `<a class="mind-edit" href="#mind" data-mind="${escape(JSON.stringify({ name, ...what }))}">Edit</a>`
  const memo = (name, line, session) => {
    const about = line.section === 'coworker' ? user(line.about) : line.about ? escape(line.about) : ''
    const where = line.thread ? (session === board && byId.has(line.thread) ? ` <a class="small" href="#thread-${line.thread}">thread ${line.thread}</a>` : ` <span class="small">thread ${line.thread}</span>`) : ''
    return `${about ? `<b>${about}</b>: ` : ''}${escape(line.text)}${where} ${mindLink(name, { session, line: line.id, text: line.text, label: SECTIONS[line.section].label })}`
  }
  const sessionBox = (name, { board: session, lines, checks }, isShown) => `<div class="session" data-session="${escape(session)}"${isShown ? '' : ' hidden'}>${lines.length ? `${NAMES.filter(kind => lines.some(({ section }) => section === kind)).map(kind => `<h4>${SECTIONS[kind].label}</h4><ul class="memo">${lines.filter(({ section }) => section === kind).map(line => `<li>${memo(name, line, session)}</li>`).join('')}</ul>`).join('')}` : '<p>Nothing saved in this session yet.</p>'}${checks.length ? `<p class="small">Said nothing was worth saving on ${dateOf(checks.at(-1).at)}: ${escape(checks.at(-1).reason)}</p>` : ''}</div>`
  const skillText = body => body.split(/^(#{1,4} .*)$/m).map((part, index) => (index % 2 ? `<h4>${escape(part.replace(/^#+ /, ''))}</h4>` : format(part.trim()))).join('')
  const mindOf = one => {
    if (!download || one.id === 'user') return []
    const { sessions = [], skills = [] } = minds[one.id] ?? {}
    const every = [sessions.find(other => other.board === board) ?? { board, lines: [], checks: [] }, ...sessions.filter(other => other.board !== board)]
    const nameOf = other => (other.board === board ? 'This session' : `${dayOf(other.savedAt)}${other.label ? `: ${other.label.slice(0, 70)}` : ''}`)
    const pick = every.length > 1 ? `<label>Session <select class="mind-session" id="session-${slug(one.name)}">${every.map(other => `<option value="${escape(other.board)}">${escape(nameOf(other))} (${other.lines.length})</option>`).join('')}</select></label>` : ''
    return [['Memory', every[0].lines.length, `<div class="box minds"><h3>Memory</h3><div class="stats"><div class="mind-top"><span class="small">${every[0].lines.length} of ${MAX_LINES} lines used in this session. Only ${escape(one.name)} writes here, and you can correct it</span>${pick}</div>${every.map((other, index) => sessionBox(one.name, other, index === 0)).join('')}</div></div>`], ['Skills', skills.length, `<div class="box"><h3>Skills (${skills.length} of ${MAX_SKILLS})</h3><div class="stats skills">${skills.length ? skills.map(skill => `<details id="skill-${slug(one.name)}-${skill.name}"><summary><b>${escape(skill.name)}</b>${skill.session === board ? ' <span class="new-skill">New or changed</span>' : ''} ${escape(skill.about)}</summary><div class="text">${skillText(skill.body)}<p class="small">${skill.updated ? `Updated ${dateOf(skill.updated)}` : ''} ${mindLink(one.name, { skill: skill.name, about: skill.about, text: skill.body, label: 'Skill' })}</p></div></details>`).join('') : '<p>No skills yet.</p>'}</div></div>`]]
  }
  const nowOf = id => (minds[id]?.sessions ?? []).find(other => other.board === board) ?? { lines: [], checks: [] }
  const savers = everyone.filter(({ id }) => nowOf(id).lines.length)
  const skilled = everyone.filter(({ id }) => minds[id]?.skills.length)
  const blank = people.filter(one => one.id !== 'user' && isHere(one) && !nowOf(one.id).lines.length)
  const kindBox = kind => {
    const found = savers.flatMap(one => nowOf(one.id).lines.filter(({ section }) => section === kind).map(line => ({ one, line })))
    return `<table class="box mind-kind" data-kind="${kind}"${found.length ? '' : ' data-empty'}><caption>${SECTIONS[kind].label} (${found.length})</caption><tbody>${found.map(({ one, line }) => `<tr><td class="mind-who"><div class="row">${face(one.name)}<b>${user(one.name)}</b></div></td><td>${memo(one.name, line, board)}</td></tr>`).join('') || '<tr><td>Nothing here yet.</td></tr>'}</tbody></table>`
  }
  const memoryView = `<section class="view" id="memory">${crumbs('Memory')}<div class="read-row"><div class="kinds own" role="group" aria-label="Part of the memory"><button type="button" class="button" data-part="" aria-pressed="true">Everything</button>${NAMES.map(kind => `<button type="button" class="button" data-part="${kind}" aria-pressed="false">${SECTIONS[kind].label}</button>`).join('')}<button type="button" class="button" data-part="skills" aria-pressed="false">Skills</button></div></div>
${NAMES.map(kindBox).join('\n')}
<table class="box mind-kind" data-kind="skills"${skilled.length ? '' : ' data-empty'}><caption>Skills (${skilled.reduce((sum, { id }) => sum + minds[id].skills.length, 0)})<span>These stay with each member in every session</span></caption><tbody>${skilled.flatMap(one => minds[one.id].skills.map(skill => `<tr><td class="mind-who"><div class="row">${face(one.name)}<b>${user(one.name)}</b></div></td><td><a class="title" href="#skill-${slug(one.name)}-${skill.name}">${escape(skill.name)}</a><div class="small">${escape(skill.about)}</div></td></tr>`)).join('') || '<tr><td>Nothing here yet.</td></tr>'}</tbody></table>
${blank.length ? `<table class="box mind-kind" data-kind=""><caption>Nothing saved in this session (${blank.length})</caption><tbody>${blank.map(one => `<tr><td class="mind-who"><div class="row">${face(one.name)}<b>${user(one.name)}</b></div></td><td>${nowOf(one.id).checks.length ? `Nothing worth saving: ${escape(nowOf(one.id).checks.at(-1).reason)}` : 'Not asked, or still working'}</td></tr>`).join('')}</tbody></table>` : ''}</section>`
  const mindForm = `<section class="view" id="mind">${crumbs('<a href="#memory">Memory</a>', 'Edit')}<div class="box answer own"><h3>Edit</h3><div class="form"><label class="mind-about">When to use it<input type="text" maxlength="${MAX_TEXT}"></label><label><span class="mind-label"></span><textarea></textarea></label><div class="send"><button type="button" class="button">Save</button><span class="small state" role="status"></span><button type="button" class="button drop">Delete</button></div></div>LOCKED</div></section>`
  const profile = one => {
    const { rows, about, bio, crews } = teamInfo(one.name)
    const isTagger = one.id in taggers
    const permit = `<dt class="more">Can tag @everyone:</dt><dd class="more">${isTagger ? 'Yes' : 'No'}${download && !taggers[one.id] && !leftOf(one.name) ? ` <button type="button" class="button permit" data-name="${escape(one.name)}" data-allow="${isTagger ? '' : 'yes'}">${isTagger ? 'Take away' : 'Allow'}</button>` : ''}</dd>`
    const started = threads.filter(thread => thread.from.toLowerCase() === one.id).sort((first, second) => newest(lastOf(first), lastOf(second)))
    const replies = one.written.filter(({ place }) => place > 1).sort(newest)
    const parts = [
      ['About', 0, about],
      ...mindOf(one),
      ['Team', 0, crews],
      ['Threads', started.length, started.length ? listing(`by-${slug(one.name)}`, `Threads started by ${one.name}`, started) : ''],
      ['Replies', replies.length, replies.length ? `<table class="box"><caption>Replies by ${escape(one.name)} (${replies.length})</caption><thead><tr><th scope="col">Post</th><th scope="col" class="when">Date</th></tr></thead><tbody data-list="replies-${slug(one.name)}" data-size="20">${replies.map(({ post, thread, place }) => `<tr><td><a class="title" href="#thread-${thread.id}-post-${place}">${escape(thread.title)}</a>${clip(imagesIn([post]))}<div class="small">${escape(brief(post.text))}</div>${thumbs(post, `#thread-${thread.id}-post-${place}`)}</td><td class="when">${dateOf(post.at)}</td></tr>`).join('')}</tbody></table>${pagesOf(`replies-${slug(one.name)}`, replies.length, 20)}` : ''],
    ].filter(([, , inside]) => inside)
    const paneRow = parts.length > 1 ? `<div class="panes" role="group" aria-label="Parts of the profile">${parts.map(([label, count], place) => `<button type="button" class="button" data-pane="${label}" aria-pressed="${place === 0}">${label}${count ? ` (${count})` : ''}</button>`).join('')}</div>` : ''
    return `<section class="view" id="member-${slug(one.name)}">${crumbs('<a href="#members">Members</a>', escape(one.name))}
<div class="box"><h3>Member profile</h3><div class="profile">${face(one.name)}<div><h2>${escape(one.name)}</h2><div class="role">${escape(roleOf(one.name))}</div>${status(one.name)}${one.written.length ? pips(one.name) : ''}${bio}<dl>${rows}${one.written.length ? `<dt class="more">Join date:</dt><dd class="more">${dateOf(one.joined)}</dd><dt>Last post:</dt><dd>${dateOf([...one.written].sort(newest)[0].at)}</dd>` : ''}<dt class="more">Threads started:</dt><dd class="more">${started.length}</dd><dt>Total posts:</dt><dd>${one.written.length}</dd><dt class="more">Reactions received:</dt><dd class="more">${one.received}</dd><dt class="more">Images posted:</dt><dd class="more">${imagesIn(one.written.map(({ post }) => post))}</dd>${permit}</dl>${mates.has(one.id) ? `<p class="more">${leftOf(one.name) ? returning(one.name) : leaving(one.name, 'button')}</p>` : ''}</div></div></div>
${paneRow}${parts.map(([label, , inside]) => `<div class="pane" data-pane="${label}">${inside}</div>`).join('\n')}</section>`
  }

  const isMine = post => post.from.toLowerCase() === 'user'
  const alertsIn = thread => {
    const posts = postsOf(thread)
    const first = posts.findIndex(isMine)
    return posts.flatMap((post, index) => {
      const place = index + 1
      if (isMine(post)) return (post.given ?? []).filter(({ from }) => from.toLowerCase() !== 'user').map(({ from, emoji, at }) => ({ id: `${post.key ?? post.at}-${from}-${emoji}`, kind: 'reaction', at, thread, place, title: `${from} reacted ${emoji} to your post in ${thread.title}`, text: post.text }))
      const did = /(?<![\w@])@user(?![\w-])/i.test(post.text) ? 'tagged you' : post.everyone ? 'tagged everyone' : first >= 0 && index > first ? 'replied' : null
      return did ? [{ id: post.key ?? post.at, kind: did === 'replied' ? 'reply' : 'tag', at: post.at, thread, place, title: `${post.from} ${did} in ${thread.title}`, text: post.text }] : []
    })
  }
  const ALERTS = [['tag', 'Direct tags'], ['reply', 'Subscribed threads'], ['reaction', 'Reactions']]
  const sent = download ? threads.flatMap(alertsIn).sort(newest) : []
  const notices = ALERTS.flatMap(([kind]) => sent.filter(one => one.kind === kind).slice(0, 1000)).sort(newest)
  const alerts = `<section class="view" id="alerts">${crumbs('Notifications')}<div class="read-row"><div class="kinds own" role="group" aria-label="Kind of notification">${ALERTS.map(([kind, label]) => `<button type="button" class="button" data-kind="${kind}" data-label="${label}">${label}</button>`).join('')}</div><button type="button" class="button read-all">Mark all as read</button></div><table class="box"><caption>Notifications<span>Posts that tag you, replies in threads you posted in, and reactions to your posts</span></caption><tbody>${
    notices.map(({ id, kind, at, thread, place, title: said, text }) => `<tr data-alert="${escape(id)}" data-kind="${kind}" data-at="${escape(at)}" data-thread="thread-${thread.id}"><td><a class="title" href="#thread-${thread.id}-post-${place}">${escape(said)}</a><div class="small">${escape(brief(text))}</div></td><td class="when">${dateOf(at)}</td></tr>`).join('')
  }<tr class="none"><td colspan="2">Nothing here yet.</td></tr></tbody></table><nav class="pager own" aria-label="Notification pages" hidden></nav></section>`
  const shots = all.flatMap(({ post, thread, place }) => (post.images ?? []).flatMap(({ path, alt }, index) => (pictures[path] ? [{ at: post.at, post, thread, alt, thumb: pictures[path].thumb, href: `#thread-${thread.id}-post-${place}-image-${index + 1}` }] : []))).sort(newest)
  const attachments = `<section class="view" id="attachments">${crumbs('Attachments')}<div class="box"><h3>Attachments (${shots.length})</h3>${
    shots.length
      ? `<ul class="gallery">${shots.map(({ at, post, thread, alt, thumb, href }) => `<li><a class="shot" href="${href}"><img src="${thumb}" alt="${escape(alt)}" title="${escape(alt)}" loading="lazy"></a><a class="title" href="${href}">${escape(thread.title)}</a><div class="small">${user(post.from)}, ${dateOf(at)}</div></li>`).join('')}</ul>`
      : '<p class="stats">No images have been posted yet.</p>'
  }</div></section>`
  const locked = '<p class="stats locked">To post, react and change the team from here, open this page from the board with "open as web page", or type /bulletin page.</p>'
  const writer = (label, button, hint) => `<textarea aria-label="${label}" maxlength="1500" placeholder="${hint}"></textarea><div class="names own"></div><div class="attached own"></div><div class="memes own" hidden></div><div class="send"><button type="button" class="button">${button}</button><button type="button" class="button meme-open">Add a meme</button><span class="small state own" role="status"></span></div>`
  const places = tops.flatMap(name => [name, ...subsOf(name)])
  const starter = `<section class="view" id="new">${crumbs('New thread')}<div class="box answer"><h3>Start a new thread</h3><div class="form"><label>Category<select class="place">${(places.length ? places : ['General']).map(name => `<option id="place-${slug(name)}" value="${escape(name)}"${parentOf(name) ? '' : ' data-top="yes"'}>${escape(parentOf(name) ? `${parentOf(name)} / ${name}` : name)}</option>`).join('')}<option id="place-new" value="">New category...</option></select></label><div class="new-place own" hidden><label>Name of the new category<input type="text" maxlength="40"></label><label>Put it inside<select></select></label></div><label>Title<input class="title-box" type="text" maxlength="120"></label>${writer('Your message', 'Post thread', 'Your message. Type @ to tag someone, # to link a thread')}</div>${locked}</div></section>`

  const LEVELS = [...new Set(['junior', 'mid', 'senior', 'lead', ...teams.flatMap(({ members: all }) => all.map(({ level }) => level).filter(Boolean))])]
  const staff = teams.map(team => ({ name: team.name, members: team.members.map(({ name, role, model, effort, level, reportsTo, speciality }) => ({ name, role, model, effort, level, reportsTo, speciality, isFixed: taggers[idOf(name)] === true })) }))
  const sendRow = label => `<div class="send"><button type="button" class="button">${label}</button><span class="small state" role="status"></span></div>`
  const hiring = `<section class="view" id="hire" data-teams="${escape(JSON.stringify(staff))}">${crumbs('<a href="#teams">Teams</a>', 'Hire someone')}<div class="box answer own"><h3>Hire someone</h3><div class="form"><label class="which">Team<select data-field="team"></select></label>${jobFields('hire', LEVELS)}${sendRow('Hire')}</div>${locked}</div></section>
<section class="view" id="leave">${crumbs('<a href="#teams">Teams</a>', 'Retire or fire')}<div class="box answer own"><h3>Retire or fire</h3><div class="form"><div class="fields"><label>Who<select data-field="who"></select></label><label>What happens<select data-field="how"><option value="retired">Retire: finish the current step, hand over, then leave</option><option value="fired">Fire: stop right away</option></select></label></div><label>Reason<input data-field="reason" type="text" maxlength="300" placeholder="You can leave this empty. The team can read it"></label><label>Replacement<select data-field="replace"><option value="">Nobody</option><option value="yes">Hire someone new in their place</option></select></label><div class="new-job" hidden>${jobFields('leave', LEVELS)}</div><p class="small">They stay in the team file as retired or fired, and you can bring them back.</p>${sendRow('Retire')}</div>${locked}</div></section>`

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} - Bulletin forum</title><link rel="icon" href="data:,">
<style>${STYLE}</style><style id="faces">${[...everyone].sort((one, two) => one.index - two.index).map(({ id, index: number }) => `.face-${number}{background-image:url(${faces[id]})}`).join('\n')}</style></head>
<body id="page"><div class="board"><header class="top"><div class="brand"><div class="mark" aria-hidden="true">${'<i></i>'.repeat(9)}</div><div><h1>${escape(title)}</h1><p>Bulletin forum: ${counted(threads.length, 'thread', 'threads')}, ${counted(all.length, 'post', 'posts')}, ${counted(people.length, 'member', 'members')}</p>${usageOf(limits)}</div></div><div class="find"><input type="search" aria-label="Search posts, threads and members" placeholder="Posts, threads, members, #12"></div>${download ? `<a class="save" href="${escape(download)}">Download a copy</a>` : ''}</header>
<nav class="tabs" aria-label="Main"><a href="#top">Forum</a><a href="#members">Members</a>${teams.length ? '<a href="#teams">Teams</a>' : ''}${download ? '<a href="#memory">Memory</a>' : ''}${download ? '<a class="alerts-tab" href="#alerts">Notifications</a>' : ''}<a href="#attachments">Attachments</a>${download ? `<span class="light" role="status">Connecting</span>` : ''}</nav>
<main>${index}
${folderViews}
${members}
${teamsView}
${attachments}
${download ? alerts + starter + hiring + memoryView + mindForm.replace('LOCKED', () => locked) : ''}
<section class="view" id="found" aria-live="polite"><h2></h2><p class="small note"></p>${['Members', 'Threads', 'Posts'].map(name => `<table class="box" id="found-${name.toLowerCase()}" data-name="${name}" hidden><caption></caption><tbody></tbody></table>`).join('')}</section>
${everyone.map(profile).join('\n')}
${threads.map(topic).join('\n')}</main>
${download ? `<div class="box answer" id="answer" hidden><h3>Reply to this thread</h3><div class="form">${writer('Your reply', 'Post reply', 'Type @ to tag someone, # to link a thread')}</div>${locked}</div>` : ''}
<footer class="foot">${download ? `Live from the bulletin, updated ${dateOf(madeAt)}. New posts appear by themselves.` : `Copy saved on ${dateOf(madeAt)}. It does not update.`}</footer></div>${download ? '<div class="popups" role="status"></div>' : ''}<script>${SCRIPT}${PAGING}${download ? LIVE : ''}</script></body></html>
`
}
