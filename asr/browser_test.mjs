// #18 浏览器全链路：Chrome 假麦克风播 V02.wav -> 页面点 mic -> 停止 -> /api/transcribe -> 自动解析草稿
// 跑法: node asr/browser_test.mjs
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const require = createRequire(import.meta.url);
const root = 'D:/Vibe coding/SAIG/赛道3';
const {chromium} = require(root + '/.workbuddy/node_modules/playwright-core');

const here = fileURLToPath(new URL('.', import.meta.url));
const audio = resolve(here, '_test_audio/V02.wav');

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture=' + audio,
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const page = await browser.newPage({viewport: {width: 1280, height: 1000}});
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto('http://127.0.0.1:8720/', {waitUntil: 'domcontentloaded'});
await page.waitForTimeout(500);

console.log('health status text:', await page.textContent('#status'));

await page.click('#mic');
await page.waitForTimeout(4500);   // V02 ~3.6s，录满一轮
await page.click('#mic');

try {
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('本地转写完成'), {timeout: 30000});
} catch (e) {
  console.log('WAIT_TIMEOUT status=', await page.textContent('#status'));
}
await page.waitForTimeout(800);

const text = await page.inputValue('#text');
const draft = await page.innerText('#draft');
console.log('textarea:', text);
console.log('draft:', draft.replace(/\s+/g, ' ').slice(0, 300));
console.log('pageerrors:', errors.length);
await page.screenshot({path: resolve(here, '_test_audio/browser_flow.png')});
await browser.close();
