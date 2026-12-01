import test from 'node:test';
import assert from 'node:assert/strict';
import initial from '../initial.mjs';
import {api} from '../server.mjs';
import {buildStorePlans,mixedQuote,reprice,usableCatalog,findMacroAlternative,macroProgress} from '../shopping.mjs';
import {batchSchedule} from '../batch.mjs';
import {ingredients,nutritionTotals} from '../recipes.mjs';

function stockedShop(shop,keys,price){
  return {shop:{key:shop},byIngredient:Object.fromEntries(keys.map((key,i)=>[
    key,[{shop,id:i+1,name:key,size:ingredients[key].unit==='шт'?10:500,price,unit:ingredients[key].unit??'г'}],
  ]))};
}

test('Смешанный режим подбирает блюда из объединённого ассортимента и сохраняет выбранные сети',()=>{
  const first=stockedShop('a',['oats','milk','banana','cottage'],9000);
  const second=stockedShop('b',['rice','chicken','carrot','tomato','oil','potato','onion'],8000);
  const other=stockedShop('c',[...Object.keys(first.byIngredient),...Object.keys(second.byIngredient)],100);
  const s={...settings,days:1,people:1,batchMode:true,selected:['a','b'],catalog:[first,second,other]};
  assert.deepEqual(buildStorePlans(s).plans,{});
  const plan=buildStorePlans({...s,shoppingMode:'multi'}).plans.budget;
  assert.deepEqual(new Set(plan.items.map(p=>p.shop)),new Set(['a','b']));
  assert.equal(plan.cost,plan.items.reduce((sum,p)=>sum+p.total,0));
  assert.deepEqual(reprice(plan,{...s,selected:['c']}).items,plan.items);
});

test('Цена смешанного меню не превышает пересчёт самого дешёвого найденного меню одной сети',()=>{
  const single=buildStorePlans(settings).plans.budget;
  const pooled=buildStorePlans({...settings,shoppingMode:'multi'}).plans.budget;
  assert(pooled.cost<=mixedQuote(single,settings.catalog).cost);
  assert(pooled.cost<=single.cost);
});

const settings={catalog:initial.moscow,selected:initial.moscow.map(s=>s.shop.key),days:3,people:2,seed:1,budget:8000,mealsPerDay:3,excluded:[],mode:'balanced'};

test('Недобор белка оставляет доступную корзину, повышение бюджета подтверждено полной корзиной',()=>{
  const opts={...settings,selected:['market'],people:1,days:1,calories:3000,budget:300,mode:'budget',macroGoals:{protein:194}};
  const plan=buildStorePlans(opts).plans.budget;
  const row=macroProgress(plan,opts)[0];
  assert.ok(plan.cost<=30000 && row.gap>1);
  assert.equal(row.gap,Math.round((194-row.actual)*10)/10);
  const offer=findMacroAlternative(opts,plan);
  assert.ok(offer.cost>30000 && Math.abs(macroProgress(offer,opts)[0].gap)<row.gap);
  assert.equal(reprice(offer,{...opts,budget:Math.ceil(offer.cost/100)}).cost,offer.cost);
  assert.equal(opts.budget,300);
  assert.equal(findMacroAlternative({...opts,macroGoals:{}},plan),null);
});

test('Пустой рацион не выдаётся за ноль белка, отсутствие продуктов не лечится доплатой',()=>{
  const opts={...settings,selected:[],budget:100,macroGoals:{protein:194}};
  assert.deepEqual(macroProgress(null,opts)[0],{key:'protein',actual:null,goal:194,gap:null});
  assert.equal(findMacroAlternative(opts,null),null);
});

test('Белковый режим сохраняет более богатое белком меню при добавлении магазина',()=>{
  const opts={...settings,people:1,days:7,budget:2100};
  const protein=plan=>Math.round(nutritionTotals(plan.quantities)[1]);
  const selected=['market','hyper'];
  const inEach=selected.map(shop=>buildStorePlans({...opts,selected:[shop]}).plans.protein);
  const mostProtein=Math.max(...inEach.map(protein));
  for(const shoppingMode of ['single','multi']){
    const plan=buildStorePlans({...opts,selected,shoppingMode}).plans.protein;
    assert.ok(plan.cost<=210000 && protein(plan)>=mostProtein);
  }
});

test('Просроченные снимки, истёкшие акции и скидки без карты не участвуют в сумме',async t=>{
  const now=Date.parse('2026-12-05T12:00:00Z');
  const offers=[{id:1,referenceOn:'2026-11-30'},{id:2,validUntil:now},{id:3,priceCondition:'По карте'},{id:4}];
  const store={shop:{key:'magnit'},checkedAt:now,byIngredient:{rice:offers}};
  assert.deepEqual(usableCatalog([store],[],now)[0].byIngredient.rice.map(p=>p.id),[4]);
  assert.deepEqual(usableCatalog([store],['magnit'],now)[0].byIngredient.rice.map(p=>p.id),[3,4]);
  t.mock.method(Date,'now',()=>now);
  const {catalog}=await (await api(new Request('http://localhost/api/catalog?city=moscow'))).json();
  assert(!catalog.some(s=>s.shop.key==='five'));
});

test('Один магазин, пересчёт сохранённого меню и запасы до округления до упаковок',()=>{
  const plan=buildStorePlans(settings).plans.balanced;
  assert(plan && plan.items.every(p=>p.shop===plan.shop));
  const split=mixedQuote(plan,settings.catalog);
  assert(!split.missing.length && split.cost<=plan.cost);
  const item=plan.items.find(p=>p.needed>1);
  const revised=reprice(plan,{...settings,budget:1,pantry:{[item.ingredient]:item.needed-1}});
  assert.equal(revised.items.find(p=>p.ingredient===item.ingredient).needed,1);
  const covered=reprice(plan,{...settings,pantry:{[item.ingredient]:item.needed}});
  assert(!covered.items.some(p=>p.ingredient===item.ingredient));
  assert.deepEqual(covered.meals,plan.meals);
  assert.equal(reprice(plan,{...settings,catalog:[]}),null);
});

test('Пропуски и разное число порций сходятся с закупкой и контейнерами',()=>{
  const s={...settings,servings:{0:0,1:3,3:0,6:0},batchMode:true};
  const p=buildStorePlans(s).plans.budget;
  assert(p);
  const batches=batchSchedule(p.meals,s.people,s.mealsPerDay,s.servings);
  assert.equal(batches.reduce((n,b)=>n+b.servings,0),13);
  const quantities={};
  for(const b of batches) for(const [k,q] of Object.entries(b.meal.items)) quantities[k]=(quantities[k]??0)+q*b.servings;
  assert.deepEqual(p.quantities,quantities);
});
