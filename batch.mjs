import {nutritionTotals} from './recipes.mjs';

const batch=(id,slot,name,items,minutes,method,{water={},fresh=[],liquid=null,separateWater=false}={})=>({
  id:'batch-'+id,slot,name,items,minutes,method,batch:{water,fresh,liquid,separateWater},
});
export const batchRecipes=[
  batch('banana-oats','breakfast','Молочная овсянка с бананом и творогом',
    {oats:65,milk:175,banana:105,cottage:120},15,
    'Доведите молоко с водой до слабого кипения. Всыпьте хлопья и варите по инструкции на упаковке, помешивая. Разложите кашу по контейнерам. Добавьте банан и творог перед едой.',
    {water:{oats:4},liquid:'milk',fresh:['banana','cottage']}),
  batch('apple-oats','breakfast','Овсянка с мягким яблоком и творогом',
    {oats:70,milk:180,apple:155,cottage:125},18,
    'Сварите хлопья в молоке с водой. Добавьте нарезанное яблоко за несколько минут до окончания варки. Охладите кашу порциями. Творог добавьте при подаче.',
    {water:{oats:4},liquid:'milk',fresh:['cottage']}),
  batch('apple-rice','breakfast','Рисовая каша с яблоком и творогом',
    {rice:65,milk:190,apple:140,cottage:140},30,
    'Промойте рис. Сварите его в воде, затем добавьте молоко и тушите на слабом огне до мягкости. Вмешайте кубики яблока и прогрейте. Творог добавьте при подаче.',
    {water:{rice:2},fresh:['cottage']}),
  batch('frittata','breakfast','Фриттата с картофелем и сыром, ржаной хлеб',
    {eggs:2,potato:230,cheese:40,onion:40,oil:8,bread:55},35,
    'Сварите картофель, слейте воду и нарежьте его. Обжарьте лук. Смешайте с яйцами и сыром. Запеките в неглубокой форме при 180 °C до полного схватывания. Разделите на порции. Хлеб подайте отдельно.',
    {water:{potato:1.2},fresh:['bread']}),
  batch('lentil-toast','breakfast','Ржаной хлеб с чечевичным паштетом',
    {lentils:75,bread:105,carrot:100,onion:35,oil:12},25,
    'Промойте чечевицу и сварите до мягкости. Потушите морковь и лук в масле. Измельчите овощи с чечевицей и частью отвара. Охладите паштет отдельными порциями. Хлеб подайте отдельно.',
    {water:{lentils:3},fresh:['bread']}),
  batch('chicken-rice','lunch','Рис с курицей, морковью и томатами',
    {rice:90,chicken:170,carrot:125,tomato:120,oil:16},35,
    'Приготовьте промытый рис по инструкции на упаковке. Отдельно обжарьте морковь и кусочки курицы, добавьте томаты и потушите. Проверьте, что курица прогрелась до 74 °C. Смешайте с рисом и быстро разложите по контейнерам.',
    {water:{rice:2}}),
  batch('chicken-buckwheat','lunch','Гречка с курицей и тушёной морковью',
    {buckwheat:95,chicken:175,carrot:150,onion:55,oil:17},35,
    'Промойте гречку и сварите под крышкой до мягкости. Отдельно обжарьте лук, морковь и курицу, затем потушите до 74 °C в центре кусочков курицы. Смешайте с гречкой или разложите поровну по секциям контейнеров.',
    {water:{buckwheat:2.2}}),
  batch('lentil-soup','lunch','Густая чечевичная похлёбка с картофелем и тостом',
    {lentils:100,potato:190,carrot:95,onion:55,tomato:150,oil:14,bread:50},25,
    'Припустите лук и морковь в масле. Добавьте воду, промытую красную чечевицу и картофель небольшими кубиками. Варите до мягкости, затем добавьте томаты и прогрейте. Хлеб храните отдельно.',
    {water:{lentils:4,potato:1},fresh:['bread']}),
  batch('turkey-bulgur','lunch','Булгур с индейкой и тушёным перцем',
    {bulgur:95,turkey:185,pepper:170,onion:50,oil:16},30,
    'Сварите булгур под крышкой. Потушите отдельно индейку с перцем и луком. Доведите индейку до 74 °C в центре и смешайте с булгуром.',
    {water:{bulgur:2.2}}),
  batch('pasta-lentils','lunch','Макароны с томатно-чечевичным соусом',
    {pasta:85,lentils:80,tomato:180,carrot:100,onion:45,oil:15},25,
    'Сварите макароны в большой кастрюле и слейте воду. Пассеруйте лук и морковь, добавьте красную чечевицу и воду для соуса. Когда чечевица станет мягкой, добавьте томаты. Соедините макароны с соусом.',
    {water:{pasta:8,lentils:3},separateWater:true}),
  batch('chicken-potatoes','dinner','Картофельное рагу с курицей',
    {chicken:195,potato:350,carrot:120,onion:50,oil:19},35,
    'Припустите лук, морковь и кусочки курицы в масле. Добавьте картофель и воду, потушите под крышкой до мягкости картофеля и 74 °C в центре кусочков курицы. Перемешайте рагу перед делением на порции.',
    {water:{potato:.55}}),
  batch('buckwheat-lentils','dinner','Гречка с чечевицей, грибами и морковью',
    {buckwheat:85,lentils:75,mushroom:140,carrot:100,onion:45,oil:17},30,
    'Сварите гречку и красную чечевицу по отдельности. Обжарьте грибы, морковь и лук. Смешайте всё в широкой кастрюле и прогрейте.',
    {water:{buckwheat:2.2,lentils:2.8},separateWater:true}),
  batch('lentil-bulgur','dinner','Булгур с чечевицей в томатном соусе',
    {bulgur:85,lentils:85,tomato:190,carrot:110,onion:45,oil:15},25,
    'Сварите булгур отдельно. Потушите лук и морковь, добавьте промытую красную чечевицу с водой. Когда чечевица станет мягкой, добавьте томаты, прогрейте и смешайте с булгуром.',
    {water:{bulgur:2.2,lentils:3},separateWater:true}),
  batch('fish-potatoes','dinner','Минтай с тушёным картофелем и брокколи',
    {cod:230,potato:370,broccoli:140,carrot:100,oil:19},30,
    'Потушите картофель и морковь с водой под крышкой. Добавьте брокколи и филе минтая на последние минуты, доведите рыбу до 63 °C в центре. Разделите рыбу и овощи поровну между контейнерами.',
    {water:{potato:.45}}),
  batch('banana-bites','snack','Запечённые бананово-овсяные кусочки',
    {banana:80,oats:30,eggs:1},25,
    'Разомните банан, смешайте с хлопьями и яйцом. Выпекайте тонким слоем при 180 °C до схватывания. Остудите, нарежьте и разложите порциями.'),
  batch('fruit-yogurt','snack','Натуральный йогурт с яблоком',
    {yogurt:180,apple:170},5,'Храните йогурт и целое яблоко отдельно. Нарежьте яблоко и смешайте с йогуртом перед едой.',
    {fresh:['yogurt','apple']}),
  batch('banana-cottage','snack','Творог с бананом',
    {cottage:105,banana:90},5,'Храните творог и целый банан отдельно. Соедините перед едой.',
    {fresh:['cottage','banana']}),
  batch('cheese-bread','snack','Ржаной хлеб с сыром',
    {bread:50,cheese:25},5,'Храните хлеб и сыр по маркировке упаковки. Соберите перекус перед едой.',
    {fresh:['bread','cheese']}),
];

