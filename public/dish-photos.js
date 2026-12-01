const batchPhotos=[
  'batch-banana-oats','batch-apple-oats','batch-apple-rice','batch-frittata',
  'batch-lentil-toast','batch-chicken-rice','batch-chicken-buckwheat','batch-lentil-soup',
  'batch-turkey-bulgur','batch-pasta-lentils','batch-chicken-potatoes','batch-buckwheat-lentils',
  'batch-lentil-bulgur','batch-fish-potatoes','batch-banana-bites','batch-fruit-yogurt',
];
const recipePhotos=[
  'batch-banana-cottage','batch-cheese-bread','egg-mushroom','shakshuka',
  'cottage-toast','cottage-pancake','mushroom-soup','cold-beet',
  'chicken-noodles','rice-ball','zucchini-boats','red-bean-stew',
  'fishcakes','pasta-bake','potato','cod-bulgur',
];
const sharedPhotos={oats:'batch-banana-oats','apple-oats':'batch-apple-oats',
  'snack-yogurt':'batch-fruit-yogurt','snack-cottage':'batch-banana-cottage',
  'snack-toast':'batch-cheese-bread','lentil-spread':'batch-lentil-toast'};
const atlasKeys=[
  'rice','buckwheat','pasta','bulgur','couscous','oats',
  'lentils','beans','chicken','turkey','cod','tuna',
  'eggs','cottage','yogurt','cheese','potato','carrot',
  'tomato','onion','zucchini','broccoli','mushroom','pepper',
  'cucumber','apple','banana','berries','cannedcorn','bread',
];
const solidColors={beet:'#892741',cabbage:'#a4bd68',orange:'#eb932d',sourcream:'#f4eee0',milk:'#ede0bf'};
const staples=new Set(['rice','buckwheat','pasta','bulgur','couscous','oats','lentils','beans','potato','bread']);
let cutouts;

const proteins=['chicken','turkey','cod','lentils'];
const fruits=['apple','banana','berries','orange'];
const saladVegetables=['cucumber','tomato','pepper'];
const pantryPhotos=new Map([['milk-rice',7],['snack-apple',11],['snack-banana',15]]);
const servingPhotos=new Map([
  ['skillet',['grains',0,proteins]],['soup',['grains',1,proteins]],
  ['crust',['grains',2,proteins]],['layers',['grains',3,fruits]],
  ['omelet',['breakfast-pasta',0,['carrot','pepper','broccoli','mushroom']]],
  ['tomatopasta',['breakfast-pasta',1,['chicken','turkey','lentils','tuna']]],
  ['openface',['breakfast-pasta',2,['eggs','tuna','cottage','cheese']]],
  ['bakedoats',['breakfast-pasta',3,fruits]],
]);

function atlasPhoto(atlas,tile){
  const x=(tile%4)*100/3,y=Math.floor(tile/4)*100/3;
  return `<span class="dish-visual dish-atlas dish-atlas-${atlas}" aria-hidden="true" style="background-position:${x}% ${y}%"></span>`;
}
export function dishVisual(meal,index){
  const id=sharedPhotos[meal.id]??meal.id;
  for(const [atlas,ids] of [['batch',batchPhotos],['recipe',recipePhotos]]){
    const tile=ids.indexOf(id);
    if(tile!==-1) return atlasPhoto(atlas,tile);
  }
  if(pantryPhotos.has(id)) return atlasPhoto('salads',pantryPhotos.get(id));
  // Saved menus from earlier versions encode the cooking technique in the recipe ID.
  const family=meal.family??(meal.id.startsWith('chef-')?meal.id.split('-')[1]:null);
  let photo=servingPhotos.get(family);
  if(family==='salad'){
    const row=['tuna','cheese','eggs'].findIndex(key=>Object.hasOwn(meal.items,key));
    if(row!==-1) photo=['salads',row,saladVegetables];
  }
  if(family==='cakes'){
    // The first ingredient in the recipe ID is the grated base of the fritter.
    const column=['potato','zucchini','carrot'].indexOf(meal.id.split('-')[3]);
    if(column!==-1) return atlasPhoto('salads',12+column);
  }
  if(family==='omelet' && Object.hasOwn(meal.items,'zucchini')) return atlasPhoto('salads',3);
  if(photo){
    const [atlas,row,ingredients]=photo;
    const column=ingredients.findIndex(key=>Object.hasOwn(meal.items,key));
    if(column!==-1) return atlasPhoto(atlas,row*4+column);
  }
  return `<canvas width="250" height="250" class="dish-visual dish-composed" data-dish-index="${index}" role="img" aria-label="Иллюстрация блюда из его ингредиентов"></canvas>`;
}

