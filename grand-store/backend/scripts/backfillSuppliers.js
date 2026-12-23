/**
 * Backfill internal supplierName & supplierUrl fields on internal (vendorId: null) products.
 *
 * DRY-RUN by default (no DB writes):
 *   node scripts/backfillSuppliers.js
 *
 * Apply writes to MongoDB:
 *   node scripts/backfillSuppliers.js --apply
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const Product = require('../models/Product');
const { inferSupplier } = require('../utils/supplierHelper');

async function main() {
  const apply = process.argv.includes('--apply');
  await mongoose.connect(process.env.MONGO_URI);

  const products = await Product.find({ vendorId: null, isCatalogDuplicate: { $ne: true } })
    .select('_id id name brand vendorId supplierName supplierUrl sourceUrl sourceWorkbooks imageSource imageSourceUrl')
    .lean();

  const summary = {};
  const ops = [];

  for (const p of products) {
    const { supplierName, supplierUrl } = inferSupplier(p, null);
    summary[supplierName] = (summary[supplierName] || 0) + 1;

    if (!p.supplierName || p.supplierName !== supplierName || (!p.supplierUrl && supplierUrl)) {
      ops.push({
        updateOne: {
          filter: { _id: p._id },
          update: {
            $set: {
              supplierName,
              ...(supplierUrl ? { supplierUrl } : {}),
            },
          },
        },
      });
    }
  }

  console.log(JSON.stringify({
    mode: apply ? 'APPLY' : 'DRY_RUN',
    totalInternalProducts: products.length,
    pendingUpdates: ops.length,
    summary,
  }, null, 2));

  if (apply && ops.length) {
    const res = await Product.bulkWrite(ops, { ordered: false });
    console.log('Bulk write result:', {
      matchedCount: res.matchedCount,
      modifiedCount: res.modifiedCount,
    });
  } else if (!apply) {
    console.log('\nDry-run only. Re-run with --apply to write supplierName/supplierUrl to MongoDB.');
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
