const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const https = require('https');
const { EventEmitter } = require('events');

const CompetitorPriceTrack = require('../models/CompetitorPriceTrack');
const CompetitorMonthlySummary = require('../models/CompetitorMonthlySummary');
const Product = require('../models/Product');
const ngfScraperService = require('../services/ngfScraperService');
const crmCompetitorPriceController = require('../controllers/crm/crmCompetitorPriceController');

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

test('CompetitorPriceTrack defines compound { competitor, externalId } unique index and drops legacy externalId_1', async () => {
  const indexes = CompetitorPriceTrack.schema.indexes();
  const hasCompoundUnique = indexes.some(
    ([fields, opts]) => fields.competitor === 1 && fields.externalId === 1 && opts?.unique === true
  );
  assert.equal(hasCompoundUnique, true, 'Expected compound unique index on { competitor, externalId }');
  assert.notEqual(CompetitorPriceTrack.schema.path('externalId').options.unique, true);

  let droppedIndexName = null;
  let syncedCalled = false;
  const origCollection = CompetitorPriceTrack.collection;
  const origSyncIndexes = CompetitorPriceTrack.syncIndexes;

  Object.defineProperty(CompetitorPriceTrack, 'collection', {
    configurable: true,
    value: {
      indexes: async () => [
        { name: '_id_', key: { _id: 1 } },
        { name: 'externalId_1', key: { externalId: 1 }, unique: true },
      ],
      dropIndex: async (name) => {
        droppedIndexName = name;
      },
    },
  });
  CompetitorPriceTrack.syncIndexes = async () => {
    syncedCalled = true;
  };

  try {
    await CompetitorPriceTrack.ensureMultiCompetitorIndexes();
    assert.equal(droppedIndexName, 'externalId_1');
    assert.equal(syncedCalled, true);
  } finally {
    Object.defineProperty(CompetitorPriceTrack, 'collection', {
      configurable: true,
      value: origCollection,
    });
    CompetitorPriceTrack.syncIndexes = origSyncIndexes;
  }
});

test('resolveCompetitorFilter and getConfiguredCompetitors expose NGF and Solly Kramer\'s Parkhurst', () => {
  const configured = ngfScraperService.getConfiguredCompetitors();
  assert.deepEqual(
    configured.map((c) => c.key),
    ['ngf', 'solly_kramers']
  );
  assert.equal(ngfScraperService.resolveCompetitorFilter('all'), null);
  assert.equal(ngfScraperService.resolveCompetitorFilter('ngf').name, 'Norman Goodfellows');
  assert.equal(ngfScraperService.resolveCompetitorFilter('solly_kramers').domain, 'skpondemand.co.za');
  assert.equal(ngfScraperService.resolveCompetitorFilter("Solly Kramer's Parkhurst").key, 'solly_kramers');
  assert.equal(ngfScraperService.resolveCompetitorFilter('skpondemand.co.za').key, 'solly_kramers');
});

test('findBestWooMatchForProduct queries Solly Kramer\'s Store API and respects domain-scoped slugs', async () => {
  const origHttpsGet = https.get;
  const requestedUrls = [];

  https.get = (url, _options, cb) => {
    requestedUrls.push(url);
    const res = new EventEmitter();
    res.statusCode = 200;
    res.headers = {};
    process.nextTick(() => {
      cb(res);
      const body = JSON.stringify([
        {
          id: 1228,
          name: 'Ardbeg 10 Year Old Single Malt Whisky 750ml',
          sku: 'SKP-1228',
          permalink: 'https://skpondemand.co.za/product/ardbeg-10yr/',
          is_in_stock: true,
          prices: { price: '89900', regular_price: '99900', sale_price: '89900' },
          images: [{ src: 'https://skpondemand.co.za/img/ardbeg.jpg' }],
        },
      ]);
      res.emit('data', body);
      res.emit('end');
    });
    return { on() {}, destroy() {} };
  };

  try {
    const skpConfig = ngfScraperService.resolveCompetitorFilter('solly_kramers');
    const gsProduct = {
      _id: new mongoose.Types.ObjectId(),
      name: 'Ardbeg 10 Year Old 750ml',
      sourceUrl: 'https://www.ngf.co.za/product/ardbeg-10-yo/',
    };
    const tokens = ngfScraperService.extractProductTokens(gsProduct.name);
    const { bestMatch, bestScore } = await ngfScraperService.findBestWooMatchForProduct(gsProduct, tokens, skpConfig);

    // Should NOT query skpondemand with NGF's ?slug=... since domain differs
    assert.ok(requestedUrls.every((u) => u.startsWith('https://skpondemand.co.za/wp-json/wc/store/v1/products?search=')));
    assert.equal(bestMatch.id, 1228);
    assert.ok(bestScore >= 0.8);
  } finally {
    https.get = origHttpsGet;
  }
});

