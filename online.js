/* Tamagochi do fim: modo online (login, amigos, chat e lutas por turnos).
   Sem Firebase configurado, roda em "modo teste local", que so funciona entre abas do mesmo navegador. */
(function(){
'use strict';

/* ================= motor de luta (nao depende da tela) ================= */
var STAT_NAMES=[['vida','Vida'],['vel','Velocidade'],['dano','Dano'],['res','Resistência'],['esq','Esquiva']];
var STATS={
  dante:  {vida:5,vel:4,dano:9,res:4,esq:5},
  kaito:  {vida:4,vel:9,dano:5,res:4,esq:5},
  rodrigo:{vida:9,vel:4,dano:5,res:5,esq:4},
  waleria:{vida:5,vel:4,dano:5,res:9,esq:4},
  dudu:   {vida:4,vel:5,dano:4,res:5,esq:9}
};
var MAX_TURNS=20, ACTS={atk:1,def:1,foc:1};
/* numeros do combate, ajustados com simulacao */
var K={hpBase:72,hpVida:6.5,dmgBase:10.5,dmgDano:1.4,crit:0.06,critMul:1.8,dodge:0.047,dodgeCap:0.45,res:0.042,resCap:0.5,focMul:1.6,defMul:0.5};
function rngMaker(seed){
  var a=seed>>>0;
  return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
}
function hpMax(s){return Math.round(K.hpBase+s.vida*K.hpVida)}
/* chance extra de golpe critico que cresce com o Dano: 4 = 1%, 5 = 2%, 9 = 3% (valores no meio sao interpolados) */
var DANO_CRIT=[[4,0.01],[5,0.02],[9,0.03]];
function danoCrit(d){
  var P=DANO_CRIT;
  if(d<=P[0][0])return P[0][1];
  for(var i=1;i<P.length;i++){
    if(d<=P[i][0]){var a=P[i-1],b=P[i];return a[1]+(b[1]-a[1])*(d-a[0])/(b[0]-a[0])}
  }
  return P[P.length-1][1];
}
function newFight(sa,sb){
  return {A:{hp:hpMax(sa),max:hpMax(sa),foc:false,s:sa},B:{hp:hpMax(sb),max:hpMax(sb),foc:false,s:sb},turn:0,over:false,winner:null,log:[]};
}
function playTurn(f,aAct,bAct,seed){
  f.turn++;
  var rng=rngMaker((seed^Math.imul(f.turn,2654435761))>>>0);
  var acts={A:ACTS[aAct]?aAct:'def',B:ACTS[bAct]?bAct:'def'}, ev=[];
  var aFirst=f.A.s.vel!==f.B.s.vel?f.A.s.vel>f.B.s.vel:rng()<0.5;
  (aFirst?['A','B']:['B','A']).forEach(function(k){
    if(f.over)return;
    var o=k==='A'?'B':'A', me=f[k], foe=f[o], act=acts[k];
    if(act==='def'){ev.push({k:k,t:'def'});return}
    if(act==='foc'){me.foc=true;ev.push({k:k,t:'foc'});return}
    var r1=rng(), r2=rng(), r3=rng();
    if(r1<Math.min(K.dodgeCap,foe.s.esq*K.dodge)){me.foc=false;ev.push({k:k,t:'miss'});return}
    var dmg=(K.dmgBase+me.s.dano*K.dmgDano)*(0.85+r3*0.3), crit=r2<me.s.vel*K.crit+danoCrit(me.s.dano);
    if(crit)dmg*=K.critMul;
    if(me.foc){dmg*=K.focMul;me.foc=false}
    dmg*=1-Math.min(K.resCap,foe.s.res*K.res);
    if(acts[o]==='def')dmg*=K.defMul;
    dmg=Math.max(1,Math.round(dmg));
    foe.hp=Math.max(0,foe.hp-dmg);
    ev.push({k:k,t:crit?'crit':'atk',d:dmg});
    if(foe.hp<=0){f.over=true;f.winner=k;ev.push({k:o,t:'ko'})}
  });
  if(!f.over&&f.turn>=MAX_TURNS){
    var ra=f.A.hp/f.A.max, rb=f.B.hp/f.B.max;
    f.over=true; f.winner=ra===rb?(rng()<0.5?'A':'B'):(ra>rb?'A':'B'); f.timeout=true;
    ev.push({k:f.winner,t:'time'});
  }
  f.log.push({n:f.turn,ev:ev});
}
function replay(m){
  var f=newFight(m.sa,m.sb), t=1;
  while(!f.over){
    var mv=m.moves&&m.moves[t];
    if(!mv||!mv.a||!mv.b)break;
    playTurn(f,mv.a,mv.b,m.seed); t++;
  }
  if(!f.over&&m.forfeit){f.over=true;f.winner=m.forfeit==='a'?'B':'A';f.forfeited=true}
  return f;
}
window.TDFFight={danoCrit:danoCrit,K:K,STATS:STATS,STAT_NAMES:STAT_NAMES,newFight:newFight,playTurn:playTurn,replay:replay,hpMax:hpMax,MAX_TURNS:MAX_TURNS};

if(!window.TDF)return;   /* sem o jogo por perto (testes do motor), para aqui */

/* ================= configuracao ================= */
var TDF=window.TDF, CFG=window.TDF_FIREBASE_CONFIG||{};
var LIVE=!!(CFG.apiKey&&String(CFG.apiKey).indexOf('COLE')!==0);
var FB_VER='10.12.2';
var ALPH='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var ERR={
  'auth/email-already-in-use':'Este e-mail já tem conta.',
  'auth/invalid-email':'E-mail inválido.',
  'auth/weak-password':'A senha precisa de pelo menos 6 caracteres.',
  'auth/invalid-credential':'E-mail ou senha incorretos.',
  'auth/wrong-password':'E-mail ou senha incorretos.',
  'auth/user-not-found':'E-mail ou senha incorretos.',
  'auth/too-many-requests':'Muitas tentativas. Espere um pouco.',
  'auth/network-request-failed':'Sem conexão com a internet.',
  'permission-denied':'Sem permissão. Confira se as regras do Firestore foram publicadas.',
  'unavailable':'Sem conexão com o servidor.'
};
function errMsg(e){return ERR[e&&e.code]||(e&&e.message&&!e.code?e.message:'Algo deu errado'+(e&&e.code?' ('+e.code+')':'')+'.')}
function $(id){return document.getElementById(id)}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function clear(n){while(n.firstChild)n.removeChild(n.firstChild)}
function petName(id){for(var i=0;i<TDF.PETS.length;i++)if(TDF.PETS[i].id===id)return TDF.PETS[i].name;return '?'}
function petEpi(id){for(var i=0;i<TDF.PETS.length;i++)if(TDF.PETS[i].id===id)return TDF.PETS[i].epi;return ''}

/* ================= camada de dados: modo teste local ================= */
function mockBackend(){
  var DBK='tdf-mock-db', UK='tdf-mock-users', subs=[], authSubs=[];
  function rd(k){try{return JSON.parse(localStorage.getItem(k)||'{}')}catch(e){return {}}}
  function wr(k,v){localStorage.setItem(k,JSON.stringify(v))}
  function fire(){subs.slice().forEach(function(f){f()})}
  function clone(x){return x==null?x:JSON.parse(JSON.stringify(x))}
  function setDeep(o,path,val){var p=path.split('.');for(var i=0;i<p.length-1;i++){if(typeof o[p[i]]!=='object'||o[p[i]]===null)o[p[i]]={};o=o[p[i]]}o[p[p.length-1]]=val}
  window.addEventListener('storage',function(e){if(e.key===DBK||e.key===UK)fire()});
  function sub(run){subs.push(run);setTimeout(run,0);return function(){subs=subs.filter(function(s){return s!==run})}}
  var store={
    get:function(p){return Promise.resolve(clone(rd(DBK)[p]||null))},
    set:function(p,d){var db=rd(DBK);db[p]=clone(d);wr(DBK,db);fire();return Promise.resolve()},
    update:function(p,f){var db=rd(DBK);if(!db[p])return Promise.reject({code:'not-found'});Object.keys(f).forEach(function(k){setDeep(db[p],k,f[k])});wr(DBK,db);fire();return Promise.resolve()},
    add:function(c,d){var id='m'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);return store.set(c+'/'+id,d).then(function(){return id})},
    watchDoc:function(p,cb){var last;return sub(function(){var v=JSON.stringify(rd(DBK)[p]||null);if(v!==last){last=v;cb(JSON.parse(v))}})},
    watchCol:function(c,o,cb){
      var last;
      return sub(function(){
        var db=rd(DBK), out=[];
        Object.keys(db).forEach(function(k){if(k.indexOf(c+'/')===0&&k.indexOf('/',c.length+1)<0){var d=clone(db[k]);d.id=k.slice(c.length+1);out.push(d)}});
        (o.where||[]).forEach(function(w){out=out.filter(function(d){return d[w[0]]===w[2]})});
        if(o.orderBy)out.sort(function(a,b){return (a[o.orderBy]||0)-(b[o.orderBy]||0)});
        if(o.last)out=out.slice(-o.last);
        var v=JSON.stringify(out);if(v!==last){last=v;cb(JSON.parse(v))}
      });
    }
  };
  function cur(){var u=sessionStorage.getItem('tdf-mock-uid');return u?{uid:u}:null}
  function notify(){var u=cur();authSubs.forEach(function(f){f(u)})}
  var auth={
    onChange:function(cb){authSubs.push(cb);setTimeout(function(){cb(cur())},0)},
    signUp:function(email,pw){
      var us=rd(UK);email=String(email).toLowerCase();
      if(!/^\S+@\S+\.\S+$/.test(email))return Promise.reject({code:'auth/invalid-email'});
      if(pw.length<6)return Promise.reject({code:'auth/weak-password'});
      if(us[email])return Promise.reject({code:'auth/email-already-in-use'});
      var uid='u'+Math.random().toString(36).slice(2,10)+Date.now().toString(36);
      us[email]={uid:uid,pw:pw};wr(UK,us);sessionStorage.setItem('tdf-mock-uid',uid);notify();return Promise.resolve({uid:uid});
    },
    signIn:function(email,pw){
      var us=rd(UK),u=us[String(email).toLowerCase()];
      if(!u||u.pw!==pw)return Promise.reject({code:'auth/invalid-credential'});
      sessionStorage.setItem('tdf-mock-uid',u.uid);notify();return Promise.resolve({uid:u.uid});
    },
    signOut:function(){sessionStorage.removeItem('tdf-mock-uid');notify();return Promise.resolve()}
  };
  return {store:store,auth:auth,mock:true};
}

