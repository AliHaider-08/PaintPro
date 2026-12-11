import React, {
  useEffect,
  useState,
  useRef,
  createContext,
  useContext,
} from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  ShoppingCart,
  Receipt,
  Package,
  Tags,
  Layers,
  Boxes,
  ClipboardList,
  Palette,
  Truck,
  Building2,
  Users,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  Settings,
  ShieldCheck,
  Search,
  Plus,
  X,
  ChevronRight,
  ChevronLeft,
  LogOut,
  Check,
  AlertTriangle,
  Printer,
  Download,
  Database,
  RefreshCw,
  ArrowRight,
  PaintBucket,
  Ellipsis,
  SlidersHorizontal,
  ScanBarcode,
  Minus,
  CheckCircle2,
  Clock,
  FileText,
  ArrowLeftRight,
  ImagePlus,
  LockKeyhole,
  TrendingUp,
} from "lucide-react";
import "./styles.css";
type Row = Record<string, any>;
declare global {
  interface Window {
    paintpro?: { call: (action: string, payload?: any) => Promise<any> };
  }
}
const call = (action: string, payload: any = {}) => {
  if (!window.paintpro)
    throw new Error("Open PaintPro using the desktop application.");
  return window.paintpro.call(action, payload);
};
const Context = createContext<any>(null);
const useApp = () => useContext(Context);
const money = (n = 0, c = "PKR") =>
  new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: c,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n / 100);
const qty = (n = 0) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 3 }).format(n / 1000);
const date = (v: any) => (v ? new Date(v).toLocaleDateString("en-CA") : "");
const time = (v: any) =>
  new Date(v).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" });
