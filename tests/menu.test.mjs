import test from 'node:test';
import assert from 'node:assert/strict';
import {ingredients,recipes} from '../recipes.mjs';
import {cookbook,allowedMeal,buildPlans,replaceMeal,quoteMeals} from '../planner.mjs';
import {validateIdea,invent} from '../ollama.mjs';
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
