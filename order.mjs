import {createHash} from 'node:crypto';
import {amount,openMcp,MCP_URL,VKUS_MCP_URL} from './catalog.mjs';

const unknown={status:'unknown',reason:'Магазин не подтвердил остаток.'};
const inKopecks=price=>Number.isFinite(price)&&price>0?Math.round(price*100):null;

function checkAmount(quantity,available,limit,unitPrice,orderQuantity,bought){
  if(!Number.isFinite(available) || available<0) return unknown;
  const maximum=Math.min(available,limit);
  if(maximum<quantity) return {status:maximum===0?'absent':'short',available:Math.floor(maximum),bought};
  if(!unitPrice) return {status:'unknown',reason:'Магазин не подтвердил цену.'};
  return {status:'ready',orderQuantity,bought,total:Math.round(unitPrice*orderQuantity)};
}

function packCount(line,label,name){
  const {p,needed,quantity}=line;
  const size=amount(label,p.unit)||amount(name,p.unit)||p.size;
  return needed && size?Math.ceil(needed/size):quantity;
}

async function lentaItem(client,hub,line,card){
  const {p,quantity}=line;
  const {item,storeId,channel}=await client('storefront_product_details',{id:p.id,storeId:hub.aliasId,channel:'lo'});
  if(storeId!==hub.aliasId || channel!=='lo' || item?.id!==p.id || !!item.isWeight!==!!p.isWeight) return unknown;
  const price=inKopecks(item.priceType==='card'&&!card?item.priceRegular:item.price);
  const limit=item.saleLimit?.max??Infinity;
  if(limit!==Infinity && (!Number.isSafeInteger(limit)||limit<0)) return unknown;
  if(!p.isWeight){
    const count=packCount(line,item.package,item.name);
    return {...checkAmount(count,item.stock,limit,price,count,count),requested:count};
  }
  const {weightGrams,saleLimit}=item;
  if(!Number.isSafeInteger(weightGrams)||weightGrams<1 || !Number.isSafeInteger(saleLimit?.step)||saleLimit.step<1 ||
    !Number.isSafeInteger(saleLimit.min)||saleLimit.min<0) return unknown;
  const count=Math.ceil(Math.max(quantity/weightGrams,saleLimit.min)/saleLimit.step)*saleLimit.step;
  const result=checkAmount(count,item.stock,limit,price,count,count*weightGrams);
  if(result.available!=null){
    const permitted=Math.floor(result.available/saleLimit.step)*saleLimit.step;
    result.available=permitted>=saleLimit.min?permitted*weightGrams:0;
  }
  return result;
}

const vkusQuantity=({p,quantity})=>p.isWeight?Math.ceil(quantity/10)/100:quantity;
async function vkusItem(client,line,authenticated){
  const {p}=line;
  const limit={status:'limit',maximum:p.isWeight?40000:40};
  if(!authenticated) return vkusQuantity(line)>40?limit:{status:'unknown',reason:'Остаток доступен после входа и выбора адреса во ВкусВилле.'};
  const item=await client('vkusvill_product_details',{id:p.id});
  if(item?.id!==p.id || item.unit!==(p.isWeight?'кг':'шт')) return unknown;
  const pack=item.weight?item.weight.value+' '+item.weight.unit:null;
  const q=p.isWeight?vkusQuantity(line):packCount(line,pack,item.name);
  if(q>40) return {...limit,requested:p.isWeight?line.quantity:q};
  // The retailer reports kilograms for weighted goods and pieces for packaged ones.
  const unit=p.isWeight?1000:1, stock=item.available_quantity;
  return {...checkAmount(Math.round(q*unit),Number.isFinite(stock)?Math.floor(stock*unit+1e-8):null,
    Infinity,item.price?.currency==='RUB'?inKopecks(item.price.current):null,q,Math.round(q*unit)),
    requested:p.isWeight?line.quantity:q};
}