const sum = (r: Row[], k: string) => r.reduce((s, i) => s + (i[k] || 0), 0);
const TODAY = () => date(new Date());
const titleCase = (s: string) =>
  s
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
const nav = [
  ["Dashboard", LayoutDashboard, "OVERVIEW"],
  ["Point of Sale", ShoppingCart],
  ["Sales History", Receipt],
  ["Products", Package, "CATALOG & STOCK"],
  ["Brands", Tags],
  ["Categories", Layers],
  ["Inventory", Boxes],
  ["Stock Adjustments", ClipboardList],
  ["Color Studio", Palette],
  ["Purchases", Truck, "BUSINESS"],
  ["Suppliers", Building2],
  ["Customers", Users],
  ["Customer Payments", ArrowDownLeft],
  ["Supplier Payments", ArrowUpRight],
  ["Expenses", Wallet],
  ["Accounts", ArrowLeftRight],
  ["Reports", ChartNoAxesCombined, "ADMINISTRATION"],
  ["Staff Management", ShieldCheck],
  ["Settings", Settings],
] as const;
const pageInfo: Record<string, [string, string]> = {
  Dashboard: [
    "Business overview",
    "A clear picture of your store, all in one place.",
  ],
  "Point of Sale": [
    "Point of sale",
    "Every shade. Every sale. One seamless checkout.",
  ],
  "Sales History": [
    "Sales history",
    "Review invoices, payments, returns, and exchanges.",
  ],
  Products: ["Products", "Your paint catalog, perfectly organized."],
  Brands: ["Brands", "Manage the brands that make your shelves."],
  Categories: ["Categories", "Keep your catalog easy to browse."],
  Inventory: [
    "Inventory",
    "Know what is on your shelves, down to the last unit.",
  ],
  "Stock Adjustments": [
    "Stock adjustments",
    "Trace every change. Keep your inventory accurate.",
  ],
  "Color Studio": ["Color studio", "A little precision. A world of color."],
  Purchases: ["Purchases", "From supplier order to stocked shelf."],
  Suppliers: ["Suppliers", "Build better supplier relationships."],
  Customers: ["Customers", "Know your customers and their balances."],
  "Customer Payments": [
    "Customer payments",
    "Collect outstanding balances with confidence.",
  ],
  "Supplier Payments": [
    "Supplier payments",
    "Track every payment against your purchases.",
  ],
  Expenses: ["Expenses", "A clear view of your everyday business costs."],
  Accounts: ["Accounts", "Cash, bank, and card activity in one place."],
  Reports: ["Reports", "Turn your store activity into clear insights."],
  "Staff Management": ["Staff management", "Give your team the right access."],
  Settings: ["Settings", "Make PaintPro your own."],
};
function Button({ children, kind = "", className = "", ...props }: any) {
  return (
    <button className={`btn ${kind} ${className}`} {...props}>
      {children}
    </button>
  );
}
function Badge({ children, tone = "" }: any) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
function Empty({
  title = "Nothing here yet",
  text = "Your records will appear here as you start working.",
  icon: Icon = Package,
  children,
}: any) {
  return (
    <div className="empty">
      <span>
        <Icon size={30} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}
function Modal({ title, description, children, onClose, wide = false }: any) {
  const root = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        root.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]",
        ) || [],
      );
    const first =
      focusable().find((e) => e.tagName === "INPUT") || focusable()[0];
    first?.focus();
    const fn = (e: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs[dialogs.length - 1] !== root.current) return;
      if (e.key === "Escape") closeRef.current();
      if (e.key === "Tab") {
        const entries = focusable();
        const first = entries[0],
          last = entries[entries.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", fn);
    return () => {
      document.removeEventListener("keydown", fn);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal ${wide ? "wide" : ""}`}
      >
        <header>
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button
            className="icon-btn"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  );
}
function Field({ label, children, hint }: any) {
  const labelId = React.useId();
  const controlId = labelId + "-control";
  return (
    <label className="field" htmlFor={controlId}>
      <span id={labelId}>{label}</span>
      {React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<any>, {
            "aria-labelledby": labelId,
            id: controlId,
          })
        : children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function Table({ rows, columns, empty, actions, onRow }: any) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [rows.length]);
  const perPage = 12;
  const last = Math.max(0, Math.ceil(rows.length / perPage) - 1),
    current = Math.min(page, last);
  return (
    <div className="table-wrap">
      {rows.length ? (
        <>
          <table>
            <thead>
              <tr>
                {columns.map((c: any) => (
                  <th key={c.key}>{c.label || c.key}</th>
                ))}
                {actions && <th className="right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {rows
                .slice(current * perPage, (current + 1) * perPage)
                .map((r: any, i: number) => (
                  <tr
                    key={r.id ?? i}
                    className={onRow ? "clickable" : ""}
                    onClick={() => onRow?.(r)}
                  >
                    {columns.map((c: any) => (
                      <td key={c.key} className={c.className || ""}>
                        {c.render ? c.render(r) : (r[c.key] ?? "—")}
                      </td>
                    ))}
                    {actions && (
                      <td
                        className="right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="row-actions">{actions(r)}</div>
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
          <div className="table-footer">
            <span>
              Showing {current * perPage + 1}–
              {Math.min((current + 1) * perPage, rows.length)} of {rows.length}{" "}
              records
            </span>
            <div>
              <button
                className="icon-btn"
                disabled={current === 0}
                aria-label="Previous page"
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft size={16} />
              </button>
              <span>
                {current + 1} / {last + 1}
              </span>
              <button
                className="icon-btn"
                disabled={current === last}
                aria-label="Next page"
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      ) : (
        <Empty {...empty} />
      )}
    </div>
  );
}
function SearchBox({
  value,
  onChange,
  placeholder = "Search records…",
  ...props
}: any) {
  return (
    <div className="search-input">
      <Search size={17} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        {...props}
      />
    </div>
  );
}
function Section({ title, subtitle, children, action, className = "" }: any) {
  return (
    <section className={`card ${className}`}>
      <div className="card-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
function Stat({
  label,
  value,
  caption,
  icon: Icon = Wallet,
  warning = false,
}: any) {
  return (
    <div className={`stat card ${warning ? "warning" : ""}`}>
      <div className="stat-top">
        <span>{label}</span>
        <span className="stat-icon">
          <Icon size={19} />
        </span>
      </div>
      <strong>{value}</strong>
      <small>{caption}</small>
    </div>
  );
}
function Auth({ setup, onDone }: any) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="auth">
      <div className="auth-art">
        <div className="brand">
          <div className="brand-icon">
            <PaintBucket />
          </div>
          <span>
            PaintPro<b>STORE MANAGEMENT</b>
          </span>
        </div>
        <div className="auth-copy">
          <span className="eyebrow">A BETTER WAY TO RUN YOUR STORE</span>
          <h1>
            Your business.
            <br />
            In perfect color.
          </h1>
          <p>
            From the first order to the final coat, bring your entire paint
            business together.
          </p>
          <div className="auth-features">
            Offline by design <i /> Made for your business <i /> Built to last
          </div>
        </div>
        <small>Product developed by Devzone System</small>
        <div className="paint-ring one" />
        <div className="paint-ring two" />
      </div>
      <div className="auth-form">
        <div className="auth-form-inner">
          <span className="login-icon">
            <LockKeyhole size={24} />
          </span>
          <h2>{setup ? "Let’s set up your store" : "Welcome back"}</h2>
          <p>
            {setup
              ? "Create your administrator account to get started."
              : "Sign in to your PaintPro workspace."}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await call(
                  setup ? "setup" : "login",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                onDone();
              } catch (e: any) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {setup && (
              <>
                <Field label="Your name">
                  <input name="name" required autoFocus />
                </Field>
                <Field label="Shop name">
                  <input name="shopName" required />
                </Field>
                <Field label="Currency">
                  <select name="currency">
                    <option value="PKR">PKR · Pakistani rupee</option>
                    <option value="USD">USD · US dollar</option>
                    <option value="AED">AED · UAE dirham</option>
                    <option value="GBP">GBP · British pound</option>
                    <option value="EUR">EUR · Euro</option>
                    <option value="INR">INR · Indian rupee</option>
                  </select>
                </Field>
              </>
            )}
            <Field label="Username">
              <input
                name="username"
                autoComplete="username"
                required
                autoFocus={!setup}
              />
            </Field>
            <Field
              label="Password"
              hint={
                setup
                  ? "At least 10 characters. Keep your admin password safe."
                  : undefined
              }
            >
              <input
                name="password"
                type="password"
                minLength={setup ? 10 : undefined}
                maxLength={128}
                autoComplete={setup ? "new-password" : "current-password"}
                required
              />
            </Field>
            {error && (
              <div role="alert" className="error">
                {error}
              </div>
            )}
            <Button disabled={busy} kind="primary" className="full">
              {busy ? "Please wait…" : setup ? "Create store" : "Sign in"}
              <ArrowRight size={17} />
            </Button>
          </form>
          <p className="auth-note">
            <ShieldCheck size={15} /> Your data stays on this computer.
          </p>
        </div>
      </div>
    </div>
  );
}
function App() {
  const [status, setStatus] = useState<Row | null>(null),
    [data, setData] = useState<Row | null>(null),
    [page, setPage] = useState("Dashboard"),
    [globalSearch, setGlobalSearch] = useState(""),
    [toast, setToast] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  async function load() {
    const st = await call("status");
    setStatus(st);
    if (st.user) setData(await call("snapshot"));
    else setData(null);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 4500);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  const run = async (
    action: string,
    payload: any = {},
    message = "Saved successfully",
  ) => {
    setBusy(true);
    try {
      const result = await call(action, payload);
      if (!result?.cancelled) {
        await load();
        if (message) setToast(message);
      }
      return result;
    } catch (e: any) {
      setError(e.message);
      throw e;
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "F2") {
        e.preventDefault();
        setPage("Point of Sale");
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  const can = (p: string) =>
    data?.user.permissions.includes("*") || data?.user.permissions.includes(p);
  const permitted = (p: string) =>
    !(
      {
        Purchases: "purchase",
        Suppliers: "purchase",
        "Stock Adjustments": "inventory",
        Inventory: "inventory",
        Brands: "catalog",
        Categories: "catalog",
        "Color Studio": "mixing",
        "Supplier Payments": "purchase",
        Expenses: "expense",
        Accounts: "accounts",
        Reports: "reports",
        "Staff Management": "users",
        Settings: "backup",
      } as Row
    )[p] ||
    can(
      (
        {
          Purchases: "purchase",
          Suppliers: "purchase",
          "Stock Adjustments": "inventory",
          Inventory: "inventory",
          Brands: "catalog",
          Categories: "catalog",
          "Color Studio": "mixing",
          "Supplier Payments": "purchase",
          Expenses: "expense",
          Accounts: "accounts",
          Reports: "reports",
          "Staff Management": "users",
          Settings: "backup",
        } as Row
      )[p],
    );
  if (!status || (!data && status.user))
    return (
      <div className="loading">
        <PaintBucket size={36} />
        <h2>PaintPro</h2>
        <p>{error || "Preparing your workspace…"}</p>
      </div>
    );
  if (!status.user) return <Auth setup={status.setup} onDone={load} />;
  const ctx = {
    data,
    run,
    can,
    page,
    setPage,
    globalSearch,
    setGlobalSearch,
    busy,
    notify: setToast,
    fail: setError,
    refresh: load,
    fmt: (n: number) => money(n, data!.settings.currency),
  };
  return (
    <Context.Provider value={ctx}>
      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-icon">
              <PaintBucket size={26} />
            </div>
            <span>
              PaintPro<b>STORE MANAGEMENT</b>
            </span>
          </div>
          <nav>
            {nav.map(([name, Icon, group]) => (
              <React.Fragment key={name}>
                {group && <div className="nav-group">{group}</div>}
                {permitted(name) && (
                  <button
                    aria-label={name}
                    className={page === name ? "active" : ""}
                    onClick={() => {
                      setPage(name);
                      setGlobalSearch("");
                    }}
                  >
                    <Icon size={18} />
                    <span>{name}</span>
                    {name === "Point of Sale" ? (
                      <kbd>F2</kbd>
                    ) : page === name ? (
                      <span className="nav-dot" />
                    ) : null}
                  </button>
                )}
              </React.Fragment>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <span className="offline-dot" /> Offline workspace <span>v1.0</span>
          </div>
          <button
            className="profile"
            onClick={() => run("logout", {}, "Signed out").catch(() => {})}
          >
            <span className="avatar">
              {data!.user.name.slice(0, 2).toUpperCase()}
            </span>
            <span>
              <b>{data!.user.name}</b>
              <small>{data!.user.role}</small>
            </span>
            <LogOut size={17} />
          </button>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="breadcrumb">
              Workspace <ChevronRight size={14} />
              <b>{page}</b>
            </div>
            <div className="global-search">
              <Search size={17} />
              <input
                ref={searchRef}
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (e.target.value) setPage("Products");
                }}
                placeholder="Search products, SKU, or barcode"
              />
              <kbd>Ctrl K</kbd>
            </div>
            <div className="topbar-store">
              <span className="online-dot" />
              <span>{data!.settings.shopName}</span>
            </div>
          </header>
          <main>
            <div className="page-heading">
              <div>
                <div className="eyebrow">YOUR STORE, CONNECTED</div>
                <h1>{pageInfo[page][0]}</h1>
                <p>{pageInfo[page][1]}</p>
              </div>
              <div className="date-chip">
                <Clock size={16} />
                {new Date().toLocaleDateString("en", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </div>
            </div>
            <Page key={page} />
            <footer className="app-footer">
              <span>
                PaintPro <i /> Product developed by Devzone System
              </span>
              <span>
                <span className="offline-dot" /> All changes saved locally
              </span>
            </footer>
          </main>
        </div>
        {busy && <div className="busy-line" />}
        {toast && (
          <div className="toast">
            <CheckCircle2 size={18} />
            {toast}
          </div>
        )}
        {error && (
          <Modal
            title="Unable to complete operation"
            onClose={() => setError("")}
          >
            <div className="error">
              <AlertTriangle size={19} />
              {error}
            </div>
            <div className="form-actions">
              <Button onClick={() => setError("")}>Close</Button>
            </div>
          </Modal>
        )}
      </div>
    </Context.Provider>
  );
}
function Page() {
  const { page } = useApp();
  switch (page) {
    case "Dashboard":
      return <Dashboard />;
    case "Point of Sale":
      return <POS />;
    case "Sales History":
      return <Transactions kind="sale" />;
    case "Purchases":
      return <Transactions kind="purchase" />;
    case "Products":
      return <Catalog />;
    case "Brands":
      return <Master entity="brand" />;
    case "Categories":
      return <Master entity="category" />;
    case "Inventory":
      return <Inventory />;
    case "Stock Adjustments":
      return <Inventory adjustments />;
    case "Color Studio":
      return <Studio />;
    case "Customers":
      return <Master entity="customer" />;
    case "Suppliers":
      return <Master entity="supplier" />;
    case "Customer Payments":
      return <Payments kind="customer" />;
    case "Supplier Payments":
      return <Payments kind="supplier" />;
    case "Expenses":
      return <Expenses />;
    case "Accounts":
      return <Accounts />;
    case "Reports":
      return <Reports />;
    case "Staff Management":
      return <Master entity="user" />;
    case "Settings":
      return <Preferences />;
    default:
      return null;
  }
}
function Dashboard() {
  const { data: d, fmt, setPage, can } = useApp();
  const [period, setPeriod] = useState(7);
  const today = TODAY();
  const sales = d.sales.filter((s: Row) => date(s.createdAt) === today),
    purchases = d.purchases.filter(
      (s: Row) => date(s.receivedAt) === today && s.status === "RECEIVED",
    ),
    returns = d.returns.filter(
      (r: Row) => r.type === "SALE" && date(r.createdAt) === today,
    );
  const revenue = sum(sales, "total") - sum(returns, "total"),
    profit =
      revenue -
      sum(sales, "cogs") +
      sum(returns, "cogs") +
      d.returns
        .filter(
          (r: Row) => r.type === "PURCHASE" && date(r.createdAt) === today,
        )
        .reduce((v: number, r: Row) => v + r.total - r.cogs, 0);
  const low = d.variants.filter(
    (v: Row) => v.active && (v.stock?.quantity || 0) <= v.minimum,
  );
  const trend = Array.from({ length: period }, (_, i) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - (period - 1 - i));
    const key = date(dt);
    return {
      date: key,
      label: dt.toLocaleDateString("en", { day: "numeric", month: "short" }),
      total:
        sum(
          d.sales.filter((s: Row) => date(s.createdAt) === key),
          "total",
        ) -
        sum(
          d.returns.filter(
            (r: Row) => r.type === "SALE" && date(r.createdAt) === key,
          ),
          "total",
        ),
    };
  });
  const max = Math.max(1, ...trend.map((i) => i.total)),
    min = Math.min(0, ...trend.map((i) => i.total));
  const points = trend
    .map(
      (v, i) =>
        `${(i * 720) / (period - 1)},${178 - ((v.total - min) / (max - min)) * 150}`,
    )
    .join(" ");
  const month = TODAY().slice(0, 7),
    monthly = d.sales.filter((s: Row) => date(s.createdAt).startsWith(month));
  return (
    <>
      <div className="welcome-strip">
        <div>
          <span className="welcome-icon">
            <TrendingUp size={22} />
          </span>
          <div>
            <h3>Here’s how your store is doing today.</h3>
            <p>Live figures from your local business records.</p>
          </div>
        </div>
        <Button kind="primary" onClick={() => setPage("Point of Sale")}>
          <Plus size={17} /> New sale
        </Button>
      </div>
      <div className="stats-grid">
        <Stat
          label="Today’s sales"
          value={fmt(revenue)}
          caption={`${sales.length} completed invoices`}
          icon={ShoppingCart}
        />
        {can("purchase") && (
          <Stat
            label="Today’s purchases"
            value={fmt(sum(purchases, "total"))}
            caption={`${purchases.length} received purchases`}
            icon={Truck}
          />
        )}
        {can("profit") && (
          <Stat
            label="Today’s gross profit"
            value={fmt(profit)}
            caption="Net sales less cost of goods sold"
            icon={ChartNoAxesCombined}
          />
        )}
        <Stat
          label={can("profit") ? "Inventory value" : "Products in catalog"}
          value={
            can("profit")
              ? fmt(
                  d.variants.reduce(
                    (s: number, v: Row) =>
                      s +
                      Math.round((v.cost * (v.stock?.quantity || 0)) / 1000),
                    0,
                  ),
                )
              : d.products.length
          }
          caption={`${d.products.length} products · ${d.variants.length} packaging variants`}
          icon={Boxes}
        />
      </div>
      <div className="dashboard-grid">
        <Section
          title="Sales overview"
          subtitle="Net sales after returns"
          action={
            <select
              className="compact"
              value={period}
              onChange={(e) => setPeriod(+e.target.value)}
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          }
        >
          <div className="chart-summary">
            <strong>{fmt(sum(trend, "total"))}</strong>
            <Badge>Net sales</Badge>
          </div>
          <div className="sales-chart">
            <div className="chart-scale">
              <span>{fmt(max)}</span>
              <span>{fmt((max + min) / 2)}</span>
              <span>{fmt(min)}</span>
            </div>
            <svg
              viewBox="0 0 720 205"
              preserveAspectRatio="none"
              role="img"
              aria-label={`Sales trend: ${trend.map((i) => `${i.label} ${fmt(i.total)}`).join(", ")}`}
            >
              <defs>
                <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#44a1a4" stopOpacity=".18" />
                  <stop offset="1" stopColor="#44a1a4" stopOpacity=".01" />
                </linearGradient>
              </defs>
              {[28, 103, 178].map((y) => (
                <line
                  key={y}
                  x1="0"
                  x2="720"
                  y1={y}
                  y2={y}
                  stroke="#e2eaea"
                  strokeDasharray="4 5"
                />
              ))}
              <polygon points={`0,178 ${points} 720,178`} fill="url(#area)" />
              <polyline
                points={points}
                fill="none"
                stroke="#44a1a4"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
              {trend.map((v, i) => (
                <circle
                  key={v.date}
                  cx={(i * 720) / (period - 1)}
                  cy={178 - ((v.total - min) / (max - min)) * 150}
                  r={period === 7 ? 4 : 2}
                  fill="#fff"
                  stroke="#44a1a4"
                  strokeWidth="2"
                >
                  <title>
                    {v.label}: {fmt(v.total)}
                  </title>
                </circle>
              ))}
            </svg>
          </div>
          <div className="chart-labels">
            {trend
              .filter(
                (_, i) =>
                  i === 0 ||
                  i === period - 1 ||
                  i % Math.ceil(period / 6) === 0,
              )
              .map((i) => (
                <span key={i.date}>{i.label}</span>
              ))}
          </div>
        </Section>
        <Section title="At a glance" subtitle="Your business essentials">
          <div className="glance">
            <div>
              <span className="glance-icon">
                <Users size={19} />
              </span>
              <span>
                Total customers<small>All customer types</small>
              </span>
              <strong>{d.customers.length}</strong>
            </div>
            <div>
              <span className="glance-icon">
                <ArrowDownLeft size={19} />
              </span>
              <span>
                Customers owe<small>Outstanding receivables</small>
              </span>
              <strong>{fmt(sum(d.customers, "balance"))}</strong>
            </div>
            {can("purchase") && (
              <div>
                <span className="glance-icon">
                  <ArrowUpRight size={19} />
                </span>
                <span>
                  Supplier dues<small>Outstanding payables</small>
                </span>
                <strong>{fmt(sum(d.suppliers, "balance"))}</strong>
              </div>
            )}
            <div>
              <span className="glance-icon">
                <Receipt size={19} />
              </span>
              <span>
                This month<small>{monthly.length} sales invoices</small>
              </span>
              <strong>
                {fmt(
                  sum(monthly, "total") -
                    sum(
                      d.returns.filter(
                        (r: Row) =>
                          r.type === "SALE" &&
                          date(r.createdAt).startsWith(month),
                      ),
                      "total",
                    ),
                )}
              </strong>
            </div>
          </div>
          <div className="studio-promo">
            <Palette size={24} />
            <div>
              <b>Every shade, made yours.</b>
              <p>Create and track manual paint mixes.</p>
            </div>
            {can("mixing") && (
              <button
                aria-label="Open color studio"
                onClick={() => setPage("Color Studio")}
              >
                <ArrowRight size={18} />
              </button>
            )}
          </div>
        </Section>
      </div>
      <div className="dashboard-bottom">
        <Section
          title="Recent sales"
          subtitle="The latest activity at your counter"
          action={
            <Button kind="text" onClick={() => setPage("Sales History")}>
              View all <ArrowRight size={15} />
            </Button>
          }
        >
          <Table
            rows={d.sales.slice(0, 5)}
            columns={[
              { key: "number", label: "INVOICE", className: "mono" },
              {
                key: "customer",
                label: "CUSTOMER",
                render: (s: Row) => (
                  <div className="cell-title">
                    {s.customer?.name || "Walk-in customer"}
                    <small>
                      {date(s.createdAt)} · {time(s.createdAt)}
                    </small>
                  </div>
                ),
              },
              {
                key: "total",
                label: "TOTAL",
                render: (s: Row) => fmt(s.total),
              },
              {
                key: "outstanding",
                label: "STATUS",
                render: (s: Row) => (
                  <Badge tone={s.outstanding ? "amber" : ""}>
                    {s.outstanding ? "Outstanding" : "Paid"}
                  </Badge>
                ),
              },
            ]}
            empty={{
              title: "Ready for your first sale",
              text: "Completed sales will appear here.",
            }}
          />
        </Section>
        <Section
          title="Low stock alerts"
          subtitle={`${low.length} variants need your attention`}
          action={<span className="count amber">{low.length}</span>}
        >
          <div className="low-stock-list">
            {low.slice(0, 4).map((v: Row) => (
              <div key={v.id}>
                <span className="product-icon">
                  <PaintBucket size={21} />
                </span>
                <span>
                  <b>{v.product.name}</b>
                  <small>
                    {v.packageSize} · {v.product.brand?.name || "Unbranded"}
                  </small>
                </span>
                <Badge tone="amber">{qty(v.stock?.quantity || 0)} left</Badge>
              </div>
            ))}
          </div>
          {!low.length && (
            <Empty
              title="Stock looks good"
              text="Low stock alerts will appear here."
              icon={CheckCircle2}
            />
          )}
          {can("inventory") && (
            <Button
              className="card-bottom-link"
              kind="text"
              onClick={() => setPage("Inventory")}
            >
              View inventory <ArrowRight size={15} />
            </Button>
          )}
        </Section>
      </div>
    </>
  );
}

type FieldDef = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: any[];
  hint?: string;
};
const options = (rows: Row[], label = "name") =>
  rows.map((r) => ({ value: r.id, label: r[label] }));
function fields(entity: string, d: Row): FieldDef[] {
  const common: FieldDef[] = [{ key: "name", label: "Name", required: true }];
  switch (entity) {
    case "brand":
    case "category":
      return [
        ...common,
        { key: "description", label: "Description", type: "textarea" },
      ];
    case "unit":
      return [
        ...common,
        { key: "symbol", label: "Symbol", required: true },
        {
          key: "dimension",
          label: "Measurement dimension",
          type: "select",
          options: ["volume", "mass", "count"],
        },
      ];
    case "customer":
    case "supplier":
      return [
        ...common,
        ...(entity === "customer"
          ? [
              {
                key: "type",
                label: "Customer type",
                type: "select",
                options: ["Retail", "Wholesale", "Contractor", "Painter"],
              },
              {
                key: "creditLimit",
                label: "Credit limit",
                type: "number",
                hint: "Zero allows fully paid sales only.",
              },
            ]
          : []),
        { key: "phone", label: "Phone" },
        { key: "address", label: "Address", type: "textarea" },
        {
          key: "openingBalance",
          label: "Opening outstanding balance",
          type: "number",
          hint: "Enter once when creating this record.",
        },
      ];
    case "cashAccount":
      return [
        ...common,
        {
          key: "type",
          label: "Account type",
          type: "select",
          options: ["Cash", "Bank", "Card"],
        },
        { key: "openingBalance", label: "Opening balance", type: "number" },
      ];
    case "color":
      return [
        ...common,
        { key: "code", label: "Shade code", required: true },
        { key: "hex", label: "Color swatch", type: "color" },
      ];
    case "product":
      return [
        ...common,
        { key: "sku", label: "SKU", required: true },
        {
          key: "brandId",
          label: "Brand",
          type: "select",
          options: [{ value: "", label: "Unbranded" }, ...options(d.brands)],
        },
        {
          key: "categoryId",
          label: "Category",
          type: "select",
          options: [
            { value: "", label: "Uncategorized" },
            ...options(d.categories),
          ],
        },
        { key: "description", label: "Description", type: "textarea" },
        { key: "image", label: "Product image", type: "image" },
        { key: "active", label: "Active product", type: "checkbox" },
      ];
    case "variant":
      return [
        {
          key: "productId",
          label: "Product",
          type: "select",
          options: options(d.products),
          required: true,
        },
        { key: "packageSize", label: "Package size / label", required: true },
        {
          key: "unitId",
          label: "Unit",
          type: "select",
          options: options(d.units),
          required: true,
        },
        {
          key: "capacity",
          label: "Capacity in base units",
          type: "number",
          hint: "For example: 20 for a bucket containing 20 liters.",
        },
        {
          key: "barcode",
          label: "Barcode",
          hint: "Leave blank to generate a unique code.",
        },
        { key: "cost", label: "Purchase cost", type: "number" },
        { key: "retail", label: "Retail price", type: "number" },
        { key: "wholesale", label: "Wholesale price", type: "number" },
        { key: "minimum", label: "Minimum stock", type: "number" },
        {
          key: "openingStock",
          label: "Opening stock",
          type: "number",
          hint: "Applied on creation only.",
        },
        { key: "active", label: "Active packaging", type: "checkbox" },
      ];
    case "user":
      return [
        ...common,
        { key: "username", label: "Username", required: true },
        {
          key: "password",
          label: "Password",
          type: "password",
          hint: "At least 10 characters. Leave blank when editing to keep the current password.",
        },
        {
          key: "roleId",
          label: "Role",
          type: "select",
          options: options(d.roles),
          required: true,
        },
        { key: "active", label: "Active account", type: "checkbox" },
      ];
    case "customerPrice":
      return [
        {
          key: "customerId",
          label: "Customer",
          type: "select",
          options: options(d.customers),
          required: true,
        },
        {
          key: "variantId",
          label: "Packaging variant",
          type: "select",
          options: d.variants.map((v: Row) => ({
            value: v.id,
            label: `${v.product.name} · ${v.packageSize}`,
          })),
          required: true,
        },
        { key: "price", label: "Customer price per unit", type: "number" },
      ];
    default:
      return common;
  }
}
function DynamicForm({
  definitions,
  initial = {},
  onSubmit,
  onClose,
  submitLabel = "Save changes",
  children,
}: any) {
  const { busy } = useApp();
  const [values, setValues] = useState<Row>(() =>
    Object.fromEntries(
      definitions.map((f: FieldDef) => [
        f.key,
        initial[f.key] ??
          (f.type === "checkbox"
            ? true
            : f.type === "number"
              ? 0
              : f.type === "color"
                ? "#44A1A4"
                : f.type === "select"
                  ? (f.options?.[0]?.value ?? f.options?.[0] ?? "")
                  : ""),
      ]),
    ),
  );
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          await onSubmit(values);
        } catch (e: any) {
          setError(e.message);
        }
      }}
    >
      <div className="form-grid">
        {definitions.map((f: FieldDef) => (
          <Field key={f.key} label={f.label} hint={f.hint}>
            {f.type === "select" ? (
              <select
                required={f.required}
                value={values[f.key]}
                onChange={(e) =>
                  setValues({ ...values, [f.key]: e.target.value })
                }
              >
                {f.options?.map((o: any) => (
                  <option key={o.value ?? o} value={o.value ?? o}>
                    {o.label ?? o}
                  </option>
                ))}
              </select>
            ) : f.type === "textarea" ? (
              <textarea
                value={values[f.key]}
                onChange={(e) =>
                  setValues({ ...values, [f.key]: e.target.value })
                }
              />
            ) : f.type === "image" ? (
              <div className="image-upload">
                {values[f.key] && <img src={values[f.key]} />}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 2000000) {
                      setError("Select an image under 2 MB");
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () =>
                      setValues({ ...values, [f.key]: reader.result });
                    reader.readAsDataURL(file);
                  }}
                />
                <button
                  type="button"
                  className="link"
                  onClick={() => setValues({ ...values, [f.key]: "" })}
                >
                  Clear image
                </button>
              </div>
            ) : (
              <input
                type={f.type || "text"}
                value={f.type === "checkbox" ? undefined : values[f.key]}
                checked={f.type === "checkbox" ? values[f.key] : undefined}
                required={f.required}
                min={f.type === "number" ? 0 : undefined}
                step={f.type === "number" ? "0.001" : undefined}
                maxLength={f.type === "password" ? 128 : undefined}
                onChange={(e) =>
                  setValues({
                    ...values,
                    [f.key]:
                      f.type === "checkbox" ? e.target.checked : e.target.value,
                  })
                }
              />
            )}
          </Field>
        ))}
      </div>
      {children}
      {error && <div className="error">{error}</div>}
      <div className="form-actions">
        <Button onClick={onClose} type="button">
          Cancel
        </Button>
        <Button kind="primary" disabled={busy} type="submit">
          <Check size={17} />
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
function MasterEditor({ entity, record, onClose }: any) {
  const { data, run } = useApp();
  const prepared = { ...record };
  for (const key of ["openingBalance", "creditLimit", "price"])
    if (prepared[key] !== undefined) prepared[key] /= 100;
  if (entity === "variant") {
    for (const key of ["cost", "retail", "wholesale"])
      if (prepared[key] !== undefined) prepared[key] /= 100;
    prepared.capacity = (record?.capacity ?? 1000) / 1000;
    prepared.minimum = (record?.minimum ?? 0) / 1000;
    prepared.barcode = record?.barcodes?.[0]?.code || "";
    prepared.openingStock = 0;
  }
  return (
    <Modal
      title={`${record?.id ? "Edit" : "New"} ${entity === "variant" ? "packaging variant" : entity === "cashAccount" ? "cash account" : entity === "customerPrice" ? "customer price" : entity}`}
      onClose={onClose}
    >
      <DynamicForm
        definitions={fields(entity, data)}
        initial={prepared}
        onClose={onClose}
        onSubmit={async (values: Row) => {
          if (entity === "product") {
            values.brandId = values.brandId ? +values.brandId : null;
            values.categoryId = values.categoryId ? +values.categoryId : null;
          }
          if (entity === "variant" && !values.barcode)
            values.barcode = `PP-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
          await run("saveMaster", {
            entity,
            values: { ...values, ...(record?.id ? { id: record.id } : {}) },
          });
          onClose();
        }}
      />
    </Modal>
  );
}
function Master({ entity }: any) {
  const { data: d, fmt, can } = useApp(),
    [search, setSearch] = useState(""),
    [edit, setEdit] = useState<Row | null>(null),
    [statement, setStatement] = useState<Row | null>(null);
  const plural: Row = {
    brand: "brands",
    category: "categories",
    customer: "customers",
    supplier: "suppliers",
    user: "users",
  };
  const rows = d[plural[entity]].filter((r: Row) =>
    `${r.name} ${r.phone || ""} ${r.username || ""}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const columns: any[] = [
    {
      key: "name",
      label: entity === "user" ? "STAFF MEMBER" : "NAME",
      render: (r: Row) => (
        <div className="cell-with-icon">
          <span className="mini-avatar">
            {r.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="cell-title">
            {r.name}
            <small>{r.phone || r.username || r.description || "—"}</small>
          </div>
        </div>
      ),
    },
  ];
  if (["customer", "supplier"].includes(entity)) {
    columns.push(
      {
        key: "type",
        label: "TYPE",
        render: (r: Row) => <Badge>{r.type || "Supplier"}</Badge>,
      },
      {
        key: "balance",
        label: "OUTSTANDING",
        render: (r: Row) => fmt(r.balance),
      },
    );
    if (entity === "customer")
      columns.push({
        key: "creditLimit",
        label: "CREDIT LIMIT",
        render: (r: Row) => fmt(r.creditLimit),
      });
  }
  if (entity === "user")
    columns.push(
      {
        key: "role",
        label: "ROLE",
        render: (r: Row) => <Badge>{r.role.name}</Badge>,
      },
      {
        key: "active",
        label: "STATUS",
        render: (r: Row) => (
          <Badge tone={r.active ? "" : "muted"}>
            {r.active ? "Active" : "Inactive"}
          </Badge>
        ),
      },
    );
  const allowed =
    entity === "user"
      ? can("users")
      : ["customer", "supplier"].includes(entity)
        ? can("parties")
        : can("catalog");
  return (
    <>
      <div className="page-toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder={`Search ${plural[entity]}…`}
        />
        <span className="toolbar-spacer" />
        <Badge>
          {rows.length} {plural[entity]}
        </Badge>
        {allowed && (
          <Button kind="primary" onClick={() => setEdit({})}>
            <Plus size={17} />
            Add {entity}
          </Button>
        )}
      </div>
      <div className="card">
        <Table
          rows={rows}
          columns={columns}
          actions={(r: Row) => (
            <>
              {["customer", "supplier"].includes(entity) && (
                <Button kind="text" onClick={() => setStatement(r)}>
                  Statement
                </Button>
              )}
              {allowed && (
                <Button kind="small" onClick={() => setEdit(r)}>
                  Edit
                </Button>
              )}
            </>
          )}
          empty={{
            title: `Add your first ${entity}`,
            text: `Create ${plural[entity]} to organize your business.`,
          }}
        />
      </div>
      {entity === "user" && (
        <div className="info-banner">
          <ShieldCheck size={20} />
          <p>
            Admins have full access. Managers manage operations and reports.
            Cashiers create sales, manage customers, and collect customer
            payments. Discounts and stock overrides require manager or admin
            access.
          </p>
        </div>
      )}
      {edit && (
        <MasterEditor
          entity={entity}
          record={edit}
          onClose={() => setEdit(null)}
        />
      )}
      {statement && (
        <Statement
          kind={entity}
          party={statement}
          onClose={() => setStatement(null)}
        />
      )}
    </>
  );
}
function Statement({ kind, party, onClose }: any) {
  const { data: d, fmt } = useApp();
  const isCustomer = kind === "customer",
    invoices = (isCustomer ? d.sales : d.purchases).filter(
      (i: Row) =>
        (isCustomer ? i.customerId : i.supplierId) === party.id &&
        (isCustomer || i.status === "RECEIVED"),
    );
  let events: Row[] = [
    {
      createdAt: null,
      reference: "Opening balance",
      debit: party.openingBalance,
      credit: 0,
    },
  ];
  events.push(
    ...invoices.map((i: Row) => ({
      createdAt: i.createdAt,
      reference: i.number,
      debit: i.total,
      credit: 0,
    })),
    ...party.payments.map((p: Row) => ({
      createdAt: p.createdAt,
      reference: p.reference,
      debit: 0,
      credit: p.amount,
    })),
    ...d.returns
      .filter(
        (r: Row) =>
          r.type === (isCustomer ? "SALE" : "PURCHASE") &&
          invoices.some(
            (i: Row) => i.id === (isCustomer ? r.saleId : r.purchaseId),
          ),
      )
      .map((r: Row) => ({
        createdAt: r.createdAt,
        reference: r.number,
        debit: r.refund,
        credit: r.total,
      })),
  );
  events.sort(
    (a, b) =>
      new Date(a.createdAt || 0).getTime() -
      new Date(b.createdAt || 0).getTime(),
  );
  let balance = 0;
  events = events.map((e) => ({
    ...e,
    balance: (balance += e.debit - e.credit),
  }));
  return (
    <Modal wide title={`${party.name} · statement`} onClose={onClose}>
      <div className="summary-strip">
        <span>
          Outstanding balance<strong>{fmt(balance)}</strong>
        </span>
        <span>
          Phone<strong>{party.phone || "—"}</strong>
        </span>
        <span>
          Address<strong>{party.address || "—"}</strong>
        </span>
      </div>
      <Table
        rows={events}
        columns={[
          {
            key: "createdAt",
            label: "DATE",
            render: (r: Row) => (r.createdAt ? date(r.createdAt) : "Opening"),
          },
          { key: "reference", label: "REFERENCE" },
          {
            key: "debit",
            label: "CHARGES / REFUNDS",
            render: (r: Row) => fmt(r.debit),
          },
          {
            key: "credit",
            label: "PAYMENTS / RETURNS",
            render: (r: Row) => fmt(r.credit),
          },
          {
            key: "balance",
            label: "BALANCE",
            render: (r: Row) => fmt(r.balance),
          },
        ]}
      />
    </Modal>
  );
}
function Catalog() {
  const { data: d, fmt, can, globalSearch, setGlobalSearch } = useApp();
  const [tab, setTab] = useState("products"),
    [brand, setBrand] = useState(""),
    [edit, setEdit] = useState<Row | null>(null),
    [barcode, setBarcode] = useState<Row | null>(null);
  const query = globalSearch.toLowerCase();
  const matches = (p: Row) =>
    `${p.name} ${p.sku} ${d.variants
      .filter((v: Row) => v.productId === p.id)
      .flatMap((v: Row) => v.barcodes.map((b: Row) => b.code))
      .join(" ")}`
      .toLowerCase()
      .includes(query) &&
    (!brand || p.brandId === +brand);
  const rows =
    tab === "products"
      ? d.products.filter(matches)
      : d.variants.filter((v: Row) => matches(v.product));
  return (
    <>
      <div className="page-toolbar">
        <div className="tabs">
          <button
            className={tab === "products" ? "selected" : ""}
            onClick={() => setTab("products")}
          >
            Products <span>{d.products.length}</span>
          </button>
          <button
            className={tab === "variants" ? "selected" : ""}
            onClick={() => setTab("variants")}
          >
            Packaging variants <span>{d.variants.length}</span>
          </button>
        </div>
        <span className="toolbar-spacer" />
        {can("catalog") && (
          <Button
            kind="primary"
            onClick={() =>
              setEdit({
                entity: tab === "products" ? "product" : "variant",
                record: {},
              })
            }
          >
            <Plus size={17} />
            {tab === "products" ? "Add product" : "Add packaging"}
          </Button>
        )}
      </div>
      <Section
        title={tab === "products" ? "Product catalog" : "Packaging & pricing"}
        subtitle="Independent prices, barcodes, and stock for every package"
        action={
          <span className="filter-row">
            <SearchBox
              value={globalSearch}
              onChange={setGlobalSearch}
              placeholder="Search products…"
            />
            <select
              className="compact"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
            >
              <option value="">All brands</option>
              {d.brands.map((b: Row) => (
                <option value={b.id} key={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </span>
        }
      >
        <Table
          rows={rows}
          columns={
            tab === "products"
              ? [
                  {
                    key: "name",
                    label: "PRODUCT",
                    render: (p: Row) => (
                      <div className="cell-with-icon">
                        {p.image ? (
                          <img className="product-thumb" src={p.image} />
                        ) : (
                          <span className="product-icon">
                            <PaintBucket size={22} />
                          </span>
                        )}
                        <div className="cell-title">
                          {p.name}
                          <small>{p.sku}</small>
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "brand",
                    label: "BRAND",
                    render: (p: Row) => p.brand?.name || "Unbranded",
                  },
                  {
                    key: "category",
                    label: "CATEGORY",
                    render: (p: Row) => p.category?.name || "Uncategorized",
                  },
                  {
                    key: "packages",
                    label: "PACKAGING",
                    render: (p: Row) =>
                      `${d.variants.filter((v: Row) => v.productId === p.id).length} variants`,
                  },
                  {
                    key: "active",
                    label: "STATUS",
                    render: (p: Row) => (
                      <Badge tone={p.active ? "" : "muted"}>
                        {p.active ? "Active" : "Archived"}
                      </Badge>
                    ),
                  },
                ]
              : [
                  {
                    key: "name",
                    label: "PRODUCT / PACKAGE",
                    render: (v: Row) => (
                      <div className="cell-title">
                        {v.product.name}
                        <small>
                          {v.packageSize} · {v.unit.symbol}
                        </small>
                      </div>
                    ),
                  },
                  {
                    key: "barcode",
                    label: "BARCODE",
                    render: (v: Row) => (
                      <button
                        className="link mono"
                        onClick={async () =>
                          setBarcode({
                            code: v.barcodes[0]?.code,
                            image: await call("barcode", {
                              code: v.barcodes[0]?.code,
                            }),
                          })
                        }
                      >
                        {v.barcodes[0]?.code || "—"}
                      </button>
                    ),
                  },
                  ...(can("profit")
                    ? [
                        {
                          key: "cost",
                          label: "COST",
                          render: (v: Row) => fmt(v.cost),
                        },
                      ]
                    : []),
                  {
                    key: "retail",
                    label: "RETAIL",
                    render: (v: Row) => fmt(v.retail),
                  },
                  {
                    key: "wholesale",
                    label: "WHOLESALE",
                    render: (v: Row) => fmt(v.wholesale),
                  },
                  {
                    key: "stock",
                    label: "STOCK",
                    render: (v: Row) => qty(v.stock?.quantity || 0),
                  },
                  {
                    key: "active",
                    label: "STATUS",
                    render: (v: Row) => (
                      <Badge>{v.active ? "Active" : "Archived"}</Badge>
                    ),
                  },
                ]
          }
          actions={
            can("catalog")
              ? (r: Row) => (
                  <>
                    {tab === "products" && (
                      <Button
                        kind="text"
                        onClick={() =>
                          setEdit({
                            entity: "variant",
                            record: { productId: r.id },
                          })
                        }
                      >
                        Add package
                      </Button>
                    )}
                    <Button
                      kind="small"
                      onClick={() =>
                        setEdit({
                          entity: tab === "products" ? "product" : "variant",
                          record: r,
                        })
                      }
                    >
                      Edit
                    </Button>
                  </>
                )
              : undefined
          }
          empty={{
            title: "Build your paint catalog",
            text: "Start with brands and categories, then add products and packaging.",
          }}
        />
      </Section>
      {edit && <MasterEditor {...edit} onClose={() => setEdit(null)} />}
      {barcode && (
        <Modal title="Barcode label" onClose={() => setBarcode(null)}>
          <div className="barcode-preview">
            <img src={barcode.image} alt={barcode.code} />
            <p>Code 128 · {barcode.code}</p>
            <a
              className="btn primary"
              href={barcode.image}
              download={`${barcode.code}.png`}
            >
              <Download size={16} />
              Save barcode label
            </a>
          </div>
        </Modal>
      )}
    </>
  );
}

function AccountFields({ values, setValues }: any) {
  const { data: d } = useApp();
  return (
    <div className="form-grid">
      <Field label="Payment method">
        <select
          value={values.method || "Cash"}
          onChange={(e) => {
            const method = e.target.value;
            setValues({
              ...values,
              method,
              accountId:
                d.accounts.find(
                  (a: Row) =>
                    a.type === (method === "Bank transfer" ? "Bank" : method),
                )?.id || d.accounts[0]?.id,
            });
          }}
        >
          {["Cash", "Bank transfer", "Card"].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </Field>
      <Field label="Payment account">
        <select
          value={values.accountId || d.accounts[0]?.id}
          onChange={(e) => setValues({ ...values, accountId: +e.target.value })}
        >
          {d.accounts.map((a: Row) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
function VariantSelect({
  value,
  onChange,
  placeholder = "Select product & packaging…",
  ...props
}: any) {
  const { data: d } = useApp();
  return (
    <select
      {...props}
      required
      value={value || ""}
      onChange={(e) => onChange(+e.target.value)}
    >
      <option value="" disabled>
        {placeholder}
      </option>
      {d.variants
        .filter((v: Row) => v.active && v.product.active)
        .map((v: Row) => (
          <option value={v.id} key={v.id}>
            {v.product.name} · {v.packageSize} ({qty(v.stock?.quantity || 0)}{" "}
            {v.unit.symbol} available)
          </option>
        ))}
    </select>
  );
}
function Lines({ items, setItems, pricing = false, materials = false }: any) {
  const { data: d } = useApp();
  const update = (index: number, key: string, value: any) =>
    setItems(
      items.map((item: Row, i: number) =>
        i === index ? { ...item, [key]: value } : item,
      ),
    );
  return (
    <div className="line-editor">
      <div className="line-editor-head">
        <b>{materials ? "Formula materials" : "Products & quantities"}</b>
        <Button
          kind="small"
          type="button"
          onClick={() =>
            setItems([
              ...items,
              { variantId: "", quantity: 1, price: 0, kind: "TINT" },
            ])
          }
        >
          <Plus size={15} />
          Add line
        </Button>
      </div>
      {items.map((item: Row, index: number) => (
        <div className="line-item" key={index}>
          <Field label={materials ? "Material" : "Product"}>
            <VariantSelect
              value={item.variantId}
              onChange={(v: number) => {
                const variant = d.variants.find((i: Row) => i.id === v);
                setItems(
                  items.map((i: Row, n: number) =>
                    n === index
                      ? {
                          ...i,
                          variantId: v,
                          price: (variant?.cost || 0) / 100,
                        }
                      : i,
                  ),
                );
              }}
            />
          </Field>
          <Field label="Quantity">
            <input
              required
              type="number"
              min="0.001"
              step="0.001"
              value={item.quantity}
              onChange={(e) => update(index, "quantity", e.target.value)}
            />
          </Field>
          {pricing && (
            <Field label="Unit cost">
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={item.price}
                onChange={(e) => update(index, "price", e.target.value)}
              />
            </Field>
          )}
          {materials && (
            <Field label="Role">
              <select
                value={item.kind}
                onChange={(e) => update(index, "kind", e.target.value)}
              >
                <option value="BASE">Base paint</option>
                <option value="TINT">Tint</option>
              </select>
            </Field>
          )}
          <button
            className="icon-btn danger"
            type="button"
            aria-label="Remove line"
            onClick={() =>
              setItems(items.filter((_: any, i: number) => i !== index))
            }
          >
            <X size={17} />
          </button>
        </div>
      ))}
    </div>
  );
}
function POS() {
  const { data: d, fmt, can, run, busy } = useApp();
  const [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [items, setItems] = useState<Row[]>([]),
    [customerId, setCustomer] = useState(""),
    [mode, setMode] = useState("Retail"),
    [discount, setDiscount] = useState("0"),
    [payment, setPayment] = useState<Row>({
      amount: 0,
      method: "Cash",
      accountId: d.accounts[0]?.id,
    }),
    [invoice, setInvoice] = useState<number | null>(null);
  const getPrice = (v: Row) =>
    d.prices.find(
      (p: Row) => p.customerId === +customerId && p.variantId === v.id,
    )?.price ?? (mode === "Wholesale" ? v.wholesale : v.retail);
  const subtotal = items.reduce(
      (s, i) =>
        s +
        Math.round(
          getPrice(d.variants.find((v: Row) => v.id === i.variantId)) *
            +i.quantity,
        ),
      0,
    ),
    total = Math.max(0, subtotal - Math.round(+discount * 100));
  const add = (v: Row) => {
    const exists = items.find((i) => i.variantId === v.id);
    setItems(
      exists
        ? items.map((i) =>
            i.variantId === v.id ? { ...i, quantity: +i.quantity + 1 } : i,
          )
        : [...items, { variantId: v.id, quantity: 1 }],
    );
    setSearch("");
  };
  const checkout = async () => {
    if (!items.length || busy) return;
    try {
      const result = await run(
        "sale",
        {
          customerId: customerId ? +customerId : undefined,
          mode,
          discount: +discount,
          payment,
          items,
        },
        "Sale completed",
      );
      setItems([]);
      setDiscount("0");
      setPayment({ ...payment, amount: 0 });
      setInvoice(result.id);
    } catch {}
  };
  const checkRef = useRef(checkout);
  checkRef.current = checkout;
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "F9") {
        e.preventDefault();
        checkRef.current();
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  const rows = d.variants.filter(
    (v: Row) =>
      v.active &&
      v.product.active &&
      (!category || v.product.categoryId === +category) &&
      `${v.product.name} ${v.product.sku} ${v.packageSize} ${v.barcodes.map((b: Row) => b.code).join(" ")}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <div className="pos-layout">
      <section className="pos-products">
        <div className="pos-search">
          <SearchBox
            value={search}
            onChange={setSearch}
            autoFocus
            placeholder="Scan barcode or search products…"
            onKeyDown={(e: React.KeyboardEvent) => {
              if (e.key === "Enter") {
                const match = d.variants.find(
                  (v: Row) =>
                    v.active &&
                    v.product.active &&
                    v.barcodes.some((b: Row) => b.code === search),
                );
                if (match) {
                  e.preventDefault();
                  add(match);
                }
              }
            }}
          />
          <span className="scan-hint">
            <ScanBarcode size={18} />
            Scanner ready
          </span>
        </div>
        <div className="category-pills">
          <button
            className={!category ? "selected" : ""}
            onClick={() => setCategory("")}
          >
            All products
          </button>
          {d.categories.map((c: Row) => (
            <button
              className={category === String(c.id) ? "selected" : ""}
              key={c.id}
              onClick={() => setCategory(String(c.id))}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div className="product-grid">
          {rows.map((v: Row) => (
            <button className="product-card" key={v.id} onClick={() => add(v)}>
              <span className="stock-label">
                {qty(v.stock?.quantity || 0)} in stock
              </span>
              <div className="product-visual">
                {v.product.image ? (
                  <img src={v.product.image} />
                ) : (
                  <PaintBucket size={45} strokeWidth={1.1} />
                )}
              </div>
              <small>{v.product.brand?.name || "Unbranded"}</small>
              <h3>{v.product.name}</h3>
              <p>
                {v.packageSize} · {v.unit.symbol}
              </p>
              <div>
                <strong>{fmt(getPrice(v))}</strong>
                <span>
                  <Plus size={17} />
                </span>
              </div>
            </button>
          ))}
        </div>
        {!rows.length && (
          <Empty
            title="No products found"
            text="Add products and packaging to start selling."
          />
        )}
      </section>
      <section className="cart card">
        <div className="cart-head">
          <span>
            <ShoppingCart size={21} />
            <h3>Current sale</h3>
            <Badge>{items.length}</Badge>
          </span>
          <button
            className="link"
            disabled={!items.length}
            onClick={() => setItems([])}
          >
            Clear
          </button>
        </div>
        <div className="cart-controls">
          <Field label="Customer">
            <select
              value={customerId}
              onChange={(e) => {
                setCustomer(e.target.value);
                const c = d.customers.find(
                  (c: Row) => c.id === +e.target.value,
                );
                if (c?.type === "Wholesale") setMode("Wholesale");
              }}
            >
              <option value="">Walk-in customer</option>
              {d.customers.map((c: Row) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="segmented">
            {["Retail", "Wholesale"].map((p) => (
              <button
                className={p === mode ? "selected" : ""}
                key={p}
                onClick={() => setMode(p)}
              >
                {p} pricing
              </button>
            ))}
          </div>
        </div>
        <div className="cart-lines">
          {items.map((item, index) => {
            const v = d.variants.find((v: Row) => v.id === item.variantId);
            return (
              <div className="cart-line" key={v.id}>
                <span className="product-icon">
                  <PaintBucket size={19} />
                </span>
                <div>
                  <b>{v.product.name}</b>
                  <small>
                    {v.packageSize} · {fmt(getPrice(v))}
                  </small>
                  <div className="quantity-control">
                    <button
                      aria-label="Decrease quantity"
                      onClick={() =>
                        setItems(
                          items.map((i, n) =>
                            n === index
                              ? {
                                  ...i,
                                  quantity: Math.max(0.001, +i.quantity - 1),
                                }
                              : i,
                          ),
                        )
                      }
                    >
                      <Minus size={13} />
                    </button>
                    <input
                      aria-label={`Quantity for ${v.product.name}`}
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={item.quantity}
                      onChange={(e) =>
                        setItems(
                          items.map((i, n) =>
                            n === index
                              ? { ...i, quantity: e.target.value }
                              : i,
                          ),
                        )
                      }
                    />
                    <button
                      aria-label="Increase quantity"
                      onClick={() =>
                        setItems(
                          items.map((i, n) =>
                            n === index
                              ? { ...i, quantity: +i.quantity + 1 }
                              : i,
                          ),
                        )
                      }
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
                <div>
                  <strong>
                    {fmt(Math.round(getPrice(v) * +item.quantity))}
                  </strong>
                  <button
                    className="icon-btn"
                    aria-label="Remove from sale"
                    onClick={() =>
                      setItems(items.filter((_, i) => i !== index))
                    }
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            );
          })}
          {!items.length && (
            <Empty
              icon={ShoppingCart}
              title="Your cart is empty"
              text="Select a product or scan a barcode."
            />
          )}
        </div>
        <div className="cart-totals">
          <p>
            <span>Subtotal</span>
            <b>{fmt(subtotal)}</b>
          </p>
          {can("discount") && (
            <p>
              <label htmlFor="discount">Discount</label>
              <span className="inline-amount">
                <input
                  id="discount"
                  type="number"
                  min="0"
                  step=".01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </span>
            </p>
          )}
          <p className="grand-total">
            <span>Total</span>
            <strong>{fmt(total)}</strong>
          </p>
          <AccountFields values={payment} setValues={setPayment} />
          <Field
            label={
              <span>
                Amount paid{" "}
                <button
                  className="link"
                  type="button"
                  onClick={() =>
                    setPayment({ ...payment, amount: total / 100 })
                  }
                >
                  Pay in full
                </button>
              </span>
            }
          >
            <input
              type="number"
              min="0"
              step=".01"
              value={payment.amount}
              onChange={(e) =>
                setPayment({ ...payment, amount: e.target.value })
              }
            />
          </Field>
          <p className="due">
            <span>Balance due</span>
            <b>{fmt(total - Math.round(+payment.amount * 100))}</b>
          </p>
          <Button
            kind="primary"
            className="full checkout"
            disabled={!items.length || busy}
            onClick={checkout}
          >
            <CheckCircle2 size={19} />
            Complete sale <kbd>F9</kbd>
          </Button>
          <small className="cart-footnote">
            <LockKeyhole size={12} />
            Secure, offline checkout
          </small>
        </div>
      </section>
      {invoice && <Invoice id={invoice} onClose={() => setInvoice(null)} />}
    </div>
  );
}
function Invoice({ id, onClose }: any) {
  const [format, setFormat] = useState("A4"),
    [html, setHtml] = useState("");
  const { run, fail } = useApp();
  useEffect(() => {
    call("invoice", { id, format })
      .then(setHtml)
      .catch((e: any) => fail(e.message));
  }, [id, format]);
  return (
    <Modal title="Invoice preview" onClose={onClose} wide>
      <div className="page-toolbar">
        <select
          className="compact"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
        >
          <option value="A4">A4 invoice</option>
          <option value="80">80 mm thermal</option>
          <option value="58">58 mm thermal</option>
        </select>
        <span className="toolbar-spacer" />
        <Button
          onClick={() =>
            run("print", { id, format, operation: "pdf" }, "PDF saved").catch(
              () => {},
            )
          }
        >
          <Download size={16} />
          Save PDF
        </Button>
        <Button
          kind="primary"
          onClick={() =>
            run(
              "print",
              { id, format, operation: "print" },
              "Invoice sent to printer",
            ).catch(() => {})
          }
        >
          <Printer size={16} />
          Print
        </Button>
      </div>
      <div
        className="invoice-paper"
        style={{ maxWidth: format === "A4" ? "100%" : Number(format) * 4 }}
      >
        <iframe title="Invoice" sandbox="" srcDoc={html} />
      </div>
    </Modal>
  );
}
function Transactions({ kind }: any) {
  const { data: d, fmt, run, can } = useApp(),
    [search, setSearch] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [show, setShow] = useState(false),
    [detail, setDetail] = useState<Row | null>(null),
    [invoice, setInvoice] = useState<number | null>(null),
    [ret, setRet] = useState<Row | null>(null);
  const isSale = kind === "sale";
  const rows = (isSale ? d.sales : d.purchases).filter(
    (r: Row) =>
      `${r.number} ${r.customer?.name || r.supplier?.name || "Walk-in"}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!from || date(r.createdAt) >= from) &&
      (!to || date(r.createdAt) <= to),
  );
  return (
    <>
      <div className="page-toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search invoice or name…"
        />
        <input
          aria-label="From date"
          className="date-input"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <input
          aria-label="To date"
          className="date-input"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <span className="toolbar-spacer" />
        {!isSale && (
          <Button kind="primary" onClick={() => setShow(true)}>
            <Plus size={17} />
            New purchase
          </Button>
        )}
      </div>
      <div className="stats-grid three">
        <Stat
          label={isSale ? "Sales invoices" : "Purchase invoices"}
          value={rows.length}
          caption="In the selected period"
          icon={Receipt}
        />
        <Stat
          label={isSale ? "Net invoiced sales" : "Received purchase total"}
          value={fmt(
            rows
              .filter((r: Row) => isSale || r.status === "RECEIVED")
              .reduce(
                (s: number, r: Row) => s + r.total - sum(r.returns, "total"),
                0,
              ),
          )}
          caption="After linked returns"
          icon={Wallet}
        />
        <Stat
          label="Outstanding"
          value={fmt(
            sum(
              rows.filter((r: Row) => isSale || r.status === "RECEIVED"),
              "outstanding",
            ),
          )}
          caption="Unpaid invoice balances"
          icon={Clock}
        />
      </div>
      <div className="card">
        <Table
          rows={rows}
          columns={[
            { key: "number", label: "INVOICE", className: "mono" },
            {
              key: "createdAt",
              label: "DATE",
              render: (r: Row) => date(r.createdAt),
            },
            {
              key: "party",
              label: isSale ? "CUSTOMER" : "SUPPLIER",
              render: (r: Row) =>
                r.customer?.name || r.supplier?.name || "Walk-in customer",
            },
            {
              key: "total",
              label: "TOTAL",
              render: (r: Row) => fmt(r.total - sum(r.returns, "total")),
            },
            {
              key: "outstanding",
              label: "DUE",
              render: (r: Row) => fmt(r.outstanding),
            },
            {
              key: "status",
              label: "STATUS",
              render: (r: Row) => (
                <Badge
                  tone={r.status === "ORDERED" || r.outstanding ? "amber" : ""}
                >
                  {r.status === "ORDERED"
                    ? "Ordered"
                    : r.outstanding
                      ? "Outstanding"
                      : "Paid"}
                </Badge>
              ),
            },
          ]}
          actions={(r: Row) => (
            <>
              <Button kind="small" onClick={() => setDetail(r)}>
                View
              </Button>
              {isSale && (
                <Button kind="text" onClick={() => setInvoice(r.id)}>
                  <Printer size={15} />
                </Button>
              )}
              {r.status === "ORDERED" && (
                <Button
                  kind="text"
                  onClick={() =>
                    run(
                      "receive",
                      { id: r.id },
                      "Order received into stock",
                    ).catch(() => {})
                  }
                >
                  Receive
                </Button>
              )}
            </>
          )}
          empty={{
            title: isSale ? "No sales yet" : "No purchases yet",
            text: isSale
              ? "Complete your first sale in Point of Sale."
              : "Record a purchase to restock your shelves.",
          }}
        />
      </div>
      {show && <PurchaseForm onClose={() => setShow(false)} />}
      {detail && (
        <Modal wide title={detail.number} onClose={() => setDetail(null)}>
          <div className="summary-strip">
            <span>
              {isSale ? "Customer" : "Supplier"}
              <strong>
                {detail.customer?.name || detail.supplier?.name || "Walk-in"}
              </strong>
            </span>
            <span>
              Total
              <strong>
                {fmt(detail.total - sum(detail.returns, "total"))}
              </strong>
            </span>
            <span>
              Outstanding<strong>{fmt(detail.outstanding)}</strong>
            </span>
          </div>
          <Table
            rows={detail.items}
            columns={[
              { key: "description", label: "PRODUCT" },
              {
                key: "quantity",
                label: "QUANTITY",
                render: (r: Row) => qty(r.quantity),
              },
              {
                key: "price",
                label: "UNIT PRICE",
                render: (r: Row) => fmt(r.price),
              },
              {
                key: "total",
                label: "TOTAL",
                render: (r: Row) => fmt(r.total),
              },
              {
                key: "returned",
                label: "RETURNED",
                render: (r: Row) => qty(sum(r.returnItems, "quantity")),
              },
            ]}
          />
          <h3 className="subheading">Payment history</h3>
          <Table
            rows={detail.payments}
            columns={[
              {
                key: "createdAt",
                label: "DATE",
                render: (r: Row) => date(r.createdAt),
              },
              { key: "reference", label: "REFERENCE" },
              { key: "method", label: "METHOD" },
              {
                key: "amount",
                label: "AMOUNT",
                render: (r: Row) => fmt(r.amount),
              },
            ]}
            empty={{
              title: "No payments recorded",
              text: "Collect or pay against this invoice from the payments page.",
              icon: Wallet,
            }}
          />
          <h3 className="subheading">Returns</h3>
          <Table
            rows={detail.returns}
            columns={[
              { key: "number", label: "REFERENCE" },
              { key: "reason", label: "REASON" },
              {
                key: "total",
                label: "VALUE",
                render: (r: Row) => fmt(r.total),
              },
              {
                key: "refund",
                label: "REFUND",
                render: (r: Row) => fmt(r.refund),
              },
            ]}
            empty={{
              title: "No returns",
              text: "Returns remain linked to this invoice.",
              icon: ArrowLeftRight,
            }}
          />
          <div className="form-actions">
            {can("returns") && detail.status !== "ORDERED" && (
              <>
                <Button
                  onClick={() => {
                    setRet({ ...detail, exchange: true });
                    setDetail(null);
                  }}
                  disabled={!isSale}
                >
                  Exchange
                </Button>
                <Button
                  onClick={() => {
                    setRet(detail);
                    setDetail(null);
                  }}
                >
                  Return items
                </Button>
              </>
            )}
            {isSale && (
              <Button
                kind="primary"
                onClick={() => {
                  setInvoice(detail.id);
                  setDetail(null);
                }}
              >
                <Printer size={16} />
                Invoice & print
              </Button>
            )}
          </div>
        </Modal>
      )}
      {invoice && <Invoice id={invoice} onClose={() => setInvoice(null)} />}
      {ret && (
        <ReturnForm invoice={ret} kind={kind} onClose={() => setRet(null)} />
      )}
    </>
  );
}
function PurchaseForm({ onClose }: any) {
  const { data: d, fmt, run, busy } = useApp();
  const [items, setItems] = useState<Row[]>([
      { variantId: "", quantity: 1, price: 0 },
    ]),
    [values, setValues] = useState<Row>({
      supplierId: d.suppliers[0]?.id || "",
      status: "RECEIVED",
      discount: 0,
      charges: 0,
    }),
    [payment, setPayment] = useState<Row>({
      amount: 0,
      method: "Cash",
      accountId: d.accounts[0]?.id,
    });
  const total =
    items.reduce((s, i) => s + Math.round(+i.quantity * +i.price * 100), 0) -
    Math.round(+values.discount * 100) +
    Math.round(+values.charges * 100);
  return (
    <Modal
      title="New purchase"
      description="Receive stock now or save a purchase order for later."
      wide
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await run("purchase", { ...values, items, payment });
            onClose();
          } catch {}
        }}
      >
        <div className="form-grid">
          <Field label="Supplier">
            <select
              required
              value={values.supplierId}
              onChange={(e) =>
                setValues({ ...values, supplierId: +e.target.value })
              }
            >
              <option value="" disabled>
                Select supplier
              </option>
              {d.suppliers.map((s: Row) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Purchase status">
            <select
              value={values.status}
              onChange={(e) => {
                setValues({ ...values, status: e.target.value });
                if (e.target.value === "ORDERED")
                  setPayment({ ...payment, amount: 0 });
              }}
            >
              <option value="RECEIVED">Received · add to inventory</option>
              <option value="ORDERED">Purchase order · receive later</option>
            </select>
          </Field>
        </div>
        <Lines items={items} setItems={setItems} pricing />
        <div className="form-grid">
          <Field label="Discount">
            <input
              type="number"
              min="0"
              step=".01"
              value={values.discount}
              onChange={(e) =>
                setValues({ ...values, discount: e.target.value })
              }
            />
          </Field>
          <Field label="Additional charges">
            <input
              type="number"
              min="0"
              step=".01"
              value={values.charges}
              onChange={(e) =>
                setValues({ ...values, charges: e.target.value })
              }
            />
          </Field>
        </div>
        <div className="total-banner">
          Purchase total <strong>{fmt(total)}</strong>
        </div>
        {values.status === "RECEIVED" && (
          <>
            <AccountFields values={payment} setValues={setPayment} />
            <Field label="Amount paid">
              <input
                type="number"
                min="0"
                step=".01"
                value={payment.amount}
                onChange={(e) =>
                  setPayment({ ...payment, amount: e.target.value })
                }
              />
            </Field>
          </>
        )}
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary" disabled={busy} type="submit">
            {values.status === "ORDERED"
              ? "Save purchase order"
              : "Receive purchase"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function ReturnForm({ invoice, kind, onClose }: any) {
  const { data: d, run, busy } = useApp();
  const [items, setItems] = useState<Row[]>(
      invoice.items.map((i: Row) => ({
        itemId: i.id,
        quantity: 0,
        damaged: false,
      })),
    ),
    [reason, setReason] = useState(""),
    [accountId, setAccount] = useState(d.accounts[0]?.id),
    [replacements, setReplacements] = useState<Row[]>([
      { variantId: "", quantity: 1 },
    ]),
    [payment, setPayment] = useState<Row>({
      amount: 0,
      method: "Cash",
      accountId: d.accounts[0]?.id,
    });
  return (
    <Modal
      wide
      title={
        invoice.exchange
          ? "Product exchange"
          : "Return against " + invoice.number
      }
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const request = {
              type: kind === "sale" ? "SALE" : "PURCHASE",
              invoiceId: invoice.id,
              reason,
              accountId,
              items: items.filter((i) => +i.quantity > 0),
            };
            await run(
              invoice.exchange ? "exchange" : "return",
              invoice.exchange
                ? {
                    return: request,
                    sale: {
                      customerId: invoice.customerId || undefined,
                      mode: invoice.mode,
                      discount: 0,
                      payment,
                      items: replacements,
                    },
                  }
                : request,
              invoice.exchange ? "Exchange completed" : "Return recorded",
            );
            onClose();
          } catch {}
        }}
      >
        <div className="info-banner">
          <ArrowLeftRight size={21} />
          <p>
            Enter the quantities being returned. The original prices and
            discounts determine the return value. Outstanding balances are
            reduced first; any overpayment is refunded through the selected
            account.
          </p>
        </div>
        {invoice.items.map((original: Row, index: number) => (
          <div className="return-line" key={original.id}>
            <span>
              <b>{original.description}</b>
              <small>
                {qty(original.quantity - sum(original.returnItems, "quantity"))}{" "}
                remaining to return
              </small>
            </span>
            <Field label="Return quantity">
              <input
                type="number"
                min="0"
                max={
                  (original.quantity - sum(original.returnItems, "quantity")) /
                  1000
                }
                step=".001"
                value={items[index].quantity}
                onChange={(e) =>
                  setItems(
                    items.map((i, n) =>
                      n === index ? { ...i, quantity: e.target.value } : i,
                    ),
                  )
                }
              />
            </Field>
            {kind === "sale" && (
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={items[index].damaged}
                  onChange={(e) =>
                    setItems(
                      items.map((i, n) =>
                        n === index ? { ...i, damaged: e.target.checked } : i,
                      ),
                    )
                  }
                />
                Damaged
              </label>
            )}
          </div>
        ))}
        <div className="form-grid">
          <Field label="Return reason">
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <Field label="Refund account">
            <select
              value={accountId}
              onChange={(e) => setAccount(+e.target.value)}
            >
              {d.accounts.map((a: Row) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {invoice.exchange && (
          <>
            <h3 className="subheading">Replacement sale</h3>
            <p className="muted">
              The return and replacement sale are committed together. Enter
              payment for the replacement; any return refund is recorded
              separately above.
            </p>
            <Lines items={replacements} setItems={setReplacements} />
            <AccountFields values={payment} setValues={setPayment} />
            <Field label="Payment toward replacement">
              <input
                type="number"
                min="0"
                step=".01"
                value={payment.amount}
                onChange={(e) =>
                  setPayment({ ...payment, amount: e.target.value })
                }
              />
            </Field>
          </>
        )}
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary" disabled={busy} type="submit">
            {invoice.exchange ? "Complete exchange" : "Record return"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Inventory({ adjustments = false }: any) {
  const { data: d, fmt, run, busy, can } = useApp();
  const [search, setSearch] = useState(""),
    [low, setLow] = useState(false),
    [ledger, setLedger] = useState<Row | null>(null),
    [show, setShow] = useState(false),
    [values, setValues] = useState<Row>({
      variantId: "",
      quantity: 0,
      kind: "ADJUSTMENT",
      reason: "",
      targetVariantId: "",
      targetQuantity: 1,
    });
  const rows = d.variants.filter(
    (v: Row) =>
      `${v.product.name} ${v.packageSize}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!low || (v.stock?.quantity || 0) <= v.minimum),
  );
  return (
    <>
      <div className="page-toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search inventory…"
        />
        {!adjustments && (
          <label className="check-label">
            <input
              type="checkbox"
              checked={low}
              onChange={(e) => setLow(e.target.checked)}
            />
            Low stock only
          </label>
        )}
        <span className="toolbar-spacer" />
        <Button kind="primary" onClick={() => setShow(true)}>
          <Plus size={17} />
          Record stock change
        </Button>
      </div>
      {!adjustments && (
        <div className="stats-grid three">
          <Stat
            label="Packaging variants"
            value={d.variants.length}
            caption="Independently tracked stock"
            icon={Boxes}
          />
          {can("profit") && (
            <Stat
              label="Inventory value"
              value={fmt(
                d.variants.reduce(
                  (s: number, v: Row) =>
                    s + Math.round((v.cost * (v.stock?.quantity || 0)) / 1000),
                  0,
                ),
              )}
              caption="Weighted average purchase cost"
              icon={Wallet}
            />
          )}
          <Stat
            label="Low stock"
            value={
              d.variants.filter(
                (v: Row) => (v.stock?.quantity || 0) <= v.minimum,
              ).length
            }
            caption="At or below minimum levels"
            icon={AlertTriangle}
            warning
          />
        </div>
      )}
      <Section
        title={adjustments ? "Stock adjustment history" : "Stock overview"}
        subtitle="Every stock change is recorded in the movement ledger"
      >
        <Table
          rows={adjustments ? d.adjustments : rows}
          columns={
            adjustments
              ? [
                  { key: "reference", label: "REFERENCE", className: "mono" },
                  {
                    key: "createdAt",
                    label: "DATE",
                    render: (r: Row) => date(r.createdAt),
                  },
                  { key: "reason", label: "REASON" },
                  { key: "userId", label: "OPERATOR ID" },
                ]
              : [
                  {
                    key: "product",
                    label: "PRODUCT",
                    render: (v: Row) => (
                      <div className="cell-title">
                        {v.product.name}
                        <small>{v.product.brand?.name || "Unbranded"}</small>
                      </div>
                    ),
                  },
                  { key: "packageSize", label: "PACKAGING" },
                  {
                    key: "quantity",
                    label: "ON HAND",
                    render: (v: Row) => (
                      <b>
                        {qty(v.stock?.quantity || 0)} {v.unit.symbol}
                      </b>
                    ),
                  },
                  {
                    key: "minimum",
                    label: "MINIMUM",
                    render: (v: Row) => qty(v.minimum),
                  },
                  ...(can("profit")
                    ? [
                        {
                          key: "value",
                          label: "VALUE",
                          render: (v: Row) =>
                            fmt(
                              Math.round(
                                (v.cost * (v.stock?.quantity || 0)) / 1000,
                              ),
                            ),
                        },
                      ]
                    : []),
                  {
                    key: "status",
                    label: "STATUS",
                    render: (v: Row) => (
                      <Badge
                        tone={
                          (v.stock?.quantity || 0) <= v.minimum ? "amber" : ""
                        }
                      >
                        {(v.stock?.quantity || 0) <= v.minimum
                          ? "Low stock"
                          : "In stock"}
                      </Badge>
                    ),
                  },
                ]
          }
          actions={(r: Row) => (
            <Button
              kind="text"
              onClick={() =>
                setLedger(
                  adjustments
                    ? { reference: r.reference, name: r.reference }
                    : r,
                )
              }
            >
              View ledger
            </Button>
          )}
          empty={{
            title: "No stock records yet",
            text: "Receive a purchase or record opening stock to begin.",
          }}
        />
      </Section>
      {ledger && (
        <Modal
          wide
          title={`Stock ledger · ${ledger.name || ledger.product.name}`}
          onClose={() => setLedger(null)}
        >
          <Table
            rows={d.movements.filter((m: Row) =>
              ledger.reference
                ? m.reference === ledger.reference
                : m.variantId === ledger.id,
            )}
            columns={[
              {
                key: "createdAt",
                label: "DATE",
                render: (m: Row) => `${date(m.createdAt)} ${time(m.createdAt)}`,
              },
              {
                key: "type",
                label: "MOVEMENT",
                render: (m: Row) => titleCase(m.type),
              },
              { key: "reference", label: "REFERENCE", className: "mono" },
              {
                key: "quantity",
                label: "CHANGE",
                render: (m: Row) => (
                  <b className={m.quantity < 0 ? "negative" : "positive"}>
                    {m.quantity > 0 ? "+" : ""}
                    {qty(m.quantity)}
                  </b>
                ),
              },
              { key: "reason", label: "REASON" },
            ]}
          />
        </Modal>
      )}
      {show && (
        <Modal
          title="Record stock change"
          description="Changes are permanent ledger entries. Use a correcting entry if needed."
          onClose={() => setShow(false)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await run("adjustment", {
                  ...values,
                  targetVariantId:
                    values.kind === "CONVERSION"
                      ? values.targetVariantId
                      : undefined,
                  targetQuantity:
                    values.kind === "CONVERSION"
                      ? values.targetQuantity
                      : undefined,
                });
                setShow(false);
              } catch {}
            }}
          >
            <Field label="Movement type">
              <select
                value={values.kind}
                onChange={(e) => setValues({ ...values, kind: e.target.value })}
              >
                {["ADJUSTMENT", "OPENING", "DAMAGE", "CONVERSION"].map((s) => (
                  <option key={s} value={s}>
                    {titleCase(s)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Input product & packaging">
              <VariantSelect
                value={values.variantId}
                onChange={(variantId: number) =>
                  setValues({ ...values, variantId })
                }
              />
            </Field>
            <Field
              label="Quantity change"
              hint="Use a negative value for damage, stock removal, or conversion input."
            >
              <input
                type="number"
                step=".001"
                required
                value={values.quantity}
                onChange={(e) =>
                  setValues({ ...values, quantity: e.target.value })
                }
              />
            </Field>
            {values.kind === "CONVERSION" && (
              <>
                <Field label="Output product & packaging">
                  <VariantSelect
                    value={values.targetVariantId}
                    onChange={(targetVariantId: number) =>
                      setValues({ ...values, targetVariantId })
                    }
                  />
                </Field>
                <Field
                  label="Output quantity"
                  hint="Total capacity must equal the input capacity."
                >
                  <input
                    type="number"
                    min=".001"
                    step=".001"
                    value={values.targetQuantity}
                    onChange={(e) =>
                      setValues({ ...values, targetQuantity: e.target.value })
                    }
                  />
                </Field>
              </>
            )}
            <Field label="Reason">
              <input
                required
                value={values.reason}
                onChange={(e) =>
                  setValues({ ...values, reason: e.target.value })
                }
              />
            </Field>
            <div className="form-actions">
              <Button type="button" onClick={() => setShow(false)}>
                Cancel
              </Button>
              <Button kind="primary" disabled={busy}>
                Record change
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
function Studio() {
  const { data: d, fmt, run, busy } = useApp();
  const [tab, setTab] = useState("recipes"),
    [edit, setEdit] = useState(false),
    [color, setColor] = useState<Row | null>(null),
    [batch, setBatch] = useState<Row | null>(null),
    [history, setHistory] = useState<Row | null>(null),
    [values, setValues] = useState<Row>({
      recipeId: "",
      multiplier: 1,
      actualOutput: 1,
      notes: "",
    });
  const recipe = d.recipes.find((r: Row) => r.id === +values.recipeId);
  const estimate =
    recipe?.materials.reduce(
      (s: number, i: Row) =>
        s +
        Math.round(
          ((d.variants.find((v: Row) => v.id === i.variantId)?.cost || 0) *
            i.quantity *
            +values.multiplier) /
            1000,
        ),
      0,
    ) || 0;
  return (
    <>
      <div className="studio-banner">
        <span>
          <Palette size={35} strokeWidth={1.4} />
        </span>
        <div>
          <h2>The art of a perfect mix.</h2>
          <p>
            Save your formulas. Mix with precision. Keep every batch traceable.
          </p>
        </div>
        <Button
          kind="primary"
          onClick={() => {
            setValues({
              recipeId: d.recipes[0]?.id || "",
              multiplier: 1,
              actualOutput: (d.recipes[0]?.outputQuantity || 1000) / 1000,
              notes: "",
            });
            setBatch({});
          }}
        >
          <Plus size={17} />
          Complete mixing batch
        </Button>
      </div>
      <div className="page-toolbar">
        <div className="tabs">
          {[
            ["recipes", "Saved formulas"],
            ["batches", "Mixing batches"],
            ["colors", "Color catalog"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={tab === value ? "selected" : ""}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="toolbar-spacer" />
        <Button onClick={() => setColor({})}>
          <Plus size={16} />
          Add color
        </Button>
        <Button kind="primary" onClick={() => setEdit(true)}>
          <Plus size={16} />
          Save formula
        </Button>
      </div>
      {tab === "recipes" ? (
        <div className="recipe-grid">
          {d.recipes.map((r: Row) => (
            <article className="recipe-card card" key={r.id}>
              <div className="color-band" style={{ background: r.color.hex }} />
              <div>
                <Badge>{r.color.code}</Badge>
                <h3>{r.name}</h3>
                <p>
                  {r.color.name} · {r.materials.length} ingredients
                </p>
                <div className="recipe-facts">
                  <span>
                    Output
                    <b>
                      {qty(r.outputQuantity)}{" "}
                      {d.units.find((u: Row) => u.id === r.unitId)?.symbol}
                    </b>
                  </span>
                  <span>
                    Selling price / unit<b>{fmt(r.sellingPrice)}</b>
                  </span>
                </div>
                <p className="muted">
                  {r.notes || "Reusable manual mixing formula"}
                </p>
                <Button
                  className="full"
                  onClick={() => {
                    setValues({
                      recipeId: r.id,
                      multiplier: 1,
                      actualOutput: r.outputQuantity / 1000,
                      notes: "",
                    });
                    setBatch(r);
                  }}
                >
                  <Palette size={16} />
                  Mix this formula
                </Button>
              </div>
            </article>
          ))}
          {!d.recipes.length && (
            <div className="card full">
              <Empty
                icon={Palette}
                title="Your next shade starts here"
                text="Add a color and save a formula. Saving recipes never changes stock."
              />
            </div>
          )}
        </div>
      ) : tab === "colors" ? (
        <div className="color-grid">
          {d.colors.map((c: Row) => (
            <button
              className="color-card card"
              key={c.id}
              onClick={() => setColor(c)}
            >
              <span style={{ background: c.hex }} />
              <b>{c.name}</b>
              <small>
                {c.code} · {c.hex}
              </small>
            </button>
          ))}
          {!d.colors.length && (
            <Empty
              icon={Palette}
              title="Create your color catalog"
              text="Name your shades and give each one a unique code."
            />
          )}
        </div>
      ) : (
        <div className="card">
          <Table
            rows={d.batches}
            columns={[
              { key: "reference", label: "BATCH", className: "mono" },
              {
                key: "recipe",
                label: "FORMULA",
                render: (b: Row) => (
                  <div className="cell-title">
                    {b.recipe.name}
                    <small>{b.recipe.color.name}</small>
                  </div>
                ),
              },
              {
                key: "quantity",
                label: "OUTPUT",
                render: (b: Row) => qty(b.quantity),
              },
              {
                key: "remaining",
                label: "REMAINING",
                render: (b: Row) => qty(b.outputVariant.stock?.quantity || 0),
              },
              {
                key: "cost",
                label: "INGREDIENT COST",
                render: (b: Row) => fmt(b.cost),
              },
              { key: "operator", label: "OPERATOR" },
              {
                key: "createdAt",
                label: "DATE",
                render: (b: Row) => date(b.createdAt),
              },
            ]}
            actions={(b: Row) => (
              <Button kind="small" onClick={() => setHistory(b)}>
                Formula snapshot
              </Button>
            )}
            empty={{
              title: "No completed mixes",
              text: "Complete a batch to create saleable mixed paint.",
              icon: Palette,
            }}
          />
        </div>
      )}
      {edit && <RecipeForm onClose={() => setEdit(false)} />}
      {color && (
        <MasterEditor
          entity="color"
          record={color}
          onClose={() => setColor(null)}
        />
      )}
      {batch && (
        <Modal
          title="Complete mixing batch"
          description="Ingredients will be deducted and output will become available in POS."
          onClose={() => setBatch(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await run("batch", values, "Mixing batch completed");
                setBatch(null);
              } catch {}
            }}
          >
            <Field label="Saved formula">
              <select
                required
                value={values.recipeId}
                onChange={(e) => {
                  const r = d.recipes.find(
                    (r: Row) => r.id === +e.target.value,
                  );
                  setValues({
                    ...values,
                    recipeId: +e.target.value,
                    actualOutput: r.outputQuantity / 1000,
                  });
                }}
              >
                <option value="" disabled>
                  Select formula
                </option>
                {d.recipes.map((r: Row) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-grid">
              <Field label="Ingredient multiplier">
                <input
                  type="number"
                  min=".001"
                  step=".001"
                  value={values.multiplier}
                  onChange={(e) =>
                    setValues({ ...values, multiplier: e.target.value })
                  }
                />
              </Field>
              <Field label="Actual output quantity">
                <input
                  required
                  type="number"
                  min=".001"
                  step=".001"
                  value={values.actualOutput}
                  onChange={(e) =>
                    setValues({ ...values, actualOutput: e.target.value })
                  }
                />
              </Field>
            </div>
            <div className="total-banner">
              Ingredient cost<strong>{fmt(estimate)}</strong>
            </div>
            {recipe && (
              <div className="ingredient-list">
                {recipe.materials.map((i: Row) => {
                  const v = d.variants.find((v: Row) => v.id === i.variantId);
                  return (
                    <p key={i.id}>
                      <span>
                        {titleCase(i.kind)} · {v?.product.name} ·{" "}
                        {v?.packageSize}
                      </span>
                      <b>{qty(i.quantity * +values.multiplier)}</b>
                    </p>
                  );
                })}
              </div>
            )}
            <Field label="Batch notes">
              <textarea
                value={values.notes}
                onChange={(e) =>
                  setValues({ ...values, notes: e.target.value })
                }
              />
            </Field>
            <div className="form-actions">
              <Button type="button" onClick={() => setBatch(null)}>
                Cancel
              </Button>
              <Button kind="primary" disabled={busy}>
                Complete batch
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {history && (
        <Modal title={history.reference} wide onClose={() => setHistory(null)}>
          <div className="summary-strip">
            <span>
              Operator<strong>{history.operator}</strong>
            </span>
            <span>
              Ingredient cost<strong>{fmt(history.cost)}</strong>
            </span>
            <span>
              Output<strong>{qty(history.quantity)}</strong>
            </span>
          </div>
          <Table
            rows={JSON.parse(history.formula).materials}
            columns={[
              {
                key: "name",
                label: "INGREDIENT",
                render: (i: Row) => i.variant.product.name,
              },
              { key: "kind", label: "ROLE" },
              {
                key: "quantity",
                label: "FORMULA QUANTITY",
                render: (i: Row) => qty(i.quantity),
              },
              {
                key: "cost",
                label: "HISTORICAL UNIT COST",
                render: (i: Row) => fmt(i.variant.cost),
              },
            ]}
          />
          <p className="muted">{history.notes}</p>
        </Modal>
      )}
    </>
  );
}
function RecipeForm({ onClose }: any) {
  const { data: d, run, busy } = useApp();
  const [items, setItems] = useState<Row[]>([
    { variantId: "", quantity: 1, kind: "BASE" },
  ]);
  return (
    <Modal
      title="Save mixing formula"
      description="A formula is a plan. Stock is consumed only when a batch is completed."
      onClose={onClose}
      wide
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await run("recipe", {
              ...Object.fromEntries(new FormData(e.currentTarget)),
              materials: items,
            });
            onClose();
          } catch {}
        }}
      >
        <div className="form-grid">
          <Field label="Formula name">
            <input name="name" required />
          </Field>
          <Field label="Color / shade">
            <select name="colorId" required defaultValue="">
              <option value="" disabled>
                Select color
              </option>
              {d.colors.map((c: Row) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.code}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Output product name">
            <input name="outputName" required />
          </Field>
          <Field label="Formula output quantity">
            <input
              name="outputQuantity"
              type="number"
              min=".001"
              step=".001"
              defaultValue={1}
              required
            />
          </Field>
          <Field label="Output unit">
            <select name="unitId">
              {d.units.map((u: Row) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Selling price per output unit">
            <input
              name="sellingPrice"
              type="number"
              min="0"
              step=".01"
              defaultValue={0}
              required
            />
          </Field>
        </div>
        <Lines items={items} setItems={setItems} materials />
        <Field label="Formula notes">
          <textarea name="notes" />
        </Field>
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary" disabled={busy}>
            Save reusable formula
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function Payments({ kind }: any) {
  const { data: d, fmt, run, busy } = useApp();
  const [show, setShow] = useState(false),
    [search, setSearch] = useState(""),
    [values, setValues] = useState<Row>({
      partyId: "",
      invoiceId: "",
      amount: 0,
      method: "Cash",
      accountId: d.accounts[0]?.id,
    });
  const parties = kind === "customer" ? d.customers : d.suppliers;
  const party = parties.find((p: Row) => p.id === +values.partyId);
  const invoices = (kind === "customer" ? d.sales : d.purchases).filter(
    (i: Row) =>
      (kind === "customer" ? i.customerId : i.supplierId) === +values.partyId &&
      i.outstanding > 0 &&
      (kind === "customer" || i.status === "RECEIVED"),
  );
  const payments = parties
    .flatMap((p: Row) => p.payments.map((i: Row) => ({ ...i, party: p.name })))
    .sort((a: Row, b: Row) => b.id - a.id)
    .filter((p: Row) =>
      `${p.party} ${p.reference}`.toLowerCase().includes(search.toLowerCase()),
    );
  const owing = values.invoiceId
    ? invoices.find((i: Row) => i.id === +values.invoiceId)?.outstanding || 0
    : party
      ? party.openingBalance -
        sum(
          party.payments.filter((p: Row) =>
            kind === "customer" ? !p.saleId : !p.purchaseId,
          ),
          "amount",
        )
      : 0;
  return (
    <>
      <div className="page-toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search name or payment reference…"
        />
        <span className="toolbar-spacer" />
        <Button kind="primary" onClick={() => setShow(true)}>
          <Plus size={17} />
          Record {kind === "customer" ? "collection" : "payment"}
        </Button>
      </div>
      <div className="stats-grid three">
        <Stat
          label="Total outstanding"
          value={fmt(sum(parties, "balance"))}
          caption={`${parties.filter((p: Row) => p.balance > 0).length} ${kind === "customer" ? "customers" : "suppliers"} with balances`}
          icon={Wallet}
        />
        <Stat
          label="Today’s payments"
          value={fmt(
            sum(
              payments.filter((p: Row) => date(p.createdAt) === TODAY()),
              "amount",
            ),
          )}
          caption="Recorded cash, bank, and card payments"
          icon={kind === "customer" ? ArrowDownLeft : ArrowUpRight}
        />
      </div>
      <div className="card">
        <Table
          rows={payments}
          columns={[
            { key: "reference", label: "REFERENCE", className: "mono" },
            {
              key: "createdAt",
              label: "DATE",
              render: (p: Row) => date(p.createdAt),
            },
            { key: "party", label: kind.toUpperCase() },
            {
              key: "method",
              label: "METHOD",
              render: (p: Row) => <Badge>{p.method}</Badge>,
            },
            {
              key: "amount",
              label: "AMOUNT",
              render: (p: Row) => fmt(p.amount),
            },
          ]}
          empty={{
            title: "No payments recorded",
            text: "Payments settle existing balances and never create new sales or expenses.",
            icon: Wallet,
          }}
        />
      </div>
      {show && (
        <Modal
          title={
            kind === "customer"
              ? "Record customer collection"
              : "Record supplier payment"
          }
          onClose={() => setShow(false)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await run("payment", {
                  ...values,
                  kind,
                  invoiceId: values.invoiceId ? +values.invoiceId : undefined,
                });
                setShow(false);
                setValues({ ...values, amount: 0 });
              } catch {}
            }}
          >
            <Field label={titleCase(kind)}>
              <select
                required
                value={values.partyId}
                onChange={(e) =>
                  setValues({
                    ...values,
                    partyId: +e.target.value,
                    invoiceId: "",
                  })
                }
              >
                <option value="" disabled>
                  Select {kind}
                </option>
                {parties.map((p: Row) => (
                  <option value={p.id} key={p.id}>
                    {p.name} · {fmt(p.balance)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Apply payment against">
              <select
                value={values.invoiceId}
                onChange={(e) =>
                  setValues({ ...values, invoiceId: e.target.value })
                }
              >
                <option value="">Opening balance</option>
                {invoices.map((i: Row) => (
                  <option value={i.id} key={i.id}>
                    {i.number} · {fmt(i.outstanding)} due
                  </option>
                ))}
              </select>
            </Field>
            <div className="total-banner">
              Amount outstanding<strong>{fmt(owing)}</strong>
            </div>
            <Field label="Payment amount">
              <input
                type="number"
                min=".01"
                step=".01"
                max={owing / 100}
                required
                value={values.amount}
                onChange={(e) =>
                  setValues({ ...values, amount: e.target.value })
                }
              />
            </Field>
            <AccountFields values={values} setValues={setValues} />
            <div className="form-actions">
              <Button type="button" onClick={() => setShow(false)}>
                Cancel
              </Button>
              <Button kind="primary" disabled={busy}>
                Record payment
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
function Expenses() {
  const { data: d, fmt, run } = useApp();
  const [show, setShow] = useState(false),
    [search, setSearch] = useState("");
  return (
    <>
      <div className="page-toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search category or description…"
        />
        <span className="toolbar-spacer" />
        <Badge>{fmt(sum(d.expenses, "amount"))} total</Badge>
        <Button kind="primary" onClick={() => setShow(true)}>
          <Plus size={17} />
          Record expense
        </Button>
      </div>
      <div className="card">
        <Table
          rows={d.expenses.filter((r: Row) =>
            `${r.category} ${r.description}`
              .toLowerCase()
              .includes(search.toLowerCase()),
          )}
          columns={[
            {
              key: "createdAt",
              label: "DATE",
              render: (r: Row) => date(r.createdAt),
            },
            {
              key: "category",
              label: "CATEGORY",
              render: (r: Row) => <Badge>{r.category}</Badge>,
            },
            { key: "description", label: "DESCRIPTION" },
            {
              key: "accountId",
              label: "ACCOUNT",
              render: (r: Row) =>
                d.accounts.find((a: Row) => a.id === r.accountId)?.name,
            },
            {
              key: "amount",
              label: "AMOUNT",
              render: (r: Row) => fmt(r.amount),
            },
          ]}
          empty={{
            title: "Your expense book is ready",
            text: "Record rent, electricity, salaries, and other operating expenses.",
            icon: Wallet,
          }}
        />
      </div>
      {show && (
        <Modal title="Record expense" onClose={() => setShow(false)}>
          <DynamicForm
            definitions={[
              {
                key: "category",
                label: "Category",
                type: "select",
                options: [
                  "Rent",
                  "Electricity",
                  "Salaries",
                  "Transport",
                  "Maintenance",
                  "Other",
                ],
              },
              { key: "description", label: "Description", required: true },
              {
                key: "amount",
                label: "Amount",
                type: "number",
                required: true,
              },
              {
                key: "accountId",
                label: "Paid from",
                type: "select",
                options: options(d.accounts),
                required: true,
              },
            ]}
            onClose={() => setShow(false)}
            onSubmit={async (values: Row) => {
              await run("expense", values);
              setShow(false);
            }}
          />
        </Modal>
      )}
    </>
  );
}
function Accounts() {
  const { data: d, fmt, run } = useApp();
  const [edit, setEdit] = useState<Row | null>(null),
    [show, setShow] = useState(""),
    [account, setAccount] = useState(""),
    [tab, setTab] = useState("cashbook");
  const tx = d.accounts
    .flatMap((a: Row) =>
      (a.transactions || []).map((t: Row) => ({ ...t, account: a.name })),
    )
    .sort((a: Row, b: Row) => b.id - a.id)
    .filter((t: Row) => !account || t.accountId === +account);
  return (
    <>
      <div className="page-toolbar">
        <span className="muted">
          Total account balance{" "}
          <b className="strong">{fmt(sum(d.accounts, "balance"))}</b>
        </span>
        <span className="toolbar-spacer" />
        <Button onClick={() => setShow("transfer")}>
          <ArrowLeftRight size={16} />
          Transfer funds
        </Button>
        <Button onClick={() => setShow("closing")}>
          <CheckCircle2 size={16} />
          Daily closing
        </Button>
        <Button kind="primary" onClick={() => setEdit({})}>
          <Plus size={16} />
          Add account
        </Button>
      </div>
      <div className="stats-grid">
        {d.accounts.map((a: Row) => (
          <div key={a.id} className="account-card card">
            <div>
              <span className="stat-icon">
                <Wallet size={20} />
              </span>
              <Badge>{a.type}</Badge>
            </div>
            <h3>{a.name}</h3>
            <strong>{fmt(a.balance)}</strong>
            <p>Opening balance: {fmt(a.openingBalance)}</p>
          </div>
        ))}
      </div>
      <div className="page-toolbar">
        <div className="tabs">
          <button
            className={tab === "cashbook" ? "selected" : ""}
            onClick={() => setTab("cashbook")}
          >
            Cashbook
          </button>
          <button
            className={tab === "closings" ? "selected" : ""}
            onClick={() => setTab("closings")}
          >
            Daily closings
          </button>
        </div>
        <span className="toolbar-spacer" />
        <select
          className="compact"
          value={account}
          onChange={(e) => setAccount(e.target.value)}
        >
          <option value="">All accounts</option>
          {d.accounts.map((a: Row) => (
            <option value={a.id} key={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="card">
        <Table
          rows={
            tab === "cashbook"
              ? tx
              : d.closings.filter(
                  (c: Row) => !account || c.accountId === +account,
                )
          }
          columns={
            tab === "cashbook"
              ? [
                  {
                    key: "createdAt",
                    label: "DATE",
                    render: (r: Row) =>
                      `${date(r.createdAt)} ${time(r.createdAt)}`,
                  },
                  { key: "account", label: "ACCOUNT" },
                  {
                    key: "type",
                    label: "TYPE",
                    render: (r: Row) => titleCase(r.type),
                  },
                  { key: "reference", label: "REFERENCE", className: "mono" },
                  {
                    key: "amount",
                    label: "CASH MOVEMENT",
                    render: (r: Row) => (
                      <b className={r.amount < 0 ? "negative" : "positive"}>
                        {r.amount > 0 ? "+" : ""}
                        {fmt(r.amount)}
                      </b>
                    ),
                  },
                ]
              : [
                  { key: "date", label: "DATE" },
                  {
                    key: "accountId",
                    label: "ACCOUNT",
                    render: (r: Row) =>
                      d.accounts.find((a: Row) => a.id === r.accountId)?.name,
                  },
                  {
                    key: "expected",
                    label: "EXPECTED",
                    render: (r: Row) => fmt(r.expected),
                  },
                  {
                    key: "counted",
                    label: "COUNTED",
                    render: (r: Row) => fmt(r.counted),
                  },
                  {
                    key: "variance",
                    label: "VARIANCE",
                    render: (r: Row) => (
                      <Badge tone={r.variance ? "amber" : ""}>
                        {fmt(r.variance)}
                      </Badge>
                    ),
                  },
                ]
          }
          empty={{
            title: "No account activity yet",
            text: "Sales, collections, purchases, and expenses appear automatically.",
            icon: Wallet,
          }}
        />
      </div>
      {edit && (
        <MasterEditor
          entity="cashAccount"
          record={edit}
          onClose={() => setEdit(null)}
        />
      )}
      {show && (
        <Modal
          title={
            show === "transfer"
              ? "Transfer between accounts"
              : "Close an account for today"
          }
          onClose={() => setShow("")}
        >
          <DynamicForm
            definitions={
              show === "transfer"
                ? [
                    {
                      key: "fromId",
                      label: "From account",
                      type: "select",
                      options: options(d.accounts),
                    },
                    {
                      key: "toId",
                      label: "To account",
                      type: "select",
                      options: options(d.accounts),
                    },
                    {
                      key: "amount",
                      label: "Amount",
                      type: "number",
                      required: true,
                    },
                    {
                      key: "description",
                      label: "Description",
                      required: true,
                    },
                  ]
                : [
                    {
                      key: "accountId",
                      label: "Account",
                      type: "select",
                      options: options(d.accounts),
                    },
                    {
                      key: "counted",
                      label: "Counted closing balance",
                      type: "number",
                      required: true,
                    },
                  ]
            }
            onClose={() => setShow("")}
            onSubmit={async (values: Row) => {
              await run(show, values);
              setShow("");
            }}
          />
        </Modal>
      )}
    </>
  );
}
const reportNames = [
  "Daily sales",
  "Monthly sales",
  "Retail sales",
  "Wholesale sales",
  "Brand-wise sales",
  "Product-wise sales",
  "Purchase history",
  "Gross profit",
  "Net profit",
  "Inventory valuation",
  "Low stock",
  "Stock movements",
  "Customer ledgers",
  "Supplier ledgers",
  "Expenses",
  "Cashbook",
  "Outstanding credit",
  "Mixing batch costs",
];
function Reports() {
  const { run, fail, busy } = useApp();
  const [params, setParams] = useState({
      name: "Daily sales",
      from: TODAY().slice(0, 7) + "-01",
      to: TODAY(),
    }),
    [result, setResult] = useState<Row | null>(null);
  async function generate() {
    try {
      setResult(await call("report", params));
    } catch (e: any) {
      fail(e.message);
    }
  }
  useEffect(() => {
    generate();
  }, []);
  return (
    <>
      <div className="report-layout">
        <div className="card report-menu">
          <div className="card-head">
            <h3>Business reports</h3>
          </div>
          {reportNames.map((name, i) => (
            <button
              className={params.name === name ? "active" : ""}
              key={name}
              onClick={() => {
                setParams({ ...params, name });
                setResult(null);
              }}
            >
              <FileText size={16} />
              {name}
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
        <div>
          <Section
            title={params.name}
            subtitle={
              [
                "Inventory valuation",
                "Low stock",
                "Outstanding credit",
              ].includes(params.name)
                ? "Current balances and stock · date filters apply to transaction reports"
                : "Figures from actual transactions in your selected period"
            }
          >
            <div className="report-filters">
              <Field label="From date">
                <input
                  type="date"
                  value={params.from}
                  onChange={(e) => {
                    setParams({ ...params, from: e.target.value });
                    setResult(null);
                  }}
                />
              </Field>
              <Field label="To date">
                <input
                  type="date"
                  value={params.to}
                  onChange={(e) => {
                    setParams({ ...params, to: e.target.value });
                    setResult(null);
                  }}
                />
              </Field>
              <Button kind="primary" onClick={generate} disabled={busy}>
                <RefreshCw size={16} />
                Generate report
              </Button>
            </div>
            {result ? (
              <>
                <div className="report-summary">
                  <Badge>{result.rows.length} records</Badge>
                  <span>
                    {result.from} – {result.to}
                  </span>
                  <span className="toolbar-spacer" />
                  <Button
                    kind="small"
                    onClick={() =>
                      run(
                        "export",
                        { format: "xlsx", report: params },
                        "Excel workbook saved",
                      ).catch(() => {})
                    }
                  >
                    <Download size={15} />
                    Excel
                  </Button>
                  <Button
                    kind="small"
                    onClick={() =>
                      run(
                        "export",
                        { format: "pdf", report: params },
                        "PDF report saved",
                      ).catch(() => {})
                    }
                  >
                    <Download size={15} />
                    PDF
                  </Button>
                </div>
                <Table
                  rows={result.rows}
                  columns={Object.keys(result.rows[0] || {}).map((key) => ({
                    key,
                    label: key.toUpperCase(),
                  }))}
                  empty={{
                    title: "No activity in this period",
                    text: "Try a different date range.",
                    icon: ChartNoAxesCombined,
                  }}
                />
              </>
            ) : (
              <Empty
                title="Ready when you are"
                text="Choose a date range and generate your report."
                icon={ChartNoAxesCombined}
              />
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
function Preferences() {
  const { data: d, run, busy, fmt, can } = useApp();
  const [tab, setTab] = useState(can("settings") ? "store" : "backup"),
    [edit, setEdit] = useState<Row | null>(null),
    [guide, setGuide] = useState(false);
  const s = d.settings;
  const [formRevision, setFormRevision] = useState(0);
  return (
    <>
      <div className="page-toolbar">
        <div className="tabs">
          {["store", "units", "pricing", "backup", "audit"]
            .filter((t) =>
              t === "backup"
                ? can("backup")
                : ["units", "pricing"].includes(t)
                  ? can("catalog")
                  : can("settings"),
            )
            .map((t) => (
              <button
                key={t}
                className={tab === t ? "selected" : ""}
                onClick={() => setTab(t)}
              >
                {
                  (
                    {
                      store: "Store & preferences",
                      units: "Units",
                      pricing: "Customer prices",
                      backup: "Backup & restore",
                      audit: "Audit log",
                    } as Row
                  )[t]
                }
              </button>
            ))}
        </div>
        <span className="toolbar-spacer" />
        <Button onClick={() => setGuide(true)}>
          <FileText size={16} />
          Quick guide
        </Button>
      </div>
      {tab === "store" && (
        <Section
          title="Your store, your identity"
          subtitle="These details appear on your invoices and receipts."
        >
          <div className="settings-form">
            <DynamicForm
              key={formRevision}
              definitions={[
                { key: "shopName", label: "Shop name", required: true },
                {
                  key: "currency",
                  label: "Currency code",
                  required: true,
                  hint: "ISO code, for example PKR, USD, AED.",
                },
                { key: "phone", label: "Contact number" },
                { key: "address", label: "Address", type: "textarea" },
                {
                  key: "receiptFooter",
                  label: "Receipt footer",
                  type: "textarea",
                },
                { key: "logo", label: "Shop logo", type: "image" },
                {
                  key: "backupRetention",
                  label: "Backups to retain",
                  type: "number",
                  hint: "1–365 automatically managed backups.",
                },
                {
                  key: "allowNegativeStock",
                  label: "Allow authorized stock overrides",
                  type: "checkbox",
                  hint: "Only managers and admins may sell beyond available stock.",
                },
              ]}
              initial={{
                ...s,
                allowNegativeStock: s.allowNegativeStock === "true",
              }}
              onClose={() => setFormRevision(formRevision + 1)}
              submitLabel="Save preferences"
              onSubmit={(values: Row) => run("settings", values)}
            />
          </div>
        </Section>
      )}
      {tab === "units" && (
        <Section
          title="Units of measurement"
          subtitle="Package capacity is defined individually on each variant."
          action={
            <Button
              kind="primary"
              onClick={() => setEdit({ entity: "unit", record: {} })}
            >
              <Plus size={16} />
              Add unit
            </Button>
          }
        >
          <Table
            rows={d.units}
            columns={[
              { key: "name", label: "UNIT" },
              { key: "symbol", label: "SYMBOL" },
              { key: "dimension", label: "DIMENSION" },
            ]}
            actions={(u: Row) => (
              <Button
                kind="small"
                onClick={() => setEdit({ entity: "unit", record: u })}
              >
                Edit
              </Button>
            )}
          />
        </Section>
      )}
      {tab === "pricing" && (
        <Section
          title="Customer-specific prices"
          subtitle="A customer price takes precedence over retail and wholesale pricing."
          action={
            <Button
              kind="primary"
              onClick={() => setEdit({ entity: "customerPrice", record: {} })}
            >
              <Plus size={16} />
              Set price
            </Button>
          }
        >
          <Table
            rows={d.prices}
            columns={[
              {
                key: "customerId",
                label: "CUSTOMER",
                render: (p: Row) =>
                  d.customers.find((c: Row) => c.id === p.customerId)?.name,
              },
              {
                key: "variantId",
                label: "PRODUCT / PACKAGE",
                render: (p: Row) => {
                  const v = d.variants.find((v: Row) => v.id === p.variantId);
                  return `${v?.product.name} · ${v?.packageSize}`;
                },
              },
              {
                key: "price",
                label: "PRICE",
                render: (p: Row) => fmt(p.price),
              },
            ]}
            actions={(p: Row) => (
              <Button
                kind="small"
                onClick={() => setEdit({ entity: "customerPrice", record: p })}
              >
                Edit
              </Button>
            )}
          />
        </Section>
      )}
      {tab === "backup" && (
        <>
          <div className="backup-cards">
            <Section
              title="Keep your work protected"
              subtitle="A verified SQLite backup is created automatically each day the app runs."
            >
              <div className="backup-icon">
                <Database size={42} />
              </div>
              <p className="pad muted">
                Backups use a consistent SQLite snapshot and an integrity check.
                A SHA-256 checksum is recorded in the history.
              </p>
              <div className="backup-actions">
                <Button
                  kind="primary"
                  disabled={busy}
                  onClick={() =>
                    run("backup", {}, "Verified backup created").catch(() => {})
                  }
                >
                  <Database size={16} />
                  Back up now
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    run("backup", { usb: true }, "Backup saved").catch(() => {})
                  }
                >
                  <Download size={16} />
                  Save to USB / folder
                </Button>
              </div>
            </Section>
            <Section
              title="Backup location & restore"
              subtitle="Choose a reliable location on this computer or an attached drive."
            >
              <p className="path-display">
                {s.backupDirectory ||
                  "Default: Windows application data / PaintPro / backups"}
              </p>
              {can("settings") && (
                <div className="backup-actions">
                  <Button
                    onClick={() =>
                      run(
                        "backupDirectory",
                        {},
                        "Backup directory updated",
                      ).catch(() => {})
                    }
                  >
                    Choose backup folder
                  </Button>
                  <Button
                    kind="danger"
                    onClick={() =>
                      run(
                        "restore",
                        {},
                        "Backup restored. Sign in again.",
                      ).catch(() => {})
                    }
                  >
                    Restore from backup
                  </Button>
                </div>
              )}
              <p className="pad muted">
                Restoring replaces current records. PaintPro creates a safety
                backup before restoring and requires you to sign in again.
              </p>
            </Section>
          </div>
          <Section
            title="Backup history"
            subtitle="Automatic, manual, and safety backups"
          >
            <Table
              rows={d.backups}
              columns={[
                {
                  key: "createdAt",
                  label: "DATE",
                  render: (b: Row) =>
                    `${date(b.createdAt)} ${time(b.createdAt)}`,
                },
                {
                  key: "kind",
                  label: "TYPE",
                  render: (b: Row) => <Badge>{titleCase(b.kind)}</Badge>,
                },
                { key: "path", label: "FILE", className: "path-cell" },
                {
                  key: "size",
                  label: "SIZE",
                  render: (b: Row) => `${(b.size / 1024).toFixed(1)} KB`,
                },
                {
                  key: "hash",
                  label: "CHECKSUM",
                  render: (b: Row) => (
                    <span title={b.hash} className="mono">
                      {b.hash.slice(0, 12)}…
                    </span>
                  ),
                },
              ]}
              empty={{
                title: "No backups yet",
                text: "Create your first verified backup now.",
                icon: Database,
              }}
            />
          </Section>
        </>
      )}
      {tab === "audit" && (
        <Section
          title="Audit trail"
          subtitle="The latest 250 security and business operations"
        >
          <Table
            rows={d.audits}
            columns={[
              {
                key: "createdAt",
                label: "DATE",
                render: (a: Row) => `${date(a.createdAt)} ${time(a.createdAt)}`,
              },
              {
                key: "user",
                label: "OPERATOR",
                render: (a: Row) => a.user?.name || "System",
              },
              {
                key: "action",
                label: "ACTION",
                render: (a: Row) => <Badge>{titleCase(a.action)}</Badge>,
              },
              { key: "reference", label: "REFERENCE", className: "path-cell" },
            ]}
          />
        </Section>
      )}
      {edit && <MasterEditor {...edit} onClose={() => setEdit(null)} />}
      {guide && (
        <Modal
          title="Getting started with PaintPro"
          onClose={() => setGuide(false)}
        >
          <div className="guide">
            <h3>1. Configure your store</h3>
            <p>
              Set your shop name, currency, contact details, and logo. Add
              brands, categories, products, and a packaging variant for each
              size. Enter the actual capacity for each package.
            </p>
            <h3>2. Bring stock into the store</h3>
            <p>
              Create suppliers and record received purchases. Use opening stock
              for your starting inventory. A purchase order changes stock only
              when you receive it.
            </p>
            <h3>3. Make a sale</h3>
            <p>
              Press F2, scan a barcode or select products, and choose retail or
              wholesale pricing. Select a customer for credit, enter the amount
              paid, and complete the sale with F9. Preview and print A4, 58 mm,
              or 80 mm invoices.
            </p>
            <h3>4. Create a manual mix</h3>
            <p>
              Add a shade, save a formula, then complete a batch with actual
              output. The ingredients are deducted and the unique batch appears
              in POS. Every sale tracks its remaining quantity.
            </p>
            <h3>5. Keep accounts current</h3>
            <p>
              Record collections and supplier payments against an invoice or
              opening balance. Record operating expenses separately. Review
              reports and close cash accounts each day.
            </p>
            <h3>6. Protect your data</h3>
            <p>
              Back up daily and keep an additional copy on an external drive.
              Store your administrator password safely. Use staff accounts and
              sign out when leaving the workstation.
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
