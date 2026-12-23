/**
 * Honest AI Model Intelligence taxonomy, category definitions, candidate family
 * registry, and Knowledge Graph schema reference for the existing Model Management
 * module (`/ai/models`).
 *
 * IMPORTANT:
 * - No fabricated prices, specs, hardware numbers, API availability claims, or
 *   arbitrary quality/efficiency scores live here.
 * - Live availability, specs, pricing, benchmarks, and recommendations always come
 *   from the database and backend discovery/evaluation APIs.
 * - Entries in `CANDIDATE_MODEL_FAMILIES` are explicitly flagged as `candidate`
 *   families to evaluate or discover — not claims that an API or local build is live.
 */

export type ModelSectionKey =
  | 'all'
  | 'cloud'
  | 'open_source'
  | 'offline_local'
  | 'coding'
  | 'reasoning'
  | 'image'
  | 'video'
  | 'voice_audio'
  | 'vision'
  | 'embedding'
  | 'recommended'
  | 'performance'
  | 'analytics';

export type ModelCategoryKey =
  | 'text_general'
  | 'coding'
  | 'reasoning'
  | 'image'
  | 'video'
  | 'voice_audio'
  | 'vision'
  | 'embedding';

export type ModelDeploymentType = 'cloud' | 'open_source' | 'local';

export interface ModelSectionDefinition {
  key: ModelSectionKey;
  label: string;
  description: string;
}

export const MODEL_SECTIONS: ModelSectionDefinition[] = [
  { key: 'all', label: 'All Models', description: 'Every model returned by the school catalogue and provider discovery.' },
  { key: 'cloud', label: 'Cloud Models', description: 'Hosted API models managed via configured provider credentials.' },
  { key: 'open_source', label: 'Open Source Models', description: 'Open-weights model families available for self-hosting or compatible endpoints.' },
  { key: 'offline_local', label: 'Offline / Local Models', description: 'Local runtime discovery and deployment status (Ollama, LM Studio, vLLM, Hugging Face, ComfyUI).' },
  { key: 'coding', label: 'Coding Models', description: 'Code generation, debugging, SQL, review, and repository-level development.' },
  { key: 'reasoning', label: 'Reasoning Models', description: 'Multi-step reasoning, mathematics, logical analysis, and planning.' },
  { key: 'image', label: 'Image Models', description: 'Text-to-image, image-to-image, and educational illustration generation.' },
  { key: 'video', label: 'Video Models', description: 'Text-to-video, image-to-video, and short educational animations.' },
  { key: 'voice_audio', label: 'Voice & Audio Models', description: 'Speech-to-text, text-to-speech, transcription, and multilingual voice processing.' },
  { key: 'vision', label: 'Vision Models', description: 'Image understanding, OCR, document extraction, PDFs, and visual Q&A.' },
  { key: 'embedding', label: 'Embedding Models', description: 'Vector embeddings, semantic search, reranking, and Knowledge Graph RAG.' },
  { key: 'recommended', label: 'Recommended Models', description: 'Task-specific recommendations based on backend evaluation data and candidate families.' },
  { key: 'performance', label: 'Model Performance', description: 'Side-by-side comparison using measured calls, failures, tokens, and reported cost.' },
  { key: 'analytics', label: 'Model Usage & Analytics', description: 'Token usage, API cost, provider/model breakdowns, and Knowledge Graph sync.' },
];

export const CATEGORY_LABELS: Record<ModelCategoryKey, string> = {
  text_general: 'General LLM',
  coding: 'Coding',
  reasoning: 'Reasoning',
  image: 'Image Generation',
  video: 'Video Generation',
  voice_audio: 'Voice & Audio',
  vision: 'Vision & OCR',
  embedding: 'Embedding & Reranking',
};

export const LOCAL_RUNTIMES = [
  { key: 'ollama', label: 'Ollama', supports: 'Local LLMs, vision, embeddings' },
  { key: 'lm_studio', label: 'LM Studio', supports: 'Desktop OpenAI-compatible local LLMs' },
  { key: 'vllm', label: 'vLLM', supports: 'High-throughput GPU model serving' },
  { key: 'huggingface', label: 'Hugging Face Runtimes', supports: 'Transformers / TGI / Diffusers compatible endpoints' },
  { key: 'comfyui', label: 'ComfyUI', supports: 'Local image and video generation workflows' },
] as const;

