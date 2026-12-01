import {createHash} from 'node:crypto';
import {ingredients,slots,needsOven,ingredientNutrition,dishStyles} from './recipes.mjs';

const service='http://127.0.0.1:11434';
export async function localModel(){
  const res=await fetch(service+'/api/tags',{signal:AbortSignal.timeout(2500)}).catch(()=>{throw Error('Запустите Ollama на этом компьютере или выберите встроенный конструктор.');});
  if(!res.ok) throw Error('Ollama недоступна');
  const {models=[]}=await res.json();
  const installed=models.filter(m=>m.name && !/cloud|embed/i.test(m.name) && m.size>0);
  const requested=process.env.CHEF_MODEL;
  const model=requested?installed.find(m=>m.name===requested):installed[0];
  if(!model) throw Error('Нужна скачанная текстовая модель Ollama');
  return model.name;
}
export const chefBrief=`Ты повар домашней кухни. На русском придумай одно новое блюдо на одну порцию. Выбери одну технику, основную текстуру и контрастную деталь. Подчеркни вкус продукта поджариванием, запеканием или измельчением. Придумай конкретное название и напиши понятные шаги. Используй только продукты из списка, можно добавить воду. Масло и соусы тоже должны входить в список. Крупы и бобовые указаны в сухом виде. Время включает подготовку, замачивание и приготовление. Не используй долгие процессы для быстрого меню. По возможности используй любимые продукты. Не повторяй перечисленные названия. Не выдумывай цены и КБЖУ.`;
export function validateIdea(draft,{slot,keys,maxMinutes,noOven,style}){
  if(typeof draft?.name!=='string' || draft.name.trim().length<3 || draft.name.length>140 ||
    !Number.isInteger(draft.minutes) || draft.minutes<3 || draft.minutes>maxMinutes ||
    !Array.isArray(draft.steps) || draft.steps.length<2 || draft.steps.length>8 ||
    !draft.steps.every(s=>typeof s==='string' && s.trim().length>=5 && s.length<=550) ||
    !Array.isArray(draft.products) || draft.products.length<2 || draft.products.length>10) throw Error('Модель предложила неполный рецепт.');
  const items={};let energy=0;
  for(const p of draft.products){
    if(!keys.includes(p?.key) || !Object.hasOwn(ingredients,p.key) || Object.hasOwn(items,p.key)) throw Error('Ингредиент отсутствует в выбранном каталоге.');
    const spec=ingredients[p.key],n=p.quantity;
    if(!Number.isInteger(n)||n<1||n>(spec.unit==='шт'?5:p.key==='oil'?35:600)) throw Error('Неподходящее количество продукта.');
    items[p.key]=n;energy+=ingredientNutrition(p.key,n)[0];
  }
  if(energy<180 || energy>1400) throw Error('Порция выходит за рамки рецепта.');
  const name=draft.name.trim(),method=draft.steps.map(s=>s.trim()).join(' ');
  if(noOven && needsOven({name,method})) throw Error('Рецепт требует духовки.');
  const id='local-'+createHash('sha256').update(JSON.stringify(style?[name,slot,items,method,style]:[name,slot,items,method])).digest('hex').slice(0,24);
  return {id,slot,name,minutes:draft.minutes,items,method,generated:true,...(style?{style}:{})};
}
export async function invent(input){
  if(!slots.includes(input.slot)||!Array.isArray(input.keys)) throw Error('Выберите приём пищи.');
  const keys=Object.keys(ingredients).filter(k=>input.keys.includes(k));
  const maxMinutes=Number(input.maxMinutes)||90;
  if(keys.length<2 || !Number.isInteger(maxMinutes) || maxMinutes<5 || maxMinutes>180) throw Error('Недостаточно подходящих продуктов.');
  const schema={type:'object',required:['name','products','minutes','steps'],properties:{name:{type:'string'},minutes:{type:'integer',minimum:3,maximum:maxMinutes},steps:{type:'array',items:{type:'string'}},products:{type:'array',items:{type:'object',required:['key','quantity'],properties:{key:{type:'string',enum:keys},quantity:{type:'integer',minimum:1}}}}}};
  const model=await localModel();
  const noOven=input.noOven===true;
  const style=Object.hasOwn(dishStyles,input.dishStyle)?input.dishStyle:null;
  const technique={simple:'Привычное домашнее блюдо с простой техникой.',unusual:'Необычное сочетание или техника, выполнимая дома.',refined:'Продуманная текстура и подача, как у ресторанного блюда.'};
  const request={slot:input.slot,maxMinutes,equipment:noOven?'Только плита, без духовки':'Обычная домашняя кухня',wish:typeof input.wish==='string'?input.wish.slice(0,300):'',...(style?{style:technique[style]}:{}),available:keys.map(key=>[key,ingredients[key].name,ingredients[key].unit??'г']),liked:keys.filter(k=>input.liked?.includes(k)),recent:Array.isArray(input.recent)?input.recent.slice(-20):[]};
  const res=await fetch(service+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    model,stream:false,format:schema,options:{temperature:.85,num_predict:1400},
    messages:[{role:'system',content:chefBrief},{role:'user',content:JSON.stringify(request)}]
  }),signal:AbortSignal.timeout(180000)});
  if(!res.ok) throw Error('Ollama не смогла создать рецепт.');
  return validateIdea(JSON.parse((await res.json()).message.content),{slot:input.slot,keys,maxMinutes,noOven,style});
}
