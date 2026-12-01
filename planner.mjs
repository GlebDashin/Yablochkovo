import {ingredients,recipes,needsOven,nutritionTotals,ingredientNutrition,dishStyles,dishStyle} from './recipes.mjs';

import {kitchen} from './chef.mjs';
import {batchRecipes,weeklyRecipes} from './batch.mjs';
const kitchenRecipes=[...kitchen()];
const batchCookbook=[...batchRecipes,...kitchenRecipes.filter(meal=>meal.batch)];
export const cookbook=[...recipes,...kitchenRecipes,...weeklyRecipes];
export const modes={
  balanced:{name:'Разнообразное',description:'Меньше повторов за неделю'},
  quick:{name:'До 25 минут',description:'Каждое блюдо готовится до 25 минут'},
  veggie:{name:'Без мяса и рыбы',description:'Растительные блюда, яйца и молочные продукты'},
  leftovers:{name:'Меньше остатков',description:'Подбор с учётом неиспользованной части упаковок'},
  budget:{name:'Подешевле',description:'Самая доступная корзина из найденных вариантов'},
  protein:{name:'Больше белка',description:'Меню с упором на белковые продукты'},
};
export function purchase(products,needed){
  let best=null;
  for(const p of products){
    const step=p.orderStep??100;
    const qty=p.isWeight ? Math.ceil(Math.max(needed,p.minOrderWeight??0)/step)*step : Math.ceil(needed/p.size);
    const bought=p.isWeight ? qty : qty*p.size;
    const total=p.isWeight ? Math.round(qty*p.price/1000) : qty*p.price;
    if(!Number.isFinite(total)) continue;
    if(!best || total<best.total || (total===best.total && bought<best.bought)) best={...p,qty,bought,total,needed};
  }
  return best;
}
export function dailySlots(count){
  if(count===5) return ['breakfast','snack','lunch','snack','dinner'];
  if(count===4) return ['breakfast','lunch','snack','dinner'];
  return ['breakfast','lunch','dinner'];
}
const mealShares={
  3:{breakfast:.28,lunch:.37,dinner:.35},
  4:{breakfast:.24,lunch:.34,snack:.12,dinner:.30},
  5:{breakfast:.22,lunch:.32,snack:.10,dinner:.26},
};
export const defaultCalories=2000;
export const macroKeys=['protein','fat','carbs'];
export function hasMacroGoals(settings){return macroKeys.some(key=>settings.macroGoals?.[key]>0);}

// Compare the active targets in relative units so all three sliders have a say.
function macroError(values,goals,share){
  let error=0;
  for(const [i,key] of macroKeys.entries()){
    const goal=goals[key];
    if(goal>0){
      const gap=Math.max(0,Math.abs(values[i+1]/share-goal)-1);
      error+=(gap/Math.max(10,goal))**2;
    }
  }
  return error;
}
export function macroDistance(plan,settings){
  return macroError(menuNutrition(plan.meals,settings).total,settings.macroGoals,settings.days);
}

