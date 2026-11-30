import test from 'node:test';
import assert from 'node:assert/strict';
import {ingredients,recipes,ingredientNutrition,nutritionTotals,productNutrition} from '../recipes.mjs';
import {cookbook,allowedMeal,buildPlans,replaceMeal,quoteMeals,ingredientEdits,mealCost,basketForStore,portion,mealNutrition} from '../planner.mjs';
import {validateIdea,invent} from '../ollama.mjs';
import {batchRecipes,batchSchedule,splitCookedWeight} from '../batch.mjs';
import initial from '../initial.mjs';
const settings={catalog:initial.moscow,selected:initial.moscow.map(s=>s.shop.key),excluded:[],calories:2250,days:3,people:2,budget:3500,seed:42,liked:['carrot'],disliked:['mushroom'],maxMinutes:40};
test('Режимы, покупки и ограничения',()=>{
  const {plans}=buildPlans(settings);
  assert.equal(Object.keys(plans).length,6);
  for(const [mode,p] of Object.entries(plans)){
    const opts={...settings,mode};assert.equal(p.meals.length,9);assert(p.cost<=350000);
    assert.equal(p.items.reduce((n,item)=>n+item.total,0),p.cost);assert(p.meals.every(m=>allowedMeal(m,opts)));
    const updated=replaceMeal(p,2,{...opts,chefOnly:true});
    assert(updated && updated.meals[2].generated);assert.equal(updated.meals.filter((m,i)=>m.id!==p.meals[i].id).length,1);
    assert.equal(quoteMeals(updated.meals,opts).cost,updated.cost);
  }
  assert(!allowedMeal({name:'Картофель',method:'Запеките на противне.',items:{potato:200},minutes:25},{...settings,noOven:true}));
  assert(plans.quick.meals.every(m=>m.minutes<=25));
  assert(plans.veggie.meals.every(m=>Object.keys(m.items).every(k=>!ingredients[k].exclude?.some(x=>['meat','fish'].includes(x)))));
  assert(plans.balanced.meals.every(m=>!('mushroom' in m.items)));
});
test('Блюда воспроизводимы по ID, новая подборка меняет меню',()=>{
  assert.equal(new Set(cookbook.map(r=>r.id)).size,cookbook.length);
  assert(cookbook.length>recipes.length+300);
  for(const r of cookbook) assert(Object.keys(r.items).every(k=>ingredients[k] && r.items[k]>0));
  const ids=seed=>buildPlans({...settings,seed}).plans.balanced.meals.map(r=>r.id);
  assert.deepEqual(ids(5),ids(5));assert.notDeepEqual(ids(5),ids(3782));
  assert.deepEqual(buildPlans({...settings,selected:[]}).plans,{});
});
test('ИИ-повар принимает только разрешённые продукты и порции',()=>{
  const request={slot:'lunch',keys:['rice','carrot'],maxMinutes:25};
  const draft={name:'Рис с морковными лентами',minutes:23,steps:['Сварите рис.','Нарежьте морковь лентами и потушите с водой.'],products:[{key:'rice',quantity:85},{key:'carrot',quantity:110}]};
  assert.equal(validateIdea(draft,request).items.rice,85);
  assert.throws(()=>validateIdea({...draft,minutes:55},request));
  assert.throws(()=>validateIdea({...draft,steps:['Разогрейте духовку.','Запеките овощи.']},{...request,noOven:true}));
  assert.throws(()=>validateIdea(draft,{...request,keys:['rice']}));
  assert.throws(()=>validateIdea({...draft,products:[...draft.products,{key:'rice',quantity:-50}]},request));
});
test('Контракт с локальным Ollama: список моделей, запрос JSON и разбор',async t=>{
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url==='http://127.0.0.1:11434/api/tags') return Response.json({models:[{name:'test-local',size:1000}]});
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    const body=JSON.parse(init.body);assert.equal(body.model,'test-local');assert.equal(body.stream,false);
    return Response.json({message:{content:JSON.stringify({name:'Овсяная чаша',minutes:15,steps:['Отварите хлопья в воде.','Добавьте измельчённый банан.'],products:[{key:'oats',quantity:65},{key:'banana',quantity:110}]})}});
  });
  assert.equal((await invent({slot:'breakfast',keys:['oats','banana'],maxMinutes:20})).items.oats,65);
});

