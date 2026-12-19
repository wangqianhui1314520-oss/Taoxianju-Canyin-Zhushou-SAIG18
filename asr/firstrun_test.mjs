// 验证 18 真人首测页：假麦播 V02.wav -> 点 V02 行录音 -> 再点停 -> 自动转写+判定+记录
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {chromium} = require('D:/Vibe coding/SAIG/赛道3/.workbuddy/node_modules/playwright-core');
const audio = 'D:/Vibe coding/SAIG/赛道3/18/餐饮共用工程/AI 餐饮经营助手/asr/_test_audio/V02.wav';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+audio],
});
const page = await browser.newPage({viewport:{width:1280,height:1000}});
const errs=[]; page.on('pageerror',e=>errs.push(String(e)));
await page.goto('http://127.0.0.1:8720/',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(500);
await page.click('nav button[data-p="firstrun"]');
await page.waitForTimeout(300);
console.log('score before:', await page.textContent('#frScore'));
await page.click('[data-fr="V02"]');
await page.waitForTimeout(4200);
await page.click('[data-fr="V02"]');
try { await page.waitForFunction(()=>document.getElementById('frScore').textContent.includes('1/1')||document.getElementById('frScore').textContent.includes('0/1'), {timeout: 30000}); } catch {}
await page.waitForTimeout(300);
console.log('score after:', await page.textContent('#frScore'));
console.log('list:', (await page.innerText('#frList')).replace(/\s+/g,' ').slice(0,200));
console.log('pageerrors:', errs.length, errs.slice(0,2));
await page.screenshot({path:'D:/Vibe coding/SAIG/赛道3/18/18-截图/18-06-真人首测.png'});
await browser.close();
