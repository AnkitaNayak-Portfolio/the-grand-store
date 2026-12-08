const CompetitorPriceTrack = require('../../models/CompetitorPriceTrack');
const CompetitorMonthlySummary = require('../../models/CompetitorMonthlySummary');
const Product = require('../../models/Product');
const ngfScraperService = require('../../services/ngfScraperService');

const {
  COMPETITORS,
  resolveCompetitorFilter,
  getConfiguredCompetitors,
  computeMarketPosition,
  parsePrice,
} = ngfScraperService;

/**
 * Resolves a track's configured competitor metadata entry (defaults to NGF).
 */
function findCompetitorConfig(competitorName) {
  const norm = String(competitorName || 'Norman Goodfellows').trim().toLowerCase();
  return (
    COMPETITORS.find((c) => c.name.toLowerCase() === norm || c.key === norm) ||
    COMPETITORS[0]
  );
}

/**
 * Normalizes a single CompetitorPriceTrack record into a comparison snapshot against gsPrice.
 */
function buildMatchSnapshot(track, gsPrice) {
  const cfg = findCompetitorConfig(track.competitor);
  const compPrice = Number(track.currentPrice || 0);
  const varianceAmountZar = Math.round((gsPrice - compPrice) * 100) / 100;
  const variancePercent =
    compPrice > 0 ? Math.round(((gsPrice - compPrice) / compPrice) * 1000) / 10 : 0;
  const marketPosition = computeMarketPosition(gsPrice, compPrice, track.isInStock);

  return {
    matched: true,
    competitorKey: cfg.key,
    competitorName: cfg.name,
    shortName: cfg.shortName,
    trackId: track._id,
    sku: track.sku || '',
    name: track.name,
    currentPrice: compPrice,
    regularPrice: track.regularPrice || null,
    salePrice: track.salePrice || null,
    isOnSale: Boolean(track.isOnSale),
    isInStock: Boolean(track.isInStock),
    permalink: track.permalink || '',
    imageUrl: track.imageUrl || '',
    varianceAmountZar,
    variancePercent,
    marketPosition,
    lastScrapedAt: track.lastScrapedAt || null,
  };
}

/**
 * Computes product-level benchmark metrics & per-competitor map for one Grand Store product.
 */
function summarizeProductCompetition(trackMapForProduct, gsPrice, selectedComp) {
  const competitorMatches = {};
  const matchedSnapshots = [];

  const relevantConfigs = selectedComp ? [selectedComp] : COMPETITORS;
  for (const cfg of relevantConfigs) {
    const track = trackMapForProduct?.get(cfg.key) || null;
    if (track) {
      const snap = buildMatchSnapshot(track, gsPrice);
      competitorMatches[cfg.key] = snap;
      matchedSnapshots.push(snap);
    } else {
      competitorMatches[cfg.key] = {
        matched: false,
        competitorKey: cfg.key,
        competitorName: cfg.name,
        shortName: cfg.shortName,
      };
    }
  }

  if (matchedSnapshots.length === 0) {
    return {
      competitorMatches,
      hasCompetitorMatch: false,
      primaryMatch: null,
      marketPosition: 'not_listed',
    };
  }

  const inStockMatches = matchedSnapshots.filter((m) => m.isInStock);
  const poolForLowest = inStockMatches.length > 0 ? inStockMatches : matchedSnapshots;
  const primaryMatch = poolForLowest.reduce((best, cur) =>
    cur.currentPrice < best.currentPrice ? cur : best
  );

  let marketPosition = primaryMatch.marketPosition;
  if (!selectedComp) {
    if (inStockMatches.length === 0) {
      marketPosition = 'competitor_out_of_stock';
    } else if (inStockMatches.some((m) => m.varianceAmountZar > 2)) {
      marketPosition = 'gs_expensive';
    } else if (inStockMatches.every((m) => m.varianceAmountZar < -2)) {
      marketPosition = 'gs_cheaper';
    } else {
      marketPosition = 'price_matched';
    }
  }

  return {
    competitorMatches,
    hasCompetitorMatch: true,
    primaryMatch,
    marketPosition,
  };
}

/**
 * Groups matched CompetitorPriceTrack records by productId -> Map<competitorKey, track>.
 */
function groupTracksByProduct(tracks) {
  const grouped = new Map();
  for (const t of tracks) {
    if (!t.matchedProduct) continue;
    const pid = t.matchedProduct.toString();
    const cfg = findCompetitorConfig(t.competitor);
    if (!grouped.has(pid)) grouped.set(pid, new Map());
    grouped.get(pid).set(cfg.key, t);
  }
  return grouped;
}

