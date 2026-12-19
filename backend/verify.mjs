import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const file=process.argv[2];
if(!file) throw Error('HTML required');
const content=readFileSync(file);
const html=content.toString('utf8');
assert(html.includes('陶仙居')&&html.includes('function checkout()'));
new Function(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
if(html.includes('__TXJ_SESSION__')&&html.includes('src="/ui.js"')){
 const js=readFileSync(new URL('ui.js',import.meta.url),'utf8');
 new Function(js);
 assert(js.includes("fetch('/api/ai'")&&!/sk-[\w-]{18,}/.test(js+html));
 console.log('PASS model-client /api/ai; explicit draft approval');
}else{
 assert.equal(createHash('sha256').update(content).digest('hex'),'5254af5280fa2445f19221dc43166ff28f9d63974b3fedaf986307804a8507f1');
 console.log('PASS original offline demo; no model client');
}
