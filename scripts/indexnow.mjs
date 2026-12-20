// Notifies IndexNow search engines (Bing, Yandex, Seznam, Naver…) that the public pages changed.
// Run after a production deploy: npm run indexnow
// The key file public/501c8df5281d4aa74344c085bd4a07cd.txt must be live at https://adrafteo.com/501c8df5281d4aa74344c085bd4a07cd.txt.
const host = 'adrafteo.com'
const key = '501c8df5281d4aa74344c085bd4a07cd'
const sitemap = await (await fetch(`https://${host}/sitemap.xml`)).text()
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
if (!urlList.length) throw new Error('No URL found in the live sitemap.')
const keyCheck = await fetch(`https://${host}/${key}.txt`)
if (!keyCheck.ok || (await keyCheck.text()).trim() !== key) throw new Error('The IndexNow key file is not live yet: deploy first.')
const response = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList }),
})
console.log(`IndexNow: HTTP ${response.status} for ${urlList.length} URLs`, response.status === 200 || response.status === 202 ? '(accepted)' : await response.text())
