import { useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, X } from "lucide-react";

export default function StockAdjustModal({ product, onClose, onAdjust }) {
  const [type, setType] = useState("out");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      await onAdjust(product._id, {
        type,
        quantity: Number(quantity),
        reason: reason.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const projected =
    type === "in"
      ? product.stock + (Number(quantity) || 0)
      : product.stock - (Number(quantity) || 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md border border-slate-200">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="font-semibold text-slate-900">Adjust Stock</h3>
            <p className="text-xs text-slate-500">
              {product.name} ({product.sku}) — Current: <strong>{product.stock}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setType("in")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium transition cursor-pointer ${
                type === "in"
                  ? "bg-emerald-50 border-emerald-500 text-emerald-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <ArrowUpCircle className="w-4 h-4" />
              Stock In (+)
            </button>
            <button
              type="button"
              onClick={() => setType("out")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium transition cursor-pointer ${
                type === "out"
                  ? "bg-rose-50 border-rose-500 text-rose-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <ArrowDownCircle className="w-4 h-4" />
              Stock Out (-)
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className={`text-xs mt-1 ${projected < 0 ? "text-rose-600 font-medium" : "text-slate-500"}`}>
              Projected stock after update: {projected}
              {projected < 0 ? " (Negative stock is blocked by atomic guard)" : ""}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Reason / Reference (optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Order #1042 dispatch or PO #88 restock"
              maxLength={240}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`px-4 py-2 text-sm font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50 ${
                type === "in"
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {saving ? "Applying..." : type === "in" ? "Confirm Stock In" : "Confirm Stock Out"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
