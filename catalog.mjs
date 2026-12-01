import {magnitCatalog,fiveCatalog} from './official-catalogs.mjs';
import {ingredients} from './recipes.mjs';

export const shops = {
  moscow:[
    {key:'market',title:'Супермаркет Лента',address:'Овчинниковская наб., 22/24с1', id:1453},
    {key:'hyper',title:'Гипер Лента',address:'Шереметьевская ул., 11А',id:3},
    {key:'metro',title:'METRO',address:'Ленинградское ш., 71Г',id:10,provider:'metro',area:'Москва',street:'Ленинградское ш.'},
    {key:'vkus',title:'ВкусВилл',address:'Онлайн-каталог Москвы',id:1,provider:'vkus'},
    {key:'fix',title:'Fix Price',address:'Каталог Москвы',id:3,provider:'fix'},
  ],
  petersburg:[
    {key:'market',title:'Супермаркет Лента',address:'Социалистическая ул., 21',id:3511},
    {key:'hyper',title:'Гипер Лента',address:'наб. Обводного канала, 118к7',id:10},
    {key:'metro',title:'METRO',address:'Комендантский пр., 3',id:15,provider:'metro',area:'Санкт-Петербург',street:'Комендантский'},
    {key:'fix',title:'Fix Price',address:'Каталог Санкт-Петербурга',id:35,provider:'fix'},
  ],
};
for(const [city,list] of Object.entries(shops)){
  const area=city==='moscow'?'Москва':'Санкт-Петербург';
  const isMoscow=city==='moscow';
  const id=isMoscow?773797:997823;
  list.push({key:'five',title:'Пятёрочка',area,provider:'five',page:'https://5ka.ru/catalog/'});
  list.push({key:'magnit',title:'Магнит',area,id,storeType:isMoscow?'1':'2',address:isMoscow?'Тверская ул., 6 стр. 1':'Кушелевская дорога, 1 к. 1 стр. 1',provider:'magnit',page:'https://magnit.ru/catalog'});
}
export const MCP_URL='https://mcp.lenta.com/mcp';
export const VKUS_MCP_URL='https://mcp.vkusvill.ru/mcp';
const API_URL='https://integration.api.lenta.com/catalog/v1/items';
const searchOverride={banana:'бананы весовые',carrot:'морковь',apple:'яблоки',potato:'картофель',tomato:'томаты',buckwheat:'гречка',beans:'фасоль красная',lentils:'чечевица',milk:'молоко',oats:'хлопья овсяные',chicken:'филе грудки',rice:'рис длиннозерный',cottage:'творог 5%',eggs:'яйцо куриное',oil:'масло подсолнечное',pasta:'спагетти'};
const vegetables={banana:/^банан/i,carrot:/^морковь(?!.*(?:бейби|мини|митболы))/i,apple:/^яблок/i,potato:/^картофель/i,tomato:/^(?:томат|помидор)/i};
const bounds={oats:[250,3000],milk:[400,3000],banana:[100,3000],rice:[250,5000],chicken:[250,2500],carrot:[100,3000],buckwheat:[250,4000],tomato:[100,2500],pasta:[250,3000],cottage:[150,2000],apple:[100,5000],potato:[150,6000],eggs:[4,30],oil:[250,5000],lentils:[250,2000],beans:[250,2000]};
const timeout=()=>AbortSignal.timeout(9000);
const headers={'Content-Type':'application/json','Accept':'application/json, text/event-stream'};
function jsonRpc(method,params,id=1){
  return {jsonrpc:'2.0',id,method,params};
}
async function parseRpc(res){
  if(!res.ok) throw Error('MCP HTTP '+res.status);
  const body=await res.text();
  if(res.headers.get('content-type')?.includes('text/event-stream')){
    for(const line of body.split('\n')){
      if(!line.startsWith('data:')) continue;
      try {const value=JSON.parse(line.slice(5)); if('result' in value || 'error' in value) return value;} catch {}
    }
    throw Error('Нет ответа MCP');
  }
  return JSON.parse(body);
}
export async function openMcp(endpoint=MCP_URL,accessToken){
  const credentials=accessToken?{...headers,Authorization:'Bearer '+accessToken}:headers;
  const res=await fetch(endpoint,{method:'POST',headers:credentials,signal:timeout(),body:JSON.stringify(jsonRpc('initialize',{
    protocolVersion:'2025-03-26', capabilities:{},clientInfo:{name:'yablochkovo',version:'2.0'}
  }))});
  const value=await parseRpc(res);
  if(!value.result?.protocolVersion) throw Error('Не удалось открыть MCP');
  const session=res.headers.get('mcp-session-id');
  const sessionHeaders={...credentials,'MCP-Protocol-Version':value.result.protocolVersion};
  if(session) sessionHeaders['Mcp-Session-Id']=session;
  const ready=await fetch(endpoint,{method:'POST',headers:sessionHeaders,signal:timeout(),body:JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})});
  await ready.text();
  if(!ready.ok) throw Error('MCP initialization notification '+ready.status);
  let nextId=1;
  return async (name,args)=>{
    const reply=await fetch(endpoint,{method:'POST',headers:sessionHeaders,signal:timeout(),body:JSON.stringify(jsonRpc('tools/call',{name,arguments:args},++nextId))});
    const value=await parseRpc(reply);
    const result=value.result;
    if(!result || result.isError) throw Error(value.error?.message??'Ошибка инструмента '+name);
    const data=result.structuredContent ?? JSON.parse(result.content.find(x=>x.type==='text')?.text ?? '{}');
    if(data.ok===false || !data.data) throw Error(data.error?.message??'Сервис магазина не вернул данные.');
    return data.data;
  };
}
export function amount(text,unit){
  const pattern=unit==='шт' ? /(\d+)\s*шт(?![а-я])/iu
    : unit==='мл' ? /(\d+(?:[.,]\d+)?)\s*(мл|л|кг|г)(?![а-я])/iu
      : /(\d+(?:[.,]\d+)?)\s*(кг|г)(?![а-я])/iu;
  const value=String(text??'');
  const multi=unit!=='шт' && value.match(/(\d+)\s*(?:шт\.?\s*)?[xх×]\s*(\d+(?:[.,]\d+)?)\s*(кг|г|мл|л)(?![а-я])/iu);
  if(multi) return Number(multi[1])*amount(multi[2]+multi[3],unit);
  const m=value.match(pattern);
  return m ? Math.round(Number(m[1].replace(',','.')) * (['кг','л'].includes(m[2]?.toLowerCase())?1000:1)):0;
}
const extraReject={
  chicken:/индей|филе\s*бед|колбас|наггет|шницел|в панир|запеч|филе тунц|рыб|в соус|маринад|на пару|сувид|салат|сосиск|шашлык|фарш|котлет|по-царски|готов|пельмен|паштет|рулет/i,
  tomato:/сол[её]н|квашен/i,
  beet:/отвар|соломк|готов/i,
  broccoli:/котлет|с макарон|с куриц|с курин|пицц|ризот/i,
  berries:/прот[её]рт|пюре|сахар/i,
  carrot:/палоч|свежевыж|сок|заморож/i,
  banana:/цука|десерт|печень|булоч|шоколад/i,
  turkey:/собственном соку|консерв|ж\/б|наггет|котлет|фарш|с овощ|соус|прянос|с оливков|бедра/i,
  pasta:/каракатиц|с начинкой|с морепродукт/i,
  bulgur:/гарнир.*(?:киноа|кунжут)|микс|куриц|курин|филе|соус|с булгур/i,
  lentils:/микс|смесь|киноа/i,
  potato:/батат|полуфаб|котлет|с гриб|с мяс|сварен|варен|с подлив/i,
  bread:/хлебц/i,
  beans:/бондюэль|bonduelle|green ray|грин рэй|с овощ|чили|паштет|закуска|лаваш|лапша|салат|борщ|натуральная|сахаром/i,
  cod:/наггет|котлет|готов|салат|фарш|с овощ|с прян|маринад/i,
  yogurt:/ягод|мюсли|киви|чернослив|малин|смородин|облепих|сахаром|финик|черешн|гранол/i,
  oil:/нерафинир/i,
  rice:/хлебц|чипс|соус|пудинг|каша|мука/i,
  buckwheat:/шарики|шоколад|каша|хлебц|мука|^суп|ассорти|со свинин|с куриц|с говядин/i,
  oats:/печен|печён|батончик|напиток|ассорти|с фрукт|с ягод/i,
};
export function matchesIngredient(name,k,category){
  if(!Object.hasOwn(ingredients,k) || typeof name!=='string') return false;
  const spec=ingredients[k];
  if(!name || !spec || !(vegetables[k]??spec.match).test(name) || spec.reject?.test(name) || extraReject[k]?.test(name)) return false;
  if(k==='milk' && !/^молоко(?:\s|$)/i.test(name)) return false;
  if(k==='oil' && !/^(?:масло.{0,85}подсолнеч|подсолнеч[а-яё]+\s+масло)/i.test(name)) return false;
  if(k==='cannedcorn' && !/^кукуруз/i.test(name)) return false;
  if(k==='beans' && /консерв|овощи и грибы|готовая еда/i.test(category??'')) return false;
  if(k==='beans' && /(?:36[05]|400)\s*(?:&nbsp;)?г(?:\s|$)/i.test(name) && !/сух|круп|бобов/i.test(category??'') &&
    !/сух|продовольствен|крупа/i.test(name)) return false;
  if(k==='chicken' && !/курин|куриц|цыпл|бройлер/i.test(name)) return false;
  return k!=='yogurt' || /натуральн|греческ|без сахара/i.test(name);
}
function catalogPrice(p,isWeight=p.weighted===true || p.isWeight===true){
  const prices=p.prices;
  const regular=prices?.isLoyaltyCardPrice===true;
  // Lenta exposes cost per kg and price for the default quantity, both in kopecks.
  if(prices) return isWeight?(regular?prices.costRegular:prices.cost):(regular?prices.priceRegular:prices.price);
  return Math.round(Number(p.priceType==='loyalty' || p.priceType==='card'?p.priceRegular:p.price)*100);
}
export function normalize(p,shop,k,source){
  const spec=ingredients[k], name=p.name?.trim();
  if(!matchesIngredient(name,k,p.category)) return null;
  const stock=null;
  const unit=spec.unit??'г';
  const pack=p.package??p.weight?.package;
  const isWeight=unit==='г' && (p.weighted===true || p.isWeight===true);
  const price=catalogPrice(p,isWeight);
  if(!Number.isSafeInteger(price) || price<=0) return null;
  if(!shop.provider && !isWeight && /весов|на развес/i.test(name) && !pack && !amount(name,unit)) return null;
  let size=isWeight?1000:amount(pack,unit)||amount(name,unit);
  if(unit==='шт' && !size) size=/\b(?:C|С)[012]\b/i.test(name)?amount(name,'шт'):0;
  const [min,max]=bounds[k]??[80,6000];
  if(size<min || size>max || !Number.isSafeInteger(Number(p.id))) return null;
  const url=p.url ?? (p.slug ? 'https://lenta.com/product/'+encodeURIComponent(p.slug)+'-'+p.id+'/' : null);
  const orderStep=p.orderStep??(!shop.provider?p.weight?.net:null);
  return {id:Number(p.id), name, price, stock, size, unit, isWeight, url, shop:shop.key, source,
    ...(p.priceCondition?{priceCondition:p.priceCondition}:{}),
    ...(shop.provider?{}:{storeId:shop.id}),
    ...(isWeight && Number.isSafeInteger(orderStep) && orderStep>0?{orderStep}:{}),
    ...(isWeight && Number.isSafeInteger(p.minOrderWeight) && p.minOrderWeight>0?{minOrderWeight:p.minOrderWeight}:{}),
    brand:typeof p.brand==='string'?p.brand:null, image:p.image??p.images?.[0]?.pathPreview??null};
}
async function lentaPage(shop,params){
  const qs=new URLSearchParams({retailBrand:'lo',stores:String(shop.id),channel:'lo',limit:'150',...params});
  const res=await fetch(API_URL+'?'+qs,{signal:timeout()});
  if(!res.ok) throw Error('Лента API '+res.status);
  const page=await res.json();
  if(!Array.isArray(page.items)) throw Error('Лента: отсутствует список товаров');
  return page;
}
async function apiSearch(shop,query){
  const page=await lentaPage(shop,{query,limit:'24'});
  return page.items.filter(item=>item.storeId===shop.id && item.count>0);
}
const lentaFoodRoots=/^(?:Готовая еда|Овощи, фрукты|Рыба, икра|Мясо и птица|Молочные продукты|Колбаса|Сыры|Заморозка|Макароны, крупы|Хлеб и выпечка|Кофе, чай|Масло, майонез|Напитки|Сладости|Консервация|Снеки|Здоровое питание|Детское питание)/i;
async function lentaCatalog(shop,mcp){
  const {items:roots,storeId}=await mcp('storefront_categories',{storeId:shop.id,channel:'lo'});
  if(storeId!==shop.id || !Array.isArray(roots)) throw Error('Лента: не подтверждена витрина магазина');
  const categoryNames=new Map();
  function addCategory(node){
    if(categoryNames.has(node.id)) return;
    categoryNames.set(node.id,node.name);
    for(const child of node.children??[]) addCategory(child);
  }
  for(const root of roots.filter(node=>lentaFoodRoots.test(node.name))) addCategory(root);
  const categories=[...categoryNames];
  const items=new Map();
  let next=0,failures=0;
  async function lane(){
    while(next<categories.length){
      const [categoryId,category]=categories[next++];
      try{
        let offset=0;
        for(;;){
          let page;
          try{page=await lentaPage(shop,{categoryId,offset});}
          catch{page=await lentaPage(shop,{categoryId,offset});}
          for(const p of page.items){
            if(p.storeId!==shop.id || p.count<=0 || !p.slug || p.isAdult) continue;
            items.set(p.id,{...p,category,url:'https://lenta.com/product/'+encodeURIComponent(p.slug)+'-'+p.id+'/'});
          }
          offset+=page.items.length;
          if(!page.items.length || offset>=page.total) break;
        }
      }catch{failures++;}
    }
  }
  await Promise.all(Array.from({length:5},lane));
  if(items.size<100) throw Error('Лента: не удалось загрузить каталог выбранного магазина');
  return {...officialSnapshot(shop,{items:[...items.values()],failures}),pricingVersion:2,catalogScope:'food'};
}
async function mcpSearch(mcp,shop,query){
  return (await mcp('storefront_products_search',{storeId:shop.id,query,page:1,channel:'lo'})).items??[];
}
const fixBase='https://api.fix-price.com/buyer/v1';
async function fixCatalog(shop){
  const headers={'Origin':'https://fix-price.com','Referer':'https://fix-price.com/','x-language':'ru','x-city':String(shop.id)};
  const auth=await fetch(fixBase+'/currency/current',{signal:timeout(),headers});
  const key=auth.headers.get('x-key');
  await auth.text();
  if(!auth.ok || !key || auth.headers.get('x-city')!==String(shop.id)) throw Error('Fix Price: город не подтверждён');
  const category='produkty-i-napitki',limit=28;
  const body=JSON.stringify({category,brand:[],badge:[],price:[],isDividedPrice:false});
  const readPage=async page=>{
    const res=await fetch(fixBase+'/product/in/'+category+'?'+new URLSearchParams({page,limit,sort:'sold'}),{
      method:'POST',signal:timeout(),headers:{...headers,'x-key':key,'Content-Type':'application/json'},body
    });
    if(!res.ok || res.headers.get('x-city')!==String(shop.id)) throw Error('Fix Price: каталог '+res.status);
    const products=await res.json(),total=Number(res.headers.get('x-count'));
    if(!Array.isArray(products) || !Number.isSafeInteger(total) || total<1) throw Error('Fix Price: неизвестный формат каталога');
    return {products,total};
  };
  const {products,total}=await readPage(1);
  if(!products.length) throw Error('Fix Price: пустой каталог');
  const items=[...products];
  let failures=0,next=2;
  const pages=Math.ceil(total/products.length);
  async function lane(){
    while(next<=pages){
      const page=next++;
      try{items.push(...(await readPage(page)).products);}
      catch{failures++;}
    }
  }
  await Promise.all([lane(),lane(),lane()]);
  return {failures,items:items.filter(p=>p.active && !p.forbidden && Number(p.inStock)>0).map(p=>({
    id:p.id,name:p.title,price:p.price,category:p.category?.title,
    url:'https://fix-price.com/catalog/'+p.url,image:p.images?.[0]?.src,brand:p.brand?.title
  }))};
}
const retailTerms={buckwheat:'гречка',rice:'рис',oats:'хлопья овсяные',pasta:'спагетти',milk:'молоко',lentils:'чечевица',couscous:'кускус',bulgur:'булгур',cottage:'творог',eggs:'яйцо куриное',oil:'масло подсолнечное',chicken:'филе куриное',apple:'яблоки',banana:'бананы',carrot:'морковь',potato:'картофель',cucumber:'огурцы',tomato:'томаты',pepper:'перец сладкий',onion:'лук репчатый',turkey:'филе индейки',bread:'хлеб ржаной',yogurt:'йогурт натуральный',broccoli:'брокколи',cannedcorn:'кукуруза консервированная'};
export function retailText(value){
  return (value??'').replaceAll('&amp;','&').replaceAll('&nbsp;',' ').replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&thinsp;',' ').trim();
}
function metroProducts(page,shop){
  const address=page.match(/<address class="header-common__address-button-text"[^>]*>([^<]+)</)?.[1]??'';
  if(!address.includes(shop.area) || !address.includes(shop.street)) throw Error('METRO: не подтверждён магазин');
  const parts=page.split(/data-sku="(\d+)"/);
  const products=[];
  for(let i=1;i<parts.length;i+=2){
    const card=parts[i+1], photo=card.match(/<a href="(\/products\/[^"]+)"[^>]*data-gtm="product-card-photo-link"[^>]*title="([^"]+)"/);
    const actual=card.match(/<span class="product-price nowrap product-unit-prices__actual [\s\S]{0,1500}?class="product-price__unit"[^>]*>\s*\/([^\s<]+)/);
    if(!photo || !actual || !['шт','кг'].includes(actual[1])) continue;
    const rubles=actual[0].match(/sum-rubles"[^>]*>([^<]+)</)?.[1]?.replace(/[^\d]/g,'');
    const penny=actual[0].match(/sum-penny"[^>]*>[.,]?(\d{1,2})</)?.[1]??'0';
    if(!rubles) continue;
    products.push({id:parts[i],name:retailText(photo[2]),url:'https://online.metro-cc.ru'+photo[1],weighted:actual[1]==='кг',
      price:Number(rubles)+Number(penny.padEnd(2,'0'))/100,image:retailText(card.match(/<img src="(https:[^"]+)"/)?.[1])});
  }
  return products;
}
function vkusProducts(page){
  if(!/regionCoords\s*=\s*\[55\.75\d*,\s*37\.62\d*\]/.test(page)) throw Error('ВкусВилл: не подтверждён город');
  return page.split(/<div class="ProductCard\s+js-product-v-tizer/).slice(1).flatMap(card=>{
    const id=card.match(/data-id="(\d+)"/)?.[1];
    const href=card.match(/href="(\/goods\/[^"]+)"/)?.[1];
    const photo=card.match(/<img class="ProductCard__imageImg"[^>]*>/)?.[0]??'';
    const title=retailText(photo.match(/alt="([^"]+)"/)?.[1]);
    const price=card.match(/js-datalayer-catalog-list-price hidden">([\d.,]+)</)?.[1];
    const unit=card.match(/<\/span>\s*\/(кг|шт)/)?.[1];
    if(!id || !href || !title || !price || !unit) return [];
    return [{id,name:title,url:'https://vkusvill.ru'+href,price:Number(price.replace(',','.')),weighted:unit==='кг',image:retailText(photo.match(/src="([^"]+)"/)?.[1])}];
  });
}
async function retailCatalog(shop){
  const isMetro=shop.provider==='metro';
  const entries=Object.entries(ingredients).map(([key,spec])=>[key,retailTerms[key]??spec.query]);
  const items=new Map();
  let next=0, failures=0;
  async function lane(){
    while(next<entries.length){
      const [key,query]=entries[next++];
      const url=isMetro?'https://online.metro-cc.ru/search?storeId='+shop.id+'&q='+encodeURIComponent(query):'https://vkusvill.ru/search/?type=products&q='+encodeURIComponent(query);
      try{
        const pages=new Set([url]);
        for(const link of pages){
          const res=await fetch(link,{headers:isMetro?{Cookie:'metroStoreId='+shop.id}:{},signal:AbortSignal.timeout(16000)});
          if(!res.ok) throw Error(String(res.status));
          const page=await res.text();
          const products=isMetro?metroProducts(page,shop):vkusProducts(page);
          for(const p of products) if(!items.has(p.id) || matchesIngredient(p.name,key)) items.set(p.id,{...p,category:ingredients[key].name});
          if(isMetro) for(const match of page.matchAll(/href="([^"]*?[?&](?:amp;)?page=\d+[^"]*)"/g)){
            const more=new URL(retailText(match[1]),url);
            if(more.origin==='https://online.metro-cc.ru' && more.pathname==='/search' &&
              more.searchParams.get('q')===query && more.searchParams.get('storeId')===String(shop.id)) pages.add(more.href);
          }
        }
      }catch{failures++;}
    }
  }
  await Promise.all([lane(),lane()]);
  return {...officialSnapshot(shop,{items:[...items.values()],failures}),catalogScope:'search'};
}
async function vkusMcpCatalog(shop){
  const client=await openMcp(VKUS_MCP_URL);
  const queries=[...new Set(Object.entries(ingredients).map(([key,spec])=>retailTerms[key]??spec.query))];
  const items=new Map(),queue=queries.map(q=>({q,page:1,category:0}));
  let next=0,failures=0;
  async function lane(){
    while(next<queue.length){
      const entry=queue[next++];
      const {q,page,category}=entry;
      try{
        const result=await client('vkusvill_products_search',{
          q,page,limit:10,vvonly:0,mode:'custom',fields:['id','name','price','unit','weight','url','images','category'],
          ...(category?{category_id:category}:{}),
        });
        if(!Array.isArray(result.items)) throw Error('ВкусВилл: неизвестный формат выдачи');
        for(const p of result.items){
          if(p.price?.currency!=='RUB' || !(p.price.current>0) || !['шт','кг'].includes(p.unit)) continue;
          const pack=Number.isFinite(p.weight?.value)?p.weight.value+' '+p.weight.unit:undefined;
          items.set(p.id,{id:p.id,name:retailText(p.name),price:p.price.current,weighted:p.unit==='кг',
            package:pack,category:p.category?.name,image:p.images?.[0]?.small,url:p.url});
        }
        const facet=result.facets?.categories?.[0]?.category_id;
        if(page===1 && facet && result.facets.categories.length===1 && !category){
          queue.push({q,page:1,category:facet});
        }else if(result.meta?.has_more && result.items.length){
          queue.push({q,page:page+1,category});
        }
      }catch{failures++;}
    }
  }
  await Promise.all([lane(),lane()]);
  return {...officialSnapshot(shop,{items:[...items.values()],failures}),catalogScope:'search',referenceRegion:true};
}

function officialSnapshot(shop,{items,failures=0}){
  const byIngredient={}, offers=new Map();
  for(const p of items){
    const id=Number(p.id);
    const price=catalogPrice(p);
    if(!Number.isSafeInteger(id) || id<1 || !Number.isSafeInteger(price) || price<1 || !p.name || !/^https:\/\//.test(p.url??'')) continue;
    if(offers.has(id)) continue;
    const image=p.image??p.images?.[0]?.pathPreview;
    const product={id,name:p.name,price,category:p.category??'Продукты',url:p.url,
      image:typeof image==='string' && image.startsWith('https://')?image:null,
      ...(p.validUntil?{validUntil:p.validUntil}:{}),...(p.priceCondition?{priceCondition:p.priceCondition}:{}),
      ...(shop.provider?{}:{storeId:shop.id}),shop:shop.key,source:'official',isWeight:p.weighted===true||p.isWeight===true};
    offers.set(id,product);
    for(const key of Object.keys(ingredients)){
      const item=normalize({...p,image:product.image},shop,key,'official');
      if(item){(byIngredient[key]??=[]).push({...item,category:p.category,validUntil:p.validUntil});break;}
    }
  }
  if(!offers.size) throw Error('Нет подтверждённых цен официального каталога');
  return {shop,byIngredient,offers:[...offers.values()],coverage:Object.keys(byIngredient).length,failures,checkedAt:Date.now()};
}

export async function lookupShop(shop,mcp){
  if(shop.provider==='fix') return officialSnapshot(shop,await fixCatalog(shop));
  if(shop.provider==='magnit') return officialSnapshot(shop,await magnitCatalog(shop));
  if(shop.provider==='five') return officialSnapshot(shop,await fiveCatalog(shop));
  if(shop.provider==='metro') return retailCatalog(shop);
  if(shop.provider==='vkus'){
    try{return await vkusMcpCatalog(shop);}catch{return retailCatalog(shop);}
  }
  if(mcp){
    try{return await lentaCatalog(shop,mcp);}catch(error){console.error(shop.key,error.message);}
  }
  let next=0, failures=0;
  const keys=Object.keys(ingredients),byIngredient={};
  async function lane(){
    for(let k; (k=keys[next++]);){
      const query=searchOverride[k]??ingredients[k].query;
      try {
        let products=[];
        try{
          products=(await apiSearch(shop,query)).map(p=>normalize(p,shop,k,'api')).filter(Boolean);
        }catch(error){
          if(!mcp) throw error;
          const items=await mcpSearch(mcp,shop,query);
          products=items.filter(p=>p.isWeight===false || p.weighted===false || !/весов|на развес/i.test(p.name))
            .map(p=>normalize(p,shop,k,'mcp')).filter(p=>p && !p.isWeight);
        }
        byIngredient[k]=products.sort((a,b)=>a.price/a.size-b.price/b.size);
      }catch{failures++;}
    }
  }
  await Promise.all([lane(),lane(),lane()]);
  const coverage=Object.values(byIngredient).filter(items=>items.length).length;
  if(coverage<7) throw Error('В каталоге мало товаров');
  return {shop,byIngredient,coverage,failures,checkedAt:Date.now(),pricingVersion:2};
}

export async function lookupProduct(shop,id,mcp){
  if(['metro','vkus'].includes(shop.provider)) return {};
  if(shop.provider==='fix'){
    const response=await fetch(fixBase+'/product/'+id,{signal:timeout(),headers:{'x-city':String(shop.id),'x-language':'ru'}});
    if(!response.ok) throw Error('Fix Price: карточка недоступна');
    const item=await response.json();
    const fields=Object.fromEntries([...(item.properties??[]),...(item.extraDescriptions??[])].map(p=>[p.alias,p.value]));
    const values=fields.nutritionalValueSeparated;
    const parseNumber=value=>typeof value==='number'?value:
      /^\d+(?:[.,]\d+)?$/.test(value?.trim?.()??'')?Number(value.trim().replace(',','.')):null;
    const nutrition=values?[values.energyValue,values.protein,values.fats,values.carbohydrates].map(parseNumber):null;
    return {
      brand:item.brand?.title??null,description:item.description??null,
      country:fields.prodCountry??null,composition:fields.composition??null,
      nutrition:nutrition?.every(x=>x!==null && Number.isFinite(x))?nutrition:null,
      nutritionText:typeof fields.nutritionalValue==='string'?fields.nutritionalValue:null,
      nutritionBasis:typeof values?.description==='string'?values.description:null,
    };
  }

  const client=mcp??await openMcp();
  const result=await client('storefront_product_details',{storeId:shop.id,id,channel:'lo'});
  const item=result.item??{};
  const detail={
    brand:item.brand??null,barcode:item.ean??null,
    composition:item.composition??item.ingredients??null,
    category:item.category??null,nutritionText:item.nutrition??null,
    rating:typeof item.rating==='number'?item.rating:null,ratingCount:item.ratingCount??null
  };
  return {...detail,nutrition:parseNutrition(detail.nutritionText)};
}
function parseNutrition(text){
  if(typeof text!=='string') return null;
  const number='(\\d+(?:[.,]\\d+)?)';
  const get=(regex)=>{const raw=text.match(regex)?.[1];return raw?Number(raw.replace(',','.')):null;};
  const values=[
    get(new RegExp(number+'\\s*ккал','i')),
    ...['белки?','жиры?','углеводы?'].map(k=>get(new RegExp(k+'\\s*[^\\d]{0,14}'+number,'i'))),
  ];
  return values.every(v=>v!==null)?values:null;
}
