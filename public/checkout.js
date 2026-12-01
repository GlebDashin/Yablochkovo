const byId=id=>document.getElementById(id);
const dialog=byId('order-dialog'),form=byId('order-form'),shop=byId('order-shop'),address=byId('order-address');
const result=byId('order-review'),check=form.querySelector('button[type=submit]');
let order,review,request;

function positionCount(found,total){
  return found+' из '+total+' '+(total%10===1 && total%100!==11?'позиции':'позиций');
}

function resetReview(){
  request?.abort();
  request=null;review=null;check.disabled=false;
  result.replaceChildren();
}
function selectShop(){
  resetReview();
  const c=order.candidates[shop.selectedIndex],lenta=c.key==='lenta';
  byId('order-address-label').hidden=!lenta;
  address.required=lenta;address.disabled=!lenta;
  byId('order-vkus-help').hidden=lenta;
  check.textContent='Проверить наличие';
  byId('order-city').textContent='Адрес доставки · '+(order.city==='moscow'?'Москва':'Санкт-Петербург');
  byId('order-estimate').textContent='По меню '+order.money(order.planCost)+
    (c.items.length?' · '+c.title+' ≈ '+order.money(c.cost)+(c.missing.length?' за часть списка.':'.'):'. Цены в этой сети уточняются при проверке.');
  const catalog=byId('order-catalog-status');
  catalog.hidden=false;
  catalog.textContent='В сохранённом каталоге найдены товары для '+positionCount(c.items.length,c.items.length+c.missing.length)+' списка.'+
    (c.missing.length?' Для остальных продуктов ('+c.missing.map(p=>p.name.toLowerCase()).join(', ')+') можно поискать аналоги после проверки.':'');
}
export function openCheckout(options){
  order=options;address.value='';
  shop.replaceChildren(...order.candidates.map(c=>new Option(c.title,c.key)));
  form.hidden=!order.candidates.length;
  resetReview();
  if(!form.hidden) selectShop();
  else result.textContent=order.needsShopping?'В доступных каталогах Ленты и ВкусВилла нет подходящих товаров. Список можно скопировать во вкладке «Покупки».':'Всё для меню уже есть дома или отмечено как купленное.';
  dialog.showModal();
  if(!form.hidden) (address.required?address:shop).focus();
}

