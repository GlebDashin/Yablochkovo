// Each technique defines compatible ingredients, their roles and cooking order.
const grains=[
  ['buckwheat','гречка','гречку',80],['rice','рис','рис',80],
  ['bulgur','булгур','булгур',80],['couscous','кускус','кускус',80],
];
const greens=[
  ['zucchini','кабачком','кабачок',140],['broccoli','брокколи','брокколи',120],
  ['carrot','морковью','морковь',90],['pepper','перцем','перец',110],
  ['mushroom','шампиньонами','шампиньоны',100],
];
const fillings=[
  ['chicken','курицей','куриное филе',130],['turkey','индейкой','филе индейки',130],
  ['cod','минтаем','филе минтая',150],['lentils','чечевицей','чечевицу',65],
];
const fruit=[['apple','яблоком','яблоко',130],['banana','бананом','банан',100],['berries','черникой','чернику',75],['orange','апельсином','апельсин',110]];
const dairy=[['cottage','творожным кремом','творог',120],['yogurt','йогуртом','йогурт',120]];
const boilWater={buckwheat:2.2,rice:2,bulgur:2.2,couscous:1.2,pasta:8};
const cap=s=>s[0].toUpperCase()+s.slice(1);
function grainPrep(g){
  return g[0]==='couscous'?'Залейте кускус кипятком по инструкции, накройте и разрыхлите вилкой.':'Сварите '+g[2]+' по инструкции на упаковке.';
}
function proteinPrep(f){
  if(f[0]==='lentils') return 'Отдельно отварите чечевицу до мягкости и слейте воду.';
  if(f[0]==='cod') return 'Проверьте филе на кости. Потушите его с ложкой воды до готовности и разберите на хлопья.';
  if(f[0]==='tuna') return 'Слейте жидкость с тунца, разделите его на хлопья.';
  return 'Нарежьте '+f[2]+' мелкими кусочками и обжарьте в части масла до полной готовности.';
}
function cookBatch(base,protein=null,fresh=[]){
  const water=base?{[base]:boilWater[base]}:{};
  if(protein==='lentils') water.lentils=3;
  return {water,fresh,separateWater:Object.keys(water).length>1};
}
function make(family,slot,name,parts,extras,method,minutes,batch,style){
  const items=Object.fromEntries(parts.map(([key,,,grams])=>[key,grams]));
  return {id:['chef',family,slot,...parts.map(p=>p[0]),...Object.keys(extras)].join('-'),family,slot,name,items:{...items,...extras},method,minutes,generated:true,
    ...(batch?{batch}:{}),...(style?{style}:{})};
}
export function* kitchen(){
  for(const g of grains) for(const v of greens) for(const f of fillings){
    const parts=[g,v,f], main=cap(g[1])+' с '+f[1]+' и '+v[1];
    yield make('skillet','dinner',main+' на сковороде',parts,{oil:9},grainPrep(g)+' '+proteinPrep(f)+' Нарежьте '+v[2]+' и подрумяньте в масле. Вмешайте крупу и начинку, прогрейте вместе одну минуту.',35,cookBatch(g[0],f[0]));
    yield make('soup','lunch','Густая похлёбка с '+f[1]+' и '+v[1]+' · '+g[1],parts,{onion:30,oil:7},proteinPrep(f)+' Нарежьте '+v[2]+'. Припустите овощи с луком в масле, влейте воду и варите до мягкости. '+grainPrep(g)+' Соедините крупу и начинку с овощами, доведите до кипения.',40);
    yield make('crust','dinner','Запеканка с '+f[1]+' под сырной корочкой · '+g[1]+' с '+v[1],parts,{oil:6,cheese:25},grainPrep(g)+' '+proteinPrep(f)+' Нарежьте '+v[2]+' и обжарьте до мягкости. Смешайте всё в форме, натрите сверху сыр и запекайте при 190 °C до румяной корочки.',45,cookBatch(g[0],f[0]));
  }
  const peppers=['pepper','перцем','перец',185];
  const tuna=['tuna','тунцом','тунец',100];
  for(const g of grains) for(const f of [...fillings.filter(f=>f[0]!=='cod'),tuna]){
    yield make('stuffed-pepper','lunch','Сладкий перец с начинкой: '+g[1]+' с '+f[1],
      [g,f,peppers],{tomato:120,oil:10},grainPrep(g)+' '+proteinPrep(f)+' Разрежьте перец вдоль, удалите семена. Наполните половинки смесью крупы и начинки. Выложите в форму с измельчёнными томатами и запеките до мягкости перца.',40,cookBatch(g[0],f[0]),'refined');
    yield make('vegetable-gratin','dinner','Гратен на томатах: '+g[1]+' с '+f[1],
      [g,f],{tomato:170,sourcream:65,eggs:1,oil:8},grainPrep(g)+' '+proteinPrep(f)+' Разложите ломтики томатов в смазанной форме, покройте крупой и начинкой. Полейте смесью яйца и сметаны и запекайте до схватывания и золотистой корочки.',38,cookBatch(g[0],f[0]),'refined');
  }
  for(const g of grains) for(const f of fruit) for(const d of dairy){
    const fruitPrep=f[0]==='berries'?'Прогрейте чернику в сотейнике.':'Очистите и нарежьте '+f[2]+'.';
    yield make('layers','breakfast',cap(g[1])+' с '+f[1]+' и '+d[1],[g,f,d],{},grainPrep(g)+' Перед подачей: '+fruitPrep+' Размешайте '+d[2]+' с ложкой воды до гладкости. Соберите в миске слоями и подайте.',g[0]==='couscous'?12:25,cookBatch(g[0],null,[f[0],d[0]]));
  }
  for(const v of greens) for(const base of [['potato','картофельные','картофель',230],['zucchini','кабачковые','кабачок',220],['carrot','морковные','морковь',160]]){
    if(v[0]===base[0]) continue;
    yield make('cakes','breakfast',cap(base[1])+' оладьи с '+v[1],[base,v],{eggs:1,oats:35,oil:8},'Мелко нарежьте '+v[2]+' и обжарьте до мягкости. Натрите и отожмите '+base[2]+'. Смешайте овощи с яйцом и измельчёнными хлопьями. Обжарьте тонкие оладьи с обеих сторон, доведите под крышкой до готовности.',25,cookBatch());
  }
  for(const g of grains) for(const v of [['cucumber','огурцом','огурец',100],['tomato','томатами','помидоры',120],['pepper','перцем','перец',90],['carrot','морковью','морковь',100],['cabbage','капустой','капусту',110]]){
    for(const f of [['tuna','тунцом','тунец',100],['cheese','сыром','сыр',45],['eggs','яйцом','яйцо',2]]){
      const prep=f[0]==='eggs'?'Сварите яйца вкрутую и нарежьте.':f[0]==='tuna'?'Слейте жидкость с тунца и разделите его на кусочки.':'Нарежьте сыр кубиками.';
      for(const slot of ['lunch','dinner']) yield make('salad',slot,'Тёплый салат с '+f[1]+' и '+v[1]+' · '+g[1],[g,v,f],{oil:6},grainPrep(g)+' Перед подачей: '+prep+' Тонко нарежьте '+v[2]+', соедините с тёплой крупой и начинкой, заправьте маслом.',g[0]==='couscous'?15:25,cookBatch(g[0],null,[v[0],f[0],'oil']));
    }
  }
  for(const v of greens){
    yield make('omelet','breakfast','Омлет с '+v[1]+' и творожной начинкой',[v],{eggs:2,cottage:85,oil:6,bread:65},
      'Мелко нарежьте '+v[2]+' и обжарьте в половине масла до мягкости. Переложите на тарелку. Вылейте взбитые яйца на смазанную сковороду. Когда яйца схватятся, выложите творог и овощи на одну половину. Сложите омлет, прогрейте под крышкой до готовности и подайте с хлебом.',20,cookBatch(null,null,['bread']));
  }
  const pastaFillings=[...fillings.filter(f=>f[0]!=='cod'),tuna];
  for(const f of pastaFillings) for(const v of greens){
    const prep=proteinPrep(f);
    for(const slot of ['lunch','dinner']){
      yield make('tomatopasta',slot,'Паста в томатном соусе с '+f[1]+' и '+v[1],[f,v],{pasta:90,tomato:150,oil:8},
        'Сварите макароны по инструкции, сохраните немного воды. '+prep+' Мелко нарежьте '+v[2]+' и потушите в масле до мягкости. Добавьте нарезанные помидоры, дайте соку загустеть. Вмешайте начинку и макароны, добавьте немного воды от варки и прогрейте.',f[0]==='lentils'?40:f[0]==='tuna'?25:35,cookBatch('pasta',f[0]));
    }
  }
  const toastToppings=[
    ['eggs','яйцом','cucumber','огурцом',2,'Сварите яйца вкрутую, очистите и нарежьте кружками.'],
    ['tuna','тунцом','tomato','помидорами',80,'Слейте жидкость с тунца и разомните рыбу вилкой.'],
    ['cottage','творогом','cucumber','огурцом',100,'Разотрите творог с ложкой воды до кремовой консистенции.'],
    ['cheese','сыром','tomato','помидорами',35,'Нарежьте сыр тонкими ломтиками.'],
  ];
  for(const [key,filling,veg,vegetable,grams,prep] of toastToppings){
    for(const slot of ['breakfast','snack']){
      yield make('openface',slot,'Ржаные тосты с '+filling+' и '+vegetable,
        [[key,filling,'',grams],[veg,vegetable,'',75]],{bread:80},
        prep+' Подсушите хлеб на сухой сковороде. Тонко нарежьте '+(veg==='tomato'?'помидоры':'огурец')+' и разложите на тостах вместе с начинкой.',key==='eggs'?15:8);
    }
  }
  for(const f of fruit){
    for(const slot of ['breakfast','snack']){
      const prep=f[0]==='berries'?'Выложите чернику сверху.':'Очистите и нарежьте '+f[2]+', выложите сверху.';
      yield make('bakedoats',slot,'Запечённая овсянка с творогом и '+f[1],[f],{oats:55,cottage:100,eggs:1,milk:65},
        'Разогрейте духовку до 180 °C. Разомните творог, вмешайте яйцо, молоко и хлопья. Переложите в небольшую форму, застеленную пергаментом. '+prep+' Выпекайте 25–30 минут, пока середина полностью не схватится.',40,cookBatch());
    }
  }
}
