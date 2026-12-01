import test from 'node:test';
import assert from 'node:assert/strict';
import {ingredients,recipes,ingredientNutrition,nutritionTotals,productNutrition} from '../recipes.mjs';
import {cookbook,allMeals,recipeCatalog,allowedMeal,buildPlans,replaceMeal,quoteMeals,ingredientEdits,mealCost,basketForStore,portion,mealNutrition,menuNutrition,dishKey,inventoryUsage} from '../planner.mjs';
import {validateIdea,invent} from '../ollama.mjs';
import {batchRecipes,batchSchedule,splitCookedWeight} from '../batch.mjs';
import initial from '../initial.mjs';
import {dishPhoto,dishVisual} from '../public/dish-photos.js';
import {inventoryQuantity} from '../public/pantry.js';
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
test('Белковое меню на неделю укладывается в семь дневных бюджетов',()=>{
  const opts={catalog:initial.moscow,selected:['market'],people:1,mealsPerDay:3,excluded:[],seed:1,mode:'protein'};
  const day=buildPlans({...opts,days:1,budget:300}).plans.protein;
  assert.ok(day && day.cost<=30000);
  const week={...opts,days:7,budget:2100};
  const repeated=quoteMeals(Array(7).fill(day.meals).flat(),week);
  assert.ok(repeated && repeated.cost<=7*day.cost);
  const {plans,minimum}=buildPlans(week);
  assert.ok(plans.protein);
  assert.deepEqual(plans.protein.meals.map(m=>m.slot),Array(7).fill(['breakfast','lunch','dinner']).flat());
  assert.deepEqual(quoteMeals(plans.protein.meals,week),plans.protein);
  assert.ok(nutritionTotals(plans.protein.quantities)[1]>=nutritionTotals(repeated.quantities)[1]);
  assert.ok(plans.budget.cost<=repeated.cost && minimum<=plans.budget.cost);
});

test('Запасов на один белковый день недостаточно для недели без докупки',()=>{
  const pantry={buckwheat:280,apple:200,cottage:137,carrot:270,lentils:153,onion:60,oil:18};
  const opts={catalog:[],selected:[],pantry,excluded:[],people:1,seed:1};
  assert.equal(buildPlans({...opts,days:1,budget:300}).plans.protein?.cost,0);
  assert.equal(buildPlans({...opts,days:7,budget:2100}).plans.protein,undefined);
});

test('Остатки пересчитываются в сырые граммы и могут определять выбор блюд на неделю',()=>{
  assert.equal(inventoryQuantity('apple',3,'шт'),450);
  assert.equal(inventoryQuantity('apple',450,'г'),450);
  assert.equal(inventoryQuantity('eggs',9,'шт'),9);
  assert.equal(inventoryQuantity('milk',250,'мл'),250);
  assert.equal(inventoryQuantity('milk',3,'шт'),0);
  assert.deepEqual(inventoryUsage({apple:270,eggs:3},{apple:450,eggs:9}),[
    {key:'apple',stock:450,used:300,remaining:150},{key:'eggs',stock:9,used:3,remaining:6},
  ]);
  const pantry={apple:450,eggs:9,beet:1200,lentils:400,banana:1450};
  const options={...settings,selected:['market'],days:7,people:1,calories:null,mealsPerDay:3,liked:[],disliked:[],maxMinutes:0,pantry};
  const basic=buildPlans(options,['balanced']).plans.balanced;
  const priority=buildPlans({...options,usePantry:true},['balanced']).plans.balanced;
  assert.ok(inventoryUsage(basic.quantities,pantry).some(r=>r.remaining>0));
  assert.ok(inventoryUsage(priority.quantities,pantry).every(r=>r.remaining===0));
  assert.ok(priority.cost<=options.budget*100);
  assert.equal(priority.meals.length,21);
  for(const item of priority.items){
    assert.equal(item.needed,Math.max(0,Math.ceil(priority.quantities[item.ingredient]/(ingredients[item.ingredient].yield??1))-(pantry[item.ingredient]??0)));
  }
});

test('Любимое блюдо получает приоритет в рамках бюджета и ограничений',()=>{
  const meal=cookbook.find(m=>m.name==='Молочная овсянка с йогуртом и бананом');
  const options={...settings,selected:['market'],days:1,people:1,calories:null,liked:[],disliked:[],maxMinutes:0};
  assert.ok(!buildPlans(options,['balanced']).plans.balanced.meals.some(m=>m.name===meal.name));
  const preferred={...options,favoriteMeals:[dishKey(meal)]};
  assert.ok(buildPlans(preferred,['balanced']).plans.balanced.meals.some(m=>m.name===meal.name));
  const excluded=buildPlans({...preferred,excluded:['dairy']},['balanced']).plans.balanced;
  assert.ok(!excluded.meals.some(m=>m.name===meal.name));
  assert.ok(excluded.cost<=options.budget*100);
});