/* ================= camada de dados: Firebase ================= */
function loadScript(src){
  return new Promise(function(ok,fail){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){fail({code:'auth/network-request-failed'})};document.head.appendChild(s)});
}
function fbBackend(){
  var base='https://www.gstatic.com/firebasejs/'+FB_VER+'/firebase-';
  return loadScript(base+'app-compat.js').then(function(){return Promise.all([loadScript(base+'auth-compat.js'),loadScript(base+'firestore-compat.js')])}).then(function(){
    firebase.initializeApp(CFG);
    var db=firebase.firestore(), fa=firebase.auth();
    function fail(e){console.warn('firestore',e&&e.code,e&&e.message)}
    var store={
      get:function(p){return db.doc(p).get().then(function(s){return s.exists?s.data():null})},
      set:function(p,d){return db.doc(p).set(d)},
      update:function(p,f){return db.doc(p).update(f)},
      add:function(c,d){return db.collection(c).add(d).then(function(r){return r.id})},
      watchDoc:function(p,cb){return db.doc(p).onSnapshot(function(s){cb(s.exists?s.data():null)},fail)},
      watchCol:function(c,o,cb){
        var q=db.collection(c);
        (o.where||[]).forEach(function(w){q=q.where(w[0],w[1],w[2])});
        if(o.orderBy)q=q.orderBy(o.orderBy);
        if(o.last)q=q.limitToLast(o.last);
        return q.onSnapshot(function(s){cb(s.docs.map(function(d){var x=d.data();x.id=d.id;return x}))},fail);
      }
    };
    var auth={
      onChange:function(cb){fa.onAuthStateChanged(function(u){cb(u?{uid:u.uid}:null)})},
      signUp:function(e,p){return fa.createUserWithEmailAndPassword(e,p).then(function(r){return {uid:r.user.uid}})},
      signIn:function(e,p){return fa.signInWithEmailAndPassword(e,p).then(function(r){return {uid:r.user.uid}})},
      signOut:function(){return fa.signOut()}
    };
    return {store:store,auth:auth,mock:false};
  });
}

