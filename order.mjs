import {createHash} from 'node:crypto';
import {amount,matchesIngredient,normalize,openMcp,retailText,MCP_URL,VKUS_MCP_URL} from './catalog.mjs';
import {ingredients} from './recipes.mjs';

const unknown={status:'unknown',reason:'Магазин не подтвердил остаток.'};
const inKopecks=price=>Number.isFinite(price)&&price>0?Math.round(price*100):null;

function checkAmount(quantity,available,limit,unitPrice,orderQuantity,bought){
  if(!Number.isFinite(available) || available<0) return unknown;
  const maximum=Math.min(available,limit);
  if(maximum<quantity) return {status:maximum===0?'absent':'short',available:Math.floor(maximum),bought};
  if(!unitPrice) return {status:'unknown',reason:'Магазин не подтвердил цену.'};
  return {status:'ready',orderQuantity,bought,total:Math.round(unitPrice*orderQuantity)};
}

function packOrder(line,label,name){
  const {p,needed,quantity}=line;
  const packSize=amount(label,p.unit)||amount(name,p.unit)||p.size;
  return {count:needed && packSize?Math.ceil(needed/packSize):quantity,packSize,packUnit:p.unit};
}

function substituteProduct(line,shop,item,price,pack,isWeight){
  if(typeof item.name!=='string' || (shop==='vkus' && !['кг','шт'].includes(item.unit))) return null;
  const name=retailText(item.name);
  if(line.ingredient==='milk'){
    const kinds=/безлактоз|лактоз|коз[ье]|овеч|соев|кокос|миндал|рисов|овсян/gi;
    const kind=name=>[...(name.toLowerCase().match(kinds)??[])].sort().join();
    if(kind(line.p.name)!==kind(name)) return null;
  }
  const offer=normalize({id:item.id,name,price:price/100,package:pack,isWeight,category:categoryName(item)},
    {key:shop,provider:shop},line.ingredient,'mcp');
  return offer && offer.isWeight===isWeight?offer:null;
}

function categoryName(item){
  if(typeof item.category==='string') return item.category;
  return Array.isArray(item.category)?item.category.map(c=>c.name).join(' · '):item.category?.name;
}

async function lentaItem(client,hub,line,card,replacementId){
  const id=replacementId??line.p.id;
  const {item,storeId,channel}=await client('storefront_product_details',{id,storeId:hub.aliasId,channel:'lo'});
  if(storeId!==hub.aliasId || channel!=='lo' || item?.id!==id) return unknown;
  const price=inKopecks(['card','loyalty'].includes(item.priceType)&&!card?item.priceRegular:item.price);
  const p=replacementId?substituteProduct(line,'lenta',item,price,item.package,!!item.isWeight):line.p;
  if(!p || !!item.isWeight!==!!p.isWeight) return unknown;
  const product=replacementId?{id:p.id,name:p.name,unit:p.isWeight?'г':'уп.'}:{};
  const limit=item.saleLimit?.max??Infinity;
  if(limit!==Infinity && (!Number.isSafeInteger(limit)||limit<0)) return unknown;
  if(!p.isWeight){
    const {count,packSize,packUnit}=packOrder({...line,p},item.package,item.name);
    return {...product,...checkAmount(count,item.stock,limit,price,count,count),requested:count,packSize,packUnit};
  }
  const {weightGrams,saleLimit}=item;
  if(!Number.isSafeInteger(weightGrams)||weightGrams<1 || !Number.isSafeInteger(saleLimit?.step)||saleLimit.step<1 ||
    !Number.isSafeInteger(saleLimit.min)||saleLimit.min<0) return unknown;
  const quantity=replacementId?line.needed:line.quantity;
  const count=Math.ceil(Math.max(quantity/weightGrams,saleLimit.min)/saleLimit.step)*saleLimit.step;
  const result=checkAmount(count,item.stock,limit,price,count,count*weightGrams);
  if(result.available!=null){
    const permitted=Math.floor(result.available/saleLimit.step)*saleLimit.step;
    result.available=permitted>=saleLimit.min?permitted*weightGrams:0;
  }
  return {...product,...result,requested:quantity};
}