test('Три, четыре и пять приёмов: правка ингредиента и пересчёт корзины',()=>{
  for(const count of [3,4,5]){
    const opts={...settings,mealsPerDay:count,mode:'budget'};
    const {plans}=buildPlans(opts);
    const plan=plans.budget;
    assert.equal(plan.meals.length,count*opts.days);
    assert.equal(plan.meals.filter(m=>m.slot==='snack').length,(count-3)*opts.days);
    assert(plan.meals.every(m=>mealCost(m,plan,opts.people)>0));
    const [key]=Object.keys(plan.meals[0].items);
    const revised=ingredientEdits(plan,0,key,opts).get('');
    assert(revised);
    assert(!Object.hasOwn(revised.meals[0].items,key));
    assert.deepEqual(revised.meals.slice(1),plan.meals.slice(1));
    const empty=basketForStore(revised,{byIngredient:{}});
    assert.deepEqual(empty.missing,revised.items.map(p=>p.ingredient));
  }
});

test('Справочные КБЖУ всех рецептов считаются из сырой съедобной части и сухих круп',()=>{
  assert.equal(ingredientNutrition('oats',100)[0],379);
  assert.equal(ingredientNutrition('oats',60)[0],227.4);
  assert.equal(ingredientNutrition('eggs',2)[0],143);
  assert.equal(productNutrition({ingredient:'oats',nutrition:[300,8,5,40]}).values[0],379);
  for(const recipe of [...cookbook,...batchRecipes]){
    const meal=portion(recipe,null,3);
    assert(meal.items.oats===undefined || meal.items.oats<=90);
    const expected=Object.entries(meal.items).reduce((sum,[key,q])=>sum+q*ingredients[key].nutrition[0]/(ingredients[key].unit==='шт'?1:100),0);
    assert(expected>0 && Number.isFinite(expected),recipe.id);
    assert.equal(mealNutrition(meal).total[0],Math.round(expected),recipe.id);
  }
  const breakfast=portion(recipes.find(r=>r.id==='oats'),null);
  assert(breakfast.items.oats<90 && breakfast.items.cottage>0);
  assert(Math.abs(nutritionTotals(breakfast.items)[0]-560)<5);
});

test('Заготовки на неделю покрывают все приёмы, а партии сходятся с корзиной',()=>{
  for(const mealsPerDay of [3,4,5]){
    const opts={...settings,batchMode:true,days:7,mealsPerDay,mode:'budget'};
    const plan=buildPlans(opts).plans.budget;
    const batches=batchSchedule(plan.meals,opts.people,mealsPerDay);
    assert.equal(plan.meals.length,7*mealsPerDay);
    assert(batches.length<=2*mealsPerDay);
    assert.equal(batches.reduce((n,b)=>n+b.servings,0),7*mealsPerDay*opts.people);
    const quantities={};
    for(const b of batches){
      assert.equal(b.uses.reduce((n,use)=>n+use.portions,0),b.servings);
      const byIngredient={...b.cook,...b.fresh};
      for(const [key,quantity] of Object.entries(byIngredient)) quantities[key]=(quantities[key]??0)+quantity*b.servings;
      for(const use of b.uses) if(use.day>=2 && Object.keys(b.cook).length) assert.equal(use.storage,'Морозилка');
    }
    assert.deepEqual(quantities,plan.quantities);
  }
  const rice=batchRecipes.find(r=>r.id==='batch-apple-rice');
  const [entry]=batchSchedule([rice,rice],2,1);
  assert.deepEqual(entry.uses.map(use=>use.storage),['Холодильник','Морозилка']);
  assert.equal(entry.water[0].ml*entry.servings,rice.items.rice*2*4);
  const {grams,remainder}=splitCookedWeight(2173,8);
  assert.equal(grams*8+remainder,2173);
  assert.equal(splitCookedWeight(0,8),null);
});
