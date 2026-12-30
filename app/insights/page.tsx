'use client';

import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import { BarChart2, Zap, Send } from 'lucide-react';
import Markdown from '@/components/Markdown';
import PageNav from '@/components/PageNav';

// Flagged properties per risk tier, one per address - from /api/stats (same rule as the map and AI)
const TIERS = [
  { tier: 'Critical (80+)', key: 'tier_critical', color: '#FF2D55' },
  { tier: 'High (60-79)', key: 'tier_high', color: '#FF6B35' },
  { tier: 'Medium (40-59)', key: 'tier_medium', color: '#FFCC00' },
  { tier: 'Low (0-39)', key: 'tier_low', color: '#00E5A0' },
] as const;

const TOOLTIP_STYLE = {
  background: 'rgba(9,0,64,0.97)',
  border: '1px solid rgba(177,59,255,0.25)',
  borderRadius: '8px',
  fontFamily: 'DM Sans, sans-serif',
  fontSize: '12px',
  color: 'white',
  boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
};
const TOOLTIP_LABEL_STYLE = { color: 'rgba(255,255,255,0.9)', fontFamily: 'Syne, sans-serif', fontWeight: 600 };
const TOOLTIP_ITEM_STYLE = { color: 'rgba(255,255,255,0.85)', fontFamily: 'JetBrains Mono, monospace' };

function ChartCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <motion.div
      className="rounded-xl p-5"
      style={{
        background: 'rgba(13,0,60,0.6)',
        border: '1px solid rgba(177,59,255,0.15)',
        backdropFilter: 'blur(12px)',
      }}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <div className="flex items-center gap-2 mb-4">
        <span style={{ color: 'var(--electric)' }}>{icon}</span>
        <h3 className="text-sm font-semibold" style={{ fontFamily: 'Syne, sans-serif', color: 'var(--text-primary)' }}>
          {title}
        </h3>
      </div>
      {children}
    </motion.div>
  );
}

