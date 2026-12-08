// 本地版：卡图改为从本地 assets/cards 读取（原站从 ani-img*.linxy.dev 读取）。
// 由 deploy 脚本生成的原始内容是：
// window.ANIME_SITE={artManifest:'data/art-manifest.json',artBase:id=>`https://ani-img${id%3}.linxy.dev/${id}.webp`};
window.ANIME_SITE={artManifest:'data/art-manifest.json',artBase:id=>`assets/cards/${id}.webp`};
