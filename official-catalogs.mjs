const foodCategories=/овощ|фрукт|молоч|яйц|сыр|хлеб|бакале|мяс|птиц|рыб|морепродукт|замороз|консерв|напит|сладост|чай|кофе|снек|готовая еда|сахар|круп|макарон|растительн/i;

function htmlText(value){
  return value.replace(/<[^>]+>/g,' ').replace(/&(?:nbsp|thinsp);|&#(?:160|8239);/g,' ')
    .replaceAll('&quot;','"').replaceAll('&amp;','&').replace(/\s+/g,' ').trim();
}
async function officialPage(url,origin){
  const response=await fetch(url,{signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw Error('Официальный каталог: HTTP '+response.status);
  if(new URL(response.url || url).origin!==origin) throw Error('Каталог перенаправил на другой сайт');
  return response.text();
}
function links(page,base){
  return [...page.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].flatMap(match=>{
    try{
      const href=new URL(match[1].replaceAll('&amp;','&'),base);
      return href.origin===base.origin?[{href,body:match[2]}]:[];
    }catch{return [];}
  });
}
function jsonScripts(html){
  return [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].flatMap(([,raw])=>{
    try{return [JSON.parse(raw)];}catch{return [];}
  });
}
export function parseFivePage(html,url,category){
  const items=[];
  for(const {href,body} of links(html,url)){
    const id=href.pathname.match(/^\/product\/[^/]+--(\d+)\/?$/)?.[1];
    if(!id) continue;
    const label=htmlText(body);
    const price=[...label.matchAll(/(?:^|\s)Цена\s+(\d[\d ]*?)(?:[,. ](\d\d))?\s*₽/gi)].at(-1);
    const name=body.match(/<img\b[^>]*\balt="([^"]+)"/i)?.[1] ??
      body.match(/<[^>]*\b(?:itemprop="name"|class="[^"]*(?:product[^"]*name|product[^"]*title)[^"]*")[^>]*>([^<]+)/i)?.[1];
    if(!name || !price) continue;
    const pack=label.match(/(\d+(?:[.,]\d+)?\s*(?:кг|г|мл|л|шт))\s+(?:Старая цена|Цена)\s/i)?.[1];
    const image=body.match(/<img\b[^>]*\bsrc="(https:\/\/[^"]+)"/i)?.[1];
    items.push({id,name:htmlText(name),price:Number(price[1].replaceAll(' ',''))+Number(price[2]??0)/100,
      weighted:/Цена за 1\s*кг/i.test(label),package:pack,category,url:href.href,image});
  }
  for(const root of jsonScripts(html)){
    const pending=[root];
    while(pending.length){
      const value=pending.pop();
      if(!value || typeof value!=='object') continue;
      if(value['@type']!=='Product'){
        pending.push(...Object.values(value));continue;
      }
      const offer=Array.isArray(value.offers)?value.offers.find(x=>x['@type']==='Offer'):value.offers;
      const rawUrl=value.url??offer?.url;
      if(typeof rawUrl!=='string' || !offer?.price || offer.priceCurrency!=='RUB' || /OutOfStock/.test(offer.availability??'')) continue;
      let href;
      try{href=new URL(rawUrl,url);}catch{continue;}
      const id=href.pathname.match(/^\/product\/[^/]+--(\d+)\/?$/)?.[1];
      const weighted=/^(?:KGM|kg|кг)$/i.test(offer.priceSpecification?.unitCode??offer.priceSpecification?.unitText??'');
      if(id && href.origin===url.origin && typeof value.name==='string' && (!/весов/i.test(value.name) || weighted)){
        items.push({id,name:value.name,price:offer.price,weighted,category,url:href.href,
          image:Array.isArray(value.image)?value.image[0]:value.image});
      }
    }
  }
  return items;
}

export async function fiveCatalog(shop){
  const root=new URL(shop.page),first=await officialPage(root,root.origin);
  // An anonymous delivery page can show prices for a different service area.
  const deliveryArea=new RegExp('(?:выбранный адрес доставки|адрес доставки:|доставляем по адресу)[^<]{0,80}'+shop.area,'i');
  if(!deliveryArea.test(htmlText(first))) throw Error('Пятёрочка: сайт не подтвердил адрес доставки для города');
  const queue=links(first,root).filter(({href,body})=>/^\/catalog\/[^/]+--\d+C\d+\/?$/.test(href.pathname) && foodCategories.test(htmlText(body)));
  const visited=new Set([root.href]),items=[];
  let failures=0;
  while(queue.length){
    const {href,body}=queue.shift();
    if(visited.has(href.href)) continue;
    visited.add(href.href);
    try{
      const page=await officialPage(href,root.origin);
      if(!deliveryArea.test(htmlText(page))) throw Error('Адрес изменился');
      const title=htmlText(page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??body);
      items.push(...parseFivePage(page,href,title));
      for(const link of links(page,href)) if(link.href.pathname===href.pathname && link.href.searchParams.has('page')) queue.push(link);
    }catch{failures++;}
  }
  return {items,failures};
}

const magnitOrigin='https://magnit.ru';
const magnitHeaders={'Accept':'application/json','Content-Type':'application/json','X-Client-Name':'magnit','X-Device-Platform':'Web'};
async function magnitRequest(path,body){
  const response=await fetch(magnitOrigin+'/webgate'+path,{
    method:body?'POST':'GET',headers:magnitHeaders,body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(12000),
  });
  if(!response.ok) throw Error('Магнит: HTTP '+response.status);
  return response.json();
}
export async function magnitCatalog(shop){
  const storeCode=String(shop.id),storeType=shop.storeType,catalogType='1';
  const query=new URLSearchParams({storetype:storeType,catalogtype:catalogType});
  const tree=await magnitRequest('/v3/categories/store/'+storeCode+'?'+query);
  const sections=tree.items?.filter(category=>foodCategories.test(category.name));
  if(!sections?.length) throw Error('Магнит: витрина выбранного магазина недоступна');
  const items=[];
  let next=0,failures=0;
  async function lane(){
    while(next<sections.length){
      const section=sections[next++];
      let offset=0;
      try{
        for(;;){
          const page=await magnitRequest('/v2/goods/search',{
            storeCode,storeType,catalogType,categories:[section.id],includeAdultGoods:false,
            pagination:{limit:30,offset},sort:{type:'popularity',order:'desc'},
          });
          if(!Array.isArray(page.items)) throw Error('Неизвестный формат списка товаров');
          for(const p of page.items){
            if(p.storeCode!==storeCode || p.catalogType!==catalogType || p.quantity<=0 || p.isForAdults || !p.seoCode) continue;
            const weighted=p.weighted?.isWeighted===true;
            const card=p.badges?.some(b=>/^по карте$/i.test(b.text?.trim()??''))??false;
            const price=weighted && /^1\s*кг$/i.test(p.weighted.unitLabel)
              ?p.weighted.unitPrice:weighted?null:p.price;
            const validUntil=p.promotion?.isPromotion?Date.parse(p.promotion.endDate):null;
            items.push({
              id:p.id,name:p.name,price:price/100,weighted,priceCondition:card?'По карте «Магнит Плюс»':undefined,
              package:p.weighted?.shelfLabel,orderStep:weighted?p.weighted.step:null,
              minOrderWeight:weighted?p.weighted.step*(p.weighted.minStep||1):null,
              validUntil:Number.isFinite(validUntil) && validUntil>0?validUntil:undefined,
              category:section.name,url:magnitOrigin+'/product/'+p.id+'-'+p.seoCode+'?'+new URLSearchParams({
                shopCode:storeCode,shopType:storeType,catalogType,
              }),
              image:p.gallery?.find(image=>image.type==='IMAGE')?.url,
            });
          }
          if(!page.pagination?.hasMore) break;
          const nextOffset=page.pagination.nextOffset;
          if(!Number.isSafeInteger(nextOffset) || nextOffset<=offset) throw Error('Магнит повторил страницу');
          offset=nextOffset;
        }
      }catch{failures++;}
    }
  }
  await Promise.all([lane(),lane(),lane()]);
  return {items,failures};
}
