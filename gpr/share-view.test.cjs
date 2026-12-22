const assert = require('node:assert/strict');
const test = require('node:test');
const { decode, link } = require('./share-view.js');

test('links round-trip Cyrillic filters, a comparison tab and its period', () => {
    const view = {
        schedule: 'finishing-main',
        tab: 'compare',
        fields: { rowMode: 'tree', search: '№ 106; ОВ', hideDone: true },
        filters: {
            values: { 'fin-building': ['ГК'], 'fin-contractor': ['ЮТС'] },
            order: ['fin-building', 'fin-contractor']
        },
        cut: { a: '2026-12-01', b: '2026-12-17', changes: true }
    };
    const shared = link('https://example.test/gpr/mockup.html?schedule=old&other=parameter#old', view);
    const url = new URL(shared);
    assert.equal(url.pathname, '/gpr/mockup.html');
    assert.equal(url.search, '?schedule=finishing-main');
    assert.deepEqual(decode(shared, 'finishing-main'), { ...view, v: 1 });
    assert.equal(decode(shared, 'lifts-main'), null);
});

test('unrelated or damaged fragments leave the schedule defaults intact', () => {
    const url = 'https://example.test/gpr/';
    for (const hash of ['access_token=example', 'view=%ZZ', 'view=null', 'view=%5B%5D']) {
        assert.equal(decode(url + '#' + hash, 'facade-main'), null);
    }
});
