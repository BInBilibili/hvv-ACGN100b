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
    const settings=window.ANIME_SETTINGS||{};
    window.ANIME_DATA={cards,sr,packs}; // 设置里切「严格人气」时直接用它重建卡池，不刷新页面
    window.ANIME=AnimePool.createPool(window.ANIME_DATA,{strictTiers:settings.strictTiers===true});
    // 设置「UR 专属卡面」关掉时，这 120 位改用 assets/ur-bgm 下的 Bangumi 立绘（js/anime-face.js artUrl）
    if(window.ANIME_SITE)window.ANIME_SITE.urArtIds=new Set(window.ANIME.urIds());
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