test('getCompetitorPrices, getCompetitorPriceSummary, and getMonthlyPriceSummary support multi-competitor comparison & filtering', async () => {
  const origProductFind = Product.find;
  const origTrackFind = CompetitorPriceTrack.find;
  const origMonthlyFind = CompetitorMonthlySummary.find;
  const origMonthlyCount = CompetitorMonthlySummary.countDocuments;
  const origMonthlyDistinct = CompetitorMonthlySummary.distinct;

  const prod1Id = new mongoose.Types.ObjectId();
  const prod2Id = new mongoose.Types.ObjectId();

  const mockProducts = [
    { _id: prod1Id, id: 'GS-1', name: 'Ardbeg 10 Year Old 750ml', price: 950, brand: 'Ardbeg', category: 'Whisky', stock: 12 },
    { _id: prod2Id, id: 'GS-2', name: 'Kanonkop Paul Sauer 2020', price: 900, brand: 'Kanonkop', category: 'Wine', stock: 5 },
  ];

  // Notice prod1 has BOTH NGF (R1000 -> GS cheaper) and Solly Kramer's (R899 -> SKP cheaper!)
  const mockTracks = [
    {
      _id: new mongoose.Types.ObjectId(),
      competitor: 'Norman Goodfellows',
      externalId: 1228,
      sku: 'NGF-1228',
      name: 'Ardbeg 10yo 750ml',
      currentPrice: 1000,
      regularPrice: 1000,
      salePrice: 0,
      isOnSale: false,
      isInStock: true,
      permalink: 'https://www.ngf.co.za/product/ardbeg-10/',
      matchedProduct: prod1Id,
      marketPosition: 'gs_cheaper',
      lastScrapedAt: new Date('2026-12-08T04:00:00Z'),
    },
    {
      _id: new mongoose.Types.ObjectId(),
      competitor: "Solly Kramer's Parkhurst",
      externalId: 1228, // Same externalId on different domain!
      sku: 'SKP-1228',
      name: 'Ardbeg 10 Year Old 750ml',
      currentPrice: 899,
      regularPrice: 999,
      salePrice: 899,
      isOnSale: true,
      isInStock: true,
      permalink: 'https://skpondemand.co.za/product/ardbeg-10/',
      matchedProduct: prod1Id,
      marketPosition: 'gs_expensive',
      lastScrapedAt: new Date('2026-12-08T04:05:00Z'),
    },
  ];

  Product.find = () => ({
    select() { return this; },
    lean: async () => mockProducts,
  });

  CompetitorPriceTrack.find = (query) => ({
    lean: async () =>
      mockTracks.filter((t) => (!query.competitor ? true : t.competitor === query.competitor)),
  });

  let capturedMonthlyQuery = null;
  CompetitorMonthlySummary.find = (q) => {
    capturedMonthlyQuery = q;
    return {
      populate() { return this; },
      sort() { return this; },
      skip() { return this; },
      limit() { return this; },
      lean: async () => [
        {
          _id: 'm1',
          productName: 'Ardbeg 10 Year Old 750ml',
          competitorName: q.competitorName || "Solly Kramer's Parkhurst",
          month: '2026-12',
          monthStartPrice: 999,
          monthEndPrice: 899,
          averagePrice: 949,
          minPrice: 899,
          maxPrice: 999,
          netMonthlyDriftZar: -100,
          netMonthlyDriftPercent: -10,
          priceChangeCount: 1,
          stockAvailabilityPercent: 100,
        },
      ],
    };
  };
  CompetitorMonthlySummary.countDocuments = async () => 1;
  CompetitorMonthlySummary.distinct = async () => ['2026-12'];

  try {
    // 1. All Competitors view
    const allRes = createMockRes();
    await crmCompetitorPriceController.getCompetitorPrices({ query: { competitor: 'all' } }, allRes);
    assert.equal(allRes.statusCode, 200);
    assert.equal(allRes.body.items.length, 2);

    const ardbeg = allRes.body.items.find((i) => i.id === 'GS-1');
    assert.equal(ardbeg.competitorMatches.ngf.matched, true);
    assert.equal(ardbeg.competitorMatches.ngf.currentPrice, 1000);
    assert.equal(ardbeg.competitorMatches.solly_kramers.matched, true);
    assert.equal(ardbeg.competitorMatches.solly_kramers.currentPrice, 899);
    // Because Solly Kramer's is R899 vs GS R950, aggregate position reflects undercut risk
    assert.equal(ardbeg.marketPosition, 'gs_expensive');
    assert.equal(ardbeg.competitorPrice, 899);

    const kanonkop = allRes.body.items.find((i) => i.id === 'GS-2');
    assert.equal(kanonkop.hasCompetitorMatch, false);
    assert.equal(kanonkop.marketPosition, 'not_listed');

    // 2. Single competitor view: Solly Kramer's only
    const skpRes = createMockRes();
    await crmCompetitorPriceController.getCompetitorPrices({ query: { competitor: 'solly_kramers' } }, skpRes);
    assert.equal(skpRes.statusCode, 200);
    assert.equal(skpRes.body.competitorFilter, 'solly_kramers');
    const ardbegSkp = skpRes.body.items.find((i) => i.id === 'GS-1');
    assert.equal(ardbegSkp.competitor, "Solly Kramer's Parkhurst");
    assert.equal(ardbegSkp.competitorPrice, 899);

    // 3. Summary endpoint with per-competitor breakdown
    const sumRes = createMockRes();
    await crmCompetitorPriceController.getCompetitorPriceSummary({ query: { competitor: 'all' } }, sumRes);
    assert.equal(sumRes.statusCode, 200);
    assert.equal(sumRes.body.summary.totalTracked, 2);
    assert.equal(sumRes.body.summary.matchedCount, 1);
    assert.equal(sumRes.body.summary.notListedCount, 1);
    assert.equal(sumRes.body.summary.byCompetitor.ngf.gsCheaperCount, 1);
    assert.equal(sumRes.body.summary.byCompetitor.solly_kramers.gsExpensiveCount, 1);
    assert.equal(sumRes.body.summary.byCompetitor.solly_kramers.onSaleCount, 1);

    // 4. Monthly filter scopes to competitorName
    const monthRes = createMockRes();
    await crmCompetitorPriceController.getMonthlyPriceSummary(
      { query: { month: '2026-12', competitor: 'solly_kramers' } },
      monthRes
    );
    assert.equal(monthRes.statusCode, 200);
    assert.equal(capturedMonthlyQuery.competitorName, "Solly Kramer's Parkhurst");
  } finally {
    Product.find = origProductFind;
    CompetitorPriceTrack.find = origTrackFind;
    CompetitorMonthlySummary.find = origMonthlyFind;
    CompetitorMonthlySummary.countDocuments = origMonthlyCount;
    CompetitorMonthlySummary.distinct = origMonthlyDistinct;
  }
});