/* ================= estado do modo online ================= */
var B=null, me=null, prof=null, pendingName=null, unsubs=[], chatUnsub=null, root, body, who, btnOut;
var D={friends:[],fp:{},reqIn:[],reqOut:[],mA:[],mB:[],chan:'global',msgs:[],open:null,tab:'friends'};
var acceptedSeen={}, ui={};

function css(){
  var s=el('style');
  s.textContent=[
  '.under{gap:8px;flex-wrap:wrap}',
  '#online{display:flex;flex-direction:column;gap:14px}',
  '#online .tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
  '#online .btn.on{background:var(--accent);border-color:var(--accent);color:var(--accent-fg)}',
  '#online .btn.sm{padding:9px 10px;font-size:11px}',
  '.ol-in{width:100%;min-width:0;padding:11px 12px;border-radius:10px;border:1px solid var(--btn-edge);background:var(--track);color:var(--shell-fg);font:inherit;font-size:15px}',
  '.ol-in:focus-visible{outline:3px solid var(--accent);outline-offset:1px}',
  '.ol-lbl{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--shell-muted)}',
  '.ol-row{display:flex;gap:8px;align-items:center}',
  '.ol-row .grow{flex:1;min-width:0}',
  '.ol-pane{display:flex;flex-direction:column;gap:12px}',
  '.ol-h{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--shell-muted);margin:0}',
  '.ol-list{display:flex;flex-direction:column;gap:8px}',
  '.ol-item{display:flex;gap:8px;align-items:center;justify-content:space-between;background:var(--track);border-radius:12px;padding:8px 10px;min-width:0}',
  '.ol-item .nm{min-width:0;overflow-wrap:anywhere;font-weight:700;font-size:14px}',
  '.ol-item small{display:block;color:var(--shell-muted);font-weight:500;font-size:12px}',
  '.ol-item .acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}',
  '.ol-msgs{height:250px;overflow-y:auto;background:var(--track);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px}',
  '.ol-msg{max-width:85%;font-size:14px;overflow-wrap:anywhere;align-self:flex-start}',
  '.ol-msg b{display:block;font-size:11px;color:var(--shell-muted)}',
  '.ol-msg.me{align-self:flex-end;text-align:right}',
  '.ol-note{font-size:13px;color:var(--shell-muted);margin:0}',
  '.ol-err{font-size:13px;color:var(--bad);margin:0}',
  '.ol-ok{font-size:13px;color:var(--good);margin:0}',
  '.ol-code{font-family:var(--font-pixel);font-size:14px;letter-spacing:.12em;color:var(--accent)}',
  '.stat{display:grid;grid-template-columns:96px minmax(0,1fr) 20px;gap:8px;align-items:center;font-size:12px}',
  '.stat .bar{height:8px;border-radius:4px;background:var(--track);overflow:hidden}',
  '.stat .bar i{display:block;height:100%;background:var(--accent)}',
  '.fighters{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}',
  '.fighters canvas{display:block;width:100%;aspect-ratio:4/3;image-rendering:pixelated;border-radius:8px}',
  '.fighters .r canvas{transform:scaleX(-1)}',
  '.fighters .fn{font-weight:700;font-size:13px;margin:6px 0 4px;overflow-wrap:anywhere}',
  '.hpbar{height:10px;border-radius:5px;background:var(--track);overflow:hidden}',
  '.hpbar i{display:block;height:100%;background:var(--good);transition:width .4s}',
  '.hpbar i.low{background:var(--bad)}',
  '.hpt{font-size:11px;color:var(--shell-muted);margin-top:3px}',
  '.ol-status{font-weight:700;font-size:14px;text-align:center}',
  '.acts3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
  '.ol-log{font-size:13px;display:flex;flex-direction:column;gap:3px;max-height:160px;overflow:auto;color:var(--shell-fg)}',
  '.ol-log span{color:var(--shell-muted)}'
  ].join('\n');
  document.head.appendChild(s);
}

