export interface AiModelEntry {
  id: string;
  name: string;
  provider: string;
  access: 'Free / Open' | 'Free Tier' | 'Paid';
  category: 'Reasoning' | 'Coding' | 'General / Multimodal' | 'Fast / Edge';
  arenaElo: number;
  sweBench: number | null; // %
  gpqaDiamond: number | null; // %
  aime2025: number | null; // %
  contextWindow: string;
  techUsed: string;
  freeAccessNote: string;
  bestFor: string;
}

export interface AiCoreTech {
  name: string;
  tag: string;
  summary: string;
  usedBy: string;
}

export interface AiSectorTech {
  sector: 'Defence & Aerospace' | 'Agriculture' | 'Robotics & Edge' | 'Healthcare & Science';
  title: string;
  techStack: string;
  impact: string;
  realExamples: string;
}

export interface LeetCodeQuestion {
  id: string;
  number: number;
  title: string;
  slug: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  pattern: string;
}

export interface DsaTopicSection {
  id: string;
  title: string;
  syllabusConcepts: string[];
  questions: LeetCodeQuestion[];
}

export interface CodeforcesLadderProblem {
  id: string;
  name: string;
  contestId: number;
  index: string;
  rating: number;
  tags: string[];
}

export const AI_MODELS: AiModelEntry[] = [
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'Google DeepMind',
    access: 'Free Tier',
    category: 'Reasoning',
    arenaElo: 1445,
    sweBench: 63.8,
    gpqaDiamond: 84.0,
    aime2025: 86.7,
    contextWindow: '1M – 2M',
    techUsed: 'Native Multimodal Sparse MoE + Thinking / Test-Time RL',
    freeAccessNote: 'Free in Google AI Studio & Gemini Web (rate-limited)',
    bestFor: 'Long-context codebases, multimodal PDFs/video, math & reasoning',
  },
  {
    id: 'claude-3.7-sonnet',
    name: 'Claude 3.7 / 4 Sonnet',
    provider: 'Anthropic',
    access: 'Free Tier',
    category: 'Coding',
    arenaElo: 1390,
    sweBench: 70.3,
    gpqaDiamond: 78.2,
    aime2025: 61.3,
    contextWindow: '200K',
    techUsed: 'Hybrid Reasoning Transformer + Constitutional AI + Tool-Use RL',
    freeAccessNote: 'Free daily messages on claude.ai',
    bestFor: 'Agentic software engineering, refactoring, clean UI & code generation',
  },
  {
    id: 'openai-o3',
    name: 'OpenAI o3 / o4-mini',
    provider: 'OpenAI',
    access: 'Paid',
    category: 'Reasoning',
    arenaElo: 1415,
    sweBench: 69.1,
    gpqaDiamond: 83.3,
    aime2025: 91.6,
    contextWindow: '200K',
    techUsed: 'Large-Scale RL Chain-of-Thought + Agentic Tool-Use in Thought',
    freeAccessNote: 'o4-mini / GPT-4o free tier on ChatGPT',
    bestFor: 'Olympiad math, competitive programming, deep scientific reasoning',
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek-R1',
    provider: 'DeepSeek',
    access: 'Free / Open',
    category: 'Reasoning',
    arenaElo: 1363,
    sweBench: 49.2,
    gpqaDiamond: 71.5,
    aime2025: 79.8,
    contextWindow: '128K',
    techUsed: 'MoE (671B / 37B active) + Multi-Head Latent Attention (MLA) + GRPO RL',
    freeAccessNote: '100% Open-Weights (MIT) — Free on chat.deepseek.com, Groq, Ollama',
    bestFor: 'Free top-tier reasoning, math derivations, self-hosted local inference',
  },
  {
    id: 'deepseek-v3',
    name: 'DeepSeek-V3',
    provider: 'DeepSeek',
    access: 'Free / Open',
    category: 'Coding',
    arenaElo: 1372,
    sweBench: 42.0,
    gpqaDiamond: 59.1,
    aime2025: 39.2,
    contextWindow: '128K',
    techUsed: 'FP8 Mixed-Precision MoE + Auxiliary-Loss-Free Load Balancing + MTP',
    freeAccessNote: '100% Open-Weights (MIT) — Free API via OpenRouter :free & HuggingFace',
    bestFor: 'Fast, ultra-cheap general coding and chat',
  },
  {
    id: 'qwen-2.5-coder-32b',
    name: 'Qwen 2.5 Coder 32B / Qwen3',
    provider: 'Alibaba Qwen',
    access: 'Free / Open',
    category: 'Coding',
    arenaElo: 1320,
    sweBench: 45.0,
    gpqaDiamond: 62.0,
    aime2025: 65.0,
    contextWindow: '128K',
    techUsed: 'Dense / MoE Transformer + GQA + RoPE + 5.5T Code Pretraining',
    freeAccessNote: '100% Free Open-Weights — Runs locally on 24GB GPU via Ollama / LM Studio',
    bestFor: 'Local offline coding assistant, SQL/Python, open-source SWE',
  },
  {
    id: 'llama-4-maverick',
    name: 'Llama 4 Maverick / Scout',
    provider: 'Meta AI',
    access: 'Free / Open',
    category: 'General / Multimodal',
    arenaElo: 1355,
    sweBench: 44.0,
    gpqaDiamond: 69.8,
    aime2025: 55.0,
    contextWindow: '1M – 10M',
    techUsed: 'Early-Fusion Multimodal MoE + iRoPE Long-Context Attention',
    freeAccessNote: 'Open-Weights — Free on Groq, Together, Meta AI, OpenRouter :free',
    bestFor: 'Massive context (up to 10M tokens), vision+text, fast open-source API',
  },
  {
    id: 'grok-3',
    name: 'Grok 3 (Think)',
    provider: 'xAI',
    access: 'Free Tier',
    category: 'Reasoning',
    arenaElo: 1402,
    sweBench: 52.0,
    gpqaDiamond: 80.2,
    aime2025: 83.9,
    contextWindow: '128K',
    techUsed: 'Colossus 200K-GPU Cluster + Large-Scale RL Reasoning',
    freeAccessNote: 'Free tier on grok.com / X',
    bestFor: 'Real-time web/X research + strong STEM reasoning',
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    provider: 'Google DeepMind',
    access: 'Free Tier',
    category: 'Fast / Edge',
    arenaElo: 1348,
    sweBench: 48.0,
    gpqaDiamond: 74.0,
    aime2025: 72.0,
    contextWindow: '1M',
    techUsed: 'Distilled MoE + Adaptive Thinking Budget',
    freeAccessNote: 'Generous Free Tier on Google AI Studio API (1500 req/day)',
    bestFor: 'High-speed apps, RAG pipelines, real-time voice/vision agents',
  },
  {
    id: 'mistral-small-3',
    name: 'Mistral Small 3.1 (24B)',
    provider: 'Mistral AI',
    access: 'Free / Open',
    category: 'Fast / Edge',
    arenaElo: 1275,
    sweBench: 34.0,
    gpqaDiamond: 54.0,
    aime2025: 42.0,
    contextWindow: '128K',
    techUsed: 'Compact Dense Transformer + Vision Encoder (Apache 2.0)',
    freeAccessNote: '100% Apache 2.0 Open-Weights — Runs on single RTX 3090/4090 or Mac',
    bestFor: 'Edge/on-device deployment, low-latency private enterprise apps',
  },
];