/**
 * Get paginated competitor price tracking matrix with filters.
 * Anchored on Grand Store Retail Products (supporting NGF + Solly Kramer's).
 */
exports.getCompetitorPrices = async (req, res) => {
  try {
    const {
      competitor = 'all',
      position,
      search,
      category,
      page = 1,
      limit = 40,
      sortBy = 'name',
      sortOrder = 'asc',
    } = req.query;

    const selectedComp = resolveCompetitorFilter(competitor);

    const productQuery = { isCatalogDuplicate: { $ne: true } };
    if (category && category !== 'all') {
      productQuery.category = { $regex: category, $options: 'i' };
    }
    if (search && search.trim()) {
      const q = search.trim();
      productQuery.$or = [
        { name: { $regex: q, $options: 'i' } },
        { brand: { $regex: q, $options: 'i' } },
        { id: { $regex: q, $options: 'i' } },
        { sku: { $regex: q, $options: 'i' } },
        { category: { $regex: q, $options: 'i' } },
      ];
    }

    const trackQuery = { matchedProduct: { $ne: null } };
    if (selectedComp) {
      trackQuery.competitor = selectedComp.name;
    }

    const [allGsProducts, allTracks] = await Promise.all([
      Product.find(productQuery).select('name price brand category stock image images id sku').lean(),
      CompetitorPriceTrack.find(trackQuery).lean(),
    ]);

    const groupedTracks = groupTracksByProduct(allTracks);
    const defaultCfg = selectedComp || COMPETITORS[0];

    let matrix = allGsProducts.map((p) => {
      const gsPrice = parsePrice(p.price);
      const {
        competitorMatches,
        hasCompetitorMatch,
        primaryMatch,
        marketPosition,
      } = summarizeProductCompetition(groupedTracks.get(p._id.toString()), gsPrice, selectedComp);

      const anyOnSale = Object.values(competitorMatches).some((m) => m.matched && m.isOnSale);

      return {
        _id: p._id,
        id: p.id,
        name: p.name,
        brand: p.brand || '',
        category: p.category || 'Spirits & Wine',
        image: p.image || (Array.isArray(p.images) && p.images[0]) || '',
        stock: p.stock || 0,
        grandStorePrice: gsPrice,

        // Primary / Benchmark Competitor fields (backward-compatible)
        competitorTrackId: primaryMatch?.trackId || null,
        hasCompetitorMatch,
        competitor: primaryMatch?.competitorName || defaultCfg.name,
        competitorKey: primaryMatch?.competitorKey || defaultCfg.key,
        competitorName: primaryMatch ? primaryMatch.name : `Not listed on ${selectedComp ? selectedComp.shortName : 'competitors'}`,
        competitorSku: primaryMatch?.sku || '',
        competitorPrice: primaryMatch ? primaryMatch.currentPrice : null,
        competitorRegularPrice: primaryMatch?.regularPrice || null,
        competitorSalePrice: primaryMatch?.salePrice || null,
        competitorInStock: primaryMatch ? primaryMatch.isInStock : null,
        competitorOnSale: anyOnSale,
        competitorPermalink: primaryMatch?.permalink || `${defaultCfg.baseUrl}/?s=${encodeURIComponent(p.name)}`,
        competitorImageUrl: primaryMatch?.imageUrl || '',
        varianceAmountZar: primaryMatch ? primaryMatch.varianceAmountZar : 0,
        variancePercent: primaryMatch ? primaryMatch.variancePercent : 0,
        marketPosition,
        lastScrapedAt: primaryMatch?.lastScrapedAt || null,

        // Multi-competitor breakdown keyed by competitorKey ('ngf', 'solly_kramers')
        competitorMatches,
      };
    });

    if (position && position !== 'all') {
      if (position === 'matched') {
        matrix = matrix.filter((m) => m.hasCompetitorMatch);
      } else if (position === 'gs_cheaper') {
        matrix = matrix.filter((m) => m.hasCompetitorMatch && m.marketPosition === 'gs_cheaper');
      } else if (position === 'gs_expensive') {
        matrix = matrix.filter((m) => m.hasCompetitorMatch && m.marketPosition === 'gs_expensive');
      } else if (position === 'price_matched') {
        matrix = matrix.filter((m) => m.hasCompetitorMatch && m.marketPosition === 'price_matched');
      } else if (position === 'on_sale') {
        matrix = matrix.filter((m) => m.hasCompetitorMatch && m.competitorOnSale);
      } else if (position === 'out_of_stock') {
        matrix = matrix.filter((m) => m.hasCompetitorMatch && m.marketPosition === 'competitor_out_of_stock');
      } else if (position === 'not_listed') {
        matrix = matrix.filter((m) => !m.hasCompetitorMatch);
      }
    }

    if (sortBy === 'variance') {
      matrix.sort((a, b) =>
        sortOrder === 'asc'
          ? a.varianceAmountZar - b.varianceAmountZar
          : b.varianceAmountZar - a.varianceAmountZar
      );
    } else if (sortBy === 'price') {
      matrix.sort((a, b) =>
        sortOrder === 'asc'
          ? a.grandStorePrice - b.grandStorePrice
          : b.grandStorePrice - a.grandStorePrice
      );
    } else {
      matrix.sort((a, b) =>
        sortOrder === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
      );
    }

    const total = matrix.length;
    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 40, 1), 200);
    const skip = (pageNum - 1) * limitNum;
    const paginatedItems = matrix.slice(skip, skip + limitNum);

    return res.status(200).json({
      success: true,
      count: paginatedItems.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1,
      competitorFilter: selectedComp ? selectedComp.key : 'all',
      competitors: getConfiguredCompetitors(),
      items: paginatedItems,
    });
  } catch (error) {
    console.error('Error fetching competitor prices:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve competitor price tracking data' });
  }
};

