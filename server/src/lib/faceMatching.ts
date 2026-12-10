export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return -1;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  if (normA === 0 || normB === 0) return -1;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function meanProbe(embeddings: number[][]): number[] {
  if (embeddings.length === 0) throw new Error('At least one embedding is required');
  const dimension = embeddings[0]!.length;
  const mean = new Array(dimension).fill(0) as number[];
  for (const embedding of embeddings) {
    if (embedding.length !== dimension) throw new Error('Embedding dimensions differ');
    for (let i = 0; i < dimension; i += 1) mean[i] = mean[i]! + embedding[i]!;
  }
  for (let i = 0; i < dimension; i += 1) mean[i] = mean[i]! / embeddings.length;
  const norm = Math.sqrt(mean.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) throw new Error('Probe embedding is zero');
  return mean.map((value) => value / norm);
}

export function maxTemplateSimilarity(probe: number[], templates: number[][]): number {
  if (templates.length === 0) return -1;
  return Math.max(...templates.map((template) => cosineSimilarity(probe, template)));
}
