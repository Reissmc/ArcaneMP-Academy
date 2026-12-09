const $=s=>document.querySelector(s), content=$("#content");
let state={}, players={players:[],standings:{}}, section="players", mapData="", teachingTarget="";
const send=(name,data={})=>window.callEvent("hrp:"+name,JSON.stringify(data));
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const houseClass=h=>String(h||"").toLowerCase();
function close(){$("#sortingCeremony").classList.add("hidden");send("close");$("#panel").classList.add("hidden");$("#radial").classList.add("hidden");}
function open(which){$("#radial").classList.toggle("hidden",which!=="radial");if(which==="radial")return;$("#panel").classList.remove("hidden");section=which;render();}
function showToast(m){const t=$("#toast");t.textContent=m;t.classList.add("on");setTimeout(()=>t.classList.remove("on"),2800);}

let sortingQuestion = null;
let sortingResult = null;

function closeSorting() {
  $("#sortingCeremony").classList.add("hidden");
  sortingQuestion = null;
  sortingResult = null;
  send("close");
}

function showSortingQuestion(q) {
  if (!q || !Array.isArray(q.answers)) return;
  sortingQuestion = q;
  sortingResult = null;
  $("#panel").classList.add("hidden");
  $("#radial").classList.add("hidden");
  const root = $("#sortingCeremony");
  root.classList.remove("hidden");
  root.innerHTML = `
    <div class="sorting-paper">
      <div class="sorting-ornament">✦ &nbsp; HOGWARTS SCHOOL OF WITCHCRAFT AND WIZARDRY &nbsp; ✦</div>
      <div class="sorting-rule"></div>
      <div class="sorting-kicker">THE CEREMONY OF THE SORTING HAT</div>
      <h1>The Hat is listening...</h1>
      <div class="sorting-progress"><span style="width:${Math.round((q.index+1)/q.total*100)}%"></span></div>
      <div class="sorting-step">QUESTION ${q.index+1} OF ${q.total}</div>
      <h2>${esc(q.prompt)}</h2>
      <div class="sorting-answers">
        ${q.answers.map(a=>`<button class="sorting-answer" data-answer="${esc(a.id)}">${esc(a.label)}</button>`).join("")}
      </div>
      <div class="sorting-foot">There are many paths within a person. Choose the answer that speaks most truly to you.</div>
    </div>`;
  root.querySelectorAll("[data-answer]").forEach(button => {
    button.onclick = () => {
      const answer = button.dataset.answer;
      root.querySelectorAll("button").forEach(b => b.disabled = true);
      send("sorting:answer", { answer, index: q.index });
    };
  });
}

function showSortingResult(data) {
  const house = String(data?.house || "Unknown");
  const allowed = ["Gryffindor","Hufflepuff","Ravenclaw","Slytherin"];
  if (!allowed.includes(house)) return;
  sortingQuestion = null;
  sortingResult = house;
  const root = $("#sortingCeremony");
  $("#panel").classList.add("hidden");
  $("#radial").classList.add("hidden");
  root.classList.remove("hidden");
  root.innerHTML = `
    <div class="sorting-paper sorting-reveal ${house.toLowerCase()}">
      <div class="sorting-ornament">✦ &nbsp; THE SORTING HAT HAS SPOKEN &nbsp; ✦</div>
      <div class="sorting-rule"></div>
      <div class="sorting-kicker">YOUR DESTINY AWAITS</div>
      <div class="sorting-hat-mark">♜</div>
      <h1 class="sorting-house-name">${house.toUpperCase()}</h1>
      <p class="sorting-reveal-copy">A new chapter begins. Your place in Hogwarts has been found.</p>
      <div class="sorting-crest">${house === "Gryffindor" ? "🦁" : house === "Hufflepuff" ? "🦡" : house === "Ravenclaw" ? "🦅" : "🐍"}</div>
      <button class="sorting-finish">ENTER THE GREAT HALL</button>
    </div>`;
  root.querySelector(".sorting-finish").onclick = closeSorting;
}