/**
 * Get executive summary & KPI indicators for competitor tracking (filtered or aggregated).
 */
exports.getCompetitorPriceSummary = async (req, res) => {
  try {
    const { competitor = 'all' } = req.query || {};
    const selectedComp = resolveCompetitorFilter(competitor);

    const trackQuery = { matchedProduct: { $ne: null } };
    if (selectedComp) {
      trackQuery.competitor = selectedComp.name;
    }

    const [allProducts, tracks] = await Promise.all([
      Product.find({ isCatalogDuplicate: { $ne: true } }).select('_id price').lean(),
      CompetitorPriceTrack.find(trackQuery).lean(),
    ]);

    const groupedTracks = groupTracksByProduct(tracks);

    let matchedCount = 0;
    let gsCheaperCount = 0;
    let gsExpensiveCount = 0;
    let priceMatchedCount = 0;
    let competitorOosCount = 0;
    let onSaleCount = 0;
    let latestScraped = null;

    const byCompetitor = {};
    for (const cfg of COMPETITORS) {
      byCompetitor[cfg.key] = {
        key: cfg.key,
        name: cfg.name,
        shortName: cfg.shortName,
        matchedCount: 0,
        gsCheaperCount: 0,
        gsExpensiveCount: 0,
        priceMatchedCount: 0,
        competitorOosCount: 0,
        onSaleCount: 0,
        lastScrapedAt: null,
      };
    }

    for (const t of tracks) {
      const cfg = findCompetitorConfig(t.competitor);
      const bucket = byCompetitor[cfg.key];
      if (!bucket) continue;
      bucket.matchedCount++;
      if (t.marketPosition === 'gs_cheaper') bucket.gsCheaperCount++;
      if (t.marketPosition === 'gs_expensive') bucket.gsExpensiveCount++;
      if (t.marketPosition === 'price_matched') bucket.priceMatchedCount++;
      if (t.isInStock === false || t.marketPosition === 'competitor_out_of_stock') bucket.competitorOosCount++;
      if (t.isOnSale) bucket.onSaleCount++;
      if (t.lastScrapedAt && (!bucket.lastScrapedAt || new Date(t.lastScrapedAt) > new Date(bucket.lastScrapedAt))) {
        bucket.lastScrapedAt = t.lastScrapedAt;
      }
      if (t.lastScrapedAt && (!latestScraped || new Date(t.lastScrapedAt) > new Date(latestScraped))) {
        latestScraped = t.lastScrapedAt;
      }
    }

    for (const p of allProducts) {
      const gsPrice = parsePrice(p.price);
      const { competitorMatches, hasCompetitorMatch, marketPosition } = summarizeProductCompetition(
        groupedTracks.get(p._id.toString()),
        gsPrice,
        selectedComp
      );
      if (!hasCompetitorMatch) continue;
      matchedCount++;
      if (marketPosition === 'gs_cheaper') gsCheaperCount++;
      else if (marketPosition === 'gs_expensive') gsExpensiveCount++;
      else if (marketPosition === 'price_matched') priceMatchedCount++;
      else if (marketPosition === 'competitor_out_of_stock') competitorOosCount++;
      if (Object.values(competitorMatches).some((m) => m.matched && m.isOnSale)) {
        onSaleCount++;
      }
    }

    const totalTracked = allProducts.length;
    const notListedCount = Math.max(0, totalTracked - matchedCount);

    return res.status(200).json({
      success: true,
      competitors: getConfiguredCompetitors(),
      summary: {
        totalTracked,
        matchedCount,
        notListedCount,
        gsCheaperCount,
        gsExpensiveCount,
        priceMatchedCount,
        competitorOosCount,
        onSaleCount,
        lastScrapedAt: latestScraped,
        byCompetitor,
      },
    });
  } catch (error) {
    console.error('Error fetching competitor price summary:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve price intelligence summary' });
  }
};

