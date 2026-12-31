// 셔틀 거리 탭. 정류장과 직접 찍은 출입구는 이 브라우저의 localStorage에만 두고 어디로도 보내지 않는다.
// 길 자료(walk.bin)와 출입구(gates.json)는 OpenStreetMap에서 만든 공개 자료다. 카카오 검색 좌표는 계산에 쓰지 않는다.
const SK='apt-shuttle-stops-v1',AK='apt-shuttle-apts-v1',GK='apt-shuttle-gates-v1',SPEED=4000/60,FAR=6000,MAX=5;
const KX=111320*Math.cos(37.52*Math.PI/180),KY=110990;
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch(_){return d}};

/* ---- 길 찾기 ---- */
export const graph=buf=>{
 const v=new DataView(buf),n=v.getUint32(0,true),m=v.getUint32(4,true),[x0,y0,x1,y1]=[0,1,2,3].map(i=>v.getFloat64(8+i*8,true));
 const p=new Uint16Array(buf.slice(40,40+n*4)),e=new Uint32Array(buf.slice(40+n*4,40+n*4+m*8)),X=new Float64Array(n),Y=new Float64Array(n);
 for(let i=0;i<n;i++){X[i]=(x0+p[2*i]/65535*(x1-x0))*KX;Y[i]=(y0+p[2*i+1]/65535*(y1-y0))*KY}
 const at=new Uint32Array(n+1),L=new Float32Array(m);
 for(let i=0;i<m;i++){at[e[2*i]+1]++;at[e[2*i+1]+1]++;L[i]=Math.hypot(X[e[2*i]]-X[e[2*i+1]],Y[e[2*i]]-Y[e[2*i+1]])}
 for(let i=0;i<n;i++)at[i+1]+=at[i];
 const to=new Uint32Array(2*m),w=new Float32Array(2*m),c=at.slice();
 for(let i=0;i<m;i++){const a=e[2*i],b=e[2*i+1];to[c[a]]=b;w[c[a]++]=L[i];to[c[b]]=a;w[c[b]++]=L[i]}
 const inside=(la,ln)=>ln>x0&&ln<x1&&la>y0&&la<y1;
 // 가까운 길 최대 6개에 붙인다. 60m 안에 길이 없으면 null.
 const snap=(la,ln)=>{const x=ln*KX,y=la*KY,r=[];
  for(let i=0;i<m;i++){const a=e[2*i],b=e[2*i+1],ax=X[a],ay=Y[a],dx=X[b]-ax,dy=Y[b]-ay;
   if(Math.min(ax,X[b])>x+60||Math.max(ax,X[b])<x-60||Math.min(ay,Y[b])>y+60||Math.max(ay,Y[b])<y-60)continue;
   const t=L[i]?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(L[i]*L[i]))):0,o=Math.hypot(x-ax-t*dx,y-ay-t*dy);if(o<=60)r.push({i,a,b,o,s:t*L[i],l:L[i]})}
  return r.length?r.sort((p,q)=>p.o-q.o).slice(0,6):null};
 // 출발점 하나에서 모든 길까지의 거리
 const from=S=>{const d=new Float64Array(n).fill(Infinity),h=[],up=(k,u)=>{let i=h.length;h.push([k,u]);while(i){const j=(i-1)>>1;if(h[j][0]<=k)break;h[i]=h[j];i=j}h[i]=[k,u]},pop=()=>{const r=h[0],z=h.pop();if(h.length){let i=0;for(;;){let j=2*i+1;if(j>=h.length)break;if(j+1<h.length&&h[j+1][0]<h[j][0])j++;if(h[j][0]>=z[0])break;h[i]=h[j];i=j}h[i]=z}return r};
  for(const s of S)for(const[u,k]of[[s.a,s.o+s.s],[s.b,s.o+s.l-s.s]])if(k<d[u]){d[u]=k;up(k,u)}
  while(h.length){const[k,u]=pop();if(k>d[u])continue;if(k>FAR)break;for(let j=at[u];j<at[u+1];j++){const q=k+w[j];if(q<d[to[j]]){d[to[j]]=q;up(q,to[j])}}}
  return Z=>{let r=Infinity;for(const z of Z){r=Math.min(r,z.o+z.s+d[z.a],z.o+z.l-z.s+d[z.b]);for(const s of S)if(s.i===z.i)r=Math.min(r,s.o+z.o+Math.abs(s.s-z.s))}return r}};
 return{snap,from,inside}};

