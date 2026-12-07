const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']} : {});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1050}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const root = process.env.RELAY_URL || 'http://localhost:3000';
    const shot = name => process.env.RELAY_SCREENSHOTS && page.screenshot({path:`docs/screenshots/${name}.png`});
    await page.goto(root);
    await page.getByRole('heading',{name:'Support operations'}).waitFor();
    await shot('overview');
    await page.getByRole('button',{name:/Download an invoice/}).click();
    const link = page.getByRole('link',{name:/KB-001.*Download invoices/});
    await link.waitFor();
    await link.click();
    await page.getByRole('heading',{name:'Download invoices'}).waitFor();
    await page.getByRole('link',{name:'AI support chat',exact:true}).click();
    await page.getByRole('button',{name:/Suspected compromise/}).click();
    await page.getByRole('button',{name:'Open human review'}).click();
    await page.getByRole('definition').filter({hasText:'Suspected account compromise'}).waitFor();
    assert(!await page.getByText('choose Forgot password',{exact:false}).count());
    await shot('human-review');
    await page.getByLabel('Assigned reviewer').fill('Morgan Demo');
    await page.getByLabel('Human reply').fill('I will review this report.');
    await page.getByRole('button',{name:'Save review'}).click();
    await page.getByText('I will review this report.').waitFor();
    await page.getByLabel('Reviewer or resolution note').fill('Referred to the fictional security team.');
    await page.getByRole('button',{name:'Resolve ticket'}).click();
    await page.getByRole('button',{name:'Reopen ticket'}).click();
    await page.getByRole('button',{name:'Resolve ticket'}).waitFor();

    await page.getByRole('link',{name:'AI support chat',exact:true}).click();
    await page.getByRole('button',{name:/International shipping/}).click();
    await page.getByText('I couldn’t verify an answer in the help center.',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Open human review'}).click();
    await page.getByRole('definition').filter({hasText:'Insufficient knowledge evidence'}).waitFor();
    await page.getByRole('link',{name:'AI evaluation'}).click();
    await page.getByRole('heading',{name:'Baseline and current rules evaluation'}).waitFor();
    await shot('evaluation');
    await page.getByRole('link',{name:'Team performance'}).click();
    await page.getByRole('button',{name:'Generate coaching'}).last().click();
    await page.getByRole('heading',{name:'Coaching recommendations for Sam Rivera'}).waitFor();
    await page.getByRole('link',{name:'Onboarding',exact:true}).click();
    const row = page.locator('.cards section').filter({has:page.getByRole('heading',{name:'Northstar Studio'})});
    await row.getByLabel('Confirm readiness').check();
    await row.getByText('Complete').waitFor();
    await page.reload();
    await row.getByText('Complete').waitFor();
    await page.getByRole('link',{name:'Knowledge base'}).click();
    await page.getByRole('searchbox',{name:'Search articles'}).fill('KB-003');
    await page.getByRole('heading',{name:'Reset your password'}).waitFor();
    assert.equal(await page.locator('#article-results article').count(),1);
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('link',{name:'Settings'}).click();
    await page.getByLabel('Color theme').selectOption('dark');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.getByRole('link',{name:'Overview',exact:true}).click();
    await page.getByRole('heading',{name:'Support operations'}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    assert.deepEqual(errors,[]);
    console.log('Browser smoke passed: three scenarios, source link, review lifecycle, evaluation, coaching, onboarding, article search and mobile theme/navigation.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode=1; });
