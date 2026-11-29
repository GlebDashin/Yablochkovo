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
  const region=city==='moscow'?'mos':'spb';
  const area=city==='moscow'?'Москва':'Санкт-Петербург';
  for(const [key,title,slug] of [['five','Пятёрочка','pyaterochka'],['magnit','Магнит','magnit-magazin']]){
    list.push({key,title,area,provider:'leaflet',page:'https://'+region+'.proshoper.ru/actions/'+slug+'/'});
  }
}
export const MCP_URL='https://mcp.lenta.com/mcp';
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
export async function openMcp(){
  const res=await fetch(MCP_URL,{method:'POST',headers,signal:timeout(),body:JSON.stringify(jsonRpc('initialize',{
    protocolVersion:'2025-03-26', capabilities:{},clientInfo:{name:'yablochkovo',version:'2.0'}
  }))});
  const value=await parseRpc(res);
  if(!value.result?.protocolVersion) throw Error('Не удалось открыть MCP');
  const session=res.headers.get('mcp-session-id');
  const sessionHeaders={...headers,'MCP-Protocol-Version':value.result.protocolVersion};
  if(session) sessionHeaders['Mcp-Session-Id']=session;
  const ready=await fetch(MCP_URL,{method:'POST',headers:sessionHeaders,signal:timeout(),body:JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})});
  await ready.text();
  if(!ready.ok) throw Error('MCP initialization notification '+ready.status);
  return async (name,args)=>{
    const reply=await fetch(MCP_URL,{method:'POST',headers:sessionHeaders,signal:timeout(),body:JSON.stringify(jsonRpc('tools/call',{name,arguments:args},2))});
    const value=await parseRpc(reply);
    const result=value.result;
    if(!result || result.isError) throw Error('Ошибка инструмента '+name);
    const data=result.structuredContent ?? JSON.parse(result.content.find(x=>x.type==='text')?.text ?? '{}');
    if(data.ok===false || !data.data) throw Error('Каталог MCP недоступен');
    return data.data;
  };
}
function amount(text,unit){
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
  carrot:/палоч|свежевыж|сок|заморож/i,
  banana:/цука|десерт|печень|булоч|шоколад/i,
  turkey:/собственном соку|консерв|ж\/б/i,
  pasta:/каракатиц|с начинкой|с морепродукт/i,
  bulgur:/гарнир.*(?:киноа|кунжут)|микс/i,
  lentils:/микс|смесь|киноа/i,
  potato:/полуфаб|котлет|с гриб|с мяс|сварен|варен|с подлив/i,
  bread:/хлебц/i,
  beans:/бондюэль|bonduelle|green ray|грин рэй|с овощ|чили|паштет|закуска|лаваш|лапша|салат|борщ|натуральная|сахаром/i,
  cod:/наггет|котлет|готов|салат|фарш/i,
  yogurt:/ягод|мюсли|киви|чернослив|малин|смородин|облепих|сахаром|финик|черешн|гранол/i,
  oil:/нерафинир/i,
  rice:/хлебц|чипс|соус|пудинг|каша|мука/i,
  buckwheat:/шарики|шоколад|каша|хлебц|мука|со свинин|с куриц|с говядин/i,
  oats:/печен|печён|батончик|напиток|ассорти|с фрукт|с ягод/i,
};
export function matchesIngredient(name,k){
  if(!Object.hasOwn(ingredients,k) || typeof name!=='string') return false;
  const spec=ingredients[k];
  if(!name || !spec || !(vegetables[k]??spec.match).test(name) || spec.reject?.test(name) || extraReject[k]?.test(name)) return false;
  if(k==='chicken' && !/курин|куриц|цыпл|бройлер/i.test(name)) return false;
  return k!=='yogurt' || /натуральн|греческ|без сахара/i.test(name);
}
function normalize(p,shop,k,source){
  const spec=ingredients[k], name=p.name?.trim();
  if(!matchesIngredient(name,k)) return null;
  const prices=p.prices;
  const price=prices ? (prices.isLoyaltyCardPrice ? prices.priceRegular : prices.price)
    : Math.round(Number(p.priceType==='loyalty' || p.priceType==='card' ? p.priceRegular : p.price)*100);
  if(!Number.isInteger(price) || price<=0) return null;
  const stock=null;
  const unit=spec.unit??'г';
  const pack=p.package??p.weight?.package;
  const isWeight=unit==='г' && (p.weighted===true || (!pack && !shop.provider && /весов|на развес/i.test(name)));
  let size=isWeight?1000:amount(pack,unit)||amount(name,unit);
  if(unit==='шт' && !size) size=/\b(?:C|С)[012]\b/i.test(name)?amount(name,'шт'):0;
  const [min,max]=bounds[k]??[80,6000];
  if(size<min || size>max || !Number.isSafeInteger(Number(p.id))) return null;
  const url=p.url ?? (p.slug ? 'https://lenta.com/product/'+encodeURIComponent(p.slug)+'-'+p.id+'/' : null);
  return {id:Number(p.id), name, price, stock, size, unit, isWeight, url, shop:shop.key, source,
    brand:typeof p.brand==='string'?p.brand:null, image:p.image??p.images?.[0]?.pathPreview??null};
}
async function apiSearch(shop,query){
  const qs=new URLSearchParams({retailBrand:'lo',stores:String(shop.id),channel:'lo',query,limit:'24'});
  const res=await fetch(API_URL+'?'+qs,{signal:timeout()});
  if(!res.ok) throw Error('Лента API '+res.status);
  return (await res.json()).items??[];
}
async function mcpSearch(mcp,shop,query){
  return (await mcp('storefront_products_search',{storeId:shop.id,query,page:1,channel:'lo'})).items??[];
}
const fixBase='https://api.fix-price.com/buyer/v1';
const fixKeys=['oats','milk','rice','buckwheat','pasta','oil','lentils','beans','bulgur','couscous','tuna','cannedcorn'];
async function fixSearchClient(shop){
  const fixHeaders={'Origin':'https://fix-price.com','Referer':'https://fix-price.com/','x-language':'ru','x-city':String(shop.id)};
  const res=await fetch(fixBase+'/currency/current',{signal:timeout(),headers:fixHeaders});
  const key=res.headers.get('x-key');
  await res.text();
  if(!res.ok || !key) throw Error('Fix Price: каталог недоступен');
  return async query=>{
    const result=await fetch(fixBase+'/product/search?autocomplete=0&page=1&limit=20&sort=sold',{
      method:'POST',signal:timeout(),headers:{...fixHeaders,'x-key':key,'Content-Type':'application/json'},
      body:JSON.stringify({searchText:query})
    });
    if(!result.ok) throw Error('Fix Price API '+result.status);
    const items=(await result.json()).products??[];
    return items.filter(p=>p.active && !p.adult && /^(produkty-i-napitki|spets-tsena-po-karte)\//.test(p.url??'')).map(p=>({
      id:p.id,name:p.title,price:Number(p.price),stock:p.inStock,
      url:'https://fix-price.com/catalog/'+p.url,image:p.image?.src,brand:p.brand?.title ?? p.brand?.name
    }));
  };
}
const fixQueries={buckwheat:'гречка',rice:'рис',oats:'овсяные хлопья',pasta:'макароны',oil:'масло подсолнечное',cannedcorn:'кукуруза сладкая',beans:'фасоль',tuna:'тунец'};
const retailTerms={buckwheat:'гречка',rice:'рис',oats:'хлопья овсяные',pasta:'спагетти',milk:'молоко',lentils:'чечевица',couscous:'кускус',bulgur:'булгур',cottage:'творог',eggs:'яйцо куриное',oil:'масло подсолнечное',chicken:'филе куриное',apple:'яблоки',banana:'бананы',carrot:'морковь',potato:'картофель',cucumber:'огурцы',tomato:'томаты',pepper:'перец сладкий',onion:'лук репчатый',turkey:'филе индейки',bread:'хлеб ржаной',yogurt:'йогурт натуральный',broccoli:'брокколи',cannedcorn:'кукуруза консервированная'};
function retailText(value){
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
  const entries=Object.entries(retailTerms), byIngredient={};
  let next=0, failures=0;
  async function lane(){
    while(next<entries.length){
      const [key,query]=entries[next++];
      const url=isMetro?'https://online.metro-cc.ru/search?storeId='+shop.id+'&q='+encodeURIComponent(query):'https://vkusvill.ru/search/?type=products&q='+encodeURIComponent(query);
      try{
        const res=await fetch(url,{headers:isMetro?{Cookie:'metroStoreId='+shop.id}:{},signal:AbortSignal.timeout(18000)});
        if(!res.ok) throw Error(String(res.status));
        const page=await res.text();
        const products=isMetro?metroProducts(page,shop):vkusProducts(page);
        byIngredient[key]=products.map(p=>normalize(p,shop,key,'store-catalog')).filter(Boolean).sort((a,b)=>a.price/a.size-b.price/b.size);
      }catch{failures++;}
    }
  }
  await Promise.all([lane(),lane(),lane(),lane()]);
  const coverage=Object.values(byIngredient).filter(a=>a.length).length;
  if(coverage<2) throw Error('Не удалось подтвердить цены магазина');
  return {shop,byIngredient,coverage,failures,checkedAt:Date.now()};
}