/* ================= tela: montagem ================= */
function mount(){
  css();
  root=el('section');root.id='online';root.hidden=true;
  var card=el('div','device');
  var bar=el('div','dbar');bar.appendChild(el('span','logo','ONLINE'));who=el('span','stage','');bar.appendChild(who);
  body=el('div','ol-pane');
  card.appendChild(bar);card.appendChild(body);
  var under=el('div','under');
  var back=el('button','ghost','Voltar ao pet');back.type='button';back.id='ol-back';
  btnOut=el('button','ghost','Sair da conta');btnOut.type='button';btnOut.id='ol-out';btnOut.hidden=true;
  under.appendChild(back);under.appendChild(btnOut);
  root.appendChild(card);root.appendChild(under);
  var wrap=document.querySelector('.wrap');wrap.insertBefore(root,document.querySelector('.foot'));
  back.addEventListener('click',closeOnline);
  btnOut.addEventListener('click',function(){B.auth.signOut()});
  var open=$('b-online');open.hidden=false;open.addEventListener('click',openOnline);
}
function openOnline(){
  $('play').hidden=true;root.hidden=false;
  clear(body);body.appendChild(el('p','ol-note','Conectando...'));
  ensureBackend().then(function(){
    if(!ui.authBound){ui.authBound=true;B.auth.onChange(onAuth)}
    else if(me)showHome();
    else showAuth();
  }).catch(function(e){clear(body);body.appendChild(el('p','ol-err',errMsg(e)+' O jogo continua funcionando sem o modo online.'))});
}
function closeOnline(){root.hidden=true;$('play').hidden=false}
function ensureBackend(){
  if(B)return Promise.resolve(B);
  return (LIVE?fbBackend():Promise.resolve(mockBackend())).then(function(b){B=b;return b});
}

/* ================= login ================= */
function field(label,type,id,ph){
  var l=el('label','ol-lbl',label);var i=el('input','ol-in');i.type=type;i.id=id;if(ph)i.placeholder=ph;
  if(type==='email')i.autocomplete='email';if(type==='password')i.autocomplete='current-password';
  l.appendChild(i);return l;
}
function showAuth(msg){
  wipeSession();clear(body);who.textContent='';btnOut.hidden=true;
  if(B.mock)body.appendChild(el('p','ol-note','Modo teste local: as contas e as lutas só existem neste navegador e funcionam entre abas. Para jogar online de verdade, configure o Firebase (veja o LEIA-ME).'));
  body.appendChild(el('p','ol-note','Entre ou crie uma conta para ter amigos, conversar e lutar.'));
  body.appendChild(field('E-mail','email','ol-email'));
  body.appendChild(field('Senha','password','ol-pass'));
  body.appendChild(field('Apelido (para criar conta)','text','ol-name','2 a 14 letras'));
  var r=el('div','ol-row');
  var bi=el('button','btn main grow','Entrar');bi.type='button';bi.id='ol-signin';
  var bc=el('button','btn grow','Criar conta');bc.type='button';bc.id='ol-signup';
  r.appendChild(bi);r.appendChild(bc);body.appendChild(r);
  var m=el('p','ol-err',msg||'');m.id='ol-msg';body.appendChild(m);
  function vals(){return {e:$('ol-email').value.trim(),p:$('ol-pass').value,n:cleanName($('ol-name').value)}}
  function busy(on){bi.disabled=bc.disabled=on}
  bi.addEventListener('click',function(){
    var v=vals();if(!v.e||!v.p){m.textContent='Digite e-mail e senha.';return}
    busy(true);m.textContent='';B.auth.signIn(v.e,v.p).catch(function(e){busy(false);m.textContent=errMsg(e)});
  });
  bc.addEventListener('click',function(){
    var v=vals();
    if(!v.e||!v.p){m.textContent='Digite e-mail e senha.';return}
    if(v.n.length<2){m.textContent='Escolha um apelido de 2 a 14 letras.';return}
    busy(true);m.textContent='';pendingName=v.n;
    B.auth.signUp(v.e,v.p).catch(function(e){busy(false);pendingName=null;m.textContent=errMsg(e)});
  });
}
function cleanName(s){return String(s||'').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,14)}

function onAuth(u){
  if(!u){me=null;prof=null;if(!root.hidden)showAuth();else wipeSession();return}
  me=u;
  ensureProfile(u.uid,pendingName).then(function(p){
    prof=p;pendingName=null;
    if(!root.hidden)showHome();
  }).catch(function(e){me=null;B.auth.signOut();showAuth(errMsg(e))});
}
function newCode(tries){
  var c='';for(var i=0;i<6;i++)c+=ALPH.charAt(Math.floor(Math.random()*ALPH.length));
  return B.store.get('codes/'+c).then(function(x){if(!x)return c;if(tries<=0)throw {message:'Não consegui gerar um código de amigo.'};return newCode(tries-1)});
}
function ensureProfile(uid,name){
  return B.store.get('users/'+uid).then(function(p){
    if(p)return p;
    name=cleanName(name)||('Jogador'+Math.floor(Math.random()*900+100));
    return newCode(6).then(function(code){
      var pet=TDF.pet()||{};
      var np={name:name,code:code,petId:pet.id||'dante',stage:pet.stage||0};
      return B.store.set('users/'+uid,np).then(function(){return B.store.set('codes/'+code,{uid:uid,name:name})}).then(function(){return np});
    });
  });
}
function wipeSession(){
  unsubs.forEach(function(u){try{u()}catch(e){}});unsubs=[];
  if(chatUnsub){try{chatUnsub()}catch(e){}chatUnsub=null}
  D={friends:[],fp:{},reqIn:[],reqOut:[],mA:[],mB:[],chan:'global',msgs:[],open:null,tab:'friends'};
  acceptedSeen={};ui={authBound:ui.authBound};
}

