// 本地版：卡图改为从本地 assets/cards 读取（原站从 ani-img*.linxy.dev 读取）。
// 由 deploy 脚本生成的原始内容是：
// window.ANIME_SITE={artManifest:'data/art-manifest.json',artBase:id=>`https://ani-img${id%3}.linxy.dev/${id}.webp`};
window.ANIME_SITE={artManifest:'data/art-manifest.json',artBase:id=>`assets/cards/${id}.webp`};
// 设备级设置（设置按钮写入 localStorage，页面加载时先读一遍，供卡图与卡池构建使用）
window.ANIME_SETTINGS=(()=>{
  const defaults={urArt:false,strictTiers:true};
  try{return Object.assign(defaults,JSON.parse(localStorage.getItem('anime-settings')||'{}'));}catch{return defaults;}
})();
