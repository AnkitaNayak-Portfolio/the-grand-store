const axios = require('axios');

const PUDO_GUEST_LOCKERS_URL = 'https://api-pudo.co.za/api/v1/guest/lockers-data';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const LOCKERS_CACHE_MS = 15 * 60 * 1000;

let lockerNetworkCache = { expiresAt: 0, lockers: [] };

const cleanText = (value) => String(value || '').trim();

const normaliseText = (value) => cleanText(value)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const calculateDistanceKm = (origin, locker) => {
  const lockerLat = Number(locker.latitude ?? locker.lat);
  const lockerLng = Number(locker.longitude ?? locker.lng);
  if (!Number.isFinite(lockerLat) || !Number.isFinite(lockerLng)) return null;

  const toRadians = (degrees) => degrees * (Math.PI / 180);
  const latDelta = toRadians(lockerLat - origin.lat);
  const lngDelta = toRadians(lockerLng - origin.lng);
  const originLat = toRadians(origin.lat);
  const destinationLat = toRadians(lockerLat);
  const haversine = Math.sin(latDelta / 2) ** 2
    + Math.cos(originLat) * Math.cos(destinationLat) * Math.sin(lngDelta / 2) ** 2;

  return Number((6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))).toFixed(1));
};

const getPublicLockers = async () => {
  if (lockerNetworkCache.expiresAt > Date.now() && lockerNetworkCache.lockers.length > 0) {
    return lockerNetworkCache.lockers;
  }

  const response = await axios.get(PUDO_GUEST_LOCKERS_URL, { timeout: 10000 });
  const rawList = Array.isArray(response.data)
    ? response.data
    : (response.data?.data || response.data?.lockers || []);

  // Keep only online 24/7 PUDO Smart Lockers
  const activeLockers = rawList.filter((item) => {
    const statusOk = !item.status || String(item.status).toLowerCase() === 'online';
    const typeName = String(item.type?.name || '').toLowerCase();
    return statusOk && typeName === 'locker';
  });

  if (activeLockers.length > 0) {
    lockerNetworkCache = { expiresAt: Date.now() + LOCKERS_CACHE_MS, lockers: activeLockers };
  }

  return activeLockers;
};

const resolveCoordinates = async ({ lat, lng, city, search }) => {
  const numericLat = Number(lat);
  const numericLng = Number(lng);
  const hasCoordinates = lat !== null && lat !== undefined && lat !== ''
    && lng !== null && lng !== undefined && lng !== ''
    && Number.isFinite(numericLat) && Number.isFinite(numericLng);
  if (hasCoordinates) {
    return { lat: numericLat, lng: numericLng };
  }

  const query = cleanText(city || search);
  if (query) {
    try {
      const response = await axios.get(NOMINATIM_SEARCH_URL, {
        params: {
          q: `${query}, South Africa`,
          format: 'json',
          limit: 1,
          countrycodes: 'za'
        },
        headers: { 'User-Agent': 'GrandStoreApp/1.0 (checkout locker locator)' },
        timeout: 6000
      });
      const result = Array.isArray(response.data) ? response.data[0] : null;
      if (result && result.lat && result.lon) {
        return { lat: Number(result.lat), lng: Number(result.lon) };
      }
    } catch (err) {
      // Fallback safely to default South Africa coordinates
    }
  }

  return { lat: -26.2041, lng: 28.0473 };
};

const lockerMatchesCity = (locker, city) => {
  const wantedCity = normaliseText(city);
  if (!wantedCity) return false;

  const explicitCity = normaliseText(locker.city);
  const explicitSuburb = normaliseText(locker.suburb);
  if (explicitCity === wantedCity || explicitSuburb === wantedCity) return true;
  if (explicitCity) {
    if (wantedCity.length >= 4 && (explicitCity.includes(wantedCity) || wantedCity.includes(explicitCity))) {
      return true;
    }
    return false;
  }

  const searchable = normaliseText([locker.name, locker.address].filter(Boolean).join(' '));
  return searchable.includes(wantedCity);
};

const lockerMatchesSearch = (locker, searchQuery) => {
  const normalisedQuery = normaliseText(searchQuery);
  if (!normalisedQuery) return true;
  const tokens = normalisedQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;

  const searchable = normaliseText([
    locker.code,
    locker.name,
    locker.address,
    locker.landmark,
    locker.suburb,
    locker.city,
    locker.province,
    locker.postalCode
  ].filter(Boolean).join(' '));

  return tokens.every((token) => searchable.includes(token));
};

