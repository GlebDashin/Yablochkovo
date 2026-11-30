import {ingredients,recipes,needsOven,nutritionTotals,ingredientNutrition} from './recipes.mjs';

import {kitchen} from './chef.mjs';
import {batchRecipes} from './batch.mjs';
export const cookbook=[...recipes,...kitchen()];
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
function portionFits(meal,settings){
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
  if(s.noOven && needsOven(m)) return false;
  const keys=Object.keys(m.items);
  if(s.mode==='quick' && m.minutes>25 || s.maxMinutes && m.minutes>s.maxMinutes) return false;
  const exclusions=s.mode==='veggie'?[...s.excluded,'meat','fish']:s.excluded;
  return keys.every(k=>ingredients[k] && !s.disliked?.includes(k) && !ingredients[k].exclude?.some(x=>exclusions.includes(x)));
}
export function eligibleKeys(available,s){
  return Object.keys(available).filter(k=>available[k].length && allowedMeal({items:{[k]:1},minutes:0},s));
}
export function allMeals(s){return s.batchMode?batchRecipes:[...cookbook,...(s.custom??[])];}
function preference(m,s){return Object.keys(m.items).filter(k=>s.liked?.includes(k)).length;}
function waste(items){return items.reduce((cost,p)=>cost+(1-p.needed/p.bought)*p.total,0);}
export function quoteMeals(meals,settings){
  const {people,budget,catalog,selected,excluded}=settings;
  const available=stockByIngredient(catalog,selected), quantities={},counts={};
  for(const meal of meals){
    if(!allowedMeal(meal,settings) || !portionFits(meal,settings)) return null;
    counts[meal.id]=(counts[meal.id]??0)+1;
    for(const [key,qty] of Object.entries(meal.items)){
      if(ingredients[key].exclude?.some(x=>excluded.includes(x))) return null;
      quantities[key]=(quantities[key]??0)+qty*people;
    }
  }
  const items=[];
  let cost=0;
  for(const [key,q] of Object.entries(quantities)){
    const item=purchase(available[key],Math.ceil(q/(ingredients[key].yield??1)));
    if(!item) return null;
    items.push({...item,ingredient:key});
    cost+=item.total;
  }
  return cost<=budget*100?{meals,items,cost,counts,quantities}:null;
}
export function mealCost(meal,plan,people){
  return Math.round(Object.entries(meal.items).reduce((total,[key,quantity])=>{
    const p=plan.items.find(item=>item.ingredient===key);
    return total+quantity*people/(ingredients[key].yield??1)*p.total/p.bought;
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
  const old=plan.meals[index];
  if(!old) return null;
  const others=new Set(plan.meals.filter((_,i)=>i!==index).map(m=>m.id));
  const alternatives=[];
  for(const candidate of allMeals(settings)){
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
  return alternatives[0]?.next??null;
}
function shuffleKey(value,seed){
  let h=(seed??0)^2166136261;
  for(const ch of value) h=Math.imul(h^ch.charCodeAt(0),16777619);
  h^=h>>>16;h=Math.imul(h,0x45d9f3b);return (h^(h>>>16))>>>0;
}
export function buildPlans(settings){
  const {catalog,days,people,budget,selected,calories}=settings;
  const slots=dailySlots(settings.mealsPerDay);
  const blocks=settings.batchMode?(days<=3?[days]:[Math.ceil(days/2),Math.floor(days/2)]):Array(days).fill(1);
  const servingsPerStep=blocks.flatMap(n=>Array(slots.length).fill(n));
  const available=stockByIngredient(catalog,selected);
  const cache=new Map();
  function price(k,q){
    const key=k+':'+q;
    if(!cache.has(key)) cache.set(key,purchase(available[k],Math.ceil(q/(ingredients[k].yield??1))));
    return cache.get(key);
  }
  const prepared=allMeals(settings).filter(r=>Object.keys(r.items).every(k=>available[k]?.length)).map(r=>{
    const m=portion(r,calories,slots.length),parts=Object.entries(m.items);
    if(!portionFits(m,settings)) return null;
    const cart=parts.map(([k,q])=>price(k,q*people));
    if(cart.some(p=>!p)) return null;
    return {m,parts,estimate:cart.reduce((n,p)=>n+p.total*p.needed/p.bought,0),protein:nutritionTotals(m.items)[1],proteinKey:mainProtein(m),like:preference(m,settings),roll:shuffleKey(m.id,settings.seed)};
  }).filter(Boolean);
  const plans={};let minimum=null;
  for(const mode of Object.keys(modes)){
    const profile={...settings,mode};
    const candidates=slots.map(slot=>{
      const list=prepared.filter(c=>c.m.slot===slot && allowedMeal(c.m,profile));
      const cheap=[...list].sort((a,b)=>a.estimate-b.estimate).slice(0,6);
      function priority(c){
        const variety=c.roll/4294967296;
        const taste=c.like*1.25;
        if(mode==='protein') return -c.protein/20-taste+variety;
        if(mode==='quick') return c.m.minutes/10-taste+variety;
        return variety-taste;
      }
      return [...new Set([...list.sort((a,b)=>priority(a)-priority(b)).slice(0,19),...cheap])];
    });
    if(candidates.some(c=>!c.length)) continue;
    let beam=[{meals:[],quantities:{},counts:{},protein:0,repeats:0,minutes:0,taste:0}];
    for(let i=0;i<servingsPerStep.length;i++){
      const next=[],position=i%slots.length,list=candidates[position];
      const proteinOptions=new Set(list.map(c=>c.proteinKey).filter(Boolean));
      for(const plan of beam) for(const c of list){
        if(c.proteinKey && position>0 && proteinOptions.size>1 &&
          plan.meals.slice(-position).filter(m=>mainProtein(m)===c.proteinKey).length>=2) continue;
        const quantities={...plan.quantities};
        for(const [k,q] of c.parts) quantities[k]=(quantities[k]??0)+q*people*servingsPerStep[i];
        const items=Object.entries(quantities).map(([k,q])=>price(k,q));
        const cost=items.reduce((n,p)=>n+p.total,0);
        if(mode!=='budget' && cost>budget*100) continue;
        const count=plan.counts[c.m.id]??0, repeats=plan.repeats+count+(plan.meals.at(-slots.length)?.id===c.m.id?1:0);
        const protein=plan.protein+c.protein,minutes=plan.minutes+c.m.minutes,taste=plan.taste+c.like;
        let score=cost*.22+repeats*10000-taste*3500;
        if(mode==='budget') score=cost + repeats*.1-taste*.05;
        else if(mode==='leftovers') score=waste(items)+cost*.04+repeats*1200-taste*500;
        else if(mode==='protein') score-=protein*380;
        else if(mode==='quick') score+=minutes*240;
        else score-=Object.keys(quantities).length*650;
        next.push({meals:[...plan.meals,c.m],quantities,counts:{...plan.counts,[c.m.id]:count+1},cost,score,protein,minutes,repeats,taste});
      }
      next.sort((a,b)=>a.score-b.score);
      const seen=new Set();beam=[];
      for(const p of next){
        const signature=Object.entries(p.counts).sort().join('|');
        if(seen.has(signature)) continue;
        beam.push(p);seen.add(signature);if(beam.length===8) break;
      }
      if(!beam.length) break;
    }
    for(const p of beam){
      minimum=Math.min(minimum??Infinity,p.cost);
      if(p.cost<=budget*100){
        const meals=blocks.flatMap((days,i)=>Array.from({length:days},()=>p.meals.slice(i*slots.length,(i+1)*slots.length)).flat());
        plans[mode]=quoteMeals(meals,profile);break;
      }
    }
  }
  const cheapest=Object.values(plans).sort((a,b)=>a.cost-b.cost)[0];
  if(cheapest && (!plans.budget || cheapest.cost<plans.budget.cost)) plans.budget=cheapest;
  return {plans,minimum};
}

export function mealNutrition(meal){
  return {total:nutritionTotals(meal.items).map(Math.round),estimated:true};
}
