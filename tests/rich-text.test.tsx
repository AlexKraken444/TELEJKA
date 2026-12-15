import {test} from 'node:test';import assert from 'node:assert/strict';import {renderToStaticMarkup} from 'react-dom/server';import {RichText,safeLink} from '../components/rich-text';
test('formatted messages render emphasis and safe links without executing HTML',()=>{const html=renderToStaticMarkup(<RichText text={'**Жирный** *Курсив* [Сайт](https://example.com) <script>alert(1)</script>'}/>);assert.ok(html.includes('<strong>Жирный</strong>'));assert.ok(html.includes('<em>Курсив</em>'));assert.ok(html.includes('href="https://example.com/"'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('noopener noreferrer nofollow'))});
test('links cannot use executable or local schemes',()=>{for(const value of ['javascript:alert(1)','data:text/html,hello','file:///C:/secret','//evil.test'])assert.equal(safeLink(value),null);const html=renderToStaticMarkup(<RichText text={'[click](javascript:alert(1))'}/>);assert.ok(!html.includes('<a '))});

import { MentionContext } from '../components/rich-text';
test('mentions open profiles without hijacking email or explicit links',()=>{
 const html=renderToStaticMarkup(<MentionContext.Provider value={()=>{}}><RichText text="**@alex** и @[Александр Пугин 2] test@example.org [@site](https://example.com)" /></MentionContext.Provider>);
 assert.equal(html.match(/<button/g)?.length,2);
 assert.ok(html.includes('Открыть профиль Александр Пугин 2'));
 assert.ok(html.includes('test@example.org'));
});
