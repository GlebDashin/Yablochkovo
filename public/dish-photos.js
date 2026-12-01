import {recipes} from '../recipes.mjs';
import {batchRecipes} from '../batch.mjs';

// Each position corresponds to a photograph in a 4 × 4 atlas.
const photos={
  batches:[
    ['batch-banana-oats','oats','milk-oats'],
    ['batch-apple-oats','apple-oats','batch-snack-apple-oat-porridge','plant-oats'],
    ['batch-apple-rice','rice-pudding'],
    ['batch-frittata','eggs','zucchini-frittata'],
    ['batch-lentil-toast','lentil-spread','batch-snack-lentil-carrot-tartine'],
    ['batch-chicken-rice','chicken-rice','cabbage-rice'],
    ['batch-chicken-buckwheat','chicken-buck'],
    ['batch-lentil-soup','lentil-pottage'],
    ['batch-turkey-bulgur','turkey-couscous'],
    ['batch-pasta-lentils'],
    ['batch-chicken-potatoes'],
    ['batch-buckwheat-lentils','buck-mushroom','buck-beans','buck-potato','bulgur-mushroom'],
    ['batch-lentil-bulgur','lentils-rice'],
    ['batch-fish-potatoes','cod-potato','rice-fish-corn'],
    ['batch-banana-bites','banana-loaf'],
    ['batch-fruit-yogurt','snack-yogurt'],
  ],
  recipes:[
    ['batch-banana-cottage','snack-cottage'],
    ['batch-cheese-bread','snack-toast'],
    ['egg-mushroom'],
    ['shakshuka'],
    ['cottage-toast'],
    ['cottage-pancake'],
    ['mushroom-soup'],
    ['cold-beet'],
    ['chicken-noodles'],
    ['rice-ball'],
    ['zucchini-boats'],
    ['red-bean-stew'],
    ['fishcakes'],
    ['pasta-bake'],
    ['potato'],
    ['cod-bulgur'],
  ],
  dairy:[
    ['batch-snack-apple-cottage','batch-cottage-apple-bread'],
    ['batch-snack-orange-cottage'],
    ['cottage'],
    ['batch-snack-cottage-cucumber'],
    ['batch-snack-tomato-cottage'],
    ['batch-snack-cottage-orange-parfait','pearless-bowl'],
    ['batch-snack-apple-cottage-pockets','apple-cottage'],
    ['batch-snack-apple-crumble','baked-apple'],
    ['batch-snack-banana-souffle'],
    ['batch-breakfast-apple-terrine'],
    ['batch-breakfast-orange-crepes'],
    ['batch-breakfast-savory-buckwheat-crepes'],
    ['batch-snack-orange-rye-cups'],
    ['batch-snack-orange-rice-cream'],
    ['batch-breakfast-rice-souffle'],
    ['batch-snack-blueberry-clafoutis'],
  ],
  breakfast:[
    ['oats-on-water','snack-oats'],
    ['berry-oats'],
    ['batch-oats-apple-orange'],
    ['batch-snack-banana-oat-porridge'],
    ['batch-buckwheat-milk'],
    ['sweet-rice'],
    ['batch-breakfast-rice-blueberry'],
    ['plant-rice'],
    ['batch-buckwheat-apple-cream','batch-snack-apple-egg-oats'],
    ['batch-breakfast-potato-galette','batch-snack-onion-potato-galette'],
    ['batch-breakfast-carrot-quiche'],
    ['batch-breakfast-tomato-egg-cups'],
    ['batch-breakfast-eggs-mushroom-buckwheat'],
    ['batch-cabbage-omelet-toast'],
    ['batch-eggs-tomato-potato'],
    ['couscous-breakfast'],
  ],
  snacks:[
    ['snack-apple'],
    ['snack-banana'],
    ['batch-snack-banana-milk'],
    ['batch-snack-apple-milk'],
    ['snack-veg'],
    ['snack-egg'],
    ['batch-snack-egg-tomato','egg-toast','savory-toast','boiled-egg-toast'],
    ['batch-snack-apple-egg'],
    ['batch-snack-tomato-sourcream-toast'],
    ['batch-snack-carrot-cream-toast','batch-snack-carrot-egg'],
    ['batch-snack-sourcream-cabbage'],
    ['batch-snack-cucumber-egg-boats'],
    ['batch-snack-cucumber-potato'],
    ['batch-snack-potato-tomato'],
    ['batch-snack-buckwheat-cream'],
    ['batch-snack-rice-egg'],
  ],
  'small-plates':[
    ['batch-snack-beet-toast','batch-snack-beet-cottage-mousse'],
    ['batch-snack-carrot-hummus-style','batch-snack-carrot-cream-tartine'],
    ['batch-snack-beet-apple-rye-salad'],
    ['batch-snack-bulgur-orange-salad'],
    ['batch-snack-beet-rice-bites'],
    ['batch-snack-rice-tomato-muffin'],
    ['batch-snack-banana-oat-cup'],
    ['batch-snack-mushroom-toast-mash'],
    ['batch-snack-tomato-crostini'],
    ['batch-snack-zucchini-carrot-rolls'],
    ['batch-snack-roasted-pepper-cups'],
    ['batch-snack-mushroom-flan','batch-lunch-mushroom-flan'],
    ['batch-snack-beet-potato-terrine'],
    ['batch-snack-carrot-orange-cream'],
    ['batch-snack-carrot-banana-pudding'],
    ['batch-snack-mushroom-omelet-toast'],
  ],
  oven:[
    [],
    ['pepper-bulgur'],
    [],
    [],
    [],
    [],
    [],
    [],
    ['batch-lunch-mushroom-chicken-barrels'],
    ['batch-lunch-cod-beet-cream'],
    ['batch-lunch-pepper-lentil-timbale'],
    ['batch-lunch-turkey-papillote'],
    ['batch-lunch-tuna-potato-cakes'],
    ['batch-dinner-turkey-croquettes'],
    ['batch-dinner-chicken-terrine'],
    ['batch-dinner-zucchini-timbale'],
  ],
  dinners:[
    ['batch-lunch-mushroom-pasta'],
    ['batch-lunch-onion-veloute'],
    ['batch-dinner-turkey-risotto'],
    ['batch-dinner-zucchini-ribbons'],
    ['batch-dinner-tuna-buckwheat-crepes'],
    ['batch-dinner-turkey-potato'],
    ['batch-dinner-buckwheat-tomatoes'],
    ['batch-dinner-chicken-cabbage'],
    ['batch-dinner-pasta-egg'],
    ['batch-dinner-beet-chicken'],
    ['batch-dinner-stuffed-cabbage'],
    ['batch-dinner-mushroom-polpette'],
    ['buckwheat-bowl','batch-savory-bulgur-egg'],
    [],
    ['tuna-bulgur','tuna-potato'],
    ['batch-lunch-savory-oats'],
  ],
  kitchen:[
    ['chicken-pasta'],
    ['eggs-buck'],
    ['pasta-broccoli'],
    ['beans-potato'],
    ['beet-lentil','beet-buck'],
    ['cabbage-beans','cabbage-steak'],
    ['vegetable-rice','dinner-quick-rice'],
    ['lentil-shepherd'],
    ['fish-chowder'],
    ['carrot-potage'],
    ['stuffed-tomatoes'],
    ['couscous-salad'],
    ['couscous-crust'],
    ['potato-paprikash'],
    ['chicken-pepper','chicken-vegetable-bulgur'],
    ['turkey-tray'],
  ],
  serving:[
    ['batch-snack-banana-rye-toast'],
    ['batch-snack-apple-carrot-toasted-oats'],
    ['batch-snack-mini-cabbage-terrine'],
    ['batch-snack-carrot-rice-terrine'],
    ['batch-lunch-chicken-soup'],
    ['batch-lunch-turkey-crepe'],
    ['batch-lunch-beet-bulgur'],
    ['batch-snack-bulgur-milk-carrot'],
    ['bean-toast'],
    ['batch-snack-tomato-bean-toast'],
    ['buck-patties'],
    ['batch-snack-cabbage-egg-pancake'],
    ['batch-snack-carrot-oat-flatbread'],
    ['batch-snack-rice-crackers','savory-rice','corn-fritters'],
    ['chicken-mushroom'],
    ['lentil-stew'],
  ],
};