export const AI_CORE_TECH: AiCoreTech[] = [
  {
    name: 'Mixture of Experts (MoE)',
    tag: 'Efficiency',
    summary:
      'Routes each token to only 2–8 specialized sub-networks ("experts") out of 64–256, giving 600B+ parameter knowledge at 30B compute cost.',
    usedBy: 'DeepSeek-V3/R1, Gemini 2.5, Llama 4, Mixtral',
  },
  {
    name: 'Test-Time Compute & GRPO RL',
    tag: 'Reasoning',
    summary:
      'Instead of only scaling pretraining, models use Reinforcement Learning (GRPO / RLVR) to think step-by-step, verify code/math, and backtrack before answering.',
    usedBy: 'OpenAI o3, DeepSeek-R1, Gemini 2.5 Pro, Claude Thinking',
  },
  {
    name: 'MLA & FlashAttention-3',
    tag: 'Memory & Speed',
    summary:
      'Multi-Head Latent Attention compresses KV-cache by 90%+, while FlashAttention-3 fuses GPU SRAM operations for 128K–10M token context windows.',
    usedBy: 'DeepSeek-R1/V3, Llama 4 Scout, vLLM, TensorRT-LLM',
  },
  {
    name: 'RAG + Hybrid Vector Search',
    tag: 'Grounding',
    summary:
      'Combines dense embeddings (HNSW) + BM25 keyword search + Rerankers to inject private docs, reducing hallucinations without retraining.',
    usedBy: 'pgvector, Qdrant, Pinecone, LangGraph, LlamaIndex',
  },
  {
    name: 'MCP & Agentic Tool Use',
    tag: 'Autonomy',
    summary:
      'Model Context Protocol (MCP) standardizes how LLMs connect to databases, terminals, browsers, and APIs for multi-step autonomous workflows.',
    usedBy: 'Claude, Antigravity, Cursor, OpenAI Agents SDK',
  },
  {
    name: 'Quantization (FP8 / GGUF / AWQ)',
    tag: 'Local & Edge',
    summary:
      'Shrinks 16-bit weights down to 8-bit or 4-bit with minimal accuracy loss, letting laptops and edge NPUs run powerful models offline.',
    usedBy: 'Ollama, llama.cpp, HuggingFace Optimum, Qualcomm/Apple NPU',
  },
];

