import {buildPlans,quoteMeals,purchase,allMeals,dailySlots,allowedMeal,portion,portionFits,servingsAt,macroDistance,hasMacroGoals,menuNutrition,macroKeys,refineMacroPlan,comparePlanPreferences} from './planner.mjs';
import {nutritionTotals} from './recipes.mjs';

export const priceLifetime=72*3600000;
export function usableCatalog(catalog,cards=[],now=Date.now()){
  return catalog.map(entry=>({...entry,byIngredient:Object.fromEntries(Object.entries(entry.byIngredient).map(([key,items])=>[
    key,items.filter(p=>{
      if(p.priceCondition && !cards.includes(entry.shop.key)) return false;
      if(p.validUntil && now>=p.validUntil) return false;
      const stamp=p.referenceOn?Date.parse(p.referenceOn+'T00:00:00+03:00'):p.checkedAt??entry.checkedAt;
      return Number.isFinite(stamp) && stamp<=now+60000 && now-stamp<priceLifetime;
    }),
  ]))}));
}

function locations(catalog,selected){
  return catalog.filter(store=>selected.includes(store.shop.key)).flatMap(store=>{
    const ids=[...new Set(Object.values(store.byIngredient).flat().map(x=>x.storeId).filter(Boolean))];
    if(!ids.length) return [store];
    return ids.map(id=>({...store,storeId:id,byIngredient:Object.fromEntries(Object.entries(store.byIngredient)
      .map(([k,items])=>[k,items.filter(p=>p.storeId===id)]))}));
  });
}

export function storeSettings(settings,plan){
  if(plan.shoppingMode==='multi'){
    const selected=plan.selectedStores;
    return {...settings,catalog:settings.catalog.filter(s=>selected.includes(s.shop.key)),selected};
  }
  const store=locations(settings.catalog,[plan.shop]).find(s=>(s.storeId??null)===(plan.storeId??null));
  return {...settings,catalog:store?[store]:[],selected:[plan.shop]};
}

export function estimatedPrices(items,sources=[]){
  const approximate=new Set(sources.filter(s=>s.status==='reference' || s.label?.includes('ориентировочные')).map(s=>s.key));
  return items.some(p=>p.referenceOn || approximate.has(p.shop));
}

function emptyReason(s,stores){
  if(!stores.length) return 'Выберите доступный магазин.';
  const priced=stores.filter(x=>Object.values(x.byIngredient).some(items=>items.length));
  if(!priced.length) return 'Для выбранного магазина нет действующих цен на продукты. Проверьте карты скидок или выберите другой магазин.';
  const labels={breakfast:'завтрак',lunch:'обед',dinner:'ужин',snack:'перекус'};
  const slots=dailySlots(s.mealsPerDay);
  const active=new Map();
  for(let i=0;i<s.days*slots.length;i++){
    const slot=slots[i%slots.length];
    if(servingsAt(s,i)) active.set(slot,(active.get(slot)??0)+1);
  }
  const groups=s.shoppingMode==='multi'?[priced]:priced.map(store=>[store]);
  for(const [slot,count] of active){
    const permitted=allMeals(s).filter(m=>m.slot===slot && allowedMeal(m,{...s,mode:'balanced'}));
    if(!permitted.length) return 'По стилю и другим ограничениям не осталось блюд на '+labels[slot]+'.';
    const sized=permitted.filter(m=>portionFits(portion(m,s.calories,s.mealsPerDay),s));
    if(!sized.length) return 'Для цели по калориям не нашлось подходящей порции на '+labels[slot]+'.';
    const covers=(meal,stores)=>Object.keys(meal.items).every(k=>s.pantry?.[k] || stores.some(store=>store.byIngredient[k]?.length));
    const available=Math.max(...groups.map(stores=>new Set(sized.filter(m=>covers(m,stores)).map(m=>m.name.trim().toLowerCase())).size));
    if(!available)
      return 'В выбранных магазинах не хватает ингредиентов для блюда на '+labels[slot]+'.';
    const required=Math.ceil(count/(s.maxOccurrences||count));
    if(available<required) return 'На '+labels[slot]+' нужно '+required+' разных блюд. Доступно '+available+'. Измените стиль, лимит повторов или магазины.';
  }
  if(s.maxOccurrences) return 'С выбранным лимитом повторов не удалось собрать всё меню. Измените стиль блюд, лимит или магазины.';
  return 'Не удалось собрать всё меню. Добавьте магазин или измените ограничения.';
}

function preferMenu(mode,candidate,current,settings){
  if(!current) return true;
  const preference=comparePlanPreferences(candidate,current,settings);
  if(preference) return preference<0;
  if(mode!=='budget' && candidate.estimated!==current.estimated) return !candidate.estimated;
  if(hasMacroGoals(settings)){
    const difference=macroDistance(candidate,settings)-macroDistance(current,settings);
    if(Math.abs(difference)>0.0001) return difference<0;
  }
  if(mode==='protein'){
    const grams=Math.round(nutritionTotals(candidate.quantities)[1]);
    const currentGrams=Math.round(nutritionTotals(current.quantities)[1]);
    if(grams!==currentGrams) return grams>currentGrams;
  }
  return candidate.cost<current.cost || candidate.cost===current.cost && current.estimated && !candidate.estimated;
}

