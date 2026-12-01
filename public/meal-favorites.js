export const favoriteStorageKey='yablochkovo-favorite-meals';

export function readFavorites(){
  try{
    const saved=JSON.parse(localStorage.getItem(favoriteStorageKey));
    if(Array.isArray(saved)) return new Set(saved.filter(name=>typeof name==='string' && name.trim()).map(name=>name.trim().toLowerCase()));
  }catch{}
  return new Set();
}

export function writeFavorites(favorites){
  try{localStorage.setItem(favoriteStorageKey,JSON.stringify([...favorites]));return true;}catch{return false;}
}