test('Лимит блюда действует на весь рацион, включая обеденную и вечернюю версии',()=>{
  const opts={...settings,days:7,people:1,budget:2100,seed:1,calories:null,selected:['market'],
    liked:[],disliked:[],maxMinutes:0,mealsPerDay:3,maxOccurrences:1};
  const {plans}=buildPlans(opts);
  assert.ok(plans.protein);
  for(const plan of Object.values(plans)){
    assert.equal(new Set(plan.meals.map(m=>m.name)).size,21);
    assert.ok(plan.cost<=210000);
  }
  const lunch=cookbook.find(m=>m.id==='chef-salad-lunch-buckwheat-cucumber-tuna-oil');
  const dinner=cookbook.find(m=>m.name===lunch.name && m.slot==='dinner');
  const meals=[plans.protein.meals[0],portion(lunch,null),portion(dinner,null)];
  const oneDay={...opts,budget:100000,days:1,people:3};
  assert.ok(quoteMeals(meals,{...oneDay,maxOccurrences:2}));
  assert.equal(quoteMeals(meals,oneDay),null);
  assert.ok(quoteMeals(meals,{...oneDay,servings:{2:0}}));
});

test('Недельное белковое меню распределяет белок между днями в пределах бюджета',()=>{
  const opts={...settings,days:7,people:1,calories:null,budget:2100,seed:1,liked:[],disliked:[],maxMinutes:0,selected:['market']};
  const plan=buildPlans(opts).plans.protein;
  const protein=menuNutrition(plan.meals,opts).days.map(n=>n[1]);
  assert.ok(Math.max(...protein)-Math.min(...protein)<30,protein.join(', '));
  assert.deepEqual(quoteMeals(plan.meals,{...opts,mode:'protein'}),plan);
});

test('Итоги КБЖУ складывают активные приёмы по одной порции до округления',()=>{
  const opts={...settings,days:2,people:3,mealsPerDay:4,servings:{1:0,4:1,7:0}};
  const plan=buildPlans(opts).plans.budget;
  const nutrition=menuNutrition(plan.meals,opts);
  const expected=plan.meals.map((m,i)=>opts.servings[i]===0?[0,0,0,0]:nutritionTotals(m.items));
  for(let k=0;k<4;k++){
    const sum=rows=>rows.reduce((n,row)=>n+row[k],0);
    assert.equal(nutrition.days[0][k],sum(expected.slice(0,4)));
    assert.equal(nutrition.days[1][k],sum(expected.slice(4)));
    assert.equal(nutrition.total[k],sum(expected));
  }
});

test('Каждая цель БЖУ приближает среднее на человека к выбранному значению',()=>{
  const opts={catalog:initial.moscow,selected:['market'],people:2,days:3,mealsPerDay:3,
    budget:4200,seed:1,excluded:[],servings:{2:0,5:1},mode:'balanced'};
  const original=buildPlans(opts).plans.balanced;
  const average=(plan,index)=>menuNutrition(plan.meals,opts).total[index]/opts.days;
  for(const [index,key,goal] of [[1,'protein',145],[2,'fat',95],[3,'carbs',120]]){
    const adjusted=buildPlans({...opts,macroGoals:{[key]:goal}}).plans.balanced;
    assert.ok(Math.abs(average(adjusted,index)-goal)<Math.abs(average(original,index)-goal),key);
    assert.deepEqual(quoteMeals(adjusted.meals,opts),adjusted);
  }
  const tight={...opts,budget:Math.ceil(original.cost/100),macroGoals:{carbs:25,fat:180}};
  const possible=buildPlans(tight).plans.budget;
  assert.ok(possible && possible.cost<=tight.budget*100);
});

test('Для заготовок лимит считается по подачам, корзина учитывает реальные порции',()=>{
  const opts={...settings,days:7,people:2,calories:null,mealsPerDay:3,batchMode:true,
    maxOccurrences:2,budget:10000,liked:[],disliked:[],maxMinutes:0,servings:{1:0,5:4}};
  const {plans}=buildPlans(opts);
  assert.ok(plans.budget);
  for(const [mode,plan] of Object.entries(plans)){
    const batches=batchSchedule(plan.meals,opts.people,3,opts.servings);
    assert.ok(batches.every(b=>b.uses.length<=2));
    assert.equal(batches.reduce((n,b)=>n+b.servings,0),42);
    assert.deepEqual(quoteMeals(plan.meals,{...opts,mode}),plan);
  }
  const different=buildPlans({...opts,servings:{},maxOccurrences:1},['budget']).plans.budget;
  assert.ok(different);
  const batches=batchSchedule(different.meals,opts.people,3);
  assert.equal(batches.length,21);
  assert.ok(batches.every(b=>b.uses.length===1 && b.servings===2));
});

