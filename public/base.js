import {productNutrition} from '/recipes.mjs';
const $=id=>document.getElementById(id);
const digits=n=>n.toLocaleString('ru-RU');
const money=n=>(n/100).toLocaleString('ru-RU',{style:'currency',currency:'RUB',minimumFractionDigits:n%100?2:0});
const when=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const text=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatQuantity=(n,unit)=>digits(n)+' '+unit;
const simplify=v=>v.toLocaleLowerCase('ru').replaceAll('ё','е');
let items=[], merchants=new Map(), shown=36, version=0;
const inputCity=new URLSearchParams(location.search).get('city');
let remembered;
try{remembered=JSON.parse(localStorage.getItem('yablochkovo-settings'))?.city;}catch{}
$('city').value=(inputCity??remembered)==='petersburg'?'petersburg':'moscow';
async function loadBase(){
  const own=++version;
  const city=$('city').value;
  history.replaceState(null,'','/base?city='+city);
  items=[];merchants.clear();$('products').replaceChildren();$('more').hidden=true;
  $('base-count').textContent='Загружаем базу…';
  try{
    const res=await fetch('/api/base?city='+city);
    if(!res.ok) throw Error();
    const data=await res.json();if(own!==version) return;
    merchants=new Map(data.sources.map(s=>[s.key,s]));
    items=data.products.sort((a,b)=>a.name.localeCompare(b.name,'ru') || a.price-b.price);
    $('chain').replaceChildren(new Option('Все сети',''),...data.sources.map(s=>new Option(s.title,s.key)));
    const categories=[...new Set(items.map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
    $('category').replaceChildren(new Option('Все категории',''),...categories.map(c=>new Option(c,c)));
    update();
  }catch{if(own===version){$('base-count').textContent='Не удалось загрузить базу. ';const b=document.createElement('button');b.textContent='Повторить';b.onclick=loadBase;$('base-count').append(b);}}
}
function update(reset=true){
  if(reset) shown=36;
  const query=simplify($('search').value.trim());
  const list=items.filter(p=>(!$('chain').value || p.shop===$('chain').value) && (!$('category').value || p.category===$('category').value) && simplify(p.name+' '+p.category).includes(query));
  const reference=$('chain').value==='five' && merchants.get('five')?.scope==='reference';
  $('base-count').textContent='Найдено '+digits(list.length)+' из '+digits(items.length)+(reference?' · Справочные цены без адреса доставки':'');
  $('products').innerHTML=list.slice(0,shown).map(p=>`<button class="base-item" data-id="${p.id}" data-shop="${text(p.shop)}" data-store="${p.storeId??''}">
    ${p.image?.startsWith('https://')?'<img loading="lazy" src="'+text(p.image)+'" alt="">':'<span class="base-noimage"></span>'}
    <span class="base-info"><small>${text(merchants.get(p.shop).title)}${p.priceCondition?' · '+text(p.priceCondition):''}</small><span>${text(p.name)}</span>
    <b>${money(p.price)}${p.isWeight?' / кг':''}</b><small>${p.referenceOn?'Снимок '+p.referenceOn.split('-').reverse().join('.'):'Проверено '+when.format(p.checkedAt)+' мск'}${p.storeAddress?' · '+text(p.storeAddress):''}</small></span></button>`).join('');
  if(!list.length) $('products').textContent=items.length?'По этим условиям товаров нет.':'Для этого города пока нет актуальных цен.';
  $('more').hidden=list.length<=shown;
}
$('products').addEventListener('click',e=>{
  const b=e.target.closest('button[data-id]');if(!b)return;
  const p=items.find(p=>p.shop===b.dataset.shop && p.id===Number(b.dataset.id) && (p.storeId??0)===(Number(b.dataset.store)||0));
  const facts=productNutrition(p);
  quickTrigger=b;
  quickBody(p,merchants.get(p.shop),facts?.values,facts?.basis,p.checkedAt);
  productDialog.showModal();
});
$('more').onclick=()=>{shown+=36;update(false);};
$('search').oninput=()=>update();$('category').onchange=$('chain').onchange=()=>update();
$('city').onchange=loadBase;
loadBase();
