import { createHmac } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const [inputPath, outputPath] = process.argv.slice(2)
const pepper = process.env.PIN_PEPPER
if (!inputPath || !outputPath || !pepper || pepper.length < 32) {
  console.error('Usage: PIN_PEPPER=<32+ character secret> node scripts/prepare-competitors.mjs input.tsv output.csv')
  process.exit(1)
}

const lines = readFileSync(inputPath, 'utf8').trim().split(/\r?\n/)
const header = lines.shift()?.split('\t')
const expected = ['competitor_number', 'full_name', 'category', 'audience', 'pin']
if (header?.join('\t') !== expected.join('\t')) {
  console.error(`Expected TSV columns: ${expected.join(', ')}`)
  process.exit(1)
}

const quote = (value) => `"${value.replaceAll('"', '""')}"`
const seen = new Set()
const output = ['competitor_number,full_name,category,audience,pin_digest']
for (const [index, line] of lines.entries()) {
  const fields = line.split('\t')
  if (fields.length !== 5) throw new Error(`Invalid column count on row ${index + 2}`)
  const [number, name, category, audience, pin] = fields
  if (!/^[0-9]{1,12}$/.test(number) || !/^[0-9]{4}$/.test(pin) || !name || !category || !['adult', 'kids'].includes(audience) || seen.has(number)) {
    throw new Error(`Invalid or duplicate registration on row ${index + 2}`)
  }
  seen.add(number)
  const digest = createHmac('sha256', pepper).update(`pin:${number}:${pin}`).digest('hex')
  output.push([number, name, category, audience, digest].map(quote).join(','))
}

writeFileSync(outputPath, `${output.join('\n')}\n`, { flag: 'wx', mode: 0o600 })
console.log(`Prepared ${seen.size} competitor rows without PINs in ${outputPath}`)