export const AI_SECTOR_INNOVATIONS: AiSectorTech[] = [
  {
    sector: 'Defence & Aerospace',
    title: 'Autonomous Drone Swarms & CCA',
    techStack: 'Edge Vision (YOLO/ViT) + Multi-Agent RL + Mesh Comms + SLAM',
    impact:
      'Coordinated drone swarms share targets, fly GPS-denied routes via visual-inertial odometry, and assist manned fighter jets (Collaborative Combat Aircraft).',
    realExamples: 'Anduril Lattice, Shield AI Hivemind, India iDEX Swarm Drones',
  },
  {
    sector: 'Defence & Aerospace',
    title: 'Satellite SAR & ISR Target Recognition',
    techStack: 'Multimodal Geo-Foundation Models + SAR Radar CNNs + Change Detection',
    impact:
      'Detects camouflaged vehicles, naval vessels, and border infrastructure changes through clouds and night using Synthetic Aperture Radar (SAR).',
    realExamples: 'Palantir AIP, Maxar / Capella Space AI, DRDO ISR analytics',
  },
  {
    sector: 'Defence & Aerospace',
    title: 'AI Cyber Defense & Electronic Warfare',
    techStack: 'RF Spectrum Transformers + Anomaly Detection + Automated Patch Agents',
    impact:
      'Identifies zero-day intrusions in milliseconds and adapts radio frequencies dynamically to counter jamming and spoofing.',
    realExamples: 'DARPA AIxCC, Cognitive EW systems',
  },
  {
    sector: 'Agriculture',
    title: 'Precision Spraying Drones & Pest Vision',
    techStack: 'Lightweight Edge CNNs/ViT + Multispectral Cameras + RTK-GPS',
    impact:
      'Scans leaves in real time to spot fungal/pest infections early and spot-sprays only affected plants—cutting pesticide & fertilizer use by 40–70%.',
    realExamples: 'DJI Agras AI, John Deere See & Spray, Indian Kisan Drones',
  },
  {
    sector: 'Agriculture',
    title: 'Satellite NDVI + Soil IoT Yield Forecasting',
    techStack: 'Time-Series Transformers + Sentinel-2 NDVI + Soil Moisture IoT',
    impact:
      'Predicts drought stress, optimal harvest dates, and exact irrigation schedules per acre using satellite + weather + soil sensor fusion.',
    realExamples: 'Cropin, IBM Environmental Intelligence, NASA/ISRO Agri-AI',
  },
  {
    sector: 'Agriculture',
    title: 'Vernacular Voice & Photo Crop Advisors',
    techStack: 'Multimodal VLMs + Speech-to-Text (Bhashini / Whisper) + RAG',
    impact:
      'Farmers snap a photo of a diseased crop and ask questions in regional languages to get instant treatment, mandi prices, and subsidy guidance.',
    realExamples: 'Kisan e-Mitra, Bhashini + Agro-RAG assistants',
  },
  {
    sector: 'Robotics & Edge',
    title: 'Vision-Language-Action (VLA) Humanoids',
    techStack: 'VLM Backbone + Diffusion Action Policies + Sim-to-Real RL',
    impact:
      'Robots understand natural language commands ("sort the red boxes") and execute dexterous manipulation in factories and warehouses.',
    realExamples: 'Figure Helix, NVIDIA GR00T N1, Google DeepMind Gemini Robotics',
  },
  {
    sector: 'Healthcare & Science',
    title: 'Protein Structure & Drug Discovery AI',
    techStack: 'Diffusion Models (AlphaFold 3) + Equivariant Graph Neural Networks',
    impact:
      'Predicts protein-ligand binding in minutes instead of years of wet-lab crystallography, accelerating cancer and antibiotic discovery.',
    realExamples: 'Isomorphic Labs AlphaFold 3, EvolutionaryScale ESM3',
  },
];