/* ================= tela principal (abas) ================= */
function showHome(){
  var keepBound=ui.authBound;wipeSession();ui.authBound=keepBound;
  clear(body);btnOut.hidden=false;who.textContent=prof.name;
  var pet=TDF.pet();
  if(pet&&(pet.id!==prof.petId||pet.stage!==prof.stage)){prof.petId=pet.id;prof.stage=pet.stage;B.store.update('users/'+me.uid,{petId:pet.id,stage:pet.stage}).catch(function(){})}
  var tabs=el('div','tabs');
  [['friends','Amigos'],['chat','Chat'],['fight','Lutar']].forEach(function(t){
    var b=el('button','btn',t[1]);b.type='button';b.setAttribute('data-ol-tab',t[0]);
    b.addEventListener('click',function(){setTab(t[0])});tabs.appendChild(b);
  });
  body.appendChild(tabs);ui.tabs=tabs;
  ui.paneFriends=buildFriends();ui.paneChat=buildChat();ui.paneFight=buildFight();
  body.appendChild(ui.paneFriends);body.appendChild(ui.paneChat);body.appendChild(ui.paneFight);
  setTab(D.tab);watchAll();
}
function setTab(t){
  D.tab=t;
  [].forEach.call(ui.tabs.children,function(b){b.classList.toggle('on',b.getAttribute('data-ol-tab')===t)});
  ui.paneFriends.hidden=t!=='friends';ui.paneChat.hidden=t!=='chat';ui.paneFight.hidden=t!=='fight';
  if(t==='chat')scrollMsgs();
}
function note(cls,text,box){var n=box||ui.noteBox;clear(n);if(text){var p=el('p',cls,text);n.appendChild(p)}}

/* ---------- amigos ---------- */
function buildFriends(){
  var p=el('div','ol-pane');
  var r=el('div','ol-row');
  r.appendChild(el('span','ol-note','Seu código de amigo:'));
  var code=el('span','ol-code',prof.code);code.id='ol-mycode';r.appendChild(code);
  var cp=el('button','btn sm','Copiar');cp.type='button';
  cp.addEventListener('click',function(){try{navigator.clipboard.writeText(prof.code).then(function(){note('ol-ok','Código copiado.')},function(){})}catch(e){}});
  r.appendChild(cp);p.appendChild(r);
  var a=el('div','ol-row');
  var inp=el('input','ol-in grow');inp.id='ol-addcode';inp.placeholder='Código do amigo';inp.maxLength=6;inp.autocapitalize='characters';
  var ab=el('button','btn sm','Adicionar');ab.type='button';ab.id='ol-add';
  a.appendChild(inp);a.appendChild(ab);p.appendChild(a);
  ui.noteBox=el('div');p.appendChild(ui.noteBox);
  p.appendChild(el('p','ol-h','Pedidos recebidos'));ui.reqBox=el('div','ol-list');p.appendChild(ui.reqBox);
  p.appendChild(el('p','ol-h','Amigos'));ui.friBox=el('div','ol-list');p.appendChild(ui.friBox);
  ab.addEventListener('click',function(){addFriend(inp.value.trim().toUpperCase(),inp)});
  inp.addEventListener('keydown',function(e){if(e.key==='Enter')ab.click()});
  return p;
}
function addFriend(code,inp){
  if(code.length!==6){note('ol-err','O código tem 6 letras e números.');return}
  if(code===prof.code){note('ol-err','Esse é o seu próprio código.');return}
  B.store.get('codes/'+code).then(function(c){
    if(!c){note('ol-err','Não achei ninguém com esse código.');return}
    if(D.friends.some(function(f){return f.uid===c.uid})){note('ol-err',c.name+' já é seu amigo.');return}
    if(D.reqIn.some(function(r){return r.from===c.uid})){note('ol-err',c.name+' já te enviou um pedido. Aceite na lista abaixo.');return}
    return B.store.get('users/'+c.uid).then(function(u){
      var id=me.uid+'_'+c.uid;
      return B.store.set('friendRequests/'+id,{from:me.uid,to:c.uid,fromName:prof.name,fromPet:prof.petId,toName:c.name,toPet:(u&&u.petId)||'dante',status:'pending',ts:Date.now()}).then(function(){
        note('ol-ok','Pedido enviado para '+c.name+'.');inp.value='';
      });
    });
  }).catch(function(e){note('ol-err',errMsg(e))});
}
function renderFriends(){
  if(!ui.reqBox)return;
  clear(ui.reqBox);
  if(!D.reqIn.length)ui.reqBox.appendChild(el('p','ol-note','Nenhum pedido no momento.'));
  D.reqIn.forEach(function(r){
    var it=el('div','ol-item');var t=el('div','nm',r.fromName);t.appendChild(el('small',null,petName(r.fromPet)+' · '+petEpi(r.fromPet)));
    var a=el('div','acts');
    var ok=el('button','btn sm main','Aceitar');ok.type='button';ok.setAttribute('data-ol-accept',r.from);
    var no=el('button','btn sm','Recusar');no.type='button';
    ok.addEventListener('click',function(){
      B.store.set('users/'+me.uid+'/friends/'+r.from,{uid:r.from,name:r.fromName,petId:r.fromPet}).then(function(){
        return B.store.update('friendRequests/'+r.id,{status:'accepted'});
      }).catch(function(e){note('ol-err',errMsg(e))});
    });
    no.addEventListener('click',function(){B.store.update('friendRequests/'+r.id,{status:'declined'}).catch(function(e){note('ol-err',errMsg(e))})});
    a.appendChild(ok);a.appendChild(no);it.appendChild(t);it.appendChild(a);ui.reqBox.appendChild(it);
  });
  clear(ui.friBox);
  if(!D.friends.length)ui.friBox.appendChild(el('p','ol-note','Você ainda não tem amigos. Passe o seu código para alguém ou digite o de um amigo acima.'));
  D.friends.forEach(function(f){
    var pid=D.fp[f.uid]||f.petId;
    var it=el('div','ol-item');var t=el('div','nm',f.name);t.appendChild(el('small',null,petName(pid)+' · '+petEpi(pid)));
    var a=el('div','acts');
    var c=el('button','btn sm','Conversar');c.type='button';c.setAttribute('data-ol-chat',f.uid);
    c.addEventListener('click',function(){D.chan=dmId(f.uid);renderChanSelect();watchChat();setTab('chat')});
    var d=el('button','btn sm main','Desafiar');d.type='button';d.setAttribute('data-ol-fight',f.uid);
    d.addEventListener('click',function(){challenge(f)});
    a.appendChild(c);a.appendChild(d);it.appendChild(t);it.appendChild(a);ui.friBox.appendChild(it);
  });
}
function syncAccepted(){
  D.reqOut.forEach(function(r){
    if(r.status==='accepted'&&!acceptedSeen[r.id]&&!D.friends.some(function(f){return f.uid===r.to})){
      acceptedSeen[r.id]=1;
      B.store.set('users/'+me.uid+'/friends/'+r.to,{uid:r.to,name:r.toName,petId:r.toPet}).catch(function(){acceptedSeen[r.id]=0});
    }
  });
}
function refreshFriendPets(){
  D.friends.forEach(function(f){
    if(D.fp[f.uid]!==undefined)return;
    D.fp[f.uid]=f.petId;
    B.store.get('users/'+f.uid).then(function(u){if(u&&u.petId){D.fp[f.uid]=u.petId;renderFriends()}}).catch(function(){});
  });
}

