import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('Every served page forbids scripts from elsewhere and being shown inside another site',()=>{
  const text=read('public/_headers')
  const policy=/^\s+Content-Security-Policy:\s*(.+)$/m.exec(text)[1]
  const rule=name=>policy.split(';').map(part=>part.trim()).find(part=>part.startsWith(name+' '))?.split(' ').slice(1)??[]
  // Scripts: the game, Apple's player, Cloudflare's counter. Never inline, never any other host.
  assert.deepEqual(rule('script-src').sort(),["'self'","'unsafe-eval'",'blob:','https://*.apple.com','https://static.cloudflareinsights.com'].sort())
  assert(!rule('script-src').includes("'unsafe-inline'"))
  assert.deepEqual(rule('frame-ancestors'),["'none'"])
  assert.deepEqual(rule('object-src'),["'none'"])
  assert.deepEqual(rule('base-uri'),["'self'"])
  for(const header of ['X-Frame-Options: DENY','X-Content-Type-Options: nosniff','Referrer-Policy: strict-origin-when-cross-origin'])assert(text.includes(header),header)
})
test('No page carries a script of its own in its markup, which the policy would stop',()=>{
  for(const page of ['index.html','public/stats.html']){
    const html=read(page)
    for(const tag of html.match(/<script\b[^>]*>/g)||[])assert(/\ssrc=/.test(tag),page+' has an inline script: '+tag)
    assert(!/\son[a-z]+\s*=/.test(html.replace(/<style[\s\S]*?<\/style>/g,'')),page+' has an inline event handler')
  }
  // The scripts the pages point at exist.
  assert(read('public/stats.js').includes("$('ask').onsubmit"))
  assert(read('public/https.js').includes("location.hostname==='avanti.proximiti.se'"))
})
test('A player name is written into the menu as text',()=>{
  const menu=read('src/menu.js')
  assert(!menu.includes("'duoKey',this.app.profile.name"),'the name goes through plain() first')
  assert.equal(menu.split("'duoKey',plain(this.app.profile.name)").length-1,2)
})
test('Key files and local secrets cannot be committed by accident',()=>{
  const ignored=read('.gitignore').split('\n')
  for(const line of ['*.p8','*.pem','.dev.vars','.env'])assert(ignored.includes(line),line)
})

test('the microphone policy stays open to the game itself, or an iPhone ignores how the game shares its sound',()=>{
  assert.match(readFileSync(new URL('../public/_headers',import.meta.url),'utf8'),/^\s+Permissions-Policy:.*microphone=\(self\)/m)
})
