import { useState } from "react";
import { Send, ShieldCheck, Sparkles } from "lucide-react";
import { apiFetch } from "../api/client.js";

const SUGGESTIONS = [
  "Which products are low on stock?",
  "What changed in the last 24 hours?",
  "Give me an inventory summary",
  "What are the top movers?",
];

export default function AiAssistantPanel() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      text: "Ask me about your organization's inventory — low-stock items, changes in the last 24 hours, summaries, or product lookups. All queries run through a whitelisted, org-scoped backend handler.",
      intent: null,
      provider: null,
    },
  ]);
  const [asking, setAsking] = useState(false);

  async function sendQuestion(textToAsk) {
    const q = (textToAsk ?? question).trim();
    if (!q || asking) return;

    const userMsg = { id: `u-${Date.now()}`, role: "user", text: q };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToAsk) setQuestion("");
    setAsking(true);

    try {
      const res = await apiFetch("/api/ai/ask", {
        method: "POST",
        body: { question: q },
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.answer,
          intent: res.intent,
          provider: res.provider,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: err.message || "Unable to process question right now.",
          isError: true,
        },
      ]);
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col h-[520px]">
      <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">AI Inventory Assistant</h3>
            <p className="text-[11px] text-slate-500">Whitelisted intents · Zero direct DB access</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium">
          <ShieldCheck className="w-3 h-3" />
          Scoped
        </span>
      </div>

      {/* Quick Prompt Chips */}
      <div className="px-3 py-2 border-b border-slate-100 flex flex-wrap gap-1.5 bg-slate-50/70">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={asking}
            onClick={() => sendQuestion(s)}
            className="text-[11px] px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-indigo-300 hover:text-indigo-700 text-slate-600 transition cursor-pointer disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-line leading-relaxed ${
                msg.role === "user"
                  ? "bg-indigo-600 text-white"
                  : msg.isError
                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                  : "bg-slate-100 text-slate-800"
              }`}
            >
              {msg.text}
            </div>
            {msg.intent && (
              <span className="mt-1 text-[10px] text-slate-400 font-mono">
                intent: {msg.intent.operation} ({msg.provider})
              </span>
            )}
          </div>
        ))}
        {asking && (
          <div className="text-xs text-slate-400 italic">Validating intent & querying inventory...</div>
        )}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion();
        }}
        className="p-3 border-t border-slate-200 flex gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about stock, changes, or SKUs..."
          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={asking || !question.trim()}
          className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer disabled:opacity-50"
          title="Ask Assistant"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
