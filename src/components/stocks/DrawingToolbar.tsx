import React, { useState } from 'react';
import {
  MousePointer2,
  TrendingUp,
  SlidersHorizontal,
  Brush,
  Type,
  Activity,
  Ruler,
  Magnet,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Trash2,
  Pin,
  Repeat,
  ChevronRight,
  Target,
} from 'lucide-react';

export type DrawingToolId =
  | 'cursor'
  | 'measure'
  | 'trendline'
  | 'ray'
  | 'extended_line'
  | 'horizontal'
  | 'vertical'
  | 'cross_line'
  | 'parallel_channel'
  | 'regression'
  | 'fib_retracement'
  | 'fib_extension'
  | 'pitchfork'
  | 'gann_box'
  | 'brush'
  | 'highlighter'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'text'
  | 'callout'
  | 'price_label'
  | 'arrow'
  | 'elliott_wave'
  | 'head_shoulders'
  | 'abcd'
  | 'long_pos'
  | 'short_pos'
  | 'price_range'
  | 'date_range';

export interface DrawingAnchor {
  ts: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  tool: DrawingToolId;
  name: string;
  points: DrawingAnchor[];
  color: string;
  text?: string;
  locked?: boolean;
  hidden?: boolean;
}

export type MagnetMode = 'off' | 'weak' | 'strong';

interface ToolGroup {
  id: string;
  label: string;
  icon: React.ElementType;
  tools: Array<{ id: DrawingToolId; label: string }>;
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'trend',
    label: 'Trend Line Tools',
    icon: TrendingUp,
    tools: [
      { id: 'trendline', label: 'Trend Line' },
      { id: 'ray', label: 'Ray' },
      { id: 'extended_line', label: 'Extended Line' },
      { id: 'horizontal', label: 'Horizontal Line' },
      { id: 'vertical', label: 'Vertical Line' },
      { id: 'cross_line', label: 'Cross Line' },
      { id: 'parallel_channel', label: 'Parallel Channel' },
      { id: 'regression', label: 'Regression Trend' },
    ],
  },
  {
    id: 'fib',
    label: 'Gann & Fibonacci',
    icon: SlidersHorizontal,
    tools: [
      { id: 'fib_retracement', label: 'Fib Retracement' },
      { id: 'fib_extension', label: 'Trend-Based Fib Extension' },
      { id: 'pitchfork', label: 'Pitchfork' },
      { id: 'gann_box', label: 'Gann Box' },
    ],
  },
  {
    id: 'shapes',
    label: 'Shapes & Brushes',
    icon: Brush,
    tools: [
      { id: 'brush', label: 'Brush (Freehand)' },
      { id: 'highlighter', label: 'Highlighter' },
      { id: 'rect', label: 'Rectangle' },
      { id: 'circle', label: 'Circle' },
      { id: 'triangle', label: 'Triangle' },
    ],
  },
  {
    id: 'text',
    label: 'Annotations & Callouts',
    icon: Type,
    tools: [
      { id: 'text', label: 'Text Box' },
      { id: 'callout', label: 'Callout' },
      { id: 'price_label', label: 'Price Label' },
      { id: 'arrow', label: 'Arrow Marker' },
    ],
  },
  {
    id: 'patterns',
    label: 'Pattern Tools',
    icon: Activity,
    tools: [
      { id: 'elliott_wave', label: 'Elliott Wave (1-2-3-4-5)' },
      { id: 'head_shoulders', label: 'Head & Shoulders' },
      { id: 'abcd', label: 'ABCD Harmonic' },
    ],
  },
  {
    id: 'prediction',
    label: 'Prediction & Measure',
    icon: Target,
    tools: [
      { id: 'long_pos', label: 'Long Position (R:R)' },
      { id: 'short_pos', label: 'Short Position (R:R)' },
      { id: 'price_range', label: 'Price Range' },
      { id: 'date_range', label: 'Date Range' },
    ],
  },
];

interface DrawingToolbarProps {
  activeTool: DrawingToolId;
  onSelectTool: (tool: DrawingToolId) => void;
  magnetMode: MagnetMode;
  onCycleMagnet: () => void;
  stayInDrawingMode: boolean;
  onToggleStayInMode: () => void;
  lockAll: boolean;
  onToggleLockAll: () => void;
  hideAll: boolean;
  onToggleHideAll: () => void;
  onDeleteAll: () => void;
  favoriteTools: DrawingToolId[];
  onToggleFavorite: (tool: DrawingToolId) => void;
  showFavoritesBar: boolean;
  onToggleFavoritesBar: () => void;
}