const vkusQuantity=({p,quantity})=>p.isWeight?Math.ceil(quantity/10)/100:quantity;
async function vkusItem(client,line,authenticated,replacementId){
  if(!authenticated && !replacementId) return vkusQuantity(line)>40?{status:'limit',maximum:line.p.isWeight?40000:40}:
    {status:'unknown',reason:'Остаток доступен после входа и выбора адреса во ВкусВилле.'};
  const id=replacementId??line.p.id;
  const item=await client('vkusvill_product_details',{id});
  if(item?.id!==id) return unknown;
  const pack=item.weight?item.weight.value+' '+item.weight.unit:null;
  const price=item.price?.currency==='RUB'?inKopecks(item.price.current):null;
  const p=replacementId?substituteProduct(line,'vkus',item,price,pack,item.unit==='кг'):line.p;
  if(!p || item.unit!==(p.isWeight?'кг':'шт')) return unknown;
  const product=replacementId?{id:p.id,name:p.name,unit:p.isWeight?'г':'уп.'}:{};
  const quantity=replacementId?line.needed:line.quantity;
  const {count,packSize,packUnit}=p.isWeight?{}:packOrder({...line,p},pack,item.name);
  const q=p.isWeight?vkusQuantity({p,quantity}):count;
  if(q>40) return {...product,status:'limit',maximum:p.isWeight?40000:40,requested:p.isWeight?quantity:q};
  // The retailer reports kilograms for weighted goods and pieces for packaged ones.
  const unit=p.isWeight?1000:1, stock=item.available_quantity;
  if(!authenticated) return {...product,status:'estimate',orderQuantity:q,bought:Math.round(q*unit),
    total:Math.round(price*q),requested:p.isWeight?quantity:q,packSize,packUnit};
  return {...product,...checkAmount(Math.round(q*unit),Number.isFinite(stock)?Math.floor(stock*unit+1e-8):null,
    Infinity,price,q,Math.round(q*unit)),requested:p.isWeight?quantity:q,packSize,packUnit};
}

async function reviewLines(requested,lookUp,replacements){
  const rows=[];
  for(let i=0;i<requested.length;i+=4){
    rows.push(...await Promise.all(requested.slice(i,i+4).map(async line=>{
      const replacementId=replacements.get(line.ingredient);
      let result;
      try{
        result=!replacementId && line.missingFromCatalog?
          {status:'unknown',reason:'Нет подходящей позиции в сохранённом каталоге.'}:await lookUp(line,replacementId);
      }catch{result=unknown;}
      return {id:line.p.id,name:line.p.name,ingredient:line.ingredient,requested:line.missingFromCatalog?line.needed:line.quantity,
        unit:line.missingFromCatalog?(ingredients[line.ingredient]?.unit??'г'):line.p.isWeight?'г':'уп.',
        ...(replacementId && result.id===replacementId?{replaced:line.p.name}:{}),...result};
    })));
  }
  return rows;
}

