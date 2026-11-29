import {ingredients,recipes,slots,needsOven} from './recipes.mjs';

import {kitchen} from './chef.mjs';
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
    const qty=p.isWeight ? Math.ceil(needed/100)*100 : Math.ceil(needed/p.size);
    const bought=p.isWeight ? qty : qty*p.size;
    const total=p.isWeight ? Math.round(qty*p.price/1000) : qty*p.price;
    if(!Number.isFinite(total)) continue;
    if(!best || total<best.total || (total===best.total && bought<best.bought)) best={...p,qty,bought,total,needed};
  }
  return best;
}
const mealShares={breakfast:.28,lunch:.37,dinner:.35};
export function portion(meal,calories){
  if(!calories) return meal;
  const energy=(key,qty)=>ingredients[key].nutrition[0]*qty/(ingredients[key].unit==='шт'?1:100);
  const target=calories*mealShares[meal.slot];
  const entries=Object.entries(meal.items);
  const base=entries.reduce((sum,[key,qty])=>sum+energy(key,qty),0);
  const items={};
  let adjustable=base,remaining=target;
  for(const [key,qty] of entries){
    if(ingredients[key].unit!=='шт') continue;
    items[key]=Math.max(1,Math.round(qty*target/base));
    remaining-=energy(key,items[key]);
    adjustable-=energy(key,qty);
  }
  for(const [key,qty] of entries){
    if(items[key]===undefined) items[key]=Math.max(1,Math.round(qty*remaining/adjustable));
  }
  return {...meal,items};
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
export function allMeals(s){return [...cookbook,...(s.custom??[])];}
function preference(m,s){return Object.keys(m.items).filter(k=>s.liked?.includes(k)).length;}
function waste(items){return items.reduce((cost,p)=>cost+(1-p.needed/p.bought)*p.total,0);}
export function quoteMeals(meals,settings){
  const {people,budget,catalog,selected,excluded}=settings;
  const available=stockByIngredient(catalog,selected), quantities={},counts={};
  for(const meal of meals){
    if(!allowedMeal(meal,settings)) return null;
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
export function replaceMeal(plan,index,settings,history=[]){
  const old=plan.meals[index];
  if(!old) return null;
  const others=new Set(plan.meals.filter((_,i)=>i!==index).map(m=>m.id));
  const alternatives=[];
  for(const candidate of allMeals(settings)){
    if(candidate.slot!==old.slot || candidate.id===old.id || !allowedMeal(candidate,settings) || settings.chefOnly && !candidate.generated) continue;
    const meals=plan.meals.slice();
    meals[index]=portion(candidate,settings.calories);
    const next=quoteMeals(meals,settings);
    if(!next) continue;
    const seen=history.lastIndexOf(candidate.id);
    const protein=mealNutrition(meals[index],next.items,new Map()).total[1];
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
  const available=stockByIngredient(catalog,selected);
  const cache=new Map();
  function price(k,q){
    const key=k+':'+q;
    if(!cache.has(key)) cache.set(key,purchase(available[k],Math.ceil(q/(ingredients[k].yield??1))));
    return cache.get(key);
  }
  const prepared=allMeals(settings).filter(r=>Object.keys(r.items).every(k=>available[k]?.length)).map(r=>{
    const m=portion(r,calories),parts=Object.entries(m.items);
    const cart=parts.map(([k,q])=>price(k,q*people));
    if(cart.some(p=>!p)) return null;
    return {m,parts,estimate:cart.reduce((n,p)=>n+p.total*p.needed/p.bought,0),protein:mealNutrition(m,[],new Map()).total[1],like:preference(m,settings),roll:shuffleKey(m.id,settings.seed)};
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
    for(let i=0;i<days*3;i++){
      const next=[];
      for(const plan of beam) for(const c of candidates[i%3]){
        const quantities={...plan.quantities};
        for(const [k,q] of c.parts) quantities[k]=(quantities[k]??0)+q*people;
        const items=Object.entries(quantities).map(([k,q])=>price(k,q));
        const cost=items.reduce((n,p)=>n+p.total,0);
        if(mode!=='budget' && cost>budget*100) continue;
        const count=plan.counts[c.m.id]??0, repeats=plan.repeats+count+(plan.meals.at(-3)?.id===c.m.id?1:0);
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
      if(p.cost<=budget*100){plans[mode]=quoteMeals(p.meals,profile);break;}
    }
  }
  return {plans,minimum};
}

export function mealNutrition(meal,items,details){
  const total=[0,0,0,0];
  let estimated=false;
  for(const [key,q] of Object.entries(meal.items)){
    const chosen=items.find(p=>p.ingredient===key);
    const spec=ingredients[key];
    const detail=chosen&&!['eggs','oil','milk'].includes(key)?details.get(chosen.shop+':'+chosen.id):null;
    if(!detail) estimated=true;
    (detail??spec.nutrition).forEach((n,i)=>{total[i]+=n*(spec.unit==='шт'?q:q/100);});
  }
  return {total:total.map(Math.round),estimated};
}