const byId=new Map(Object.entries(photos).flatMap(([atlas,tiles])=>
  tiles.flatMap((ids,tile)=>ids.map(id=>[id,{atlas,tile}]))));
for(const [atlas,tile,ids] of [
  ['salads',7,['milk-rice']],
  ['salads',12,['rosti','batch-snack-apple-potato-rosti']],
  ['salads',13,['batch-snack-zucchini-rice-pancake']],
  ['breakfast-pasta',1,['tomato-pasta']],
  ['breakfast-pasta',7,['tuna-pasta']],
  ['dairy',5,['batch-snack-sourcream-orange-oats']],
]){
  for(const id of ids) byId.set(id,{atlas,tile});
}

const proteins=['chicken','turkey','cod','lentils'];
const fruits=['apple','banana','berries','orange'];
const bakedFillings=['chicken','turkey','lentils','tuna'];
const saladVegetables=['cucumber','tomato','pepper'];
const servingPhotos=new Map([
  ['skillet',['grains',0,proteins]],['soup',['grains',1,proteins]],
  ['crust',['grains',2,proteins]],['layers',['grains',3,fruits]],
  ['omelet',['breakfast-pasta',0,['carrot','pepper','broccoli','mushroom']]],
  ['tomatopasta',['breakfast-pasta',1,bakedFillings]],
  ['openface',['breakfast-pasta',2,['eggs','tuna','cottage','cheese']]],
  ['bakedoats',['breakfast-pasta',3,fruits]],
  ['stuffed-pepper',['oven',0,bakedFillings]],
  ['vegetable-gratin',['oven',1,bakedFillings]],
]);

