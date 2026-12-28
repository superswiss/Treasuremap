import {createRequire} from 'node:module';
import {readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||'msedge'});
const page=await browser.newPage({viewport:{width:1366,height:950}});const errors=[];page.on('pageerror',e=>errors.push(e.stack));
try{
  await page.goto('http://localhost:4173/setup.html');
  await page.locator('[data-point="gator"]').click();
  const defaults=JSON.parse(await readFile('content/hunt-settings.json','utf8'));
  assert.equal(await page.locator('#latitude').inputValue(),String(defaults.howell.locations.gator.lat));
  assert.equal(await page.locator('#longitude').inputValue(),String(defaults.howell.locations.gator.lng));
  const lat=28.687341,lng=-81.24351;
  await page.locator('#latitude').fill(String(lat));
  await page.locator('#longitude').fill(String(lng));
  await page.getByRole('button',{name:'Apply coordinates',exact:true}).click();
  await page.locator('summary').filter({hasText:/^GATOR$/}).click();
  await page.locator('[data-path="howell.missions.gator.riddle"]').fill('Which station has a reptile for its initials?');
  await page.locator('[data-path="howell.missions.gator.answer"]').fill('GATOR');
  await page.locator('[data-path="howell.missions.gator.reward"]').fill('Test tool');
  await page.getByRole('button',{name:/Sensor Alpha/}).click();await page.locator('#latitude').fill('28.7');await page.locator('#longitude').fill('-81.25');await page.getByRole('button',{name:'Apply coordinates',exact:true}).click();
  await page.reload();await page.locator('[data-point="alpha"]').click();assert.equal(await page.locator('#latitude').inputValue(),'28.7');
  await page.locator('#adventure').selectOption('pirate');await page.locator('#question-0').fill('What color is the flag?');await page.locator('#options-0').fill('Red\nBlue');await page.locator('[data-path="pirate.clues.0.answer"]').selectOption('Blue');
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download configuration',exact:true}).click()]);await mkdir('test-results',{recursive:true});await download.saveAs('test-results/setup-export.json');
  const config=JSON.parse(await readFile('test-results/setup-export.json','utf8'));assert.equal(config.howell.locations.gator.lat,lat);assert.equal(config.howell.locations.gator.lng,lng);assert.equal(config.howell.missions.gator.answer,'GATOR');assert.equal(config.pirate.clues[0].answer,'Blue');
  page.once('dialog',dialog=>dialog.accept());await page.locator('#import-config').setInputFiles('test-results/setup-export.json');await page.getByText('Imported configuration. Review your points and answers before using it.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Use in this browser',exact:true}).click();assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('hidden-trails:settings')).howell.locations.alpha.lat),28.7);
  await page.locator('#adventure').selectOption('howell');await page.screenshot({path:'test-results/setup-desktop.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:'test-results/setup-mobile.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
  console.log('Setup checks passed: GATOR setup, manual coordinates, draft reload, answers, exact export, reimport, local apply, responsive layout.');
}finally{await browser.close();}

