import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CANDIDATE_MODEL_FAMILIES,
  KG_MODEL_SCHEMA,
  KG_RELATIONSHIP_MAP,
  MODEL_SECTIONS,
  classifyModelCategories,
  formatCostPer1K,
  formatCostPer1MFrom1K,
  isFreeCatalogueModel,
} from './model-taxonomy';

test('MODEL_SECTIONS includes all 14 required Model Management sections', () => {
  assert.equal(MODEL_SECTIONS.length, 14);
  const labels = MODEL_SECTIONS.map((s) => s.label);
  for (const required of [
    'All Models',
    'Cloud Models',
    'Open Source Models',
    'Offline / Local Models',
    'Coding Models',
    'Reasoning Models',
    'Image Models',
    'Video Models',
    'Voice & Audio Models',
    'Vision Models',
    'Embedding Models',
    'Recommended Models',
    'Model Performance',
    'Model Usage & Analytics',
  ]) {
    assert.ok(labels.includes(required), `missing section: ${required}`);
  }
});

test('classifyModelCategories uses explicit metadata and distinct modalities', () => {
  assert.deepEqual(classifyModelCategories({ model_id: 'qwen2.5-coder' }), ['coding']);
  assert.deepEqual(classifyModelCategories({ model_id: 'deepseek-r1' }), ['reasoning']);
  assert.deepEqual(classifyModelCategories({ model_id: 'flux-schnell' }), ['image']);
  assert.deepEqual(classifyModelCategories({ model_id: 'ltx-video' }), ['video']);
  assert.deepEqual(classifyModelCategories({ model_id: 'faster-whisper' }), ['voice_audio']);
  assert.deepEqual(classifyModelCategories({ model_id: 'paddleocr' }), ['vision']);
  assert.deepEqual(classifyModelCategories({ model_id: 'bge-m3' }), ['embedding']);
  assert.deepEqual(classifyModelCategories({ model_id: 'unknown-chat-model' }), ['text_general']);
});

test('cost formatters return Not reported instead of inventing values', () => {
  assert.equal(formatCostPer1K(null), 'Not reported');
  assert.equal(formatCostPer1K(undefined), 'Not reported');
  assert.equal(formatCostPer1K(0.00015), '$0.00015');
  assert.equal(formatCostPer1MFrom1K(null), 'Not reported');
  assert.equal(formatCostPer1MFrom1K(0.0015), '$1.50');
  assert.equal(isFreeCatalogueModel({ modelId: 'meta-llama/llama-3:free', inputCostPer1K: null, outputCostPer1K: null }), true);
  assert.equal(isFreeCatalogueModel({ modelId: 'custom-free', inputCostPer1K: 0, outputCostPer1K: 0 }), true);
  assert.equal(isFreeCatalogueModel({ modelId: 'gpt-4o-mini', inputCostPer1K: null, outputCostPer1K: null }), false);
});

test('KG schema and candidate families match required entities and relationships', () => {
  assert.ok(CANDIDATE_MODEL_FAMILIES.length > 20);
  assert.ok(KG_MODEL_SCHEMA.entities.includes('AIModel'));
  assert.ok(KG_MODEL_SCHEMA.entities.includes('ModelDeployment'));
  assert.ok(KG_MODEL_SCHEMA.relationships.includes('RECOMMENDED_FOR'));
  assert.ok(KG_MODEL_SCHEMA.relationships.includes('DEPLOYED_AS'));
  assert.equal(KG_RELATIONSHIP_MAP.length, 8);
  assert.ok(KG_RELATIONSHIP_MAP.some((e) => e.from === 'AIProvider' && e.relationship === 'PROVIDES' && e.to === 'AIModel'));
  assert.ok(KG_RELATIONSHIP_MAP.some((e) => e.from === 'AIModel' && e.relationship === 'ALTERNATIVE_TO' && e.to === 'AIModel'));
});
