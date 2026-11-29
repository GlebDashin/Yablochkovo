import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupShop,shops,matchesIngredient} from '../catalog.mjs';
import {api} from '../server.mjs';

test('Фасовка в КГ и Л распознаётся без зависимости от регистра',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(String(url).endsWith('/currency/current')) return new Response('',{headers:{'x-key':'test'}});
    return Response.json({products:[
      {id:1,title:'Рис длиннозерный 1 КГ',price:100,active:true,url:'produkty-i-napitki/rice'},
      {id:2,title:'Молоко питьевое 1 Л',price:90,active:true,url:'produkty-i-napitki/milk'},
    ]});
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
  const expired=await api(new Request('http://localhost/api/product?shop=five&id=900001'),{DB});
  assert.equal(expired.status,404);
});