test('Блюда воспроизводимы по ID, новая подборка меняет меню',()=>{
  assert.equal(new Set(cookbook.map(r=>r.id)).size,cookbook.length);
  assert(cookbook.length>recipes.length+300);
  for(const r of cookbook) assert(Object.keys(r.items).every(k=>ingredients[k] && r.items[k]>0));
  const ids=seed=>buildPlans({...settings,seed}).plans.balanced.meals.map(r=>r.id);
  assert.deepEqual(ids(5),ids(5));assert.notDeepEqual(ids(5),ids(3782));
  assert.deepEqual(buildPlans({...settings,selected:[]}).plans,{});
});
test('Примеры подачи учитывают технику и основной продукт, в том числе в старом меню',()=>{
  const generated=cookbook.filter(m=>m.generated);
  for(const {meal} of recipeCatalog()){
    const visual=dishVisual(meal);
    assert.match(visual,/dish-atlas/,meal.id);
    assert.doesNotMatch(visual,/<canvas|data-dish-index/,meal.id);
  }
  const soup=generated.find(m=>m.family==='soup' && m.items.cod);
  const skillet=generated.find(m=>m.family==='skillet' && m.items.cod);
  const vegetarian=generated.find(m=>m.family==='soup' && m.items.lentils);
  assert.notEqual(dishVisual(soup),dishVisual(skillet));
  assert.notEqual(dishVisual(soup),dishVisual(vegetarian));
  assert.equal(dishVisual(soup),dishVisual({...soup,family:undefined}));
  const apple=cookbook.find(meal=>meal.id==='batch-snack-apple-cottage');
  const banana=cookbook.find(meal=>meal.id==='snack-cottage');
  assert.deepEqual(dishPhoto(apple),{atlas:'dairy',tile:0});
  assert.notDeepEqual(dishPhoto(apple),dishPhoto(banana));
  assert.deepEqual(dishPhoto({id:'local-42',name:'Творог с яблоком',slot:'snack',items:{cottage:80,apple:45}}),dishPhoto(apple));
});

test('Каталог включает обычные блюда, заготовки и сохранённые рецепты повара',()=>{
  const custom={id:'local-test',slot:'snack',name:'Тост с творогом и морковью',minutes:12,
    method:'Подсушите хлеб. Добавьте творог и морковь.',items:{bread:50,cottage:85,carrot:45}};
  const list=recipeCatalog([custom]);
  const recipeKey=meal=>JSON.stringify([meal.name,meal.items,meal.method]);
  const included=new Set(list.map(entry=>recipeKey(entry.meal)));
  assert.equal(included.size,list.length);
  for(const meal of [...allMeals({custom:[custom]}),...allMeals({batchMode:true})]){
    assert.ok(included.has(recipeKey(meal)),meal.id);
  }
  assert.equal(list.find(entry=>entry.meal.id==='batch-banana-oats').batch,true);
  assert.equal(list.find(entry=>entry.meal.id===custom.id).batch,false);
  assert.deepEqual(list.find(entry=>entry.meal.id==='chef-salad-lunch-buckwheat-cucumber-tuna-oil').slots,['lunch','dinner']);
});

test('История подборок уменьшает повторы и сохраняет допустимость меню',()=>{
  const opts={catalog:initial.moscow,selected:initial.moscow.map(s=>s.shop.key),people:1,days:3,mealsPerDay:4,budget:3500,seed:1,excluded:[]};
  const previous=buildPlans(opts).plans.balanced.meals.map(m=>m.name);
  const next=buildPlans({...opts,recentMenus:[previous]}).plans.balanced;
  assert.ok(next.meals.filter(m=>previous.includes(m.name)).length<previous.length/2);
  assert.deepEqual(next,quoteMeals(next.meals,{...opts,mode:'balanced'}));
  const pantry={buckwheat:280,apple:200,cottage:137,carrot:270,lentils:153,onion:60,oil:18};
  const limited={...opts,days:1,mealsPerDay:3,catalog:[],selected:[],pantry,budget:300};
  const only=buildPlans(limited).plans.budget;
  assert.equal(buildPlans({...limited,recentMenus:[only.meals.map(m=>m.name)]}).plans.budget.cost,0);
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
    assert.match(JSON.parse(body.messages[1].content).style,/подача/);
    return Response.json({message:{content:JSON.stringify({name:'Овсяная чаша',minutes:15,steps:['Отварите хлопья в воде.','Добавьте измельчённый банан.'],products:[{key:'oats',quantity:65},{key:'banana',quantity:110}]})}});
  });
  const idea=await invent({slot:'breakfast',keys:['oats','banana'],maxMinutes:20,dishStyle:'refined'});
  assert.equal(idea.items.oats,65);
  assert.equal(idea.style,'refined');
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
