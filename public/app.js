import {ingredients,dryIngredients,nutritionTotals,productNutrition,nutritionBasis,ingredientNutrition} from '/recipes.mjs';
import {modes,replaceMeal,quoteMeals,portion,mealNutrition,allMeals,eligibleKeys,dailySlots,ingredientEdits,mealCost,basketForStore,defaultCalories} from '/planner.mjs';
import {batchSchedule,splitCookedWeight} from '/batch.mjs';
import {dishVisual,paintDishVisuals} from '/dish-photos.js';
const $=id=>document.getElementById(id);
const money=k=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:k%100?2:0,maximumFractionDigits:2}).format(k/100);
const digits=n=>new Intl.NumberFormat('ru-RU').format(n);
const text=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const titles={breakfast:'Завтрак',lunch:'Обед',dinner:'Ужин',snack:'Перекус'};
const prefs={meat:'Мясо и птицу',fish:'Рыбу',dairy:'Молочное',egg:'Яйца',gluten:'Пшеницу и овёс'};
const defaults=['lenta','fix','metro','vkus','five','magnit'];
const state={
  liked:[],disliked:[],maxMinutes:0,noOven:false,chefWish:'',chefEngine:'builtin',seed:1,custom:[],city:'moscow',budget:3500,people:2,days:3,mealsPerDay:3,batchMode:false,calories:null,excluded:[],selected:[...defaults],
  view:'menu',day:0,mode:'budget',catalog:[],sources:[],loading:true,error:false,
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
    if(['moscow','petersburg'].includes(v.city)) state.city=v.city;
    if(Number.isInteger(v.budget)&&v.budget>=100&&v.budget<=100000) state.budget=v.budget;
    if(Number.isInteger(v.calories) && v.calories>=300 && v.calories<=6000) state.calories=v.calories;
    if([1,2,3,4].includes(v.people)) state.people=v.people;
    if([1,3,5,7].includes(v.days)) state.days=v.days;
    if([3,4,5].includes(v.mealsPerDay)) state.mealsPerDay=v.mealsPerDay;
    state.batchMode=v.batchMode===true;
    if(Array.isArray(v.excluded)) state.excluded=v.excluded.filter(x=>Object.hasOwn(prefs,x));
    if(['menu','basket'].includes(v.view) || state.batchMode && v.view==='batch') state.view=v.view;
    if(v.edition>=5 && Object.hasOwn(modes,v.mode)) state.mode=v.mode;
    if(Number.isInteger(v.day) && v.day>=0 && v.day<state.days) state.day=v.day;
    if(Array.isArray(v.selected)){
      const previous=v.selected.map(k=>['market','hyper'].includes(k)?'lenta':k);
      if((v.edition??0)<4 && previous.includes('lenta') && previous.includes('fix')) previous.push('five','magnit');
      state.selected=[...new Set(previous.filter(k=>defaults.includes(k)))];
    }
  }
}catch{}
let current, request=0, recalcFrame;
const stored=()=>{
  const {city,budget,people,days,mealsPerDay,batchMode,calories,excluded,selected,mode,view,day,liked,disliked,maxMinutes,noOven,chefWish,chefEngine,seed}=state;
  try{localStorage.setItem('yablochkovo-settings',JSON.stringify({edition:5,city,budget,people,days,mealsPerDay,batchMode,calories,excluded,selected,mode,view,day,liked,disliked,maxMinutes,noOven,chefWish,chefEngine,seed}));}catch{}
};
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
const aria=(a,b)=>String(a===b);
function setupChoices(){
  for(const [key,values] of Object.entries({people:[1,2,3,4],days:[1,3,5,7],mealsPerDay:[3,4,5]})){
    $(key).innerHTML=values.map(n=>'<button type="button" data-value="'+n+'" aria-pressed="'+aria(state[key],n)+'">'+n+'</button>').join('');
    $(key).addEventListener('click',e=>{
      const t=e.target.closest('button'); if(!t) return;
      state[key]=Number(t.dataset.value);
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
  state.city=e.target.value;state.catalog=[];state.sources=[];state.day=0;load();
});
let syncing=false,finishedSync=null;
async function pollSync(){
  try{
    const info=await (await fetch('/api/local/status')).json();
    $('refresh').disabled=info.updating;
    $('sync-info').textContent=info.updating?'Сверяем цены. Пока доступны сохранённые.':info.lastResult?.ok===false?'Часть источников недоступна. Сохранённые цены доступны до истечения срока.':'Обновление каждые 12 часов при запущенном приложении.';
    if(!info.updating && (syncing || info.lastResult?.finished && info.lastResult.finished!==finishedSync)) await load();
    syncing=info.updating;finishedSync=info.lastResult?.finished;
  }catch{$('sync-info').textContent='Нет связи с локальным приложением.';}
}
$('refresh').addEventListener('click',async()=>{
  $('refresh').disabled=true;
  try{await fetch('/api/local/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});}
  finally{await pollSync();}
});
if(location.pathname==='/planner') setInterval(pollSync,5000);
$('stores').addEventListener('change',e=>{
  if(e.target.type!=='checkbox') return;
  const key=e.target.value;
  state.selected=e.target.checked?[...new Set([...state.selected,key])]:state.selected.filter(x=>x!==key);
  schedule();
});
const when=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function showStores(){
  $('stores').innerHTML=state.sources.length?state.sources.map(s=>`<label class="store">
    <span>${text(s.title)}<small>${text(s.label)}</small>${s.status==='reference'?'<small>Снимок от '+text(s.referenceOn.split('-').reverse().join('.'))+'</small>':s.status==='unavailable'?'<small>Каталог недоступен</small>':s.partial?'<small>Загружена часть каталога</small>':s.scope==='search'?'<small>Товары из поиска по каталогу</small>':''}</span>
    <input type="checkbox" value="${s.key}" ${state.selected.includes(s.key)?'checked':''}>
    </label>`).join(''): '<p>Загружаем магазины…</p>';
}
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
    state.catalog=value.catalog;state.sources=value.sources;
  }catch{if(own===request) state.error=true;}
  finally{
    if(own===request){state.loading=false;$('refresh').disabled=false;showStores();recalculate();}
  }
}
function schedule(){
  stored();
  cancelAnimationFrame(recalcFrame);
  recalcFrame=requestAnimationFrame(recalculate);
}
let worker=null, revision=0, calculating=false;
function recalculate(){
  const signature=JSON.stringify([state.city,state.budget,state.people,state.days,state.mealsPerDay,state.calories,state.selected,state.excluded,state.liked,state.disliked,state.maxMinutes,state.noOven,state.seed,state.batchMode]);
  if(signature!==previousSettings){editedPlans.clear();swapHistory.clear();$('swap-status').textContent='';previousSettings=signature;}
  const version=++revision;
  worker?.terminate();worker=null;calculating=false;
  if(!state.catalog.length || !state.selected.length){current=null;render();return;}
  calculating=true;current=null;render();
  worker=new Worker('/menu-worker.js',{type:'module'});
  worker.onmessage=e=>{
    if(e.data.version!==version) return;
    worker.terminate();worker=null;calculating=false;
    current=e.data.result; finishCalculation(signature);
    if(e.data.error) $('swap-status').textContent='Не удалось рассчитать меню.';
  };
  worker.onerror=()=>{if(version===revision){calculating=false;current=null;render();$('swap-status').textContent='Не удалось рассчитать меню.';}};
  worker.postMessage({version,settings:state});
}
function matchesSavedSettings(saved,signature){
  if(saved===signature) return true;
  if(state.batchMode) return false;
  const fields=JSON.parse(signature);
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
    const revised=quoteMeals(meals,{...state,mode});
    if(revised) current.plans[mode]=revised;
    else editedPlans.delete(mode);
  }
  if(current && !current.plans[state.mode]) state.mode=Object.keys(current.plans)[0]??'budget';
  render();
}
function blank(title,body,button){
  return `<div class="blank"><h3>${title}</h3><p>${body}</p>${button??''}</div>`;
}
const plural=(n,forms)=>forms[n%100>=11&&n%100<=14?2:n%10===1?0:n%10>1&&n%10<5?1:2];
const formatQuantity=(n,unit)=>unit==='г'&&n>=1000?(n/1000).toLocaleString('ru-RU',{maximumFractionDigits:3})+' кг':digits(n)+' '+unit;
function render(){
  $('chef-panel-description').textContent=state.batchMode?'Подберите другое меню для заготовок.':'Соберите другую подборку или попросите повара заменить одно блюдо.';
  $('chef-choice').hidden=state.batchMode;
  $('chef-info').hidden=state.batchMode;
  $('wish-field').hidden=state.batchMode || state.chefEngine!=='ollama';
  const subtitle=`${state.days} ${plural(state.days,['день','дня','дней'])} · ${state.people} ${plural(state.people,['человек','человека','человек'])}`;
  $('subtitle').textContent=subtitle;
  $('base-link').href='/base?city='+state.city;
  const status=$('source-status'), active=state.sources.filter(s=>state.selected.includes(s.key)&&s.status!=='unavailable');
  const dates=active.map(s=>s.checkedAt).filter(Boolean);
  const reference=active.find(s=>s.status==='reference');
  status.dataset.state=reference?'reference':active.some(s=>s.status==='cached')?'cached':'live';
  status.textContent=state.loading?'Загружаем цены…':reference?`${reference.title} · справочные цены`:dates.length?
    (status.dataset.state==='cached'?'Сохранённые цены · ':'Цены · ')+when.format(Math.min(...dates)):'';
  const plan=current?.plans[state.mode];
  const root=$('content');
  $('result-status').textContent=state.loading&&!plan?'Загружаем каталог':plan?
    'Стоимость корзины '+(plan.items.some(p=>p.referenceOn)?'≈ ':'')+money(plan.cost):'Меню пока не подобрано';
  if(!state.catalog.length && state.loading){root.innerHTML=blank('Загружаем цены','Читаем цены из базы Яблочково.');return;}
  if(!state.catalog.length){root.innerHTML=blank('Каталог временно недоступен','Попробуйте загрузить базу ещё раз или выберите другой город.','<button type="button" data-action="refresh">Повторить</button>');return;}
  if(!active.length){root.innerHTML=blank('Выберите магазин','Отметьте хотя бы один доступный магазин в настройках.');return;}
  if(calculating){root.innerHTML=blank('Подбираем блюда','Сверяем предпочтения, порции и стоимость упаковок.');return;}
  if(!plan){
    const min=current?.minimum;
    root.innerHTML=min!=null?blank('Бюджета пока не хватает','Самая доступная корзина из найденных стоит <strong>'+money(min)+'</strong>.','<button type="button" data-action="raise">Увеличить бюджет</button>')
      :blank('Нужны другие условия','Попробуйте добавить магазин, изменить ограничения или указать другую цель по калориям.');
    return;
  }
  const cards=['budget','balanced','protein','quick','veggie','leftovers'].filter(k=>current.plans[k]).map(k=>
    `<button type="button" class="plan-card" title="${modes[k].description}" data-mode="${k}" aria-pressed="${aria(state.mode,k)}">
    <span class="plan-label">${modes[k].name}</span><strong>${money(current.plans[k].cost)}</strong></button>`).join('');
  const tabs=`<div class="view-tabs" role="group" aria-label="Вид результата">
    <button type="button" data-view="menu" aria-pressed="${aria(state.view,'menu')}">По дням</button>
    ${state.batchMode?`<button type="button" data-view="batch" aria-pressed="${aria(state.view,'batch')}">Заготовки</button>`:''}
    <button type="button" data-view="basket" aria-pressed="${aria(state.view,'basket')}">Покупки · ${plan.items.length}</button></div>`;
  const leftover=plan.items.reduce((sum,p)=>sum+(1-p.needed/p.bought)*p.total,0);
  const metrics=state.mode==='leftovers'?' · Остаток продуктов на '+money(Math.round(leftover)):state.mode==='quick'?' · До '+Math.max(...plan.meals.map(m=>m.minutes))+' мин на блюдо':'';
  const update=state.error?'<p>У части магазинов не удалось обновить каталог.</p>':'';
  root.innerHTML=`<div class="cards" role="group" aria-label="Варианты меню">${cards}</div>
    <section class="detail" aria-label="${modes[state.mode].name}">
    <header class="detail-header"><div><h3>${modes[state.mode].name}</h3><p>Остаток бюджета ${money(state.budget*100-plan.cost)}${metrics}</p>${update}</div>${tabs}</header>
    <div id="detail-body"></div></section>`;
  renderDetail(plan);
}
function renderDetail(plan){
  const target=$('detail-body');
  if(!target) return;
  const openMeals=[...target.querySelectorAll('details')].map(el=>el.open);
  if(state.view==='basket'){
    target.innerHTML=renderBasket(plan);
    return;
  }
  if(state.view==='batch'){
    const batches=batchSchedule(plan.meals,state.people,state.mealsPerDay);
    target.innerHTML=renderBatches(batches);
    paintDishVisuals(target,batches.map(batch=>batch.meal));
    return;
  }
  const tabs=Array.from({length:state.days},(_,i)=>`<button type="button" data-day="${i}" aria-pressed="${aria(state.day,i)}">День ${i+1}</button>`).join('');
  const start=state.day*state.mealsPerDay;
  const meals=plan.meals.slice(start,start+state.mealsPerDay);
  const total=[0,0,0,0];
  const rows=meals.map((m,i)=>{
    const v=mealNutrition(m);
    nutritionTotals(m.items).forEach((n,i)=>total[i]+=n);
    const contents=Object.entries(m.items).map(([key,n])=>{
      const unit=ingredients[key].unit??'г';
      return `<button type="button" class="ingredient" data-ingredient="${key}" data-meal="${start+i}">${text(ingredients[key].name)} ${formatQuantity(n,unit)}${dryIngredients.has(key)?' · сухой вес':''}</button>`;
    }).join('');
    const method=m.method?`<details class="cook"><summary>Как приготовить · ${m.minutes} мин</summary><p>${text(m.method)}</p></details>`:'';
    return `<div class="meal">${dishVisual(m,i)}
      <div><small>${titles[m.slot]} · 1 порция</small><strong>${text(m.name)}</strong><div class="dish-ingredients">${contents}</div>${method}</div>
      <div class="kcal"><b>${money(mealCost(m,plan,state.people))}</b><span>Продукты на ${state.people} ${plural(state.people,['порцию','порции','порций'])}</span>≈ ${digits(v.total[0])} ккал на порцию<span>Б ${v.total[1]} · Ж ${v.total[2]} · У ${v.total[3]} г</span><button class="swap" type="button" data-swap="${start+i}" aria-label="Заменить блюдо ${text(m.name)}"><i aria-hidden="true">↻</i> Заменить</button>${state.batchMode?'':`<button class="swap" data-chef="${start+i}" aria-label="Идея повара вместо ${text(m.name)}">Идея повара</button>`}</div></div>`;
  }).join('');
  const [kcal,protein,fat,carbs]=total.map(Math.round);
  target.innerHTML=`<div class="day-tabs" role="group" aria-label="День меню">${tabs}</div><div class="meals">${rows}</div>
    <div class="nutrition-total"><strong>${digits(kcal)} ккал · Б ${protein} · Ж ${fat} · У ${carbs} г</strong><span>На человека за день · цель ${digits(state.calories??defaultCalories)} ккал</span></div>`;
  target.querySelectorAll('details').forEach((el,i)=>{if(openMeals[i]) el.open=true;});
  paintDishVisuals(target,meals);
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
  const {meal,cook,fresh,water,servings,uses,calories}=batch;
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
  return `<article class="batch-card"><header>${dishVisual(meal,index)}<div><h4>${text(meal.name)}</h4><p>${portionLabel(servings)} · ≈ ${calories} ккал на порцию</p></div></header>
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
const basketProducts=new Map(), shoppingLists=new Map(), basketLinks=new Map();
const cartStores={lenta:'Лента',vkus:'ВкусВилл'};
function basketLines(items){
  return items.map(p=>{
    basketProducts.set(p.shop+':'+p.id+':'+(p.storeId??''),p);
    const need=formatQuantity(p.needed,p.unit);
    const extra=p.bought>p.needed?' · останется '+formatQuantity(p.bought-p.needed,p.unit):'';
    const quantity=p.isWeight?formatQuantity(p.bought,'г'):p.qty+' уп. × '+formatQuantity(p.size,p.unit);
    const icon=p.image && /^https:\/\//.test(p.image)?'<img loading="lazy" src="'+text(p.image)+'" alt="">':'<span class="product-placeholder" aria-hidden="true"></span>';
    const href='/product?'+new URLSearchParams({city:state.city,shop:p.shop,id:p.id,...(p.storeId?{storeId:p.storeId}:{})});
    return `<div class="basket-product">${icon}<div><a data-product="${p.id}" data-shop="${text(p.shop)}" data-store="${p.storeId??''}" href="${text(href)}">${text(p.name)}</a><small>${quantity} · нужно ${need}${extra}${p.storeAddress?' · '+text(p.storeAddress):''}${p.priceCondition?' · '+text(p.priceCondition):''}${p.referenceOn?' · справочная цена':''}</small></div><strong>${money(p.total)}</strong></div>`;
  }).join('');
}
function shopActions(shop,items,listKey){
  shoppingLists.set(listKey,items);
  const canTransfer=items.length && (shop==='vkus' || shop==='lenta' && items.every(p=>p.storeId));
  const transfer=canTransfer?`<button type="button" data-cart="${listKey}" data-retailer="${shop}">Собрать корзину</button><span class="cart-handoff" role="status"></span>`:'';
  return `<div class="shop-actions">${transfer}<a href="${delivery[shop]}" target="_blank" rel="noopener">Открыть магазин</a>${items.length?`<button type="button" data-copy="${listKey}">Скопировать список</button>`:''}</div>`;
}
function renderBasket(plan){
  basketProducts.clear();shoppingLists.clear();
  const groups=state.sources.map(s=>({s,items:plan.items.filter(p=>p.shop===s.key)})).filter(x=>x.items.length);
  const alternatives=state.sources.map(shop=>{
    const store=state.catalog.find(entry=>entry.shop.key===shop.key)??{shop,byIngredient:{}};
    return {store,...basketForStore(plan,store)};
  })
    .sort((a,b)=>a.missing.length-b.missing.length || a.cost-b.cost);
  shoppingLists.set('lavka',plan.items);
  const estimate=(items,cost)=>(items.some(p=>p.referenceOn)?'≈ ':'')+money(cost);
  return '<p class="basket-caption">Откройте готовую корзину, если магазин поддерживает передачу. Цены и наличие уточняются по вашему адресу.</p><div class="basket">'+groups.map(({s,items})=>
    `<section class="basket-group"><h4><span>${text(s.title)}</span><span>${estimate(items,items.reduce((sum,p)=>sum+p.total,0))}</span></h4>
    ${shopActions(s.key,items,'selected-'+s.key)}${basketLines(items)}</section>`).join('')+
    '</div><div class="basket-summary"><span>Вся корзина</span><span>'+estimate(plan.items,plan.cost)+'</span></div>'+
    '<h3 class="compare-title">Та же корзина в одной сети</h3><p class="basket-caption">Те же ингредиенты и нужное количество. Марки и фасовки могут отличаться.</p>'+
    alternatives.map(({store,items,missing,cost,address})=>`<details class="store-comparison"><summary><span>${text(store.shop.title)}</span><span>${!items.length?'Нет цен':missing.length?'Неполная корзина':estimate(items,cost)}</span></summary>
    ${missing.length?'<p>Без цены: '+missing.map(k=>text(ingredients[k].name)).join(', ')+'. '+(items.length?'Доступные позиции — '+estimate(items,cost)+'.':'')+'</p>':''}
    ${address?'<p>'+text(address)+'</p>':''}${shopActions(store.shop.key,items,'compare-'+store.shop.key)}${basketLines(items)}</details>`).join('')+
    `<div class="shop-actions"><a href="${delivery.lavka}" target="_blank" rel="noopener">Открыть Яндекс Лавку</a><button type="button" data-copy="lavka">Скопировать общий список</button></div>`;
}
async function openRetailCart(button){
  const shop=button.dataset.retailer,items=shoppingLists.get(button.dataset.cart);
  if(!items?.length || !Object.hasOwn(cartStores,shop)) return;
  button.disabled=true;
  const status=button.nextElementSibling;
  status.textContent='Создаём ссылку…';
  const lines=items.map(p=>({id:p.id,storeId:p.storeId,quantity:p.isWeight?p.bought:p.qty}));
  const key=JSON.stringify([shop,state.city,lines]);
  try{
    const cached=basketLinks.get(key);
    let url=cached?.until>Date.now()?cached.url:null;
    if(!url){
      const response=await fetch('/api/cart/'+shop,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:state.city,items:lines})});
      const data=await response.json();
      if(!response.ok) throw Error(data.error??'Магазин не создал корзину.');
      url=data.url;
      basketLinks.set(key,{url,until:Date.now()+300000});
    }
    const link=document.createElement('a');
    link.href=url;link.target='_blank';link.rel='noopener';link.textContent='Открыть готовую корзину';
    const copy=document.createElement('button');
    copy.type='button';copy.textContent='Скопировать ссылку';
    copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(url);copy.textContent='Ссылка скопирована';}catch{copy.textContent='Используйте ссылку рядом';}
    };
    status.replaceChildren(link,copy);
    link.focus();
  }catch(error){status.textContent=cartStores[shop]+' · '+error.message;}
  finally{button.disabled=false;}
}
async function copyBasket(button){
  const items=shoppingLists.get(button.dataset.copy);
  if(!items?.length) return;
  try{
    await navigator.clipboard.writeText(items.map(p=>p.name+' — '+(p.isWeight?formatQuantity(p.bought,'г'):p.qty+' уп. × '+formatQuantity(p.size,p.unit))).join('\n'));
    $('swap-status').textContent='Список покупок скопирован.';
  }catch{$('swap-status').textContent='Браузер не дал доступ к буферу обмена.';}
}
const ingredientDialog=$('ingredient-editor');
function openIngredient(index,key,trigger){
  const mode=state.mode,plan=current?.plans[mode];
  if(!plan) return;
  $('ingredient-title').textContent=ingredients[key].name;
  const kcal=Math.round(ingredientNutrition(key,plan.meals[index].items[key])[0]);
  $('ingredient-energy').textContent=`≈ ${kcal} ккал в порции · справочно ${digits(ingredients[key].nutrition[0])} ккал на ${nutritionBasis(key)}.`;
  $('ingredient-instructions').textContent=state.batchMode?'Правка применяется ко всей партии и пересчитывает покупки.':'Выберите вариант, чтобы пересчитать блюдо и покупки.';
  const target=$('ingredient-options');
  target.replaceChildren();
  const edits=ingredientEdits(plan,index,key,state);
  for(const [replacement,next] of edits){
    const button=document.createElement('button');
    button.type='button';
    const label=replacement?'Заменить на '+ingredients[replacement].name.toLowerCase():'Убрать из блюда';
    button.textContent=label+' · '+next.meals[index].name;
    button.onclick=()=>{
      ingredientDialog.close();
      if(current?.plans[mode]!==plan) return;
      current.plans[mode]=next;
      editedPlans.set(mode,next.meals);
      rememberMeals();render();
      $('content').querySelector('[data-meal="'+index+'"]')?.focus({preventScroll:true});
      $('swap-status').textContent='Блюдо и покупки пересчитаны.';
    };
    target.append(button);
  }
  if(!edits.size) target.textContent='Для выбранных магазинов и ограничений подходящих вариантов нет.';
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
  if(b.dataset.ingredient){openIngredient(Number(b.dataset.meal),b.dataset.ingredient,b);return;}
  if(b.dataset.cart){openRetailCart(b);return;}
  if(b.dataset.copy){copyBasket(b);return;}
  if(b.dataset.chef!=null){chefSwap(Number(b.dataset.chef),b);return;}
  if(b.dataset.swap!=null){
    const i=Number(b.dataset.swap), plan=current.plans[state.mode], key=state.mode+':'+i;
    const seen=swapHistory.get(key)??[plan.meals[i].id];
    const next=replaceMeal(plan,i,state,seen);
    if(next){
      swapHistory.set(key,[...seen,next.meals[i].id].slice(-100));
      editedPlans.set(state.mode,next.meals);rememberMeals();current.plans[state.mode]=next;render();
      $('content').querySelector('[data-swap="'+i+'"]')?.focus({preventScroll:true});
    }
    $('swap-status').textContent=next?'Замена на «'+next.meals[i].name+'». Корзина пересчитана.':'Других подходящих блюд в бюджете сейчас нет.';
    return;
  }
  if(b.dataset.mode){state.mode=b.dataset.mode;stored();render();$('content').querySelector('[data-mode="'+state.mode+'"]')?.focus();return;}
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
$('remix').onclick=()=>{state.seed=crypto.getRandomValues(new Uint32Array(1))[0];schedule();};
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
    if($('chef-engine').value==='builtin'){
      next=replaceMeal(plan,i,{...state,chefOnly:true},history);
    }else{
      $('swap-status').textContent='Локальная модель придумывает рецепт…';
      const groups={};
      for(const s of state.catalog.filter(c=>state.selected.includes(c.shop.key))) for(const [k,items] of Object.entries(s.byIngredient)) if(items.length) groups[k]=items;
      const response=await fetch('/api/chef',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        keys:eligibleKeys(groups,state),liked:state.liked,wish:state.chefWish,noOven:state.noOven,slot:plan.meals[i].slot,maxMinutes:Math.min(state.maxMinutes||90,mode==='quick'?25:90),
        recent:[...plan.meals,...state.custom.slice(-8)].map(m=>m.name).slice(-20)
      })});
      const idea=await response.json();if(!response.ok) throw Error(idea.error||'Не удалось получить рецепт.');
      if(idea.id===plan.meals[i].id) throw Error('Повар повторил это блюдо. Попробуйте запросить другую идею.');
      if(!state.custom.some(m=>m.id===idea.id)) state.custom.push(idea);
      if(current?.plans[mode]!==plan || mode!==state.mode) return;
      const meals=plan.meals.slice();meals[i]=portion(idea,state.calories,state.mealsPerDay);next=quoteMeals(meals,state);
    }
    if(!next) throw Error('Подходящая замена в пределах бюджета не найдена.');
    swapHistory.set(key,[...history,next.meals[i].id].slice(-200));
    editedPlans.set(mode,next.meals);current.plans[mode]=next;rememberMeals();render();
    $('swap-status').textContent='Идея повара: '+next.meals[i].name+'. Корзина пересчитана.';
  }catch(err){$('swap-status').textContent=err.message;}
  finally{activeIdeas.delete(i);button.disabled=false;}
}
const inPlanner=location.pathname==='/planner';
document.querySelector('.hero').hidden=inPlanner;
$('planner').hidden=!inPlanner;
$('city').closest('label').hidden=!inPlanner;
if(inPlanner){
  setupChoices();showTastes();syncBudget();showEngine();
  fetch('/api/chef/recipes').then(r=>r.json()).then(data=>{if(Array.isArray(data)) state.custom=data;}).catch(()=>{}).finally(()=>{load();pollSync();});
}
const apple=$('collectible'),basket=$('apple-basket');
let apples=0;
try{apples=Math.max(0,Number(sessionStorage.getItem('yablochkovo-apples'))||0);}catch{}
function showApples(){
  $('apple-count').textContent=apples;
  basket.setAttribute('aria-label','Собрано яблок: '+apples);
  $('apple-fill').replaceChildren(...Array.from({length:Math.min(apples,7)},()=>{
    const image=document.createElement('img');
    image.src='/apple.png';image.alt='';
    return image;
  }));
}
function placeApple(){
  const rail=innerWidth>=1200&&Math.random()>.5?innerWidth-52:8;
  apple.style.left=Math.max(8,rail+Math.floor(Math.random()*14))+'px';
  apple.style.top=Math.round(84+Math.random()*Math.max(30,innerHeight-220))+'px';
  apple.hidden=false;
}
apple.onclick=async()=>{
  apple.disabled=true;
  const from=apple.getBoundingClientRect(),to=basket.getBoundingClientRect();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dx=to.left+to.width/2-from.left-from.width/2,dy=to.top+to.height/2-from.top-from.height/2;
  if(!reduced) await apple.animate([
    {transform:'translate(0,0) scale(1)'},
    {transform:`translate(${dx*.5}px,${dy*.5-50}px) rotate(18deg)`},
    {transform:`translate(${dx}px,${dy}px) scale(.35)`},
  ],{duration:650,easing:'ease-in-out'}).finished;
  apples++;
  try{sessionStorage.setItem('yablochkovo-apples',String(apples));}catch{}
  showApples();
  apple.disabled=false;apple.hidden=true;
  setTimeout(placeApple,850);
};
showApples();placeApple();
addEventListener('resize',()=>{if(!apple.disabled) placeApple();});