function showSortingCompleted(data) {
  const house = String(data?.house || "");
  const root = $("#sortingCeremony");
  root.classList.remove("hidden");
  $("#panel").classList.add("hidden");
  $("#radial").classList.add("hidden");
  root.innerHTML = `
    <div class="sorting-paper">
      <div class="sorting-ornament">HOGWARTS SCHOOL OF WITCHCRAFT AND WIZARDRY</div>
      <div class="sorting-rule"></div>
      <div class="sorting-kicker">YOUR CEREMONY IS COMPLETE</div>
      <h1>${esc(house || "Already Sorted")}</h1>
      <p class="sorting-reveal-copy">The Sorting Hat has already chosen your house. Your place at Hogwarts is secure.</p>
      <button class="sorting-finish">RETURN</button>
    </div>`;
  root.querySelector(".sorting-finish").onclick = closeSorting;
}

function render(){
  $("#heading").textContent=({players:"The Great Hall",spellbook:"Spellbook",inventory:"Satchel",map:"Map of the Highlands",floo:"Floo Network",train:"Hogwarts Express",character:"Your Character",ministry:"Ministry of Magic",teaching:"Teaching Hall",points:"House Points"})[section]||"The Academy";
  if(section==="players") renderPlayers();
  else if(section==="spellbook") content.innerHTML=`<div class="grid">${(state.spells||[]).map((s,i)=>`<article class="card"><div class="eyebrow">SPELL SLOT ${i+1}</div><h3>${esc(s.replace(/^Spell_/,""))}</h3><p class="muted">Learned spells are issued by staff and kept on your account.</p></article>`).join("")}</div>`;
  else if(section==="inventory") content.innerHTML=`<div class="card"><h3>Satchel</h3><p class="muted">Persistent game inventory</p>${(state.inventory||[]).map(item=>`<div class="row"><span>${esc(item.name||item.itemId||item.id||"Item")}</span><b>×${esc(item.count||1)}</b></div>`).join("")||"<p class='muted'>Your satchel is empty.</p>"}</div>`;
  else if(section==="map") content.innerHTML=`<div class="card"><div class="actions"><button onclick="send('map')">CAPTURE LOCAL MAP</button></div><p class="muted">The map image is captured around your current location.</p>${mapData?`<img class="mapimg" src="${mapData}">`:"<div class='card muted'>Press Capture Local Map to reveal your surroundings.</div>"}</div>`;
  else if(section==="floo") content.innerHTML=`<div class="grid">${(state.floo||[]).map(x=>`<article class="card"><h3>${esc(x.label)}</h3><p class="muted">Travel through the Floo network.</p><button onclick="send('floo',{id:'${esc(x.id)}'})">TRAVEL</button></article>`).join("")}</div>`;
  else if(section==="train") content.innerHTML=`<div class="grid"><article class="card"><div class="eyebrow">HOGWARTS EXPRESS</div><h3>Journey to the castle</h3><p class="muted">Add your account to the passenger list. At the next Hogsmeade station arrival, registered passengers are sent to Hogwarts.</p><button onclick="send('train')">BOARD THE NEXT TRAIN</button></article><article class="card"><h3>Platform notice</h3><p>The train follows the server timetable. You can keep playing while you wait; the journey arrival will be delivered to your account.</p></article></div>`;
  else if(section==="character") renderCharacter();
  else if(section==="ministry") renderMinistry();
  else if(section==="teaching") renderTeaching();
  else if(section==="points") renderPoints();
}
function renderPlayers(){const houses=["Gryffindor","Hufflepuff","Ravenclaw","Slytherin"];
 content.innerHTML=`<div class="grid">${houses.map(h=>`<article class="card ${houseClass(h)}"><span class="badge"><img src="badges/${houseClass(h)}.svg" alt=""></span><span class="house">${h}</span><div class="row"><span>Students online</span><b>${players.players.filter(p=>p.house===h).length}</b></div><div class="row"><span>House points</span><b>${players.standings?.[h]??0}</b></div></article>`).join("")}</div><div class="card" style="margin-top:14px"><h3>Students and Staff</h3>${players.players.map(p=>`<div class="row playerrow ${esc(p.house||"")}"><span>${esc(p.name||p.account)}</span><b class="${houseClass(p.house)}">${esc(p.house||"Unsorted")}</b></div>`).join("")||"<p class='muted'>No players online.</p>"}</div>`;
}
function renderCharacter(){const c=state.character;if(c)content.innerHTML=`<div class="grid"><article class="card"><div class="eyebrow">CHARACTER RECORD</div><h3>${esc(c.first)} ${esc(c.last)}</h3><p>Age ${esc(c.age)} · ${esc(state.house||"Awaiting Sorting")}</p><p class="muted">Your appearance is saved to this character. House assignment is server-selected at the Sorting Hat.</p><div class="actions"><button onclick="send('sorting')">VISIT THE SORTING HAT</button><button onclick="window.callEvent('hrp:creator:open',null)">EDIT APPEARANCE</button></div></article><article class="card"><h3>Great Hall dining</h3><p class="muted">Use a bench's Sit interaction, then press F to stand. While seated in the Great Hall, a meal restores hunger every few seconds.</p></article></div>`;
 else content.innerHTML=`<div class="card"><div class="eyebrow">FIRST YEAR REGISTER</div><h3>Create your character</h3><p class="muted">Choose a name and age. Your house will be assigned by the Sorting Hat; there is no house picker.</p><label>FIRST NAME</label><input id="first" maxlength="24"><label>SURNAME</label><input id="last" maxlength="24"><label>AGE (11–100)</label><input id="age" type="number" min="11" max="100"><div class="actions"><button onclick="send('character',{first:$('#first').value,last:$('#last').value,age:Number($('#age').value)})">SAVE CHARACTER</button></div></div>`;
}
function renderMinistry(){const cases=state.cases||[];content.innerHTML=`<div class="grid"><div class="card"><div class="eyebrow">MINISTRY OF MAGIC</div><h3>Judicial case office</h3><p class="muted">Submit a roleplay incident for Ministry review. Staff can change the record status.</p><label>ACCUSED ACCOUNT</label><input id="accused" maxlength="64"><label>CASE SUMMARY</label><textarea id="summary" maxlength="500"></textarea><button onclick="send('case',{accused:$('#accused').value,summary:$('#summary').value})">FILE CASE</button></div><div class="card"><h3>${state.staff?'Ministry docket':'Your cases'}</h3>${cases.map(c=>`<div class="card"><b>${esc(c.accused)}</b> · ${esc(c.status)}<p>${esc(c.summary)}</p><small class="muted">Filed by ${esc(c.filedBy)}</small>${state.staff?`<div class="actions"><select id="status-${esc(c.id)}"><option>Open</option><option>Under review</option><option>Resolved</option><option>Dismissed</option></select><button onclick="send('case/update',{id:'${esc(c.id)}',status:$('#status-${esc(c.id)}').value})">UPDATE</button></div>`:""}</div>`).join("")||"<p class='muted'>No cases filed.</p>"}</div></div>`;}
function renderTeaching(){
  const roster=state.teachingRoster||[], current=roster.find(p=>p.account===teachingTarget)||roster[0];
  if(current) teachingTarget=current.account;
  const spellOptions=[["Accio","Spell_Accio"],["Alohomora I","Spell_Alohomora"],["Alohomora II","Spell_Alohomora_L2"],["Alohomora III","Spell_Alohomora_L3"],["Arresto Momentum","Spell_ArrestoMomentum"],["Avada Kedavra","Spell_AvadaKedavra"],["Bombarda","Spell_Expulso"],["Confringo","Spell_Confringo"],["Conjuration","Spell_Conjuration"],["Crucio","Spell_Crucio"],["Depulso","Spell_Depulso"],["Descendo","Spell_Descendo"],["Diffindo","Spell_Diffindo"],["Disillusionment","Spell_Disillusionment"],["Expelliarmus","Spell_Expelliarmus"],["Fiendfyre","Spell_FiendFyre"],["Flipendo","Spell_Flipendo"],["Glacius","Spell_Glacius"],["Imperio","Spell_Imperius"],["Incendio","Spell_Incendio"],["Levioso","Spell_Levioso"],["Lumos","Spell_Lumos"],["Petrificus Totalus","Spell_Petrificus"],["Protego","Spell_Protego"],["Reparo","Spell_Reparo"],["Revelio","Spell_Revelio"],["Basic Cast","Spell_Stupefy"],["Transformation","Spell_Transformation"],["Transformation (Overland)","Spell_TransformationOverland"],["Evanesco","Spell_Vanishment"],["Wingardium Leviosa","Spell_Wingardium"],/* MODSPELLS_V1 */["Tarantallegra","Spell_Tarantallegra"],["Aguamenti","Spell_Aguamenti"],["Obliviate","Spell_Obliviate"],["Apparition","Spell_Apparition"],["Protego Diabolica","Spell_ProtegoDiabolica"],["Protego Maxima","Spell_ProtegoMaxima"],["Avis","Spell_Avis"],["Call the Death","Spell_CallTheDeath"],["Morsmordre","Spell_Morsmordre"],["Ancient Magic Throw","Spell_Oppugno"]];
  content.innerHTML=`<div class="grid"><div class="card teaching-card"><div class="eyebrow">STAFF · SPELL REGISTRY</div><h3>Grant one spell</h3><p class="muted">Only spells listed on a player's account are unlocked. No standard spells are granted automatically.</p><label>ONLINE PLAYER</label><select id="teachingTarget" ${roster.length?"":"disabled"}>${roster.map(p=>`<option value="${esc(p.account)}" ${current&&p.account===current.account?"selected":""}>${esc(p.name)} · ${esc(p.account)}${p.house?" · "+esc(p.house):""}${p.staff?" · Staff":""}</option>`).join("")}</select><label>LESSON SPELL</label><select id="lessonSpell">${spellOptions.map(([label,id])=>`<option value="${id}">${esc(label)}</option>`).join("")}</select><button id="grantSpell" ${current?"":"disabled"}>GRANT SELECTED SPELL</button><p class="muted">A grant is saved server-side and applied when the player joins. Repeated grants do not duplicate it.</p></div><div class="card"><div class="eyebrow">PLAYER RECORD</div><h3>${current?esc(current.name):"No players online"}</h3><p class="muted">${current?`${esc(current.account)}${current.house?" · "+esc(current.house):""}`:"Online players appear here."}</p><div class="grant-list">${current&&current.spells.length?current.spells.map(spell=>`<div class="row"><span>${esc(spell.replace(/^Spell_/,""))}</span><b class="granted">GRANTED</b></div>`).join(""):"<p class='muted'>No spells granted. This player will join with standard spell locks closed.</p>"}</div></div><div class="card"><div class="eyebrow">STAFF TOOL</div><h3>Inventory award</h3><label>ONLINE PLAYER</label><select id="itemTarget" ${roster.length?"":"disabled"}>${roster.map(p=>`<option value="${esc(p.account)}">${esc(p.name)} · ${esc(p.account)}</option>`).join("")}</select><label>GAME ITEM ID</label><input id="itemId" placeholder="e.g. Edurus"><label>COUNT (1–20)</label><input id="count" type="number" min="1" max="20" value="1"><button id="giveItem" ${current?"":"disabled"}>GIVE ITEM</button></div></div>`;
  if(current){
    $("#teachingTarget").onchange=()=>{teachingTarget=$("#teachingTarget").value;renderTeaching();};
    $("#grantSpell").onclick=()=>send("spell",{account:teachingTarget,spell:$("#lessonSpell").value});
    $("#giveItem").onclick=()=>send("item",{account:$("#itemTarget").value,itemId:$("#itemId").value,count:Number($("#count").value)});
  }
}
function renderPoints(){content.innerHTML=`<div class="grid"><div class="card"><h3>Award or deduct points</h3><label>HOUSE</label><select id="house">${["Gryffindor","Hufflepuff","Ravenclaw","Slytherin"].map(h=>`<option>${h}</option>`)}</select><label>POINTS (positive adds, negative removes)</label><input id="delta" type="number" min="-1000" max="1000"><label>BEHAVIOUR / REASON</label><textarea id="reason" maxlength="180"></textarea><button onclick="send('points',{house:$('#house').value,delta:Number($('#delta').value),reason:$('#reason').value})">RECORD POINTS</button></div><div class="card"><h3>Current standings</h3>${["Gryffindor","Hufflepuff","Ravenclaw","Slytherin"].map(h=>`<div class="row ${houseClass(h)}"><span class="house">${h}</span><b>${players.standings?.[h]??state.standings?.[h]??0}</b></div>`).join("")}</div></div>`;}
$("#close").onclick=close;
document.addEventListener("click",e=>{const t=e.target.closest("[data-tab]");if(t)open(t.dataset.tab);const r=e.target.closest("[data-page]");if(r)open(r.dataset.page);});
window.addEventListener("keydown",e=>{if(e.key==="Escape")close();});

