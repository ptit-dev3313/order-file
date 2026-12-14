const { _electron } = require('playwright-core')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

test('Création et classement local', { timeout: 45000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'order-test-'))
  const profile = path.join(root, 'profile')
  const sourcePath = path.join(root, 'source')
  const outputPath = path.join(root, 'sortie')
  for (const dir of [profile, sourcePath, outputPath]) fs.mkdirSync(dir)
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ sourcePath, outputPath, prefixDate: false }))
  const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'
  fs.writeFileSync(path.join(sourcePath, 'test.pdf'), pdf)
  const executablePath = process.env.TEST_EXE
  const args = ['--user-data-dir=' + profile]
  if (!executablePath) args.push('.')
  const app = await _electron.launch({ executablePath, args })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(6000)
    await page.waitForSelector('#new-name:enabled')
    assert.equal((await page.evaluate(() => window.api.getSettings())).settings.outputPath, outputPath)
    for (const name of ['..', 'CON', 'a/b', 'a.']) {
      await page.fill('#folder-filter', name)
      await page.click('#create-folder')
      await page.getByText('Nom de dossier invalide.').waitFor()
    }
    await page.fill('#folder-filter', 'Été')
    await page.click('#create-folder')
    await page.getByText('Été', { exact: true }).waitFor()
    assert.deepEqual(fs.readdirSync(path.join(outputPath, 'Été')), [])
    await page.fill('#new-name', 'Facture')
    await page.click('.folder-btn')
    await page.waitForSelector('#new-name:disabled')
    assert.deepEqual(fs.readdirSync(sourcePath), [])
    assert.equal(fs.readFileSync(path.join(outputPath, 'Été', 'Facture.pdf'), 'utf8'), pdf)
    await page.click('#settings-btn')
    if (process.env.CHECK_UPDATE) await page.getByText(/À jour/).waitFor({ timeout: 20000 })
    console.log(await page.innerText('#update-status'))
  } finally {
    await app.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