export const CLOUD_PROVIDER_FAMILIES = [
  { key: 'openai', label: 'OpenAI', families: 'GPT flagship, reasoning, mini, nano, coding, multimodal, image, audio, embedding, video (where account-accessible)' },
  { key: 'gemini', label: 'Google Gemini', families: 'Flash, Flash-Lite, Pro, multimodal, document understanding, embeddings' },
  { key: 'anthropic', label: 'Anthropic Claude', families: 'Haiku, Sonnet, Opus, reasoning & structured coding' },
  { key: 'deepseek', label: 'DeepSeek', families: 'Chat, V2/V3/V4, Coder, Reasoner (R1 family)' },
  { key: 'mistral', label: 'Mistral AI', families: 'Small, Medium, Large, Codestral, Devstral, Ministral' },
  { key: 'xai', label: 'xAI', families: 'Grok text & multimodal models (when configured)' },
  { key: 'cohere', label: 'Cohere', families: 'Command chat, Embed, Rerank' },
  { key: 'microsoft', label: 'Microsoft AI', families: 'Phi family & Azure OpenAI hosted models' },
  { key: 'groq', label: 'Groq', families: 'High-speed LPU hosted open-weights endpoints' },
  { key: 'openrouter', label: 'OpenRouter', families: 'Multi-provider gateway routing' },
] as const;

export interface CandidateModelFamily {
  id: string;
  family: string;
  providerHint: string;
  category: ModelCategoryKey;
  deployment: 'open_source' | 'local' | 'cloud';
  offlineCapable: string;
  bestFor: string;
  whyUse: string;
  tasks: string[];
  modalities: { input: string[]; output: string[] };
  licenseNote: string;
  hardwareNote: string;
}

/**
 * Initial candidate families requested for evaluation and discovery.
 * These are NOT live catalogue rows and do NOT assert pricing, exact versions,
 * or active availability — those must come from provider discovery, local runtime
 * inspection, or administrator-verified database entries.
 */