export function buildStorePlans(settings,requestedModes){
  const slots=dailySlots(settings.mealsPerDay);
  if(!Array.from({length:settings.days*slots.length},(_,i)=>servingsAt(settings,i)).some(Boolean)){
    return {plans:{},minimum:null,reason:'Все приёмы пищи пропущены. Укажите хотя бы одну порцию в настройках по дням.'};
  }
  const stores=locations(settings.catalog,settings.selected);
  const plans={};
  const multi=settings.shoppingMode==='multi';
  const selectedCatalog=settings.catalog.filter(s=>settings.selected.includes(s.shop.key));
  const pooled={...settings,catalog:selectedCatalog};
  function multiPlan(plan){
    return {...plan,shoppingMode:'multi',selectedStores:[...settings.selected],estimated:estimatedPrices(plan.items,settings.sources)};
  }
  let minimum=null,estimatedMinimum=null;
  if(multi){
    const result=buildPlans(pooled,requestedModes);
    for(const [key,p] of Object.entries(result.plans)) plans[key]=multiPlan(p);
    if(result.minimum!=null){
      if(estimatedPrices(result.minimumItems,settings.sources)) estimatedMinimum=result.minimum;
      else minimum=result.minimum;
    }
  }
  for(const store of stores){
    const source=settings.sources?.find(x=>x.key===store.shop.key);
    const estimated=source?.status==='reference' || source?.label?.includes('ориентировочные') || false;
    const result=buildPlans({...settings,catalog:[store],selected:[store.shop.key]},requestedModes);
    if(result.minimum!=null){
      if(estimated) estimatedMinimum=Math.min(estimatedMinimum??Infinity,result.minimum);
      else minimum=Math.min(minimum??Infinity,result.minimum);
    }
    for(const [key,p] of Object.entries(result.plans)){
      if(multi){
        // The menu search keeps a limited set of candidates. Retain the savings
        // from buying any complete single-store candidate across all selected stores.
        const quote=quoteMeals(p.meals,{...pooled,mode:key});
        if(!quote) continue;
        const candidate=multiPlan(quote);
        if(!plans[key] || (key==='protein' || hasMacroGoals(settings)) && preferMenu(key,candidate,plans[key],settings)) plans[key]=candidate;
        if(preferMenu('budget',candidate,plans.budget,settings)) plans.budget=candidate;
        continue;
      }
      const candidate={...p,shop:store.shop.key,storeId:store.storeId??null,estimated};
      if(preferMenu(key,candidate,plans[key],settings)) plans[key]=candidate;
    }
  }
  const onlyEstimate=estimatedMinimum!=null && (minimum==null || estimatedMinimum<minimum);
  const active=plans[settings.mode];
  if(active && hasMacroGoals(settings)){
    const refined=refineMacroPlan(active,storeSettings(settings,active));
    plans[settings.mode]={...active,...refined,estimated:estimatedPrices(refined.items,settings.sources)};
  }
  return {plans,minimum:onlyEstimate?estimatedMinimum:minimum,onlyEstimate,
    reason:Object.keys(plans).length?'':emptyReason(settings,stores)};
}

export function macroProgress(plan,settings){
  const totals=plan?menuNutrition(plan.meals,settings).total:null;
  return macroKeys.map((key,i)=>{
    const actual=totals?Math.round(totals[i+1]/settings.days*10)/10:null;
    const goal=settings.macroGoals?.[key]||null;
    return {key,actual,goal,gap:goal && actual!==null?Math.round((goal-actual)*10)/10:null};
  });
}

export function findMacroAlternative(settings,plan,minimum=null){
  if(!hasMacroGoals(settings)) return null;
  const first=Math.max(Math.ceil((minimum??0)/100),Math.ceil(settings.budget*1.25));
  const limits=new Set([Math.min(100000,first),Math.min(100000,Math.ceil(first*1.5)),100000]);
  const original=plan?macroDistance(plan,settings):Infinity;
  const before=macroProgress(plan,settings).filter(row=>row.goal);
  const requested=new Set([settings.mode]);
  if(settings.mode==='budget' && settings.macroGoals.protein) requested.add('protein');
  let best=null;
  for(const budget of limits){
    if(budget<=settings.budget) continue;
    const candidate=buildStorePlans({...settings,budget},[...requested]).plans[settings.mode];
    if(!candidate) continue;
    const distance=macroDistance(candidate,settings);
    const after=macroProgress(candidate,settings).filter(row=>row.goal);
    const fits=after.every(row=>Math.abs(row.gap)<=1);
    if(plan && (!fits && !after.some((row,i)=>Math.abs(before[i].gap)-Math.abs(row.gap)>=1)
      || after.some((row,i)=>Math.abs(row.gap)>Math.abs(before[i].gap)+1))) continue;
    if(distance>=original) continue;
    // A verified match takes priority. For a partial improvement, offer the
    // smallest actual surcharge found instead of spending arbitrarily more.
    if(fits || !best || candidate.cost<best.cost
      || candidate.cost===best.cost && distance<macroDistance(best,settings)) best=candidate;
    if(fits) break;
  }
  return best;
}

export function reprice(plan,settings){
  const scoped=storeSettings(settings,plan);
  const next=quoteMeals(plan.meals,{...scoped,budget:Infinity});
  if(!next) return null;
  return {...plan,...next,estimated:estimatedPrices(next.items,settings.sources)};
}

export function mixedQuote(plan,catalog){
  const byIngredient={};
  for(const store of catalog) for(const [key,items] of Object.entries(store.byIngredient)){
    (byIngredient[key]??=[]).push(...items);
  }
  const items=[],missing=[];
  for(const item of plan.items){
    const p=purchase(byIngredient[item.ingredient]??[],item.needed);
    if(p) items.push({...p,ingredient:item.ingredient});
    else missing.push(item.ingredient);
  }
  return {items,missing,cost:items.reduce((sum,p)=>sum+p.total,0)};
}