/* ---------- chat ---------- */
function dmId(other){return [me.uid,other].sort().join('_')}
function buildChat(){
  var p=el('div','ol-pane');
  var sel=el('select','ol-in');sel.id='ol-chan';ui.chanSel=sel;
  sel.addEventListener('change',function(){D.chan=sel.value;watchChat()});
  p.appendChild(sel);
  ui.msgBox=el('div','ol-msgs');ui.msgBox.id='ol-msgs';p.appendChild(ui.msgBox);
  var r=el('div','ol-row');
  var inp=el('input','ol-in grow');inp.id='ol-msg-in';inp.placeholder='Digite uma mensagem';inp.maxLength=200;
  var sb=el('button','btn sm main','Enviar');sb.type='button';sb.id='ol-send';
  r.appendChild(inp);r.appendChild(sb);p.appendChild(r);
  ui.chatNote=el('div');p.appendChild(ui.chatNote);
  function send(){
    var t=inp.value.trim();if(!t)return;
    inp.value='';
    B.store.add('chats/'+D.chan+'/messages',{from:me.uid,name:prof.name,text:t.slice(0,200),ts:Date.now()}).catch(function(e){note('ol-err',errMsg(e),ui.chatNote)});
  }
  sb.addEventListener('click',send);
  inp.addEventListener('keydown',function(e){if(e.key==='Enter')send()});
  return p;
}
function renderChanSelect(){
  if(!ui.chanSel)return;
  var cur=D.chan;clear(ui.chanSel);
  var g=el('option',null,'Praça (todos os jogadores)');g.value='global';ui.chanSel.appendChild(g);
  D.friends.forEach(function(f){var o=el('option',null,'Conversa com '+f.name);o.value=dmId(f.uid);ui.chanSel.appendChild(o)});
  ui.chanSel.value=cur;
}
function watchChat(){
  if(chatUnsub){chatUnsub();chatUnsub=null}
  D.msgs=[];renderMsgs();
  var ch=D.chan;
  chatUnsub=B.store.watchCol('chats/'+ch+'/messages',{orderBy:'ts',last:60},function(a){if(D.chan!==ch)return;D.msgs=a;renderMsgs()});
}
function renderMsgs(){
  if(!ui.msgBox)return;
  clear(ui.msgBox);
  if(!D.msgs.length)ui.msgBox.appendChild(el('p','ol-note','Nenhuma mensagem ainda. Diga oi!'));
  D.msgs.forEach(function(m){
    var d=el('div','ol-msg'+(m.from===me.uid?' me':''));
    d.appendChild(el('b',null,m.name));d.appendChild(document.createTextNode(m.text));ui.msgBox.appendChild(d);
  });
  scrollMsgs();
}
function scrollMsgs(){if(ui.msgBox)ui.msgBox.scrollTop=ui.msgBox.scrollHeight}

