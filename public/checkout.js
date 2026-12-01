const byId=id=>document.getElementById(id);
const dialog=byId('order-dialog'),form=byId('order-form'),shop=byId('order-shop'),address=byId('order-address');
const result=byId('order-review'),check=form.querySelector('button[type=submit]');
let order,review,request;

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
  check.textContent=lenta?'Проверить наличие':'Подготовить список';
  byId('order-city').textContent='Адрес доставки · '+(order.city==='moscow'?'Москва':'Санкт-Петербург');
  byId('order-estimate').textContent='По меню '+order.money(order.planCost)+' · '+c.title+' ≈ '+order.money(c.cost)+
    (c.missing.length?' за часть списка.':'.')+' Марки и фасовки могут отличаться.';
  const missing=byId('order-missing');
  missing.hidden=!c.missing.length;
  missing.textContent='В список магазина не вошли: '+c.missing.join(', ')+'.';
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
  const {money,formatQuantity,text}=order;
  const ready=data.rows.filter(r=>r.status==='ready');
  const partial=ready.length!==data.rows.length || c.missing.length>0;
  const scope=data.address?[data.address,'Магазин · '+data.location]:[data.location];
  const items=data.rows.map(r=>{
    const needed=formatQuantity(r.requested,r.unit);
    let detail;
    if(r.status==='ready') detail='В наличии · '+formatQuantity(r.bought,r.unit)+' · '+money(r.total);
    else if(r.status==='absent') detail='Нет в наличии · нужно '+needed;
    else if(r.status==='short') detail='Нужно '+needed+' · можно заказать '+formatQuantity(r.available,r.unit);
    else if(r.status==='limit') detail='Нужно '+needed+' · лимит магазина '+formatQuantity(r.maximum,r.unit)+' на позицию';
    else detail='Наличие не подтверждено · нужно '+needed;
    if(r.reason && !data.manual && r.reason!=='Магазин не подтвердил остаток.') detail+=' · '+r.reason;
    return '<li><span>'+text(r.name)+'</span><small>'+text(detail)+'</small></li>';
  }).join('');
  const difference=data.total-order.planCost;
  const comparison=!partial && difference!==0?' · на '+money(Math.abs(difference))+(difference>0?' дороже':' дешевле')+' меню':'';
  const over=data.total>order.budget?' · сверх бюджета '+money(data.total-order.budget):'';
  let action='';
  if(data.url){
    action='<a class="order-primary" target="_blank" rel="noopener" href="'+text(data.url)+'">'+
      'Открыть корзину в магазине</a>';
  }else if(ready.length){
    action='<button class="order-primary" type="button" data-action="create">'+
      (partial?'Передать только подтверждённые ('+ready.length+')':'Собрать корзину')+'</button>';
  }else if(data.manual){
    action='<button class="order-primary" type="button" data-action="handoff">Создать ссылку на корзину</button>';
  }
  if(data.canLogin && !data.url && data.rows.some(r=>r.status==='unknown')){
    action+='<a href="/api/vkus/login" target="_blank" rel="noopener">Войти для проверки наличия здесь</a>';
  }
  const message=data.manual?'Список готов. Наличие и итоговую цену ВкусВилл покажет после выбора адреса в корзине.':
    'Подтверждено '+ready.length+' из '+(data.rows.length+c.missing.length)+' · '+new Date(data.checkedAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
  result.innerHTML=(data.changed?'<p><strong>Условия изменились. Проверьте обновлённый список.</strong></p>':'')+
    '<p>'+scope.map(text).join('<br>')+'</p><p><strong>'+text(message)+'</strong></p>'+
    (ready.length?'<p><strong>'+(partial?'За подтверждённые товары ':'За продукты ')+text(money(data.total)+comparison+over)+'</strong><br>Без доставки. Итог и время доставки подтвердит магазин.</p>':'')+action+
    (data.url && c.key==='vkus'?'<p>На сайте магазина войдите в свой аккаунт и выберите адрес доставки. Если корзина зависла, <a href="https://vkusvill.ru/" target="_blank" rel="noopener">откройте главную ВкусВилла</a>, выполните вход и затем вернитесь к ссылке на корзину.</p>':'')+
    '<ul>'+items+'</ul>';
}

async function submit(action){
  const c=order.candidates[shop.selectedIndex],prior=review;
  resetReview();
  const controller=request=new AbortController();
  check.disabled=true;
  result.textContent=action==='handoff'?'Создаём ссылку на корзину…':c.key==='vkus'?'Подготавливаем список покупок…':'Проверяем остатки и количество…';
  try{
    const response=await fetch('/api/cart/'+c.key,{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
      body:JSON.stringify({action,city:order.city,address:c.key==='lenta'?address.value.trim():undefined,
        card:order.cards.includes(c.key),revision:prior?.revision,hubId:prior?.hubId,
        partial:action==='create' && (c.missing.length>0 || prior.rows.some(r=>r.status!=='ready')),
        items:c.items.map(p=>({id:p.id,storeId:p.storeId,name:p.name,isWeight:p.isWeight,needed:p.needed,quantity:p.isWeight?p.needed:p.qty}))})});
    const data=await response.json();
    if(controller.signal.aborted) return;
    if(!response.ok) throw Error(data.error||'Магазин не ответил.');
    review=data;renderReview(data,c);
    if(data.url) result.querySelector('a.order-primary')?.focus();
  }catch(error){
    if(!controller.signal.aborted) result.textContent=error.message==='Failed to fetch'?'Не удалось связаться с магазином. Повторите проверку.':error.message;
  }finally{if(request===controller) check.disabled=false;}
}
form.onsubmit=e=>{e.preventDefault();submit('check');};
shop.onchange=selectShop;
address.oninput=resetReview;
result.onclick=e=>{const action=e.target.closest('button')?.dataset.action;if(action && review) submit(action);};
dialog.onclose=()=>{resetReview();order=null;address.value='';};
