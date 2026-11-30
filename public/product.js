import {productNutrition} from '/recipes.mjs';
const root=document.getElementById('product-view');
const currency=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'});
const digits=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const date=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
const query=new URLSearchParams(location.search);
const city=query.get('city')==='petersburg'?'Санкт-Петербург':'Москва';
const back=document.getElementById('back');
if(document.referrer && new URL(document.referrer).origin===location.origin){
  back.addEventListener('click',e=>{e.preventDefault();history.back();});
}
function element(tag,cls,body){
  const el=document.createElement(tag);
  if(cls) el.className=cls;
  if(body!=null) el.textContent=String(body);
  return el;
}
function secure(value){
  try {const url=new URL(value);return url.protocol==='https:'?url.href:null;}catch{return null;}
}
function datum(list,label,value){
  if(value===null || value===undefined || value==='') return;
  const row=element('div');row.append(element('dt',null,label),element('dd',null,value));list.append(row);
}
function numberAmount(value,unit){
  if(value>=1000 && ['г','мл'].includes(unit)) return digits.format(value/1000)+' '+(unit==='г'?'кг':'л');
  return digits.format(value)+' '+unit;
}
function show(info){
  document.title=info.name+' — Яблочково';
  const layout=element('div','product-layout');
  const photo=element('div','product-photo');
  const src=secure(info.image);
  if(src){
    const img=element('img');img.src=src;img.alt=info.name;
    img.addEventListener('error',()=>photo.replaceChildren(element('span','product-image-label','Фото недоступно')));
    photo.append(img);
  }else photo.append(element('span','product-image-label','Фото недоступно'));
  const main=element('article','product-main');
  main.append(element('p','product-city',city+' / '+info.merchant.title),element('h1',null,info.name));
  const price=element('div','product-price');
  price.append(element('strong',null,currency.format(info.price/100)),
    element('span',null,info.isWeight?'за 1 кг':info.size?'за упаковку':'цена предложения'));
  main.append(price);
  if(info.referenceOn) main.append(element('p','product-time','Цена из публичного каталога без адреса доставки. Снимок '+info.referenceOn.split('-').reverse().join('.')+'.'));
  if(info.checkedAt) main.append(element('p','product-time',(info.priceStatus==='live'?'Цена проверена ':'Сохранённая цена от ')+date.format(info.checkedAt)));
  const stats=element('dl','product-stats');
  datum(stats,'Магазин',info.merchant.title);
  datum(stats,'Город',info.merchant.area);
  datum(stats,'Адрес магазина',info.storeAddress);
  datum(stats,'Источник',info.merchant.label);
  if(!info.isWeight && info.size) datum(stats,'Упаковка',numberAmount(info.size,info.unit));
  if(info.size && !info.isWeight) {
    const base=info.unit==='шт'?1:1000;
    datum(stats,'Цена за '+(info.unit==='шт'?'штуку':info.unit==='мл'?'литр':'кг'),currency.format(info.price*base/info.size/100));
  }
  datum(stats,'Бренд',info.brand);
  datum(stats,'Страна производства',info.country);
  datum(stats,'Категория',info.category);
  if(info.rating) datum(stats,'Оценка магазина',digits.format(info.rating)+' из 5'+(info.ratingCount?' · '+digits.format(info.ratingCount)+' оценок':''));
  main.append(stats);
  const storeURL=secure(info.url);
  if(info.priceCondition) main.append(element('p','quick-caption',info.priceCondition));
  if(storeURL){const link=element('a','hero-link','Перейти в магазин');link.href=storeURL;link.target='_blank';link.rel='noopener';main.append(link);}
  layout.append(photo,main);
  const extra=element('section','product-extra');
  const facts=productNutrition(info);
  if(facts || info.nutritionText){
    const block=element('div','product-nutr');
    block.append(element('h2',null,'Пищевая ценность'));
    if(facts){
      block.append(element('p',null,facts.basis));
      const grid=element('dl','nutrition-grid');
      const labels=['Энергия','Белки','Жиры','Углеводы'];
      facts.values.forEach((n,i)=>datum(grid,labels[i],digits.format(n)+(i?' г':' ккал')));
      block.append(grid);
    }else block.append(element('p',null,info.nutritionText));
    extra.append(block);
  }
  if(info.description && typeof info.description==='string'){
    const block=element('div','product-nutr');
    block.append(element('h2',null,'О товаре'),element('p',null,info.description));extra.append(block);
  }
  if(info.composition && typeof info.composition==='string'){
    const block=element('div','product-nutr');
    block.append(element('h2',null,'Состав'),element('p',null,info.composition));extra.append(block);
  }
  root.replaceChildren(layout,extra);
}
fetch('/api/product?'+query).then(async res=>{
  const body=await res.json();
  if(!res.ok) throw Error(body.error);
  show(body);
}).catch(e=>root.replaceChildren(element('h1',null,'Карточка недоступна'),element('p',null,e.message)));