// Refine the average for the whole period. Portion counts affect the basket;
// each active meal contributes one serving to the per-person daily average.
export function refineMacroPlan(plan,settings){
  const width=dailySlots(settings.mealsPerDay).length;
  const stock=stockByIngredient(settings.catalog,settings.selected);
  const candidates=allMeals(settings)
    .filter(m=>allowedMeal(m,settings) && Object.keys(m.items).every(k=>stock[k]?.length || settings.pantry?.[k]))
    .map(m=>portion(m,settings.calories,width)).filter(m=>portionFits(m,settings))
    .map(meal=>({meal,nutrients:nutritionTotals(meal.items)}));
  let best=plan;
  for(let pass=0;pass<Math.min(6,best.meals.length);pass++){
    const total=menuNutrition(best.meals,settings).total;
    if(macroKeys.every((key,k)=>!settings.macroGoals[key] || Math.abs(total[k+1]/settings.days-settings.macroGoals[key])<=1)) break;
    const distance=macroError(total,settings.macroGoals,settings.days);
    const options=[],visited=new Set();
    for(const [index,old] of best.meals.entries()){
      if(!servingsAt(settings,index) || settings.batchMode && visited.has(old.id)) continue;
      visited.add(old.id);
      const count=settings.batchMode?best.counts[old.id]:1;
      const oldNutrients=nutritionTotals(old.items);
      for(const {meal,nutrients} of candidates){
        if(meal.slot!==old.slot || meal.id===old.id) continue;
        const next=total.map((v,k)=>v+count*(nutrients[k]-oldNutrients[k]));
        const error=macroError(next,settings.macroGoals,settings.days);
        if(error<distance-1e-8) options.push({index,meal,error});
      }
    }
    options.sort((a,b)=>a.error-b.error);
    let updated=null;
    // Bound the number of full, package-priced baskets examined per pass.
    for(const {index,meal} of options.slice(0,64)){
      const old=best.meals[index];
      const meals=best.meals.map((m,i)=>i===index || settings.batchMode && m.id===old.id?meal:m);
      const candidate=quoteMeals(meals,settings);
      if(candidate && comparePlanPreferences(candidate,best,settings)<=0){updated=candidate;break;}
    }
    if(!updated) break;
    best=updated;
  }
  if(best===plan || settings.days===1) return best;
  return quoteMeals(balanceDays(best.meals,settings),settings);
}
const portionMax={
  oats:90,rice:125,buckwheat:130,pasta:130,bulgur:130,couscous:130,lentils:115,beans:115,
  oil:24,milk:350,eggs:4,chicken:270,turkey:270,cod:300,tuna:190,
  yogurt:300,cottage:260,sourcream:95,cheese:85,bread:165,potato:460,
  banana:170,apple:250,orange:260,berries:170,
};
function calorieTarget(slot,calories,count){
  return (calories||defaultCalories)*((mealShares[count]??mealShares[3])[slot]??.12);
}
export function portion(meal,calories,count=3){
  const target=calorieTarget(meal.slot,calories,count);
  const entries=Object.entries(meal.items).map(([key,qty])=>[
    key,qty,ingredients[key].nutrition[0]/(ingredients[key].unit==='шт'?1:100),portionMax[key]??300,
  ]);
  const quantize=(qty,scale,max)=>Math.min(max,Math.max(1,Math.round(qty*scale)));
  const kcal=scale=>entries.reduce((sum,[,qty,energy,max])=>sum+quantize(qty,scale,max)*energy,0);
  let low=0,high=Math.max(1,...entries.map(([,qty,,max])=>max/qty));
  for(let i=0;i<20;i++){
    const scale=(low+high)/2;
    if(kcal(scale)<target) low=scale;
    else high=scale;
  }
  const scale=Math.abs(kcal(low)-target)<=Math.abs(kcal(high)-target)?low:high;
  return {...meal,items:Object.fromEntries(entries.map(([key,qty,,max])=>[key,quantize(qty,scale,max)]))};
}
export function portionFits(meal,settings){
  const target=calorieTarget(meal.slot,settings.calories,settings.mealsPerDay);
  const [kcal,protein]=nutritionTotals(meal.items);
  const minProtein=meal.slot==='breakfast'?Math.min(16,target*.028):Math.min(22,target*.031);
  return kcal>=target*.88 && kcal<=target*1.16 && (meal.slot==='snack'||protein>=minProtein);
}
const proteinFoods=new Set(['chicken','turkey','cod','tuna','eggs','cottage','cheese','beans','lentils','yogurt','milk']);
function mainProtein(meal){
  if(meal.slot==='snack') return null;
  let key=null,most=0;
  for(const [id,qty] of Object.entries(meal.items)){
    if(!proteinFoods.has(id)) continue;
    const protein=ingredientNutrition(id,qty)[1];
    if(protein>most){key=id;most=protein;}
  }
  return key;
}
function stockByIngredient(catalog,selected){
  const stores=catalog.filter(s=>selected.includes(s.shop.key));
  return Object.fromEntries(Object.keys(ingredients).map(k=>[k,stores.flatMap(s=>s.byIngredient[k]??[])]));
}
export function allowedMeal(m,s){
  if(Object.hasOwn(dishStyles,s.dishStyle) && dishStyle(m)!==s.dishStyle) return false;
  if(s.noOven && needsOven(m)) return false;
  const keys=Object.keys(m.items);
  if(s.mode==='quick' && m.minutes>25 || s.maxMinutes && m.minutes>s.maxMinutes) return false;
  const exclusions=s.mode==='veggie'?[...s.excluded,'meat','fish']:s.excluded;
  return keys.every(k=>ingredients[k] && !s.disliked?.includes(k) && !ingredients[k].exclude?.some(x=>exclusions.includes(x)));
}
export function eligibleKeys(available,s){
  const settings={...s,dishStyle:null};
  return Object.keys(available).filter(k=>available[k].length && allowedMeal({items:{[k]:1},minutes:0},settings));
}
export function allMeals(s){return s.batchMode?batchCookbook:[...cookbook,...(s.custom??[])];}
export function recipeCatalog(custom=[]){
  const entries=new Map();
  for(const meal of [...allMeals({custom}),...batchCookbook]){
    // Lunch and dinner sometimes reference the same recipe.
    const key=JSON.stringify([meal.name,meal.items,meal.method]);
    if(!entries.has(key)) entries.set(key,{meal,slots:[],batch:false});
    const entry=entries.get(key);
    if(!entry.slots.includes(meal.slot)) entry.slots.push(meal.slot);
    entry.batch ||= Boolean(meal.batch);
  }
  return [...entries.values()];
}
function preference(m,s){return Object.keys(m.items).filter(k=>s.liked?.includes(k)).length;}
export function servingsAt(settings,index){
  const n=settings.servings?.[index];
  return Number.isInteger(n) && n>=0 && n<=4 ? n : settings.people;
}
function rawQuantity(key,quantity){
  return Math.ceil(quantity/(ingredients[key].yield??1));
}
function neededToBuy(key,quantity,settings){
  return Math.max(0,rawQuantity(key,quantity)-(settings.pantry?.[key]??0));
}
export function inventoryUsage(quantities,pantry){
  return Object.entries(pantry??{}).map(([key,stock])=>{
    const used=Math.min(stock,rawQuantity(key,quantities[key]??0));
    return {key,stock,used,remaining:stock-used};
  });
}
function inventoryCoverage(quantities,pantry){
  return inventoryUsage(quantities,pantry).reduce((sum,{used,stock})=>sum+(stock>0?used/stock:0),0);
}
function waste(items){return items.reduce((cost,p)=>cost+(1-p.needed/p.bought)*p.total,0);}
// Lunch and dinner versions of a recipe can have different IDs and serving sizes.
export function dishKey(meal){return (meal.name||meal.id).trim().toLowerCase();}
export function comparePlanPreferences(a,b,settings){
  if(settings.usePantry){
    const difference=inventoryCoverage(b.quantities,settings.pantry)-inventoryCoverage(a.quantities,settings.pantry);
    if(Math.abs(difference)>1e-8) return difference;
  }
  if(!settings.favoriteMeals?.length) return 0;
  const favorites=new Set(settings.favoriteMeals);
  const count=plan=>new Set(plan.meals.filter((m,i)=>servingsAt(settings,i) && favorites.has(dishKey(m))).map(dishKey)).size;
  return count(b)-count(a);
}
export function quoteMeals(meals,settings){
  const {people,budget,catalog,selected,excluded}=settings;
  const available=stockByIngredient(catalog,selected), quantities={},counts={};
  const occurrences=new Map();
  for(const [index,meal] of meals.entries()){
    const portions=servingsAt(settings,index);
    if(!portions) continue;
    if(!allowedMeal(meal,settings) || !portionFits(meal,settings)) return null;
    counts[meal.id]=(counts[meal.id]??0)+1;
    if(settings.maxOccurrences){
      const key=dishKey(meal),n=(occurrences.get(key)??0)+1;
      if(n>settings.maxOccurrences) return null;
      occurrences.set(key,n);
    }
    for(const [key,qty] of Object.entries(meal.items)){
      if(ingredients[key].exclude?.some(x=>excluded.includes(x))) return null;
      quantities[key]=(quantities[key]??0)+qty*portions;
    }
  }
  const items=[];
  let cost=0;
  for(const [key,q] of Object.entries(quantities)){
    const needed=neededToBuy(key,q,settings);
    if(!needed) continue;
    const item=purchase(available[key],needed);
    if(!item) return null;
    items.push({...item,ingredient:key});
    cost+=item.total;
  }
  return cost<=budget*100?{meals,items,cost,counts,quantities}:null;
}
export function mealCost(meal,plan,people){
  return Math.round(Object.entries(meal.items).reduce((total,[key,quantity])=>{
    const p=plan.items.find(item=>item.ingredient===key);
    if(!p) return total;
    return total+quantity*people/plan.quantities[key]*p.needed*p.total/p.bought;
  },0));
}
export function basketForStore(plan,store){
  const storeIds=[...new Set(Object.values(store.byIngredient).flat().map(p=>p.storeId).filter(Boolean))];
  const quote=storeId=>{
    const items=[],missing=[];
    for(const p of plan.items){
      const choices=store.byIngredient[p.ingredient]??[];
      const alternative=purchase(storeId?choices.filter(p=>p.storeId===storeId):choices,p.needed);
      if(alternative) items.push({...alternative,ingredient:p.ingredient});
      else missing.push(p.ingredient);
    }
    return {items,missing,cost:items.reduce((sum,p)=>sum+p.total,0),address:items[0]?.storeAddress};
  };
  if(storeIds.length<2) return quote();
  return storeIds.map(quote).sort((a,b)=>a.missing.length-b.missing.length || a.cost-b.cost)[0];
}
function withReplacement(plan,index,meal,settings){
  const old=plan.meals[index];
  const replacement=portion(meal,settings.calories,settings.mealsPerDay);
  return plan.meals.map((m,i)=>i===index || settings.batchMode && m.id===old.id?replacement:m);
}
export function ingredientEdits(plan,index,key,settings){
  const current=plan.meals[index];
  if(!current || !Object.hasOwn(current.items,key)) return new Map();
  const available=stockByIngredient(settings.catalog,settings.selected);
  const original=Object.keys(current.items);
  const candidates=allMeals(settings).filter(meal=>meal.slot===current.slot && !Object.hasOwn(meal.items,key)
    && allowedMeal(meal,settings) && Object.keys(meal.items).every(k=>available[k].length))
    .map(meal=>{
      const keys=Object.keys(meal.items);
      const common=keys.filter(k=>original.includes(k)).length;
      return {meal,keys,similarity:common/(original.length+keys.length-common)};
    }).sort((a,b)=>b.similarity-a.similarity || Math.abs(a.meal.minutes-current.minutes)-Math.abs(b.meal.minutes-current.minutes));
  const edits=new Map();
  for(const {meal,keys} of candidates){
    const options=['',...keys.filter(k=>!original.includes(k))].filter(k=>!edits.has(k));
    if(!options.length) continue;
    const meals=withReplacement(plan,index,meal,settings);
    const next=quoteMeals(meals,settings);
    if(next) for(const option of options) edits.set(option,next);
  }
  return edits;
}
export function replaceMeal(plan,index,settings,history=[]){
  return replacementOptions(plan,index,settings,history)[0]??null;
}
export function replacementOptions(plan,index,settings,history=[],without=null){
  const old=plan.meals[index];
  if(!old) return [];
  const others=new Set(plan.meals.filter((_,i)=>i!==index).map(m=>m.id));
  const alternatives=[];
  for(const candidate of allMeals(settings)){
    if(without && Object.hasOwn(candidate.items,without)) continue;
    if(candidate.slot!==old.slot || candidate.id===old.id || !allowedMeal(candidate,settings) || settings.chefOnly && !candidate.generated) continue;
    const meals=withReplacement(plan,index,candidate,settings);
    const next=quoteMeals(meals,settings);
    if(!next) continue;
    const seen=history.lastIndexOf(candidate.id);
    const protein=nutritionTotals(meals[index].items)[1];
    const score=settings.mode==='leftovers'?waste(next.items):settings.mode==='quick'?candidate.minutes:settings.mode==='protein'?-protein:settings.mode==='budget'?next.cost:
      Object.keys(candidate.items).filter(k=>k in old.items).length/Object.keys(candidate.items).length;
    alternatives.push({next,repeat:Number(others.has(candidate.id)),seen,score,liked:preference(candidate,settings)});
  }
  alternatives.sort((a,b)=>a.repeat-b.repeat || a.seen-b.seen || b.liked-a.liked || a.score-b.score || a.next.cost-b.next.cost);
  return alternatives.slice(0,5).map(candidate=>candidate.next);
}
function shuffleKey(value,seed){
  let h=(seed??0)^2166136261;
  for(const ch of value) h=Math.imul(h^ch.charCodeAt(0),16777619);
  h^=h>>>16;h=Math.imul(h,0x45d9f3b);return (h^(h>>>16))>>>0;
}
function expandMealBlocks(meals,blocks,slotCount){
  return blocks.slice(0,meals.length/slotCount).flatMap((days,i)=>
    Array(days).fill(meals.slice(i*slotCount,(i+1)*slotCount)).flat());
}