/* ---------- lutas ---------- */
function eligible(){
  var p=TDF.pet();
  if(!p||p.dead)return 'Seu pet não está disponível para lutar.';
  if(p.stage<2)return 'Seu pet precisa ser pelo menos Jovem para lutar.';
  return null;
}
function buildFight(){
  var p=el('div','ol-pane');
  ui.myStats=el('div','ol-list');p.appendChild(el('p','ol-h','Seu lutador'));p.appendChild(ui.myStats);
  ui.fightNote=el('div');p.appendChild(ui.fightNote);
  ui.arena=el('div','ol-pane');ui.arena.hidden=true;p.appendChild(ui.arena);
  p.appendChild(el('p','ol-h','Convites recebidos'));ui.invBox=el('div','ol-list');p.appendChild(ui.invBox);
  p.appendChild(el('p','ol-h','Lutas em andamento'));ui.actBox=el('div','ol-list');p.appendChild(ui.actBox);
  p.appendChild(el('p','ol-h','Últimas lutas'));ui.doneBox=el('div','ol-list');p.appendChild(ui.doneBox);
  renderMyStats();
  return p;
}
function renderMyStats(){
  clear(ui.myStats);
  var pet=TDF.pet();if(!pet)return;
  var s=STATS[pet.id];if(!s)return;
  ui.myStats.appendChild(el('div','ol-note',pet.name+' · '+petEpi(pet.id)));
  STAT_NAMES.forEach(function(n){
    var r=el('div','stat');r.appendChild(el('span',null,n[1]));
    var b=el('div','bar');var i=el('i');i.style.width=(s[n[0]]*10)+'%';b.appendChild(i);r.appendChild(b);r.appendChild(el('span',null,String(s[n[0]])));
    ui.myStats.appendChild(r);
  });
}
function challenge(fr){
  var chk=eligible();if(chk){setTab('fight');note('ol-err',chk,ui.fightNote);return}
  var pet=TDF.pet(), seed=Math.floor(Math.random()*4294967295);
  B.store.add('matches',{a:me.uid,b:fr.uid,aName:prof.name,bName:fr.name,aPet:pet.id,bPet:null,sa:STATS[pet.id],sb:null,seed:seed,status:'invite',moves:{},forfeit:null,createdAt:Date.now()}).then(function(){
    setTab('fight');note('ol-ok','Desafio enviado para '+fr.name+'. Quando aceitar, a luta aparece em "Lutas em andamento".',ui.fightNote);
  }).catch(function(e){note('ol-err',errMsg(e),ui.fightNote)});
}
function allMatches(){
  var seen={},out=[];
  (D.mA||[]).concat(D.mB||[]).forEach(function(m){if(!seen[m.id]){seen[m.id]=1;out.push(m)}});
  return out.sort(function(a,b){return (b.createdAt||0)-(a.createdAt||0)});
}
function side(m){return m.a===me.uid?'A':'B'}
function rewardedSet(){try{return JSON.parse(localStorage.getItem('tdf-rewarded')||'{}')}catch(e){return {}}}
function onMatches(){
  allMatches().forEach(function(m){
    if(m.status!=='active'&&m.status!=='done')return;
    var f=replay(m);if(!f.over)return;
    if(m.status!=='done')B.store.update('matches/'+m.id,{status:'done',winner:f.winner==='A'?m.a:m.b}).catch(function(){});
    var done=rewardedSet();
    if(done[m.id])return;
    done[m.id]=1;try{localStorage.setItem('tdf-rewarded',JSON.stringify(done))}catch(e){}
    var s=side(m),won=f.winner===s,quit=f.forfeited&&m.forfeit===s.toLowerCase();
    var coins=won?3:(quit?0:1);
    if(coins>0)TDF.addCoins(coins);
    TDF.say((won?'Você venceu a luta! ':'Você perdeu a luta. ')+(coins>0?'+'+coins+' CMC.':''));
  });
  renderFight();
}
function renderFight(){
  if(!ui.invBox)return;
  var all=allMatches();
  clear(ui.invBox);
  var inv=all.filter(function(m){return m.status==='invite'&&m.b===me.uid});
  if(!inv.length)ui.invBox.appendChild(el('p','ol-note','Nenhum convite.'));
  inv.forEach(function(m){
    var it=el('div','ol-item');var t=el('div','nm',m.aName+' te desafiou');t.appendChild(el('small',null,petName(m.aPet)+' · '+petEpi(m.aPet)));
    var a=el('div','acts');
    var ok=el('button','btn sm main','Aceitar');ok.type='button';ok.setAttribute('data-ol-inv',m.id);
    var no=el('button','btn sm','Recusar');no.type='button';
    ok.addEventListener('click',function(){
      var chk=eligible();if(chk){note('ol-err',chk,ui.fightNote);return}
      var pet=TDF.pet();
      B.store.update('matches/'+m.id,{status:'active',bPet:pet.id,sb:STATS[pet.id]}).then(function(){D.open=m.id;clear(ui.fightNote);renderFight()}).catch(function(e){note('ol-err',errMsg(e),ui.fightNote)});
    });
    no.addEventListener('click',function(){B.store.update('matches/'+m.id,{status:'declined'}).catch(function(){})});
    a.appendChild(ok);a.appendChild(no);it.appendChild(t);it.appendChild(a);ui.invBox.appendChild(it);
  });
  clear(ui.actBox);
  var act=all.filter(function(m){return m.status==='active'||(m.status==='invite'&&m.a===me.uid)});
  if(!act.length)ui.actBox.appendChild(el('p','ol-note','Nenhuma luta em andamento.'));
  act.forEach(function(m){
    var s=side(m),foe=s==='A'?m.bName:m.aName;
    var it=el('div','ol-item');
    if(m.status==='invite'){it.appendChild(el('div','nm','Aguardando '+foe+' aceitar'));ui.actBox.appendChild(it);return}
    var f=replay(m);
    var t=el('div','nm','Você x '+foe);t.appendChild(el('small',null,f.over?'Terminada':'Turno '+(f.turn+1)));
    var o=el('button','btn sm main','Abrir');o.type='button';o.setAttribute('data-ol-open',m.id);
    o.addEventListener('click',function(){D.open=m.id;clear(ui.fightNote);renderFight()});
    it.appendChild(t);it.appendChild(o);ui.actBox.appendChild(it);
  });
  clear(ui.doneBox);
  var dn=all.filter(function(m){return m.status==='done'}).slice(0,3);
  if(!dn.length)ui.doneBox.appendChild(el('p','ol-note','Nenhuma luta terminada.'));
  dn.forEach(function(m){
    var s=side(m),foe=s==='A'?m.bName:m.aName,f=replay(m),won=f.winner===s;
    var it=el('div','ol-item');var t=el('div','nm',(won?'Vitória':'Derrota')+' contra '+foe);
    var o=el('button','btn sm','Ver');o.type='button';
    o.addEventListener('click',function(){D.open=m.id;clear(ui.fightNote);renderFight()});
    it.appendChild(t);it.appendChild(o);ui.doneBox.appendChild(it);
  });
  renderArena();
}