const leafletFoods=new Set(['frukty-ovoshi-zelen','moloko-syr-yajca','myaso-ryba-kolbasy','zamorozhennye-produkty','konservaciya','makarony-krupy-muka','masla-sousy-specii','sladosti-vypechka-hleb','chaj-kofe-kakao','voda-soki-napitki','orehi-sneki']);
function leafletPeriod(page){
  const dates=page.match(/<h2 class="catalog_dates[^"]*">\s*с (\d+)\s*(?:([а-я]+)\s+)?по (\d+) ([а-я]+) (\d{4})/i);
  if(!dates) throw Error('Не указан период каталога');
  const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
  const end=months.indexOf(dates[4]), start=months.indexOf(dates[2]??dates[4]);
  if(start<0 || end<0) throw Error('Неизвестный период');
  const from=Date.UTC(+dates[5]-(start>end?1:0),start,+dates[1],-3);
  const until=Date.UTC(+dates[5],end,+dates[3]+1,-3);
  if(Date.now()<from || Date.now()>=until) throw Error('Нет действующего каталога');
  return until;
}
export function parseLeaflet(page,shop){
  const title=page.match(/<title[^>]*>([^<]*)</i)?.[1]??'';
  if(!title.endsWith(shop.area) || !title.includes(shop.key==='magnit'?'Магнит':'Пятерочка')) throw Error('Каталог другого города или сети');
  const validUntil=leafletPeriod(page), offers=[], byIngredient={};
  for(const section of page.matchAll(/<section[^>]+id="([^"]+)" data-section[^>]*>([\s\S]*?)<\/section>/g)){
    if(!leafletFoods.has(section[1])) continue;
    const category=retailText(section[2].match(/<span class="font-bold[^"]*">([^<]+)/)?.[1]);
    for(const article of section[2].matchAll(/<article\s+id="id_product_(\d+)"[^>]*>([\s\S]*?)<\/article>/g)){
      const body=article[2],id=Number(article[1]);
      const name=retailText(body.match(/<div class="product__name">\s*([^<]+)/)?.[1]).replace(/\s+/g,' ');
      const cost=body.match(/product__price-new">\s*([\d\s]+)<span class="text-50% align-super">(\d{2})</);
      if(!name || !cost) continue;
      const price=Number(cost[1].replace(/\s/g,''))*100+Number(cost[2]);
      if(!Number.isSafeInteger(price)||price<=0) continue;
      const url=shop.page+'#id_product_'+id;
      const image=body.match(/<img class="product__image" src="(https:\/\/media\.proshoper\.ru\/[^"]+)"/)?.[1]??null;
      const item={id,name,price,category,url,image,shop:shop.key,source:'leaflet',validUntil};
      offers.push(item);
      const packName=name.replace(/\s*\([^)]*₽[^)]*\)/g,'');
      for(const key of Object.keys(ingredients)){
        if(!matchesIngredient(packName,key)) continue;
        if(['beans','lentils'].includes(key) && section[1]!=='makarony-krupy-muka') continue;
        const matched=normalize({id,name:packName,url,image,price:price/100,weighted:/на развес|весовой|за\s*1\s*кг/i.test(packName)},shop,key,'leaflet');
        if(matched){(byIngredient[key]??=[]).push({...matched,name,validUntil});break;}
      }
    }
  }
  if(offers.length<5) throw Error('Нет подтверждённых цен');
  return {shop,offers,byIngredient,coverage:Object.keys(byIngredient).length,failures:0,checkedAt:Date.now(),validUntil};
}
async function leafletCatalog(shop){
  const response=await fetch(shop.page,{signal:AbortSignal.timeout(20000)});
  if(!response.ok) throw Error('Источник каталога: '+response.status);
  return parseLeaflet(await response.text(),shop);
}

