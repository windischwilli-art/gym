// Formwerk: Chat mit dem KI-Trainer. Er kennt Profil, Ziele, Essen, Trainings, Läufe und Wochenplan.
(function(){
"use strict";
const KEY="formwerk-chat",MAX=80;
const E=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let MSG=[];try{MSG=JSON.parse(localStorage.getItem(KEY))||[]}catch(e){}
const store=()=>{try{localStorage.setItem(KEY,JSON.stringify(MSG.slice(-MAX)))}catch(e){}};
let BUSY=false,OPEN=false;
const SUGG=["Was soll ich heute noch essen?","Wie war meine Woche?","Was trainiere ich heute?","Tipps für meinen Long Run","Wie komme ich auf mein Proteinziel?","Ich habe heute wenig Zeit, was tun?"];

// ---------- Was der Trainer über dich weiss ----------
const D=o=>{const d=new Date();d.setDate(d.getDate()+o);return iso(d)};
function context(){
 const p=S.profile||{},t=targets(),today=TODAY(),dt=dayTargets(today),s=sum(foodsOn(today));
 const wd=["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"],ti=(new Date().getDay()+6)%7;
 let pd=[];try{pd=planDays()}catch(e){}
 const last7=Array.from({length:7},(_,i)=>D(-7+i)).map(d=>{const x=sum(foodsOn(d));return x.kcal>300?{tag:d,kcal:r0(x.kcal),protein:r0(x.p)}:null}).filter(Boolean);
 const wts=[...(S.weights||[])].sort((a,b)=>a.date.localeCompare(b.date)).slice(-6).map(w=>w.date+": "+w.kg+" kg");
 const prs=(S.workouts||[]).flatMap(w=>(w.prs||[]).map(x=>w.date+" "+x.e+" "+x.big)).slice(-5);
 return{
  heute:today+" ("+wd[ti]+"), Uhrzeit "+new Date().toTimeString().slice(0,5),
  profil:{name:p.name||null,geschlecht:p.sex==="w"?"weiblich":"männlich",alter:p.age,groesse_cm:p.height,gewicht_kg:p.weight,zielgewicht_kg:p.targetWeight||null,
   ziel:{lose:"abnehmen",keep:"Gewicht halten",gain:"Muskelaufbau"}[p.goal]||p.goal,training:p.train,lauf_level:p.level||null,equipment:p.equip||[]},
  ziele_pro_tag:{kcal_ohne_training:t.kcal,protein_g:t.prot,kh_g:t.carb,fett_g:t.fat,lauf_km_pro_woche:t.km||null},
  heute_gegessen:{kcal:r0(s.kcal),protein_g:r0(s.p),kh_g:r0(s.c),fett_g:r0(s.f),ziel_heute_kcal:dt.kcal,ziel_heute_protein_g:dt.prot,eintraege:foodsOn(today).slice(-12).map(f=>f.meal+": "+f.name+" "+f.g+" g")},
  ernaehrung_letzte_7_tage:last7,
  wochenplan:pd.map((x,i)=>wd[i].slice(0,2)+": "+x.t+(x.d?" ("+x.d+")":"")),
  letzte_krafttrainings:[...(S.workouts||[])].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5).map(w=>w.date+" "+w.name+": "+[...new Set(w.sets.map(x=>x.e))].slice(0,6).join(", ")),
  letzte_laeufe:[...(S.runs||[])].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6).map(r=>r.date+" "+r.km+" km in "+Math.floor(r.sec/60)+" Min. ("+r.type+")"),
  andere_sportarten:[...(S.acts||[])].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4).map(a=>a.date+" "+a.type+" "+a.min+" Min."),
  gewichtsverlauf:wts,neue_rekorde:prs,
  lauftrainer:p.runCfg?{"5km_zeit_sek":p.runCfg.ref5||null,long_run_km:p.runCfg.longKm||null,wettkampf:p.runCfg.race||null}:null
 };
}
function prompt(q){
 const hist=MSG.slice(-12).map(m=>(m.r==="u"?"Nutzer: ":"Trainer: ")+m.t).join("\n");
 return`Du bist der persönliche Trainer in der Fitness-App Formwerk: Krafttraining, Laufen und Ernährung. Du sprichst den Nutzer mit Du an, bist motivierend, ehrlich und konkret.
Regeln: Antworte auf Deutsch in Schweizer Schreibweise (ss statt ß). Kurz wie im Chat: meist 2 bis 6 Sätze oder eine kurze Liste mit "- ", höchstens 150 Wörter. Nutze die Daten unten und nenne konkrete Zahlen, Lebensmittel, Übungen und Zeiten. Erfinde keine Daten; wenn etwas fehlt, sag es oder frag nach. Keine Diagnosen und keine Medikamente. Bei Schmerzen, Verletzung, Schwindel, Brustschmerzen oder Essstörungen rätst du ruhig zu einer Fachperson. Keine Überschriften, keine Emojis, keine Gedankenstriche.
Daten des Nutzers (JSON): ${JSON.stringify(context())}
${hist?"Bisheriger Chat:\n"+hist+"\n":""}Nutzer: ${q}
Trainer:`;
}