const normalisePublicLocker = (item, index, coordinates, selectedCity) => {
  const rawName = cleanText(item.name) || 'Smart Locker';
  const name = /^pudo\b/i.test(rawName) ? rawName : `PUDO Locker - ${rawName}`;
  const address = cleanText(item.address || item.detailed_address?.formatted_address);
  const city = cleanText(item.detailed_address?.locality || item.place?.town);
  const suburb = cleanText(item.detailed_address?.sublocality);
  const province = cleanText(item.detailed_address?.province);
  const postalCode = cleanText(item.detailed_address?.postal_code || item.place?.postalCode || address.match(/\b\d{4}\b/)?.[0]);
  const lat = Number(item.latitude);
  const lng = Number(item.longitude);
  const boxes = Array.isArray(item.lstTypesBoxes) && item.lstTypesBoxes.length > 0
    ? item.lstTypesBoxes.map((b) => cleanText(b.name).replace(/^V\d+-/i, '')).filter(Boolean)
    : ['XS', 'S', 'M', 'L', 'XL'];

  const locker = {
    id: cleanText(item.code) || `pudo-${index}`,
    code: cleanText(item.code),
    name,
    provider: 'tcg-locker',
    address,
    landmark: cleanText(item.landmark),
    suburb,
    city,
    province,
    postalCode,
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
    distance: calculateDistanceKm(coordinates, item),
    hours: '24/7 Access',
    availableSizes: boxes
  };

  const isInSelectedCity = lockerMatchesCity(locker, selectedCity);
  return {
    ...locker,
    isInSelectedCity
  };
};

const findPublicPudoLockers = async ({ city, search, lat, lng, limit = 50 }) => {
  const coordinates = await resolveCoordinates({ lat, lng, city, search });
  const rawLockers = await getPublicLockers();
  const maxLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const cleanSearch = cleanText(search);
  const cleanCity = cleanText(city);

  const allLockers = rawLockers
    .map((item, index) => normalisePublicLocker(item, index, coordinates, cleanCity))
    .filter((locker) => locker.name || locker.address)
    .sort((left, right) => (left.distance ?? Number.MAX_SAFE_INTEGER) - (right.distance ?? Number.MAX_SAFE_INTEGER));

  if (cleanSearch) {
    const normSearch = normaliseText(cleanSearch);
    const matched = allLockers
      .filter((locker) => lockerMatchesSearch(locker, cleanSearch))
      .sort((left, right) => {
        const leftNameHit = normaliseText(left.name).includes(normSearch) ? 0 : 1;
        const rightNameHit = normaliseText(right.name).includes(normSearch) ? 0 : 1;
        if (leftNameHit !== rightNameHit) return leftNameHit - rightNameHit;
        const leftCityHit = left.isInSelectedCity ? 0 : 1;
        const rightCityHit = right.isInSelectedCity ? 0 : 1;
        if (leftCityHit !== rightCityHit) return leftCityHit - rightCityHit;
        return (left.distance ?? Number.MAX_SAFE_INTEGER) - (right.distance ?? Number.MAX_SAFE_INTEGER);
      });

    return {
      source: 'pudo_public_api',
      lockers: matched.slice(0, maxLimit),
      count: matched.length,
      searchQuery: cleanSearch
    };
  }

  const cityMatches = cleanCity ? allLockers.filter((locker) => locker.isInSelectedCity) : [];
  let resultLockers;
  if (cityMatches.length > 0) {
    const nearby = cityMatches.length < maxLimit
      ? allLockers.filter((locker) => !locker.isInSelectedCity && (locker.distance === null || locker.distance <= 35))
      : [];
    resultLockers = [...cityMatches, ...nearby].slice(0, maxLimit);
  } else {
    resultLockers = allLockers.slice(0, maxLimit);
  }

  return {
    source: 'pudo_public_api',
    lockers: resultLockers,
    count: resultLockers.length,
    searchQuery: cleanCity
  };
};

module.exports = {
  findPublicPudoLockers,
  lockerMatchesCity,
  lockerMatchesSearch,
  normalisePublicLocker
};