function renderReview(data,c){
  byId('order-catalog-status').hidden=true;
  const {money,formatQuantity,text}=order;
  const total=data.rows.length;
  const ready=data.rows.filter(r=>r.status==='ready');
  const partial=ready.length!==total;
  const missing=data.canReplace?data.rows.filter(r=>r.ingredient && r.status!=='ready' && r.status!=='estimate'):[];
  const scope=data.address?[data.address,'Магазин · '+data.location]:[data.location];
  const rows=[...data.rows].sort((a,b)=>Number(a.status==='ready')-Number(b.status==='ready'));
  const items=rows.map(r=>{
    const needed=formatQuantity(r.requested,r.unit);
    let detail;
    if(r.status==='ready' || r.status==='estimate'){
      const pack=r.packSize && r.packUnit?' × '+formatQuantity(r.packSize,r.packUnit):'';
      detail=(r.status==='ready'?'В наличии · ':'В каталоге · ')+formatQuantity(r.bought,r.unit)+pack+
        (r.status==='estimate'?' · ≈ ':' · ')+money(r.total);
    }
    else if(r.status==='absent') detail='Нет в наличии · нужно '+needed;
    else if(r.status==='short') detail='Нужно '+needed+' · можно заказать '+formatQuantity(r.available,r.unit);
    else if(r.status==='limit') detail='Нужно '+needed+' · лимит магазина '+formatQuantity(r.maximum,r.unit)+' на позицию';
    else detail='Наличие не подтверждено · нужно '+needed;
    if(r.reason && !data.manual && r.reason!=='Магазин не подтвердил остаток.') detail+=' · '+r.reason;
    let replaced='';
    if(r.replaced){
      const original=c.items.find(p=>p.ingredient===r.ingredient);
      const change=original && Number.isFinite(r.total)?r.total-original.total:null;
      const dishes=[...(order.dishes.get(r.ingredient)??[])];
      replaced='<small>Вместо '+text(r.replaced)+(change?' · '+(change>0?'+':'−')+money(Math.abs(change))+' к оценке этой позиции':'')+'</small>'+
        (dishes.length?'<details><summary>Блюда с этим ингредиентом ('+dishes.length+')</summary><small>'+text(dishes.join(', '))+'</small></details>':'');
    }
    const replace=!data.url && (missing.includes(r) || r.status==='estimate')?'<button class="order-secondary" type="button" data-action="replace" data-ingredient="'+text(r.ingredient)+'">'+
      (r.status==='estimate'?'Другой аналог':'Найти замену')+'</button>':'';
    const undo=!data.url && Object.hasOwn(data.replacements,r.ingredient)?'<button class="link-button" type="button" data-action="undo" data-ingredient="'+text(r.ingredient)+'">Отменить замену</button>':'';
    const retry=data.unreplaced?.includes(r.ingredient)?'<small>'+(data.requiresLogin?'Других подходящих аналогов в каталоге не найдено.':'Подходящий аналог в наличии не найден.')+'</small>':'';
    return '<li><strong>'+text(r.name)+'</strong><small>'+text(detail)+'</small>'+replaced+retry+replace+undo+'</li>';
  }).join('');
  const difference=data.total-order.planCost;
  const comparison=!partial && difference!==0?' · на '+money(Math.abs(difference))+(difference>0?' дороже':' дешевле')+' меню':'';
  const over=data.total>order.budget?' · сверх бюджета '+money(data.total-order.budget):'';
  let action='';
  if(data.url){
    action='<a class="order-primary" target="_blank" rel="noopener" href="'+text(data.url)+'">'+
      'Открыть корзину в магазине</a>';
  }else if(!partial){
    action='<button class="order-primary" type="button" data-action="create">Собрать корзину</button>';
  }else if(ready.length){
    action='<button class="order-secondary" type="button" data-action="create">Передать только подтверждённые ('+ready.length+')</button>';
  }else if(data.manual){
    const caption=data.manualCount===total?'Передать весь список':'Передать '+positionCount(data.manualCount,total);
    action='<button class="order-secondary" type="button" data-action="handoff">'+caption+'</button>';
  }
  if(missing.length && !data.url){
    const caption=missing.length===1?'Найти замену':'Подобрать замены ('+missing.length+')';
    action='<button class="order-primary" type="button" data-action="replace">'+caption+'</button>'+action;
  }
  if(data.canLogin && !data.url && data.requiresLogin){
    action+='<a href="/api/vkus/login" target="_blank" rel="noopener">Войти для проверки наличия здесь</a>';
  }
  const count=positionCount(data.requiresLogin?data.manualCount:ready.length,total);
  const message=data.url?'В ссылке на корзину '+count+' вашего списка.':data.requiresLogin?
    'Для корзины ВкусВилла найдено '+count+' вашего списка.':
    'В магазине есть '+count+' вашего списка в нужном количестве.';
  const detail=data.requiresLogin?'Наличие по адресу проверит ВкусВилл при открытии корзины.':
    'Проверили в '+new Date(data.checkedAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
  result.innerHTML=(data.changed?'<p><strong>Условия изменились. Проверьте обновлённый список.</strong></p>':'')+
    '<p>'+scope.map(text).join('<br>')+'</p><p><strong>'+text(message)+'</strong><small>'+text(detail)+'</small></p>'+
    (ready.length?'<p><strong>'+(partial?'За подтверждённые товары ':'За продукты ')+text(money(data.total)+comparison+over)+'</strong><br>Без доставки. Итог и время доставки подтвердит магазин.</p>':'')+
    (data.estimateTotal?'<p>Стоимость найденных аналогов ≈ '+money(data.estimateTotal)+'</p>':'')+'<div class="order-actions">'+action+'</div>'+
    (data.url && c.key==='vkus'?'<p>На сайте магазина войдите в свой аккаунт и выберите адрес доставки. Если корзина зависла, <a href="https://vkusvill.ru/" target="_blank" rel="noopener">откройте главную ВкусВилла</a>, выполните вход и затем вернитесь к ссылке на корзину.</p>':'')+
    '<ul>'+items+'</ul>';
}

async function submit(action,ingredient){
  const c=order.candidates[shop.selectedIndex],prior=review;
  const replacements={...prior?.replacements};
  if(action==='undo'){
    delete replacements[ingredient];
    action='check';
  }
  request?.abort();
  const controller=request=new AbortController();
  check.disabled=true;
  result.textContent=action==='replace'?'Ищем аналоги и проверяем остатки…':action==='handoff'?'Создаём ссылку на корзину…':'Проверяем остатки и количество…';
  try{
    const response=await fetch('/api/cart/'+c.key,{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
      body:JSON.stringify({action,city:order.city,address:c.key==='lenta'?address.value.trim():undefined,
        card:order.cards.includes(c.key),revision:prior?.revision,hubId:prior?.hubId,ingredient,replacements,
        partial:(action==='create' && prior.rows.some(r=>r.status!=='ready')) || (action==='handoff' && prior.manualCount<prior.rows.length),
        items:[...c.items.map(p=>({id:p.id,ingredient:p.ingredient,storeId:p.storeId,name:p.name,isWeight:p.isWeight,needed:p.needed,quantity:p.isWeight?p.needed:p.qty})),
          ...c.missing.map(p=>({...p,id:null,quantity:p.needed}))]})});
    const data=await response.json();
    if(controller.signal.aborted) return;
    if(!response.ok) throw Error(data.error||'Магазин не ответил.');
    review=data;renderReview(data,c);
    if(data.url) result.querySelector('a.order-primary')?.focus();
  }catch(error){
    if(!controller.signal.aborted){
      if(prior) renderReview(prior,c);
      const note=document.createElement('p');
      note.setAttribute('role','alert');
      note.textContent=error.message==='Failed to fetch'?'Не удалось связаться с магазином. Повторите проверку.':error.message;
      result.prepend(note);
    }
  }finally{if(request===controller) check.disabled=false;}
}
form.onsubmit=e=>{e.preventDefault();submit('check');};
shop.onchange=selectShop;
address.oninput=resetReview;
result.onclick=e=>{
  const button=e.target.closest('button[data-action]');
  if(button && review) submit(button.dataset.action,button.dataset.ingredient);
};
dialog.onclose=()=>{resetReview();order=null;address.value='';};