function* completeProteinMenus(settings,blocks,slots,prefixes){
  // A slot skipped on day one may still need a recipe later in the week.
  const servings=slots.map((_,slot)=>Array.from({length:settings.days},(_,day)=>
    servingsAt(settings,day*slots.length+slot)).find(n=>n>0)??0);
  const daily={...settings,days:1,servings,budget:settings.budget/settings.days};
  const day=searchPlans(daily,['protein']).plans.protein;
  if(!day) return;
  const repeated=Array(settings.days).fill(day.meals).flat();
  for(const prefix of prefixes){
    const firstDays=expandMealBlocks(prefix,blocks,slots.length);
    const meals=firstDays.concat(repeated.slice(firstDays.length));
    const plan=quoteMeals(meals,settings);
    if(plan) yield plan;
  }
}

// Exchanges between equal-sized servings of the same meal type preserve the shopping list.
function balanceDays(meals,settings){
  const width=dailySlots(settings.mealsPerDay).length;
  const entries=meals.map((meal,i)=>({meal,key:dishKey(meal),day:Math.floor(i/width),servings:servingsAt(settings,i),
    nutrients:nutritionTotals(meal.items),source:mainProtein(meal)}));
  const bySlot=new Map();
  for(const entry of entries){
    if(!entry.servings) continue;
    const slot=entry.meal.slot;
    if(!bySlot.has(slot)) bySlot.set(slot,[]);
    bySlot.get(slot).push(entry);
  }
  // Compare an active lunch to other lunches. A skipped meal contributes no target.
  for(const group of bySlot.values()){
    const means=[0,1,2,3].map(k=>group.reduce((sum,e)=>sum+e.nutrients[k],0)/group.length);
    for(const entry of group){
      entry.deviation=entry.nutrients.map((n,k)=>(n-means[k])*[.02,1,.65,.25][k]);
    }
  }
  function dayPenalty(day){
    const totals=[0,0,0,0],start=day*width;
    let penalty=0;
    for(let i=start;i<start+width;i++){
      const e=entries[i];
      if(!e.servings) continue;
      for(let k=0;k<4;k++) totals[k]+=e.deviation[k];
      for(let j=Math.max(0,start-width);j<i;j++){
        if(entries[j].servings && entries[j].key===e.key) penalty+=j<start?36:100;
      }
    }
    return penalty+totals.reduce((sum,n)=>sum+n*n,0);
  }
  function duplicatesSource(index,source){
    if(!source) return false;
    const start=Math.floor(index/width)*width;
    let count=0;
    for(let i=start;i<start+width;i++){
      if(i!==index && entries[i].servings && entries[i].source===source) count++;
    }
    return count>=2;
  }
  const swaps=[];
  for(let i=0;i<entries.length;i++) for(let j=(Math.floor(i/width)+1)*width;j<entries.length;j++){
    const a=entries[i],b=entries[j];
    if(!a.servings || a.servings!==b.servings || a.meal.slot!==b.meal.slot) continue;
    const affected=[...new Set([a.day,b.day,a.day+1,b.day+1])].filter(day=>day<settings.days);
    swaps.push({i,j,affected});
  }
  for(let pass=0;pass<meals.length;pass++){
    const penalties=Array.from({length:settings.days},(_,day)=>dayPenalty(day));
    let best=null,improvement=.001;
    for(const swap of swaps){
      const {i,j,affected}=swap;
      const a=entries[i],b=entries[j];
      if(a.meal.id===b.meal.id || duplicatesSource(i,b.source) || duplicatesSource(j,a.source)) continue;
      entries[i]=b;entries[j]=a;
      const gain=affected.reduce((sum,day)=>sum+penalties[day]-dayPenalty(day),0);
      entries[i]=a;entries[j]=b;
      if(gain>improvement){improvement=gain;best=swap;}
    }
    if(!best) break;
    const {i,j}=best;
    [entries[i],entries[j]]=[entries[j],entries[i]];
  }
  return entries.map(e=>e.meal);
}