export const CANDIDATE_MODEL_FAMILIES: CandidateModelFamily[] = [
  // Coding
  { id: 'cand-qwen-coder', family: 'Qwen Coder', providerHint: 'Alibaba / Open Weights', category: 'coding', deployment: 'open_source', offlineCapable: 'Yes (via compatible local runtime)', bestFor: 'Full-stack code generation, refactoring, and repository-level coding', whyUse: 'Widely used open-weights coding family; evaluate exact size against local RAM/VRAM.', tasks: ['PHP', 'Laravel', 'Python', 'TypeScript', 'React', 'Next.js', 'SQL', 'Code review'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Verify exact model card license before deployment', hardwareNote: 'Depends on parameter size & quantization (verified at runtime)' },
  { id: 'cand-deepseek-coder', family: 'DeepSeek Coder', providerHint: 'DeepSeek / Open Weights', category: 'coding', deployment: 'open_source', offlineCapable: 'Yes (via compatible local runtime)', bestFor: 'Debugging, SQL queries, and code completion', whyUse: 'Code-specialized open-weights family suited for backend/frontend debugging evaluation.', tasks: ['Debugging', 'MySQL', 'SQL', 'Python', 'PHP', 'Code review'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Verify exact model card license', hardwareNote: 'Depends on parameter size & quantization' },
  { id: 'cand-deepseek-v2-v3', family: 'DeepSeek V2 / V3 family', providerHint: 'DeepSeek', category: 'coding', deployment: 'open_source', offlineCapable: 'Large checkpoints require multi-GPU; API also exists where configured', bestFor: 'General coding, reasoning, and agentic software development', whyUse: 'Strong candidate for coding & structured backend workflows; verify accessible version via sync.', tasks: ['Full-stack development', 'Agentic coding', 'API design'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Verify exact version license', hardwareNote: 'API recommended unless dedicated multi-GPU server is available' },
  { id: 'cand-devstral', family: 'Devstral', providerHint: 'Mistral AI / Open Weights', category: 'coding', deployment: 'open_source', offlineCapable: 'Yes (via compatible local runtime)', bestFor: 'Agentic software engineering and repository edits', whyUse: 'Designed for multi-file coding agent loops; benchmark on real repo tasks.', tasks: ['Repository-level coding', 'Debugging', 'Code review'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Verify exact version license', hardwareNote: 'Depends on checkpoint & quantization' },
  { id: 'cand-codestral', family: 'Codestral', providerHint: 'Mistral AI', category: 'coding', deployment: 'cloud', offlineCapable: 'Check specific release terms & local availability', bestFor: 'Dedicated code generation and fill-in-the-middle completion', whyUse: 'Purpose-built coding endpoint when Mistral credentials are configured.', tasks: ['Code generation', 'SQL', 'TypeScript', 'Python', 'PHP'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Check Mistral API / model license', hardwareNote: 'Cloud API (no local GPU required)' },
  { id: 'cand-llama-coding', family: 'Llama', providerHint: 'Meta / Open Weights', category: 'coding', deployment: 'open_source', offlineCapable: 'Yes (via Ollama, LM Studio, vLLM)', bestFor: 'General-purpose coding and local development assistance', whyUse: 'Broad runtime support across Ollama, LM Studio, and vLLM.', tasks: ['Code assistance', 'General Q&A', 'JavaScript', 'Python'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Meta Llama license — verify exact version', hardwareNote: 'Depends on parameter size & quantization' },

  // Reasoning & General Intelligence
  { id: 'cand-deepseek-r1', family: 'DeepSeek R1', providerHint: 'DeepSeek / Open Weights', category: 'reasoning', deployment: 'open_source', offlineCapable: 'Distilled variants can run locally; full model requires heavy GPU cluster', bestFor: 'Complex reasoning, mathematical problem solving, and planning', whyUse: 'Reasoning-focused family; compare distilled local checkpoints vs API in benchmarks.', tasks: ['Mathematics', 'Logical analysis', 'Planning', 'Research'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Verify exact checkpoint license', hardwareNote: 'Varies sharply between distilled and full checkpoints' },
  { id: 'cand-qwen-general', family: 'Qwen', providerHint: 'Alibaba / Open Weights', category: 'reasoning', deployment: 'open_source', offlineCapable: 'Yes (via Ollama, LM Studio, vLLM)', bestFor: 'Multilingual content understanding and general conversations', whyUse: 'Broad size range for local hardware fitting and multilingual LMS tasks.', tasks: ['Content understanding', 'Planning', 'Multilingual chat'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Verify exact model card license', hardwareNote: 'Depends on parameter size & quantization' },
  { id: 'cand-gemma', family: 'Gemma', providerHint: 'Google / Open Weights', category: 'reasoning', deployment: 'open_source', offlineCapable: 'Yes (via Ollama, LM Studio, Hugging Face)', bestFor: 'Lightweight general intelligence and local evaluation', whyUse: 'Open-weights family from Google suited for modest hardware testing.', tasks: ['General AI conversations', 'Summaries', 'Classification'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Gemma license terms — verify exact version', hardwareNote: 'Depends on parameter size & quantization' },
  { id: 'cand-mistral-general', family: 'Mistral', providerHint: 'Mistral AI / Open Weights', category: 'reasoning', deployment: 'open_source', offlineCapable: 'Yes (for open-weights releases)', bestFor: 'General reasoning, summarization, and European-language support', whyUse: 'Balanced open-weights and API lineup; evaluate exact version.', tasks: ['Problem-solving', 'Research', 'Summaries'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Verify exact release license', hardwareNote: 'Depends on checkpoint size' },
  { id: 'cand-phi', family: 'Phi', providerHint: 'Microsoft AI / Open Weights', category: 'reasoning', deployment: 'open_source', offlineCapable: 'Yes (compact checkpoints fit smaller devices)', bestFor: 'Compact reasoning and edge/local deployment', whyUse: 'Small-footprint family aimed at low-memory local environments.', tasks: ['Logical analysis', 'Short reasoning', 'Classification'], modalities: { input: ['text'], output: ['text'] }, licenseNote: 'Verify exact release license', hardwareNote: 'Designed for smaller RAM/VRAM footprints' },

  // Image Generation
  { id: 'cand-flux', family: 'FLUX', providerHint: 'Black Forest Labs / ComfyUI', category: 'image', deployment: 'open_source', offlineCapable: 'Yes (via ComfyUI / Diffusers with suitable GPU)', bestFor: 'Photorealistic images, creative design, and educational illustrations', whyUse: 'Separate image-generation pipeline — not interchangeable with text LLMs.', tasks: ['Text-to-image', 'Image-to-image', 'Educational illustrations'], modalities: { input: ['text', 'image'], output: ['image'] }, licenseNote: 'Verify Dev vs Schnell vs Pro license', hardwareNote: 'Requires dedicated GPU VRAM (ComfyUI / Diffusers)' },
  { id: 'cand-sdxl', family: 'Stable Diffusion XL', providerHint: 'Stability AI / ComfyUI', category: 'image', deployment: 'open_source', offlineCapable: 'Yes (via ComfyUI / Diffusers)', bestFor: 'Educational illustrations and general text-to-image creation', whyUse: 'Mature open ecosystem with broad ComfyUI workflow compatibility.', tasks: ['Text-to-image', 'Image-to-image', 'Image editing'], modalities: { input: ['text', 'image'], output: ['image'] }, licenseNote: 'Verify exact license terms', hardwareNote: 'Requires dedicated GPU VRAM' },
  { id: 'cand-sd35', family: 'Stable Diffusion 3.5', providerHint: 'Stability AI / ComfyUI', category: 'image', deployment: 'open_source', offlineCapable: 'Yes (via ComfyUI / Diffusers)', bestFor: 'Creative design and visual content creation', whyUse: 'Candidate image generator with updated prompt adherence.', tasks: ['Text-to-image', 'Visual content creation'], modalities: { input: ['text', 'image'], output: ['image'] }, licenseNote: 'Verify Stability Community / Commercial license', hardwareNote: 'Requires dedicated GPU VRAM' },
  { id: 'cand-z-image', family: 'Z-Image', providerHint: 'Open Weights / ComfyUI', category: 'image', deployment: 'open_source', offlineCapable: 'Check runtime compatibility at discovery', bestFor: 'Text-to-image and educational visual assets', whyUse: 'Initial candidate family pending local runtime & benchmark verification.', tasks: ['Text-to-image', 'Creative design'], modalities: { input: ['text'], output: ['image'] }, licenseNote: 'Verify exact repository license', hardwareNote: 'Verify GPU VRAM requirement before deployment' },

  // Video Generation
  { id: 'cand-wan', family: 'Wan', providerHint: 'Alibaba / ComfyUI', category: 'video', deployment: 'open_source', offlineCapable: 'Yes (with high-VRAM GPU runtime)', bestFor: 'Text-to-video and educational animations', whyUse: 'Video generator family; must be managed separately from text/image models.', tasks: ['Text-to-video', 'Image-to-video', 'Educational animations'], modalities: { input: ['text', 'image'], output: ['video'] }, licenseNote: 'Verify exact release license', hardwareNote: 'High VRAM GPU required for local inference' },
  { id: 'cand-hunyuan-video', family: 'HunyuanVideo', providerHint: 'Tencent / ComfyUI', category: 'video', deployment: 'open_source', offlineCapable: 'Yes (with high-VRAM GPU runtime)', bestFor: 'Visual storytelling and short-form video generation', whyUse: 'Open-weights video generation candidate.', tasks: ['Text-to-video', 'Visual storytelling'], modalities: { input: ['text'], output: ['video'] }, licenseNote: 'Verify exact release license', hardwareNote: 'High VRAM GPU required' },
  { id: 'cand-ltx-video', family: 'LTX-Video', providerHint: 'Lightricks / ComfyUI', category: 'video', deployment: 'open_source', offlineCapable: 'Yes (via ComfyUI / Diffusers)', bestFor: 'Short-form video creation and rapid prototyping', whyUse: 'Candidate for lighter local video generation workflows.', tasks: ['Text-to-video', 'Image-to-video', 'Short-form video'], modalities: { input: ['text', 'image'], output: ['video'] }, licenseNote: 'Verify exact release license', hardwareNote: 'Dedicated GPU VRAM required' },
  { id: 'cand-cogvideox', family: 'CogVideoX', providerHint: 'THUDM / Open Weights', category: 'video', deployment: 'open_source', offlineCapable: 'Yes (via Diffusers / ComfyUI)', bestFor: 'Educational animations and video generation', whyUse: 'Open-weights video candidate to benchmark against Wan and LTX-Video.', tasks: ['Text-to-video', 'Educational animations'], modalities: { input: ['text'], output: ['video'] }, licenseNote: 'Verify exact release license', hardwareNote: 'Dedicated GPU VRAM required' },

  // Voice & Audio
  { id: 'cand-whisper', family: 'Whisper', providerHint: 'OpenAI / Open Weights', category: 'voice_audio', deployment: 'open_source', offlineCapable: 'Yes (CPU or GPU local runtime)', bestFor: 'Multilingual speech-to-text and transcription', whyUse: 'Standard ASR candidate; verify accuracy on Gujarati/Hindi/English audio.', tasks: ['Speech-to-text', 'Transcription', 'Multilingual speech'], modalities: { input: ['audio'], output: ['text'] }, licenseNote: 'MIT license (open-weights release)', hardwareNote: 'Scales by size (tiny to large) on CPU/GPU' },
  { id: 'cand-faster-whisper', family: 'Faster Whisper', providerHint: 'SYSTRAN / CTranslate2', category: 'voice_audio', deployment: 'local', offlineCapable: 'Yes (optimized local inference)', bestFor: 'Fast local transcription with lower compute overhead', whyUse: 'Optimized CTranslate2 runtime for Whisper checkpoints.', tasks: ['Speech-to-text', 'Transcription'], modalities: { input: ['audio'], output: ['text'] }, licenseNote: 'Verify exact checkpoint & library license', hardwareNote: 'Lower latency/memory than baseline Whisper on same size' },
  { id: 'cand-kokoro-tts', family: 'Kokoro TTS', providerHint: 'Open Weights', category: 'voice_audio', deployment: 'local', offlineCapable: 'Yes (lightweight local runtime)', bestFor: 'Text-to-speech voice generation', whyUse: 'Compact TTS candidate for offline narration workflows.', tasks: ['Text-to-speech', 'Voice generation'], modalities: { input: ['text'], output: ['audio'] }, licenseNote: 'Verify exact model card license', hardwareNote: 'Lightweight relative to large TTS models' },
  { id: 'cand-xtts-v2', family: 'XTTS v2', providerHint: 'Coqui / Open Weights', category: 'voice_audio', deployment: 'local', offlineCapable: 'Yes (local GPU/CPU runtime)', bestFor: 'Multilingual text-to-speech and voice processing', whyUse: 'Supports multiple languages; verify licensing before commercial use.', tasks: ['Text-to-speech', 'Multilingual speech'], modalities: { input: ['text', 'audio'], output: ['audio'] }, licenseNote: 'Check CPML / commercial license restrictions carefully', hardwareNote: 'GPU recommended for responsive generation' },
  { id: 'cand-fish-speech', family: 'Fish Speech', providerHint: 'Fish Audio / Open Weights', category: 'voice_audio', deployment: 'open_source', offlineCapable: 'Yes (via compatible local runtime)', bestFor: 'Expressive text-to-speech and multilingual voice synthesis', whyUse: 'Candidate TTS family for natural-sounding narration.', tasks: ['Text-to-speech', 'Voice generation'], modalities: { input: ['text'], output: ['audio'] }, licenseNote: 'Verify exact license terms', hardwareNote: 'GPU recommended' },
  { id: 'cand-piper', family: 'Piper', providerHint: 'Open Weights / Local', category: 'voice_audio', deployment: 'local', offlineCapable: 'Yes (fast CPU-friendly local TTS)', bestFor: 'Offline low-latency text-to-speech', whyUse: 'Designed for fast local CPU synthesis without cloud dependency.', tasks: ['Text-to-speech', 'Voice processing'], modalities: { input: ['text'], output: ['audio'] }, licenseNote: 'Verify exact voice model license', hardwareNote: 'Runs well on CPU' },

  // Vision & Document Understanding
  { id: 'cand-qwen25-vl', family: 'Qwen2.5-VL', providerHint: 'Alibaba / Open Weights', category: 'vision', deployment: 'open_source', offlineCapable: 'Yes (via vLLM / Ollama / Hugging Face)', bestFor: 'Document extraction, screenshot analysis, and visual Q&A', whyUse: 'Multimodal VLM candidate for textbook pages and PDFs.', tasks: ['Image understanding', 'OCR', 'PDF understanding', 'Visual Q&A'], modalities: { input: ['image', 'text'], output: ['text'] }, licenseNote: 'Verify exact checkpoint license', hardwareNote: 'Depends on size & quantization' },
  { id: 'cand-qwen3-vl', family: 'Qwen3-VL', providerHint: 'Alibaba / Open Weights', category: 'vision', deployment: 'open_source', offlineCapable: 'Check local runtime support', bestFor: 'Updated vision-language analysis and document QA', whyUse: 'Candidate successor to evaluate against Qwen2.5-VL.', tasks: ['Image analysis', 'Screenshot analysis', 'Document extraction'], modalities: { input: ['image', 'text'], output: ['text'] }, licenseNote: 'Verify exact checkpoint license', hardwareNote: 'Depends on size & quantization' },
  { id: 'cand-internvl', family: 'InternVL', providerHint: 'OpenGVLab / Open Weights', category: 'vision', deployment: 'open_source', offlineCapable: 'Yes (via compatible VLM runtime)', bestFor: 'Image understanding and visual question answering', whyUse: 'Open-weights VLM alternative for chart/diagram analysis.', tasks: ['Image understanding', 'Visual Q&A', 'PDF understanding'], modalities: { input: ['image', 'text'], output: ['text'] }, licenseNote: 'Verify exact checkpoint license', hardwareNote: 'GPU VRAM depends on parameter size' },
  { id: 'cand-florence-2', family: 'Florence-2', providerHint: 'Microsoft AI / Open Weights', category: 'vision', deployment: 'local', offlineCapable: 'Yes (lightweight local vision model)', bestFor: 'Compact OCR, captioning, and layout/region detection', whyUse: 'Much smaller than full VLMs for targeted vision tasks.', tasks: ['OCR', 'Image analysis', 'Document extraction'], modalities: { input: ['image', 'text'], output: ['text'] }, licenseNote: 'MIT license (verify exact release)', hardwareNote: 'Compact footprint suitable for smaller GPUs' },
  { id: 'cand-paddleocr', family: 'PaddleOCR', providerHint: 'PaddlePaddle / Open Source', category: 'vision', deployment: 'local', offlineCapable: 'Yes (CPU or GPU local runtime)', bestFor: 'Structured OCR and multi-language document extraction', whyUse: 'Dedicated OCR pipeline (distinct from general LLMs) for scanned PDFs.', tasks: ['OCR', 'Document extraction', 'PDF understanding'], modalities: { input: ['image'], output: ['text'] }, licenseNote: 'Apache-2.0 (verify exact model packs)', hardwareNote: 'Lightweight; runs on CPU or GPU' },

  // Embedding & Retrieval
  { id: 'cand-bge-m3', family: 'BGE-M3', providerHint: 'BAAI / Open Weights', category: 'embedding', deployment: 'open_source', offlineCapable: 'Yes (CPU/GPU local embedding service)', bestFor: 'Multilingual semantic search and RAG vector retrieval', whyUse: 'Must be paired with vector store & KG — not interchangeable with chat LLMs.', tasks: ['Semantic search', 'Vector embeddings', 'Knowledge Graph retrieval', 'RAG pipelines'], modalities: { input: ['text'], output: ['embedding'] }, licenseNote: 'Verify exact model card license', hardwareNote: 'Moderate; runs locally on CPU/GPU' },
  { id: 'cand-qwen3-embedding', family: 'Qwen3 Embedding', providerHint: 'Alibaba / Open Weights', category: 'embedding', deployment: 'open_source', offlineCapable: 'Yes (via compatible embedding runtime)', bestFor: 'Semantic search and document retrieval embeddings', whyUse: 'Modern embedding candidate to evaluate on curriculum RAG retrieval.', tasks: ['Vector embeddings', 'Document search', 'RAG pipelines'], modalities: { input: ['text'], output: ['embedding'] }, licenseNote: 'Verify exact model card license', hardwareNote: 'Depends on embedding model size' },
  { id: 'cand-nomic-embed', family: 'Nomic Embed', providerHint: 'Nomic AI / Open Weights', category: 'embedding', deployment: 'local', offlineCapable: 'Yes (Ollama / Hugging Face)', bestFor: 'Lightweight local document embeddings', whyUse: 'Widely supported in Ollama for offline RAG prototypes.', tasks: ['Vector embeddings', 'Semantic search'], modalities: { input: ['text'], output: ['embedding'] }, licenseNote: 'Verify exact release license', hardwareNote: 'Compact local footprint' },
  { id: 'cand-bge-reranker', family: 'BGE Reranker', providerHint: 'BAAI / Open Weights', category: 'embedding', deployment: 'local', offlineCapable: 'Yes (CPU/GPU local reranking service)', bestFor: 'Search ranking and improving RAG precision', whyUse: 'Scores retrieved chunks after vector search before sending to an LLM.', tasks: ['Search ranking', 'Context retrieval', 'RAG pipelines'], modalities: { input: ['text'], output: ['score'] }, licenseNote: 'Verify exact model card license', hardwareNote: 'Moderate local footprint' },
];

export const KG_MODEL_SCHEMA = {
  entities: [
    'AIProvider',
    'AIModel',
    'ModelCategory',
    'ModelCapability',
    'ModelUseCase',
    'ModelBenchmark',
    'ModelRecommendation',
    'ModelVersion',
    'ModelDeployment',
  ],
  relationships: [
    'PROVIDES',
    'SUPPORTS',
    'BEST_FOR',
    'ALTERNATIVE_TO',
    'EVALUATED_BY',
    'RECOMMENDED_FOR',
    'DEPLOYED_AS',
    'HAS_VERSION',
  ],
} as const;

export interface KgRelationshipEdgeSpec {
  from: (typeof KG_MODEL_SCHEMA.entities)[number];
  relationship: (typeof KG_MODEL_SCHEMA.relationships)[number];
  to: (typeof KG_MODEL_SCHEMA.entities)[number];
  description: string;
}

export const KG_RELATIONSHIP_MAP: KgRelationshipEdgeSpec[] = [
  { from: 'AIProvider', relationship: 'PROVIDES', to: 'AIModel', description: 'Links each configured provider to the models it serves.' },
  { from: 'AIModel', relationship: 'SUPPORTS', to: 'ModelCapability', description: 'Records verified capabilities and modalities (coding, vision, OCR, audio, embeddings).' },
  { from: 'AIModel', relationship: 'BEST_FOR', to: 'ModelUseCase', description: 'Maps models to LMS tasks they are approved or suited for.' },
  { from: 'AIModel', relationship: 'ALTERNATIVE_TO', to: 'AIModel', description: 'Defines fallback and peer substitution relationships used by FallbackChainModelClient.' },
  { from: 'AIModel', relationship: 'EVALUATED_BY', to: 'ModelBenchmark', description: 'Connects models to measured quality, token, latency, and cost evaluations.' },
  { from: 'AIModel', relationship: 'RECOMMENDED_FOR', to: 'ModelRecommendation', description: 'Links evaluated winners to category/task recommendation records.' },
  { from: 'AIModel', relationship: 'DEPLOYED_AS', to: 'ModelDeployment', description: 'Tracks cloud endpoint or local runtime deployment (Ollama, LM Studio, vLLM, ComfyUI).' },
  { from: 'AIModel', relationship: 'HAS_VERSION', to: 'ModelVersion', description: 'Tracks version history, updates, and deprecations without mutating active production rows.' },
];

export const EXAMPLE_CANDIDATE_TASKS: Array<{ task: string; candidates: string; category: ModelCategoryKey }> = [
  { task: 'Code Generation', candidates: 'Qwen Coder, Devstral, GPT coding models', category: 'coding' },
  { task: 'Code Debugging', candidates: 'DeepSeek Coder, Qwen Coder', category: 'coding' },
  { task: 'Reasoning', candidates: 'DeepSeek R1, GPT reasoning models', category: 'reasoning' },
  { task: 'Image Generation', candidates: 'FLUX, Stable Diffusion', category: 'image' },
  { task: 'Video Generation', candidates: 'Wan, HunyuanVideo, LTX-Video', category: 'video' },
  { task: 'Speech-to-Text', candidates: 'Whisper, Faster Whisper', category: 'voice_audio' },
  { task: 'Text-to-Speech', candidates: 'Kokoro TTS, XTTS v2, Piper', category: 'voice_audio' },
  { task: 'Image Understanding', candidates: 'Qwen2.5-VL, Qwen3-VL, InternVL', category: 'vision' },
  { task: 'Document OCR', candidates: 'PaddleOCR, Florence-2', category: 'vision' },
  { task: 'Semantic Search & RAG', candidates: 'BGE-M3, Qwen3 Embedding, BGE Reranker', category: 'embedding' },
];

/**
 * Deterministically classify a real catalogue/discovered model into categories using
 * only explicit metadata (`category`, `capabilities`, `modalities`) or unmistakable
 * model_id/label keywords. Returns `['text_general']` when no specialized category
 * is evidenced — never fabricates unsupported capabilities.
 */
export function classifyModelCategories(model: {
  model_id: string;
  label?: string | null;
  category?: string | null;
  capabilities?: string[] | null;
  output_modalities?: string[] | null;
}): ModelCategoryKey[] {
  const explicit = (model.category || '').toLowerCase();
  const caps = (model.capabilities ?? []).map((c) => c.toLowerCase());
  const outs = (model.output_modalities ?? []).map((m) => m.toLowerCase());
  const text = `${model.model_id} ${model.label ?? ''}`.toLowerCase();

  const found = new Set<ModelCategoryKey>();
  if (explicit === 'coding' || caps.includes('coding') || /coder|codestral|devstral|code\b/.test(text)) found.add('coding');
  if (explicit === 'reasoning' || caps.includes('reasoning') || /reasoner|\br1\b|thinking|\bo1\b|\bo3\b|\bo4\b/.test(text)) found.add('reasoning');
  if (explicit === 'image' || outs.includes('image') || /flux|stable-diffusion|sdxl|dall-e|imagen|gpt-image|z-image/.test(text)) found.add('image');
  if (explicit === 'video' || outs.includes('video') || /sora|veo|\bwan\b|hunyuan|ltx-video|cogvideo/.test(text)) found.add('video');
  if (explicit === 'audio' || explicit === 'voice' || outs.includes('audio') || /whisper|tts|kokoro|xtts|fish-speech|piper|audio|speech/.test(text)) found.add('voice_audio');
  if (explicit === 'vision' || caps.includes('vision') || caps.includes('ocr') || /-vl\b|internvl|florence|paddleocr|ocr/.test(text)) found.add('vision');
  if (explicit === 'embedding' || outs.includes('embedding') || /embed|rerank|bge-/.test(text)) found.add('embedding');

  if (found.size === 0) found.add('text_general');
  return Array.from(found);
}

export function formatCostPer1K(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Not reported';
  return `$${value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export function formatCostPer1MFrom1K(per1K: number | null | undefined): string {
  if (per1K === null || per1K === undefined || !Number.isFinite(per1K)) return 'Not reported';
  const per1M = per1K * 1000;
  return per1M < 1 ? `$${per1M.toFixed(3).replace(/0$/, '')}` : `$${per1M.toFixed(2)}`;
}

/**
 * True only when the model is explicitly zero-cost in the database or carries
 * a provider `:free` model ID tag (e.g. OpenRouter free endpoints).
 * Never guesses that an unknown-price model is free.
 */
export function isFreeCatalogueModel(model: {
  modelId: string;
  inputCostPer1K: number | null;
  outputCostPer1K: number | null;
}): boolean {
  if (model.inputCostPer1K === 0 && model.outputCostPer1K === 0) return true;
  return /:free$/i.test(model.modelId.trim());
}