export const DSA_SYLLABUS_TOPICS: DsaTopicSection[] = [
  {
    id: 'arrays-hashing',
    title: '1. Arrays & Hashing',
    syllabusConcepts: ['HashMap / HashSet', 'Prefix Sums', 'Frequency Counting', 'In-place Array'],
    questions: [
      { id: 'lc-1', number: 1, title: 'Two Sum', slug: 'two-sum', difficulty: 'Easy', pattern: 'HashMap Complement' },
      { id: 'lc-49', number: 49, title: 'Group Anagrams', slug: 'group-anagrams', difficulty: 'Medium', pattern: 'Char Count Key' },
      { id: 'lc-238', number: 238, title: 'Product of Array Except Self', slug: 'product-of-array-except-self', difficulty: 'Medium', pattern: 'Prefix & Suffix' },
      { id: 'lc-128', number: 128, title: 'Longest Consecutive Sequence', slug: 'longest-consecutive-sequence', difficulty: 'Medium', pattern: 'HashSet Sequence Start' },
      { id: 'lc-560', number: 560, title: 'Subarray Sum Equals K', slug: 'subarray-sum-equals-k', difficulty: 'Medium', pattern: 'Prefix Sum + Map' },
    ],
  },
  {
    id: 'two-pointers-window',
    title: '2. Two Pointers & Sliding Window',
    syllabusConcepts: ['Converging Pointers', 'Fixed & Variable Window', 'Partitioning'],
    questions: [
      { id: 'lc-15', number: 15, title: '3Sum', slug: '3sum', difficulty: 'Medium', pattern: 'Sort + Two Pointers' },
      { id: 'lc-11', number: 11, title: 'Container With Most Water', slug: 'container-with-most-water', difficulty: 'Medium', pattern: 'Greedy Two Pointers' },
      { id: 'lc-3', number: 3, title: 'Longest Substring Without Repeating Characters', slug: 'longest-substring-without-repeating-characters', difficulty: 'Medium', pattern: 'Variable Sliding Window' },
      { id: 'lc-42', number: 42, title: 'Trapping Rain Water', slug: 'trapping-rain-water', difficulty: 'Hard', pattern: 'Two Pointers / Max Tracking' },
      { id: 'lc-76', number: 76, title: 'Minimum Window Substring', slug: 'minimum-window-substring', difficulty: 'Hard', pattern: 'Sliding Window + Need Count' },
    ],
  },
  {
    id: 'stack-queue',
    title: '3. Stack & Monotonic Stack',
    syllabusConcepts: ['LIFO Parsing', 'Next Greater Element', 'Monotonic Deque'],
    questions: [
      { id: 'lc-20', number: 20, title: 'Valid Parentheses', slug: 'valid-parentheses', difficulty: 'Easy', pattern: 'Matching Stack' },
      { id: 'lc-155', number: 155, title: 'Min Stack', slug: 'min-stack', difficulty: 'Medium', pattern: 'Aux Min Tracking' },
      { id: 'lc-739', number: 739, title: 'Daily Temperatures', slug: 'daily-temperatures', difficulty: 'Medium', pattern: 'Monotonic Decreasing Stack' },
      { id: 'lc-84', number: 84, title: 'Largest Rectangle in Histogram', slug: 'largest-rectangle-in-histogram', difficulty: 'Hard', pattern: 'Monotonic Stack Bounds' },
    ],
  },
  {
    id: 'binary-search',
    title: '4. Binary Search',
    syllabusConcepts: ['Lower/Upper Bound', 'Rotated Sorted Array', 'Binary Search on Answer'],
    questions: [
      { id: 'lc-704', number: 704, title: 'Binary Search', slug: 'binary-search', difficulty: 'Easy', pattern: 'Classic Bisection' },
      { id: 'lc-33', number: 33, title: 'Search in Rotated Sorted Array', slug: 'search-in-rotated-sorted-array', difficulty: 'Medium', pattern: 'Half-Sorted Check' },
      { id: 'lc-875', number: 875, title: 'Koko Eating Bananas', slug: 'koko-eating-bananas', difficulty: 'Medium', pattern: 'Binary Search on Answer' },
      { id: 'lc-4', number: 4, title: 'Median of Two Sorted Arrays', slug: 'median-of-two-sorted-arrays', difficulty: 'Hard', pattern: 'Partition Binary Search' },
    ],
  },
  {
    id: 'linked-list',
    title: '5. Linked List',
    syllabusConcepts: ['Reversal', 'Fast & Slow Pointers', 'Merge & LRU Cache'],
    questions: [
      { id: 'lc-206', number: 206, title: 'Reverse Linked List', slug: 'reverse-linked-list', difficulty: 'Easy', pattern: 'Iterative Pointer Flip' },
      { id: 'lc-141', number: 141, title: 'Linked List Cycle', slug: 'linked-list-cycle', difficulty: 'Easy', pattern: 'Floyd Tortoise & Hare' },
      { id: 'lc-146', number: 146, title: 'LRU Cache', slug: 'lru-cache', difficulty: 'Medium', pattern: 'Doubly Linked List + Map' },
      { id: 'lc-23', number: 23, title: 'Merge k Sorted Lists', slug: 'merge-k-sorted-lists', difficulty: 'Hard', pattern: 'Min-Heap / Divide & Conquer' },
    ],
  },
  {
    id: 'trees-bst',
    title: '6. Trees & BST',
    syllabusConcepts: ['DFS Traversals', 'BFS Level Order', 'LCA', 'BST Validation & Construction'],
    questions: [
      { id: 'lc-226', number: 226, title: 'Invert Binary Tree', slug: 'invert-binary-tree', difficulty: 'Easy', pattern: 'Recursive Swap' },
      { id: 'lc-102', number: 102, title: 'Binary Tree Level Order Traversal', slug: 'binary-tree-level-order-traversal', difficulty: 'Medium', pattern: 'Queue BFS' },
      { id: 'lc-98', number: 98, title: 'Validate Binary Search Tree', slug: 'validate-binary-search-tree', difficulty: 'Medium', pattern: 'Min/Max Range DFS' },
      { id: 'lc-236', number: 236, title: 'Lowest Common Ancestor of a Binary Tree', slug: 'lowest-common-ancestor-of-a-binary-tree', difficulty: 'Medium', pattern: 'Postorder Bubble-up' },
      { id: 'lc-124', number: 124, title: 'Binary Tree Maximum Path Sum', slug: 'binary-tree-maximum-path-sum', difficulty: 'Hard', pattern: 'Tree DP / Global Max' },
    ],
  },
  {
    id: 'heap-trie',
    title: '7. Heap / Priority Queue & Tries',
    syllabusConcepts: ['Top-K Elements', 'Two Heaps Median', 'Prefix Tree (Trie)'],
    questions: [
      { id: 'lc-215', number: 215, title: 'Kth Largest Element in an Array', slug: 'kth-largest-element-in-an-array', difficulty: 'Medium', pattern: 'Min-Heap / Quickselect' },
      { id: 'lc-295', number: 295, title: 'Find Median from Data Stream', slug: 'find-median-from-data-stream', difficulty: 'Hard', pattern: 'Max-Heap + Min-Heap' },
      { id: 'lc-208', number: 208, title: 'Implement Trie (Prefix Tree)', slug: 'implement-trie-prefix-tree', difficulty: 'Medium', pattern: '26-way TrieNode' },
      { id: 'lc-212', number: 212, title: 'Word Search II', slug: 'word-search-ii', difficulty: 'Hard', pattern: 'Trie + Grid Backtracking' },
    ],
  },
  {
    id: 'backtracking',
    title: '8. Backtracking & Recursion',
    syllabusConcepts: ['Subsets & Permutations', 'Combination Sum', 'Pruning & N-Queens'],
    questions: [
      { id: 'lc-78', number: 78, title: 'Subsets', slug: 'subsets', difficulty: 'Medium', pattern: 'Pick / Skip Recursion' },
      { id: 'lc-39', number: 39, title: 'Combination Sum', slug: 'combination-sum', difficulty: 'Medium', pattern: 'Unbounded DFS' },
      { id: 'lc-46', number: 46, title: 'Permutations', slug: 'permutations', difficulty: 'Medium', pattern: 'Visited / Swap DFS' },
      { id: 'lc-51', number: 51, title: 'N-Queens', slug: 'n-queens', difficulty: 'Hard', pattern: 'Col & Diagonal Sets' },
    ],
  },
  {
    id: 'graphs',
    title: '9. Graphs (BFS, DFS, Topo, Dijkstra, DSU)',
    syllabusConcepts: ['Grid BFS/DFS', 'Topological Sort (Kahn)', 'Union-Find (DSU)', 'Dijkstra / MST'],
    questions: [
      { id: 'lc-200', number: 200, title: 'Number of Islands', slug: 'number-of-islands', difficulty: 'Medium', pattern: 'Grid Flood Fill' },
      { id: 'lc-207', number: 207, title: 'Course Schedule', slug: 'course-schedule', difficulty: 'Medium', pattern: 'Kahn Topological Sort' },
      { id: 'lc-994', number: 994, title: 'Rotting Oranges', slug: 'rotting-oranges', difficulty: 'Medium', pattern: 'Multi-Source BFS' },
      { id: 'lc-743', number: 743, title: 'Network Delay Time', slug: 'network-delay-time', difficulty: 'Medium', pattern: 'Dijkstra Min-Heap' },
      { id: 'lc-127', number: 127, title: 'Word Ladder', slug: 'word-ladder', difficulty: 'Hard', pattern: 'Shortest Path BFS' },
    ],
  },
  {
    id: 'dynamic-programming',
    title: '10. Dynamic Programming (1D, 2D, Knapsack, LIS)',
    syllabusConcepts: ['Memoization & Tabulation', '0/1 & Unbounded Knapsack', 'LIS / LCS', 'Grid DP'],
    questions: [
      { id: 'lc-70', number: 70, title: 'Climbing Stairs', slug: 'climbing-stairs', difficulty: 'Easy', pattern: '1D Fibonacci DP' },
      { id: 'lc-198', number: 198, title: 'House Robber', slug: 'house-robber', difficulty: 'Medium', pattern: 'Take / Skip 1D DP' },
      { id: 'lc-322', number: 322, title: 'Coin Change', slug: 'coin-change', difficulty: 'Medium', pattern: 'Unbounded Knapsack' },
      { id: 'lc-300', number: 300, title: 'Longest Increasing Subsequence', slug: 'longest-increasing-subsequence', difficulty: 'Medium', pattern: 'DP / Patience Binary Search' },
      { id: 'lc-1143', number: 1143, title: 'Longest Common Subsequence', slug: 'longest-common-subsequence', difficulty: 'Medium', pattern: '2D String DP' },
      { id: 'lc-72', number: 72, title: 'Edit Distance', slug: 'edit-distance', difficulty: 'Medium', pattern: '2D Levenshtein DP' },
    ],
  },
  {
    id: 'greedy-bits',
    title: '11. Greedy, Intervals & Bit Manipulation',
    syllabusConcepts: ['Interval Merging', 'Jump Game', 'XOR / Bitmasks'],
    questions: [
      { id: 'lc-53', number: 53, title: 'Maximum Subarray', slug: 'maximum-subarray', difficulty: 'Medium', pattern: 'Kadane Algorithm' },
      { id: 'lc-56', number: 56, title: 'Merge Intervals', slug: 'merge-intervals', difficulty: 'Medium', pattern: 'Sort by Start' },
      { id: 'lc-55', number: 55, title: 'Jump Game', slug: 'jump-game', difficulty: 'Medium', pattern: 'Max Reach Greedy' },
      { id: 'lc-136', number: 136, title: 'Single Number', slug: 'single-number', difficulty: 'Easy', pattern: 'XOR Cancellation' },
      { id: 'lc-338', number: 338, title: 'Counting Bits', slug: 'counting-bits', difficulty: 'Easy', pattern: 'DP + i >> 1' },
    ],
  },
];