function describe(e,m){
  var nm={A:m.aName,B:m.bName}, o=e.k==='A'?'B':'A';
  switch(e.t){
    case 'atk':return nm[e.k]+' atacou: '+e.d+' de dano.';
    case 'crit':return nm[e.k]+' acertou um golpe crítico: '+e.d+' de dano!';
    case 'miss':return nm[e.k]+' atacou, mas '+nm[o]+' esquivou.';
    case 'def':return nm[e.k]+' se protegeu.';
    case 'foc':return nm[e.k]+' se concentrou. O próximo ataque vem mais forte.';
    case 'ko':return nm[e.k]+' caiu!';
    case 'time':return 'Fim do tempo. '+nm[e.k]+' tinha mais vida.';
  }
  return '';
}
function mood(fs){return fs.hp<=0?'dead':(fs.hp/fs.max<0.3?'sad':'normal')}
function renderArena(){
  var box=ui.arena;
  var m=allMatches().filter(function(x){return x.id===D.open})[0];
  if(!m||m.status==='invite'||m.status==='declined'||!m.sb){box.hidden=true;clear(box);return}
  var s=side(m),f=replay(m),mine=s.toLowerCase(),t=f.turn+1;
  var mv=m.moves&&m.moves[t],myMove=mv&&mv[mine];
  clear(box);box.hidden=false;
  var fg=el('div','fighters');
  [['A',m.aName,m.aPet,'l'],['B',m.bName,m.bPet,'r']].forEach(function(x){
    var c=el('div',x[3]);var cv=el('canvas');cv.width=40;cv.height=30;c.appendChild(cv);
    var nm=el('div','fn',x[1]+(x[0]===s?' (você)':''));c.appendChild(nm);
    var fs=f[x[0]],hb=el('div','hpbar'),i=el('i');i.style.width=Math.round(100*fs.hp/fs.max)+'%';if(fs.hp/fs.max<0.3)i.className='low';hb.appendChild(i);c.appendChild(hb);
    c.appendChild(el('div','hpt','Vida '+fs.hp+'/'+fs.max+(fs.foc?' · concentrado':'')));
    fg.appendChild(c);TDF.sprite(cv,x[2],mood(fs));
  });
  box.appendChild(fg);
  var status;
  if(f.over)status=f.winner===s?'Vitória!'+(f.forfeited?' O rival desistiu.':''):'Derrota.'+(f.forfeited?' Você desistiu.':'');
  else if(myMove)status='Aguardando o rival escolher...';
  else status='Turno '+t+': escolha a sua ação.';
  var st=el('div','ol-status',status);st.id='ol-status';box.appendChild(st);
  var ac=el('div','acts3');
  [['atk','Atacar'],['def','Defender'],['foc','Focar']].forEach(function(a){
    var b=el('button','btn',a[1]);b.type='button';b.setAttribute('data-ol-act',a[0]);b.disabled=f.over||!!myMove;
    b.addEventListener('click',function(){var u={};u['moves.'+t+'.'+mine]=a[0];b.disabled=true;B.store.update('matches/'+m.id,u).catch(function(e){note('ol-err',errMsg(e),ui.fightNote)})});
    ac.appendChild(b);
  });
  box.appendChild(ac);
  box.appendChild(el('p','ol-note','Atacar causa dano. Defender corta o dano pela metade. Focar deixa o próximo ataque 60% mais forte. Velocidade decide quem age primeiro.'));
  var lg=el('div','ol-log');
  f.log.slice(-5).forEach(function(l){
    var line=el('div');line.appendChild(el('span',null,'T'+l.n+' '));
    line.appendChild(document.createTextNode(l.ev.map(function(e){return describe(e,m)}).join(' ')));lg.appendChild(line);
  });
  box.appendChild(lg);
  var r=el('div','ol-row');
  if(!f.over){var q=el('button','btn sm','Desistir');q.type='button';q.id='ol-forfeit';q.addEventListener('click',function(){B.store.update('matches/'+m.id,{forfeit:mine})});r.appendChild(q)}
  var cl=el('button','btn sm','Fechar');cl.type='button';cl.addEventListener('click',function(){D.open=null;renderArena()});r.appendChild(cl);
  box.appendChild(r);
}

/* ---------- observadores ---------- */
function watchAll(){
  var uid=me.uid;
  unsubs.push(B.store.watchCol('users/'+uid+'/friends',{},function(a){D.friends=a;renderFriends();renderChanSelect();refreshFriendPets();syncAccepted()}));
  unsubs.push(B.store.watchCol('friendRequests',{where:[['to','==',uid]]},function(a){D.reqIn=a.filter(function(r){return r.status==='pending'});renderFriends()}));
  unsubs.push(B.store.watchCol('friendRequests',{where:[['from','==',uid]]},function(a){D.reqOut=a;syncAccepted()}));
  unsubs.push(B.store.watchCol('matches',{where:[['a','==',uid]]},function(a){D.mA=a;onMatches()}));
  unsubs.push(B.store.watchCol('matches',{where:[['b','==',uid]]},function(a){D.mB=a;onMatches()}));
  renderChanSelect();watchChat();renderFriends();renderFight();
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
