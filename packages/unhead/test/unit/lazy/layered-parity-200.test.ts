import { JSDOM } from 'jsdom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHead as createLazyHead } from '../../../src/lazy'
import { createHead as createServerHead, renderSSRHead } from '../../../src/server'

type Tag = Record<string, any>
type Layer = Tag

function mulberry32(seed: number) {
  return function random() {
    let t = seed += 0x6D2B79F5
    t = Math.imul(t ^ t >>> 15, t | 1)
    t ^= t + Math.imul(t ^ t >>> 7, t | 61)
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

const rawFragments = [
  'const mark = "</script><script>window.x=1</script>";',
  'const css = "</style><style>body{}</style>";',
  'if (a </script> b) console.log("</ScRiPt>")',
  'body { content: "</style><script>alert(1)</script>"; }',
  '<script>console.log(1)</script>',
  '<style>body{color:red}</style>',
]

function descriptor(el: Element) {
  return {
    tag: el.tagName.toLowerCase(),
    hid: el.getAttribute('data-hid'),
    rel: el.getAttribute('rel'),
    type: el.getAttribute('type'),
    href: el.getAttribute('href'),
    src: el.getAttribute('src'),
    position: el.parentElement?.tagName.toLowerCase(),
    content: (el.textContent || '').replace(/\s+/g, ' ').trim(),
    attrs: [...el.getAttributeNames()].sort().map(name => `${name}=${el.getAttribute(name)}`),
  }
}

function sequence(dom: JSDOM) {
  const doc = dom.window.document
  return [...doc.head.children, ...doc.body.children]
    .filter(el => ['LINK', 'STYLE', 'SCRIPT', 'META', 'NOSCRIPT'].includes(el.tagName))
    .map(descriptor)
}

function renderServer(layers: Layer[]) {
  const head = createServerHead({ disableDefaults: true })
  layers.forEach(layer => head.push(layer))
  const payload = renderSSRHead(head)
  const dom = new JSDOM(`<!DOCTYPE html><html><head>${payload.headTags}</head><body>${payload.bodyTagsOpen}<div id="app">app</div>${payload.bodyTags}</body></html>`)
  return dom
}

async function takeover(layers: Layer[], dom: JSDOM) {
  const lazy = createLazyHead({ document: dom.window.document })
  layers.forEach(layer => lazy.push(layer))
  lazy.finishHydration()
  await lazy.load()
  lazy.render()
  await new Promise(resolve => setTimeout(resolve, 25))
  lazy.render()
  await new Promise(resolve => setTimeout(resolve, 25))
}

function generatePage(index: number): Layer[] {
  const random = mulberry32(0x517A + index * 9973)
  const pick = <T>(values: T[]) => values[Math.floor(random() * values.length)]
  const layers: Layer[] = []

  const siteStylesheet: Tag = {
    link: [{
      rel: 'stylesheet',
      href: `/assets/site-${index % 7}.css`,
      ...(random() > 0.7 ? { key: `site-css-${index % 3}` } : {}),
    }],
  }
  if (random() > 0.45) {
    siteStylesheet.style = [{
      innerHTML: random() > 0.75 ? pick(rawFragments.filter(x => x.includes('style') || x.includes('css'))) : `:root{--site:${index};}`,
    }]
  }
  siteStylesheet.script = [{
    innerHTML: `window.__layerRuns=window.__layerRuns||[];window.__layerRuns.push('site-${index % 5}')`,
  }]
  layers.push(siteStylesheet)

  const page: Layer = {
    title: `Page ${index}`,
    meta: [
      { name: 'description', content: `Page ${index} description` },
      { property: 'og:title', content: `Page ${index}` },
    ],
    link: [{ rel: 'canonical', href: `https://example.test/p/${index}` }],
    style: [{ innerHTML: `main{content:'page-${index}'}` }],
    script: [
      { type: 'application/ld+json', innerHTML: { '@type': 'WebPage', 'name': `Page ${index}` } },
      { innerHTML: `window.__layerRuns=window.__layerRuns||[];window.__layerRuns.push('page-${index % 4}')` },
    ],
  }
  if (random() > 0.5) {
    page.style.push({ innerHTML: pick(rawFragments) })
    page.script.push({ innerHTML: pick(rawFragments) })
  }
  if (random() > 0.65) {
    page.script.push({
      innerHTML: `window.__sharedCount=window.__sharedCount||0;window.__sharedCount+=${index % 3}`,
    })
  }
  layers.push(page)

  const cardCount = 1 + Math.floor(random() * 3)
  for (let card = 0; card < cardCount; card++) {
    const cardLayer: Layer = {
      script: [
        { type: 'application/ld+json', innerHTML: { '@type': 'Product', 'name': `Card ${index}-${card}` } },
        { innerHTML: `window.__layerRuns=window.__layerRuns||[];window.__layerRuns.push('card-${index % 6}-${card}')` },
      ],
    }
    if (random() > 0.55) {
      cardLayer.script.push({
        innerHTML: `window.__sharedCount=window.__sharedCount||0;window.__sharedCount+=${(index + card) % 3}`,
      })
    }
    if (random() > 0.7) {
      cardLayer.style = [{ innerHTML: `.card-${index}-${card}{color:${card % 2 ? 'red' : 'blue'}}` }]
    }
    if (random() > 0.8) {
      cardLayer.link = [{ rel: 'stylesheet', href: `/cards/card-${index}-${card}.css` }]
    }
    layers.push(cardLayer)
  }

  if (index % 17 === 0) {
    layers[0].script.push({ key: 'collision-count', innerHTML: 'window.__collision="layout-first"' })
    layers[1].script.push({ key: 'collision-count', innerHTML: 'window.__collision="page-last"' })
  }
  if (index % 23 === 0) {
    layers[1].script.push({ innerHTML: 'window.__sameText="across-layers"' })
    layers[layers.length - 1].script.push({ innerHTML: 'window.__sameText="across-layers"' })
  }
  return layers
}

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production')
  return () => vi.unstubAllEnvs()
})

describe('200 layered SSR-to-takeover pages', () => {
  it('keeps order, node count and inline content counts identical', async () => {
    const failures: Array<{ page: number, reason: string, before?: unknown, after?: unknown }> = []

    for (let index = 0; index < 200; index++) {
      const layers = generatePage(index)
      const dom = renderServer(layers)
      const before = sequence(dom)
      const beforeCount = dom.window.document.head.children.length + dom.window.document.body.children.length
      await takeover(layers, dom)
      const after = sequence(dom)
      const afterCount = dom.window.document.head.children.length + dom.window.document.body.children.length

      if (afterCount > beforeCount)
        failures.push({ page: index, reason: `node count grew ${beforeCount} -> ${afterCount}` })
      if (JSON.stringify(after) !== JSON.stringify(before)) {
        failures.push({ page: index, reason: 'sequence mismatch', before, after })
      }
      const beforeInline = before.filter(x => x.tag === 'script' && x.type !== 'application/ld+json').length
      const afterInline = after.filter(x => x.tag === 'script' && x.type !== 'application/ld+json').length
      if (beforeInline !== afterInline)
        failures.push({ page: index, reason: `executable script count ${beforeInline} -> ${afterInline}` })
      const beforeStyles = before.filter(x => x.tag === 'style').length
      const afterStyles = after.filter(x => x.tag === 'style').length
      if (beforeStyles !== afterStyles)
        failures.push({ page: index, reason: `style count ${beforeStyles} -> ${afterStyles}` })
    }

    expect(failures).toEqual([])
  }, 120000)
})