export function buildPlans(settings,requestedModes=Object.keys(modes)){
  const result=searchPlans(settings,requestedModes);
  if(hasMacroGoals(settings)){
    // Keep an affordable complete candidate even when the target-guided search runs out of budget.
    const base=searchPlans({...settings,macroGoals:null},requestedModes);
    for(const [mode,plan] of Object.entries(base.plans)){
      const current=result.plans[mode];
      const difference=current?macroDistance(plan,settings)-macroDistance(current,settings):-Infinity;
      const preference=current?comparePlanPreferences(plan,current,settings):-1;
      if(preference<0 || preference===0 && (difference<0 || difference===0 && plan.cost<current.cost)) result.plans[mode]=plan;
    }
    if(base.minimum!==null && (result.minimum===null || base.minimum<result.minimum)){
      result.minimum=base.minimum;result.minimumItems=base.minimumItems;
    }
    // With an explicit target, first use the budget to get closer to the goal.
    // Among equally close options keep the cheaper full basket.
    for(const plan of Object.values(result.plans)){
      const current=result.plans.budget;
      const preference=current?comparePlanPreferences(plan,current,settings):-1;
      const difference=current?macroDistance(plan,settings)-macroDistance(current,settings):-Infinity;
      if(preference<0 || preference===0 && (difference< -0.000001 || Math.abs(difference)<=0.000001 && plan.cost<current.cost)) result.plans.budget=plan;
    }
  }
  if(settings.days<=1) return result;
  const arranged=new Map();
  for(const [mode,plan] of Object.entries(result.plans)){
    if(!arranged.has(plan)){
      const meals=balanceDays(plan.meals,settings);
      arranged.set(plan,quoteMeals(meals,{...settings,mode}));
    }
    result.plans[mode]=arranged.get(plan);
  }
  return result;
}

