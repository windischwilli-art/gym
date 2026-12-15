// Formwerk: Garmin Connect über den persönlichen API-Schlüssel (Garmin Connect Personal API, nur lesen)
(function(){
"use strict";
const KEY="formwerk-garmin",HOST="https://personal.connectapi.garmin.com";
const TOKEN_URL=HOST+"/personalapitoken-service/personal-api/personal-api-key/token";
const LIST_URL=HOST+"/activitylist-service/activities/search/activities";
const E=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let GC={};try{GC=JSON.parse(localStorage.getItem(KEY))||{}}catch(e){}
const gcSave=()=>{try{localStorage.setItem(KEY,JSON.stringify(GC))}catch(e){}};
let UI={setup:false,busy:false,msg:"",ok:false};
const connected=()=>!!GC.key;

// ---------- HTTP: in der Store-App über die native Schicht (kein CORS), im Browser über fetch ----------
const NATHTTP=()=>window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()&&window.Capacitor.Plugins&&window.Capacitor.Plugins.CapacitorHttp;
async function http(method,url,headers){
 const N=NATHTTP();
 if(N){const r=await N.request({method,url,headers,responseType:"text"});return{status:r.status,text:typeof r.data==="string"?r.data:JSON.stringify(r.data)}}
 let r;try{r=await fetch(url,{method,headers})}catch(e){const x=new Error("blocked");x.cors=true;throw x}
 return{status:r.status,text:await r.text()};
}
// Schlüssel gegen ein Zugangs-Token tauschen (gilt 24 Std., die Antwort ist das Token als Text)
async function token(force){
 if(!force&&GC.tok&&GC.tokAt&&Date.now()-GC.tokAt<20*3600e3)return GC.tok;
 const r=await http("POST",TOKEN_URL,{Authorization:"ApiKey "+GC.key});
 if(r.status===401||r.status===403||r.status===404){const e=new Error("key");e.status=r.status;throw e}
 if(r.status===429){throw new Error("rate")}
 if(r.status<200||r.status>=300)throw new Error("http "+r.status);
 let t=String(r.text||"").trim();try{const j=JSON.parse(t);t=j.access_token||j.accessToken||j.token||t}catch(e){}
 t=t.replace(/^"|"$/g,"");if(t.length<20)throw new Error("token");
 GC.tok=t;GC.tokAt=Date.now();gcSave();return t;
}
async function list(tok,startDate,onPage){
 const all=[];
 for(let start=0;start<20000;start+=100){
  const r=await http("GET",`${LIST_URL}?start=${start}&limit=100&startDate=${startDate}`,{Authorization:"Bearer "+tok,Accept:"application/json"});
  if(r.status===401||r.status===403){const e=new Error("auth");e.status=r.status;throw e}
  if(r.status===429)throw new Error("rate");
  if(r.status<200||r.status>=300)throw new Error("http "+r.status);
  let j=[];try{j=JSON.parse(r.text)}catch(e){}
  const arr=Array.isArray(j)?j:(j.activityList||j.activities||[]);all.push(...arr);if(onPage)onPage(all.length);if(arr.length<100)break;
  await new Promise(r=>setTimeout(r,250)); // Garmin nicht überlasten
 }
 return all;
}

// ---------- Garmin-Aktivität -> Formwerk ----------
const TYPE=[[/mountain_bik/,"mtb"],[/cycl|bik|ride/,"rad"],[/swim/,"schwimmen"],[/hik/,"wandern"],[/walk/,"gehen"],[/strength/,"kraft"],[/boxing|kickbox|martial/,"boxen"],[/hiit|cardio|crossfit/,"hiit"],[/elliptical|stair/,"crosstrainer"],[/row|kayak|paddl/,"rudern"],[/soccer|football/,"fussball"],[/volleyball|basketball/,"volley"],[/tennis|padel|squash|badminton|pickleball|table_tennis/,"tennis"],[/ski|snowboard/,"ski"],[/climb|boulder/,"klettern"],[/pilates/,"pilates"],[/yoga|breathwork/,"yoga"],[/danc/,"tanzen"]];
const typeKey=a=>String((a.activityType&&(a.activityType.typeKey||a.activityType))||a.activityTypeKey||"").toLowerCase();
const dateOf=a=>String(a.startTimeLocal||a.startTimeGMT||"").slice(0,10)||TODAY();
function intOf(a){const hr=a.averageHR||a.averageHeartRate,mx=220-((S&&S.profile&&S.profile.age)||35);if(!hr)return"mittel";const p=hr/mx;return p<.64?"leicht":p<.77?"mittel":"hart"}
function runType(a,km,sec){const t=typeKey(a),n=String(a.activityName||"").toLowerCase();
 if(/race/.test(t)||/wettkampf|race|lauf\s?\d/.test(n))return"Wettkampf";if(/interval|interv/.test(n))return"Intervalle";if(/tempo|schwelle|threshold/.test(n))return"Tempo";
 if(km>=14||sec>=4500)return"Langer Lauf";return"Locker"}
// gleicher Lauf schon von Strava oder per Datei da?
function dup(date,km,sec){return(S.runs||[]).some(r=>r.date===date&&Math.abs(r.km-km)<=Math.max(.15,km*.03)&&(!sec||!r.sec||Math.abs(r.sec-sec)<=Math.max(60,sec*.05)))}

async function sync(manual){
 if(!connected()||UI.busy||!S)return;if(manual==="full")GC.full=false;
 UI.busy=true;UI.msg="";paint();
 try{
  let tok=await token(false);
  // Beim ersten Mal (oder auf Wunsch) den ganzen Verlauf holen, danach nur die letzten Tage
  const full=!GC.full||manual==="full",sd=full?"2000-01-01":iso(new Date(GC.last-3*864e5));
  const prog=n=>{if(full){UI.msg="Lade Verlauf … "+n+" Aktivitäten";UI.ok=true;paint()}};
  let acts;try{acts=await list(tok,sd,prog)}catch(e){if(e.message==="auth"){tok=await token(true);acts=await list(tok,sd,prog)}else throw e}
  let added=0;S.acts=S.acts||[];
  for(const a of acts){
   const id=a.activityId||a.activityUUID||a.id;if(!id)continue;const src="garmin:"+id,t=typeKey(a),date=dateOf(a);
   const sec=Math.round(a.movingDuration||a.duration||a.elapsedDuration||0),km=(a.distance||0)/1000;
   if(/run/.test(t)){
    if(S.runs.some(x=>x.src===src)||dup(date,r1(km),sec))continue;if(!(km>.2&&sec>0))continue;
    S.runs.push({id:uid(),date,km:r1(km),sec,type:runType(a,km,sec),src,via:"Garmin",title:a.activityName||""});added++;continue}
   let key=null;for(const[re,k]of TYPE)if(re.test(t)){key=k;break}if(!key)key=t?"anderes":null;if(!key)continue;
   if(S.acts.some(x=>x.src===src))continue;const min=Math.round(sec/60);if(min<5)continue;
   if(S.acts.some(x=>x.date===date&&x.type===key&&Math.abs(x.min-min)<=3))continue;
   S.acts.push({id:uid(),date,type:key,min,int:intOf(a),kcal:a.calories?Math.round(a.calories):0,src,via:"Garmin",...(key==="anderes"&&a.activityName?{name:a.activityName}:{})});added++;
  }
  GC.last=Date.now();GC.err=null;if(full){GC.full=true;GC.total=acts.length}gcSave();if(added)save();
  UI.ok=true;UI.msg=added?(added===1?"1 neue Aktivität":added+" neue Aktivitäten"):"alles aktuell";
  if(added)render(true);if(full)UI.msg="Ganzer Verlauf geladen: "+acts.length+" Aktivitäten bei Garmin, "+added+" neu in Formwerk";
  if(manual||added)toast(full?UI.msg:added?UI.msg+" von Garmin":"Garmin: alles aktuell");
 }catch(e){
  UI.ok=false;
  UI.msg=e.cors?"Garmin lässt die Verbindung aus dem Browser nicht zu. In der Formwerk-App aus dem App Store bzw. Google Play funktioniert es. Bis dahin: Garmin mit Strava verknüpfen oder Dateien importieren."
   :e.message==="key"?"Garmin hat den Schlüssel abgelehnt. Er ist abgelaufen, gelöscht oder nicht vollständig kopiert. Erstelle auf connect.garmin.com einen neuen."
   :e.message==="rate"?"Garmin-Limit erreicht. Versuch es später nochmal."
   :"Garmin nicht erreichbar. Prüfe deine Internetverbindung.";
  GC.err=UI.msg;gcSave();
  if(e.message==="key"){GC.tok=null;gcSave()}
  if(manual)toast(UI.msg);
 }
 UI.busy=false;paint();
}

// ---------- Karte unter Daten & Verbindungen ----------
function html(){
 const head=(pill,cls)=>`<div class="row between"><span style="font-weight:700;font-size:16px">Garmin Connect</span><span class="pill ${cls}">${pill}</span></div>`;
 const msg=UI.msg?`<div class="small" role="alert" style="color:${UI.ok?"var(--good)":"var(--bad)"};font-weight:600">${E(UI.msg)}</div>`:"";
 if(connected()&&!UI.setup){
  const when=GC.last?new Date(GC.last).toLocaleString("de-CH",{day:"numeric",month:"numeric",hour:"2-digit",minute:"2-digit"}):"noch nie";
  return head(GC.err?"Problem":"verbunden",GC.err?"warn":"good")+`<div class="small muted">Läufe und andere Sportarten deiner Garmin-Uhr kommen automatisch, wenn du die App öffnest. Zuletzt abgeglichen: ${E(when)}.</div>${msg}
  <div class="grid2"><button class="btn ghost" data-gc="sync" ${UI.busy?"disabled":""}>${UI.busy?"Lade …":"Jetzt abgleichen"}</button><button class="btn ghost" data-gc="off">Trennen</button></div>
  <div class="row between"><button class="link small" data-gc="full" ${UI.busy?"disabled":""}>Ganzen Verlauf neu laden</button><button class="link small" data-gc="setup">Neuen Schlüssel eintragen</button></div>`;
 }
 if(!UI.setup)return head("nicht verbunden","")+`<div class="small muted">Verbinde deine Garmin-Uhr direkt mit deinem persönlichen Garmin-API-Schlüssel. Beim ersten Mal holt die App deinen ganzen Verlauf, danach kommen neue Läufe, Radfahrten, Schwimmen und mehr automatisch.</div>
  <button class="btn block gcbtn" data-gc="setup">Garmin verbinden</button>`;
 return head("einrichten","")+`<ol class="small steps">
  <li>Am Computer <b>connect.garmin.com</b> öffnen und anmelden.</li>
  <li>Oben rechts auf dein Profilbild, dann <b>Einstellungen</b> → <b>Persönlicher API-Schlüssel</b> (Personal API Key).</li>
  <li>Auf <b>Schlüssel erstellen</b> tippen, den Bedingungen zustimmen und eine Gültigkeit wählen, am besten 1 Jahr.</li>
  <li>Den Schlüssel kopieren und hier einfügen. Garmin zeigt ihn nur einmal an.</li></ol>
  <label class="f">Garmin-API-Schlüssel<input id="gckey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Schlüssel einfügen"></label>
  ${msg}<div class="grid2"><button class="btn ghost" data-gc="cancel">Abbrechen</button><button class="btn" data-gc="save" ${UI.busy?"disabled":""}>${UI.busy?"Prüfe …":"Verbinden"}</button></div>
  <div class="small muted">Der Schlüssel bleibt nur auf diesem Gerät und wird nicht in den Cloud-Sync übertragen. Die App liest nur deine Aktivitäten und schreibt nichts zu Garmin. Du kannst den Schlüssel jederzeit auf connect.garmin.com löschen.</div>`;
}
function paint(){const el=document.getElementById("garmin");if(el)el.innerHTML=html()}
window.garminHTML=html;

document.addEventListener("click",async ev=>{
 const b=ev.target.closest("[data-gc]");if(!b)return;const k=b.dataset.gc;
 if(k==="setup"){UI.setup=true;UI.msg="";paint()}
 else if(k==="cancel"){UI.setup=false;UI.msg="";paint()}
 else if(k==="sync")sync(true);
 else if(k==="full")sync("full");
 else if(k==="off"){GC={};gcSave();UI={setup:false,busy:false,msg:"",ok:false};paint();toast("Garmin getrennt. Deine Aktivitäten bleiben gespeichert.")}
 else if(k==="save"){
  const key=(document.getElementById("gckey").value||"").trim().replace(/^ApiKey\s+/i,"");
  if(key.length<16){UI.msg="Bitte den ganzen Schlüssel einfügen.";UI.ok=false;paint();return}
  const old=GC;GC={key};UI.busy=true;UI.msg="";paint();
  try{await token(true);UI.setup=false;UI.busy=false;toast("Garmin verbunden");sync(true)}
  catch(e){GC=old;gcSave();UI.busy=false;UI.ok=false;
   UI.msg=e.cors?"Garmin lässt die Verbindung aus dem Browser nicht zu. In der Formwerk-App aus dem App Store bzw. Google Play funktioniert es. Bis dahin: Garmin mit Strava verknüpfen oder Dateien importieren."
    :e.message==="key"?"Garmin hat den Schlüssel nicht akzeptiert. Prüfe, ob du ihn vollständig kopiert hast."
    :"Garmin nicht erreichbar. Prüfe deine Internetverbindung.";paint()}
 }
});
// automatisch abgleichen beim Öffnen (höchstens alle 15 Minuten)
const auto=()=>{if(S&&connected()&&!UI.busy&&(!GC.last||Date.now()-GC.last>15*60000))sync(false)};
document.addEventListener("visibilitychange",()=>{if(!document.hidden)setTimeout(auto,1500)});
setTimeout(auto,3000);

const css=document.createElement("style");
css.textContent=`.gcbtn{background:#000;color:#fff}`;
document.head.appendChild(css);
try{if(S&&typeof render==="function")render(true)}catch(e){}
})();