// ---------- Darstellung ----------
function fmt(t){
 const lines=E(String(t||"").trim()).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").split(/\n/);let out="",inList=false;
 for(const l of lines){const m=l.match(/^\s*(?:[-•*]|\d+\.)\s+(.*)/);
  if(m){if(!inList){out+="<ul>";inList=true}out+=`<li>${m[1]}</li>`}
  else{if(inList){out+="</ul>";inList=false}if(l.trim())out+=`<p>${l}</p>`}}
 return out+(inList?"</ul>":"");
}
const timeOf=ts=>new Date(ts).toLocaleTimeString("de-CH",{hour:"2-digit",minute:"2-digit"});
function bubbles(){
 if(!MSG.length)return`<div class="chhello"><div class="chav">${avatar()}</div><div><b>Hoi${S.profile.name?" "+E(S.profile.name):""}!</b><p>Ich bin dein KI-Trainer. Ich kenne deinen Plan, deine Trainings, Läufe und was du heute gegessen hast. Frag mich, was du willst.</p></div></div>`;
 let last="";return MSG.map(m=>{const d=new Date(m.ts).toLocaleDateString("de-CH",{weekday:"short",day:"numeric",month:"short"}),sep=d!==last?`<div class="chday">${E(d)}</div>`:"";last=d;
  return sep+`<div class="chm ${m.r==="u"?"me":"ai"} ${m.err?"err":""}">${m.r==="u"?E(m.t):fmt(m.t)}<span class="cht">${timeOf(m.ts)}</span></div>`}).join("");
}
function avatar(){return`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5h11M6.5 17.5h11M3 9.5v5M21 9.5v5M6.5 6.5v11M17.5 6.5v11"/></svg>`}
function host(){let h=document.getElementById("chat");if(!h){h=document.createElement("div");h.id="chat";h.setAttribute("role","dialog");h.setAttribute("aria-modal","true");h.setAttribute("aria-label","Chat mit dem KI-Trainer");document.body.appendChild(h)}return h}
function draw(keepInput){
 const h=host(),old=document.getElementById("chin"),val=keepInput&&old?old.value:"";
 h.className="chp";
 h.innerHTML=`<div class="chhead"><button class="icon-btn" data-ch="close" aria-label="Schliessen">${I.x}</button>
  <div class="chtitle"><span class="chav sm">${avatar()}</span><div><b>KI-Trainer</b><div class="small muted">${BUSY?"schreibt …":"antwortet sofort"}</div></div></div>
  <button class="link small" data-ch="clear" ${MSG.length?"":"hidden"}>Leeren</button></div>
 <div class="chlog" id="chlog" aria-live="polite">${bubbles()}${BUSY?`<div class="chm ai typing"><i></i><i></i><i></i></div>`:""}</div>
 <div class="chfoot">${!BUSY&&MSG.length<2?`<div class="chsugg">${SUGG.map(s=>`<button class="chip" data-ch="sugg">${E(s)}</button>`).join("")}</div>`:""}
  <form class="chform" data-ch="form"><textarea id="chin" rows="1" placeholder="Frag deinen Trainer …" aria-label="Nachricht" ${BUSY?"disabled":""}>${E(val)}</textarea>
  <button class="chsend" type="submit" aria-label="Senden" ${BUSY?"disabled":""}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>
  <div class="small muted chnote">Die Antworten kommen von einer KI und ersetzen keine ärztliche Beratung.</div></div>`;
 const log=document.getElementById("chlog");log.scrollTop=log.scrollHeight;
 const ta=document.getElementById("chin");ta.addEventListener("input",grow);grow.call(ta);
 ta.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();send(ta.value)}});
}
function grow(){this.style.height="auto";this.style.height=Math.min(120,this.scrollHeight)+"px"}
function open(q){if(!S||!S.profile)return;OPEN=true;draw();if(q)send(q);else setTimeout(()=>{const t=document.getElementById("chin");if(t&&matchMedia("(pointer:fine)").matches)t.focus()},50)}
function close(){OPEN=false;const h=document.getElementById("chat");if(h)h.remove()}
async function send(q){
 q=String(q||"").trim();if(!q||BUSY)return;
 if(!window.aiText){toast("Die KI ist gerade nicht geladen");return}
 const pr=prompt(q);MSG.push({r:"u",t:q,ts:Date.now()});store();BUSY=true;draw();
 try{const a=await window.aiText(pr);MSG.push({r:"a",t:String(a||"").replace(/^\s*Trainer:\s*/,"").trim()||"Dazu fällt mir gerade nichts ein. Frag mich gern anders.",ts:Date.now()})}
 catch(e){MSG.push({r:"a",t:window.aiErr?window.aiErr(e):"Das hat nicht geklappt. Versuch es nochmal.",ts:Date.now(),err:true})}
 BUSY=false;store();if(OPEN)draw();
}

