import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Download,
  History,
  LogOut,
  PackagePlus,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { apiFetch, downloadCsvExport } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useSocket } from "../context/SocketContext.jsx";
import StockChart from "../components/StockChart.jsx";
import ProductModal from "../components/ProductModal.jsx";
import StockAdjustModal from "../components/StockAdjustModal.jsx";
import TeamModal from "../components/TeamModal.jsx";
import AiAssistantPanel from "../components/AiAssistantPanel.jsx";

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const { socket, connected } = useSocket();
  const isAdmin = user?.role === "admin";

  // Inventory table state
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 8, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Analytics & audit logs
  const [days, setDays] = useState(7);
  const [timeline, setTimeline] = useState([]);
  const [stats, setStats] = useState({
    totalProducts: 0,
    totalUnits: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    recentChanges24h: 0,
  });
  const [auditLogs, setAuditLogs] = useState([]);

  // Modals & live alerts
  const [productModal, setProductModal] = useState(null); // null | { mode: 'create' } | { mode: 'edit', product }
  const [adjustProduct, setAdjustProduct] = useState(null);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [errorBanner, setErrorBanner] = useState("");
  const [exporting, setExporting] = useState(false);

  const loadProducts = useCallback(
    async (pageOverride) => {
      setLoadingProducts(true);
      try {
        const params = new URLSearchParams({
          page: String(pageOverride ?? pagination.page),
          limit: String(pagination.limit),
        });
        if (search.trim()) params.set("search", search.trim());
        if (selectedCategory) params.set("category", selectedCategory);
        if (lowStockOnly) params.set("lowStockOnly", "true");

        const res = await apiFetch(`/api/products?${params.toString()}`);
        setProducts(res.items);
        setCategories(res.categories);
        setPagination(res.pagination);
      } catch (err) {
        setErrorBanner(err.message);
      } finally {
        setLoadingProducts(false);
      }
    },
    [pagination.page, pagination.limit, search, selectedCategory, lowStockOnly]
  );

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/analytics/stock-movement?days=${days}`);
      setTimeline(res.timeline);
      setStats(res.stats);
    } catch {
      // keep existing UI state
    }
  }, [days]);

  const loadAuditLogs = useCallback(async () => {
    try {
      const res = await apiFetch("/api/audit-logs?page=1&limit=15");
      setAuditLogs(res.items);
    } catch {
      // keep existing UI state
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadProducts]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  // Real-time Socket.io listeners for the organization room
  useEffect(() => {
    if (!socket) return;

    function handleStockUpdated({ product, auditLog }) {
      setProducts((prev) =>
        prev.map((p) => (p._id === product._id ? product : p))
      );
      if (auditLog) {
        setAuditLogs((prev) => [auditLog, ...prev.filter((l) => l._id !== auditLog._id)].slice(0, 15));
      }
      loadAnalytics();
    }

    function handleLowStockAlert(alert) {
      const id = `${alert.productId}-${alert.triggeredAt || Date.now()}`;
      setAlerts((prev) => [{ ...alert, id }, ...prev].slice(0, 4));
    }

    function handleCatalogChange() {
      loadProducts();
      loadAnalytics();
      loadAuditLogs();
    }

    function handleReconnect() {
      loadProducts();
      loadAnalytics();
      loadAuditLogs();
    }

    socket.on("stock:updated", handleStockUpdated);
    socket.on("alert:low_stock", handleLowStockAlert);
    socket.on("product:created", handleCatalogChange);
    socket.on("product:updated", handleCatalogChange);
    socket.on("product:deleted", handleCatalogChange);
    socket.io.on("reconnect", handleReconnect);

    return () => {
      socket.off("stock:updated", handleStockUpdated);
      socket.off("alert:low_stock", handleLowStockAlert);
      socket.off("product:created", handleCatalogChange);
      socket.off("product:updated", handleCatalogChange);
      socket.off("product:deleted", handleCatalogChange);
      socket.io.off("reconnect", handleReconnect);
    };
  }, [socket, loadProducts, loadAnalytics, loadAuditLogs]);

  async function handleSaveProduct(payload) {
    if (productModal?.mode === "edit") {
      await apiFetch(`/api/products/${productModal.product._id}`, {
        method: "PATCH",
        body: payload,
      });
    } else {
      await apiFetch("/api/products", {
        method: "POST",
        body: payload,
      });
    }
    await Promise.all([loadProducts(1), loadAnalytics(), loadAuditLogs()]);
  }

  async function handleDeleteProduct(product) {
    if (!window.confirm(`Delete "${product.name}" (${product.sku})?`)) return;
    try {
      await apiFetch(`/api/products/${product._id}`, { method: "DELETE" });
      await Promise.all([loadProducts(), loadAnalytics()]);
    } catch (err) {
      setErrorBanner(err.message);
    }
  }

  async function handleAdjustStock(productId, payload) {
    await apiFetch(`/api/products/${productId}/adjust`, {
      method: "POST",
      body: payload,
    });
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      await downloadCsvExport();
    } catch (err) {
      setErrorBanner(err.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900">PulseStock</span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">
                  {user.organizationName}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{user.name}</span>
                <span>·</span>
                <span
                  className={`font-semibold uppercase ${
                    isAdmin ? "text-indigo-600" : "text-emerald-600"
                  }`}
                >
                  {user.role}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                connected
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-amber-50 text-amber-700 border border-amber-200"
              }`}
            >
              {connected ? (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  Live Sync
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  Connecting...
                </>
              )}
            </span>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowTeamModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                Team
              </button>
            )}

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Live Low-Stock Toast Alerts */}
      {alerts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-40 space-y-2 max-w-sm w-full px-4 sm:px-0">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className="bg-amber-50 border border-amber-300 shadow-lg rounded-xl p-3.5 flex items-start gap-3"
            >
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1 text-xs">
                <p className="font-semibold text-amber-900">Low Stock Alert: {alert.name}</p>
                <p className="text-amber-800 mt-0.5">
                  SKU <span className="font-mono">{alert.sku}</span> is at{" "}
                  <strong>{alert.stock}</strong> unit(s) (reorder level: {alert.reorderLevel}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAlerts((prev) => prev.filter((a) => a.id !== alert.id))}
                className="text-amber-600 hover:text-amber-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {errorBanner && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm flex items-center justify-between">
            <span>{errorBanner}</span>
            <button type="button" onClick={() => setErrorBanner("")} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Total SKUs</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stats.totalProducts}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Total Units in Stock</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stats.totalUnits}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Low / Out of Stock</p>
            <p
              className={`text-2xl font-bold mt-1 ${
                stats.lowStockCount > 0 ? "text-amber-600" : "text-emerald-600"
              }`}
            >
              {stats.lowStockCount}{" "}
              <span className="text-xs font-normal text-slate-400">
                ({stats.outOfStockCount} empty)
              </span>
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <p className="text-xs font-medium text-slate-500">Changes (Last 24h)</p>
            <p className="text-2xl font-bold text-indigo-600 mt-1">{stats.recentChanges24h}</p>
          </div>
        </section>

        {/* Main 2-column Workspace */}
        <div className="grid lg:grid-cols-3 gap-6 items-start">
          {/* Left 2 cols: Chart + Product Table + Audit Logs */}
          <div className="lg:col-span-2 space-y-6">
            <StockChart timeline={timeline} days={days} onDaysChange={setDays} />

            {/* Inventory Table Card */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Products Inventory</h2>
                  <p className="text-xs text-slate-500">
                    Real-time stock levels with atomic concurrency protection
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exporting ? "Exporting..." : "Export CSV"}
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setProductModal({ mode: "create" })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <PackagePlus className="w-3.5 h-3.5" />
                      Add Product
                    </button>
                  )}
                </div>
              </div>

              {/* Search & Filter Bar */}
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPagination((p) => ({ ...p, page: 1 }));
                    }}
                    placeholder="Search name, SKU, or category..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <select
                  value={selectedCategory}
                  onChange={(e) => {
                    setSelectedCategory(e.target.value);
                    setPagination((p) => ({ ...p, page: 1 }));
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none px-2">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={(e) => {
                      setLowStockOnly(e.target.checked);
                      setPagination((p) => ({ ...p, page: 1 }));
                    }}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Low stock only
                </label>
              </div>

              {/* Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Product</th>
                      <th className="px-4 py-2.5 font-semibold">Category</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Stock</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Reorder</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingProducts && products.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          Loading inventory...
                        </td>
                      </tr>
                    ) : products.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No products match your filter.
                        </td>
                      </tr>
                    ) : (
                      products.map((product) => {
                        const isOut = product.stock === 0;
                        const isLow = product.stock <= product.reorderLevel;
                        return (
                          <tr key={product._id} className="hover:bg-slate-50/80 transition">
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900">{product.name}</div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {product.sku}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-600">{product.category}</td>
                            <td className="px-4 py-3 text-right font-semibold text-slate-900">
                              {product.stock}
                            </td>
                            <td className="px-4 py-3 text-right text-slate-500">
                              {product.reorderLevel}
                            </td>
                            <td className="px-4 py-3">
                              {isOut ? (
                                <span className="inline-flex px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-medium text-[11px]">
                                  Out of Stock
                                </span>
                              ) : isLow ? (
                                <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium text-[11px]">
                                  Low Stock
                                </span>
                              ) : (
                                <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium text-[11px]">
                                  Healthy
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setAdjustProduct(product)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium cursor-pointer"
                                  title="Adjust Stock"
                                >
                                  <SlidersHorizontal className="w-3 h-3" />
                                  Adjust
                                </button>
                                {isAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setProductModal({ mode: "edit", product })
                                      }
                                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                                      title="Edit Product"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteProduct(product)}
                                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                                      title="Delete Product"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Page {pagination.page} of {pagination.totalPages} ({pagination.total} items)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => setPagination((p) => ({ ...p, page: p.page - 1 }))}
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => setPagination((p) => ({ ...p, page: p.page + 1 }))}
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>

            {/* Live Audit Log Feed */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-200 flex items-center gap-2">
                <History className="w-4 h-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-900">Recent Audit Log</h3>
              </div>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {auditLogs.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400 text-center">No stock movements yet.</p>
                ) : (
                  auditLogs.map((log) => (
                    <div
                      key={log._id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <span
                          className={`inline-block w-11 text-center py-0.5 rounded font-semibold uppercase text-[10px] mr-2 ${
                            log.type === "in"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {log.type === "in" ? `+${log.quantity}` : `-${log.quantity}`}
                        </span>
                        <span className="font-medium text-slate-900">{log.productName}</span>{" "}
                        <span className="text-slate-400 font-mono">({log.productSku})</span>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {log.beforeStock} → {log.afterStock} · by {log.userName}
                          {log.reason ? ` · "${log.reason}"` : ""}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Column: AI Assistant */}
          <div className="lg:sticky lg:top-20">
            <AiAssistantPanel />
          </div>
        </div>
      </main>

      {/* Modals */}
      {productModal && (
        <ProductModal
          product={productModal.product}
          onClose={() => setProductModal(null)}
          onSave={handleSaveProduct}
        />
      )}

      {adjustProduct && (
        <StockAdjustModal
          product={adjustProduct}
          onClose={() => setAdjustProduct(null)}
          onAdjust={handleAdjustStock}
        />
      )}

      {showTeamModal && <TeamModal onClose={() => setShowTeamModal(false)} />}
    </div>
  );
}