export const DrawingToolbar: React.FC<DrawingToolbarProps> = ({
  activeTool,
  onSelectTool,
  magnetMode,
  onCycleMagnet,
  stayInDrawingMode,
  onToggleStayInMode,
  lockAll,
  onToggleLockAll,
  hideAll,
  onToggleHideAll,
  onDeleteAll,
  favoriteTools,
  onToggleFavorite,
  showFavoritesBar,
  onToggleFavoritesBar,
}) => {
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);

  return (
    <div className="relative flex flex-col items-center gap-1 py-2 px-1 bg-white dark:bg-darkCard border border-lightBorder dark:border-darkBorder rounded-2xl shadow-xs select-none shrink-0 z-20">
      {/* Cursor */}
      <button
        type="button"
        onClick={() => {
          onSelectTool('cursor');
          setOpenGroupId(null);
        }}
        title="Crosshair / Cursor"
        className={`p-2 rounded-xl transition-colors ${
          activeTool === 'cursor'
            ? 'bg-indigo-600 text-white'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <MousePointer2 className="w-4 h-4" />
      </button>

      {/* Ruler / Measure */}
      <button
        type="button"
        onClick={() => {
          onSelectTool('measure');
          setOpenGroupId(null);
        }}
        title="Measure (Ruler: %, ₹, Bars)"
        className={`p-2 rounded-xl transition-colors ${
          activeTool === 'measure'
            ? 'bg-indigo-600 text-white'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <Ruler className="w-4 h-4" />
      </button>

      <div className="w-6 h-px bg-slate-200 dark:bg-slate-800 my-0.5" />

      {/* Tool Groups */}
      {TOOL_GROUPS.map((group) => {
        const Icon = group.icon;
        const isActiveInGroup = group.tools.some((t) => t.id === activeTool);
        const isOpen = openGroupId === group.id;
        return (
          <div key={group.id} className="relative">
            <button
              type="button"
              onClick={() => setOpenGroupId(isOpen ? null : group.id)}
              title={group.label}
              className={`p-2 rounded-xl transition-colors relative ${
                isActiveInGroup
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <ChevronRight className="w-2.5 h-2.5 absolute right-0.5 bottom-0.5 opacity-60" />
            </button>

            {isOpen && (
              <div className="absolute left-full top-0 ml-2 w-56 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 z-50 space-y-0.5">
                <div className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">
                  {group.label}
                </div>
                {group.tools.map((t) => {
                  const isFav = favoriteTools.includes(t.id);
                  return (
                    <div
                      key={t.id}
                      className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-xs ${
                        activeTool === t.id
                          ? 'bg-indigo-600 text-white font-bold'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTool(t.id);
                          setOpenGroupId(null);
                        }}
                        className="flex-1 text-left"
                      >
                        {t.label}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(t.id);
                        }}
                        title="Pin to Floating Favorite Bar"
                        className={`p-1 rounded ${
                          isFav ? 'text-amber-400' : 'opacity-40 hover:opacity-100'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <div className="w-6 h-px bg-slate-200 dark:bg-slate-800 my-0.5" />

      {/* Modifiers: Magnet, Stay in Mode, Lock, Hide, Favorites, Delete All */}
      <button
        type="button"
        onClick={onCycleMagnet}
        title={`Magnet Mode: ${magnetMode.toUpperCase()} (Snap to OHLC)`}
        className={`p-2 rounded-xl transition-colors relative ${
          magnetMode !== 'off'
            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <Magnet className="w-4 h-4" />
        {magnetMode === 'strong' && (
          <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-sky-500" />
        )}
      </button>

      <button
        type="button"
        onClick={onToggleStayInMode}
        title="Stay in Drawing Mode"
        className={`p-2 rounded-xl transition-colors ${
          stayInDrawingMode
            ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <Repeat className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onToggleLockAll}
        title={lockAll ? 'Unlock Drawings' : 'Lock All Drawings'}
        className={`p-2 rounded-xl transition-colors ${
          lockAll
            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        {lockAll ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
      </button>

      <button
        type="button"
        onClick={onToggleHideAll}
        title={hideAll ? 'Show Drawings' : 'Hide All Drawings'}
        className={`p-2 rounded-xl transition-colors ${
          hideAll
            ? 'bg-rose-500/15 text-rose-500'
            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        {hideAll ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>

      <button
        type="button"
        onClick={onToggleFavoritesBar}
        title="Toggle Floating Favorite Toolbar"
        className={`p-2 rounded-xl transition-colors ${
          showFavoritesBar
            ? 'bg-amber-500/15 text-amber-500'
            : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <Pin className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onDeleteAll}
        title="Delete All Drawings"
        className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
};