// ---------- Karte im Coach und auf Heute ----------
window.chatCardHTML=function(compact){
 const last=[...MSG].reverse().find(m=>m.r==="a"&&!m.err);
 return`<section class="card chcard"><div class="row between"><div class="row" style="gap:10px;align-items:center"><span class="chav">${avatar()}</span><div><h2 style="margin:0">KI-Trainer</h2><div class="small muted">Frag alles zu Training, Laufen und Essen</div></div></div></div>
 ${last&&!compact?`<div class="small chlast">${E(String(last.t).replace(/\*\*/g,"").slice(0,140))}${last.t.length>140?" …":""}</div>`:""}
 <button class="btn block" data-ch="open">${MSG.length?"Chat öffnen":"Chat starten"}</button></section>`;
};

document.addEventListener("click",ev=>{
 const b=ev.target.closest("[data-ch]");if(!b)return;const k=b.dataset.ch;
 if(k==="open")open();
 else if(k==="close")close();
 else if(k==="sugg")send(b.textContent);
 else if(k==="clear"){if(b.dataset.arm){MSG=[];store();draw();toast("Chat geleert")}else{b.dataset.arm="1";b.textContent="Wirklich leeren?";setTimeout(()=>{if(b.isConnected){delete b.dataset.arm;b.textContent="Leeren"}},3000)}}
});
document.addEventListener("submit",ev=>{if(ev.target.matches('[data-ch="form"]')){ev.preventDefault();const t=document.getElementById("chin");send(t&&t.value)}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&OPEN)close()});

const css=document.createElement("style");
css.textContent=`
.chp{position:fixed;inset:0;z-index:62;background:var(--bg);display:flex;flex-direction:column;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}
.chp>*{width:100%;max-width:560px;margin:0 auto}
.chhead{display:grid;grid-template-columns:40px 1fr auto;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--line)}
.chtitle{display:flex;align-items:center;gap:10px}.chtitle b{font-size:16px}
.chav{width:40px;height:40px;flex:none;border-radius:50%;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,var(--c-coach),var(--hero1))}
.chav.sm{width:34px;height:34px}
.chlog{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:14px;display:flex;flex-direction:column;gap:8px}
.chday{align-self:center;font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--muted);padding:6px 0 2px}
.chm{position:relative;max-width:85%;padding:9px 12px 18px;border-radius:18px;font-size:15px;line-height:1.45;word-wrap:break-word}
.chm.me{align-self:flex-end;background:var(--c-coach);color:#fff;border-bottom-right-radius:6px;white-space:pre-wrap}
.chm.ai{align-self:flex-start;background:var(--surface);border-bottom-left-radius:6px;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.chm.err{background:color-mix(in srgb,var(--bad) 14%,var(--surface))}
.chm p{margin:0}.chm p+p,.chm ul+p,.chm p+ul{margin-top:6px}.chm ul{margin:0;padding-left:18px}.chm li+li{margin-top:2px}
.cht{position:absolute;right:10px;bottom:3px;font-size:10px;opacity:.6}
.chm.typing{display:flex;gap:4px;padding:14px 14px}.chm.typing i{width:7px;height:7px;border-radius:50%;background:var(--muted);animation:chdot 1s infinite}
.chm.typing i:nth-child(2){animation-delay:.15s}.chm.typing i:nth-child(3){animation-delay:.3s}
@keyframes chdot{0%,60%,100%{opacity:.3;transform:none}30%{opacity:1;transform:translateY(-3px)}}
.chhello{display:flex;gap:10px;align-items:flex-start;padding:14px;border-radius:18px;background:color-mix(in srgb,var(--c-coach) 10%,var(--surface))}.chhello p{margin:4px 0 0;font-size:14px;color:var(--muted)}
.chfoot{padding:8px 12px 10px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px}
.chsugg{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:none}.chsugg .chip{white-space:nowrap;flex:none}
.chform{display:flex;gap:8px;align-items:flex-end}
.chform textarea{flex:1;resize:none;min-height:44px;max-height:120px;padding:11px 14px;border-radius:22px;font:inherit;font-size:16px;line-height:1.35}
.chsend{width:44px;height:44px;flex:none;border-radius:50%;border:0;display:grid;place-items:center;color:#fff;background:var(--c-coach)}.chsend:disabled{opacity:.4}
.chnote{text-align:center;font-size:11px}
.chcard{background:linear-gradient(135deg,color-mix(in srgb,var(--c-coach) 12%,var(--surface)),color-mix(in srgb,var(--hero1) 8%,var(--surface)))}
.chlast{padding:10px 12px;border-radius:12px;background:var(--surface);color:var(--muted)}
`;
document.head.appendChild(css);
window.chatOpen=open;
try{if(S&&typeof render==="function")render(true)}catch(e){}
})();