export async function lookupShop(shop,mcp){
  if(shop.provider==='leaflet') return leafletCatalog(shop);
  if(['metro','vkus'].includes(shop.provider)) return retailCatalog(shop);
  const isFix=shop.provider==='fix';
  const fix=isFix?await fixSearchClient(shop):null;
  const keys=isFix?fixKeys:Object.keys(ingredients);
  let next=0, failures=0;
  const byIngredient={};
  async function lane(){
    for(let k; (k=keys[next++]);){
      const query=searchOverride[k]??ingredients[k].query;
      try {
        let products=[];
        if(fix) products=(await fix(fixQueries[k]??query)).map(p=>normalize(p,shop,k,'fix-api')).filter(Boolean);
        else if(mcp){
          try {products=(await mcpSearch(mcp,shop,query)).map(p=>normalize(p,shop,k,'mcp')).filter(Boolean);} catch {}
        }
        if(!fix && products.length<2 && (!mcp || !products.length)){
          try{
            const api=(await apiSearch(shop,query)).map(p=>normalize(p,shop,k,'api')).filter(Boolean);
            const ids=new Set(products.map(p=>p.id));
            products.push(...api.filter(p=>!ids.has(p.id)));
          }catch(e){if(!products.length) throw e;}
        }
        byIngredient[k]=products.sort((a,b)=>a.price/a.size-b.price/b.size);
      }catch{failures++;}
    }
  }
  await Promise.all(Array.from({length:3},lane));
  const coverage=Object.values(byIngredient).filter(items=>items.length).length;
  if(coverage<(isFix?2:7)) throw Error('В каталоге мало товаров');
  return {shop,byIngredient,coverage,failures,checkedAt:Date.now()};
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