function storageFor(day,meal,freshOnly){
  if(freshOnly) return 'Хранить продукты отдельно';
  const fridgeDays=Object.hasOwn(meal.items,'rice')?1:2;
  return day<fridgeDays?'Холодильник':'Морозилка';
}

export function batchSchedule(meals,people,mealsPerDay,servings={}){
  const batches=new Map();
  for(const [index,meal] of meals.entries()){
    const portions=servings[index]??people;
    if(!meal.batch || !portions) continue;
    const key=meal.id+':'+JSON.stringify(meal.items);
    if(!batches.has(key)){
      const fresh=Object.fromEntries(Object.entries(meal.items).filter(([id])=>meal.batch.fresh.includes(id)));
      const cook=Object.fromEntries(Object.entries(meal.items).filter(([id])=>!meal.batch.fresh.includes(id)));
      const waters=Object.entries(meal.batch.water).map(([id,ratio])=>({id,ml:meal.items[id]*ratio}));
      const totalWater=waters.reduce((sum,x)=>sum+x.ml,0)-(meal.items[meal.batch.liquid]??0);
      const water=meal.batch.separateWater?waters:totalWater>0?[{id:null,ml:totalWater}]:[];
      batches.set(key,{key,meal,cook,fresh,water,servings:0,uses:[],
        calories:Math.round(nutritionTotals(meal.items)[0])});
    }
    const entry=batches.get(key);
    const day=Math.floor(index/mealsPerDay);
    entry.uses.push({index,day,portions,storage:storageFor(day,meal,!Object.keys(entry.cook).length)});
    entry.servings+=portions;
  }
  return [...batches.values()];
}

export function splitCookedWeight(weight,servings){
  if(!Number.isSafeInteger(weight) || !Number.isSafeInteger(servings) || servings<1 || weight<servings) return null;
  const grams=Math.floor(weight/servings),remainder=weight%servings;
  return {grams,remainder};
}
