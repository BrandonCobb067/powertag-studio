export function catalogFigures(doc) {
  if(doc?.schema!==1 || !Array.isArray(doc.figures) || doc.figures.length>5000) throw Error('Expected catalog schema 1 and a figures array.');
  const seen=new Set();
  for(const r of doc.figures){
    if(!r || !/^[0-9a-f]{8}$/.test(r.head) || !/^[0-9a-f]{8}$/.test(r.tail) ||
      typeof r.name!=='string' || typeof r.amiiboSeries!=='string' || seen.has(r.head+r.tail))throw Error('Invalid or duplicate catalog figure.');
    seen.add(r.head+r.tail);
    for(const platform of ['gamesSwitch','gamesSwitch2','games3DS','gamesWiiU']) {
      const games=r[platform]??[];
      if(!Array.isArray(games)||games.some(g=>!g||typeof g.gameName!=='string'||!Array.isArray(g.amiiboUsage)||
        g.amiiboUsage.some(u=>!u||typeof u.Usage!=='string'||(u.write!=null&&typeof u.write!=='boolean'))||
        (g.rewardSources!=null&&(!Array.isArray(g.rewardSources)||g.rewardSources.some(s=>!s||typeof s.url!=='string'||!s.url.startsWith('https://'))))))throw Error('Invalid game rewards in '+r.name);
    }
  }
  return doc.figures;
}
