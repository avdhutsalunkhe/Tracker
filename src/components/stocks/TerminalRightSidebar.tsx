import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  List,
  Bell,
  Layers,
  Sparkles,
  ShoppingCart,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Plus,
  Pause,
  Play,
  Database,
  Loader2,
  ShieldAlert,
  Bot,
  RefreshCw,
} from 'lucide-react';
import { ChartDrawing } from './DrawingToolbar';
import { Candle } from '../../lib/stockIndicators';
import { StrategyEvaluation } from '../../lib/intradayStrategyEngine';
import { generateHighVolumeText, getGeminiApiKey } from '../../lib/geminiClient';

export interface PriceAlert {
  id: string;
  symbol: string;
  condition: 'price_above' | 'price_below' | 'rsi_above_70' | 'rsi_below_30';
  targetPrice: number;
  active: boolean;
  triggeredAt?: string;
}

export interface PaperOrder {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  orderType: 'Market' | 'Limit' | 'Stop';
  qty: number;
  entryPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  createdAt: string;
}

export type RightWidgetTab = 'ai' | 'watchlist' | 'alerts' | 'objects' | 'orders';

interface TerminalRightSidebarProps {
  activeTab: RightWidgetTab;
  onChangeTab: (t: RightWidgetTab) => void;
  symbol: string;
  watchlist: Array<{ symbol: string; label: string; tagColor: string }>;
  onSelectSymbol: (sym: string) => void;
  currentPrice: number;
  dayHigh: number;
  dayLow: number;
  vwap: number;
  rsi: number | null;
  crosshairBar: Candle | null;
  // Alerts
  alerts: PriceAlert[];
  onAddAlert: (a: PriceAlert) => void;
  onToggleAlert: (id: string) => void;
  onDeleteAlert: (id: string) => void;
  // Object Tree (Drawings)
  drawings: ChartDrawing[];
  onToggleDrawingHidden: (id: string) => void;
  onToggleDrawingLocked: (id: string) => void;
  onDeleteDrawing: (id: string) => void;
  // Paper Orders
  orders: PaperOrder[];
  onPlaceOrder: (o: Omit<PaperOrder, 'id' | 'createdAt'>) => void;
  onCloseOrder: (id: string) => void;
  // AI Signal & MongoDB
  tradeAction: 'BUY' | 'SELL' | 'HOLD';
  strategyEngine?: { best: StrategyEvaluation; ranked: StrategyEvaluation[] } | null;
  analysisSummary: {
    bias: string;
    confidence: string;
    entryZone: string;
    stopLoss: string;
    target1: string;
    target2: string;
    riskReward: string;
    supports: string[];
    resistances: string[];
    reasoning: string;
    caution: string;
    strategyName?: string;
    subStrategy?: string;
  } | null;
  liveAiStatus: string;
  liveAiVerdict: string;
  onToggleLiveAi: () => void;
  onSaveMongo: () => void;
  savingMongo: boolean;
}