export const CODEFORCES_LADDER: CodeforcesLadderProblem[] = [
  { id: 'cf-4A', name: 'Watermelon', contestId: 4, index: 'A', rating: 800, tags: ['math', 'brute force'] },
  { id: 'cf-71A', name: 'Way Too Long Words', contestId: 71, index: 'A', rating: 800, tags: ['strings'] },
  { id: 'cf-231A', name: 'Team', contestId: 231, index: 'A', rating: 800, tags: ['greedy'] },
  { id: 'cf-1A', name: 'Theatre Square', contestId: 1, index: 'A', rating: 1000, tags: ['math'] },
  { id: 'cf-118A', name: 'String Task', contestId: 118, index: 'A', rating: 1000, tags: ['strings'] },
  { id: 'cf-466A', name: 'Cheap Travel', contestId: 466, index: 'A', rating: 1200, tags: ['greedy', 'implementation'] },
  { id: 'cf-492B', name: 'Vanya and Lanterns', contestId: 492, index: 'B', rating: 1200, tags: ['binary search', 'sortings'] },
  { id: 'cf-25A', name: 'IQ test', contestId: 25, index: 'A', rating: 1300, tags: ['brute force'] },
  { id: 'cf-455A', name: 'Boredom', contestId: 455, index: 'A', rating: 1500, tags: ['dp'] },
  { id: 'cf-550A', name: 'Two Substrings', contestId: 550, index: 'A', rating: 1500, tags: ['dp', 'greedy', 'strings'] },
  { id: 'cf-1398C', name: 'Good Subarrays', contestId: 1398, index: 'C', rating: 1600, tags: ['dp', 'math', 'two pointers'] },
  { id: 'cf-474D', name: 'Flowers', contestId: 474, index: 'D', rating: 1700, tags: ['dp'] },
];
