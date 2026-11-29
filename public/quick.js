const productDialog=document.getElementById('quick-product');
let quickTrigger=null;
productDialog.addEventListener('click',e=>{
  if(e.target!==productDialog) return;
  const rect=productDialog.getBoundingClientRect();
  if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) productDialog.close();
});
productDialog.addEventListener('close',()=>{quickTrigger?.focus({preventScroll:true});});
function quickBody(p,merchant,nutrition,source,checkedAt){
  const safe=url=>typeof url==='string' && /^https:\/\//.test(url);
  const facts=nutrition?nutrition.map((n,i)=>'<div><dt>'+['Энергия','Белки','Жиры','Углеводы'][i]+'</dt><dd>'+digits(n)+(i?' г':' ккал')+'</dd></div>').join(''):'';
  $('quick-body').innerHTML=`<div class="quick-merchant">${text(merchant.title)}</div><h2 id="quick-title">${text(p.name)}</h2>
    <p class="quick-address">${text(merchant.area)+' · '+text(merchant.label)}</p><div class="quick-offer">
    ${safe(p.image)?'<img src="'+text(p.image)+'" alt="">':''}<div><strong>${money(p.price)}</strong>
    <span>${p.isWeight?'за 1 кг':p.size?'за упаковку · '+formatQuantity(p.size,p.unit):'за предложение из каталога'}</span></div></div>
    ${checkedAt?'<p class="quick-caption">Цена на '+when.format(checkedAt)+' · мск</p>':''}
    ${facts?'<dl class="quick-nutrition">'+facts+'</dl><p class="quick-caption">'+text(source)+'</p>':''}
    ${!p.size?'<p class="quick-caption">Фасовка не указана. Предложение видно в базе, но не участвует в расчёте порций.</p>':''}
    ${p.validUntil?'<p class="quick-caption">Цена по акции до '+when.format(p.validUntil-1)+'. Условия указаны в каталоге.</p>':''}
    ${p.source==='leaflet'?'<p class="quick-caption"><a class="base-nav" href="'+(p.shop==='five'?'https://5ka.ru/':'https://magnit.ru/catalog')+'" target="_blank" rel="noopener">Сайт сети</a></p>':''}
    ${safe(p.url)?'<a class="hero-link" href="'+text(p.url)+'" target="_blank" rel="noopener">'+(p.source==='leaflet'?'Открыть каталог акции':'Перейти в магазин')+'</a>':''}`;
}
