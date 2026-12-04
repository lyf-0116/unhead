import { renderSSRHead } from '../../../src/server'
import { createServerHeadWithContext } from '../../util'

describe('titleTemplate', () => {
  it('string replace', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: '%s - my template',
      title: 'test',
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      `"<title>test - my template</title>"`,
    )
  })
  it('fn replace', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: (title?: string) => {
        return `${title} - my template`
      },
      title: 'test',
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      `"<title>test - my template</title>"`,
    )
  })
  it('titleTemplate as title', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: (title?: string) => title ? `${title} - Template` : 'Default Title',
      title: null,
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      `"<title>Default Title</title>"`,
    )
  })
  it('reset title template', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: (title?: string) => title ? `${title} - Template` : 'Default Title',
    })
    head.push({
      titleTemplate: null,
      title: 'page title',
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      `"<title>page title</title>"`,
    )
  })

  it('nested title template', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: (title?: string) => title ? `${title} - Template` : 'Default Title',
    })
    head.push({
      titleTemplate: null,
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      '""',
    )
  })

  it('layered title templates chain parent-first', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: '%s · Acme',
    })
    head.push({
      titleTemplate: '%s · 商品',
    })
    head.push({
      title: 'iPhone',
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      `"<title>iPhone · 商品 · Acme</title>"`,
    )
    // the raw title is kept for templateParams' %pageTitle%
    expect(head._title).toBe('iPhone')
    // the composed chain stays callable for inferSeoMetaPlugin
    expect(head._titleTemplate).toBeTypeOf('function')
    expect(head._titleTemplate!('test')).toBe('test · 商品 · Acme')
  })

  it('layered function title templates chain parent-first', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: (title?: string) => title ? `${title} | Site` : 'Site',
    })
    head.push({
      titleTemplate: (title?: string) => title ? `${title} ~ Section` : 'Section',
    })
    head.push({
      title: 'Page',
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      `"<title>Page ~ Section | Site</title>"`,
    )
  })

  it('null title template resets the layer chain', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: '%s · Acme',
    })
    head.push({
      titleTemplate: null,
    })
    head.push({
      titleTemplate: '%s · 商品',
    })
    head.push({
      title: 'iPhone',
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      `"<title>iPhone · 商品</title>"`,
    )
  })

  it('null fn return', async () => {
    const head = createServerHeadWithContext()
    head.push({
      titleTemplate: (title?: string) => title === 'test' ? null : `${title} - Template`,
      title: 'test',
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot('""')
  })

  it('empty title', async () => {
    const head = createServerHeadWithContext()
    head.push({
      title: '',
    })
    const { headTags } = renderSSRHead(head)
    expect(headTags).toMatchInlineSnapshot(
      `""`,
    )
  })
})
