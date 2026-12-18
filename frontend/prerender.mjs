import { mkdir, readFile, writeFile } from 'node:fs/promises'
import ts from 'typescript'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const source = await readFile('src/Editorial.tsx', 'utf8')
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
} }).outputText
const moduleSource = 'import React from ' + JSON.stringify(import.meta.resolve('react')) + '\n' + code
const { Editorial, editorialPaths, stories } = await import('data:text/javascript;base64,' + Buffer.from(moduleSource).toString('base64'))
const html = await readFile('dist/index.html', 'utf8')
const base = 'https://thieuhuyluc.cv'
const titles = {
  '/tai-lieu': ['Hướng dẫn sử dụng NOVIX', 'Hướng dẫn chọn phần mềm, kiểm tra thanh toán, tải bộ cài, kích hoạt và gia hạn bản quyền.'],
  '/dieu-khoan': ['Điều khoản dịch vụ | NOVIX', 'Quy định về thời hạn sử dụng và số thiết bị được kích hoạt theo gói bản quyền.'],
  '/bao-mat': ['Chính sách bảo mật | NOVIX', 'Tìm hiểu cách NOVIX sử dụng thông tin tài khoản, giao dịch và thiết bị.'],
  '/hoan-tien': ['Chính sách hoàn tiền | NOVIX', 'Điều kiện và thời hạn yêu cầu hoàn tiền cho phần mềm mua tại NOVIX.'],
  '/gioi-thieu': ['Giới thiệu NOVIX', 'Tìm hiểu cửa hàng phần mềm NOVIX, cách đề xuất công cụ mới và nơi liên hệ hỗ trợ.'],
  '/blog': ['Blog NOVIX – Góc thực hành', 'Hướng dẫn tổ chức tệp, xử lý ảnh và chọn gói bản quyền phần mềm máy tính.'],
  '/y-tuong': ['Đề xuất và bình chọn phần mềm | NOVIX', 'Gửi ý tưởng công cụ máy tính không cần tài khoản và bình chọn cho những phần mềm bạn muốn NOVIX phát triển.'],
  '/nhan-tin': ['Nhận tin ra mắt | NOVIX', 'Đăng ký email để nhận thông báo khi NOVIX có phần mềm mới.'],
}
const attr = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
await mkdir('dist/blog', { recursive: true })
for (const path of new Set([...editorialPaths, ...Object.keys(titles)])) {
  const story = stories.find(s => '/blog/' + s.slug === path)
  const [title, description] = story ? [story.title + ' | NOVIX', story.description] : titles[path]
  const url = base + path
  const schema = { '@context': 'https://schema.org', '@type': story ? 'BlogPosting' : 'WebPage',
    url, name: title, description, inLanguage: 'vi', ...(story ? {
      headline: story.title, author: { '@type': 'Organization', name: 'NOVIX', url: base + '/gioi-thieu' },
    } : {}) }
  const tags = [
    '<title>' + attr(title) + '</title>',
    '<meta name="description" content="' + attr(description) + '">',
    '<link rel="canonical" href="' + url + '">',
    '<meta property="og:title" content="' + attr(title) + '">',
    '<meta property="og:description" content="' + attr(description) + '">',
    '<meta property="og:url" content="' + url + '">',
    '<meta property="og:type" content="' + (story ? 'article' : 'website') + '">',
    '<meta property="og:image" content="' + base + '/novix-hero-v2-light.webp">',
    '<script type="application/ld+json">' + JSON.stringify(schema).replaceAll('<', '\\u003c') + '</script>',
  ].join('\n')
  const body = editorialPaths.includes(path) ? renderToStaticMarkup(React.createElement(Editorial, { path })) : ''
  const result = html.replace(/<title>.*?<\/title>/, tags).replace(/<meta name="description"[^>]+\/>/, '')
    .replace('<div id="root"></div>', '<div id="root">' + body + '</div>')
  if (!result.includes(tags) || (body && !result.includes('<h1'))) throw Error('Unexpected HTML template')
  await writeFile('dist' + path + '.html', result)
}
const urls = [...new Set(['/', ...editorialPaths, ...Object.keys(titles), '/ho-tro'])]
await writeFile('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  urls.map(path => '<url><loc>' + base + path + '</loc></url>').join('\n') + '</urlset>\n')
await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /quan-tri\nDisallow: /tai-khoan\nSitemap: ' + base + '/sitemap.xml\n')