export const TerminalRightSidebar: React.FC<TerminalRightSidebarProps> = ({
  activeTab,
  onChangeTab,
  symbol,
  watchlist,
  onSelectSymbol,
  currentPrice,
  dayHigh,
  dayLow,
  vwap,
  rsi,
  crosshairBar,
  alerts,
  onAddAlert,
  onToggleAlert,
  onDeleteAlert,
  drawings,
  onToggleDrawingHidden,
  onToggleDrawingLocked,
  onDeleteDrawing,
  orders,
  onPlaceOrder,
  onCloseOrder,
  tradeAction,
  strategyEngine,
  analysisSummary,
  liveAiStatus,
  liveAiVerdict,
  onToggleLiveAi,
  onSaveMongo,
  savingMongo,
}) => {
  // Alert form
  const [alertCond, setAlertCond] = useState<PriceAlert['condition']>('price_above');
  const [alertPrice, setAlertPrice] = useState('');

  // Order form
  const [orderSide, setOrderSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<'Market' | 'Limit' | 'Stop'>('Market');
  const [orderQty, setOrderQty] = useState(10);
  const [limitPrice, setLimitPrice] = useState('');
  const [slPrice, setSlPrice] = useState('');
  const [tpPrice, setTpPrice] = useState('');

  // Simulated Level-2 Depth of Market around current LTP
  const domLevels = useMemo(() => {
    const step = Math.max(0.05, Number((currentPrice * 0.0005).toFixed(2)));
    const asks = [4, 3, 2, 1].map((i) => ({
      price: Number((currentPrice + step * i).toFixed(2)),
      size: 120 * i + Math.round((currentPrice * i) % 90),
    }));
    const bids = [1, 2, 3, 4].map((i) => ({
      price: Number((currentPrice - step * i).toFixed(2)),
      size: 140 * i + Math.round((currentPrice * (i + 1)) % 85),
    }));
    return { asks, bids };
  }, [currentPrice]);

  // ── Auto Marathi + English (Gen-Z) Market Bot (No questions needed!) ────────
  const [botMessages, setBotMessages] = useState<Array<{ time: string; text: string; source: 'AI' | 'Live' }>>([]);
  const [botLoading, setBotLoading] = useState(false);
  const lastBotSigRef = useRef<string>('');

  const buildInstantMinglishMsg = () => {
    if (!analysisSummary || currentPrice <= 0) return '';
    const strat = strategyEngine?.best?.strategyName || 'Intraday Setup';
    const sub = strategyEngine?.best?.subStrategy || '';
    const rsiStr = rsi != null ? rsi.toFixed(1) : '--';
    const sup = analysisSummary.supports[0] || '--';
    const res = analysisSummary.resistances[0] || '--';

    if (tradeAction === 'BUY') {
      return `मार्केट पूर्णपणे बुलिश आहे 🔥! ${symbol} सध्या ₹${currentPrice.toFixed(2)} वर ट्रेड होत आहे (VWAP ₹${vwap.toFixed(2)} च्या वर). ${strat}${sub ? ` (${sub})` : ''} सक्रिय आहे — एन्ट्री ${analysisSummary.entryZone}, स्टॉपलॉस ${analysisSummary.stopLoss} कडक ठेवा आणि टार्गेट ${analysisSummary.target1} / ${analysisSummary.target2} वर लक्ष ठेवा. RSI ${rsiStr} वर आहे, घाई करू नका आणि रिस्क मॅनेज करा 💪`;
    }
    if (tradeAction === 'SELL') {
      if (rsi != null && rsi <= 25) {
        return `ट्रेंड बेअरिश आहे पण RSI ${rsiStr} वर पूर्णपणे ओव्हरसोल्ड झाला आहे 👀! ${symbol} ₹${currentPrice.toFixed(2)} वर आहे (VWAP ₹${vwap.toFixed(2)} च्या खाली). नवीन शॉर्ट पोझिशन घेताना सावध राहा — स्टॉपलॉस ${analysisSummary.stopLoss} घट्ट ठेवा, सपोर्ट ${sup} जवळ बाउन्स येऊ शकतो ⚠️`;
      }
      return `सावधान 📉! ${symbol} ₹${currentPrice.toFixed(2)} वर VWAP (₹${vwap.toFixed(2)}) च्या खाली आला आहे. ${strat}${sub ? ` (${sub})` : ''} नुसार SELL सेटअप दिसतोय — स्टॉपलॉस ${analysisSummary.stopLoss} ठेवा आणि टार्गेट ${analysisSummary.target1} / ${analysisSummary.target2} साठी तयार राहा. जास्त लीव्हरेज घेऊ नका 🚨`;
    }
    return `मार्केट सध्या थोडे साइडवेज मोडमध्ये आहे 😴. ${symbol} ₹${currentPrice.toFixed(2)} जवळ रेंजमध्ये फिरत आहे (RSI ${rsiStr}). फेकआउटमध्ये अडकू नका — रेझिस्टन्स ${res} ब्रेक किंवा सपोर्ट ${sup} ब्रेकडाउनची वाट पहा आणि मगच योग्य एन्ट्री घ्या 🎯`;
  };

  const fetchAiMinglishUpdate = async () => {
    const instant = buildInstantMinglishMsg();
    if (!instant) return;
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

    if (!getGeminiApiKey()) {
      setBotMessages((prev) => [{ time: nowTime, text: instant, source: 'Live' as const }, ...prev].slice(0, 6));
      return;
    }

    setBotLoading(true);
    try {
      const strat = strategyEngine?.best?.strategyName || 'Intraday';
      const sub = strategyEngine?.best?.subStrategy || '';
      const prompt = `Give a short 2-3 sentence live stock market update STRICTLY in Marathi Devanagari script (मराठी लिपीत, उदा. "मार्केट बुलिश आहे", "स्टॉपलॉस कडक ठेवा", "घाई करू नका") for ${symbol}. Do NOT write Marathi in English/Roman letters.
Price: ₹${currentPrice.toFixed(2)}, VWAP: ₹${vwap.toFixed(2)}, RSI(14): ${rsi ?? '--'}, Action: ${tradeAction}, Strategy: ${strat} (${sub}), SL: ${analysisSummary?.stopLoss}, Targets: ${analysisSummary?.target1} / ${analysisSummary?.target2}.
Be direct, actionable, no questions, just pure market trend + key level callout in Marathi.`;
      const { text } = await generateHighVolumeText(
        'You are an experienced Mumbai/Pune stock trader speaking strictly in clean, natural Marathi Devanagari script (मराठी). Never write Marathi words in Roman/English letters.',
        prompt
      );
      setBotMessages((prev) => [{ time: nowTime, text: text.trim(), source: 'AI' as const }, ...prev].slice(0, 6));
    } catch {
      setBotMessages((prev) => [{ time: nowTime, text: instant, source: 'Live' as const }, ...prev].slice(0, 6));
    } finally {
      setBotLoading(false);
    }
  };

  // Automatically push a fresh Minglish update whenever symbol, action, or strategy shifts
  useEffect(() => {
    if (!analysisSummary || currentPrice <= 0) return;
    const sig = `${symbol}:${tradeAction}:${strategyEngine?.best?.id || ''}:${strategyEngine?.best?.subStrategy || ''}`;
    if (lastBotSigRef.current === sig) return;
    lastBotSigRef.current = sig;
    fetchAiMinglishUpdate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, tradeAction, strategyEngine?.best?.id, strategyEngine?.best?.subStrategy, Boolean(analysisSummary)]);

  // Technical Gauge Label
  const gaugeLabel = useMemo(() => {
    if (!analysisSummary) return 'Neutral';
    if (tradeAction === 'BUY' && analysisSummary.confidence === 'High') return 'Strong Buy';
    if (tradeAction === 'BUY') return 'Buy';
    if (tradeAction === 'SELL' && analysisSummary.confidence === 'High') return 'Strong Sell';
    if (tradeAction === 'SELL') return 'Sell';
    return 'Neutral';
  }, [tradeAction, analysisSummary]);

  return (
    <div className="bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl shadow-xs flex flex-col overflow-hidden h-fit">
      {/* Widget Bar Tabs */}
      <div className="grid grid-cols-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
        {(
          [
            { id: 'ai', label: 'AI', icon: Sparkles },
            { id: 'watchlist', label: 'Watch', icon: List },
            { id: 'alerts', label: 'Alerts', icon: Bell },
            { id: 'objects', label: 'Layers', icon: Layers },
            { id: 'orders', label: 'Order', icon: ShoppingCart },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onChangeTab(id)}
            className={`py-2.5 flex flex-col items-center gap-0.5 text-[10px] font-bold border-b-2 transition-colors ${
              activeTab === id
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-darkCard'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="p-4 space-y-3 text-xs">
        {/* ─── TAB 1: AI SIGNAL & MONGO SAVE ────────────────────────────────── */}
        {activeTab === 'ai' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-slate-900 dark:text-slate-100">
                Real-Time Signal
              </span>
              <button
                type="button"
                onClick={onToggleLiveAi}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                  liveAiStatus === 'connected'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                    : 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-300'
                }`}
              >
                {liveAiStatus === 'connecting'
                  ? 'Connecting...'
                  : liveAiStatus === 'connected'
                  ? 'Live AI ON'
                  : 'Live AI (Unlimited)'}
              </button>
            </div>

            {analysisSummary && (
              <>
                <div
                  className={`rounded-xl p-3 border flex items-center justify-between ${
                    tradeAction === 'BUY'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : tradeAction === 'SELL'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-bold uppercase opacity-80">Action</div>
                    <div className="text-xl font-black">{tradeAction}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold">
                      {analysisSummary.bias} ({analysisSummary.confidence})
                    </div>
                    {liveAiVerdict && (
                      <div className="text-[10px] max-w-[160px] truncate opacity-90">
                        {liveAiVerdict}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/60">
                    <div className="text-[10px] text-slate-400 font-bold">ENTRY</div>
                    <div className="font-bold">{analysisSummary.entryZone}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-rose-50/70 dark:bg-rose-950/30">
                    <div className="text-[10px] text-rose-500 font-bold">STOP LOSS</div>
                    <div className="font-bold text-rose-600 dark:text-rose-400">
                      {analysisSummary.stopLoss}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30">
                    <div className="text-[10px] text-emerald-600 font-bold">TARGETS</div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400">
                      {analysisSummary.target1} · {analysisSummary.target2}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30">
                    <div className="text-[10px] text-indigo-500 font-bold">R:R</div>
                    <div className="font-bold text-indigo-600 dark:text-indigo-400">
                      {analysisSummary.riskReward}
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
                  {(analysisSummary.strategyName || strategyEngine?.best) && (
                    <div className="flex items-center justify-between gap-1 pb-1 border-b border-slate-200/70 dark:border-slate-800">
                      <span className="font-extrabold text-indigo-600 dark:text-indigo-400">
                        {analysisSummary.strategyName || strategyEngine?.best.strategyName}
                      </span>
                      {strategyEngine?.best && (
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-500">
                          {strategyEngine.best.fitScore}% Fit
                        </span>
                      )}
                    </div>
                  )}
                  {(analysisSummary.subStrategy || strategyEngine?.best.subStrategy) && (
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      Sub-Strategy: {analysisSummary.subStrategy || strategyEngine?.best.subStrategy}
                    </div>
                  )}
                  <div>{analysisSummary.reasoning}</div>
                  {strategyEngine?.best && (
                    <div className="text-[10px] text-slate-400 pt-0.5">
                      Rule: {strategyEngine.best.executionRule} · {strategyEngine.best.winRateProfile}
                    </div>
                  )}
                </div>

                {strategyEngine && strategyEngine.ranked.length > 0 && (
                  <details className="rounded-xl border border-slate-200 dark:border-slate-800 p-2">
                    <summary className="text-[10px] font-bold uppercase text-slate-500 cursor-pointer select-none">
                      All 6 Strategies Live Scoreboard
                    </summary>
                    <div className="mt-2 space-y-1">
                      {strategyEngine.ranked.map((s) => (
                        <div key={s.id} className="flex items-center justify-between text-[10px]">
                          <span className="truncate font-semibold">{s.strategyName}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-bold ${
                                s.action === 'BUY'
                                  ? 'text-emerald-500'
                                  : s.action === 'SELL'
                                  ? 'text-rose-500'
                                  : 'text-amber-500'
                              }`}
                            >
                              {s.action}
                            </span>
                            <span className="font-mono text-slate-400">{s.fitScore}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                <div className="p-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{analysisSummary.caution}</span>
                </div>

                <button
                  type="button"
                  onClick={onSaveMongo}
                  disabled={savingMongo}
                  className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5"
                >
                  {savingMongo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Database className="w-3.5 h-3.5" />
                  )}
                  Save to MongoDB Atlas
                </button>

                {/* Auto Marathi + English (Gen-Z) Market Bot Box */}
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/30 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Bot className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span className="font-extrabold text-[11px] text-slate-900 dark:text-slate-100">
                        Auto Market Buddy (मराठी)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={fetchAiMinglishUpdate}
                      disabled={botLoading}
                      className="p-1 rounded-lg hover:bg-indigo-100 dark:hover:bg-slate-800 text-indigo-600 dark:text-indigo-400"
                      title="Refresh auto analysis"
                    >
                      <RefreshCw className={`w-3 h-3 ${botLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                    {botMessages.length === 0 ? (
                      <div className="text-[11px] text-slate-400 py-3 text-center">
                        Auto-analyzing market trend in Marathi + English...
                      </div>
                    ) : (
                      botMessages.map((m, idx) => (
                        <div
                          key={idx}
                          className={`p-2.5 rounded-xl text-[11px] leading-relaxed border ${
                            idx === 0
                              ? 'bg-white dark:bg-slate-800/90 border-indigo-200 dark:border-indigo-700/60 text-slate-800 dark:text-slate-100 shadow-2xs'
                              : 'bg-slate-50/80 dark:bg-slate-900/60 border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[9px] font-bold uppercase text-indigo-500 mb-1">
                            <span>{m.source === 'AI' ? 'AI Buddy' : 'Live Buddy'}</span>
                            <span className="font-mono text-slate-400">{m.time}</span>
                          </div>
                          <div>{m.text}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ─── TAB 2: WATCHLIST & TECHNICAL GAUGE ───────────────────────────── */}
        {activeTab === 'watchlist' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-500 uppercase text-[10px]">
                  Technical Gauge ({symbol})
                </span>
                <span className="font-extrabold text-indigo-600 dark:text-indigo-400">
                  {gaugeLabel}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 flex justify-between">
                <span>Day L: ₹{dayLow.toFixed(2)}</span>
                <span>Day H: ₹{dayHigh.toFixed(2)}</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-500"
                  style={{
                    width: `${
                      dayHigh > dayLow
                        ? Math.min(100, Math.max(5, ((currentPrice - dayLow) / (dayHigh - dayLow)) * 100))
                        : 50
                    }%`,
                  }}
                />
              </div>
            </div>

            <div className="space-y-1 max-h-72 overflow-y-auto">
              {watchlist.map((w) => (
                <button
                  key={w.symbol}
                  type="button"
                  onClick={() => onSelectSymbol(w.symbol)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-colors ${
                    symbol === w.symbol
                      ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-400 font-bold'
                      : 'border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: w.tagColor }}
                    />
                    <span>{w.label}</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">{w.symbol}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ─── TAB 3: ALERTS MANAGER ────────────────────────────────────────── */}
        {activeTab === 'alerts' && (
          <div className="space-y-3">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 space-y-2">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Create Alert ({symbol})
              </div>
              <select
                value={alertCond}
                onChange={(e) => setAlertCond(e.target.value as PriceAlert['condition'])}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                <option value="price_above">Price Above ₹</option>
                <option value="price_below">Price Below ₹</option>
                <option value="rsi_above_70">RSI(14) &gt; 70 (Overbought)</option>
                <option value="rsi_below_30">RSI(14) &lt; 30 (Oversold)</option>
              </select>
              {(alertCond === 'price_above' || alertCond === 'price_below') && (
                <input
                  type="number"
                  step="0.05"
                  value={alertPrice}
                  onChange={(e) => setAlertPrice(e.target.value)}
                  placeholder={`Target ₹ (LTP: ${currentPrice.toFixed(2)})`}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  const target = Number(alertPrice || currentPrice);
                  onAddAlert({
                    id: `alt-${Date.now()}`,
                    symbol,
                    condition: alertCond,
                    targetPrice: target,
                    active: true,
                  });
                  setAlertPrice('');
                }}
                className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Alert
              </button>
            </div>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {alerts.length === 0 ? (
                <p className="text-center text-slate-400 py-4">No alerts yet.</p>
              ) : (
                alerts.map((a) => (
                  <div
                    key={a.id}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        {a.symbol} · {a.condition.replace(/_/g, ' ')}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {a.condition.startsWith('price') ? `₹${a.targetPrice}` : 'RSI Trigger'}
                        {a.triggeredAt ? ` · Triggered ${a.triggeredAt}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleAlert(a.id)}
                        className="p-1 text-slate-400 hover:text-indigo-500"
                      >
                        {a.active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAlert(a.id)}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ─── TAB 4: OBJECT TREE & DATA WINDOW ─────────────────────────────── */}
        {activeTab === 'objects' && (
          <div className="space-y-3">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 space-y-1 font-mono text-[11px]">
              <div className="font-sans text-[10px] font-bold uppercase text-slate-400 mb-1">
                Data Window (Crosshair)
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Open</span>
                <span>₹{(crosshairBar?.open ?? currentPrice).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">High</span>
                <span className="text-emerald-500">₹{(crosshairBar?.high ?? dayHigh).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Low</span>
                <span className="text-rose-500">₹{(crosshairBar?.low ?? dayLow).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Close</span>
                <span>₹{(crosshairBar?.close ?? currentPrice).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">VWAP / RSI</span>
                <span>
                  ₹{vwap.toFixed(2)} / {rsi ?? '--'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Drawings Object Tree ({drawings.length})
              </div>
              {drawings.length === 0 ? (
                <p className="text-slate-400 text-center py-3">
                  Use the left toolbar to draw on the chart.
                </p>
              ) : (
                drawings.map((d) => (
                  <div
                    key={d.id}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="truncate capitalize font-semibold">{d.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleDrawingHidden(d.id)}
                        className="p-1 text-slate-400 hover:text-indigo-500"
                      >
                        {d.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleDrawingLocked(d.id)}
                        className="p-1 text-slate-400 hover:text-amber-500"
                      >
                        {d.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDrawing(d.id)}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ─── TAB 5: PAPER ORDER PANEL & SIMULATED DOM ─────────────────────── */}
        {activeTab === 'orders' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              {(['BUY', 'SELL'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setOrderSide(s)}
                  className={`py-2 rounded-xl font-extrabold text-xs ${
                    orderSide === s
                      ? s === 'BUY'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {s} (Paper)
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(['Market', 'Limit', 'Stop'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOrderType(t)}
                  className={`py-1 rounded-lg text-[11px] font-bold ${
                    orderType === t
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold text-slate-400 block">Qty</label>
                <input
                  type="number"
                  min={1}
                  value={orderQty}
                  onChange={(e) => setOrderQty(Math.max(1, Number(e.target.value)))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-400 block">Price ₹</label>
                <input
                  type="number"
                  step="0.05"
                  disabled={orderType === 'Market'}
                  value={orderType === 'Market' ? currentPrice.toFixed(2) : limitPrice}
                  onChange={(e) => setLimitPrice(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-rose-500 block">Stop Loss ₹</label>
                <input
                  type="number"
                  step="0.05"
                  value={slPrice}
                  onChange={(e) => setSlPrice(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-emerald-500 block">Take Profit ₹</label>
                <input
                  type="number"
                  step="0.05"
                  value={tpPrice}
                  onChange={(e) => setTpPrice(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onPlaceOrder({
                  symbol,
                  side: orderSide,
                  orderType,
                  qty: orderQty,
                  entryPrice: orderType === 'Market' ? currentPrice : Number(limitPrice || currentPrice),
                  stopLoss: slPrice ? Number(slPrice) : undefined,
                  takeProfit: tpPrice ? Number(tpPrice) : undefined,
                })
              }
              className={`w-full py-2 rounded-xl text-white font-extrabold ${
                orderSide === 'BUY'
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              Place Paper {orderSide} Order
            </button>

            {/* Simulated Level-2 Depth of Market */}
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 space-y-1 font-mono text-[10px]">
              <div className="font-sans text-[10px] font-bold uppercase text-slate-400">
                Simulated DOM (Spread around LTP)
              </div>
              {domLevels.asks.map((a, i) => (
                <div key={i} className="flex justify-between text-rose-500">
                  <span>ASK ₹{a.price.toFixed(2)}</span>
                  <span>{a.size}</span>
                </div>
              ))}
              <div className="border-y border-slate-200 dark:border-slate-700 py-0.5 text-center font-bold text-indigo-500">
                LTP ₹{currentPrice.toFixed(2)}
              </div>
              {domLevels.bids.map((b, i) => (
                <div key={i} className="flex justify-between text-emerald-500">
                  <span>BID ₹{b.price.toFixed(2)}</span>
                  <span>{b.size}</span>
                </div>
              ))}
            </div>

            {orders.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Open Paper Positions ({orders.length})
                </div>
                {orders.map((o) => {
                  const pnl =
                    o.side === 'BUY'
                      ? (currentPrice - o.entryPrice) * o.qty
                      : (o.entryPrice - currentPrice) * o.qty;
                  return (
                    <div
                      key={o.id}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span
                          className={`font-extrabold ${
                            o.side === 'BUY' ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {o.side}
                        </span>{' '}
                        {o.qty} {o.symbol} @ ₹{o.entryPrice.toFixed(2)}
                        <div className={`font-mono font-bold ${pnl >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                          P&amp;L: {pnl >= 0 ? '+' : ''}₹{pnl.toFixed(2)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onCloseOrder(o.id)}
                        className="px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-bold"
                      >
                        Close
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
