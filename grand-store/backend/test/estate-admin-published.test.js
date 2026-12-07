const test = require('node:test');
const assert = require('node:assert/strict');

const EstateProfile = require('../models/EstateProfile');
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const { getCache, setCache, clearCache } = require('../utils/cache');
const estateController = require('../controllers/estateController');
const estateRoutes = require('../routes/estateRoutes');

const createMockRes = () => {
  const res = {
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
  };
  return res;
};

test('listPublishedEstatesForAdmin filters published estates and enriches vendor and product counts', async () => {
  const originalEstateFind = EstateProfile.find;
  const originalVendorFind = Vendor.find;
  const originalProductAggregate = Product.aggregate;

  let capturedEstateQuery = null;
  const vendorUser1 = '6ac8a1fababfb88040d86bed';
  const vendorUser2 = '6ace252b51043043cbc39141';

  EstateProfile.find = (query) => {
    capturedEstateQuery = query;
    return {
      select() { return this; },
      populate() { return this; },
      sort() { return this; },
      lean: async () => [
        {
          _id: 'est_1',
          slug: 'franschhoek-valley-reserve',
          estateName: 'Franschhoek Valley Reserve',
          region: 'Franschhoek, Western Cape',
          country: 'South Africa',
          tagline: 'Bespoke handcrafted terroir',
          vendorId: { _id: vendorUser1, name: 'Ankita Nayak', email: 'nayakankita361@gmail.com' },
        },
        {
          _id: 'est_2',
          slug: 'bruno-andreu',
          estateName: 'Bruno Andreu',
          region: 'Montblanc, Languedoc',
          country: 'France',
          tagline: 'Emotion in Every Glass',
          vendorId: { _id: vendorUser2, name: 'Bruno', email: 'bruno@brunoandreu.com' },
        },
      ],
    };
  };

  Vendor.find = () => ({
    select() { return this; },
    lean: async () => [
      {
        _id: 'vdoc_2',
        userId: vendorUser2,
        businessInfo: { legalName: 'Maison Bruno Andreu SAS', tradingName: 'Bruno Andreu' },
        vendorType: 'international',
        status: 'approved',
        exportProfile: { approvalStatus: 'approved' },
      },
    ],
  });

  Product.aggregate = async () => [{ _id: vendorUser2, count: 35 }];

  try {
    const res = createMockRes();
    await estateController.listPublishedEstatesForAdmin({}, res);

    assert.deepEqual(capturedEstateQuery, { isPublished: true });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 2);

    assert.equal(res.body[0].slug, 'franschhoek-valley-reserve');
    assert.equal(res.body[0].legalName, 'Franschhoek Valley Reserve');
    assert.equal(res.body[0].productsCount, 0);
    assert.equal(res.body[0].exportReady, false);
    assert.equal(res.body[0].exportStatus, 'not_applied');

    assert.equal(res.body[1].slug, 'bruno-andreu');
    assert.equal(res.body[1].legalName, 'Maison Bruno Andreu SAS');
    assert.equal(res.body[1].vendorDocId, 'vdoc_2');
    assert.equal(res.body[1].productsCount, 35);
    assert.equal(res.body[1].exportReady, true);
    assert.equal(res.body[1].exportStatus, 'approved');
  } finally {
    EstateProfile.find = originalEstateFind;
    Vendor.find = originalVendorFind;
    Product.aggregate = originalProductAggregate;
  }
});

test('togglePublish and upsertMyProfile clear estates_published cache', async () => {
  const originalFindOne = EstateProfile.findOne;
  const originalFindOneAndUpdate = EstateProfile.findOneAndUpdate;

  EstateProfile.findOne = async () => ({
    isPublished: false,
    async save() {},
  });
  EstateProfile.findOneAndUpdate = async () => ({
    estateName: 'Updated Estate',
    slug: 'updated-estate',
    isPublished: true,
  });

  try {
    setCache('estates_published', [{ slug: 'stale' }], 300);
    assert.ok(getCache('estates_published'));

    const res1 = createMockRes();
    await estateController.togglePublish({ user: { _id: '6ac8a1fababfb88040d86bed' } }, res1);
    assert.equal(res1.body.isPublished, true);
    assert.equal(getCache('estates_published'), null);

    setCache('estates_published', [{ slug: 'stale-2' }], 300);
    assert.ok(getCache('estates_published'));

    const res2 = createMockRes();
    await estateController.upsertMyProfile(
      { user: { _id: '6ac8a1fababfb88040d86bed' }, body: { tagline: 'New tagline' } },
      res2
    );
    assert.equal(res2.statusCode, 200);
    assert.equal(getCache('estates_published'), null);
  } finally {
    EstateProfile.findOne = originalFindOne;
    EstateProfile.findOneAndUpdate = originalFindOneAndUpdate;
    clearCache('estates_published');
  }
});

test('estateRoutes registers GET /admin/published before GET /:slug wildcard', () => {
  const getPaths = estateRoutes.stack
    .filter((layer) => layer.route && layer.route.methods?.get)
    .map((layer) => layer.route.path);

  const adminIdx = getPaths.indexOf('/admin/published');
  const slugIdx = getPaths.indexOf('/:slug');

  assert.ok(adminIdx !== -1, 'GET /admin/published route should exist');
  assert.ok(slugIdx !== -1, 'GET /:slug route should exist');
  assert.ok(adminIdx < slugIdx, 'GET /admin/published must appear before GET /:slug');
});
