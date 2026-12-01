import {dishKey,recipeCatalog} from '/planner.mjs';
import {ingredients,dryIngredients,dishStyle,dishStyles,nutritionTotals} from '/recipes.mjs';
import {dishVisual} from '/dish-photos.js';
import {favoriteStorageKey,readFavorites,writeFavorites} from '/meal-favorites.js';

const $=id=>document.getElementById(id);
const mealSlots={breakfast:'Завтрак',lunch:'Обед',dinner:'Ужин',snack:'Перекус'};
const format=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
const search=$('recipe-search'),slot=$('recipe-slot'),style=$('recipe-style'),batch=$('recipe-batch');
const grid=$('recipe-grid'),more=$('recipe-more'),dialog=$('recipe-dialog');
const favoriteFilter=$('recipe-favorites');
let favorites=readFavorites();
const pageSize=24;
let entries=[],limit=pageSize;

for(const [id,title] of Object.entries(mealSlots)) slot.add(new Option(title,id));
for(const [id,title] of Object.entries(dishStyles)) style.add(new Option(title,id));

function element(tag,cls,value){
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  if(value!==undefined) node.textContent=value;
  return node;
}
const searchable=value=>value.toLocaleLowerCase('ru').replaceAll('ё','е');
function showRecipe(entry){
  const {meal,slots,batch}=entry;
  const heading=element('h2',null,meal.name);
  heading.id='recipe-title';
  const photo=element('div','recipe-detail-photo');
  photo.innerHTML=dishVisual(meal);
  const meta=element('p','recipe-meta',[...slots.map(key=>mealSlots[key]),meal.minutes+' мин',
    dishStyles[dishStyle(meal)],...(batch?['Для заготовок']:[])].join(' · '));
  const ingredientTitle=element('h3',null,'Ингредиенты на порцию');
  const list=element('ul','recipe-ingredients');
  for(const [key,amount] of Object.entries(meal.items)){
    const spec=ingredients[key];
    list.append(element('li',null,spec.name+' · '+format.format(amount)+' '+(spec.unit??'г')+(dryIngredients.has(key)?' · сухой вес':'')));
  }
  const [kcal,protein,fat,carbs]=nutritionTotals(meal.items);
  const nutrition=element('p','recipe-meta',[
    '≈ '+format.format(Math.round(kcal))+' ккал',
    'Белки '+format.format(protein)+' г','Жиры '+format.format(fat)+' г','Углеводы '+format.format(carbs)+' г',
  ].join(' · '));
  const composition=element('div','recipe-composition');
  composition.append(nutrition,ingredientTitle,list);
  const overview=element('div','recipe-detail-overview');
  overview.append(photo,composition);
  $('recipe-detail').replaceChildren(heading,meta,overview,
    element('h3',null,'Как приготовить'),element('p','recipe-method',meal.method));
  dialog.showModal();
}

function card(entry){
  const {meal,slots}=entry;
  const button=element('button','recipe-card');
  button.type='button';
  button.innerHTML=dishVisual(meal);
  const body=element('span','recipe-card-body');
  const context=slots.map(key=>mealSlots[key]).join(' / ')+' · '+meal.minutes+' мин';
  body.append(element('small','recipe-meta',context),element('strong',null,meal.name),
    element('small','recipe-meta',dishStyles[dishStyle(meal)]));
  button.append(body);
  button.onclick=()=>showRecipe(entry);
  const shell=element('div','recipe-card-shell');
  const heart=element('button','recipe-heart');
  heart.type='button';
  const icon=element('span',null,'♥');
  icon.setAttribute('aria-hidden','true');
  const tip=element('span','recipe-heart-tip');
  tip.setAttribute('aria-hidden','true');
  heart.append(icon,tip);
  const key=dishKey(meal),selected=favorites.has(key);
  heart.setAttribute('aria-pressed',String(selected));
  tip.textContent=selected?'Убрать из любимых блюд':'Добавить в любимые блюда';
  heart.setAttribute('aria-label',tip.textContent+' — '+meal.name);
  heart.onclick=()=>{
    const next=readFavorites();
    const removing=next.delete(key);
    if(!removing) next.add(key);
    if(!writeFavorites(next)){
      $('recipe-favorite-status').classList.remove('sr-only');
      $('recipe-favorite-status').textContent='Браузер не смог сохранить любимые блюда.';
      return;
    }
    favorites=next;
    $('recipe-favorite-status').classList.add('sr-only');
    $('recipe-favorite-status').textContent=removing?'Блюдо убрано из любимых.':'Блюдо добавлено в любимые.';
    const index=[...grid.children].indexOf(shell);
    render();
    const target=grid.children[Math.min(index,grid.children.length-1)]?.querySelector('.recipe-heart')??favoriteFilter;
    target.focus({preventScroll:true});
  };
  shell.append(button,heart);
  return shell;
}

function render(reset=false){
  if(reset) limit=pageSize;
  const phrase=searchable(search.value.trim()).replace(/\s+/g,' ');
  const words=phrase.split(' ').filter(Boolean);
  const matches=entries.filter(entry=>
    (favoriteFilter.getAttribute('aria-pressed')!=='true' || favorites.has(dishKey(entry.meal))) &&
    (!slot.value || entry.slots.includes(slot.value)) &&
    (!style.value || dishStyle(entry.meal)===style.value) &&
    (!batch.checked || entry.batch) && words.every(word=>entry.search.includes(word)));
  if(phrase){
    const rank=entry=>entry.title===phrase?0:entry.title.startsWith(phrase)?1:entry.title.includes(phrase)?2:3;
    matches.sort((a,b)=>rank(a)-rank(b));
  }
  $('recipe-count').textContent=matches.length===entries.length?
    'Всего рецептов '+format.format(entries.length):
    'Найдено '+format.format(matches.length)+' из '+format.format(entries.length);
  grid.replaceChildren();
  if(!matches.length) grid.append(element('p','recipe-meta',
    favoriteFilter.getAttribute('aria-pressed')==='true' && !favorites.size?'Пока нет любимых блюд. Нажмите на сердечко на карточке рецепта.':'По этим условиям рецептов нет.'));
  else grid.append(...matches.slice(0,limit).map(card));
  more.hidden=matches.length<=limit;
}

function setEntries(custom=[]){
  entries=recipeCatalog(custom).map(entry=>({...entry,
    title:searchable(entry.meal.name),
    search:searchable([entry.meal.name,...Object.keys(entry.meal.items).map(key=>ingredients[key].name)].join(' ')),
  })).sort((a,b)=>a.meal.name.localeCompare(b.meal.name,'ru'));
  render();
}

search.oninput=()=>render(true);
slot.onchange=style.onchange=batch.onchange=()=>render(true);
favoriteFilter.onclick=()=>{
  favoriteFilter.setAttribute('aria-pressed',String(favoriteFilter.getAttribute('aria-pressed')!=='true'));
  render(true);
};
window.addEventListener('storage',e=>{if(e.key===favoriteStorageKey || e.key===null){favorites=readFavorites();render();}});
more.onclick=()=>{
  const firstNew=limit;
  limit+=pageSize;
  render();
  grid.children[firstNew]?.querySelector('.recipe-card')?.focus();
};
setEntries();
fetch('/api/chef/recipes').then(res=>res.ok?res.json():null).then(custom=>{
  if(Array.isArray(custom) && custom.length) setEntries(custom);
}).catch(()=>{});
