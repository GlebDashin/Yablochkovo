import {ingredients,slots} from '/recipes.mjs';
import {modes,replaceMeal,quoteMeals,portion,mealNutrition,allMeals,eligibleKeys} from '/planner.mjs';
const $=id=>document.getElementById(id);
const money=k=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:k%100?2:0,maximumFractionDigits:2}).format(k/100);
const digits=n=>new Intl.NumberFormat('ru-RU').format(n);
const text=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const titles={breakfast:'Завтрак',lunch:'Обед',dinner:'Ужин'};
const symbols={breakfast:'☀',lunch:'◉',dinner:'☾'};
const prefs={meat:'Мясо и птицу',fish:'Рыбу',dairy:'Молочное',egg:'Яйца',gluten:'Пшеницу и овёс'};
const defaults=['lenta','fix','metro','vkus','five','magnit'];
const state={
  liked:[],disliked:[],maxMinutes:0,noOven:false,chefWish:'',chefEngine:'builtin',seed:1,custom:[],city:'moscow',budget:3500,people:2,days:3,calories:null,excluded:[],selected:[...defaults],
  view:'menu',day:0,mode:'balanced',catalog:[],sources:[],loading:true,error:false,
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
    if(Array.isArray(v.excluded)) state.excluded=v.excluded.filter(x=>Object.hasOwn(prefs,x));
    if(['menu','basket'].includes(v.view)) state.view=v.view;
    if(Object.hasOwn(modes,v.mode)) state.mode=v.mode;
    if(Number.isInteger(v.day) && v.day>=0 && v.day<state.days) state.day=v.day;
    if(Array.isArray(v.selected)){
      const previous=v.selected.map(k=>['market','hyper'].includes(k)?'lenta':k);
      if((v.edition??0)<4 && previous.includes('lenta') && previous.includes('fix')) previous.push('five','magnit');
      state.selected=[...new Set(previous.filter(k=>defaults.includes(k)))];
    }
  }
}catch{}
const details=new Map();
let current, request=0, recalcFrame;
const stored=()=>{
  const {city,budget,people,days,calories,excluded,selected,mode,view,day,liked,disliked,maxMinutes,noOven,chefWish,chefEngine,seed}=state;
  try{localStorage.setItem('yablochkovo-settings',JSON.stringify({edition:4,city,budget,people,days,calories,excluded,selected,mode,view,day,liked,disliked,maxMinutes,noOven,chefWish,chefEngine,seed}));}catch{}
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
  for(const [key,values] of Object.entries({people:[1,2,3,4],days:[1,3,5,7]})){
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
  state.city=e.target.value;state.catalog=[];state.sources=[];details.clear();state.day=0;load();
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
setInterval(pollSync,5000);
$('stores').addEventListener('change',e=>{
  if(e.target.type!=='checkbox') return;
  const key=e.target.value;
  state.selected=e.target.checked?[...new Set([...state.selected,key])]:state.selected.filter(x=>x!==key);
  schedule();
});
const when=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function showStores(){
  $('stores').innerHTML=state.sources.length?state.sources.map(s=>`<label class="store">
    <span>${text(s.title)}<small>${text(s.label)}</small>${s.status==='unavailable'?'<small>Каталог недоступен</small>':''}</span>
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
  const signature=JSON.stringify([state.city,state.budget,state.people,state.days,state.calories,state.selected,state.excluded,state.liked,state.disliked,state.maxMinutes,state.noOven,state.seed]);
  if(signature!==previousSettings){editedPlans.clear();swapHistory.clear();$('swap-status').textContent='';previousSettings=signature;}
  for(const s of state.catalog) for(const group of Object.values(s.byIngredient)) for(const p of group){
    if(p.nutrition) details.set(p.shop+':'+p.id,p.nutrition);
  }
  const version=++revision;
  worker?.terminate();worker=null;calculating=false;
  if(!state.catalog.length || !state.selected.length){current=null;render();return;}
  calculating=true;current=null;render();
  worker=new Worker('/menu-worker.js',{type:'module'});
  worker.onmessage=e=>{
    if(e.data.version!==version) return;
    worker.terminate();worker=null;calculating=false;
    current=e.data.result; finishCalculation(signature);
  };
  worker.onerror=()=>{if(version===revision){calculating=false;current=null;render();$('swap-status').textContent='Не удалось рассчитать меню.';}};
  worker.postMessage({version,settings:state});
}
function finishCalculation(signature){
  if(current && savedMeals){
    if(savedMeals.settings===signature && savedMeals.choices && typeof savedMeals.choices==='object'){
      for(const [mode,ids] of Object.entries(savedMeals.choices)){
        if(!Object.hasOwn(modes,mode) || !Array.isArray(ids) || ids.length!==state.days*3) continue;
        const base=ids.map((id,i)=>allMeals(state).find(r=>r.id===id && r.slot===slots[i%3]));
        if(base.every(Boolean)) editedPlans.set(mode,base.map(r=>portion(r,state.calories)));
      }
    }
    savedMeals=null;
  }
  if(current) for(const [mode,meals] of editedPlans){
    const revised=quoteMeals(meals,{...state,mode});
    if(revised) current.plans[mode]=revised;
    else editedPlans.delete(mode);
  }
  if(current && !current.plans[state.mode]) state.mode=Object.keys(current.plans)[0]??'balanced';
  render();
}
function blank(title,body,button){
  return `<div class="blank"><h3>${title}</h3><p>${body}</p>${button??''}</div>`;
}
const plural=(n,forms)=>forms[n%100>=11&&n%100<=14?2:n%10===1?0:n%10>1&&n%10<5?1:2];
const formatQuantity=(n,unit)=>unit==='г'&&n>=1000?(n/1000).toLocaleString('ru-RU',{maximumFractionDigits:3})+' кг':digits(n)+' '+unit;
function render(){
  const subtitle=`${state.days} ${plural(state.days,['день','дня','дней'])} · ${state.people} ${plural(state.people,['человек','человека','человек'])}`;
  $('subtitle').textContent=subtitle;
  $('base-link').href='/base?city='+state.city;
  const status=$('source-status'), active=state.sources.filter(s=>state.selected.includes(s.key)&&s.status!=='unavailable');
  const dates=active.map(s=>s.checkedAt).filter(Boolean);
  status.dataset.state=active.some(s=>s.status==='cached')?'cached':'live';
  status.textContent=state.loading?'Загружаем цены…':dates.length?
    (status.dataset.state==='cached'?'Сохранённые цены · ':'Цены · ')+when.format(Math.min(...dates)):'';
  const plan=current?.plans[state.mode];
  const root=$('content');
  $('result-status').textContent=state.loading&&!plan?'Загружаем каталог':plan?'Стоимость корзины '+money(plan.cost):'Меню пока не подобрано';
  if(!state.catalog.length && state.loading){root.innerHTML=blank('Загружаем цены','Читаем цены из базы Яблочково.');return;}
  if(!state.catalog.length){root.innerHTML=blank('Каталог временно недоступен','Попробуйте загрузить базу ещё раз или выберите другой город.','<button type="button" data-action="refresh">Повторить</button>');return;}
  if(!active.length){root.innerHTML=blank('Выберите магазин','Отметьте хотя бы один доступный магазин в настройках.');return;}
  if(calculating){root.innerHTML=blank('Подбираем блюда','Сверяем предпочтения, порции и стоимость упаковок.');return;}
  if(!plan){
    const min=current?.minimum;
    root.innerHTML=min!=null?blank('Бюджета пока не хватает','Самая доступная корзина из найденных стоит <strong>'+money(min)+'</strong>.','<button type="button" data-action="raise">Увеличить бюджет</button>')
      :blank('Нужны другие условия','Попробуйте добавить магазин, сократить число дней или изменить список исключений.');
    return;
  }
  const cards=['balanced','budget','protein','quick','veggie','leftovers'].filter(k=>current.plans[k]).map(k=>
    `<button type="button" class="plan-card" title="${modes[k].description}" data-mode="${k}" aria-pressed="${aria(state.mode,k)}">
    <span class="plan-label">${modes[k].name}</span><strong>${money(current.plans[k].cost)}</strong></button>`).join('');
  const tabs=`<div class="view-tabs" role="group" aria-label="Вид результата">
    <button type="button" data-view="menu" aria-pressed="${aria(state.view,'menu')}">По дням</button>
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
    const groups=state.sources.map(s=>({s,items:plan.items.filter(x=>x.shop===s.key)})).filter(x=>x.items.length);
    target.innerHTML='<div class="basket">'+groups.map(({s,items})=>`<section class="basket-group"><h4><span>${text(s.title)}</span><span>${money(items.reduce((a,p)=>a+p.total,0))}</span></h4>
      <p>${text(s.label)}</p>${items.map(p=>{
        const need=formatQuantity(p.needed,p.unit), extra=p.bought>p.needed?' · останется '+formatQuantity(p.bought-p.needed,p.unit):'';
        const quantity=p.isWeight?formatQuantity(p.bought,'г'):p.qty+' уп. × '+formatQuantity(p.size,p.unit);
        const icon=p.image && /^https:\/\//.test(p.image)?'<img loading="lazy" src="'+text(p.image)+'" alt="">':'<span class="product-placeholder" aria-hidden="true"></span>';
        const href='/product?'+new URLSearchParams({city:state.city,shop:p.shop,id:p.id});
        return `<div class="basket-product">${icon}<div><a data-product="${p.id}" data-shop="${text(p.shop)}" href="${text(href)}">${text(p.name)}</a><small>${quantity} · нужно ${need}${extra}</small></div><strong>${money(p.total)}</strong></div>`;

      }).join('')}</section>`).join('')+'</div><div class="basket-summary"><span>Вся корзина</span><span>'+money(plan.cost)+'</span></div>';
    return;
  }
  const tabs=Array.from({length:state.days},(_,i)=>`<button type="button" data-day="${i}" aria-pressed="${aria(state.day,i)}">День ${i+1}</button>`).join('');
  const meals=plan.meals.slice(state.day*3,state.day*3+3);
  const total=[0,0,0,0];
  const rows=meals.map((m,i)=>{
    const v=mealNutrition(m,plan.items,details);
    v.total.forEach((n,i)=>total[i]+=n);
    const contents=Object.entries(m.items).map(([key,n])=>{
      const unit=ingredients[key].unit??'г';
      return ingredients[key].name+' '+formatQuantity(n,unit);
    }).join(' · ');
    const method=m.method?`<details class="cook"><summary>Как приготовить · ${m.minutes} мин</summary><p>${text(m.method)}</p></details>`:'';
    return `<div class="meal"><span class="meal-icon" aria-hidden="true">${symbols[m.slot]}</span>
      <div><small>${titles[m.slot]}</small><strong>${text(m.name)}</strong><small>${text(contents)}</small>${method}</div>
      <div class="kcal">${digits(v.total[0])} ккал<span>Б ${v.total[1]} · Ж ${v.total[2]} · У ${v.total[3]} г</span><button class="swap" type="button" data-swap="${state.day*3+i}" aria-label="Заменить блюдо ${text(m.name)}"><i aria-hidden="true">↻</i> Заменить</button><button class="swap" data-chef="${state.day*3+i}" aria-label="Идея повара вместо ${text(m.name)}">Идея повара</button></div></div>`;
  }).join('');
  target.innerHTML=`<div class="day-tabs" role="group" aria-label="День меню">${tabs}</div><div class="meals">${rows}</div>
    <div class="nutrition-total"><strong>${digits(total[0])} ккал · Б ${total[1]} · Ж ${total[2]} · У ${total[3]} г</strong><span>На человека за день · ${state.calories?'цель '+digits(state.calories)+' ккал':'приблизительно'}</span></div>`;
  target.querySelectorAll('details').forEach((el,i)=>{if(openMeals[i]) el.open=true;});
}
$('content').addEventListener('click',e=>{
  const link=e.target.closest('a[data-product]');
  if(link && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey){
    e.preventDefault();openProduct(link);return;
  }
  const b=e.target.closest('button');if(!b)return;
  $('swap-status').textContent='';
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
  const p=current?.plans[state.mode]?.items.find(p=>p.shop===link.dataset.shop && String(p.id)===link.dataset.product);
  const merchant=state.sources.find(s=>s.key===link.dataset.shop);
  if(!p || !merchant) return;
  quickTrigger=link;
  const spec=ingredients[p.ingredient];
  quickBody(p,merchant,p.nutrition??spec.nutrition,p.nutrition?(p.nutritionBasis??'Данные магазина на 100 г'):'Справочная оценка на '+(p.unit==='шт'?'1 шт.':'100 '+p.unit),p.checkedAt);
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
  $('wish-field').hidden=state.chefEngine!=='ollama';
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
      const meals=plan.meals.slice();meals[i]=portion(idea,state.calories);next=quoteMeals(meals,state);
    }
    if(!next) throw Error('Подходящая замена в пределах бюджета не найдена.');
    swapHistory.set(key,[...history,next.meals[i].id].slice(-200));
    editedPlans.set(mode,next.meals);current.plans[mode]=next;rememberMeals();render();
    $('swap-status').textContent='Идея повара: '+next.meals[i].name+'. Корзина пересчитана.';
  }catch(err){$('swap-status').textContent=err.message;}
  finally{activeIdeas.delete(i);button.disabled=false;}
}
setupChoices();showTastes();syncBudget();showEngine();
fetch('/api/chef/recipes').then(r=>r.json()).then(data=>{if(Array.isArray(data)) state.custom=data;}).catch(()=>{}).finally(()=>{load();pollSync();});
