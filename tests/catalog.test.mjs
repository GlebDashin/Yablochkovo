import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupShop,shops,matchesIngredient,normalize} from '../catalog.mjs';
import {api,menuCart} from '../server.mjs';
import {basketForStore,buildPlans,replacementOptions} from '../planner.mjs';
import {batchSchedule} from '../batch.mjs';
import {dishStyle,dishStyles} from '../recipes.mjs';
import {buildStorePlans,storeSettings} from '../shopping.mjs';

test('Фасовка в КГ и Л распознаётся без зависимости от регистра',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(String(url).endsWith('/currency/current')) return new Response('',{headers:{'x-key':'test','x-city':'3'}});
    return Response.json([
      {id:1,title:'Рис длиннозерный 1 КГ',price:100,inStock:1,active:true,url:'produkty-i-napitki/rice'},
      {id:2,title:'Молоко питьевое 1 Л',price:90,inStock:1,active:true,url:'produkty-i-napitki/milk'},
    ],{headers:{'x-city':'3','x-count':'2'}});
  });
  const result=await lookupShop(shops.moscow.find(s=>s.key==='fix'));
  assert.equal(result.byIngredient.rice[0].size,1000);
  assert.equal(result.byIngredient.milk[0].size,1000);
});

test('Неизвестные ингредиенты не вызывают исключение',()=>{
  assert.equal(matchesIngredient('Рис','toString'),false);
  assert.equal(matchesIngredient('Рис','__proto__'),false);
});

test('База и карточка товара исключают просроченные предложения',async()=>{
  const now=Date.now(),shop=shops.moscow.find(s=>s.key==='five');
  const offer=(id,extra)=>({id,name:'Тестовый продукт',price:10000,shop:shop.key,...extra});
  const snapshot={shop,checkedAt:now,validUntil:now+86400000,byIngredient:{},offers:[
    offer(900001,{validUntil:now-1}),
    offer(900002,{checkedAt:now-4*86400000}),
    offer(900003,{validUntil:now+86400000}),
  ]};
  const DB={prepare(){return {bind(key){return {first(){return key==='catalog-v3:moscow:five'?{checked_at:now,payload:JSON.stringify(snapshot)}:null;}};}};}};
  const response=await api(new Request('http://localhost/api/base'),{DB});
  const data=await response.json();
  assert.deepEqual(data.products.filter(p=>p.shop==='five').map(p=>p.id),[900003]);
  assert.equal(data.sources.find(s=>s.key==='five').status,'live');
  const expired=await api(new Request('http://localhost/api/product?shop=five&id=900001'),{DB});
  assert.equal(expired.status,404);
});

test('Весовая цена Ленты берётся за килограмм, включая цену без карты',()=>{
  const shop=shops.moscow[0];
  const product={id:118887,name:'Картофель белый мытый, весовой',isWeight:true,weight:{net:500,package:''},
    prices:{price:2250,cost:4500,priceRegular:3000,costRegular:6000,isLoyaltyCardPrice:true}};
  const parsed=normalize(product,shop,'potato','api');
  assert.equal(parsed.price,6000);
  assert.equal(parsed.size,1000);
  assert.equal(parsed.orderStep,500);
  assert.equal(parsed.storeId,shop.id);
});

test('Справочный снимок Пятёрочки используется в базе, меню и сравнении корзин',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-11-30T12:00:00+03:00'));
  const request=path=>new Request('http://localhost'+path);
  const base=await (await api(request('/api/base?city=petersburg'))).json();
  const products=base.products.filter(p=>p.shop==='five');
  assert(products.length>500);
  assert(products.every(p=>p.referenceOn && new URL(p.url).hostname==='5ka.ru'));
  const {catalog,sources}=await (await api(request('/api/catalog?city=petersburg'))).json();
  const store=catalog.find(c=>c.shop.key==='five');
  const source=sources.find(s=>s.key==='five');
  assert.equal(source.status,'reference');
  assert.equal(source.checkedAt,null);
  const potato=store.byIngredient.potato.find(p=>p.id===769);
  assert.equal(potato.price,5999);
  assert.equal(potato.size,1000);
  assert.equal(potato.referenceOn,source.referenceOn);
  for(const batchMode of [false,true]) for(const mealsPerDay of [3,4,5]){
    const {plans}=buildPlans({catalog,selected:['five'],days:3,people:2,budget:3500,excluded:[],seed:1,mealsPerDay,batchMode});
    const plan=plans.budget;
    assert.equal(plan.meals.length,3*mealsPerDay);
    assert(plan.items.every(p=>p.shop==='five' && p.referenceOn===source.referenceOn));
    const comparison=basketForStore(plan,store);
    assert.deepEqual(comparison.missing,[]);
    assert.equal(comparison.cost,plan.cost);
  }
  const product=await (await api(request('/api/product?city=petersburg&shop=five&id='+products[0].id))).json();
  assert.equal(product.priceStatus,'reference');
});

