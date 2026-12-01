import {ingredients,dryIngredients,nutritionTotals,productNutrition,nutritionBasis,ingredientNutrition,dishStyles} from '/recipes.mjs';
import {modes,replacementOptions,quoteMeals,portion,menuNutrition,allMeals,eligibleKeys,dailySlots,servingsAt,mealCost,basketForStore,defaultCalories,macroKeys,macroDistance,inventoryUsage} from '/planner.mjs';
import {usableCatalog,priceLifetime,storeSettings,reprice,mixedQuote,estimatedPrices,macroProgress} from '/shopping.mjs';
import {batchSchedule,splitCookedWeight} from '/batch.mjs';
import {dishVisual} from '/dish-photos.js';
import {openCheckout} from '/checkout.js';
import {favoriteStorageKey,readFavorites} from '/meal-favorites.js';
import {setupPantryDialog} from '/pantry.js';
const $=id=>document.getElementById(id);
const money=k=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:k%100?2:0,maximumFractionDigits:2}).format(k/100);
const digits=n=>new Intl.NumberFormat('ru-RU').format(n);
const text=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const titles={breakfast:'Завтрак',lunch:'Обед',dinner:'Ужин',snack:'Перекус'};
const prefs={meat:'Мясо и птицу',fish:'Рыбу',dairy:'Молочное',egg:'Яйца',gluten:'Пшеницу, рожь и овёс'};
const defaults=['lenta','fix','metro','vkus','five','magnit'];
const state={
  liked:[],disliked:[],maxMinutes:0,noOven:false,chefWish:'',chefEngine:'builtin',seed:1,custom:[],city:'moscow',budget:3500,people:2,days:3,mealsPerDay:3,batchMode:false,calories:null,excluded:[],selected:[...defaults],
  storeChoice:'',shoppingMode:'single',multiStores:[...defaults],cards:[],pantry:{},servings:{},maxOccurrences:0,dishStyle:'any',recentMenus:[],macroGoals:{},accepted:false,view:'menu',day:0,mode:'balanced',catalog:[],sources:[],loading:true,error:false,
  useFavorites:true,favoriteMeals:[],carryPantry:false,usePantry:false,
};
try{
  const currentSettings=localStorage.getItem('yablochkovo-settings');
  const v=JSON.parse(currentSettings??localStorage.getItem('v-menu-settings')??'null');
  if(v){
    for(const key of ['liked','disliked']) if(Array.isArray(v[key])) state[key]=v[key].filter(k=>Object.hasOwn(ingredients,k));
    if([0,15,25,40,60].includes(v.maxMinutes)) state.maxMinutes=v.maxMinutes;
    state.noOven=v.noOven===true;
    if(typeof v.chefWish==='string') state.chefWish=v.chefWish.slice(0,300);
    if(v.chefEngine==='ollama') state.chefEngine=v.chefEngine;
    if(Number.isSafeInteger(v.seed)) state.seed=v.seed;
    for(const key of macroKeys){
      const grams=v.macroGoals?.[key];
      if(Number.isSafeInteger(grams) && grams>0 && grams<=2000) state.macroGoals[key]=grams;
    }
    if(Array.isArray(v.recentMenus)) state.recentMenus=v.recentMenus.filter(Array.isArray).slice(-3)
      .map(menu=>menu.filter(name=>typeof name==='string').slice(0,35));
    if(Number.isInteger(v.maxOccurrences) && v.maxOccurrences>=0 && v.maxOccurrences<=7) state.maxOccurrences=v.maxOccurrences;
    if(Object.hasOwn(dishStyles,v.dishStyle)) state.dishStyle=v.dishStyle;
    if(['moscow','petersburg'].includes(v.city)) state.city=v.city;
    if(Number.isInteger(v.budget)&&v.budget>=100&&v.budget<=100000) state.budget=v.budget;
    if(Number.isInteger(v.calories) && v.calories>=300 && v.calories<=6000) state.calories=v.calories;
    if([1,2,3,4].includes(v.people)) state.people=v.people;
    if([1,3,5,7].includes(v.days)) state.days=v.days;
    if([3,4,5].includes(v.mealsPerDay)) state.mealsPerDay=v.mealsPerDay;
    state.batchMode=v.batchMode===true;
    state.useFavorites=v.useFavorites!==false;
    if(Array.isArray(v.excluded)) state.excluded=v.excluded.filter(x=>Object.hasOwn(prefs,x));
    if(['menu','basket'].includes(v.view) || state.batchMode && v.view==='batch') state.view=v.view;
    if(v.edition>=6){
      state.storeChoice=defaults.includes(v.storeChoice)?v.storeChoice:'';
      if(v.shoppingMode==='multi') state.shoppingMode='multi';
      if(Array.isArray(v.multiStores)) state.multiStores=defaults.filter(k=>v.multiStores.includes(k));
      state.cards=Array.isArray(v.cards)?v.cards.filter(k=>defaults.includes(k)):[];
      for(const [k,n] of Object.entries(v.pantry??{})) if(Object.hasOwn(ingredients,k) && Number.isSafeInteger(n) && n>0) state.pantry[k]=n;
      state.carryPantry=v.carryPantry===true;
      state.usePantry=state.carryPantry && v.usePantry===true;
      for(const [k,n] of Object.entries(v.servings??{})) if(/^\d+$/.test(k) && Number.isInteger(n) && n>=0 && n<=4) state.servings[k]=n;
      state.accepted=v.accepted===true;
    }else if(v.selected?.length===1 && defaults.includes(v.selected[0])) state.storeChoice=v.selected[0];
    if(v.edition>=5 && Object.hasOwn(modes,v.mode)) state.mode=v.mode;
    if(Number.isInteger(v.day) && v.day>=0 && v.day<state.days) state.day=v.day;
    state.selected=selectedNetworks();
  }
}catch{}
let current, request=0, recalcFrame;
function preferences(){
  const {catalog,sources,loading,error,custom,favoriteMeals,...options}=state;
  return {...options,edition:6};
}
function writeLocal(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
function readLocal(key){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
function stored(){
  const options=preferences();
  if(state.accepted && saved){
    saved.settings=options;
    writeLocal('yablochkovo-plan-v1',saved);
  }
  writeLocal('yablochkovo-settings',options);
}
let saved=readLocal('yablochkovo-plan-v1');
if(!saved?.plan?.meals?.length || !saved.settings) {saved=null;state.accepted=false;}
let rawCatalog=[], undoEntry=null, unavailable=false, nextExpiry=Infinity;
let checked=readLocal('yablochkovo-checked')??{};
const editedPlans=new Map(), swapHistory=new Map();
let savedMeals=null;
try{savedMeals=JSON.parse(localStorage.getItem('yablochkovo-meals')??'null');}catch{}
function rememberMeals(){
  const choices=Object.fromEntries([...editedPlans].map(([mode,meals])=>[mode,meals.map(m=>m.id)]));
  try{localStorage.setItem('yablochkovo-meals',JSON.stringify({settings:previousSettings,choices}));}catch{}
}
let previousSettings='';
const energyInput=$('calories');
energyInput.value=state.calories??'';
energyInput.addEventListener('input',()=>{
  if(!energyInput.validity.valid) return;
  state.calories=energyInput.value===''?null:energyInput.valueAsNumber;
  schedule();
});
energyInput.addEventListener('change',()=>{if(!energyInput.validity.valid) energyInput.reportValidity();});
const variety=$('variety');
function showVariety(){
  const max=state.maxOccurrences;
  const caption=max===0?'Без ограничения повторов':max===1?'Каждое блюдо один раз за меню':
    'Каждое блюдо до '+max+' раз за меню';
  variety.value=max?8-max:0;
  variety.setAttribute('aria-valuetext',caption);
  $('variety-value').value=caption;
}
showVariety();
variety.oninput=()=>{
  state.maxOccurrences=variety.valueAsNumber?8-variety.valueAsNumber:0;
  showVariety();
  schedule();
};
const styleChoice=$('dish-style');
styleChoice.append(...Object.entries(dishStyles).map(([key,title])=>new Option(title,key)));
styleChoice.value=state.dishStyle;
styleChoice.onchange=()=>{
  state.dishStyle=styleChoice.value;
  schedule();
};
const aria=(a,b)=>String(a===b);
function showFavorites(){
  const favorites=readFavorites();
  $('favorite-setting').hidden=!favorites.size;
  $('use-favorites').checked=state.useFavorites;
  $('favorite-count').textContent='Учитывать любимые блюда ('+digits(favorites.size)+')';
  state.favoriteMeals=state.useFavorites?[...favorites].sort():[];
}
$('use-favorites').onchange=e=>{state.useFavorites=e.target.checked;showFavorites();schedule();};
window.addEventListener('storage',e=>{
  if(e.key!==favoriteStorageKey && e.key!==null || !inPlanner) return;
  showFavorites();
  if(!state.accepted) schedule();
});
window.addEventListener('pageshow',()=>{
  if(!inPlanner) return;
  const before=JSON.stringify(state.favoriteMeals);
  showFavorites();
  if(!state.accepted && JSON.stringify(state.favoriteMeals)!==before) schedule();
});

const openPantryDialog=setupPantryDialog($('inventory-dialog'),(inventory,priority)=>{
  state.pantry=inventory;
  state.carryPantry=Object.keys(inventory).length>0;
  state.usePantry=state.carryPantry && priority;
  state.days=7;
  state.day=0;
  state.view='menu';
  state.accepted=false;
  undoEntry=null;
  state.seed=crypto.getRandomValues(new Uint32Array(1))[0];
  $('days').querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value==='7')));
  showPortions();
  schedule();
});
document.addEventListener('click',e=>{
  if(!e.target.closest('[data-transfer-pantry]')) return;
  const plan=current?.plans[state.mode],estimated={};
  if(plan){
    for(const {key,remaining} of inventoryUsage(plan.quantities,state.pantry)) if(remaining>0) estimated[key]=remaining;
    for(const item of plan.items) if(item.bought>item.needed) estimated[item.ingredient]=(estimated[item.ingredient]??0)+item.bought-item.needed;
  }
  openPantryDialog(state.pantry,state.usePantry,estimated);
});
function setupChoices(){
  for(const [key,values] of Object.entries({people:[1,2,3,4],days:[1,3,5,7],mealsPerDay:[3,4,5]})){
    $(key).innerHTML=values.map(n=>'<button type="button" data-value="'+n+'" aria-pressed="'+aria(state[key],n)+'">'+n+'</button>').join('');
    $(key).addEventListener('click',e=>{
      const t=e.target.closest('button'); if(!t) return;
      if(key==='mealsPerDay' && state[key]!==Number(t.dataset.value)) state.servings={};
      state[key]=Number(t.dataset.value);
      showPortions();
      state.day=Math.min(state.day,state.days-1);
      $(key).querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===t)));
      schedule();
    });
  }
  $('preferences').innerHTML=Object.entries(prefs).map(([key,name])=>'<button type="button" data-value="'+key+'" aria-pressed="'+state.excluded.includes(key)+'">'+name+'</button>').join('');
  $('preferences').addEventListener('click',e=>{
    const b=e.target.closest('button'); if(!b) return;
    const k=b.dataset.value;
    state.excluded=state.excluded.includes(k)?state.excluded.filter(x=>x!==k):[...state.excluded,k];
    b.setAttribute('aria-pressed',String(state.excluded.includes(k)));schedule();
  });
}
function syncBudget(){
  $('budget').value=state.budget;
  $('range').value=Math.max(300,Math.min(12000,state.budget));
}
$('budget').addEventListener('input',e=>{
  const n=e.target.valueAsNumber;
  if(n<100||n>100000||!Number.isInteger(n)) return;
  state.budget=n; $('range').value=Math.max(300,Math.min(12000,n));schedule();
});
$('budget').addEventListener('change',e=>{
  const n=e.target.valueAsNumber;
  const next=Number.isFinite(n)?Math.max(100,Math.min(100000,Math.round(n))):state.budget;
  const changed=next!==state.budget;
  state.budget=next;
  syncBudget();
  if(changed) schedule();
});
$('range').addEventListener('input',e=>{state.budget=Number(e.target.value);$('budget').value=state.budget;schedule();});
$('city').value=state.city;
$('city').addEventListener('change',e=>{
  state.city=e.target.value;rawCatalog=[];state.catalog=[];state.sources=[];state.day=0;load();
});
function detectExpiry(){
  const now=Date.now();
  nextExpiry=Infinity;
  for(const entry of rawCatalog) for(const p of Object.values(entry.byIngredient).flat()){
    const stamp=p.referenceOn?Date.parse(p.referenceOn+'T00:00:00+03:00'):p.checkedAt??entry.checkedAt;
    const expiry=Math.min(stamp+priceLifetime,p.validUntil??Infinity);
    if(expiry>now) nextExpiry=Math.min(nextExpiry,expiry);
  }
}
let syncing=false,finishedSync=null;
async function pollSync(){
  try{
    const info=await (await fetch('/api/local/status')).json();
    $('refresh').disabled=info.updating;
    const phone=$('phone-links');
    if(info.phoneUrls?.length){
      phone.hidden=false;
      const list=phone.querySelector('div');
      if(!list.childElementCount) for(const value of info.phoneUrls){
        const link=document.createElement('a');link.href=value;link.textContent=value;list.append(link);
      }
    }
    $('sync-info').textContent=info.updating?'Сверяем цены. Пока доступны сохранённые.':info.lastResult?.ok===false?'Часть источников недоступна. Сохранённые цены доступны до истечения срока.':'Обновление каждые 12 часов при запущенном приложении.';
    if(!info.updating && (syncing || info.lastResult?.finished && info.lastResult.finished!==finishedSync)) await load();
    if(Date.now()>=nextExpiry){detectExpiry();recalculate();}
    syncing=info.updating;finishedSync=info.lastResult?.finished;
  }catch{$('sync-info').textContent='Нет связи с локальным приложением.';}
}
$('refresh').addEventListener('click',async()=>{
  $('refresh').disabled=true;
  try{await fetch('/api/local/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});}
  finally{await pollSync();}
});
if(location.pathname==='/planner') setInterval(pollSync,5000);
const when=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function selectedNetworks(){
  if(state.shoppingMode==='multi') return [...state.multiStores];
  return state.storeChoice?[state.storeChoice]:[...defaults];
}
function changeShopping(){
  state.accepted=false;
  state.selected=selectedNetworks();
  undoEntry=null;
  showStores();
  stored();
  cancelAnimationFrame(recalcFrame);
  recalculate();
}
$('shopping-settings').onchange=e=>{
  if(e.target.name==='shopping-mode') state.shoppingMode=e.target.value;
  else if(e.target.hasAttribute('data-network')){
    const key=e.target.value;
    state.multiStores=defaults.filter(k=>k===key?e.target.checked:state.multiStores.includes(k));
  }else return;
  changeShopping();
};
$('store-choice').onchange=e=>{
  state.storeChoice=e.target.value;
  changeShopping();
};
function showStores(){
  const select=$('store-choice');
  select.replaceChildren(new Option('Любая сеть',''),...state.sources.map(s=>new Option(s.title+(s.status==='unavailable'?' · нет цен':''),s.key)));
  if(state.sources.length && !state.sources.some(s=>s.key===state.storeChoice)){
    state.storeChoice='';state.selected=selectedNetworks();
  }
  select.value=state.storeChoice;
  const multi=state.shoppingMode==='multi';
  document.querySelectorAll('input[name="shopping-mode"]').forEach(el=>{el.checked=el.value===state.shoppingMode;});
  $('single-choice').hidden=multi;
  $('multi-choice').hidden=!multi;
  $('network-choices').innerHTML=state.sources.map(s=>`<label><input type="checkbox" data-network value="${text(s.key)}" ${state.multiStores.includes(s.key)?'checked':''}><span>${text(s.title)}${s.status==='unavailable'?' · нет цен':''}</span></label>`).join('');
  const conditions=new Map();
  for(const entry of rawCatalog) for(const p of Object.values(entry.byIngredient).flat()){
    if(p.priceCondition) conditions.set(entry.shop.key,p.priceCondition);
  }
  $('cards-owned').innerHTML=Array.from(conditions,([key,label])=>`<label><input type="checkbox" data-card="${text(key)}" ${state.cards.includes(key)?'checked':''}> ${text(label)}</label>`).join('') || 'Скидок по карте в каталоге сейчас нет.';
}
$('cards-owned').onchange=e=>{
  const key=e.target.dataset.card;
  state.cards=e.target.checked?[...new Set([...state.cards,key])]:state.cards.filter(k=>k!==key);
  schedule();
};
function showPortions(){
  const day=$('portion-day'),selected=Math.min(Number(day.value)||0,state.days-1);
  day.replaceChildren(...Array.from({length:state.days},(_,i)=>new Option('День '+(i+1),i)));
  day.value=selected;
  $('portion-slots').innerHTML=dailySlots(state.mealsPerDay).map((slot,i)=>{
    const index=selected*state.mealsPerDay+i;
    return `<label>${titles[slot]} <select data-portions="${index}">${Array.from({length:5},(_,n)=>'<option value="'+n+'" '+(n===servingsAt(state,index)?'selected':'')+'>'+(n?n+' порц.':'Пропустить')+'</option>').join('')}</select></label>`;
  }).join('');
}
$('portion-day').onchange=showPortions;
$('portion-slots').onchange=e=>{
  const key=e.target.dataset.portions, n=Number(e.target.value);
  if(n===state.people) delete state.servings[key]; else state.servings[key]=n;
  schedule();
};
async function load(){
  const own=++request, city=state.city;
  state.loading=true;
  state.error=false;
  stored();
  showStores();
  render();
  $('refresh').disabled=true;
  const endpoint=(params={})=>'/api/catalog?'+new URLSearchParams({city,...params});
  const get=async url=>{
    const response=await fetch(url,{signal:AbortSignal.timeout(145000)});
    if(!response.ok) throw Error('catalog');
    return response.json();
  };
  try{
    const value=await get(endpoint());
    if(own!==request) return;
    rawCatalog=value.catalog;detectExpiry();state.catalog=usableCatalog(rawCatalog,state.cards);state.sources=value.sources;
  }catch{if(own===request) state.error=true;}
  finally{
    if(own===request){state.loading=false;$('refresh').disabled=false;showStores();recalculate();}
  }
}
function schedule(keepMenu=false,chosen=null){
  stored();
  clearMacroCheck();
  cancelAnimationFrame(recalcFrame);
  recalcFrame=requestAnimationFrame(()=>recalculate(keepMenu===true,chosen));
}
let worker=null, revision=0, calculating=false,macroCheck=null,calculationFailed=false;
function clearMacroCheck(){
  macroCheck?.worker?.terminate();
  macroCheck=null;
  $('macro-offer').hidden=true;
}
function recalculate(keepMenu=false,chosen=null){
  clearMacroCheck();
  calculationFailed=false;
  state.catalog=usableCatalog(rawCatalog,state.cards);
  const fields=[state.city,state.budget,state.people,state.days,state.mealsPerDay,state.calories,state.selected,state.excluded,state.liked,state.disliked,state.maxMinutes,state.noOven,state.seed,state.batchMode,state.pantry,state.servings,state.cards];
  if(state.shoppingMode==='multi') fields.push('multi');
  if(state.maxOccurrences) fields.push({maxOccurrences:state.maxOccurrences});
  if(state.dishStyle!=='any') fields.push({dishStyle:state.dishStyle});
  if(state.recentMenus.length) fields.push({recentMenus:state.recentMenus});
  if(state.favoriteMeals.length) fields.push({favoriteMeals:state.favoriteMeals});
  if(state.usePantry) fields.push({usePantry:true});
  if(Object.keys(state.macroGoals).length) fields.push({macroGoals:state.macroGoals});
  const signature=JSON.stringify(fields);
  if(signature!==previousSettings){editedPlans.clear();swapHistory.clear();$('swap-status').textContent='';previousSettings=signature;}
  const version=++revision;
  unavailable=false;
  worker?.terminate();worker=null;calculating=false;
  if(state.accepted && saved){
    const fresh=reprice(saved.plan,state);
    if(fresh && JSON.stringify(fresh.items)!==JSON.stringify(saved.plan.items)){
      saved={...saved,baseline:saved.baseline??saved.plan.cost,plan:fresh};
      writeLocal('yablochkovo-plan-v1',saved);
    }
    unavailable=!fresh;
    current={plans:{[state.mode]:fresh??saved.plan}};
  }else if(!keepMenu) current=null;
  if(!state.catalog.length || !state.selected.length){render();return;}
  calculating=true;render();
  worker=new Worker('/menu-worker.js',{type:'module'});
  worker.onmessage=e=>{
    if(e.data.version!==version) return;
    worker.terminate();worker=null;calculating=false;
    if(e.data.error){calculationFailed=true;render();$('swap-status').textContent='Не удалось рассчитать меню.';return;}
    if(state.accepted && saved){
      current={...e.data.result,plans:{...e.data.result?.plans,[state.mode]:current.plans[state.mode]}};
      render();
    }else{
      current=e.data.result;
      if(chosen){
        const {shop,storeId,selectedStores,shoppingMode,meals}=chosen;
        writeLocal('yablochkovo-macro-choice',{signature,mode:state.mode,plan:{shop,storeId,selectedStores,shoppingMode,meals}});
      }
      const choice=chosen?{signature,mode:state.mode,plan:chosen}:readLocal('yablochkovo-macro-choice');
      if(current && choice?.signature===signature && Object.hasOwn(modes,choice.mode) && Array.isArray(choice.plan?.meals)){
        const opts={...state,mode:choice.mode},found=current.plans[choice.mode];
        const fresh=reprice(choice.plan,opts);
        if(fresh && fresh.cost<=state.budget*100 && (chosen || !found || macroDistance(fresh,opts)<=macroDistance(found,opts))){
          current.plans[choice.mode]=fresh;
        }
      }
      finishCalculation(signature);
    }
  };
  worker.onerror=()=>{if(version===revision){calculating=false;calculationFailed=true;render();$('swap-status').textContent='Не удалось рассчитать варианты меню.';}};
  worker.postMessage({version,settings:state});
}
function matchesSavedSettings(saved,signature){
  if(!saved) return false;
  if(saved===signature) return true;
  if(state.batchMode || state.shoppingMode==='multi' || state.maxOccurrences || state.dishStyle!=='any' || state.recentMenus.length || state.favoriteMeals.length || state.usePantry || Object.keys(state.macroGoals).length) return false;
  const fields=JSON.parse(signature).slice(0,14);
  if(Object.keys(state.pantry).length || Object.keys(state.servings).length || state.cards.length) return false;
  if(saved===JSON.stringify(fields)) return true;
  fields.pop();
  if(saved===JSON.stringify(fields)) return true;
  fields.splice(4,1);
  return state.mealsPerDay===3 && saved===JSON.stringify(fields);
}
function finishCalculation(signature){
  const slots=dailySlots(state.mealsPerDay);
  if(current && savedMeals){
    if(matchesSavedSettings(savedMeals.settings,signature) && savedMeals.choices && typeof savedMeals.choices==='object'){
      for(const [mode,ids] of Object.entries(savedMeals.choices)){
        if(!Object.hasOwn(modes,mode) || !Array.isArray(ids) || ids.length!==state.days*slots.length) continue;
        const base=ids.map((id,i)=>allMeals(state).find(r=>r.id===id && r.slot===slots[i%slots.length]));
        if(base.every(Boolean)) editedPlans.set(mode,base.map(r=>portion(r,state.calories,state.mealsPerDay)));
      }
    }
    savedMeals=null;
  }
  if(current) for(const [mode,meals] of editedPlans){
    const base=current.plans[mode];
    const revised=base && reprice({...base,meals},{...state,mode});
    if(revised && revised.cost<=state.budget*100) current.plans[mode]=revised;
    else editedPlans.delete(mode);
  }
  if(current && !current.plans[state.mode] && !Object.keys(state.macroGoals).length) state.mode=Object.keys(current.plans)[0]??state.mode;
  render();
}
function savePlan(plan){
  const next={plan,baseline:plan.cost,settings:{...preferences(),accepted:true},at:Date.now()};
  if(!writeLocal('yablochkovo-plan-v1',next)){
    $('swap-status').textContent='Браузер не смог сохранить меню.';return false;
  }
  saved=next;state.accepted=true;stored();
  return true;
}
function updatePlanControls(){
  const plan=current?.plans[state.mode], active=state.accepted && saved;
  $('save-plan').hidden=!plan || Boolean(active);
  $('saved-plan').hidden=!saved || Boolean(active);
  $('undo').hidden=!undoEntry || undoEntry.mode!==state.mode || undoEntry.signature!==previousSettings;
  $('remix').textContent=active?'Подобрать новое меню':'Другая подборка';
  $('saved-status').hidden=!active;
  if(active){
    const delta=plan?plan.cost-(saved.baseline??saved.plan.cost):0;
    $('saved-status').textContent=unavailable?'Блюда сохранены. Для части продуктов нет действующей цены. Показан список на момент сохранения.':
      'Сохранённое меню'+(delta?' · корзина '+(delta>0?'стала дороже':'стала дешевле')+' на '+money(Math.abs(delta)):'');
  }
  for(const el of document.querySelectorAll('.settings button,.settings input,.settings select,#city')){
    if(['budget','range','refresh','portion-day'].includes(el.id) || el.hasAttribute('data-card') || el.closest('#shopping-settings')) continue;
    el.disabled=Boolean(active);
  }
}
$('save-plan').onclick=()=>{const p=current?.plans[state.mode];if(p && savePlan(p)) render();};
$('saved-plan').onclick=()=>{
  Object.assign(state,{shoppingMode:'single',multiStores:[...defaults],maxOccurrences:0,dishStyle:'any',recentMenus:[],macroGoals:{},carryPantry:false,usePantry:false},saved.settings,{accepted:true});stored();location.reload();
};
function applyReplacement(i,plan,next){
  if(current?.plans[state.mode]!==plan) return;
  const updated={...plan,...next,estimated:estimatedPrices(next.items,state.sources)};
  undoEntry={mode:state.mode,signature:previousSettings,plan};
  if((state.accepted || !saved) && !savePlan(updated)) return;
  current.plans[state.mode]=updated;editedPlans.set(state.mode,updated.meals);
  rememberMeals();render();
  $('content').querySelector('[data-swap="'+i+'"]')?.focus({preventScroll:true});
  $('swap-status').textContent='Выбрано блюдо «'+updated.meals[i].name+'».';
}
$('undo').onclick=()=>{
  if(!undoEntry || undoEntry.signature!==previousSettings || undoEntry.mode!==state.mode) return;
  const plan=reprice(undoEntry.plan,state);
  if(!plan){$('swap-status').textContent='Для прежнего блюда больше нет действующих цен.';return;}
  if(state.accepted && !savePlan(plan)) return;
  undoEntry=null;current.plans[state.mode]=plan;editedPlans.set(state.mode,plan.meals);
  rememberMeals();render();$('swap-status').textContent='Прежнее блюдо восстановлено.';
};
function blank(title,body,button){
  return `<div class="blank"><h3>${title}</h3><p>${body}</p>${button??''}</div>`;
}
const plural=(n,forms)=>forms[n%100>=11&&n%100<=14?2:n%10===1?0:n%10>1&&n%10<5?1:2];
const formatQuantity=(n,unit)=>unit==='г'&&n>=1000?(n/1000).toLocaleString('ru-RU',{maximumFractionDigits:3})+' кг':digits(n)+' '+unit;
function purchaseGroups(items){
  const groups=new Map();
  for(const p of items){
    const key=p.shop+':'+(p.storeId??'');
    if(!groups.has(key)){
      const title=state.sources.find(s=>s.key===p.shop)?.title??p.shop;
      groups.set(key,{key,shop:p.shop,title,address:p.storeAddress,items:[]});
    }
    groups.get(key).items.push(p);
  }
  return [...groups.values()];
}
function planStoreLabel(plan){
  if(plan.shoppingMode!=='multi') return state.sources.find(s=>s.key===plan.shop)?.title??plan.shop;
  const groups=purchaseGroups(plan.items);
  if(!groups.length) return 'Всё есть дома';
  return groups.length===1?groups[0].title:groups.length+' '+plural(groups.length,['магазин','магазина','магазинов']);
}
function showModes(){
  const busy=calculating || state.loading;
  $('mode-choices').innerHTML=['budget','balanced','protein','quick','veggie','leftovers'].map(key=>{
    const plan=current?.plans[key], active=Boolean(plan && key===state.mode);
    const amount=plan?(plan.estimated?'≈ ':'')+money(plan.cost):busy?'Расчёт…':'Нет варианта';
    return `<button type="button" class="plan-card" data-mode="${key}" aria-pressed="${active}" ${plan?'':'disabled'} title="${modes[key].description}"><span class="plan-label">${modes[key].name}</span><strong>${amount}</strong></button>`;
  }).join('');
}
$('mode-choices').onclick=e=>{
  const key=e.target.closest('button')?.dataset.mode;
  if(!key || key===state.mode || !current?.plans[key]) return;
  state.accepted=false;unavailable=false;state.mode=key;
  stored();render();
  $('mode-choices').querySelector('[data-mode="'+key+'"]').focus({preventScroll:true});
};
function render(){
  updatePlanControls();
  showModes();
  showMacroGoals(current?.plans[state.mode]);
  // Keep the last result in place while the sliders request a fresh calculation.
  const pending=calculating && !state.accepted && Boolean(current);
  $('content').inert=pending;
  $('mode-choices').inert=pending;
  $('save-plan').disabled=pending;
  $('chef-choice').hidden=state.batchMode;
  $('chef-info').hidden=state.batchMode;
  $('wish-field').hidden=state.batchMode || state.chefEngine!=='ollama';
  const subtitle=`${state.days} ${plural(state.days,['день','дня','дней'])} · ${state.people} ${plural(state.people,['человек','человека','человек'])}`;
  $('subtitle').textContent=subtitle;
  $('settings-overview').textContent=money(state.budget*100)+' · '+subtitle;
  $('base-link').href='/base?city='+state.city;
  const status=$('source-status'), active=state.sources.filter(s=>state.selected.includes(s.key)&&s.status!=='unavailable');

  const selectedSource=state.sources.find(s=>s.key===current?.plans[state.mode]?.shop);
  const dates=[selectedSource?.checkedAt].filter(Boolean);
  const reference=selectedSource?.status==='reference'?selectedSource:null;
  status.dataset.state=reference?'reference':selectedSource?.status==='cached'?'cached':'live';
  status.textContent=state.loading?'Загружаем цены…':reference?`${reference.title} · справочные цены`:dates.length?
    (status.dataset.state==='cached'?'Сохранённые цены · ':'Цены · ')+when.format(Math.min(...dates)):'';
  const plan=current?.plans[state.mode];
  const report=$('inventory-report');
  report.hidden=!plan || !state.carryPantry || !Object.keys(state.pantry).length;
  if(!report.hidden) report.querySelector('ul').innerHTML=inventoryUsage(plan.quantities,state.pantry).map(({key,used,remaining})=>{
    const {name,unit='г'}=ingredients[key];
    return '<li><strong>'+text(name)+'</strong><span>В меню '+formatQuantity(used,unit)+' · останется '+formatQuantity(remaining,unit)+'</span></li>';
  }).join('');
  if(plan?.shoppingMode==='multi'){
    const used=state.sources.filter(s=>plan.items.some(p=>p.shop===s.key));
    const checkedAt=used.map(s=>s.checkedAt).filter(Boolean);
    status.textContent=plan.estimated?'В корзине есть справочные цены':checkedAt.length?'Цены · '+when.format(Math.min(...checkedAt)):'';
    status.dataset.state=plan.estimated?'reference':used.some(s=>s.status==='cached')?'cached':'live';
  }
  const root=$('content');
  $('result-status').textContent=state.loading&&!plan?'Загружаем каталог':plan?
    'Стоимость корзины '+(plan.items.some(p=>p.referenceOn)?'≈ ':'')+money(plan.cost):'Меню пока не подобрано';
  if(!plan && !state.catalog.length && state.loading){root.innerHTML=blank('Загружаем цены','Читаем цены из базы Яблочково.');return;}
  if(!plan && !state.catalog.length){root.innerHTML=blank('Каталог временно недоступен','Попробуйте загрузить базу ещё раз или выберите другой город.','<button type="button" data-action="refresh">Повторить</button>');return;}
  if(!plan && state.shoppingMode==='multi' && !state.sources.some(s=>state.selected.includes(s.key))){root.innerHTML=blank('Выберите хотя бы одну сеть','Отметьте магазины в разделе «Где покупать».');return;}
  if(!plan && !active.length){root.innerHTML=blank('Для магазина нет действующих цен','Выберите другую сеть или обновите каталог.');return;}
  if(!plan && calculating){root.innerHTML=blank('Подбираем блюда','Сверяем предпочтения, порции и стоимость упаковок.');return;}
  if(!plan){
    const min=current?.minimum;
    if(current && Object.keys(current.plans).length){
      root.innerHTML=blank('Меню «'+text(modes[state.mode].name)+'» пока не подобрано','Выберите другой вариант выше или измените настройки.');
      return;
    }
    root.innerHTML=min!=null && min>state.budget*100?blank('Бюджета пока не хватает',(current.onlyEstimate?'Справочная оценка от <strong>':'Самая доступная корзина из найденных стоит <strong>')+money(min)+'</strong>.','<button type="button" data-action="raise">Увеличить бюджет</button>')
      :blank('Нужны другие условия',text(current?.reason??'Проверьте выбранный магазин и ограничения.'));
    return;
  }
  const tabs=`<div class="view-tabs" role="group" aria-label="Вид результата">
    <button type="button" data-view="menu" aria-pressed="${aria(state.view,'menu')}">По дням</button>
    ${state.batchMode?`<button type="button" data-view="batch" aria-pressed="${aria(state.view,'batch')}">Заготовки</button>`:''}
    <button type="button" data-view="basket" aria-pressed="${aria(state.view,'basket')}">Покупки · ${plan.items.length}</button></div>`;
  const leftover=plan.items.reduce((sum,p)=>sum+(1-p.needed/p.bought)*p.total,0);
  const metrics=state.mode==='leftovers'?' · Остаток продуктов на '+money(Math.round(leftover)):state.mode==='quick'?' · До '+Math.max(...plan.meals.map(m=>m.minutes))+' мин на блюдо':'';
  const update=state.error?'<p>У части магазинов не удалось обновить каталог.</p>':'';
  const priceLabel=unavailable?'Прежняя сумма':plan.estimated?'Ориентировочная стоимость':'Стоимость корзины';
  root.innerHTML=`
    <section class="detail" aria-label="${modes[state.mode].name}">
    <header class="detail-header">
      <div>
        <h2>${text(planStoreLabel(plan))}</h2>
        <div class="plan-total"><strong>${plan.estimated && !unavailable?'≈ ':''}${money(plan.cost)}</strong><span>${priceLabel}</span></div>
        <p>${unavailable?'Нет актуальной цены на весь набор':plan.cost>state.budget*100?'Сверх бюджета '+money(plan.cost-state.budget*100):'Остаток бюджета '+money(state.budget*100-plan.cost)}${metrics}</p>
        ${update}
      </div>
      ${plan.items.length?'<button type="button" class="order-primary" data-order>Заказать продукты</button>':''}
    </header>
    ${tabs}
    <div id="detail-body"></div></section>`;
  renderDetail(plan);
}
function nutritionLine(values){
  const [kcal,protein,fat,carbs]=values;
  const grams=n=>digits(Math.round(n*10)/10)+' г';
  return `<span class="nutrition-values"><b>≈ ${digits(Math.round(kcal))} ккал</b> <span>Белки ${grams(protein)}</span> <span>Жиры ${grams(fat)}</span> <span>Углеводы ${grams(carbs)}</span></span>`;
}
function nutritionSummary(title,values,day=false){
  const basis=Object.keys(state.servings).length?'По одной порции каждого выбранного приёма':'На человека';
  return `<section class="nutrition-summary"><h4>${title}</h4>${nutritionLine(values)} <small>${basis}${day?' · цель '+digits(state.calories??defaultCalories)+' ккал в день':''}</small></section>`;
}
function periodNutrition(values){
  return nutritionSummary('В среднем за день',values.map(total=>total/state.days));
}
const macroNames={protein:'белка',fat:'жиров',carbs:'углеводов'};
function checkMacroBudget(plan){
  if(macroCheck && macroCheck.plan===plan && macroCheck.mode===state.mode) return macroCheck;
  clearMacroCheck();
  const task=new Worker('/menu-worker.js',{type:'module'});
  const check={worker:task,plan,mode:state.mode,offer:null,error:false};
  macroCheck=check;
  function finish(offer,error){
    task.terminate();
    if(check!==macroCheck) return;
    check.worker=null;check.offer=offer;check.error=error;
    showMacroGoals(current?.plans[state.mode]);
  }
  task.onmessage=e=>finish(e.data.result,Boolean(e.data.error));
  task.onerror=()=>finish(null,true);
  task.postMessage({compareBudget:true,settings:state,plan,minimum:current?.minimum,version:revision});
  return check;
}
function showMacroGoals(plan){
  const field=$('macro-goals'),active=Object.keys(state.macroGoals).length>0;
  field.hidden=state.view==='basket' || !plan && !active;
  const status=$('macro-progress'),button=$('macro-offer');
  status.textContent=calculating?'Пересчитываем меню…':'';
  button.hidden=true;
  $('reset-macros').hidden=!active;
  if(field.hidden){clearMacroCheck();return;}
  const rows=macroProgress(plan,state);
  for(const {key,goal,actual} of rows){
    const input=$('goal-'+key),number=$('grams-'+key);
    $('actual-'+key).value=actual===null?'—':digits(actual);
    if(document.activeElement!==number) number.value=goal??'';
    const scale=(state.calories??defaultCalories)/({protein:12,fat:22,carbs:6}[key]);
    input.max=Math.min(2000,Math.ceil(Math.max(scale,(actual??0)*1.4,(goal??0)*1.2)/10)*10);
    input.value=goal??Math.round(actual??0);
    input.setAttribute('aria-valuetext',goal?goal+' г':'Авто');
  }
  if(calculationFailed){status.textContent=plan?'Пересчёт не удался. Показано прежнее меню.':'Пересчёт не удался.';return;}
  if(!active || calculating || !current || unavailable) return;
  const gaps=rows.filter(r=>r.goal && r.gap!==null && Math.abs(r.gap)>1);
  if(plan && !gaps.length){clearMacroCheck();status.textContent='Цели достигнуты с точностью до 1 г/день.';return;}
  if(!plan && current.minimum==null){status.textContent=current.reason||'Не удалось собрать меню с этими настройками.';return;}
  const gapText=gaps.map(r=>macroNames[r.key]+' на '+digits(Math.abs(r.gap))+' г '+(r.gap>0?'меньше':'больше')+' цели').join(', ');
  const lead=plan?'В меню '+gapText+'. ':'Вариант «'+modes[state.mode].name+'» в этом бюджете пока не найден. ';
  const check=checkMacroBudget(plan);
  if(check.worker){status.textContent=lead+'Проверяем другие корзины…';return;}
  if(check.error){status.textContent=lead+'Сравнить другие корзины не удалось.';return;}
  if(!check.offer){status.textContent=lead+'С этими продуктами и ограничениями ближе к цели меню не нашлось.';return;}
  const offer=check.offer,extra=Math.max(0,offer.cost-state.budget*100);
  const macros=macroProgress(offer,state).filter(r=>r.goal).map(r=>digits(r.actual)+' г '+macroNames[r.key]).join(', ');
  status.textContent=lead+'Нашлось '+macros+' в день '+(extra?'за '+(offer.estimated?'≈ ':'')+money(offer.cost)+' (+'+money(extra)+' к бюджету).':'в текущем бюджете.');
  button.textContent=extra?'Принять бюджет '+money(Math.ceil(offer.cost/100)*100):'Выбрать это меню';
  button.hidden=false;
}
$('macro-goals').oninput=e=>{
  const key=e.target.dataset.macro;
  clearMacroCheck();
  if(key){
    $('grams-'+key).value=e.target.valueAsNumber||'';
    e.target.setAttribute('aria-valuetext',e.target.valueAsNumber?e.target.value+' г':'Авто');
  }
  $('macro-progress').textContent=key?'Отпустите ползунок для пересчёта.':'Нажмите Enter или выйдите из поля для пересчёта.';
};
function applyMacroGoals(){
  state.accepted=false;
  undoEntry=null;
  schedule(true);
}
$('macro-goals').onchange=e=>{
  const key=e.target.dataset.macro||e.target.dataset.grams;
  if(!macroKeys.includes(key)) return;
  if(!e.target.validity.valid){e.target.reportValidity();return;}
  if(e.target.valueAsNumber) state.macroGoals[key]=e.target.valueAsNumber;
  else delete state.macroGoals[key];
  applyMacroGoals();
};
$('macro-goals').onkeydown=e=>{if(e.key==='Enter' && e.target.dataset.grams)e.target.blur();};
$('macro-offer').onclick=()=>{
  const offer=macroCheck?.offer;
  if(!offer || calculating || macroCheck.plan!==current?.plans[state.mode] || macroCheck.mode!==state.mode) return;
  state.budget=Math.max(state.budget,Math.ceil(offer.cost/100));
  state.accepted=false;undoEntry=null;
  syncBudget();schedule(true,offer);
};
$('reset-macros').onclick=()=>{
  state.macroGoals={};
  applyMacroGoals();
};
function renderDetail(plan){
  const target=$('detail-body');
  if(!target) return;
  const openMeals=[...target.querySelectorAll('details')].map(el=>el.open);
  if(state.view==='basket'){
    target.innerHTML=renderBasket(plan);
    return;
  }
  const nutrition=menuNutrition(plan.meals,state);
  if(state.view==='batch'){
    const batches=batchSchedule(plan.meals,state.people,state.mealsPerDay,state.servings);
    target.innerHTML=renderBatches(batches)+periodNutrition(nutrition.total);
    return;
  }
  const tabs=Array.from({length:state.days},(_,i)=>`<button type="button" data-day="${i}" aria-pressed="${aria(state.day,i)}">День ${i+1}</button>`).join('');
  const start=state.day*state.mealsPerDay;
  const meals=plan.meals.slice(start,start+state.mealsPerDay);
  const rows=meals.map((m,i)=>{
    const portions=servingsAt(state,start+i);
    if(!portions) return '<div class="meal skipped">'+titles[m.slot]+' · пропущено</div>';
    const contents=Object.entries(m.items).map(([key,n])=>{
      const unit=ingredients[key].unit??'г';
      return `<button type="button" class="ingredient" title="Найти блюдо без ингредиента «${text(ingredients[key].name)}»" data-ingredient="${key}" data-meal="${start+i}">${text(ingredients[key].name)} ${formatQuantity(n*portions,unit)}${dryIngredients.has(key)?' · сухой вес':''}</button>`;
    }).join('');
    const advance=Object.hasOwn(m.items,'beans')?' · заранее замочить и сварить фасоль':'';
    const method=m.method?`<details class="cook"><summary>Как приготовить · ${m.minutes} мин${advance}</summary><p>${text(m.method)}</p></details>`:'';
    return `<article class="meal">${dishVisual(m)}
      <div class="meal-body"><small class="meal-slot">${titles[m.slot]} · ${portionLabel(portions)}</small><h3>${text(m.name)}</h3><div class="meal-nutrition"><small>На порцию</small>${nutritionLine(nutritionTotals(m.items))}</div><div class="dish-ingredients" aria-label="Ингредиенты на ${portionLabel(portions)}">${contents}</div>${method}</div>
      <div class="meal-cost"><b>${money(mealCost(m,plan,portions))}</b><span>Из купленных продуктов</span><button class="swap" type="button" data-swap="${start+i}" aria-label="Заменить блюдо ${text(m.name)}">Заменить</button></div></article>`;
  }).join('');
  target.innerHTML=`<div class="day-tabs" role="group" aria-label="День меню">${tabs}</div><div class="meals">${rows}</div>
    ${nutritionSummary('Итого за день',nutrition.days[state.day],true)}${state.days>1?periodNutrition(nutrition.total):''}`;
  target.querySelectorAll('details').forEach((el,i)=>{if(openMeals[i]) el.open=true;});
}
const cookedWeights=new Map();
try{for(const [key,value] of JSON.parse(sessionStorage.getItem('yablochkovo-cooked-weights')??'[]')) cookedWeights.set(key,value);}catch{}
const portionLabel=n=>n+' '+plural(n,['порция','порции','порций']);
function renderBatches(batches){
  const total=batches.reduce((sum,b)=>sum+b.servings,0);
  const hasRice=batches.some(b=>Object.hasOwn(b.meal.items,'rice'));
  const count=batches.filter(b=>Object.keys(b.cook).length).length;
  return `<div class="batch-plan"><h3>Готовка на выбранные дни</h3>
    <p>${count} ${plural(count,['партия','партии','партий'])} для готовки · ${portionLabel(total)} на весь период. День 1 — день готовки.</p>
    <p>Количество указано для очищенных продуктов и сухих круп. Вода для варки указана отдельно.</p>
    <details class="batch-safety" open><summary>Охлаждение и хранение</summary>
      <p>Разложите готовую еду в неглубокие контейнеры и уберите в холодильник (до 4 °C) или морозилку в течение двух часов. Порции с пометкой «Морозилка» заморозьте в день готовки, размораживайте в холодильнике и разогревайте до горячего состояния по всей порции.</p>
      ${hasRice?'<p>Рис охладите в течение часа. Порции для следующих дней сразу заморозьте. Рис из холодильника используйте в течение 24 часов и разогревайте только один раз.</p>':''}
      <p>Фрукты, хлеб и молочные добавки из колонки «При подаче» храните отдельно по инструкции на упаковке. Разогретые блюда соединяйте с добавками перед едой.</p>
      <a href="https://www.food.gov.uk/safety-hygiene/cooking-your-food" target="_blank" rel="noopener">Правила хранения готовой еды</a>
    </details>
    ${batches.map((batch,i)=>renderBatch(batch,i)).join('')}</div>`;
}
function renderBatch(batch,index){
  const {meal,cook,fresh,water,servings,uses}=batch;
  const key=batch.key+'/'+servings;
  const ingredientsList=items=>Object.entries(items).map(([id,quantity])=>
    `<li><span>${text(ingredients[id].name)}${dryIngredients.has(id)?' · сухой вес':''}</span><strong>${formatQuantity(quantity*servings,ingredients[id].unit??'г')}</strong></li>`).join('');
  const cooking=Object.keys(cook).length>0;
  const slots=dailySlots(state.mealsPerDay);
  const storageRows=uses.map(({index,day,portions,storage})=>{
    const position=index%slots.length,slot=slots[position];
    const time=slots.length===5 && slot==='snack'?'Перекус '+(position===1?1:2):titles[slot];
    return `<li><span>День ${day+1} · ${time}</span><strong>${portionLabel(portions)}</strong><span>${storage}</span></li>`;
  }).join('');
  return `<article class="batch-card"><header>${dishVisual(meal)}<div><h4>${text(meal.name)}</h4><p>${portionLabel(servings)} · На порцию</p>${nutritionLine(nutritionTotals(meal.items))}</div></header>
    <div class="batch-ingredients">
      ${cooking?`<div><h5>На всю партию</h5><ul>${ingredientsList(cook)}${water.map(w=>`<li><span>Вода${w.id?' · '+text(ingredients[w.id].name.toLowerCase()):''}</span><strong>≈ ${formatQuantity(Math.round(w.ml*servings),'мл')}</strong></li>`).join('')}</ul></div>`:''}
      ${Object.keys(fresh).length?`<div><h5>При подаче</h5><ul>${ingredientsList(fresh)}</ul><p>На порцию · ${Object.entries(fresh).map(([id,q])=>text(ingredients[id].name)+' '+formatQuantity(q,ingredients[id].unit??'г')).join(' · ')}</p></div>`:''}
    </div>
    <details class="cook" open><summary>${cooking?'Как приготовить партию':'Как собрать порции'}</summary>
      <p>${text(meal.method)}</p>${cooking?'<p>Если партия не помещается в кастрюлю, разделите все количества в одинаковой пропорции и сварите за несколько заходов.</p>':''}
    </details>
    ${cooking?`<div class="batch-weigh"><label for="batch-weight-${index}">Вес готовой партии без посуды, г</label>
      <input id="batch-weight-${index}" type="number" min="${servings}" step="1" inputmode="numeric" data-batch-key="${text(key)}" data-servings="${servings}" value="${cookedWeights.get(key)??''}">
      <output for="batch-weight-${index}" aria-live="polite">${weightLabel(cookedWeights.get(key),servings)}</output></div>`:''}
    <details class="batch-containers"><summary>${cooking?'Разложить по контейнерам':'Разложить по дням'}</summary><ul>${storageRows}</ul></details></article>`;
}
function weightLabel(value,servings){
  const split=splitCookedWeight(value,servings);
  if(!split) return 'Взвесьте готовую еду, чтобы узнать вес одной порции.';
  const {grams,remainder}=split;
  return remainder
    ?`${portionLabel(remainder)} по ${digits(grams+1)} г, ${portionLabel(servings-remainder)} по ${digits(grams)} г.`
    :`${portionLabel(servings)} по ${digits(grams)} г.`;
}
$('content').addEventListener('input',event=>{
  const input=event.target;
  if(!input.dataset.batchKey) return;
  const value=input.valueAsNumber;
  if(input.value && input.validity.valid) cookedWeights.set(input.dataset.batchKey,value);
  else cookedWeights.delete(input.dataset.batchKey);
  try{sessionStorage.setItem('yablochkovo-cooked-weights',JSON.stringify([...cookedWeights].slice(-30)));}catch{}
  input.nextElementSibling.textContent=weightLabel(value,Number(input.dataset.servings));
});
const batchToggle=$('batch-mode');
batchToggle.checked=state.batchMode;
batchToggle.onchange=()=>{
  state.batchMode=batchToggle.checked;
  state.view=state.batchMode?'batch':'menu';
  schedule();
};
const delivery={
  lenta:'https://lenta.com/',five:'https://5ka.ru/catalog/',magnit:'https://magnit.ru/catalog',
  vkus:'https://vkusvill.ru/',fix:'https://fix-price.com/catalog/produkty-i-napitki',
  metro:'https://online.metro-cc.ru/',lavka:'https://lavka.yandex.ru/',
};
const basketProducts=new Map(), shoppingLists=new Map();
const cartStores={lenta:'Лента',vkus:'ВкусВилл'};
function lineKey(p){return [state.city,state.seed,p.shop,p.storeId??'',p.id,p.bought].join(':');}
function basketLines(items,checkable=false){
  return items.map(p=>{
    basketProducts.set(p.shop+':'+p.id+':'+(p.storeId??''),p);
    const need=formatQuantity(p.needed,p.unit);
    const extra=p.bought>p.needed?' · останется '+formatQuantity(p.bought-p.needed,p.unit):'';
    const quantity=p.isWeight?formatQuantity(p.bought,'г'):p.qty+' уп. × '+formatQuantity(p.size,p.unit);
    const icon=p.image && /^https:\/\//.test(p.image)?'<img loading="lazy" src="'+text(p.image)+'" alt="">':'<span class="product-placeholder" aria-hidden="true"></span>';
    const href='/product?'+new URLSearchParams({city:state.city,shop:p.shop,id:p.id,...(p.storeId?{storeId:p.storeId}:{})});
    const mark=checkable?`<label class="tick"><input type="checkbox" data-bought="${text(lineKey(p))}" ${checked[lineKey(p)]?'checked':''} aria-label="Куплено: ${text(p.name)}"></label>`:icon;
    return `<div class="basket-product">${mark}<div><a data-product="${p.id}" data-shop="${text(p.shop)}" data-store="${p.storeId??''}" href="${text(href)}">${text(p.name)}</a><small>${quantity} · нужно ${need}${extra}${p.storeAddress?' · '+text(p.storeAddress):''}${p.priceCondition?' · '+text(p.priceCondition):''}${p.referenceOn?' · справочная цена':''}</small></div><strong>${money(p.total)}</strong></div>`;
  }).join('');
}
function shopActions(shop,items,listKey){
  shoppingLists.set(listKey,items);
  const canTransfer=!unavailable && items.length && Object.hasOwn(cartStores,shop);
  const transfer=canTransfer?`<button type="button" data-cart="${listKey}" data-retailer="${shop}">Проверить и заказать</button>`:'';
  return `<div class="shop-actions">${transfer}<a href="${delivery[shop]}" target="_blank" rel="noopener">Открыть магазин</a>${items.length?`<button type="button" data-copy="${listKey}">Скопировать список</button>`:''}</div>`;
}
function renderBasket(plan){
  basketProducts.clear();shoppingLists.clear();
  const groups=purchaseGroups(plan.items);
  const alternatives=state.sources.map(shop=>{
    const store=state.catalog.find(entry=>entry.shop.key===shop.key)??{shop,byIngredient:{}};
    return {store,...basketForStore(plan,store)};
  })
    .sort((a,b)=>a.missing.length-b.missing.length || a.cost-b.cost);
  shoppingLists.set('all',plan.items);
  const comparisonCatalog=plan.shoppingMode==='multi'?state.catalog.filter(s=>plan.selectedStores.includes(s.shop.key)):state.catalog;
  const mixed=mixedQuote(plan,comparisonCatalog);
  const savings=plan.cost-mixed.cost;
  const networks=new Set(mixed.items.map(p=>p.shop));
  const names=[...networks].map(key=>state.sources.find(s=>s.key===key)?.title??key).join(', ');
  const mixDetails=!unavailable && !mixed.missing.length && savings>0 && networks.size>1?
    `<details class="store-comparison"><summary>В ${networks.size} сетях ≈ на ${money(savings)} дешевле</summary><p>${text(names)} · без доставки. ${money(mixed.cost)}</p>${[...networks].map(key=>'<h4>'+text(state.sources.find(s=>s.key===key)?.title??key)+'</h4>'+basketLines(mixed.items.filter(p=>p.shop===key))).join('')}</details>`:'';
  const pantryKeys=[...new Set([...Object.keys(plan.quantities),...Object.keys(state.pantry)])];
  const pantry=`<details class="pantry"><summary>Есть дома</summary><form id="pantry-form"><p>Укажите запас до очистки и готовки.</p>${pantryKeys.map(k=>`<label>${text(ingredients[k].name)} · ${ingredients[k].unit??'г'} <input name="${k}" type="number" min="0" max="1000000" step="1" inputmode="numeric" placeholder="0" value="${state.pantry[k]??''}"></label>`).join('')}<button>Пересчитать покупки</button></form></details>`;
  const estimate=(items,cost)=>(estimatedPrices(items,state.sources)?'≈ ':'')+money(cost);
  return pantry+(plan.items.length?'':'<p class="basket-caption">Все ингредиенты есть дома.</p>')+'<div class="basket">'+groups.map(({key,shop,title,address,items})=>
    `<section class="basket-group"><h4><span>${text(title)}</span><span>${estimate(items,items.reduce((sum,p)=>sum+p.total,0))}</span></h4>
    ${address?'<small>'+text(address)+'</small>':''}${shopActions(shop,items,'selected-'+key)}${basketLines(items,true)}</section>`).join('')+
    '</div><div class="basket-summary"><span>Вся корзина</span><span>'+estimate(plan.items,plan.cost)+'</span></div>'+
    mixDetails+'<details class="comparison-list"><summary>Сравнить магазины</summary><p class="basket-caption">Те же ингредиенты и нужное количество. Марки и фасовки могут отличаться.</p>'+
    alternatives.map(({store,items,missing,cost,address})=>`<details class="store-comparison"><summary><span>${text(store.shop.title)}</span><span>${!items.length?'Нет цен':missing.length?'Неполная корзина':estimate(items,cost)}</span></summary>
    ${missing.length?'<p>Без цены: '+missing.map(k=>text(ingredients[k].name)).join(', ')+'. '+(items.length?'Доступные позиции — '+estimate(items,cost)+'.':'')+'</p>':''}
    ${address?'<p>'+text(address)+'</p>':''}${shopActions(store.shop.key,items,'compare-'+store.shop.key)}${basketLines(items)}</details>`).join('')+
    '</details><div class="shop-actions"><button type="button" data-copy="all">Скопировать общий список</button>'+
    (plan.items.length?'<button type="button" data-share>Поделиться ссылкой</button>':'')+
    '<button type="button" data-transfer-pantry>Перенести остатки</button><button type="button" data-download>Скачать меню и список</button></div>';
}
function orderMenu(button){
  const plan=current.plans[state.mode], items=plan.items.filter(p=>!checked[lineKey(p)]);
  const pending=new Set(items.map(p=>p.ingredient)), target=button.dataset.retailer;
  const candidates=[];
  for(const [key,title] of Object.entries(cartStores)){
    if(!items.length || target && key!==target) continue;
    const store=state.catalog.find(s=>s.shop.key===key);
    let lines=button.dataset.cart?shoppingLists.get(button.dataset.cart)?.filter(p=>pending.has(p.ingredient)):null;
    if(!lines){
      lines=!unavailable && items.every(p=>p.shop===key)?items:store?basketForStore({items},store).items:[];
    }
    const quoted=new Set(lines.map(p=>p.ingredient));
    candidates.push({key,title,items:lines,cost:lines.reduce((sum,p)=>sum+p.total,0),
      missing:items.filter(p=>!quoted.has(p.ingredient)).map(p=>({ingredient:p.ingredient,name:ingredients[p.ingredient].name,needed:p.needed}))});
  }
  candidates.sort((a,b)=>a.missing.length-b.missing.length || Number(b.key===plan.shop)-Number(a.key===plan.shop)
    || Number(b.key==='lenta')-Number(a.key==='lenta'));
  const dishes=new Map(items.map(p=>[p.ingredient,new Set()]));
  for(const [index,meal] of plan.meals.entries()){
    if(servingsAt(state,index)) for(const key of Object.keys(meal.items)) dishes.get(key)?.add(meal.name);
  }
  openCheckout({candidates,city:state.city,cards:state.cards,planCost:items.reduce((sum,p)=>sum+p.total,0),
    budget:state.budget*100,needsShopping:items.length>0,money,formatQuantity,text,dishes});
}
function downloadMenu(plan){
  const items=purchaseGroups(plan.items).map(group=>'<h2>'+text(group.title)+(group.address?' · '+text(group.address):'')+'</h2>'+group.items.map(p=>`<label><input type="checkbox" ${checked[lineKey(p)]?'checked':''}> ${text(p.name)} — ${p.isWeight?formatQuantity(p.bought,'г'):p.qty+' уп. × '+formatQuantity(p.size,p.unit)} · ${money(p.total)}</label>`).join('')).join('');
  const nutrition=menuNutrition(plan.meals,state);
  const meals=nutrition.days.map((values,day)=>{
    const start=day*state.mealsPerDay;
    const dishes=plan.meals.slice(start,start+state.mealsPerDay).map((m,slot)=>{
      const portions=servingsAt(state,start+slot);
      if(!portions) return '<p>'+titles[m.slot]+' · пропущено</p>';
      const ingredientsList=Object.entries(m.items).map(([k,n])=>text(ingredients[k].name)+' '+formatQuantity(n*portions,ingredients[k].unit??'г')).join(', ');
      return '<h3>'+titles[m.slot]+' · '+text(m.name)+'</h3><p>На порцию · '+nutritionLine(nutritionTotals(m.items))+'</p><p>'+portions+' порц. · '+ingredientsList+'</p><p>'+text(m.method)+'</p>';
    }).join('');
    return '<h2>День '+(day+1)+'</h2>'+dishes+nutritionSummary('Итого за день',values,true);
  }).join('')+(state.days>1?periodNutrition(nutrition.total):'');
  const store=planStoreLabel(plan);
  const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Моё меню · Яблочково</title><style>body{font:17px/1.5 system-ui;max-width:48rem;margin:auto;padding:1rem;color:#24271e}label{display:block;padding:.6rem 0;border-bottom:1px solid #ddd}label:has(:checked){text-decoration:line-through}input{width:1.2rem;height:1.2rem}h2{margin-top:2rem}</style><h1>Покупки · '+text(store)+'</h1><p>Оценка на момент сохранения: '+money(plan.cost)+'</p>'+items+meals+'</html>';
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='Яблочково — меню и покупки.html';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function copyBasket(button){
  const items=shoppingLists.get(button.dataset.copy);
  if(!items?.length) return;
  const groups=purchaseGroups(items);
  const value=groups.map(group=>{
    const heading=groups.length>1?group.title+(group.address?' · '+group.address:'')+'\n':'';
    const lines=group.items.map(p=>p.name+' — '+(p.isWeight?formatQuantity(p.bought,'г'):p.qty+' уп. × '+formatQuantity(p.size,p.unit)));
    return heading+lines.join('\n');
  }).join('\n\n');
  try{
    await navigator.clipboard.writeText(value);
    $('swap-status').textContent='Список покупок скопирован.';
  }catch{const area=document.createElement('textarea');area.value=value;area.readOnly=true;area.setAttribute('aria-label','Список для копирования');$('swap-status').replaceChildren(area);area.select();}
}
const shareDialog=$('share-dialog'),shareUrl=$('share-url'),shareStatus=$('share-status'),shareCopy=$('share-copy'),shareLabel=$('share-url-label');
let shareMessage='',shareRequest=0;
async function shareBasket(){
  const items=shoppingLists.get('all');
  if(!items?.length) return;
  const request=++shareRequest;
  shareUrl.value='';shareLabel.hidden=shareCopy.hidden=true;
  shareStatus.textContent='Создаём ссылку…';
  shareDialog.showModal();
  try{
    const response=await fetch('/api/list/share',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      items:purchaseGroups(items).flatMap(group=>group.items.map(p=>({name:p.name,store:group.title,checked:Boolean(checked[lineKey(p)]),
        quantity:p.isWeight?formatQuantity(p.bought,'г'):p.qty+' уп. × '+formatQuantity(p.size,p.unit)}))),
    })});
    const result=await response.json();
    if(!response.ok) throw Error(result.error||'Не удалось создать ссылку.');
    if(request!==shareRequest || !shareDialog.open) return;
    shareUrl.value=result.url;
    shareMessage=result.lan?'Ссылка действует 7 дней. Получатель должен быть в той же сети Wi-Fi, пока Яблочково запущено.':
      'Ссылка открывается на этом компьютере. Для доступа с телефона подключите компьютер и телефон к одной сети Wi-Fi и создайте ссылку снова.';
    shareStatus.textContent=shareMessage;
    shareLabel.hidden=shareCopy.hidden=false;
  }catch(err){
    if(request===shareRequest && shareDialog.open) shareStatus.textContent=err.message;
  }
}
shareCopy.onclick=async()=>{
  try{await navigator.clipboard.writeText(shareUrl.value);shareStatus.textContent='Ссылка скопирована. '+shareMessage;}
  catch{shareUrl.focus();shareUrl.select();shareStatus.textContent='Скопируйте выделенную ссылку. '+shareMessage;}
};
$('content').addEventListener('change',e=>{
  const key=e.target.dataset.bought;
  if(!key) return;
  if(e.target.checked) checked[key]=true;else delete checked[key];
  writeLocal('yablochkovo-checked',checked);
});
$('content').addEventListener('submit',e=>{
  if(e.target.id!=='pantry-form') return;
  e.preventDefault();
  const plan=current?.plans[state.mode];
  for(const [k,q] of new FormData(e.target)){
    if(Number(q)>0) state.pantry[k]=Number(q);else delete state.pantry[k];
  }
  if(plan && !state.accepted){
    if(!saved) savePlan(plan);
    else {
      const refreshed=reprice(plan,state);
      if(refreshed){
        stored();current.plans[state.mode]=refreshed;
        editedPlans.set(state.mode,refreshed.meals);render();return;
      }
    }
  }
  schedule();
});
const ingredientDialog=$('ingredient-editor');
function chooseReplacement(index,trigger,without=null){
  const mode=state.mode,plan=current?.plans[mode];
  if(!plan) return;
  const meal=plan.meals[index], options=storeSettings(state,plan);
  $('ingredient-title').textContent=without?'Блюдо без ингредиента «'+ingredients[without].name+'»':'Заменить блюдо';
  $('ingredient-energy').textContent=meal.name;
  $('ingredient-instructions').textContent=(state.batchMode?'Изменится вся партия. ':'')+'Разница в цене указана для всей корзины.';
  const target=$('ingredient-options');
  target.replaceChildren();
  const choices=replacementOptions(plan,index,options,[],without);
  for(const next of choices){
    const button=document.createElement('button'),delta=next.cost-plan.cost;
    button.textContent=next.meals[index].name+' · '+next.meals[index].minutes+' мин · '+(delta?(delta>0?'+':'−')+money(Math.abs(delta)):'та же цена');
    button.onclick=()=>{ingredientDialog.close();applyReplacement(index,plan,next);};
    target.append(button);
  }
  if(!choices.length) target.textContent='Подходящей замены в выбранном магазине и бюджете нет.';
  if(!without && !state.batchMode && state.chefEngine==='ollama'){
    const button=document.createElement('button');button.textContent='Предложение ИИ-повара';
    button.onclick=()=>{ingredientDialog.close();chefSwap(index,trigger);};target.append(button);
  }
  ingredientDialog.onclose=()=>{if(trigger.isConnected) trigger.focus({preventScroll:true});};
  ingredientDialog.showModal();
}
$('content').addEventListener('click',e=>{
  const link=e.target.closest('a[data-product]');
  if(link && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey){
    e.preventDefault();openProduct(link);return;
  }
  const b=e.target.closest('button');if(!b)return;
  $('swap-status').textContent='';
  if(b.dataset.ingredient){chooseReplacement(Number(b.dataset.meal),b,b.dataset.ingredient);return;}
  if(b.dataset.cart || b.hasAttribute('data-order')){orderMenu(b);return;}
  if(b.hasAttribute('data-download')){downloadMenu(current.plans[state.mode]);return;}
  if(b.hasAttribute('data-share')){shareBasket();return;}
  if(b.dataset.copy){copyBasket(b);return;}
  if(b.dataset.swap!=null){chooseReplacement(Number(b.dataset.swap),b);return;}
  if(b.dataset.view){state.view=b.dataset.view;stored();render();$('content').querySelector('[data-view="'+state.view+'"]')?.focus();return;}
  if(b.dataset.day!=null){
    state.day=Number(b.dataset.day);stored();
    const p=current.plans[state.mode];renderDetail(p);
    $('content').querySelector('[data-day="'+state.day+'"]')?.focus();return;
  }
  if(b.dataset.action==='refresh') load();
  if(b.dataset.action==='raise' && current.minimum!=null){state.budget=Math.ceil(current.minimum/100);syncBudget();schedule();}
});
function openProduct(link){
  const p=basketProducts.get(link.dataset.shop+':'+link.dataset.product+':'+link.dataset.store);
  const merchant=state.sources.find(s=>s.key===link.dataset.shop);
  if(!p || !merchant) return;
  quickTrigger=link;
  const facts=productNutrition(p);
  quickBody(p,merchant,facts?.values,facts?.basis,p.checkedAt);
  productDialog.showModal();
}

const tasteKeys=Object.keys(ingredients).sort((a,b)=>ingredients[a].name.localeCompare(ingredients[b].name,'ru'));
$('taste-key').replaceChildren(...tasteKeys.map(k=>new Option(ingredients[k].name,k)));
function showTastes(){
  $('taste-list').innerHTML=['liked','disliked'].flatMap(group=>state[group].map(k=>'<button data-remove="'+k+'" title="Снять предпочтение">'+(group==='liked'?'Люблю':'Не ем')+' · '+text(ingredients[k].name)+' ×</button>')).join('');
}
function setTaste(k,group){
  state.liked=state.liked.filter(x=>x!==k);state.disliked=state.disliked.filter(x=>x!==k);
  if(group) state[group].push(k);
  showTastes();schedule();
}
$('like').onclick=()=>setTaste($('taste-key').value,'liked');
$('avoid').onclick=()=>setTaste($('taste-key').value,'disliked');
$('taste-list').onclick=e=>{const k=e.target.closest('button')?.dataset.remove;if(k)setTaste(k,null);};
$('max-minutes').value=state.maxMinutes;
$('max-minutes').onchange=e=>{state.maxMinutes=Number(e.target.value);schedule();};
$('remix').onclick=()=>{
  const meals=current?.plans[state.mode]?.meals;
  if(meals){
    const names=meals.filter((_,i)=>servingsAt(state,i)>0).map(m=>m.name);
    state.recentMenus=[...state.recentMenus.slice(-2),[...new Set(names)]];
  }
  state.accepted=false;undoEntry=null;state.seed=crypto.getRandomValues(new Uint32Array(1))[0];schedule();
};
$('no-oven').checked=state.noOven;
$('no-oven').onchange=e=>{state.noOven=e.target.checked;schedule();};
$('chef-engine').value=state.chefEngine;
$('chef-wish').value=state.chefWish;
$('chef-wish').oninput=e=>{state.chefWish=e.target.value;stored();};
async function showEngine(){
  state.chefEngine=$('chef-engine').value;stored();
  $('wish-field').hidden=state.batchMode || state.chefEngine!=='ollama';
  if(state.batchMode) return;
  if($('chef-engine').value==='builtin'){$('chef-info').textContent='Конструктор сочетает продукты по кулинарным техникам.';return;}
  $('chef-info').textContent='Ищем модель на этом компьютере…';
  const info=await fetch('/api/chef/model').then(r=>r.json()).catch(()=>({}));
  if($('chef-engine').value==='ollama') $('chef-info').textContent=info.model?'Модель на компьютере: '+info.model:'Запустите Ollama со скачанной моделью или выберите встроенный конструктор. Подробности в README.md.';
}
$('chef-engine').onchange=showEngine;
const activeIdeas=new Set();
async function chefSwap(i,button){
  const mode=state.mode,plan=current?.plans[mode];
  if(!plan || activeIdeas.has(i)) return;
  const key=mode+':'+i,history=swapHistory.get(key)??[plan.meals[i].id];
  activeIdeas.add(i);button.disabled=true;
  try{
    let next;
    const scoped=storeSettings(state,plan);
    $('swap-status').textContent='Локальная модель придумывает рецепт…';
    const groups={};
    for(const s of scoped.catalog) for(const [k,items] of Object.entries(s.byIngredient)) if(items.length) groups[k]=items;
    const response=await fetch('/api/chef',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      keys:eligibleKeys(groups,state),liked:state.liked,wish:state.chefWish,dishStyle:state.dishStyle,noOven:state.noOven,slot:plan.meals[i].slot,maxMinutes:Math.min(state.maxMinutes||90,mode==='quick'?25:90),
      recent:[...plan.meals,...state.custom.slice(-8)].map(m=>m.name).slice(-20)
    })});
    const idea=await response.json();if(!response.ok) throw Error(idea.error||'Не удалось получить рецепт.');
    if(idea.id===plan.meals[i].id) throw Error('Повар повторил это блюдо. Попробуйте запросить другую идею.');
    if(!state.custom.some(m=>m.id===idea.id)) state.custom.push(idea);
    if(current?.plans[mode]!==plan || mode!==state.mode) return;
    const meals=plan.meals.slice();meals[i]=portion(idea,state.calories,state.mealsPerDay);next=quoteMeals(meals,scoped);
    if(!next) throw Error('Подходящая замена в пределах бюджета не найдена.');
    swapHistory.set(key,[...history,next.meals[i].id].slice(-200));
    applyReplacement(i,plan,next);
    $('swap-status').textContent='Идея повара: '+next.meals[i].name+'. Корзина пересчитана.';
  }catch(err){$('swap-status').textContent=err.message;}
  finally{activeIdeas.delete(i);button.disabled=false;}
}
const inPlanner=location.pathname==='/planner';
document.querySelector('.hero').hidden=inPlanner;
$('planner').hidden=!inPlanner;
$('city').closest('label').hidden=!inPlanner;
if(inPlanner){
  $('settings-panel').open=!matchMedia('(max-width:800px)').matches;
  setupChoices();showPortions();showTastes();syncBudget();showEngine();showFavorites();
  fetch('/api/chef/recipes').then(r=>r.json()).then(data=>{if(Array.isArray(data)) state.custom=data;}).catch(()=>{}).finally(()=>{load();pollSync();});
}