async function loadTiles(){
  const image=new Image();
  image.src='/meal-ingredients.jpg';
  await image.decode();
  const size=124,source=image.naturalWidth/6;
  return new Map(atlasKeys.map((key,i)=>{
    const tile=document.createElement('canvas');
    tile.width=tile.height=size;
    const ctx=tile.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,i%6*source,Math.floor(i/6)*source,source,source,0,0,size,size);
    const frame=ctx.getImageData(0,0,size,size),pixels=frame.data;
    // Remove the white background connected to the edges, leaving enclosed highlights intact.
    const seen=new Uint8Array(size*size),queue=new Int32Array(size*size);
    let write=0;
    function add(x,y){
      if(x<0||y<0||x>=size||y>=size) return;
      const index=y*size+x;
      if(seen[index]) return;
      seen[index]=1;
      const offset=index*4;
      const r=pixels[offset],g=pixels[offset+1],b=pixels[offset+2];
      if(Math.min(r,g,b)<227 || Math.max(r,g,b)-Math.min(r,g,b)>17) return;
      pixels[offset+3]=0;
      queue[write++]=index;
    }
    for(let n=0;n<size;n++){add(n,0);add(n,size-1);add(0,n);add(size-1,n);}
    for(let read=0;read<write;read++){
      const x=queue[read]%size,y=Math.floor(queue[read]/size);
      add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1);
    }
    ctx.putImageData(frame,0,0);
    return [key,tile];
  }));
}
function round(ctx,x,y,r,fill){
  ctx.fillStyle=fill;
  ctx.beginPath();
  ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fill();
}
function compose(canvas,meal,tiles){
  const ctx=canvas.getContext('2d');
  if(!ctx) return;
  const {width:w}=canvas,center=w/2, name=meal.name.toLowerCase();
  const bowl=/суп|похл[её]б|каш[аи]|боул|бульон|йогурт/.test(name);
  const pieces=Object.entries(meal.items).filter(([id])=>tiles.has(id)||solidColors[id])
    .sort(([id,a],[other,b])=>Number(staples.has(other))-Number(staples.has(id)) || b-a);
  const n=pieces.length;
  ctx.fillStyle='#e9dfcf';ctx.fillRect(0,0,w,w);
  ctx.shadowBlur=13;ctx.shadowColor='#3a251e45';ctx.shadowOffsetY=5;
  round(ctx,center,center,109,'#fffcf4');
  ctx.shadowBlur=0;ctx.shadowOffsetY=0;
  round(ctx,center,center,96,'#e5dac7');
  round(ctx,center,center,91,bowl?'#f4e1c4':'#f8f4ea');
  ctx.save();
  ctx.beginPath();ctx.arc(center,center,90,0,Math.PI*2);ctx.clip();
  pieces.forEach(([id],i)=>{
    const angle=(i*2.399)-0.7;
    const radius=n===1?0:i===0?13:n<=3?37:43+i%2*8;
    const x=center+Math.cos(angle)*radius,y=center+Math.sin(angle)*radius;
    const size=n===1?176:i===0?132:n<=3?120:94;
    const asset=tiles.get(id);
    if(asset) ctx.drawImage(asset,x-size/2,y-size/2,size,size);
    else for(let k=0;k<5;k++) round(ctx,x+Math.cos(k*2.4)*12,y+Math.sin(k*2.4)*12,7,solidColors[id]);
  });
  ctx.restore();
}
export async function paintDishVisuals(target,meals){
  const canvases=[...target.querySelectorAll('canvas[data-dish-index]')];
  if(!canvases.length) return;
  try{
    const tiles=await (cutouts??=loadTiles());
    for(const canvas of canvases) if(canvas.isConnected){
      const meal=meals[Number(canvas.dataset.dishIndex)];
      if(meal) compose(canvas,meal,tiles);
    }
  }catch{cutouts=null;}
}