test('Для Пятёрочки каждый стиль даёт 35 разных блюд, включая заготовки и замены',async()=>{
  const {catalog,sources}=await (await api(new Request('http://localhost/api/catalog?city=moscow'))).json();
  for(const batchMode of [false,true]) for(const style of Object.keys(dishStyles)){
    const settings={catalog,sources,selected:['five'],days:7,people:1,budget:7000,
      excluded:[],seed:1,mealsPerDay:5,maxOccurrences:1,batchMode,dishStyle:style,mode:'budget'};
    const plan=buildStorePlans(settings,['budget']).plans.budget;
    assert.ok(plan,style+' batch='+batchMode);
    assert.equal(plan.meals.length,35);
    assert.equal(new Set(plan.meals.map(meal=>meal.name.toLowerCase())).size,35);
    assert.ok(plan.meals.every(meal=>dishStyle(meal)===style));
    if(batchMode) assert.equal(batchSchedule(plan.meals,1,5).length,35);
    const scoped=storeSettings(settings,plan);
    const replacements=replacementOptions(plan,0,scoped);
    assert.ok(replacements.length,style+' batch='+batchMode);
    assert.ok(replacements.every(next=>next.meals.every(meal=>dishStyle(meal)===style)));
  }
});

test('Товар из одной базы переносится в корзины магазинов в их единицах',async()=>{
  const now=Date.now();
  const make=(key,id)=>({shop:shops.moscow.find(s=>s.key===key),checkedAt:now,pricingVersion:2,byIngredient:{
    apple:[{id,name:'Яблоки весовые',shop:key,storeId:key==='market'?1453:undefined,isWeight:true,price:13000,size:1000,unit:'г'}],
  }});
  const mockDB={prepare(){return {bind(key){return {first(){const s=key.endsWith(':market')?make('market',123):key.endsWith(':vkus')?make('vkus',124):null;
    return s?{checked_at:now,payload:JSON.stringify(s)}:null;}};}};}};
  const makeLenta=async()=>async(name,args)=>{
    if(name==='storefront_resolve_store') return {addressUsed:args.address,hubs:[{aliasId:1453,format:'super',address:'Магазин'}]};
    if(name==='storefront_product_details'){
      assert.equal(args.storeId,1453);
      return {storeId:1453,channel:'lo',item:{id:123,stock:4,price:25,isWeight:true,weightGrams:250,saleLimit:{min:2,step:2,max:20}}};
    }
    assert.deepEqual(args.items,[{id:123,quantity:4}]);
    return {link:'https://lenta.com/basket/?share_id=test'};
  };
  const makeVkus=async()=>async(name,args)=>{
    if(name==='vkusvill_product_details') return {id:124,unit:'кг',available_quantity:.7,price:{current:100,currency:'RUB'}};
    assert.equal(name,'vkusvill_cart_link_create');
    assert.deepEqual(args.products,[{id:124,q:.7}]);
    return {link:'https://vkusvill.ru/mobile?basket&share=42'};
  };
  for(const [shop,item,options,match,total] of [
    ['lenta',{id:123,storeId:1453},{connect:makeLenta},/share_id=test/,10000],
    ['vkus',{id:124},{connect:makeVkus,accessToken:'test-token'},/share=42/,7000],
  ]){
    const input={city:'moscow',address:'Тестовая, 1',items:[{...item,quantity:300},{...item,quantity:400}],action:'check'};
    const review=await menuCart({DB:mockDB},shop,input,options);
    assert.equal(review.rows.length,1);assert.equal(review.total,total);
    assert.match((await menuCart({DB:mockDB},shop,{...input,action:'create',revision:review.revision},options)).url,match);
  }
});

test('Расширенный каталог отличает сырьё от сладостей, консервов и готовых блюд',()=>{
  assert(!matchesIngredient('Халва 365 дней подсолнечная 250г','oil'));
  assert(matchesIngredient('Масло 365 дней подсолнечное 800мл','oil'));
  assert(!matchesIngredient('Суп Yelli Греческий с орзо и пряными травами 250г','buckwheat'));
  assert(!matchesIngredient('Фасоль Магнит белая 400г','beans','Консервы'));
  assert(matchesIngredient('Фасоль красная, 400г','beans','Бобовые'));
  assert(!matchesIngredient('Котлета куриная с макаронами и брокколи 220г','broccoli'));
  assert(!matchesIngredient('Наггетсы куриные с филе индейки 300г','turkey'));
});
