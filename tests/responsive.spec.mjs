import {test,expect,seed,layout,screenshot} from './helpers.mjs';
const widths=[320,360,375,390,393,412,430,600,768,820,1024,1280,1366,1440,1920,359,575,576,767,991,992,1199,1200,639,640,641,699,700,701,819,821,1023,1025];
for(const width of widths) test(`all pages at ${width}px`,async({page},info)=>{
  await page.setViewportSize({width,height:width<600?844:1000});
  await seed(page,{order:true});
  for(const file of ['index','katalog','contact','cart','pembayaran']) {
    await page.goto('/'+file+'.html');
    await expect(page.locator('main')).toBeVisible();
    if(file==='pembayaran')await expect(page.locator('[data-payment-content]')).toBeVisible();
    await layout(page);
    if([320,390,768,1440].includes(width))await screenshot(page,`${file}-${width}`,info.project.name);
  }
  await page.goto('/katalog.html');
  await page.locator('[data-add-product="risoles"]').click();
  await expect(page.locator('[data-variant-dialog]')).toBeVisible();await layout(page);
  if(width<=430)await screenshot(page,'dialog-'+width,info.project.name);
});
for(const size of [{width:844,height:390},{width:740,height:320},{width:390,height:300}]) test(`landscape/keyboard ${size.width}x${size.height}`,async({page})=>{
  await page.setViewportSize(size);await seed(page,{order:true});
  await page.goto('/katalog.html');await page.locator('[data-add-product="risoles"]').click();
  await layout(page);
  const dialog=page.locator('[data-variant-dialog]');
  expect(await dialog.evaluate(el=>el.getBoundingClientRect().height)).toBeLessThanOrEqual(size.height-30);
  await dialog.getByText('Mentai Smoked Beef Lumer',{exact:true}).click();
  await dialog.getByRole('button',{name:'Tambah ke keranjang',exact:true}).click();
  await page.goto('/cart.html');await page.locator('#customer-phone').focus();await layout(page);
});