window.addEventListener("hrp:sorting-question", e => showSortingQuestion(e.detail));
window.addEventListener("hrp:sorting-result", e => showSortingResult(e.detail));
window.addEventListener("hrp:sorting-completed", e => showSortingCompleted(e.detail));
window.addEventListener("hrp:open",e=>open(e.detail.section));
window.addEventListener("hrp:close-ui",()=>{$("#panel").classList.add("hidden");$("#radial").classList.add("hidden");$("#sortingCeremony").classList.add("hidden");});
window.addEventListener("hrp:state",e=>{state=e.detail||{};for(const b of document.querySelectorAll(".staff"))b.classList.toggle("hidden",!state.staff);$("#hungerText").textContent=Math.round(state.hunger||0)+"%";$("#hungerBar").style.width=Math.max(0,Math.min(100,state.hunger||0))+"%";$("#clock").textContent=state.schedule?.clock||"--:--";$("#currentPeriod").textContent=state.schedule?.current||"—";$("#nextPeriod").textContent=state.schedule?.next||"—";$("#spellslots").innerHTML=(state.spells||[]).slice(0,4).map((s,i)=>`<div class="spell">${i+1}<br>${esc(s.replace(/^Spell_/,""))}</div>`).join("");if(!$("#panel").classList.contains("hidden"))render();});
window.addEventListener("hrp:players",e=>{players=e.detail||players;if(section==="players"&&!$("#panel").classList.contains("hidden"))renderPlayers();});
window.addEventListener("hrp:notice",e=>showToast(e.detail?.message||"The request was received."));
window.addEventListener("hrp:health",e=>{const d=e.detail||{},pct=d.maxHealth?Math.round(d.health/d.maxHealth*100):0;$("#healthText").textContent=pct+"%";$("#healthBar").style.width=Math.max(0,Math.min(100,pct))+"%";});
window.addEventListener("hrp:map-image",e=>{mapData=e.detail||"";if(section==="map")render();});
window.addEventListener("hrp:spell-slots",e=>{$("#spellslots").innerHTML=(e.detail||[]).slice(0,4).map((s,i)=>`<div class="spell">${i+1}<br>${esc(s||"Empty")}</div>`).join("");});
window.addEventListener("hrp:creator-finished",e=>{showToast(e.detail?.saved?"Appearance saved.":"Appearance changes cancelled.");send("request");});
window.addEventListener("hrp:creator-schema",e=>{const cats=e.detail?.categories||{};const rows=Object.entries(cats).filter(([,v])=>Array.isArray(v.options)&&v.options.length).map(([name,v])=>`<label>${esc(name.toUpperCase())}</label><select data-creator-category="${esc(name)}">${v.options.slice(0,100).map(id=>`<option>${esc(id)}</option>`).join("")}</select>`).join("");content.innerHTML=`<div class="card"><h3>Appearance studio</h3><p class="muted">Changes preview live on your character. Preset lists are limited to the first 100 options for readability.</p>${rows}<div class="actions"><button id="creatorSave">SAVE APPEARANCE</button><button id="creatorCancel">CANCEL</button></div></div>`;content.querySelectorAll("[data-creator-category]").forEach(select=>select.onchange=()=>window.callEvent("hrp:creator:patch",JSON.stringify({[select.dataset.creatorCategory]:select.value})));$("#creatorSave").onclick=()=>window.callEvent("hrp:creator:commit",null);$("#creatorCancel").onclick=()=>window.callEvent("hrp:creator:cancel",null);});
window.addEventListener("hrp:points",e=>{if(e.detail){players.standings=players.standings||{};players.standings[e.detail.house]=e.detail.points;if(section==="players"||section==="points")render();}});
open("character");
window.callEvent("hrp:ready",null);
