/* Loads the anime card pool before the game script runs; the game reads it from window.ANIME. */
(()=>{
  const root=document.documentElement;
  root.classList.add('anime-loading');
  const note=document.createElement('div');
  note.className='anime-boot';note.setAttribute('role','status');note.textContent='卡池加载中…';
  document.body.appendChild(note);
  const json=path=>fetch(path).then(r=>{if(!r.ok)throw new Error(path+' '+r.status);return r.json();});
  // the card art is optional (kept out of git): without its manifest every card shows its placeholder
  const manifest=json(window.ANIME_SITE?.artManifest||'assets/cards/manifest.json').catch(()=>[]);
  Promise.all([json('data/cards.json'),json('data/sr.json'),json('data/packs.json'),manifest]).then(([cards,sr,packs,art])=>{
    window.ANIME=AnimePool.createPool({cards,sr,packs});
    AnimeFace.setArt(art);
    const script=document.createElement('script');
    const version=document.querySelector('meta[name="app-version"]')?.content;
    script.src='js/game.js'+(version?'?v='+encodeURIComponent(version):'');
    script.onload=()=>{note.remove();root.classList.remove('anime-loading');};
    script.onerror=()=>{note.textContent='卡池加载失败，请刷新重试';};
    document.body.appendChild(script);
  }).catch(error=>{
    console.error(error);
    note.textContent='卡池加载失败，请刷新重试';
  });
})();
