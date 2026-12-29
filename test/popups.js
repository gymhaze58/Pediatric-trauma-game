const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});const p=await b.newPage({viewport:{width:1920,height:1080}});
const fit=async n=>console.log(n,await p.evaluate(()=>{const c=document.querySelector('#modalCard');return [c.scrollHeight-c.clientHeight,c.offsetHeight]}));
await p.goto('http://localhost:8765/');await p.click('.fs-start');await p.waitForTimeout(500);
await p.click('text=How to play');await p.waitForTimeout(300);await p.screenshot({path:'shots/pop_how.png'});await fit('how');await p.click('text=Back to the case menu');
for(const c of [1,2,3,4,5])for(const l of ['easy','hard']){await p.click(`.fs-case[data-case="case${c}"]`);await p.click(`[data-tier="${l}"]`);await p.waitForTimeout(900);await p.screenshot({path:`shots/pop_${c}_${l}.png`});await fit(c+l);await p.click('#modalCard .btn:has-text("Case menu")');await p.waitForTimeout(300);}
await b.close()})()