async function reviewLenta(client,requested,input,replacements){
  const address=typeof input.address==='string'?input.address.trim():'';
  if(address.length<4 || address.length>200) throw Error('Введите улицу и номер дома для доставки.');
  const {hubs,addressUsed}=await client('storefront_resolve_store',{address:input.cityName+', '+address});
  const grocery=(Array.isArray(hubs)?hubs:[]).filter(h=>Number.isSafeInteger(h.aliasId)&&['super','hyper','econom'].includes(h.format));
  if(!grocery.length || !addressUsed) throw Error('Лента не подтвердила магазин доставки. Уточните адрес.');
  const preferred=input.hubId??requested[0].p.storeId;
  const locked=input.hubId && (replacements.size || input.action==='replace');
  if(locked && !grocery.some(hub=>hub.aliasId===input.hubId)) throw Error('Точка доставки изменилась. Проверьте адрес и наличие заново.');
  grocery.sort((a,b)=>Number(b.aliasId===preferred)-Number(a.aliasId===preferred) || a.distance-b.distance);
  let best;
  for(const hub of grocery){
    if(locked && hub.aliasId!==input.hubId) continue;
    const rows=await reviewLines(requested,(line,id)=>lentaItem(client,hub,line,input.card===true,id),replacements);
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

function readReplacements(requested,input){
  const selected=new Map(), reserved=new Set(requested.map(line=>line.p.id));
  const original=new Map(requested.map(line=>[line.ingredient,line]));
  for(const [ingredient,id] of Object.entries(input.replacements??{})){
    if(!Object.hasOwn(ingredients,ingredient) || !original.has(ingredient) ||
      !Number.isSafeInteger(id) || id<1 || reserved.has(id)) throw Error('Некорректная замена в корзине.');
    reserved.add(id);
    selected.set(ingredient,id);
  }
  return selected;
}

async function findReplacement(shop,line,hubId,client,byIngredient,reserved,lookUp,manual){
  const ingredient=line.ingredient, q=ingredients[ingredient].query;
  const search=shop==='lenta'?client('storefront_products_search',{storeId:hubId,channel:'lo',query:q,page:1}):
    client('vkusvill_products_search',{q,limit:10,vvonly:0,mode:'custom',fields:['id','name','category']});
  const analogs=shop==='vkus' && line.p.id?client('vkusvill_product_analogs',{id:line.p.id}):Promise.resolve(null);
  const [results,related]=await Promise.all([search.catch(()=>null),analogs.catch(()=>null)]);
  const cached=[...(byIngredient[ingredient]??[])].sort((a,b)=>
    Number(b.storeId===hubId)-Number(a.storeId===hubId) || a.price/a.size-b.price/b.size);
  const discovered=[...(Array.isArray(related?.products)?related.products:[]),
    ...(Array.isArray(results?.items) && (shop!=='lenta' || results.storeId===hubId)?results.items:[])];
  const ids=new Set();
  for(const item of [...discovered,...cached]){
    if(Number.isSafeInteger(item?.id) && item.id>0 && !reserved.has(item.id)
      && typeof item.name==='string' && matchesIngredient(retailText(item.name),ingredient,categoryName(item))) ids.add(item.id);
    if(ids.size>=12) break;
  }
  const candidates=[...ids];
  for(let i=0;i<candidates.length;i+=4){
    const checked=await Promise.all(candidates.slice(i,i+4).map(id=>lookUp(line,id).catch(()=>unknown)));
    const ready=checked.filter(row=>row.status===(manual?'estimate':'ready')).sort((a,b)=>a.total-b.total || a.bought-b.bought);
    if(ready.length) return ready[0];
  }
  return null;
}

export async function reviewOrder(shop,requested,input,{connect=openMcp,accessToken,canLogin=false,byIngredient={}}={}){
  if(!['check','replace','create','handoff'].includes(input.action)) throw Error('Сначала проверьте наличие.');
  const manual=shop==='vkus'&&!accessToken;
  const replacements=readReplacements(requested,input);
  let client;
  if(!manual || input.action==='handoff' || input.action==='replace' || replacements.size){
    try{client=await connect(shop==='lenta'?MCP_URL:VKUS_MCP_URL,shop==='vkus'?accessToken:undefined);}
    catch{throw Error('Магазин не отвечает. Повторите проверку позже.');}
  }
  let review;
  if(shop==='lenta'){
    review=await reviewLenta(client,requested,input,replacements);
  }else{
    const rows=await reviewLines(requested,(line,id)=>vkusItem(client,line,!!accessToken,id),replacements);
    review={rows,location:'Адрес доставки в личном кабинете ВкусВилла',canLogin,requiresLogin:manual};
  }
  review.canReplace=true;
  if(input.action==='replace'){
    const lookUp=shop==='lenta'?(line,id)=>lentaItem(client,{aliasId:review.hubId},line,input.card===true,id):
      (line,id)=>vkusItem(client,line,!manual,id);
    const reserved=new Set([...requested.map(line=>line.p.id),...replacements.values()]);
    review.unreplaced=[];
    for(const [index,line] of requested.entries()){
      if(!Object.hasOwn(ingredients,line.ingredient) || review.rows[index].status==='ready' ||
        review.rows[index].status==='estimate' && input.ingredient!==line.ingredient ||
        input.ingredient && input.ingredient!==line.ingredient) continue;
      const option=await findReplacement(shop,line,review.hubId,client,byIngredient,reserved,lookUp,manual);
      if(!option){review.unreplaced.push(line.ingredient);continue;}
      reserved.add(option.id);
      replacements.set(line.ingredient,option.id);
      review.rows[index]={ingredient:line.ingredient,...option,replaced:line.p.name};
    }
  }
  const idCounts=new Map();
  for(const row of review.rows) if(row.id) idCounts.set(row.id,(idCounts.get(row.id)??0)+1);
  for(const row of review.rows) if(idCounts.get(row.id)>1){
    row.status='unknown';
    row.reason='Этот товар нужен для нескольких позиций. Выберите другой аналог.';
  }
  review.replacements=Object.fromEntries(replacements);
  const ready=review.rows.filter(r=>r.status==='ready');
  const manualProducts=manual?requested.flatMap((line,index)=>{
    const row=review.rows[index];
    if(idCounts.get(row.id)>1) return [];
    if(row.status==='estimate') return [{id:row.id,q:row.orderQuantity}];
    return !replacements.has(line.ingredient) && !line.missingFromCatalog && vkusQuantity(line)<=40?[{id:line.p.id,q:vkusQuantity(line)}]:[];
  }):[];
  if(manual){
    review.manual=manualProducts.length>0;
    review.manualCount=manualProducts.length;
    review.estimateTotal=review.rows.filter(r=>r.status==='estimate').reduce((sum,r)=>sum+r.total,0);
  }
  review.total=ready.reduce((sum,r)=>sum+r.total,0);
  const rows=review.rows.map(r=>[r.ingredient,r.id,r.name,r.status,r.requested,r.unit,r.orderQuantity,r.bought,r.total,
    r.available,r.maximum,r.packSize,r.packUnit,r.replaced,r.reason]);
  review.revision=createHash('sha256').update(JSON.stringify([shop,review.hubId,review.address,rows])).digest('hex');
  review.checkedAt=Date.now();
  if(input.action==='check' || input.action==='replace') return review;
  if(input.revision!==review.revision) return {...review,changed:true};
  if(input.action==='handoff'){
    if(!review.manual) throw Error('Сначала проверьте остатки.');
    if(manualProducts.length!==requested.length && input.partial!==true) return review;
    const {link}=await client('vkusvill_cart_link_create',{products:manualProducts});
    return {...review,url:verifiedLink(shop,link)};
  }
  if(!ready.length || ready.length!==requested.length && input.partial!==true) return review;
  const {link}=shop==='lenta'?await client('storefront_cart_link_create',{items:ready.map(r=>({id:r.id,quantity:r.orderQuantity}))}):
    await client('vkusvill_cart_link_create',{products:ready.map(r=>({id:r.id,q:r.orderQuantity}))});
  return {...review,url:verifiedLink(shop,link)};
}
