(function(){
'use strict';

var STORAGE_KEY='cutePatternStudio.gradient.v1';
var PRESET_KEY='cutePatternStudio.gradientPresets.v1';
var MODE_KEY='cutePatternStudio.mode';
var MAX_POINTS=32;
var canvas=null,ctx=null,overlay=null,octx=null,stage=null,mode='pattern';
var state=null,savedPresets=[],history=[],future=[],drag=null,tool='select',renderQueued=false,showGuides=true,showHandles=true;
var recentColors=[];

var palettes=[
  {name:'밀키 스카이',colors:['#A8D5F5','#D6ECFC','#FFFFFF']},
  {name:'레몬 스카이',colors:['#B9DFF7','#FFF3B8','#FFFFFF']},
  {name:'솜사탕',colors:['#CAE7FF','#FFDBEF','#FFF9FD']},
  {name:'라벤더 밀크',colors:['#A88CDE','#CCB8F2','#F8F5FF']},
  {name:'스트로베리 밀크',colors:['#F2A8BF','#FAD3E0','#FFF7FA']},
  {name:'피치 크림',colors:['#F6C5B5','#FFE4C8','#FFF9EF']},
  {name:'그린 밀크',colors:['#B8D58B','#D6E7BD','#F9FCF2']},
  {name:'파스텔 오로라',colors:['#BCDDF6','#E0CBF5','#F6C9DE','#FFF3CF']}
];

function uid(){return 'g'+Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-4)}
function clamp(v,a,b){return Math.min(b,Math.max(a,v))}
function num(v,d){v=Number(v);return Number.isFinite(v)?v:d}
function parseHex(v){var t=String(v??'').trim().replace(/^#/,'').toUpperCase();if(/^[0-9A-F]{3}$/.test(t))t=t.split('').map(function(x){return x+x}).join('');return /^[0-9A-F]{6}$/.test(t)?'#'+t:null}
function hex(v,d){return parseHex(v)||d||'#FFFFFF'}
function rgba(h,a){
  h=hex(h,'#FFFFFF');
  var n=parseInt(h.slice(1),16),r=(n>>16)&255,g=(n>>8)&255,b=n&255;
  return 'rgba('+r+','+g+','+b+','+clamp(a,0,1)+')'
}
function clone(v){return JSON.parse(JSON.stringify(v))}
function point(type,color,x,y){
  var p={id:uid(),name:'색상 포인트',type:type||'radial',color:hex(color,'#CAE7FF'),opacity:82,strength:85,x:num(x,.5),y:num(y,.5),sizeX:34,sizeY:34,spread:45,softness:68,concentration:34,rotation:0,visible:true,blend:'normal',direction:'inside-out',lockedRatio:true};
  if(type==='ellipse'){p.sizeX=46;p.sizeY=28}
  if(type==='heart'){p.sizeX=34;p.sizeY=34;p.softness=56}
  if(type==='star'){p.sizeX=30;p.sizeY=30;p.softness=52}
  if(type==='airbrush'){p.sizeX=42;p.sizeY=42;p.softness=88;p.opacity=72}
  if(type==='wave'){p.sizeX=75;p.sizeY=18;p.softness=72;p.path=[{x:.05,y:.55},{x:.32,y:.36},{x:.68,y:.68},{x:.95,y:.45}]}
  if(type==='path'){p.sizeX=55;p.sizeY=12;p.softness=68;p.path=[]}
  if(type==='linear'){
    p.name='선형 그라데이션';p.x=.1;p.y=.5;p.x2=.9;p.y2=.5;p.opacity=100;p.strength=100;
    p.stops=[{id:uid(),pos:0,color:hex(color,'#CAE7FF'),opacity:100},{id:uid(),pos:100,color:'#FFFFFF',opacity:100}]
  }
  return p
}
function initialState(){
  return {baseColor:'#FFFFFF',transparent:false,points:[
    point('ellipse','#CAE7FF',.25,.35),
    point('ellipse','#FFDBEF',.74,.62),
    point('airbrush','#FFFFFF',.53,.48)
  ],selectedId:null,category:'전체',cleanPreview:false};
}
function normalizePoint(p){
  var q=Object.assign(point(p&&p.type||'radial',p&&p.color||'#CAE7FF',p&&p.x,p&&p.y),p||{});
  q.id=q.id||uid();q.color=hex(q.color,'#CAE7FF');q.opacity=clamp(num(q.opacity,82),0,100);q.strength=clamp(num(q.strength,85),0,100);
  q.x=clamp(num(q.x,.5),-.35,1.35);q.y=clamp(num(q.y,.5),-.35,1.35);
  q.sizeX=clamp(num(q.sizeX,34),2,160);q.sizeY=clamp(num(q.sizeY,34),2,160);if(q.type==='heart'&&q.lockedRatio&&q.sizeX===34&&q.sizeY===31)q.sizeY=34;q.spread=clamp(num(q.spread,45),0,160);
  q.softness=clamp(num(q.softness,68),0,100);q.concentration=clamp(num(q.concentration,34),0,100);q.rotation=((num(q.rotation,0)%360)+360)%360;
  q.visible=q.visible!==false;q.blend=['normal','screen','multiply','soft-light'].indexOf(q.blend)>=0?q.blend:'normal';
  q.direction=['inside-out','outside-in','inside','outline','both'].indexOf(q.direction)>=0?q.direction:'inside-out';
  if(q.type==='linear'){
    q.x2=clamp(num(q.x2,.9),-.35,1.35);q.y2=clamp(num(q.y2,.5),-.35,1.35);
    q.stops=(Array.isArray(q.stops)&&q.stops.length?q.stops:[{id:uid(),pos:0,color:q.color,opacity:100},{id:uid(),pos:100,color:'#FFFFFF',opacity:100}]).map(function(s){return {id:s.id||uid(),pos:clamp(num(s.pos,50),0,100),color:hex(s.color,'#FFFFFF'),opacity:clamp(num(s.opacity,100),0,100)}}).sort(function(a,b){return a.pos-b.pos})
  }
  if((q.type==='wave'||q.type==='path')&&!Array.isArray(q.path))q.path=[];if(q.type==='wave'||q.type==='path'){q.pathScaleX=clamp(num(q.pathScaleX,100),20,300);q.pathScaleY=clamp(num(q.pathScaleY,100),20,300);q.strokeWidth=clamp(num(q.strokeWidth,q.sizeY||12),1,60)}
  return q
}
function normalizeState(s){
  var d=initialState(),v=Object.assign(d,s||{});
  v.baseColor=hex(v.baseColor,'#FFFFFF');v.transparent=!!v.transparent;
  v.points=(Array.isArray(v.points)?v.points:d.points).slice(0,MAX_POINTS).map(normalizePoint);
  if(!v.points.length)v.points=[point('radial','#CAE7FF',.5,.5)];
  if(!v.selectedId||!v.points.some(function(p){return p.id===v.selectedId}))v.selectedId=v.points[0].id;
  v.cleanPreview=!!v.cleanPreview;return v
}
function load(){
  try{state=normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY)||'null'))}catch(e){state=initialState();state.selectedId=state.points[0].id}
  try{savedPresets=JSON.parse(localStorage.getItem(PRESET_KEY)||'[]')||[]}catch(e){savedPresets=[]}
  try{recentColors=JSON.parse(localStorage.getItem('cutePatternStudio.gradientRecentColors')||'[]')||[]}catch(e){recentColors=[]}
  mode=localStorage.getItem(MODE_KEY)==='gradient'?'gradient':'pattern'
}
function save(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify(state));
  localStorage.setItem(PRESET_KEY,JSON.stringify(savedPresets));
  localStorage.setItem('cutePatternStudio.gradientRecentColors',JSON.stringify(recentColors.slice(0,12)))
}
function snap(){
  history.push(JSON.stringify(state));if(history.length>60)history.shift();future=[]
}
function undo(){if(!history.length)return;future.push(JSON.stringify(state));state=normalizeState(JSON.parse(history.pop()));save();syncUI();scheduleRender()}
function redo(){if(!future.length)return;history.push(JSON.stringify(state));state=normalizeState(JSON.parse(future.pop()));save();syncUI();scheduleRender()}
function selected(){return state.points.find(function(p){return p.id===state.selectedId})||null}
function pushRecent(c){c=hex(c,'#FFFFFF');recentColors=[c].concat(recentColors.filter(function(v){return v!==c})).slice(0,12);save()}
function blendMode(p){
  if(p.blend==='screen')return 'screen';
  if(p.blend==='multiply')return 'multiply';
  if(p.blend==='soft-light')return 'soft-light';
  return 'source-over'
}
function heartPath(c){window.PatternEngine.traceHeart(c)}
function sparklePath(c){
  c.beginPath();c.moveTo(0,-.86);c.quadraticCurveTo(.10,-.14,.72,0);c.quadraticCurveTo(.10,.14,0,.86);c.quadraticCurveTo(-.10,.14,-.72,0);c.quadraticCurveTo(-.10,-.14,0,-.86);c.closePath()
}
function starPath(c,round){
  var outer=.82,inner=round?.43:.36,n=5;
  c.beginPath();
  for(var i=0;i<n*2;i++){
    var a=-Math.PI/2+i*Math.PI/n,r=i%2===0?outer:inner,x=Math.cos(a)*r,y=Math.sin(a)*r;
    if(i===0)c.moveTo(x,y);else c.lineTo(x,y)
  }
  c.closePath()
}
function softShape(c,w,h,p,kind){
  var base=Math.min(w,h),cx=p.x*w,cy=p.y*h,rx=base*p.sizeX/100,ry=base*p.sizeY/100;
  if(kind==='heart'&&'filter' in c){
    var a=(p.opacity/100)*(p.strength/100),soft=p.softness/100,extent=p.spread/100,blur=Math.min(rx,ry)*extent*soft*.65;
    c.save();c.translate(cx,cy);c.rotate(p.rotation*Math.PI/180);c.globalCompositeOperation=blendMode(p);c.lineJoin='round';c.lineCap='round';
    if(p.direction==='outline'||p.direction==='outside-in'){
      window.PatternEngine.traceHeart(c,rx,ry);c.filter=blur>.1?'blur('+blur+'px)':'none';c.strokeStyle=rgba(p.color,a);c.lineWidth=Math.max(.5,Math.min(rx,ry)*(.025+extent*.24));c.stroke();
    }else{
      var core=clamp(p.concentration/100,0,1),fade=Math.max(0,Math.min(rx,ry)*extent*soft*.48);
      window.PatternEngine.traceHeart(c,rx,ry);c.filter=fade>.1?'blur('+fade+'px)':'none';c.fillStyle=rgba(p.color,fade>.1?a*(1-core*.40):a);c.fill();
      if(core>0&&fade>.1){window.PatternEngine.traceHeart(c,rx*(.70+.30*core),ry*(.70+.30*core));c.filter='blur('+Math.max(.1,fade*.35)+'px)';c.fillStyle=rgba(p.color,a*core*.40);c.fill()}
    }
    c.restore();return
  }
  var spread=1+p.spread/100*.85,steps=Math.max(12,Math.round(12+p.softness/5));
  var alpha=(p.opacity/100)*(p.strength/100);
  c.save();c.globalCompositeOperation=blendMode(p);c.translate(cx,cy);c.rotate(p.rotation*Math.PI/180);
  for(var i=steps;i>=0;i--){
    var t=i/steps,scale=1+(spread-1)*t;
    var fade=Math.pow(1-t,1.25)*(0.18+0.82*(1-p.softness/140));
    var a=alpha*fade/(steps*.28);
    c.save();c.scale(rx*scale,ry*scale);c.fillStyle=rgba(p.color,a);
    if(kind==='heart')heartPath(c);else if(kind==='sparkle')sparklePath(c);else starPath(c,kind==='round-star');
    if(p.direction==='outline'){c.lineWidth=.08;c.strokeStyle=rgba(p.color,a*1.5);c.stroke()}
    else c.fill();
    c.restore()
  }
  if(p.direction!=='outline'){
    c.save();c.scale(rx,ry);c.fillStyle=rgba(p.color,alpha*(.10+.25*p.concentration/100));if(kind==='heart')heartPath(c);else if(kind==='sparkle')sparklePath(c);else starPath(c,kind==='round-star');c.fill();c.restore()
  }
  c.restore()
}
function radial(c,w,h,p){
  var base=Math.min(w,h),cx=p.x*w,cy=p.y*h,rx=Math.max(1,base*p.sizeX/100*(1+p.spread/130)),ry=Math.max(1,base*p.sizeY/100*(1+p.spread/130));
  var alpha=(p.opacity/100)*(p.strength/100),inner=clamp(p.concentration/100*.72,0,.82),soft=clamp(p.softness/100,0,1);
  c.save();c.globalCompositeOperation=blendMode(p);c.translate(cx,cy);c.rotate(p.rotation*Math.PI/180);c.scale(rx,ry);
  var g=c.createRadialGradient(0,0,0,0,0,1);
  if(p.direction==='outside-in'){g.addColorStop(0,rgba(p.color,0));g.addColorStop(clamp(1-inner,.1,.88),rgba(p.color,alpha*(.35+.45*soft)));g.addColorStop(1,rgba(p.color,alpha))}
  else if(p.direction==='outline'){g.addColorStop(0,rgba(p.color,0));g.addColorStop(.55,rgba(p.color,0));g.addColorStop(.73,rgba(p.color,alpha));g.addColorStop(1,rgba(p.color,0))}
  else{
    g.addColorStop(0,rgba(p.color,alpha));g.addColorStop(inner,rgba(p.color,alpha*(.82+.18*(1-soft))));
    g.addColorStop(clamp(inner+.18+.35*(1-soft),inner+.05,.94),rgba(p.color,alpha*.24));g.addColorStop(1,rgba(p.color,0))
  }
  c.fillStyle=g;c.fillRect(-1.2,-1.2,2.4,2.4);c.restore()
}
function linear(c,w,h,p){
  var x1=p.x*w,y1=p.y*h,x2=p.x2*w,y2=p.y2*h,g=c.createLinearGradient(x1,y1,x2,y2);
  var stops=(p.stops||[]).slice().sort(function(a,b){return a.pos-b.pos});
  stops.forEach(function(s){g.addColorStop(clamp(s.pos/100,0,1),rgba(s.color,(s.opacity/100)*(p.opacity/100)*(p.strength/100)))});
  c.save();c.globalCompositeOperation=blendMode(p);c.fillStyle=g;c.fillRect(0,0,w,h);c.restore()
}
function strokePath(c,w,h,p,pts){
  if(!pts||pts.length<2)return;
  var base=Math.min(w,h),width=Math.max(2,base*(p.strokeWidth||p.sizeY||12)/100),alpha=(p.opacity/100)*(p.strength/100);
  c.save();c.globalCompositeOperation=blendMode(p);c.lineCap='round';c.lineJoin='round';
  var passes=Math.max(8,Math.round(8+p.softness/8));
  for(var k=passes;k>=0;k--){
    var t=k/passes,ww=width*(1+p.spread/70*t),a=alpha*Math.pow(1-t,1.45)/(passes*.30);
    c.beginPath();c.moveTo(pts[0].x*w,pts[0].y*h);
    if(pts.length===4&&!p.closed){
      c.bezierCurveTo(pts[1].x*w,pts[1].y*h,pts[2].x*w,pts[2].y*h,pts[3].x*w,pts[3].y*h)
    }else{
      for(var i=1;i<pts.length;i++)c.lineTo(pts[i].x*w,pts[i].y*h);if(p.closed)c.closePath()
    }
    c.lineWidth=ww;c.strokeStyle=rgba(p.color,a);c.stroke()
  }
  if(p.closed&&pts.length>2){c.beginPath();c.moveTo(pts[0].x*w,pts[0].y*h);for(var z=1;z<pts.length;z++)c.lineTo(pts[z].x*w,pts[z].y*h);c.closePath();c.fillStyle=rgba(p.color,alpha*(.08+.18*p.concentration/100));c.fill()}
  c.restore()
}
function renderTo(target,w,h,clean){
  var c=target.getContext?target.getContext('2d',{alpha:true}):target;
  c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.clearRect(0,0,w,h);
  if(!state.transparent){c.fillStyle=state.baseColor;c.fillRect(0,0,w,h)}
  state.points.forEach(function(p){
    if(!p.visible)return;
    if(p.type==='linear')linear(c,w,h,p);
    else if(p.type==='heart')softShape(c,w,h,p,'heart');
    else if(p.type==='star')softShape(c,w,h,p,'star');
    else if(p.type==='round-star')softShape(c,w,h,p,'round-star');
    else if(p.type==='sparkle')softShape(c,w,h,p,'sparkle');
    else if(p.type==='wave'||p.type==='path')strokePath(c,w,h,p,p.path);
    else radial(c,w,h,p)
  })
}
function renderPreview(){
  if(mode!=='gradient'||!canvas)return;
  renderTo(ctx,canvas.width,canvas.height,true);
  canvas.classList.toggle('transparent-preview',!!state.transparent);
  var cc=document.getElementById('circlePreviewCanvas');
  if(cc){var cx=cc.getContext('2d');cx.clearRect(0,0,cc.width,cc.height);cx.save();cx.beginPath();cx.arc(cc.width/2,cc.height/2,Math.min(cc.width,cc.height)/2-5,0,Math.PI*2);cx.clip();cx.drawImage(canvas,0,0,cc.width,cc.height);cx.restore()}
  updateHeader();drawOverlay()
}
function scheduleRender(){if(renderQueued)return;renderQueued=true;requestAnimationFrame(function(){renderQueued=false;renderPreview()})}
function updateHeader(){
  var p=selected(),cat=document.getElementById('selectedCategory'),name=document.getElementById('selectedName'),desc=document.getElementById('selectedDesc');
  if(cat)cat.textContent='그라데이션 배경';if(name)name.textContent=p?(p.name||typeLabel(p.type)):'자유형 배경';
  if(desc)desc.textContent=p?'캔버스에서 포인트를 드래그해 위치와 범위를 직접 편집':'그라데이션 포인트를 추가해 배경을 제작';
  var note=document.querySelector('.preview-note');if(note)note.innerHTML='그라데이션 모드에서는 <b>색상 포인트와 확산 범위</b>를 캔버스에서 직접 편집해. 편집 마크는 PNG에 저장되지 않아.'
}
function syncOverlay(){
  if(!overlay||!canvas||mode!=='gradient')return;
  var r=canvas.getBoundingClientRect(),sr=stage.getBoundingClientRect();
  overlay.width=canvas.width;overlay.height=canvas.height;
  overlay.style.width=r.width+'px';overlay.style.height=r.height+'px';
  overlay.style.left=(canvas.offsetLeft)+'px';overlay.style.top=(canvas.offsetTop)+'px';
  drawOverlay()
}
function displayCenter(p,w,h){
  var ax=p.x*w,ay=p.y*h,margin=10;
  return {x:clamp(ax,margin,w-margin),y:clamp(ay,margin,h-margin),outside:ax<0||ax>w||ay<0||ay>h,actualX:ax,actualY:ay}
}
function drawOverlay(){
  if(!overlay||mode!=='gradient')return;
  syncOverlayGeometryOnly();octx.clearRect(0,0,overlay.width,overlay.height);
  if(state.cleanPreview||!showHandles)return;
  var w=overlay.width,h=overlay.height,p=selected();
  octx.save();
  state.points.forEach(function(q){if(q.visible&&(!p||q.id!==p.id)){var dc=displayCenter(q,w,h);drawHandle(dc.x,dc.y,q.color,false);if(dc.outside){octx.beginPath();octx.arc(dc.x,dc.y,10,0,Math.PI*2);octx.lineWidth=1.5;octx.strokeStyle='rgba(105,86,188,.8)';octx.stroke()}}});
  if(!p){octx.restore();return}
  var cx=p.x*w,cy=p.y*h,base=Math.min(w,h),rx=base*p.sizeX/100*(1+p.spread/130),ry=base*p.sizeY/100*(1+p.spread/130),ang=p.rotation*Math.PI/180;
  octx.lineWidth=2;octx.setLineDash([7,6]);octx.strokeStyle='rgba(255,255,255,.95)';octx.shadowColor='rgba(55,45,92,.45)';octx.shadowBlur=3;
  if(showGuides){
    if(p.type==='linear'){octx.beginPath();octx.moveTo(cx,cy);octx.lineTo(p.x2*w,p.y2*h);octx.stroke()}
    else if(p.type==='heart'||p.type==='star'||p.type==='round-star'||p.type==='sparkle'){octx.save();octx.translate(cx,cy);octx.rotate(ang);octx.strokeRect(-rx,-ry,rx*2,ry*2);octx.restore()}
    else if(p.type!=='wave'&&p.type!=='path'){octx.beginPath();octx.ellipse(cx,cy,rx,ry,ang,0,Math.PI*2);octx.stroke()}
  }
  octx.setLineDash([]);var centerHandle=displayCenter(p,w,h);drawHandle(centerHandle.x,centerHandle.y,p.color,true);if(centerHandle.outside){octx.beginPath();octx.arc(centerHandle.x,centerHandle.y,13,0,Math.PI*2);octx.lineWidth=2;octx.strokeStyle='#7B66DA';octx.stroke()}
  if(p.type==='linear'){
    var ex=p.x2*w,ey=p.y2*h;drawHandle(ex,ey,'#FFFFFF',false);
    (p.stops||[]).forEach(function(s){if(s.pos<=0||s.pos>=100)return;var t=s.pos/100;drawHandle(cx+(ex-cx)*t,cy+(ey-cy)*t,s.color,false)})
  }else if(p.type==='wave'||p.type==='path'){
    (p.path||[]).forEach(function(q,i){drawSmallHandle(q.x*w,q.y*h,i===drag?.pathIndex)})
  }else{
    var hx=cx+rx*Math.cos(ang),hy=cy+rx*Math.sin(ang);drawSmallHandle(hx,hy);
    var vx=cx-ry*Math.sin(ang),vy=cy+ry*Math.cos(ang);drawSmallHandle(vx,vy);
    if(p.type!=='radial'&&p.type!=='airbrush'){var rr=ry+24,rox=cx+rr*Math.sin(ang),roy=cy-rr*Math.cos(ang);drawRotateHandle(rox,roy)}
  }
  octx.restore()
}
function drawRotateHandle(x,y){octx.beginPath();octx.arc(x,y,6,0,Math.PI*2);octx.fillStyle='#FFFFFF';octx.fill();octx.lineWidth=2;octx.strokeStyle='#7B66DA';octx.stroke();octx.beginPath();octx.arc(x,y,10,-Math.PI*.65,Math.PI*.55);octx.stroke()}
function syncOverlayGeometryOnly(){
  if(!overlay||!canvas||!stage)return;
  var r=canvas.getBoundingClientRect();
  if(overlay.width!==canvas.width)overlay.width=canvas.width;if(overlay.height!==canvas.height)overlay.height=canvas.height;
  overlay.style.width=r.width+'px';overlay.style.height=r.height+'px';overlay.style.left=canvas.offsetLeft+'px';overlay.style.top=canvas.offsetTop+'px'
}
function drawHandle(x,y,color,big){
  octx.beginPath();octx.arc(x,y,big?8:6,0,Math.PI*2);octx.fillStyle=color;octx.fill();octx.lineWidth=3;octx.strokeStyle='#FFFFFF';octx.stroke();octx.lineWidth=1;octx.strokeStyle='rgba(40,35,60,.55)';octx.stroke()
}
function drawSmallHandle(x,y,active){octx.beginPath();octx.rect(x-5,y-5,10,10);octx.fillStyle=active?'#6E5BD8':'#FFFFFF';octx.fill();octx.lineWidth=2;octx.strokeStyle='#6E5BD8';octx.stroke()}
function posFromEvent(e){
  var r=overlay.getBoundingClientRect();return {px:(e.clientX-r.left)/r.width*overlay.width,py:(e.clientY-r.top)/r.height*overlay.height,x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}
}
function dist(a,b,c,d){return Math.hypot(a-c,b-d)}
function onPointerDown(e){
  if(mode!=='gradient')return;e.preventDefault();overlay.setPointerCapture(e.pointerId);var m=posFromEvent(e),p=selected();
  if(tool==='add-path'){
    if(state.points.length>=MAX_POINTS){toast('색상 포인트는 최대 '+MAX_POINTS+'개까지 사용할 수 있어.');return}snap();var np=point('path','#CAE7FF',m.x,m.y);np.path=[{x:m.x,y:m.y}];np.name='자유 곡선';state.points.push(np);state.selectedId=np.id;drag={kind:'draw-path',id:np.id,pointerId:e.pointerId};save();syncUI();scheduleRender();return
  }
  if(tool!=='select'){addPoint(tool===''?'radial':tool,m.x,m.y);tool='select';setToolButtons();return}
  if(!p){
    var nearest0=null,nd0=28;state.points.forEach(function(q){var dd=dist(m.px,m.py,q.x*overlay.width,q.y*overlay.height);if(dd<nd0){nd0=dd;nearest0=q}});
    if(nearest0){state.selectedId=nearest0.id;save();syncUI();drawOverlay()}return
  }
  var w=overlay.width,h=overlay.height,cx=p.x*w,cy=p.y*h,base=Math.min(w,h),rx=base*p.sizeX/100*(1+p.spread/130),ry=base*p.sizeY/100*(1+p.spread/130),ang=p.rotation*Math.PI/180;
  if((p.type==='wave'||p.type==='path')&&p.path){
    var best=-1,bd=999;for(var i=0;i<p.path.length;i++){var d=dist(m.px,m.py,p.path[i].x*w,p.path[i].y*h);if(d<bd){bd=d;best=i}}
    if(bd<18){snap();drag={kind:'path-point',id:p.id,pathIndex:best,pointerId:e.pointerId};return}
  }
  if(p.type==='linear'){
    var ex=p.x2*w,ey=p.y2*h,hit=null,hd=16;(p.stops||[]).forEach(function(s){if(s.pos<=0||s.pos>=100)return;var t=s.pos/100,sx=cx+(ex-cx)*t,sy=cy+(ey-cy)*t,dd=dist(m.px,m.py,sx,sy);if(dd<hd){hd=dd;hit=s}});
    if(hit){snap();drag={kind:'linear-stop',id:p.id,stopId:hit.id,pointerId:e.pointerId};return}
    if(dist(m.px,m.py,ex,ey)<18){snap();drag={kind:'linear-end',id:p.id,pointerId:e.pointerId};return}
  }
  if(p.type!=='linear'&&p.type!=='wave'&&p.type!=='path'){
    var hx=cx+rx*Math.cos(ang),hy=cy+rx*Math.sin(ang),vx=cx-ry*Math.sin(ang),vy=cy+ry*Math.cos(ang),rr=ry+24,rox=cx+rr*Math.sin(ang),roy=cy-rr*Math.cos(ang);
    if(p.type!=='radial'&&p.type!=='airbrush'&&dist(m.px,m.py,rox,roy)<18){snap();drag={kind:'rotate',id:p.id,pointerId:e.pointerId};return}
    if(dist(m.px,m.py,hx,hy)<18){snap();drag={kind:'size-x',id:p.id,pointerId:e.pointerId,startRatio:p.sizeY/p.sizeX};return}
    if(dist(m.px,m.py,vx,vy)<18){snap();drag={kind:'size-y',id:p.id,pointerId:e.pointerId,startRatio:p.sizeX/p.sizeY};return}
  }
  var selectedDisplay=displayCenter(p,w,h);if(dist(m.px,m.py,selectedDisplay.x,selectedDisplay.y)<24){snap();drag={kind:'move',id:p.id,pointerId:e.pointerId,startX:p.x,startY:p.y,startPointerX:m.x,startPointerY:m.y,pathStart:(p.path?clone(p.path):null)};return}
  var nearest=null,nd=28;state.points.forEach(function(q){var dc=displayCenter(q,w,h),dd=dist(m.px,m.py,dc.x,dc.y);if(dd<nd){nd=dd;nearest=q}});
  if(nearest){state.selectedId=nearest.id;snap();drag={kind:'move',id:nearest.id,pointerId:e.pointerId,startX:nearest.x,startY:nearest.y,startPointerX:m.x,startPointerY:m.y,pathStart:(nearest.path?clone(nearest.path):null)};syncUI();drawOverlay()}
}
function onPointerMove(e){
  if(!drag||drag.pointerId!==e.pointerId)return;var m=posFromEvent(e),p=state.points.find(function(q){return q.id===drag.id});if(!p)return;
  if(drag.kind==='move'){var nx=clamp(drag.startX+(m.x-drag.startPointerX),-.35,1.35),ny=clamp(drag.startY+(m.y-drag.startPointerY),-.35,1.35),ddx=nx-drag.startX,ddy=ny-drag.startY;p.x=nx;p.y=ny;if(drag.pathStart&&p.path)p.path=drag.pathStart.map(function(q){return {x:q.x+ddx,y:q.y+ddy}})}
  else if(drag.kind==='linear-end'){p.x2=clamp(m.x,-.35,1.35);p.y2=clamp(m.y,-.35,1.35)}
  else if(drag.kind==='linear-stop'){var s=(p.stops||[]).find(function(v){return v.id===drag.stopId}),x1=p.x*overlay.width,y1=p.y*overlay.height,x2=p.x2*overlay.width,y2=p.y2*overlay.height,dx=x2-x1,dy=y2-y1,l2=dx*dx+dy*dy||1,t=((m.px-x1)*dx+(m.py-y1)*dy)/l2;if(s)s.pos=clamp(t*100,0,100)}
  else if(drag.kind==='rotate'){p.rotation=((Math.atan2(m.py-p.y*overlay.height,m.px-p.x*overlay.width)*180/Math.PI+90)%360+360)%360}
  else if(drag.kind==='size-x'){var base=Math.min(overlay.width,overlay.height),ang=p.rotation*Math.PI/180,dx=m.px-p.x*overlay.width,dy=m.py-p.y*overlay.height,localX=dx*Math.cos(ang)+dy*Math.sin(ang),v=Math.max(2,Math.abs(localX)/base*100/(1+p.spread/130));p.sizeX=clamp(v,2,160);if(e.shiftKey||p.lockedRatio)p.sizeY=clamp(p.sizeX*drag.startRatio,2,160)}
  else if(drag.kind==='size-y'){var b=Math.min(overlay.width,overlay.height),an=p.rotation*Math.PI/180,ddx=m.px-p.x*overlay.width,ddy=m.py-p.y*overlay.height,localY=-ddx*Math.sin(an)+ddy*Math.cos(an),vv=Math.max(2,Math.abs(localY)/b*100/(1+p.spread/130));p.sizeY=clamp(vv,2,160);if(e.shiftKey||p.lockedRatio)p.sizeX=clamp(p.sizeY*drag.startRatio,2,160)}
  else if(drag.kind==='path-point'){p.path[drag.pathIndex]={x:clamp(m.x,-.35,1.35),y:clamp(m.y,-.35,1.35)}}
  else if(drag.kind==='draw-path'){var last=p.path[p.path.length-1];if(!last||Math.hypot((m.x-last.x)*overlay.width,(m.y-last.y)*overlay.height)>7)p.path.push({x:clamp(m.x,-.35,1.35),y:clamp(m.y,-.35,1.35)})}
  scheduleRender()
}
function onPointerUp(e){
  if(!drag||drag.pointerId!==e.pointerId)return;drag=null;save();syncUI();scheduleRender()
}
function onDoubleClick(e){if(mode!=='gradient'||tool!=='select')return;var m=posFromEvent(e);if(state.points.some(function(p){var q=displayCenter(p,overlay.width,overlay.height);return p.visible&&dist(m.px,m.py,q.x,q.y)<22}))return;addPoint('radial',m.x,m.y)}
function addPoint(type,x,y,color){
  if(state.points.length>=MAX_POINTS){toast('색상 포인트는 최대 '+MAX_POINTS+'개까지 사용할 수 있어.');return}
  snap();var p=point(type||'radial',color||recentColors[0]||'#CAE7FF',x==null?.5:x,y==null?.5:y);p.name=typeLabel(p.type);state.points.push(p);state.selectedId=p.id;pushRecent(p.color);save();syncUI();scheduleRender()
}
function duplicatePoint(id){var p=state.points.find(function(q){return q.id===id});if(!p||state.points.length>=MAX_POINTS)return;snap();var q=clone(p);q.id=uid();q.name=(p.name||typeLabel(p.type))+' 복사';q.x+=.04;q.y+=.04;if(q.stops)q.stops.forEach(function(s){s.id=uid()});state.points.push(q);state.selectedId=q.id;save();syncUI();scheduleRender()}
function removePoint(id){if(state.points.length<=1){toast('최소 1개의 색상 포인트는 남겨야 해.');return}snap();var i=state.points.findIndex(function(q){return q.id===id});if(i<0)return;state.points.splice(i,1);state.selectedId=state.points[Math.max(0,i-1)].id;save();syncUI();scheduleRender()}
function moveLayer(id,dir){var i=state.points.findIndex(function(q){return q.id===id}),j=i+dir;if(i<0||j<0||j>=state.points.length)return;snap();var t=state.points[i];state.points[i]=state.points[j];state.points[j]=t;save();syncUI();scheduleRender()}
function typeLabel(t){return {radial:'원형',ellipse:'타원형',heart:'하트',star:'오각별','round-star':'둥근 별',sparkle:'사각 반짝이',airbrush:'에어브러시',linear:'선형',wave:'웨이브',path:'자유 곡선'}[t]||'자유형'}
function presetData(id){
  var map={
    'milky-sky':{base:'#FFFFFF',pts:[['ellipse','#A8D5F5',.18,.35,44,36],['ellipse','#D6ECFC',.76,.62,48,42],['airbrush','#FFFFFF',.50,.48,34,34]]},
    'lemon-sky':{base:'#FFFFFF',pts:[['ellipse','#B9DFF7',.76,.30,50,42],['ellipse','#FFF3B8',.20,.58,42,38],['airbrush','#FFFFFF',.50,.52,35,35]]},
    'cotton-candy':{base:'#FFF9FD',pts:[['ellipse','#CAE7FF',.18,.35,48,40],['ellipse','#FFDBEF',.78,.62,48,40],['airbrush','#FFFFFF',.50,.48,32,32]]},
    'lavender-milk':{base:'#F8F5FF',pts:[['ellipse','#A88CDE',.50,.58,50,45],['ellipse','#CCB8F2',.48,.24,42,34],['airbrush','#FFFFFF',.50,.05,38,22]]},
    'strawberry-milk':{base:'#FFF7FA',pts:[['ellipse','#F2A8BF',.45,.48,50,46],['ellipse','#FAD3E0',.76,.23,40,34],['airbrush','#FFFFFF',.20,.72,38,34]]},
    'peach-cream':{base:'#FFF9EF',pts:[['ellipse','#F6C5B5',.35,.50,48,40],['ellipse','#FFE4C8',.74,.38,43,36],['airbrush','#FFFFFF',.56,.72,36,30]]},
    'green-milk':{base:'#F9FCF2',pts:[['ellipse','#B8D58B',.30,.50,45,39],['ellipse','#D6E7BD',.72,.42,45,39],['airbrush','#FFFFFF',.52,.65,32,32]]},
    'aurora':{base:'#FFF9FD',pts:[['ellipse','#BCDDF6',.10,.26,55,28],['ellipse','#E0CBF5',.46,.54,52,25],['ellipse','#F6C9DE',.78,.34,46,28],['ellipse','#FFF3CF',.60,.80,42,22]]},
    'blue-white-linear':{base:'#FFFFFF',linear:['#A8D5F5','#FFFFFF']},
    'pink-white-linear':{base:'#FFFFFF',linear:['#F2A8BF','#FFFFFF']},
    'radial-center':{base:'#FFFFFF',pts:[['radial','#CAE7FF',.50,.50,44,44]]},
    'ellipse-banner':{base:'#FFFFFF',pts:[['ellipse','#CAE7FF',.28,.52,70,30],['ellipse','#FFDBEF',.78,.48,50,26]]},
    'heart-soft':{base:'#FFF9FD',pts:[['heart','#FFBBD8',.50,.50,34,34],['airbrush','#FFFFFF',.50,.50,28,28]]},
    'star-soft':{base:'#FFFFFF',pts:[['star','#B9DFF7',.50,.50,34,34],['airbrush','#FFFFFF',.50,.50,24,24]]},
    'white-airbrush':{base:'#CAE7FF',pts:[['airbrush','#FFFFFF',.50,.50,48,42],['airbrush','#FFFFFF',.12,.12,32,32],['airbrush','#FFFFFF',.88,.82,30,30]]},
    'wave-pastel':{base:'#FFFFFF',wave:true},
    'free-start':{base:'#FFFFFF',pts:[['ellipse','#CAE7FF',.22,.34,38,34],['ellipse','#FFDBEF',.72,.62,38,34],['ellipse','#CCB8F2',.50,.48,34,30]]}
  };return map[id]
}
var presets=[
  {id:'milky-sky',name:'밀키 스카이',cat:'멀티컬러'},{id:'lemon-sky',name:'레몬 스카이',cat:'멀티컬러'},{id:'cotton-candy',name:'솜사탕',cat:'멀티컬러'},
  {id:'lavender-milk',name:'라벤더 밀크',cat:'멀티컬러'},{id:'strawberry-milk',name:'스트로베리 밀크',cat:'멀티컬러'},{id:'peach-cream',name:'피치 크림',cat:'멀티컬러'},
  {id:'green-milk',name:'그린 밀크',cat:'멀티컬러'},{id:'aurora',name:'파스텔 오로라',cat:'웨이브·오로라'},
  {id:'blue-white-linear',name:'스카이블루 × 화이트',cat:'기본형'},{id:'pink-white-linear',name:'베이비핑크 × 화이트',cat:'기본형'},
  {id:'radial-center',name:'중앙 방사형',cat:'기본형'},{id:'ellipse-banner',name:'배너용 타원 블렌드',cat:'기본형'},
  {id:'heart-soft',name:'소프트 하트',cat:'모양형'},{id:'star-soft',name:'소프트 스타',cat:'모양형'},
  {id:'white-airbrush',name:'화이트 에어브러시',cat:'에어브러시'},{id:'wave-pastel',name:'파스텔 웨이브',cat:'웨이브·오로라'},
  {id:'free-start',name:'자유형 3색 시작',cat:'자유형'}
];
function applyPreset(id){
  var d=presetData(id);if(!d)return;snap();var pts=[];
  if(d.linear){var lp=point('linear',d.linear[0],.08,.5);lp.stops=[{id:uid(),pos:0,color:d.linear[0],opacity:100},{id:uid(),pos:100,color:d.linear[1],opacity:100}];pts=[lp]}
  else if(d.wave){var wp=point('wave','#CAE7FF',.5,.5);wp.path=[{x:-.05,y:.25},{x:.28,y:.05},{x:.64,y:.72},{x:1.05,y:.42}];var wp2=point('wave','#FFDBEF',.5,.5);wp2.path=[{x:-.05,y:.72},{x:.35,y:.92},{x:.68,y:.28},{x:1.05,y:.56}];pts=[wp,wp2]}
  else (d.pts||[]).forEach(function(v){var p=point(v[0],v[1],v[2],v[3]);p.sizeX=v[4];p.sizeY=v[5];pts.push(p)});
  state.baseColor=d.base||'#FFFFFF';state.transparent=false;state.points=pts;state.selectedId=pts[0]&&pts[0].id;save();syncUI();scheduleRender()
}
function randomize(){
  snap();var pal=palettes[Math.floor(Math.random()*palettes.length)],count=3+Math.floor(Math.random()*3);state.baseColor=pal.colors[pal.colors.length-1]||'#FFFFFF';state.transparent=false;state.points=[];
  for(var i=0;i<count;i++){var p=point(i%3===2?'airbrush':'ellipse',pal.colors[i%pal.colors.length],Math.random()*1.1-.05,Math.random()*1.1-.05);p.sizeX=28+Math.random()*35;p.sizeY=24+Math.random()*32;p.spread=35+Math.random()*55;state.points.push(p)}
  state.selectedId=state.points[0].id;save();syncUI();scheduleRender()
}
function setMode(next){
  mode=next==='gradient'?'gradient':'pattern';localStorage.setItem(MODE_KEY,mode);
  var pp=document.getElementById('patternModePane'),gp=document.getElementById('gradientModePane'),pc=document.getElementById('patternControlPane'),gc=document.getElementById('gradientControlPane'),tb=document.getElementById('gradientToolbar');
  if(pp)pp.hidden=mode!=='pattern';if(gp)gp.hidden=mode!=='gradient';if(pc)pc.hidden=mode!=='pattern';if(gc)gc.hidden=mode!=='gradient';if(tb)tb.hidden=mode!=='gradient';if(overlay)overlay.hidden=mode!=='gradient';
  document.querySelectorAll('[data-studio-mode]').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-studio-mode')===mode)});
  var tile=document.getElementById('exportTileBtn');if(tile)tile.style.display=mode==='gradient'?'none':'';
  var rnd=document.getElementById('randomizeAll');if(rnd)rnd.textContent=mode==='gradient'?'🎲 그라데이션 랜덤':'🎲 전체 랜덤';
  var lt=document.getElementById('libraryTitle'),si=document.getElementById('searchInput'),pcnt=document.getElementById('patternCount');if(lt)lt.textContent=mode==='gradient'?'그라데이션 라이브러리':'패턴 라이브러리';if(si)si.style.display=mode==='gradient'?'none':'';if(pcnt)pcnt.style.display=mode==='gradient'?'none':'';
  if(window.PatternStudioBridge)window.PatternStudioBridge.setReferenceMode(mode==='gradient');
  if(mode==='gradient'){syncUI();syncOverlay();scheduleRender()}else if(window.PatternStudioBridge){var note=document.querySelector('.preview-note');if(note)note.innerHTML='미리보기는 현재 설정한 <b>배경색 + 패턴 레이어 조합</b>을 그대로 보여주고, 저장 시에도 같은 방식으로 다시 그립니다. 심리스 타일 저장은 가장자리 반복을 위해 <b>불규칙함을 자동으로 0</b>으로 맞춰 내보냅니다.';window.PatternStudioBridge.renderMain()}
}
function isActive(){return mode==='gradient'}
function applyReferenceColor(kind,color){var v=parseHex(color);if(!v)return;var p=selected();if(kind!=='background'&&!p){toast('먼저 색상 포인트를 선택해 줘.');return}snap();if(kind==='background')state.baseColor=v;else{p.color=v;if(p.type==='linear'&&p.stops?.length)p.stops[0].color=v}pushRecent(v);save();syncUI();scheduleRender();toast('추출 색상 '+v+' 적용')}
function toast(t){if(window.PatternStudioBridge&&window.PatternStudioBridge.toast)window.PatternStudioBridge.toast(t);else{var e=document.getElementById('toast');if(e){e.textContent=t;e.classList.add('show');setTimeout(function(){e.classList.remove('show')},1500)}}}
function renderPresetList(){
  var wrap=document.getElementById('gradientPresetList'),tabs=document.getElementById('gradientCategoryTabs');if(!wrap||!tabs)return;
  var cats=['전체','기본형','멀티컬러','자유형','모양형','에어브러시','웨이브·오로라','사용자 저장'];
  tabs.innerHTML='';cats.forEach(function(cat){var b=document.createElement('button');b.className='tab'+(state.category===cat?' active':'');b.textContent=cat;b.onclick=function(){state.category=cat;save();renderPresetList()};tabs.appendChild(b)});
  wrap.innerHTML='';
  var list=state.category==='사용자 저장'?savedPresets.map(function(p){return {id:'user:'+p.id,name:p.name,cat:'사용자 저장',user:p}}):presets.filter(function(p){return state.category==='전체'||p.cat===state.category});
  list.forEach(function(p){
    var card=document.createElement('button');card.className='gradient-preset-card';var cv=document.createElement('canvas');cv.width=180;cv.height=118;
    var temp=clone(state);
    if(p.user){state=normalizeState(clone(p.user.state))}else{var d=presetData(p.id);var old=state;applyPresetSilent(d)}
    renderTo(cv,180,118,true);state=temp;
    var strong=document.createElement('strong');strong.textContent=p.name;var small=document.createElement('small');small.textContent=p.cat;
    card.append(cv,strong,small);card.onclick=function(){if(p.user){snap();state=normalizeState(clone(p.user.state));save();syncUI();scheduleRender()}else applyPreset(p.id)};wrap.appendChild(card)
  })
}
function applyPresetSilent(d){
  if(!d)return;var pts=[];
  if(d.linear){var lp=point('linear',d.linear[0],.08,.5);lp.stops=[{id:uid(),pos:0,color:d.linear[0],opacity:100},{id:uid(),pos:100,color:d.linear[1],opacity:100}];pts=[lp]}
  else if(d.wave){var wp=point('wave','#CAE7FF',.5,.5);wp.path=[{x:-.05,y:.25},{x:.28,y:.05},{x:.64,y:.72},{x:1.05,y:.42}];var wp2=point('wave','#FFDBEF',.5,.5);wp2.path=[{x:-.05,y:.72},{x:.35,y:.92},{x:.68,y:.28},{x:1.05,y:.56}];pts=[wp,wp2]}
  else (d.pts||[]).forEach(function(v){var p=point(v[0],v[1],v[2],v[3]);p.sizeX=v[4];p.sizeY=v[5];pts.push(p)});
  state.baseColor=d.base||'#FFFFFF';state.transparent=false;state.points=pts;state.selectedId=pts[0]&&pts[0].id
}
function colorRow(label,value,onchange){
  var row=document.createElement('div');row.className='gradient-color-row';
  var lab=document.createElement('label');lab.textContent=label;
  var pick=document.createElement('input');pick.type='color';pick.value=hex(value,'#FFFFFF');pick.setAttribute('aria-label',label+' 컬러 피커');
  var txt=document.createElement('input');txt.type='text';txt.className='gradient-hex-input';txt.value=pick.value.toUpperCase();txt.spellcheck=false;txt.autocomplete='off';txt.setAttribute('aria-label',label+' HEX');
  var copy=document.createElement('button');copy.type='button';copy.className='mini-btn gradient-copy';copy.textContent='복사';
  var eye=document.createElement('button');eye.type='button';eye.className='mini-btn gradient-eye';eye.textContent='💧';eye.title='화면 스포이드';
  var ref=document.createElement('button');ref.type='button';ref.className='mini-btn gradient-ref';ref.textContent='이미지';ref.title='참고 이미지에서 색상 추출';
  var committed=hex(value,'#FFFFFF');
  function set(v){var next=parseHex(v);if(!next)return false;pick.value=next;txt.value=next;if(next!==committed){committed=next;onchange(next);pushRecent(next)}return true}
  pick.applyStudioReferenceColor=txt.applyStudioReferenceColor=function(v){var next=parseHex(v);if(next&&next!==committed){snap();set(next)}};
  pick.onpointerdown=function(){snap()};pick.oninput=function(){set(pick.value)};
  txt.onchange=function(){var v=parseHex(txt.value);if(v){if(v!==committed)snap();set(v)}else{txt.value=committed;toast('HEX 색상은 #RRGGBB, RRGGBB 또는 #RGB로 입력해 줘.')}};
  txt.onkeydown=function(e){if(e.key==='Enter'){e.preventDefault();txt.blur()}};
  eye.onclick=async function(){if(!window.EyeDropper){toast('화면 스포이드 미지원: 이미지 스포이드를 사용해 줘.');return}try{var v=await new EyeDropper().open();snap();set(v.sRGBHex)}catch(e){}};
  ref.onclick=function(){window.PatternStudioBridge?.activateReferenceInput(txt);var dock=document.getElementById('referenceColorSection');if(dock&&window.innerWidth<=1060)dock.scrollIntoView({block:'nearest'});if(document.getElementById('referenceEmpty')&&!document.getElementById('referenceEmpty').hidden)document.getElementById('referenceInput').click()};
  copy.onclick=async function(){try{await navigator.clipboard.writeText(committed);toast('색상 코드를 복사했어.')}catch(e){txt.focus();txt.select();toast('색상 코드를 선택했어. Ctrl+C로 복사해 줘.')}};
  row.append(lab,pick,txt,copy,eye,ref);return row
}
function slider(label,key,val,min,max,step,p,onchange){
  var w=document.createElement('label');w.className='gradient-slider';var top=document.createElement('span');top.innerHTML=label+' <b>'+Math.round(val*100)/100+(p||'')+'</b>';
  var r=document.createElement('input');r.type='range';r.min=min;r.max=max;r.step=step||1;r.value=val;
  var n=document.createElement('input');n.type='number';n.min=min;n.max=max;n.step=step||1;n.value=Math.round(val*100)/100;
  function set(v){v=clamp(num(v,val),Number(min),Number(max));r.value=v;n.value=v;top.querySelector('b').textContent=(Math.round(v*100)/100)+(p||'');onchange(v)}
  r.onpointerdown=function(){snap()};r.oninput=function(){set(r.value)};r.onchange=function(){save()};n.onchange=function(){snap();set(n.value);save()};
  w.append(top,r,n);return w
}
function syncUI(){renderPresetList();renderControls();setToolButtons();window.PatternStudioBridge?.refreshReference()}
function renderControls(){
  var root=document.getElementById('gradientEditorContent');if(!root)return;root.innerHTML='';
  var sec=document.createElement('section');sec.className='control-section';sec.innerHTML='<div class="section-title-row"><div><h2>그라데이션 배경</h2><p class="micro-copy">색상 중심과 확산 범위를 캔버스에서 직접 움직여 편집해.</p></div><div class="preset-actions"><button class="mini-btn" id="gUndo">↶</button><button class="mini-btn" id="gRedo">↷</button></div></div>';
  root.appendChild(sec);sec.querySelector('#gUndo').onclick=undo;sec.querySelector('#gRedo').onclick=redo;
  sec.appendChild(colorRow('기본 배경색',state.baseColor,function(v){state.baseColor=v;save();scheduleRender()}));
  var tr=document.createElement('label');tr.className='switch-row';tr.innerHTML='<input type="checkbox" '+(state.transparent?'checked':'')+'> 투명 기본 배경';tr.querySelector('input').onchange=function(e){snap();state.transparent=e.target.checked;save();scheduleRender()};sec.appendChild(tr);
  var pal=document.createElement('div');pal.className='gradient-palette-list';palettes.forEach(function(p){var b=document.createElement('button');b.type='button';b.className='palette-chip gradient-palette-chip';b.title=p.name;p.colors.forEach(function(c){var i=document.createElement('i');i.style.background=c;b.appendChild(i)});b.onclick=function(){snap();var visible=state.points.filter(function(q){return q.visible});visible.forEach(function(q,i){q.color=p.colors[i%p.colors.length];if(q.stops)q.stops.forEach(function(s,j){s.color=p.colors[j%p.colors.length]})});state.baseColor=p.colors[p.colors.length-1];save();syncUI();scheduleRender()};pal.appendChild(b)});sec.appendChild(pal);
  if(recentColors.length){var rec=document.createElement('div');rec.className='gradient-recent-colors';var rt=document.createElement('span');rt.textContent='최근 사용 색상';rec.appendChild(rt);recentColors.forEach(function(col){var rb=document.createElement('button');rb.type='button';rb.title=col;rb.style.background=col;rb.onclick=function(){var q=selected();if(q){snap();q.color=col;if(q.stops&&q.stops[0])q.stops[0].color=col}else{snap();state.baseColor=col}save();syncUI();scheduleRender()};rec.appendChild(rb)});sec.appendChild(rec)}

  var add=document.createElement('section');add.className='control-section';add.innerHTML='<div class="section-title-row"><h2>색상 포인트 추가</h2><span class="muted mini-copy">'+state.points.length+' / '+MAX_POINTS+'</span></div>';
  var ar=document.createElement('div');ar.className='gradient-add-grid';[['radial','원형'],['ellipse','타원'],['heart','하트'],['star','별'],['sparkle','반짝이'],['airbrush','에어브러시'],['linear','선형'],['wave','웨이브'],['add-path','자유 곡선']].forEach(function(v){var b=document.createElement('button');b.type='button';b.className='mini-btn';b.textContent=v[1];b.onclick=function(){tool=v[0];setToolButtons();toast('캔버스에서 추가할 위치를 클릭해 줘.')};ar.appendChild(b)});add.appendChild(ar);root.appendChild(add);

  var listSec=document.createElement('section');listSec.className='control-section';listSec.innerHTML='<div class="section-title-row"><h2>포인트 목록</h2><button id="gClean" class="mini-btn">'+(state.cleanPreview?'편집 마크 표시':'깨끗한 미리보기')+'</button></div>';
  listSec.querySelector('#gClean').onclick=function(){state.cleanPreview=!state.cleanPreview;save();syncUI();scheduleRender()};
  var list=document.createElement('div');list.className='gradient-point-list';state.points.slice().reverse().forEach(function(p){
    var row=document.createElement('div');row.className='gradient-point-card'+(p.id===state.selectedId?' active':'');
    var sw=document.createElement('button');sw.className='gradient-point-swatch';sw.style.background=p.color;sw.onclick=function(){state.selectedId=p.id;save();syncUI();drawOverlay()};
    var meta=document.createElement('button');meta.className='gradient-point-meta';meta.innerHTML='<strong>'+escapeHtml(p.name||typeLabel(p.type))+'</strong><small>'+typeLabel(p.type)+' · '+p.color+'</small>';meta.onclick=sw.onclick;
    var actions=document.createElement('div');actions.className='gradient-point-actions';
    [['◉',function(){snap();p.visible=!p.visible;save();syncUI();scheduleRender()}],['⧉',function(){duplicatePoint(p.id)}],['↑',function(){moveLayer(p.id,1)}],['↓',function(){moveLayer(p.id,-1)}],['×',function(){removePoint(p.id)}]].forEach(function(v){var b=document.createElement('button');b.type='button';b.textContent=v[0];b.onclick=v[1];actions.appendChild(b)});
    row.append(sw,meta,actions);list.appendChild(row)
  });listSec.appendChild(list);root.appendChild(listSec);

  var p=selected();if(p){
    var ed=document.createElement('section');ed.className='control-section gradient-selected-editor';ed.innerHTML='<div class="section-title-row"><h2>선택 포인트 세부 설정</h2><div class="preset-actions"><span class="pill">'+typeLabel(p.type)+'</span><button type="button" class="mini-btn g-reset-point">선택 초기화</button></div></div>';ed.querySelector('.g-reset-point').onclick=function(){snap();var d=point(p.type,p.color,p.x,p.y),keep={id:p.id,name:p.name,color:p.color,x:p.x,y:p.y,visible:p.visible,type:p.type,stops:p.stops?clone(p.stops):null,path:p.path?clone(p.path):null,closed:p.closed};Object.assign(p,d,keep);if(!keep.stops)delete p.stops;if(!keep.path)delete p.path;save();syncUI();scheduleRender();toast('선택한 포인트의 세부 설정을 초기화했어.')};
    var name=document.createElement('input');name.type='text';name.value=p.name||typeLabel(p.type);name.onchange=function(){snap();p.name=name.value||typeLabel(p.type);save();syncUI();scheduleRender()};ed.appendChild(name);
    var type=document.createElement('select');[['radial','원형'],['ellipse','타원형'],['heart','하트'],['star','오각별'],['round-star','둥근 별'],['sparkle','사각 반짝이'],['airbrush','에어브러시'],['linear','선형'],['wave','웨이브'],['path','자유 곡선']].forEach(function(v){var o=document.createElement('option');o.value=v[0];o.textContent=v[1];if(p.type===v[0])o.selected=true;type.appendChild(o)});type.onchange=function(){snap();var old=p.type;p.type=type.value;if(type.value==='linear'&&!p.stops){p.x2=clamp(p.x+.5,-.35,1.35);p.y2=p.y;p.stops=[{id:uid(),pos:0,color:p.color,opacity:100},{id:uid(),pos:100,color:'#FFFFFF',opacity:100}]}if((type.value==='wave'||type.value==='path')&&!p.path)p.path=[{x:p.x-.3,y:p.y},{x:p.x-.1,y:p.y-.2},{x:p.x+.1,y:p.y+.2},{x:p.x+.3,y:p.y}];save();syncUI();scheduleRender()};ed.appendChild(type);
    ed.appendChild(colorRow('색상',p.color,function(v){p.color=v;if(p.stops&&p.stops[0])p.stops[0].color=v;save();scheduleRender()}));
    ed.appendChild(slider('불투명도','opacity',p.opacity,0,100,1,'%',function(v){p.opacity=v;save();scheduleRender()}));
    ed.appendChild(slider('색상 강도','strength',p.strength,0,100,1,'%',function(v){p.strength=v;save();scheduleRender()}));
    if(p.type!=='linear'){
      if(p.type==='path'||p.type==='wave'){
        p.pathScaleX=p.pathScaleX||100;p.pathScaleY=p.pathScaleY||100;p.strokeWidth=p.strokeWidth||12;
        ed.appendChild(slider('경로 가로 크기','pathScaleX',p.pathScaleX,20,300,1,'%',function(v){var old=p.pathScaleX||100,f=v/old;p.path=(p.path||[]).map(function(q){return {x:p.x+(q.x-p.x)*f,y:q.y}});p.pathScaleX=v;save();scheduleRender()}));
        ed.appendChild(slider('경로 세로 크기','pathScaleY',p.pathScaleY,20,300,1,'%',function(v){var old=p.pathScaleY||100,f=v/old;p.path=(p.path||[]).map(function(q){return {x:q.x,y:p.y+(q.y-p.y)*f}});p.pathScaleY=v;save();scheduleRender()}));
        ed.appendChild(slider('경로 두께','strokeWidth',p.strokeWidth,1,60,1,'%',function(v){p.strokeWidth=v;save();scheduleRender()}));
        ed.appendChild(slider('확산 범위','spread',p.spread,0,160,1,'%',function(v){p.spread=v;save();scheduleRender()}));
        ed.appendChild(slider('경계 부드러움','softness',p.softness,0,100,1,'%',function(v){p.softness=v;save();scheduleRender()}));
        ed.appendChild(slider('경로 회전','rotation',p.rotation,0,360,1,'°',function(v){var d=(v-p.rotation)*Math.PI/180,cs=Math.cos(d),sn=Math.sin(d);p.path=(p.path||[]).map(function(q){var x=q.x-p.x,y=q.y-p.y;return {x:p.x+x*cs-y*sn,y:p.y+x*sn+y*cs}});p.rotation=v;save();scheduleRender()}));
        var closed=document.createElement('label');closed.className='switch-row';closed.innerHTML='<input type="checkbox" '+(p.closed?'checked':'')+'> 경로 닫기';closed.querySelector('input').onchange=function(e){snap();p.closed=e.target.checked;save();scheduleRender()};ed.appendChild(closed)
      }else{
        var ratioYX=p.sizeX?p.sizeY/p.sizeX:1,ratioXY=p.sizeY?p.sizeX/p.sizeY:1;
        ed.appendChild(slider('가로 크기','sizeX',p.sizeX,2,160,1,'%',function(v){p.sizeX=v;if(p.lockedRatio)p.sizeY=clamp(v*ratioYX,2,160);save();scheduleRender()}));
        ed.appendChild(slider('세로 크기','sizeY',p.sizeY,2,160,1,'%',function(v){p.sizeY=v;if(p.lockedRatio)p.sizeX=clamp(v*ratioXY,2,160);save();scheduleRender()}));
        ed.appendChild(slider('확산 범위','spread',p.spread,0,160,1,'%',function(v){p.spread=v;save();scheduleRender()}));
        ed.appendChild(slider('경계 부드러움','softness',p.softness,0,100,1,'%',function(v){p.softness=v;save();scheduleRender()}));
        ed.appendChild(slider('색상 집중도','concentration',p.concentration,0,100,1,'%',function(v){p.concentration=v;save();scheduleRender()}));
        if(p.type!=='radial'&&p.type!=='airbrush')ed.appendChild(slider('회전','rotation',p.rotation,0,360,1,'°',function(v){p.rotation=v;save();scheduleRender()}));
        var lock=document.createElement('label');lock.className='switch-row';lock.innerHTML='<input type="checkbox" '+(p.lockedRatio?'checked':'')+'> 가로세로 비율 잠금';lock.querySelector('input').onchange=function(e){p.lockedRatio=e.target.checked;save()};ed.appendChild(lock)
      }
    }
    if(p.type==='linear'){
      var csz=window.PatternStudioBridge?window.PatternStudioBridge.getCanvasSize():{w:2000,h:2000},dx=(p.x2-p.x)*csz.w,dy=(p.y2-p.y)*csz.h,angle=((Math.atan2(dy,dx)*180/Math.PI)%360+360)%360,len=Math.hypot(dx,dy),lenPct=len/Math.max(1,Math.min(csz.w,csz.h))*100;
      ed.appendChild(slider('선형 각도','linearAngle',angle,0,360,1,'°',function(v){var l=Math.hypot((p.x2-p.x)*csz.w,(p.y2-p.y)*csz.h),a=v*Math.PI/180;p.x2=clamp(p.x+Math.cos(a)*l/csz.w,-.35,1.35);p.y2=clamp(p.y+Math.sin(a)*l/csz.h,-.35,1.35);save();scheduleRender()}));
      ed.appendChild(slider('선형 길이','linearLength',lenPct,5,220,1,'%',function(v){var a=Math.atan2((p.y2-p.y)*csz.h,(p.x2-p.x)*csz.w),l=v/100*Math.min(csz.w,csz.h);p.x2=clamp(p.x+Math.cos(a)*l/csz.w,-.35,1.35);p.y2=clamp(p.y+Math.sin(a)*l/csz.h,-.35,1.35);save();scheduleRender()}))
    }
    var blend=document.createElement('label');blend.textContent='색상 혼합 방식';var bs=document.createElement('select');[['normal','자연스러운 혼합'],['screen','밝게 혼합'],['soft-light','소프트 라이트'],['multiply','곱하기']].forEach(function(v){var o=document.createElement('option');o.value=v[0];o.textContent=v[1];if(p.blend===v[0])o.selected=true;bs.appendChild(o)});bs.onchange=function(){snap();p.blend=bs.value;save();scheduleRender()};blend.appendChild(bs);ed.appendChild(blend);
    if(['heart','star','round-star','radial','ellipse'].indexOf(p.type)>=0){var dir=document.createElement('label');dir.textContent='확산 방향';var ds=document.createElement('select');[['inside-out','중심에서 바깥으로'],['outside-in','바깥에서 중심으로'],['inside','형태 내부 집중'],['outline','형태 외곽 중심'],['both','안팎으로 확산']].forEach(function(v){var o=document.createElement('option');o.value=v[0];o.textContent=v[1];if(p.direction===v[0])o.selected=true;ds.appendChild(o)});ds.onchange=function(){snap();p.direction=ds.value;save();scheduleRender()};dir.appendChild(ds);ed.appendChild(dir)}
    var coords=document.createElement('details');coords.className='gradient-advanced';coords.innerHTML='<summary>정밀 좌표 · 고급 설정</summary><div class="gradient-coord-grid"><label>X<input type="number" step="0.01" min="-0.35" max="1.35" value="'+p.x.toFixed(3)+'"></label><label>Y<input type="number" step="0.01" min="-0.35" max="1.35" value="'+p.y.toFixed(3)+'"></label></div>';var ins=coords.querySelectorAll('input');ins[0].onchange=function(){snap();p.x=clamp(num(ins[0].value,p.x),-.35,1.35);save();scheduleRender()};ins[1].onchange=function(){snap();p.y=clamp(num(ins[1].value,p.y),-.35,1.35);save();scheduleRender()};ed.appendChild(coords);
    if(p.type==='linear')renderLinearStops(ed,p);
    root.appendChild(ed)
  }

  var canvasSec=document.createElement('section');canvasSec.className='control-section';var sz=window.PatternStudioBridge?window.PatternStudioBridge.getCanvasSize():{w:2000,h:2000};canvasSec.innerHTML='<div class="section-title-row"><div><h2>캔버스 & 출력</h2><p class="micro-copy">기존 사이트의 캔버스 크기를 그대로 사용해.</p></div></div><div class="export-grid"><label>가로(px)<input id="gWidth" type="number" min="16" max="8000" value="'+sz.w+'"></label><label>세로(px)<input id="gHeight" type="number" min="16" max="8000" value="'+sz.h+'"></label></div><button id="gExport" class="primary wide">그라데이션 PNG 저장</button><button id="gSavePreset" class="secondary wide">현재 설정 프리셋 저장</button><div class="preset-actions gradient-json-actions"><button id="gExportJson" class="mini-btn">설정 JSON 내보내기</button><button id="gImportJson" class="mini-btn">설정 JSON 불러오기</button><input id="gImportFile" type="file" accept="application/json" hidden></div>';
  var quick=document.createElement('div');quick.className='gradient-size-presets';[[2000,2000,'프사'],[2320,338,'상단'],[80,209,'플로팅'],[720,150,'하단1'],[720,450,'하단3'],[1440,450,'하단6'],[1600,2400,'체키'],[1800,2400,'네컷'],[1920,1080,'썸네일']].forEach(function(v){var b=document.createElement('button');b.type='button';b.className='mini-btn';b.textContent=v[2]+' '+v[0]+'×'+v[1];b.onclick=function(){if(window.PatternStudioBridge)window.PatternStudioBridge.setCanvasSize(v[0],v[1]);syncUI();setTimeout(syncOverlay,0)};quick.appendChild(b)});canvasSec.insertBefore(quick,canvasSec.querySelector('#gExport'));var wi=canvasSec.querySelector('#gWidth'),hi=canvasSec.querySelector('#gHeight');function size(){if(window.PatternStudioBridge)window.PatternStudioBridge.setCanvasSize(num(wi.value,sz.w),num(hi.value,sz.h));setTimeout(syncOverlay,0)}wi.onchange=size;hi.onchange=size;canvasSec.querySelector('#gExport').onclick=exportPNG;canvasSec.querySelector('#gSavePreset').onclick=savePreset;canvasSec.querySelector('#gExportJson').onclick=exportJSON;canvasSec.querySelector('#gImportJson').onclick=function(){canvasSec.querySelector('#gImportFile').click()};canvasSec.querySelector('#gImportFile').onchange=importJSON;root.appendChild(canvasSec);

  if(savedPresets.length){var sp=document.createElement('section');sp.className='control-section';sp.innerHTML='<h2>저장된 그라데이션 프리셋</h2>';savedPresets.forEach(function(v){var row=document.createElement('div');row.className='preset-card';row.innerHTML='<div><strong>'+escapeHtml(v.name)+'</strong><small>'+v.state.points.length+'개 포인트</small></div>';var a=document.createElement('div');a.className='preset-actions';var load=document.createElement('button');load.textContent='불러오기';load.onclick=function(){snap();state=normalizeState(clone(v.state));save();syncUI();scheduleRender()};var upd=document.createElement('button');upd.textContent='현재값';upd.onclick=function(){v.state=clone(state);save();syncUI();toast('현재 설정으로 프리셋을 업데이트했어.')};var dup=document.createElement('button');dup.textContent='복제';dup.onclick=function(){savedPresets.push({id:uid(),name:v.name+' 복사',state:clone(v.state)});save();syncUI()};var ren=document.createElement('button');ren.textContent='이름';ren.onclick=function(){var n=prompt('새 프리셋 이름',v.name);if(n){v.name=n;save();syncUI()}};var del=document.createElement('button');del.textContent='삭제';del.onclick=function(){savedPresets=savedPresets.filter(function(x){return x.id!==v.id});save();syncUI()};a.append(load,upd,dup,ren,del);row.appendChild(a);sp.appendChild(row)});root.appendChild(sp)}
}
function renderLinearStops(ed,p){
  var box=document.createElement('div');box.className='gradient-linear-stops';box.innerHTML='<div class="section-title-row"><h3>선형 색상 스톱</h3><div class="preset-actions"><button class="mini-btn g-stop-add">색상 추가</button><button class="mini-btn g-stop-reverse">순서 반전</button></div></div>';
  box.querySelector('.g-stop-add').onclick=function(){if(p.stops.length>=8)return;snap();p.stops.push({id:uid(),pos:50,color:'#CCB8F2',opacity:100});p.stops.sort(function(a,b){return a.pos-b.pos});save();syncUI();scheduleRender()};box.querySelector('.g-stop-reverse').onclick=function(){snap();p.stops=p.stops.map(function(s){var q=clone(s);q.pos=100-q.pos;return q}).sort(function(a,b){return a.pos-b.pos});save();syncUI();scheduleRender()};
  p.stops.forEach(function(s){
    var row=document.createElement('div');row.className='gradient-stop-edit';row.appendChild(colorRow('색상',s.color,function(v){s.color=v;save();scheduleRender()}));
    row.appendChild(slider('위치','pos',s.pos,0,100,1,'%',function(v){s.pos=v;p.stops.sort(function(a,b){return a.pos-b.pos});save();scheduleRender()}));row.appendChild(slider('스톱 불투명도','stopOpacity',s.opacity,0,100,1,'%',function(v){s.opacity=v;save();scheduleRender()}));
    var del=document.createElement('button');del.type='button';del.className='mini-btn';del.textContent='삭제';del.disabled=p.stops.length<=2;del.onclick=function(){snap();p.stops=p.stops.filter(function(x){return x.id!==s.id});save();syncUI();scheduleRender()};row.appendChild(del);box.appendChild(row)
  });ed.appendChild(box)
}
function savePreset(){var name=prompt('프리셋 이름을 입력해 줘.','내 그라데이션');if(!name)return;savedPresets.push({id:uid(),name:name,state:clone(state)});save();syncUI();toast('그라데이션 프리셋을 저장했어.')}
function exportJSON(){
  var blob=new Blob([JSON.stringify({schema:1,kind:'cute-pattern-gradient',state:state},null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='cute-gradient-settings.json';a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},1000)
}
function importJSON(e){
  var f=e.target.files&&e.target.files[0];if(!f)return;var r=new FileReader();r.onload=function(){try{var j=JSON.parse(r.result);if(!j||!j.state)throw 0;snap();state=normalizeState(j.state);save();syncUI();scheduleRender();toast('그라데이션 설정을 불러왔어.')}catch(err){toast('올바른 그라데이션 설정 JSON이 아니야.')}};r.readAsText(f);e.target.value=''
}
async function exportPNG(){
  if(mode!=='gradient')return;
  var sz=window.PatternStudioBridge?window.PatternStudioBridge.getCanvasSize():{w:2000,h:2000},out=document.createElement('canvas');out.width=sz.w;out.height=sz.h;renderTo(out,sz.w,sz.h,true);
  var blob=await new Promise(function(res){out.toBlob(res,'image/png')});if(!blob){toast('PNG 생성에 실패했어.');return}
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='cute-gradient-'+sz.w+'x'+sz.h+'.png';a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},1400);toast(sz.w+'×'+sz.h+' 그라데이션 PNG를 저장했어.')
}
function escapeHtml(v){return String(v||'').replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]})}
function setToolButtons(){document.querySelectorAll('[data-gradient-tool]').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-gradient-tool')===tool)})}
function resetAll(){if(!confirm('그라데이션 작업을 초기화할까?'))return;snap();state=initialState();state.selectedId=state.points[0].id;save();syncUI();scheduleRender()}
function onKey(e){
  if(mode!=='gradient')return;var tag=(e.target&&e.target.tagName||'').toLowerCase();if(tag==='input'||tag==='textarea'||tag==='select')return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo();else undo();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();return}
  var p=selected();if(!p)return;
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();removePoint(p.id);return}
  if(e.key==='Escape'){state.selectedId=null;save();syncUI();drawOverlay();return}
  var step=e.shiftKey ? .01 : .002;if(e.key==='ArrowLeft'){snap();p.x-=step}else if(e.key==='ArrowRight'){snap();p.x+=step}else if(e.key==='ArrowUp'){snap();p.y-=step}else if(e.key==='ArrowDown'){snap();p.y+=step}else return;
  p.x=clamp(p.x,-.35,1.35);p.y=clamp(p.y,-.35,1.35);save();scheduleRender()
}
function initToolbar(){
  document.querySelectorAll('[data-studio-mode]').forEach(function(b){b.onclick=function(){setMode(b.getAttribute('data-studio-mode'))}});
  document.querySelectorAll('[data-gradient-tool]').forEach(function(b){b.onclick=function(){tool=b.getAttribute('data-gradient-tool');setToolButtons()}});
  var g=document.getElementById('gradientToggleGuides');if(g)g.onclick=function(){showGuides=!showGuides;g.classList.toggle('active',showGuides);drawOverlay()};
  var f=document.getElementById('gradientFit');if(f)f.onclick=function(){if(window.PatternStudioBridge)window.PatternStudioBridge.setZoom(1)};var fs=document.getElementById('gradientFullscreen');if(fs)fs.onclick=function(){if(!document.fullscreenElement){stage.requestFullscreen&&stage.requestFullscreen()}else{document.exitFullscreen&&document.exitFullscreen()}};document.addEventListener('fullscreenchange',function(){setTimeout(syncOverlay,40)});
}
function runtimeSelfCheck(){
  var backup=state;
  try{
    var test=initialState();test.points=[];
    var types=['radial','ellipse','heart','star','round-star','sparkle','airbrush','linear','wave','path'];
    for(var i=0;i<20;i++){var t=types[i%types.length],p=point(t,palettes[i%palettes.length].colors[0],(i%5)/4,Math.floor(i/5)/3);if(t==='path')p.path=[{x:.1,y:.2},{x:.3,y:.7},{x:.7,y:.3},{x:.9,y:.8}];test.points.push(p)}
    test.selectedId=test.points[0].id;state=normalizeState(test);
    var cv=document.createElement('canvas');cv.width=360;cv.height=220;renderTo(cv,360,220,true);
    var d=cv.getContext('2d').getImageData(180,110,1,1).data;
    if(cv.width!==360||cv.height!==220||state.points.length!==20||d.length!==4)throw new Error('gradient runtime check failed');
    console.info('[GradientStudio] runtime self-check passed: 20 points / shapes / canvas render')
  }catch(err){console.error('[GradientStudio] runtime self-check failed',err)}
  finally{state=backup}
}
function init(){
  load();canvas=document.getElementById('previewCanvas');overlay=document.getElementById('gradientOverlayCanvas');stage=document.getElementById('canvasStage');if(!canvas||!overlay||!stage)return;ctx=canvas.getContext('2d');octx=overlay.getContext('2d');runtimeSelfCheck();
  overlay.addEventListener('pointerdown',onPointerDown);overlay.addEventListener('pointermove',onPointerMove);overlay.addEventListener('pointerup',onPointerUp);overlay.addEventListener('pointercancel',onPointerUp);overlay.addEventListener('dblclick',onDoubleClick);document.addEventListener('keydown',onKey);
  initToolbar();if(window.ResizeObserver)new ResizeObserver(function(){if(mode==='gradient')syncOverlay()}).observe(canvas);
  setMode(mode)
}
window.GradientStudio={init:init,isActive:isActive,applyReferenceColor:applyReferenceColor,setMode:setMode,renderPreview:renderPreview,syncOverlay:syncOverlay,exportPNG:exportPNG,randomize:randomize,resetAll:resetAll,undo:undo,redo:redo};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();