function searchPlans(settings,requestedModes){
  const {catalog,days,budget,selected,calories}=settings;
  const slots=dailySlots(settings.mealsPerDay);
  const limit=settings.maxOccurrences||Infinity;
  const blockCount=settings.batchMode?Math.max(days<=3?1:2,Math.ceil(days/limit)):days;
  const blocks=Array.from({length:blockCount},(_,i)=>Math.floor(days/blockCount)+Number(i<days%blockCount));
  let firstDay=0;
  const steps=blocks.flatMap(daysInBlock=>{
    const totals=slots.map((_,slot)=>{
      const servings=Array.from({length:daysInBlock},(_,day)=>servingsAt(settings,(firstDay+day)*slots.length+slot));
      return {portions:servings.reduce((a,b)=>a+b,0),occurrences:servings.filter(Boolean).length};
    });
    firstDay+=daysInBlock;
    return totals;
  });
  const available=stockByIngredient(catalog,selected);
  const goals=hasMacroGoals(settings)?settings.macroGoals:null;
  const slotShares=mealShares[slots.length];
  const activeShare=steps.reduce((n,step,i)=>n+step.occurrences*slotShares[slots[i%slots.length]],0)/days;
  const cache=new Map();
  const recent=new Set((settings.recentMenus??[]).flat().map(name=>name.trim().toLowerCase()));
  const favorites=new Set(settings.favoriteMeals);
  const pantry=settings.usePantry?settings.pantry??{}:{};
  const hasPreferences=favorites.size>0 || Object.keys(pantry).length>0;
  function price(k,q){
    const key=k+':'+q;
    if(!cache.has(key)){
      const needed=neededToBuy(k,q,settings);
      cache.set(key,needed?purchase(available[k],needed):{needed:0,bought:1,total:0});
    }
    return cache.get(key);
  }
  const prepared=allMeals(settings).filter(r=>Object.keys(r.items).every(k=>available[k]?.length || settings.pantry?.[k]>0)).map(r=>{
    const m=portion(r,calories,slots.length),parts=Object.entries(m.items);
    if(!portionFits(m,settings)) return null;
    const cart=parts.map(([k,q])=>price(k,q));
    if(cart.some(p=>!p)) return null;
    const nutrients=nutritionTotals(m.items);
    const goalError=goals && activeShare>0?macroError(nutrients,goals,slotShares[m.slot]/activeShare):0;
    const name=dishKey(m);
    return {m,parts,goalError,key:settings.maxOccurrences?'dish:'+name:m.id,familiar:recent.has(name),favorite:favorites.has(name)?name:null,estimate:cart.reduce((n,p)=>n+p.total*p.needed/p.bought,0),protein:nutrients[1],proteinKey:mainProtein(m),like:preference(m,settings),roll:shuffleKey(m.id,settings.seed)};
  }).filter(Boolean);
  const plans={};let minimum=null,minimumItems=[];
  for(const mode of requestedModes){
    const profile={...settings,mode};
    const candidates=slots.map(slot=>{
      const list=prepared.filter(c=>c.m.slot===slot && allowedMeal(c.m,profile));
      const cheap=[...list].sort((a,b)=>a.estimate-b.estimate).slice(0,6);
      function priority(c){
        const variety=c.roll/4294967296+Number(c.familiar)+c.goalError*6;
        const taste=c.like*1.25;
        if(mode==='protein') return -c.protein/20-taste+variety;
        if(mode==='quick') return c.m.minutes/10-taste+variety;
        return variety-taste;
      }
      list.sort((a,b)=>priority(a)-priority(b));
      const techniques=new Map();
      if(mode==='balanced') for(const c of list){
        if(c.m.family && !techniques.has(c.m.family)) techniques.set(c.m.family,c);
      }
      const pantryChoices=Object.keys(pantry).length?list.map(c=>[c,inventoryCoverage(c.m.items,pantry)])
        .filter(([,coverage])=>coverage>0).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([c])=>c):[];
      return [...new Set([...list.slice(0,19),...techniques.values(),...cheap,...list.filter(c=>c.favorite),...pantryChoices])];
    });
    if(candidates.some((c,slot)=>!c.length && steps.some((s,i)=>s.portions && i%slots.length===slot))) continue;
    const proteinPrefixes=[];
    let beam=[{meals:[],quantities:{},counts:{},protein:0,repeats:0,minutes:0,taste:0,goalError:0,coverage:0,favorites:0}];
    for(let i=0;i<steps.length;i++){
      const next=[],position=i%slots.length;
      const {portions,occurrences}=steps[i];
      if(mode==='protein' && days>1 && position===0){
        proteinPrefixes.push(...beam.map(p=>p.meals));
      }
      if(!portions){
        const skipped={id:'skip-'+slots[position],slot:slots[position],items:{},minutes:0,name:'Пропущено'};
        beam=beam.map(p=>({...p,meals:[...p.meals,skipped],cost:p.cost??0}));
        continue;
      }
      const list=candidates[position];
      const proteinOptions=new Set(list.map(c=>c.proteinKey).filter(Boolean));
      for(const plan of beam) for(const c of list){
        const count=plan.counts[c.key]??0;
        if(count+occurrences>limit) continue;
        if(c.proteinKey && position>0 && proteinOptions.size>1 &&
          plan.meals.slice(-position).filter(m=>mainProtein(m)===c.proteinKey).length>=2) continue;
        const quantities={...plan.quantities};
        let coverage=plan.coverage;
        for(const [k,q] of c.parts){
          const before=quantities[k]??0;
          quantities[k]=before+q*portions;
          const stock=pantry[k];
          if(stock>0) coverage+=(Math.min(stock,rawQuantity(k,quantities[k]))-Math.min(stock,rawQuantity(k,before)))/stock;
        }
        const items=Object.entries(quantities).map(([k,q])=>price(k,q));
        if(items.some(p=>!p)) continue;
        const cost=items.reduce((n,p)=>n+p.total,0);
        if(mode!=='budget' && cost>budget*100) continue;
        const previous=plan.meals.at(-slots.length);
        const sameTechnique=mode==='balanced' && c.m.family && previous?.family===c.m.family;
        const repeats=plan.repeats+count+Number(previous?.id===c.m.id)+Number(c.familiar)+(sameTechnique ? 0.5 : 0);
        const protein=plan.protein+c.protein,minutes=plan.minutes+c.m.minutes,taste=plan.taste+c.like;
        let score=cost*.22+repeats*10000-taste*3500;
        if(mode==='budget') score=cost + repeats*.1-taste*.05;
        else if(mode==='leftovers') score=waste(items)+cost*.04+repeats*1200-taste*500;
        else if(mode==='protein') score-=protein*380;
        else if(mode==='quick') score+=minutes*240;
        else {
          score-=Object.keys(quantities).length*650;
          if(mode==='balanced' && position && !settings.batchMode){
            const overlapping=plan.meals.slice(-position).some(meal=>{
              const keys=Object.keys(meal.items).filter(k=>!['oil','onion'].includes(k));
              return keys.length>=2 && keys.every(k=>Object.hasOwn(c.m.items,k));
            });
            if(overlapping) score+=18000;
          }
        }
        const goalError=plan.goalError+c.goalError*occurrences;
        score+=goalError*65000;
        const favorites=plan.favorites+Number(c.favorite!==null && !plan.meals.some(m=>dishKey(m)===c.favorite));
        next.push({meals:[...plan.meals,c.m],quantities,counts:{...plan.counts,[c.key]:count+occurrences},cost,score,protein,minutes,repeats,taste,goalError,coverage,favorites});
      }
      next.sort((a,b)=>{
        if(hasPreferences){
          const affordable=Number(a.cost>budget*100)-Number(b.cost>budget*100);
          if(affordable) return affordable;
          if(a.cost<=budget*100){
            const coverage=b.coverage-a.coverage;
            if(Math.abs(coverage)>1e-8) return coverage;
            if(a.favorites!==b.favorites) return b.favorites-a.favorites;
          }
        }
        return a.score-b.score;
      });
      const seen=new Set();beam=[];
      for(const p of next){
        const signature=Object.entries(p.counts).sort().join('|');
        if(seen.has(signature)) continue;
        beam.push(p);seen.add(signature);if(beam.length===8) break;
      }
      if((mode==='protein' && days>1 || hasPreferences) && next.length>beam.length){
        const affordable=next.reduce((best,p)=>p.cost<best.cost?p:best);
        if(!beam.includes(affordable)) beam.push(affordable);
      }
      if(!beam.length) break;
    }
    for(const p of beam){
      if(minimum===null || p.cost<minimum){
        minimum=p.cost;
        minimumItems=Object.entries(p.quantities).map(([k,q])=>price(k,q)).filter(item=>item.shop);
      }
      if(p.cost<=budget*100){
        const meals=expandMealBlocks(p.meals,blocks,slots.length);
        const priced=quoteMeals(meals,profile);
        if(priced){
          if(!goals){plans[mode]=priced;break;}
          const current=plans[mode];
          const difference=current?macroDistance(priced,settings)-macroDistance(current,settings):-Infinity;
          const preference=current?comparePlanPreferences(priced,current,settings):-1;
          if(preference<0 || preference===0 && (difference<0 || difference===0 && priced.cost<current.cost)) plans[mode]=priced;
        }
      }
    }
    if(mode==='protein' && days>1 && (!plans.protein || limit>=days)){
      const current=plans.protein;
      let mostProtein=current?nutritionTotals(current.quantities)[1]:-Infinity;
      // Weekly beam pruning can discard an affordable daily baseline that fits the full week.
      for(const plan of completeProteinMenus(profile,blocks,slots,current?[[]]:proteinPrefixes)){
        const grams=nutritionTotals(plan.quantities)[1];
        const preference=plans.protein?comparePlanPreferences(plan,plans.protein,settings):-1;
        if(preference<0 || preference===0 && (grams>mostProtein || grams===mostProtein && plan.cost<plans.protein.cost)){
          plans.protein=plan;
          mostProtein=grams;
        }
        const budgetPreference=plans.budget?comparePlanPreferences(plan,plans.budget,settings):-1;
        if(budgetPreference<0 || budgetPreference===0 && plan.cost<plans.budget.cost) plans.budget=plan;
        if(minimum===null || plan.cost<minimum){minimum=plan.cost;minimumItems=plan.items;}
      }
    }
  }
  const cheapest=Object.values(plans).sort((a,b)=>comparePlanPreferences(a,b,settings)||a.cost-b.cost)[0];
  if(cheapest && (!plans.budget || !goals && (comparePlanPreferences(cheapest,plans.budget,settings)||cheapest.cost-plans.budget.cost)<0)) plans.budget=cheapest;
  return {plans,minimum,minimumItems};
}

export function mealNutrition(meal){
  return {total:nutritionTotals(meal.items).map(Math.round),estimated:true};
}

export function menuNutrition(meals,settings){
  const width=dailySlots(settings.mealsPerDay).length;
  const days=Array.from({length:Math.ceil(meals.length/width)},()=>[0,0,0,0]);
  const total=[0,0,0,0];
  for(const [i,meal] of meals.entries()){
    if(!servingsAt(settings,i)) continue;
    const day=days[Math.floor(i/width)];
    nutritionTotals(meal.items).forEach((value,k)=>{day[k]+=value;total[k]+=value;});
  }
  return {days,total};
}