function techniquePhoto(meal){
  const family=meal.family??(meal.id?.startsWith('chef-')?meal.id.split('-')[1]:null);
  if(family==='layers' && Object.hasOwn(meal.items,'rice')){
    const example=['batch-apple-rice','sweet-rice','batch-breakfast-rice-blueberry','batch-snack-orange-rice-cream']
      [fruits.findIndex(key=>Object.hasOwn(meal.items,key))];
    if(example) return byId.get(example);
  }
  if(family==='salad'){
    const row=['tuna','cheese','eggs'].findIndex(key=>Object.hasOwn(meal.items,key));
    const col=saladVegetables.findIndex(key=>Object.hasOwn(meal.items,key));
    if(row!==-1) return col<0?{atlas:'dinners',tile:14-row}:{atlas:'salads',tile:row*4+col};
  }
  if(family==='cakes'){
    const column=['potato','zucchini','carrot'].indexOf(meal.id.split('-')[3]);
    if(column!==-1) return {atlas:'salads',tile:12+column};
  }
  if(family==='omelet' && Object.hasOwn(meal.items,'zucchini')) return {atlas:'salads',tile:3};
  const match=servingPhotos.get(family);
  if(match){
    const [atlas,row,keys]=match;
    const column=keys.findIndex(key=>Object.hasOwn(meal.items,key));
    if(column!==-1) return {atlas,tile:row*4+column};
  }
  return null;
}

const cookingForms=[
  /суп|похл[её]б|бульон|лапша|свекольник/i,
  /запекан|суфле|террин|гратен|пудинг|флан|киш|тимбаль/i,
  /олад|леп[её]ш|блин|р[её]шти|галет|котлет|крокет|биточ/i,
  /тост|хлеб|бутерброд|гренк|тартин|кростин|брускет/i,
  /салат|боул/i,
  /каш|овсянк/i,
  /омлет|яичниц|фриттат/i,
  /паст|макарон|спагетти/i,
  /рагу|туш[её]н/i,
];
const form=name=>cookingForms.findIndex(pattern=>pattern.test(name??''));
const animalFoods=new Set(['chicken','turkey','cod','tuna','eggs','milk','cottage','yogurt','cheese','sourcream']);
const photoExamples=[...recipes,...batchRecipes].filter(meal=>byId.has(meal.id)).map(meal=>({
  meal,keys:Object.keys(meal.items),form:form(meal.name),photo:byId.get(meal.id),
}));

// Custom dishes may have no dedicated image. Use the closest photographed preparation.
function closestPhoto(meal){
  const keys=new Set(Object.keys(meal.items??{}));
  const dishForm=form(meal.name);
  let best=photoExamples[0].photo,bestScore=-Infinity;
  for(const example of photoExamples){
    let score=example.meal.slot===meal.slot?1:0;
    if(dishForm!==-1 && dishForm===example.form) score+=5;
    for(const key of example.keys){
      if(keys.has(key)) score+=animalFoods.has(key)?4:2;
      else score-=animalFoods.has(key)?7:1;
    }
    for(const key of keys) if(!Object.hasOwn(example.meal.items,key)) score-=animalFoods.has(key)?3:1;
    if(score>bestScore){best=example.photo;bestScore=score;}
  }
  return best;
}

export function dishPhoto(meal){
  return byId.get(meal.id)??techniquePhoto(meal)??closestPhoto(meal);
}

export function dishVisual(meal){
  const {atlas,tile}=dishPhoto(meal);
  const x=(tile%4)*100/3,y=Math.floor(tile/4)*100/3;
  return `<span class="dish-visual dish-atlas dish-atlas-${atlas}" aria-hidden="true" style="background-position:${x}% ${y}%"></span>`;
}
