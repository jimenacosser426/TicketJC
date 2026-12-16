const { readJson } = require('../services/jsonStore');

function normalizeText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

async function listGuides(req, res, next) {
  try {
    const guides = await readJson('guides.json', []);
    const queryNorm = normalizeText(req.query.q || '');

    const filtered = queryNorm
      ? guides.filter((guide) => {
          const stepsText = Array.isArray(guide.steps) ? guide.steps.join(' ') : '';
          const haystack = normalizeText(
            `${guide.title} ${guide.summary} ${guide.category} ${stepsText}`
          );
          return haystack.includes(queryNorm);
        })
      : guides;

    res.status(200).json({ guides: filtered });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listGuides
};