export default function InsightsPage() {
  const [aiInsight, setAiInsight] = useState('');
  const [loadingInsight, setLoadingInsight] = useState(false);
  const [question, setQuestion] = useState('');
  const [tierCounts, setTierCounts] = useState<{ tier: string; count: number; color: string }[] | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchInsight = async (q?: string) => {
    // Cancel any in-flight request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadingInsight(true);
    setAiInsight('');
    try {
      const res = await fetch('/api/ai/trends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // No question → the route's default snapshot prompt (the data has no history to show trends)
        body: JSON.stringify({ question: q || undefined }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const errorText = (await res.text()) || 'Holmes AI is unavailable right now.';
        setAiInsight(errorText);
        return;
      }
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) return;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        setAiInsight(prev => prev + decoder.decode(value, { stream: true }));
      }
    } catch (e: unknown) {
      if (e instanceof Error && e.name === 'AbortError') return;
    } finally {
      if (abortRef.current === controller) setLoadingInsight(false);
    }
  };

  useEffect(() => {
    fetch('/api/stats')
      .then(r => r.json())
      .then(stats => setTierCounts(TIERS.map(t => ({ tier: t.tier, count: parseInt(stats[t.key] || '0') || 0, color: t.color }))))
      .catch(() => setTierCounts([]));
  }, []);

  useEffect(() => {
    fetchInsight();
    return () => { abortRef.current?.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <PageNav />

      {/* Scrollable content - pt-14 clears fixed nav */}
      <div className="min-h-screen pt-20" style={{ background: 'var(--void)' }}>
        {/* Ambient glow */}
        <div
          className="fixed inset-0 pointer-events-none z-0"
          style={{ background: 'radial-gradient(ellipse at 30% 20%, rgba(71,19,150,0.18) 0%, transparent 65%)' }}
        />

        <div className="relative z-10 max-w-7xl mx-auto px-5 py-8">
          {/* Header */}
          <motion.div
            className="mb-8"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <p className="text-[10px] uppercase tracking-widest mb-1" style={{ fontFamily: 'Syne', color: 'var(--electric)' }}>
              Holmes Project · Analytics
            </p>
            <h1 className="text-3xl font-bold" style={{ fontFamily: 'Syne, sans-serif', color: 'var(--text-primary)' }}>
              Trend Intelligence
            </h1>
            <p className="text-sm mt-1" style={{ fontFamily: 'Playfair Display, serif', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
              Philadelphia Housing Crisis - Data Analysis
            </p>
          </motion.div>

          {/* AI Insight Panel */}
          <motion.div
            className="mb-8 rounded-xl p-5"
            style={{
              background: 'rgba(71,19,150,0.08)',
              border: '1px solid rgba(177,59,255,0.2)',
              borderLeft: '3px solid var(--electric)',
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.1 }}
          >
            <div className="flex items-center gap-2 mb-3">
              <Zap size={13} style={{ color: 'var(--electric)' }} aria-hidden="true" />
              <span className="text-[11px] font-bold uppercase tracking-widest" style={{ fontFamily: 'Syne', color: 'var(--electric)' }}>
                Holmes AI Trend Analysis
              </span>
              {loadingInsight && (
                <div className="flex gap-0.5 ml-2" aria-label="Loading">
                  {[0, 1, 2].map(i => (
                    <motion.div
                      key={i} className="w-1 h-1 rounded-full"
                      style={{ background: 'var(--electric)' }}
                      animate={{ opacity: [0.3, 1, 0.3] }}
                      transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.2 }}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="text-sm leading-relaxed mb-4" style={{ color: 'var(--text-secondary)', fontFamily: 'DM Sans', lineHeight: 1.7 }}>
              {aiInsight ? <Markdown>{aiInsight}</Markdown> : (loadingInsight ? 'Analyzing data patterns...' : '')}
            </div>

            <div className="flex gap-2">
              <label htmlFor="trend-question" className="sr-only">Ask about trends</label>
              <input
                id="trend-question"
                type="text"
                placeholder="Ask about trends, patterns, or interventions..."
                value={question}
                onChange={e => setQuestion(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && fetchInsight(question)}
                className="flex-1 px-3 py-2 rounded-lg text-xs outline-none cursor-text"
                style={{
                  background: 'rgba(9,0,64,0.6)',
                  border: '1px solid rgba(177,59,255,0.2)',
                  color: 'var(--text-primary)',
                  fontFamily: 'DM Sans',
                  caretColor: 'var(--electric)',
                  minHeight: '36px',
                }}
              />
              <button
                onClick={() => fetchInsight(question)}
                disabled={loadingInsight}
                className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all duration-150 disabled:opacity-50 min-h-[36px]"
                style={{
                  background: 'linear-gradient(135deg, var(--electric), var(--royal-bright))',
                  color: 'white',
                  fontFamily: 'Syne',
                }}
              >
                <Send size={11} aria-hidden="true" />
                Analyze
              </button>
            </div>
          </motion.div>

          {/* Risk tier chart */}
          <div className="mb-8">
            <ChartCard title="Flagged Properties by Risk Tier" icon={<BarChart2 size={14} />}>
              <p className="-mt-2 mb-3 text-[11px]" style={{ color: 'var(--text-muted)', fontFamily: 'DM Sans' }}>
                Counted once per address. The blight score relies heavily on assessed value, so tiers are a screening estimate, not proof of blight.
              </p>
              {tierCounts === null ? (
                <p className="h-[240px] flex items-center justify-center text-xs" style={{ color: 'var(--text-muted)', fontFamily: 'DM Sans' }}>
                  Loading from the database...
                </p>
              ) : tierCounts.length === 0 ? (
                <p className="h-[240px] flex items-center justify-center text-xs" style={{ color: 'var(--text-muted)', fontFamily: 'DM Sans' }}>
                  Tier counts are unavailable right now.
                </p>
              ) : (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={tierCounts}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(177,59,255,0.07)" />
                    <XAxis dataKey="tier" tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 10, fontFamily: 'DM Sans' }} />
                    <YAxis allowDecimals={false} tick={{ fill: 'rgba(255,255,255,0.35)', fontSize: 10, fontFamily: 'JetBrains Mono' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} itemStyle={TOOLTIP_ITEM_STYLE} />
                    <Bar dataKey="count" name="Flagged properties" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                      {tierCounts.map(entry => (
                        <Cell key={entry.tier} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
          </div>

          {/* Footer spacing */}
          <div className="h-8" />
        </div>
      </div>
    </>
  );
}