async function reviewLines(requested,lookUp){
  const rows=[];
  for(let i=0;i<requested.length;i+=4){
    rows.push(...await Promise.all(requested.slice(i,i+4).map(async line=>{
      let result;
      try{
        result=line.missingFromCatalog?{status:'unknown',reason:'Товар больше не сопоставляется с каталогом. Обновите цены.'}:await lookUp(line);
      }catch{result=unknown;}
      return {id:line.p.id,name:line.p.name,requested:line.quantity,unit:line.p.isWeight?'г':'уп.',...result};
    })));
  }
  return rows;
}

async function reviewLenta(client,requested,input){
  const address=typeof input.address==='string'?input.address.trim():'';
  if(address.length<4 || address.length>200) throw Error('Введите улицу и номер дома для доставки.');
  const {hubs,addressUsed}=await client('storefront_resolve_store',{address:input.cityName+', '+address});
  const grocery=(Array.isArray(hubs)?hubs:[]).filter(h=>Number.isSafeInteger(h.aliasId)&&['super','hyper','econom'].includes(h.format));
  if(!grocery.length || !addressUsed) throw Error('Лента не подтвердила магазин доставки. Уточните адрес.');
  const preferred=input.hubId??requested[0].p.storeId;
  grocery.sort((a,b)=>Number(b.aliasId===preferred)-Number(a.aliasId===preferred) || a.distance-b.distance);
  let best;
  for(const hub of grocery){
    const rows=await reviewLines(requested,line=>lentaItem(client,hub,line,input.card===true));
    const count=rows.filter(row=>row.status==='ready').length;
    if(!best || count>best.count) best={count,rows,hubId:hub.aliasId,location:hub.address,address:addressUsed};
    if(count===rows.length) break;
  }
  return best;
}

function verifiedLink(shop,link){
  const url=new URL(link);
  const valid=shop==='lenta'?url.origin==='https://lenta.com'&&url.searchParams.get('share_id'):
    url.origin==='https://vkusvill.ru'&&url.pathname==='/mobile'&&url.searchParams.has('basket')&&url.searchParams.get('share');
  if(!valid) throw Error('Магазин не вернул ссылку на корзину.');
  return url.href;
}

export async function reviewOrder(shop,requested,input,{connect=openMcp,accessToken,canLogin=false}={}){
  if(!['check','create','handoff'].includes(input.action)) throw Error('Сначала проверьте наличие.');
  const manual=shop==='vkus'&&!accessToken;
  let client;
  if(!manual || input.action==='handoff'){
    try{client=await connect(shop==='lenta'?MCP_URL:VKUS_MCP_URL,shop==='vkus'?accessToken:undefined);}
    catch{throw Error('Магазин не отвечает. Повторите проверку позже.');}
  }
  let review;
  if(shop==='lenta'){
    review=await reviewLenta(client,requested,input);
  }else{
    const rows=await reviewLines(requested,line=>vkusItem(client,line,!!accessToken));
    review={rows,location:'Адрес доставки в личном кабинете ВкусВилла',canLogin,
      manual:manual&&!requested.some(r=>r.missingFromCatalog)&&rows.every(r=>r.status==='unknown')};
  }
  const ready=review.rows.filter(r=>r.status==='ready');
  review.total=ready.reduce((sum,r)=>sum+r.total,0);
  review.revision=createHash('sha256').update(JSON.stringify([shop,review.hubId,review.address,review.rows])).digest('hex');
  review.checkedAt=Date.now();
  if(input.action==='check') return review;
  if(input.revision!==review.revision) return {...review,changed:true};
  if(input.action==='handoff'){
    if(!review.manual) throw Error('Сначала проверьте остатки.');
    const {link}=await client('vkusvill_cart_link_create',{products:requested.map(line=>({id:line.p.id,q:vkusQuantity(line)}))});
    return {...review,url:verifiedLink(shop,link)};
  }
  if(!ready.length || ready.length!==requested.length && input.partial!==true) return review;
  const {link}=shop==='lenta'?await client('storefront_cart_link_create',{items:ready.map(r=>({id:r.id,quantity:r.orderQuantity}))}):
    await client('vkusvill_cart_link_create',{products:ready.map(r=>({id:r.id,q:r.orderQuantity}))});
  return {...review,url:verifiedLink(shop,link)};
}
