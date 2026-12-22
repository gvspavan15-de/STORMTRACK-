import test from 'node:test';
import assert from 'node:assert';

// Test exact weather risk rules & load rules implementation
function calculateRisk(wind: number, rain: number, snow: number, load: number) {
  let windRisk = 'LOW';
  if (wind >= 55) windRisk = 'NO TRAVEL';
  else if (wind >= 45) windRisk = 'SEVERE';
  else if (wind >= 35) windRisk = 'HIGH';
  else if (wind >= 25) windRisk = 'MODERATE';

  let rainRisk = 'LOW';
  if (rain > 1.00) rainRisk = 'NO TRAVEL';
  else if (rain >= 0.50) rainRisk = 'SEVERE';
  else if (rain >= 0.25) rainRisk = 'HIGH';
  else if (rain >= 0.10) rainRisk = 'MODERATE';

  let snowRisk = 'LOW';
  if (snow > 3.0) snowRisk = 'NO TRAVEL';
  else if (snow >= 2.0) snowRisk = 'SEVERE';
  else if (snow >= 1.0) snowRisk = 'HIGH';
  else if (snow >= 0.5) snowRisk = 'MODERATE';

  const risks = [windRisk, rainRisk, snowRisk];
  const severityRank: any = { 'LOW': 1, 'MODERATE': 2, 'HIGH': 3, 'SEVERE': 4, 'NO_TRAVEL': 5, 'NO TRAVEL': 5 };
  
  let baseRisk = 'LOW';
  let maxRank = 1;
  for (const r of risks) {
    if ((severityRank[r] || 1) > maxRank) {
      maxRank = severityRank[r];
      baseRisk = r;
    }
  }

  let finalRisk = baseRisk;
  let loadWarning = null;

  if (wind >= 55) {
    finalRisk = 'NO TRAVEL';
    loadWarning = 'Wind speed exceeds 55 mph. NO TRAVEL for any load.';
  } else if (wind >= 45 && load > 30000) {
    finalRisk = 'NO TRAVEL';
    loadWarning = 'Wind 45-55 mph with load > 30,000 lb. Meets NO TRAVEL rule.';
  } else if (wind >= 35 && load > 40000) {
    if (severityRank[finalRisk] < 4) finalRisk = 'SEVERE';
    loadWarning = 'Wind 35-45 mph with load > 40,000 lb. Upgraded to SEVERE.';
  }

  return { baseRisk, finalRisk, loadWarning };
}

test('Wind Risk Boundaries', () => {
  assert.strictEqual(calculateRisk(20, 0, 0, 20000).baseRisk, 'LOW');
  assert.strictEqual(calculateRisk(28, 0, 0, 20000).baseRisk, 'MODERATE');
  assert.strictEqual(calculateRisk(38, 0, 0, 20000).baseRisk, 'HIGH');
  assert.strictEqual(calculateRisk(48, 0, 0, 20000).baseRisk, 'SEVERE');
  assert.strictEqual(calculateRisk(58, 0, 0, 20000).baseRisk, 'NO TRAVEL');
});

test('Rain Risk Boundaries', () => {
  assert.strictEqual(calculateRisk(10, 0.05, 0, 20000).baseRisk, 'LOW');
  assert.strictEqual(calculateRisk(10, 0.15, 0, 20000).baseRisk, 'MODERATE');
  assert.strictEqual(calculateRisk(10, 0.35, 0, 20000).baseRisk, 'HIGH');
  assert.strictEqual(calculateRisk(10, 0.75, 0, 20000).baseRisk, 'SEVERE');
  assert.strictEqual(calculateRisk(10, 1.20, 0, 20000).baseRisk, 'NO TRAVEL');
});

test('Snow Risk Boundaries', () => {
  assert.strictEqual(calculateRisk(10, 0, 0.2, 20000).baseRisk, 'LOW');
  assert.strictEqual(calculateRisk(10, 0, 0.8, 20000).baseRisk, 'MODERATE');
  assert.strictEqual(calculateRisk(10, 0, 1.5, 20000).baseRisk, 'HIGH');
  assert.strictEqual(calculateRisk(10, 0, 2.5, 20000).baseRisk, 'SEVERE');
  assert.strictEqual(calculateRisk(10, 0, 3.5, 20000).baseRisk, 'NO TRAVEL');
});

test('Truck Load Rules', () => {
  // Wind 48 mph (Severe) with load 35,000 lb (> 30,000 lb) -> NO TRAVEL
  const res1 = calculateRisk(48, 0, 0, 35000);
  assert.strictEqual(res1.finalRisk, 'NO TRAVEL');

  // Wind 40 mph (High) with load 42,000 lb (> 40,000 lb) -> SEVERE
  const res2 = calculateRisk(40, 0, 0, 42000);
  assert.strictEqual(res2.finalRisk, 'SEVERE');
});

test('Route Ranking Logic (Lexicographical Priority)', () => {
  const routes = [
    { name: 'Route A', severe_miles: 25, high_miles: 50, avg_risk_score: 2.1, duration_mins: 300 },
    { name: 'Route B', severe_miles: 0, high_miles: 30, avg_risk_score: 1.8, duration_mins: 350 },
    { name: 'Route C', severe_miles: 0, high_miles: 10, avg_risk_score: 2.0, duration_mins: 320 },
  ];

  routes.sort((a, b) => {
    if (a.severe_miles !== b.severe_miles) return a.severe_miles - b.severe_miles;
    if (a.high_miles !== b.high_miles) return a.high_miles - b.high_miles;
    if (a.avg_risk_score !== b.avg_risk_score) return a.avg_risk_score - b.avg_risk_score;
    return a.duration_mins - b.duration_mins;
  });

  assert.strictEqual(routes[0].name, 'Route C'); // Fewest severe (0) and fewest high (10)
});
