-- ==============================================================================
-- AI Model Comparison Catalog Schema (5 Clean Groups)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.ai_model_catalog (
    model_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    provider TEXT NOT NULL,
    release_date TEXT,
    -- 1. Identity & Internals
    architecture TEXT NOT NULL DEFAULT 'Dense', -- 'Dense' | 'MoE'
    total_params_b NUMERIC(8,2),
    active_params_b NUMERIC(8,2),
    context_window INT NOT NULL DEFAULT 128000,
    max_output_tokens INT NOT NULL DEFAULT 16384,
    modalities TEXT[] NOT NULL DEFAULT '{Text}',
    is_reasoning BOOLEAN NOT NULL DEFAULT FALSE,
    -- 2. Pricing (per 1M tokens USD)
    input_price NUMERIC(10,4) NOT NULL DEFAULT 0,
    output_price NUMERIC(10,4) NOT NULL DEFAULT 0,
    cached_input_price NUMERIC(10,4) NOT NULL DEFAULT 0,
    long_context_threshold INT,
    long_context_input_price NUMERIC(10,4),
    cost_per_task_usd NUMERIC(10,5),
    -- 3. Speed & Hardware
    ttft_seconds NUMERIC(6,3),
    tokens_per_second NUMERIC(8,2),
    p95_latency_seconds NUMERIC(6,3),
    vram_fp16_gb NUMERIC(8,2),
    vram_4bit_gb NUMERIC(8,2),
    -- 4. Benchmarks (always store harness_version!)
    intelligence_index NUMERIC(5,2),
    lmarena_elo INT,
    coding_score NUMERIC(5,2),
    reasoning_score NUMERIC(5,2),
    harness_version TEXT,
    -- 5. Reliability & Governance
    license_type TEXT NOT NULL DEFAULT 'Proprietary',
    open_weights BOOLEAN NOT NULL DEFAULT FALSE,
    supports_json_mode BOOLEAN NOT NULL DEFAULT TRUE,
    supports_tool_calling BOOLEAN NOT NULL DEFAULT TRUE,
    hallucination_rate NUMERIC(5,2),
    openrouter_id TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Public read access for model catalog
ALTER TABLE public.ai_model_catalog ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ai_model_catalog_read" ON public.ai_model_catalog;
CREATE POLICY "ai_model_catalog_read" ON public.ai_model_catalog
    FOR SELECT USING (true);