/**
 * Get Monthly Price Summary table and historical drift analytics
 */
exports.getMonthlyPriceSummary = async (req, res) => {
  try {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const { month = currentMonth, competitor = 'all', search, page = 1, limit = 50 } = req.query;

    const query = { month, productId: { $ne: null } };
    const selectedComp = resolveCompetitorFilter(competitor);
    if (selectedComp) {
      query.competitorName = selectedComp.name;
    }

    if (search && search.trim()) {
      query.productName = { $regex: search.trim(), $options: 'i' };
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const skip = (pageNum - 1) * limitNum;

    const [items, total, distinctMonths] = await Promise.all([
      CompetitorMonthlySummary.find(query)
        .populate({
          path: 'competitorTrackId',
          select: 'competitor sku currentPrice regularPrice salePrice imageUrl permalink isInStock',
        })
        .populate('productId', 'name price image stock sku')
        .sort({ netMonthlyDriftZar: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      CompetitorMonthlySummary.countDocuments(query),
      CompetitorMonthlySummary.distinct('month'),
    ]);

    const availableMonths = (distinctMonths.length > 0 ? distinctMonths : [currentMonth]).sort().reverse();

    return res.status(200).json({
      success: true,
      month,
      count: items.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1,
      availableMonths,
      items,
    });
  } catch (error) {
    console.error('Error fetching monthly price summary:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve monthly price summary' });
  }
};

/**
 * Manually trigger on-demand sync of Grand Store retail catalog against selected or all competitors
 */
exports.triggerManualSync = async (req, res) => {
  try {
    const competitor = req.body?.competitor || req.query?.competitor || 'all';
    const result = await ngfScraperService.syncGrandStoreRetailProducts({ competitor });

    const label = Array.isArray(result.competitorsSynced) && result.competitorsSynced.length > 0
      ? result.competitorsSynced.join(' + ')
      : 'competitors';

    return res.status(200).json({
      success: true,
      message: `Completed sync with ${label}: ${result.totalRetailProducts} retail products scanned, ${result.matchedCount} matched, ${result.priceChangeCount} price changes detected.`,
      result,
    });
  } catch (error) {
    console.error('Error triggering competitor sync:', error);
    return res.status(500).json({ success: false, message: 'Competitor price synchronization failed: ' + error.message });
  }
};

/**
 * Manually match / link a competitor track product to a Grand Store product
 */
exports.manualMatchProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const { productId } = req.body;

    const trackItem = await CompetitorPriceTrack.findById(id);
    if (!trackItem) {
      return res.status(404).json({ success: false, message: 'Tracked competitor product not found' });
    }

    if (!productId) {
      trackItem.matchedProduct = null;
      trackItem.matchedProductName = '';
      trackItem.matchConfidence = 'unmatched';
      trackItem.grandStorePrice = 0;
      trackItem.varianceAmountZar = 0;
      trackItem.variancePercent = 0;
      trackItem.marketPosition = 'unmatched';
      await trackItem.save();
      return res.status(200).json({ success: true, message: 'Product unlinked', item: trackItem });
    }

    const gsProduct = await Product.findById(productId);
    if (!gsProduct) {
      return res.status(404).json({ success: false, message: 'Grand Store product not found' });
    }

    const gsPrice = parsePrice(gsProduct.price);
    const variance = gsPrice - trackItem.currentPrice;
    const variancePct = trackItem.currentPrice > 0 ? (variance / trackItem.currentPrice) * 100 : 0;
    const marketPosition = computeMarketPosition(gsPrice, trackItem.currentPrice, trackItem.isInStock);

    trackItem.matchedProduct = gsProduct._id;
    trackItem.matchedProductName = gsProduct.name;
    trackItem.matchConfidence = 'manual_verified';
    trackItem.grandStorePrice = gsPrice;
    trackItem.varianceAmountZar = Math.round(variance * 100) / 100;
    trackItem.variancePercent = Math.round(variancePct * 10) / 10;
    trackItem.marketPosition = marketPosition;

    await trackItem.save();

    return res.status(200).json({
      success: true,
      message: `Successfully linked to "${gsProduct.name}"`,
      item: trackItem,
    });
  } catch (error) {
    console.error('Error linking product:', error);
    return res.status(500).json({ success: false, message: 'Failed to link product' });
  }
};