/* ---- 정류장 파일: 한 줄에 이름, 위도, 경도, 비고 ---- */
export const readStops=t=>{const ok=[],bad=[];
 for(const line of t.replace(/^\uFEFF/,'').split(/\r?\n/)){if(!line.trim())continue;
  const c=(line.includes('\t')?line.split('\t'):(line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)||[]).map(x=>x.replace(/,$/,''))).map(x=>x.trim().replace(/^"([\s\S]*)"$/,'$1').replace(/""/g,'"').replace(/^'(?=[=+\-@])/,''));
  let[n,a,b]=c;a=parseFloat(a);b=parseFloat(b);if(a>100&&b<50)[a,b]=[b,a];
  if(n&&a>33&&a<39&&b>124&&b<132)ok.push({n:n.slice(0,60),a,b,m:(c[3]||'').slice(0,80)});else if(!/위도|lat/i.test(line))bad.push(line.slice(0,40))}
 return{ok,bad}};
const cell=s=>{s=String(s);if(/^[=+\-@]/.test(s))s="'"+s;return/[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};

/* ---- 화면 ---- */
const SAMPLE=[['몽촌토성역',37.518589,127.113144],['잠실나루역.더샵스타리버',37.518301,127.104364],['석촌역4번출구',37.504419,127.108151],['가락시장역(중)',37.494799,127.116605],['둔촌동역2번출구',37.527568,127.136483],['둔촌오륜역.서문교회',37.518601,127.139561]];
export const start=({$,esc,toast,names,favs,addr,pick})=>{
 let stops=read(SK,[]).filter(s=>s&&typeof s.n==='string'&&isFinite(s.a)&&isFinite(s.b)),mine=read(GK,{}),apts=read(AK,null),R=null,G={},memo=new Map,wide=false,mode=null,map=null,over=[],drawn='';
 const root=$('p-shuttle'),q=s=>root.querySelector(s),nm=k=>k.split('|')[2];
 const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(_){toast('이 브라우저가 저장을 막고 있어, 새로고침하면 입력한 내용이 사라집니다.')}};
 const list=()=>(apts||favs().slice(0,MAX)).filter(k=>names().has(k)).slice(0,MAX);
 const gates=k=>mine[k]?[['직접 지정한 출입구',...mine[k]]]:G[k]||[];
 const min=d=>Math.max(1,Math.round(d/SPEED));
 const dist=(g,s)=>{const gk=g[1]+','+g[2];if(!memo.has(gk)){const S=R.snap(g[1],g[2]);memo.set(gk,S&&R.from(S))}const f=memo.get(gk);if(!f)return Infinity;if(s.z===undefined)Object.defineProperty(s,'z',{value:R.inside(s.a,s.b)?R.snap(s.a,s.b):null,configurable:true});return s.z?f(s.z):Infinity};
 const best=(k,s)=>{let r={d:Infinity};for(const g of gates(k)){const d=dist(g,s);if(d<r.d)r={d,g}}return r.d<=FAR?r:null};
 const link=(g,s)=>{const c=t=>encodeURIComponent(t.replace(/[,/]/g,' '));return`https://map.kakao.com/link/by/walk/${c('출발')},${g[1]},${g[2]}/${c('도착')},${s.a},${s.b}`};
 const why=k=>gates(k).length?'':'출입구 위치가 없습니다.';
 const draw=()=>{const A=list();
  q('#wa').innerHTML=A.map((k,i)=>`<div class="wapt s${i}"><div><b><i class="dt"></i>${esc(nm(k))}</b><small class="mut">${mine[k]?'직접 지정한 출입구 기준':gates(k).length>1?`출입구 ${gates(k).length}곳 중 가까운 곳 기준`:gates(k).length?esc(gates(k)[0][0])+' 기준':R?'출입구를 지도에서 찍어 주세요':'불러오는 중'}</small></div><button type="button" class="txt" data-gate="${esc(k)}">${mine[k]?'출입구 바꾸기':'출입구 지정'}</button>${mine[k]&&G[k]?`<button type="button" class="txt" data-back="${esc(k)}">되돌리기</button>`:''}<button type="button" class="wx" data-del="${esc(k)}" aria-label="${esc(nm(k))} 빼기">×</button></div>`).join('')+(A.length<MAX?'<button type="button" class="wadd" data-add>+ 아파트 추가</button>':'');
  q('#wc').textContent=stops.length?`정류장 ${stops.length}곳이 이 브라우저에 저장되어 있습니다.`:'아직 정류장이 없습니다.';
  q('#ws').innerHTML=stops.map((s,i)=>`<li><span>${esc(s.n)}${s.m?` <small class="mut">${esc(s.m)}</small>`:''}</span><button type="button" class="wx" data-rm="${i}" aria-label="${esc(s.n)} 지우기">×</button></li>`).join('');
  q('#wl').hidden=!stops.length;q('#wsave').hidden=q('#wclr').hidden=!stops.length;q('#wsmp').hidden=!!stops.length;
  result(A);pins(A)};
 const result=A=>{const e=q('#wr');q('#wrc').hidden=!stops.length||!A.length;if(!stops.length||!A.length)return;
  if(!R){e.innerHTML='<p class="mut">길 자료를 불러오는 중입니다.</p>';return}
  const rows=stops.map(s=>{const c=A.map(k=>best(k,s)),v=c.map(x=>x?x.d:Infinity);return{s,c,lo:Math.min(...v)}}).sort((x,y)=>x.lo-y.lo),near=rows.filter(r=>r.lo<=30*SPEED),cut=!wide&&near.length&&near.length<rows.length,show=cut?near:rows;
  const top=A.map((k,i)=>{let b=null;for(const r of rows)if(r.c[i]&&(!b||r.c[i].d<b.d))b={...r.c[i],s:r.s};return{k,i,b,n:rows.filter(r=>r.c[i]&&min(r.c[i].d)<=10).length}});
  const win=Math.min(...top.map(t=>t.b?min(t.b.d):Infinity));
  e.innerHTML=`<div class="wtop">${top.map(t=>`<div class="s${t.i}${t.b&&min(t.b.d)===win&&A.length>1?' win':''}"><h3><i class="dt"></i>${esc(nm(t.k))}</h3>${t.b?`<b class="n">${min(t.b.d)}분</b><p>${esc(t.b.s.n)}</p><p class="mut">${Math.round(t.b.d).toLocaleString()}m, 10분 안 정류장 ${t.n}곳</p>`:`<p class="mut">${why(t.k)||'걸어서 6km 안에 정류장이 없습니다.'}</p>`}</div>`).join('')}</div>
  <table class="ct wt"><thead><tr><th scope="col">정류장</th>${A.map((k,i)=>`<th scope="col"><i class="dt s${i}"></i>${esc(nm(k))}</th>`).join('')}</tr></thead><tbody>${show.map(r=>`<tr><th scope="row">${esc(r.s.n)}${r.s.m?`<small class="mut">${esc(r.s.m)}</small>`:''}</th>${r.c.map((x,i)=>`<td data-l="${esc(nm(A[i]))}">${x?`<a href="${link(x.g,r.s)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(nm(A[i]))}에서 ${esc(r.s.n)}까지 ${min(x.d)}분, 카카오맵에서 보기"${A.length>1&&min(x.d)===min(r.lo)?' class="lo"':''}>${min(x.d)}분</a><small>${Math.round(x.d).toLocaleString()}m</small>${gates(A[i]).length>1?`<small>${esc(x.g[0])}</small>`:''}`:`<span class="mut">${gates(A[i]).length?(r.s.z?'6km 넘음':'계산 불가'):'출입구 없음'}</span>`}</td>`).join('')}</tr>`).join('')}</tbody></table>
  ${cut||wide&&near.length<rows.length?`<button type="button" class="txt" data-wide>${cut?`걸어서 30분 넘는 정류장 ${rows.length-near.length}곳도 보기`:'30분 안 정류장만 보기'}</button>`:''}${rows.some(r=>!r.s.z)?'<p class="mut">"계산 불가"는 정류장이 송파구·강동구 주변을 벗어났거나 60m 안에 걷는 길이 없는 곳입니다.</p>':''}`};
 /* 지도 */
 const pins=A=>{if(!map)return;const K=kakao.maps;over.forEach(o=>o.setMap(null));over=[];const bd=new K.LatLngBounds;let n=0;
  const add=(la,ln,h,c,z)=>{const el=document.createElement('div');el.className='wp '+c;el.innerHTML=h;const at=new K.LatLng(la,ln),o=new K.CustomOverlay({position:at,content:el,xAnchor:.5,yAnchor:.5,zIndex:z});o.setMap(map);over.push(o);bd.extend(at);n++};
  A.forEach((k,i)=>gates(k).forEach((g,j)=>add(g[1],g[2],j?'':`<span>${esc(nm(k))}</span>`,'g s'+i,3)));stops.forEach(s=>add(s.a,s.b,`<span>${esc(s.n)}</span>`,'b',2));
  const sig=JSON.stringify([A,stops,mine]);if(n&&sig!==drawn&&!mode)map.setBounds(bd,40,40,40,40);drawn=sig};
 const ask=m=>{mode=m;q('#wm').hidden=!m;q('#wmap').classList.toggle('aim',!!m);if(m)q('#wm span').textContent=m.k?`지도에서 ${nm(m.k)} 출입구를 누르세요.`:'지도에서 정류장 자리를 누르세요.';if(m)q('#wmc').scrollIntoView({block:'start',behavior:'smooth'})};
 const mapUp=async()=>{for(let i=0;i<60&&!window.kakao?.maps?.Map;i++)await new Promise(r=>setTimeout(r,250));if(map)return;
  if(!window.kakao?.maps?.Map){q('#wmap').hidden=true;q('#wmt').textContent='지도를 불러오지 못했습니다. 정류장 파일을 불러와 비교하는 것은 그대로 할 수 있습니다.';return}
  map=new kakao.maps.Map(q('#wmap'),{center:new kakao.maps.LatLng(37.515,127.12),level:7});if(matchMedia('(any-pointer:fine)').matches)map.addControl(new kakao.maps.ZoomControl,kakao.maps.ControlPosition.RIGHT);
  kakao.maps.event.addListener(map,'click',ev=>{if(!mode)return;const a=+ev.latLng.getLat().toFixed(6),b=+ev.latLng.getLng().toFixed(6);if(mode.k){mine[mode.k]=[a,b];put(GK,mine);ask(null);draw()}else{ask(null);const f=q('#wn');f.hidden=false;f.dataset.a=a;f.dataset.b=b;f.elements.n.value='';f.elements.n.focus()}});
  pins(list())};
 const setStops=s=>{stops=s;put(SK,stops);wide=false;draw()};
 const merge=t=>{const{ok,bad}=readStops(t);if(!ok.length){toast('읽을 수 있는 정류장이 없습니다. 한 줄에 이름, 위도, 경도 순서인지 확인해 주세요.');return}
  const has=new Set(stops.map(s=>[s.n,s.a,s.b].join())),add=ok.filter(s=>!has.has([s.n,s.a,s.b].join()));setStops([...stops.filter(s=>!s.t),...add]);toast(`정류장 ${add.length}곳을 불러왔습니다.${bad.length?` ${bad.length}줄은 읽지 못했습니다.`:''}`)};
 root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if('add'in d){pick(list(),k=>{const L=list();apts=L.includes(k)?L.filter(x=>x!==k):L.length<MAX?[...L,k]:(toast(`아파트는 최대 ${MAX}곳까지 비교할 수 있습니다.`),L);put(AK,apts);draw();return apts})}
  else if(d.del){apts=list().filter(k=>k!==d.del);put(AK,apts);draw()}
  else if(d.back){delete mine[d.back];put(GK,mine);draw()}
  else if(d.gate){ask({k:d.gate});const g=gates(d.gate)[0];if(!map)return;if(g){map.setLevel(4);map.setCenter(new kakao.maps.LatLng(g[1],g[2]))}else{const k=d.gate,at=await addr(k);if(at&&mode?.k===k){map.setLevel(3);map.setCenter(at)}else if(!at)toast('단지 위치를 찾지 못했습니다. 지도를 움직여 찾아 주세요.')}}
  else if(d.rm){setStops(stops.filter((_,i)=>i!==+d.rm))}
  else if('wide'in d){wide=!wide;draw()}
  else if(b.id==='wnew')ask({});else if(b.id==='wcan')ask(null);else if(b.id==='wnx')q('#wn').hidden=true;
  else if(b.id==='wopen')q('#wfile').click();
  else if(b.id==='wsmp')setStops(SAMPLE.map(([n,a,b])=>({n,a,b,m:'시내버스 정류장 (예시)',t:1})));
  else if(b.id==='wclr'){if(d.sure){delete d.sure;b.textContent='모두 지우기';setStops([])}else{d.sure=1;b.textContent='한 번 더 누르면 지웁니다';setTimeout(()=>{delete d.sure;b.textContent='모두 지우기'},4000)}}
  else if(b.id==='wsave'){const u=URL.createObjectURL(new Blob(['\uFEFF이름,위도,경도,비고\r\n'+stops.map(s=>[s.n,s.a,s.b,s.m||''].map(cell).join()).join('\r\n')],{type:'text/csv'})),a=document.createElement('a');a.href=u;a.download='셔틀 정류장.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1e4)}});
 q('#wfile').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>1e6||/\.xlsx?$/i.test(f.name)){toast('CSV 파일만 불러올 수 있습니다.');return}const u=new Uint8Array(await f.arrayBuffer());let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(u)}catch(_){t=new TextDecoder('euc-kr').decode(u)}merge(t)});
 q('#wn').addEventListener('submit',e=>{e.preventDefault();const f=e.target,n=f.elements.n.value.trim();if(!n)return;f.hidden=true;setStops([...stops.filter(s=>!s.t),{n:n.slice(0,60),a:+f.dataset.a,b:+f.dataset.b,m:''}])});
 draw();mapUp();
 Promise.all([fetch('walk.bin').then(r=>{if(!r.ok)throw 0;return r.arrayBuffer()}),fetch('gates.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw 0;return r.json()})]).then(([b,g])=>{G=g;R=graph(b);draw()}).catch(()=>{q('#wr').innerHTML='<p>길 자료를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.</p>'});
 return{draw,shown:()=>{if(map)map.relayout();draw()}}};
