const { test, expect } = require('@playwright/test');

const base = process.env.PREVIEW_URL;
if (!base || !/^https:\/\//.test(base)) throw new Error('PREVIEW_URL must be an https URL');
const paths = ['/', '/how-it-works', '/explore', '/blueprint', '/pricing', '/start'];

async function requireActualPreview(page) {
  const title = await page.title();
  const body = (await page.locator('body').innerText()).slice(0, 1200);
  if (/Login – Vercel|Log in to Vercel|Continue with SAML SSO|Vercel Authentication/i.test(title + ' ' + body)) {
    throw new Error('BLOCKED: Vercel Deployment Protection presented a login page; no application content was tested. Configure authorized preview access before claiming any PASS.');
  }
  if (!/Discovered by Design|DISCOVERED BY DESIGN|Think Tank|Discovery/i.test(body + ' ' + title)) {
    throw new Error('UNVERIFIED: expected Discovered by Design application content was not detected.');
  }
}


test.describe('Development preview — read-only visual smoke tests', () => {
  for (const route of paths) {
    test(route + ' loads and renders usable content', async ({ page }, testInfo) => {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const response = await page.goto(new URL(route, base).toString(), { waitUntil: 'domcontentloaded', timeout: 45000 });
      expect(response, 'Expected a page response').toBeTruthy();
      expect(response.status(), 'Unexpected HTTP status').toBeLessThan(400);
      await requireActualPreview(page);
      await expect(page.locator('body')).toBeVisible();
      const text = (await page.locator('body').innerText()).trim();
      expect(text.length, 'Page has almost no readable text').toBeGreaterThan(80);
      await page.screenshot({ path: testInfo.outputPath('page.png'), fullPage: true });
      expect(errors, 'Uncaught browser errors').toEqual([]);
    });
  }
  test('pricing and start navigation is accessible', async ({ page }) => {
    await page.goto(new URL('/pricing', base).toString(), { waitUntil: 'domcontentloaded' });
    await requireActualPreview(page);
    await expect(page.locator('body')).toContainText('595');
    await expect(page.locator('body')).toContainText('995');
    const links = page.locator('a[href]');
    expect(await links.count()).toBeGreaterThan(0);
  });
  test('visible disclosures open and close where present', async ({ page }) => {
    await page.goto(new URL('/start', base).toString(), { waitUntil: 'domcontentloaded' });
    await requireActualPreview(page);
    const details = page.locator('details:visible').first();
    if (await details.count()) {
      await details.locator('summary').click();
      await expect(details).toHaveAttribute('open', '');
      await details.locator('summary').click();
      await expect(details).not.toHaveAttribute('open', '');
    } else {
      test.info().annotations.push({ type: 'not-covered', description: 'No disclosure visible on initial /start state; authenticated/advanced stages NOT VERIFIED' });
    }
  });
});

// Additional read-only journey checks. These never submit forms, authenticate, or modify data.
test.describe('Development preview — public customer journey', () => {
  test('homepage has a usable route toward Discovery', async ({ page }) => {
    await page.goto(new URL('/', base).toString(), { waitUntil: 'domcontentloaded' });
    await requireActualPreview(page);
    const hrefs = await page.locator('a[href]').evaluateAll(nodes => nodes.map(n => n.getAttribute('href') || ''));
    expect(hrefs.some(h => /(?:^|\/)start(?:[/?#]|$)/i.test(h)), 'Homepage needs a direct link toward /start').toBeTruthy();
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('pricing links offer a path toward starting Discovery', async ({ page }) => {
    await page.goto(new URL('/pricing', base).toString(), { waitUntil: 'domcontentloaded' });
    await requireActualPreview(page);
    const hrefs = await page.locator('a[href]').evaluateAll(nodes => nodes.map(n => n.getAttribute('href') || ''));
    expect(hrefs.some(h => /(?:^|\/)start(?:[/?#]|$)/i.test(h)), 'Pricing needs a link toward /start').toBeTruthy();
  });

  for (const route of ['/', '/how-it-works', '/explore', '/blueprint', '/pricing', '/start']) {
    test(route + ' does not clip content horizontally at test viewport', async ({ page }) => {
      await page.goto(new URL(route, base).toString(), { waitUntil: 'domcontentloaded' });
      await requireActualPreview(page);
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth
      }));
      expect(dimensions.content, 'Horizontal overflow: ' + JSON.stringify(dimensions)).toBeLessThanOrEqual(dimensions.viewport + 3);
    });
  }
});


 // Public-only audit: collect concrete readability evidence, not a blanket accessibility pass.
 test.describe('Public page readability and navigation audit', () => {
   for (const route of paths) {
     test(route + ' typography and disclosure inventory', async ({page}, testInfo) => {
       await page.goto(new URL(route, base).toString(), {waitUntil:'domcontentloaded'});
       await requireActualPreview(page);
       await page.evaluate(() => document.fonts.ready);
       const audit = await page.evaluate(() => {
         const visible = el => { const s=getComputedStyle(el), r=el.getBoundingClientRect(); return r.width>0 && r.height>0 && s.visibility==='visible' && s.display!=='none'; };
         const text = [...document.querySelectorAll('body *')].filter(el => visible(el) && [...el.childNodes].some(n=>n.nodeType===3 && n.textContent.trim())).map(el => {
           const s=getComputedStyle(el);
           return {tag:el.tagName, text:el.textContent.trim().slice(0,180), fontSize:parseFloat(s.fontSize), color:s.color, background:s.backgroundColor, opacity:s.opacity};
         });
         return {url:location.href, viewport:{width:innerWidth,height:innerHeight}, smallText:text.filter(t=>t.fontSize<14), text, links:[...document.querySelectorAll('a[href]')].filter(visible).map(a=>({text:a.innerText,href:a.getAttribute('href')})), disclosures:[...document.querySelectorAll('details,button[aria-expanded]')].filter(visible).map(e=>({text:e.innerText.slice(0,180),expanded:e.getAttribute('aria-expanded'),open:e.hasAttribute('open')}))};
       });
       await testInfo.attach('readability-inventory.json',{body:JSON.stringify(audit,null,2),contentType:'application/json'});
       await page.screenshot({path:testInfo.outputPath('readability.png'),fullPage:true});
       expect(audit.text.length).toBeGreaterThan(0);
       expect(audit.text.filter(t=>Number(t.opacity)===0),'Visible-layout text with zero opacity').toEqual([]);
     });
   }
   test('public homepage Discovery link and browser back', async ({page}) => {
     await page.goto(new URL('/',base).toString());
     await requireActualPreview(page);
     const link=page.locator('a[href="/start"]:visible').first();
     await expect(link).toBeVisible();
     await link.click();
     await expect(page).toHaveURL(/\/start(?:[/?#]|$)/);
     await requireActualPreview(page);
     await page.goBack();
     await expect(page).toHaveURL(new URL('/',base).toString());
   });
 });

test.describe('Consolidated public navigation and guidance',()=>{
 test('Explore practical examples can be opened and closed by keyboard',async({page})=>{
  await page.goto(new URL('/explore',base).toString());
  await requireActualPreview(page);
  const summary=page.getByText('See what you would do and how to begin',{exact:true}).first();
  await expect(summary).toBeVisible();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(summary.locator('..')).toHaveAttribute('open','');
  await expect(summary.locator('..')).toContainText('First step:');
  await page.keyboard.press('Enter');
  await expect(summary.locator('..')).not.toHaveAttribute('open','');
 });
 test('Shared guidance keeps supporting context optional',async({page})=>{
  await page.goto(new URL('/explore',base).toString());
  const summary=page.getByText('Why this matters (optional)',{exact:true});
  await expect(summary).toBeVisible();
  await expect(summary.locator('..')).not.toHaveAttribute('open','');
  await summary.click();
  await expect(summary.locator('..')).toHaveAttribute('open','');
  await summary.click();
  await expect(summary.locator('..')).not.toHaveAttribute('open','');
 });
 test('Public navigation connects major pages and supports return',async({page})=>{
  await page.goto(new URL('/',base).toString());
  const isMobile=page.viewportSize().width<=760;
  for(const route of ['/how-it-works','/explore','/blueprint','/pricing','/about']){
   if(isMobile){
    const menu=page.locator('header details.mobile-navigation');
    await expect(menu.locator('summary')).toBeVisible();
    if(!(await menu.getAttribute('open')))await menu.locator('summary').click();
    await expect(menu).toHaveAttribute('open','');
   }
   const link=page.locator((isMobile?'header .mobile-navigation-links':'header nav')+' a[href="'+route+'"]').first();
   await expect(link).toBeVisible();
   await link.click();
   await expect(page).toHaveURL(new URL(route,base).toString());
   await requireActualPreview(page);
  }
  await page.goBack();
  await expect(page).toHaveURL(new URL('/pricing',base).toString());
 });
});

test.describe('Anonymous Discovery journey — safe local interactions only',()=>{
 test('clues, reactions, previous idea and skip to findings',async({page},testInfo)=>{
  // Any write is forbidden. An unexpected request fails the test rather than touching shared services.
  const attemptedWrites=[];
  await page.route('**/*',async route=>{
   const request=route.request();
   if(!['GET','HEAD','OPTIONS'].includes(request.method())){
    attemptedWrites.push(request.method()+' '+request.url());
    await route.abort('blockedbyclient');
   }else await route.continue();
  });
  await page.goto(new URL('/start',base).toString(),{waitUntil:'domcontentloaded'});
  await requireActualPreview(page);
  await expect(page.getByText('Which thought sounds closest?')).toBeVisible();
  await page.waitForTimeout(600); // Allow anonymous record hydration to finish before the first response.
  await page.getByRole('button',{name:'I’d like to explore a business.'}).click();
  await expect(page.getByRole('button',{name:/Give you my first clue/})).toBeEnabled();
  await page.getByRole('button',{name:/Give you my first clue/}).click();
  await expect(page.getByRole('heading',{name:/If what comes next felt better/})).toBeVisible();
  await page.getByRole('button',{name:'Independence',exact:true}).click();
  await page.getByRole('button',{name:/Continue →/}).click();
  await expect(page.getByRole('heading',{name:/What would you be perfectly happy/})).toBeVisible();
  await page.getByRole('button',{name:/Put these clues to work/}).click();
  const heading=page.locator('#current-discovery-idea');
  await expect(heading).toBeVisible();
  const firstTitle=await heading.innerText();
  await expect(page.locator('.opportunity-plain-language')).toContainText('WHAT YOU WOULD ACTUALLY DO');
  await page.getByRole('button',{name:/Continue to the next idea/}).click();
  await expect(heading).not.toHaveText(firstTitle);
  await expect(page.getByRole('button',{name:/Previous idea/})).toBeVisible();
  await page.getByRole('button',{name:/Previous idea/}).click();
  await expect(heading).toHaveText(firstTitle);
  await page.getByRole('button',{name:/Continue to the next idea/}).click();
  await page.getByRole('button',{name:/Continue to my Discovery findings/}).click();
  await expect(page.getByText('ONE QUICK QUESTION',{exact:true})).toBeVisible();
  for(let question=0;question<4;question++){
   await expect(page.locator('.quick-answers button').first()).toBeVisible();
   const currentQuestion=await page.locator('.quick-layer h1').innerText();
   await page.locator('.quick-answers button').first().click();
   if(question<3)await expect(page.locator('.quick-layer h1')).not.toHaveText(currentQuestion);
  }
  await expect(page.locator('#discovery-signals')).toBeVisible();
  for(const section of ['discovery-profile','discovery-raw-material','discovery-map','discovery-field','discovery-next']){
   expect(await page.locator('#'+section).count(),'Missing Discovery destination: '+section).toBe(1);
  }
  await expect(page.getByText('View all seven Discovery sections',{exact:false}).first()).toBeVisible();

  // Section 01: secondary explanation opens and closes without losing state.
  const guide=page.locator('#discovery-guide > details').first();
  await guide.locator(':scope > summary').click();
  await expect(guide).toHaveAttribute('open','');
  await guide.locator(':scope > summary').click();
  await expect(guide).not.toHaveAttribute('open','');
  // Section 02: editable interpretation and reversible disclosure.
  const profile=page.locator('details#discovery-profile');
  await profile.locator(':scope > summary').click();
  await expect(profile).toHaveAttribute('open','');
  const profileEdit=profile.locator('details.discovery-optional-guide').first();
  await profileEdit.locator('summary').click();
  await profileEdit.locator('textarea').fill('I prefer independent analytical work.');
  await profileEdit.locator('summary').click();
  await profileEdit.locator('summary').click();
  await expect(profileEdit.locator('textarea')).toHaveValue('I prefer independent analytical work.');
  await profile.locator(':scope > summary').click();
  await expect(profile).not.toHaveAttribute('open','');
  // Section 03: the raw-material panel can be closed and reopened with its answers intact.
  await page.getByRole('button',{name:/Put my raw material on the table/}).click();
  const rawAnswer=page.locator('.knowledge-prompts textarea').first();
  await rawAnswer.fill('I help people research unfamiliar markets.');
  await page.getByRole('button',{name:/Close these questions/}).click();
  await expect(page.locator('.knowledge-prompts textarea')).toHaveCount(0);
  await page.getByRole('button',{name:/Put my raw material on the table/}).click();
  await expect(page.locator('.knowledge-prompts textarea').first()).toHaveValue('I help people research unfamiliar markets.');
  // Section 04: edits persist within the anonymous session, and portrait reactions reverse.
  const mapEdit=page.locator('.portrait-inline-editor').first();
  await mapEdit.locator('summary').click();
  await mapEdit.locator('textarea').fill('Include a flexible schedule in my profile.');
  await mapEdit.locator('summary').click();
  await mapEdit.locator('summary').click();
  await expect(mapEdit.locator('textarea')).toHaveValue('Include a flexible schedule in my profile.');
  const mapReaction=page.getByRole('button',{name:'CLOSE, BUT NOT QUITE'});
  await mapReaction.click();
  await expect(mapReaction).toHaveAttribute('aria-pressed','true');
  await mapReaction.click();
  await expect(mapReaction).toHaveAttribute('aria-pressed','false');
  // Section 05: journal links return to earlier findings and the continuation target exists.
  const journal=page.locator('.journal-review-actions');
  await expect(journal.locator('a[href="#discovery-profile"]')).toHaveCount(1);
  await expect(journal.locator('a[href="#discovery-raw-material"]')).toHaveCount(1);
  await expect(journal.locator('a[href="#discovery-map"]')).toHaveCount(1);
  await expect(journal.locator('a[href="#discovery-field"]')).toHaveCount(1);
  await journal.locator('a[href="#discovery-profile"]').click();
  await expect(profile).toHaveAttribute('open','');
  await expect(page.getByRole('button',{name:/Return to my Discovery Journal/}).first()).toBeVisible();
  await page.getByRole('button',{name:/Return to my Discovery Journal/}).first().click();
  await expect(page).toHaveURL(/#discovery-journal$/);
  // Section 06: keep/reverse a recommendation and open/close its detailed brief.
  const field=page.locator('details.field-opportunity-list');
  await field.locator(':scope > summary').click();
  await expect(field).toHaveAttribute('open','');
  const card=field.locator('.field-columns section:first-child article').first();
  const cardTitle=await card.locator('h3').innerText();
  const trackedCard=field.locator('.field-columns section:first-child article').filter({has:page.getByRole('heading',{name:cardTitle,exact:true})});
  const keep=trackedCard.getByRole('button',{name:'KEEP IN MY FIELD'});
  await keep.click();
  await expect(keep).toHaveAttribute('aria-pressed','true');
  await keep.click();
  await expect(keep).toHaveAttribute('aria-pressed','false');
  const reject=trackedCard.getByRole('button',{name:'THAT DOESN’T FEEL RIGHT'});
  await reject.click();
  await expect(reject).toHaveAttribute('aria-pressed','true');
  await reject.click();
  await expect(reject).toHaveAttribute('aria-pressed','false');
  await trackedCard.getByRole('button',{name:'EXPLORE DEEPER'}).click();
  await expect(page.getByRole('dialog',{name:'Opportunity brief'})).toBeVisible();
  await page.getByRole('dialog',{name:'Opportunity brief'}).getByRole('button',{name:/CLOSE/}).click();
  await expect(page.getByRole('dialog',{name:'Opportunity brief'})).toHaveCount(0);
  await field.locator(':scope > summary').click();
  await expect(field).not.toHaveAttribute('open','');
  // Section 07: a next-direction choice can be changed without redirecting or saving.
  const next=page.locator('.next-lanes');
  const explore=next.getByRole('button',{name:/I like some ideas and want to discover even more/});
  await explore.click();
  await expect(explore).toHaveClass(/active/);
  const reconsider=next.getByRole('button',{name:/Some ideas interest me, but none feels quite right/});
  await reconsider.click();
  await expect(reconsider).toHaveClass(/active/);
  await expect(explore).not.toHaveClass(/active/);
  await testInfo.attach('seven-section-interactions.json',{body:JSON.stringify({sections:7,anonymous:true,writeAttempts:attemptedWrites},null,2),contentType:'application/json'});
  await testInfo.attach('anonymous-journey.txt',{body:JSON.stringify({firstTitle,attemptedWrites},null,2),contentType:'text/plain'});
  expect(attemptedWrites,'Anonymous journey must not mutate remote services').toEqual([]);
 });
});
