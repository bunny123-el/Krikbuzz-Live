export function getActualBucket(actualRuns) {
  if (actualRuns <= 5) return '0-5';
  if (actualRuns <= 10) return '6-10';
  return '11+';
}

export function settlementPoints(predictedBucket, actualRuns) {
  const actualBucket = getActualBucket(actualRuns);
  const bucketIndex = { '0-5': 0, '6-10': 1, '11+': 2 };
  const distance = Math.abs(bucketIndex[predictedBucket] - bucketIndex[actualBucket]);
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}
