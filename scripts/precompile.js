const fs = require('fs');
const path = require('path');
const { buildCache } = require('../dist/builder');

// Generate the per-entity schema cache for each Default endpoint node from its
// bundled swagger, so the node loads instantly without a network fetch or 3MB parse.
const nodes = ['ACM_Default_24_200_001', 'ACM_Default_25_200_001'];

for (const dir of nodes) {
  const swaggerPath = path.join(__dirname, '..', 'src', 'nodes', dir, 'swagger.json');
  const cache = buildCache(JSON.parse(fs.readFileSync(swaggerPath, 'utf8')));
  const outDir = path.join(__dirname, '..', 'dist', 'nodes', dir);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'cache.json'), JSON.stringify(cache));
  console.log(`precompiled ${dir}: ${cache.resources.length} resources`);
}
