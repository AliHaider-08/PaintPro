import {normal,productName,sameShade} from "../electron/shades";
import {dashboardTotals} from "./dashboard-totals";
import {ProductGrid} from "./product-grid";
import {privacyPeriods,privacyRange,type PrivacyPeriod} from "./privacy-range";
import { loanLabel } from "../electron/loan-label";
import { fitPrintLayout } from "../electron/print-layout";
import { pricedByPiece, pricedByKg, soldByKg, compatiblePackUnits, categorySizes, convertedQuantity, fixedSizes, packDefaults, purchaseCapacity } from "../electron/category-sizes";
import { catalogPrice, gramsForAmount, isWholesalePrice, returnValues, previewAmount, stockValue, totalStockValue, type StockCost } from "../electron/return-values";
import React, {
  useEffect,
  useState,
  useRef,
  createContext,
  useContext,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  House,
  Handshake,
  Scale,
  Upload,
  LayoutGrid,
  ChevronDown,
  CreditCard,
  ShoppingCart,
  Receipt,
  Package,
  BookOpen,
  Layers,
  Boxes,
  ClipboardList,
  Truck,
  Building2,
  Phone,
  MapPin,
  Image as ImageIcon,
  Ruler,
  Pencil,
  Trash2,
  Tag,
  CircleUserRound,
  CircleDollarSign,
  Coins,
  Users,
  Banknote,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  ChartNoAxesCombined,
  Settings,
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
  Minus,
  CheckCircle2,
  Clock,
  FileText,
  ArrowLeftRight,
  LockKeyhole,
  Eye,
  EyeOff,
  UserRound,
  LogIn,
  CalendarDays,
  ShoppingBag,
  Zap,
  Store,
  ChartNoAxesColumn,
} from "lucide-react";
import "./styles.css";
import "./pos.css";
import storeLogo from "../assets/adnan-paint-store.png";

type Row = Record<string, any>;
declare global {
  interface Window {
    paintpro?: {
      onStoreChange?: (cb: () => void) => () => void;
      call: (action: string, payload?: any) => Promise<any>;
    };
  }
}
const call = (action: string, payload: any = {}) => {
  if (!window.paintpro)
    throw new Error("Open PaintPro using the desktop application.");
  return window.paintpro.call(action, payload);
};
const Context = createContext<any>(null);
const useApp = () => useContext(Context);
// Mount heavy history only while a screen needs it. Refresh on each new
// workspace revision, keeping any open forms mounted while the read runs.
function HistoryScope({kind,id,children,onClose}: {
  kind:string; id?:number; children:React.ReactNode; onClose?:()=>void;
}) {
  const ctx = useApp();
  const [history,setHistory] = useState<Row | null>(null);
  const [error,setError] = useState("");
  const [attempt,retry] = useState(0);
  const enabled = !!ctx.data.activity;
  const scopedData = React.useMemo(()=>({...ctx.data,...history}),[ctx.data,history]);
  React.useLayoutEffect(()=>{
    if (!enabled || !onClose || history || error) return;
    const cancel = (e:KeyboardEvent)=>{ if(e.key==="Escape") onClose() };
    document.addEventListener("keydown",cancel);
    return ()=>document.removeEventListener("keydown",cancel);
  },[enabled,onClose,history,error]);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    call("history",{kind,id}).then(result => {
      if (current) setHistory(result);
    }).catch(e => { if (current) setError(e.message); });
    return () => { current = false; };
  },[ctx.data,enabled,kind,id,attempt]);
  if (!enabled) return <>{children}</>;
  if (error) return <Modal title="Unable to load history" onClose={onClose ?? (()=>ctx.setPage("Dashboard"))}>
    <p>{error}</p><Button onClick={()=>{setError("");retry(n=>n+1)}}>Retry</Button>
  </Modal>;
  if (!history) return onClose
    ? <div className="overlay"><div className="card pad" role="status">Loading history… <Button onClick={onClose}>Cancel</Button></div></div>
    : <p className="pad muted" role="status">Loading history…</p>;
  return <Context.Provider value={{...ctx,data:scopedData}}>{children}</Context.Provider>;
}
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
  ["Dashboard", House],
  ["Point of Sale", ShoppingCart],
  ["Sales History", Receipt],
  ["Products", Package],
  ["Udhaar & Loans", BookOpen],
  ["Categories", Layers],
  ["Inventory", Boxes],
  ["Stock Adjustments", ClipboardList],
  ["Purchases", Truck],
  ["Suppliers", Building2],
  ["Customers", Users],
  ["Reports", ChartNoAxesCombined],
  ["Settings", Settings],
] as const;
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
function Modal({ title, description, children, footer, onClose, wide = false, className = "", icon: Icon }: any) {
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
      root.current?.querySelector<HTMLElement>("[data-first-field]") ||
      focusable().find((e) => e.tagName === "INPUT") ||
      focusable()[0];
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
        className={`modal ${wide ? "wide" : ""} ${className}`}
      >
        <header>
          {Icon && <Icon aria-hidden="true" />}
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
        {footer}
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
function Table({ rows, perPage = 12, columns, empty, actions, onRow, canOpenRow, rowDetail, actionsLabel = "Actions", remote }: any) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [rows.length]);
  const count = remote?.count ?? rows.length;
  const last = Math.max(0, Math.ceil(count / perPage) - 1),
    current = Math.min(remote?.page ?? page, last);
  const changePage = remote?.changePage ?? setPage;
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
                {actions && <th className="right">{actionsLabel}</th>}
              </tr>
            </thead>
            <tbody>
              {(remote ? rows : rows.slice(current * perPage, (current + 1) * perPage))
                .map((r: any, i: number) => (
                  <React.Fragment key={r.id ?? i}>
                  <tr
                    className={onRow && (!canOpenRow || canOpenRow(r)) ? "clickable" : ""}
                    onClick={() => { if (!canOpenRow || canOpenRow(r)) onRow?.(r); }}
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
                  {rowDetail?.(r)}
                  </React.Fragment>
                ))}
            </tbody>
          </table>
          <div className="table-footer">
            <span>
              Showing {current * perPage + 1}–
              {Math.min((current + 1) * perPage, count)} of {count}{" "}
              records
            </span>
            <div>
              <button
                className="icon-btn"
                disabled={current === 0}
                aria-label="Previous page"
                onClick={() => changePage(current - 1)}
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
                onClick={() => changePage(current + 1)}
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
const usernameKey = "paintpro.rememberedUsername";
function AuthPanel({
  setup,
  created,
  submit,
  error,
  busy,
}: {
  setup: boolean;
  created: boolean;
  submit: (
    event: React.FormEvent<HTMLFormElement>,
    remember: boolean,
  ) => Promise<void>;
  error: string;
  busy: boolean;
}) {
  const [saved] = useState(() =>
    setup || created ? "" : localStorage.getItem(usernameKey) || "",
  );
  const [remember, setRemember] = useState(Boolean(saved));
  const [visible, setVisible] = useState(false);
  const [help, setHelp] = useState(false);
  return (
    <main className={setup ? "signin signup" : "signin"}>
      <div
        className="signin-art"
        role="img"
        aria-label="Adnan Paint Store — Premium Paints, Better Tomorrow"
      />
      <form className="signin-panel" onSubmit={(e) => submit(e, remember)}>
        {!setup && (
          <div className="signin-kalima">
            <span lang="ar" dir="rtl">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</span>
          </div>
        )}
        <img className="signin-logo" src={storeLogo} alt="Adnan Paint Store" />
        <div className="signin-rule" aria-hidden="true">
          <span>
            <LockKeyhole />
          </span>
        </div>
        <h1>{setup ? "Sign up" : "Sign in"}</h1>
        <p role="status">
          {setup
            ? "Create your administrator account"
            : created
              ? "Account created. Sign in to continue."
              : "Access your account to continue"}
        </p>
        {setup && (
          <>
            <div className="signin-input">
              <UserRound aria-hidden="true" />
              <input
                name="name"
                aria-label="Your name"
                placeholder="Your name"
                autoComplete="name"
                autoFocus
                required
              />
            </div>
            <div className="signin-input">
              <Store aria-hidden="true" />
              <input
                name="shopName"
                aria-label="Shop name"
                placeholder="Shop name"
                defaultValue="Adnan Paint Store"
                autoComplete="organization"
                required
              />
            </div>
            <div className="signin-input">
              <Wallet aria-hidden="true" />
              <select name="currency" aria-label="Currency">
                <option value="PKR">PKR · Pakistani rupee</option>
                <option value="USD">USD · US dollar</option>
                <option value="AED">AED · UAE dirham</option>
                <option value="GBP">GBP · British pound</option>
                <option value="EUR">EUR · Euro</option>
                <option value="INR">INR · Indian rupee</option>
              </select>
            </div>
          </>
        )}
        <div className="signin-input">
          <UserRound fill="currentColor" aria-hidden="true" />
          <input
            name="username"
            aria-label="Username"
            placeholder="Username"
            defaultValue={saved}
            autoComplete="username"
            autoFocus={!setup && !saved}
            required
          />
        </div>
        <div className="signin-input">
          <LockKeyhole aria-hidden="true" />
          <input
            name="password"
            aria-label="Password"
            placeholder="Password"
            type={visible ? "text" : "password"}
            autoComplete={setup ? "new-password" : "current-password"}
            minLength={setup ? 15 : undefined}
            aria-describedby={setup ? "password-hint" : undefined}
            autoFocus={Boolean(saved)}
            maxLength={128}
            required
          />
          <button
            type="button"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <Eye /> : <EyeOff />}
          </button>
        </div>
        {setup ? (
          <small id="password-hint">
            Use 15 or more characters. Try a few unrelated words.
          </small>
        ) : (
          <div className="signin-options">
            <label title="Remember only the username on this device">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => {
                  setRemember(e.target.checked);
                  if (!e.target.checked) localStorage.removeItem(usernameKey);
                }}
              />
              <Check aria-hidden="true" />
              Remember me
            </label>
            <button type="button" onClick={() => setHelp(true)}>
              Forgot Password?
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        <button className="signin-submit" disabled={busy} type="submit">
          {setup ? <ArrowRight /> : <LogIn />}
          {busy ? "Please wait…" : setup ? "Create store" : "Sign in"}
        </button>
        <div className="signin-rule signin-caption">
          Your trusted paint store solution
        </div>
        {!setup && (
          <small className="signin-credit">
            Powered by <strong>Devzone System</strong> <span>2027</span>
          </small>
        )}
      </form>
      {help && (
        <Modal title="Forgot Password?" onClose={() => setHelp(false)}>
          <p>
            Cashiers can ask the store administrator to set a new password in
            Settings → Cashiers → Edit.
          </p>
          <p className="mt-4">
            For an administrator account, contact your store’s system support.
            PaintPro does not offer an automatic password reset.
          </p>
          <div className="form-actions">
            <Button kind="primary" onClick={() => setHelp(false)}>
              Back to sign in
            </Button>
          </div>
        </Modal>
      )}
    </main>
  );
}
function Auth({ setup, onDone }: any) {
  const [created, setCreated] = useState(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const submit = async (
    e: React.FormEvent<HTMLFormElement>,
    remember = false,
  ) => {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      await call(setup ? "setup" : "login", values);
      if (setup) {
        setCreated(true);
        localStorage.removeItem(usernameKey);
      }
      if (!setup && remember)
        localStorage.setItem(usernameKey, String(values.username).trim());
      await onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthPanel
      key={setup ? "setup" : "login"}
      created={created}
      setup={setup}
      submit={submit}
      error={error}
      busy={busy}
    />
  );
}
function StoreTime() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const hours = now.getHours();
  const digits = (n: number) => String(n).padStart(2, "0");
  return (
    <>
      <time className="pos-clock" dateTime={now.toISOString()} aria-live="off">
        <Clock aria-hidden="true" />
        {digits(hours % 12 || 12)}:{digits(now.getMinutes())}:{digits(now.getSeconds())}
        <span>{hours < 12 ? "AM" : "PM"}</span>
      </time>
      <div className="store-date">
        <CalendarDays size={22} />
        {now.toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        })}
      </div>
    </>
  );
}

function App() {
  const [status, setStatus] = useState<Row | null>(null),
    [data, setData] = useState<Row | null>(null),
    [requestedPage, setPage] = useState("Dashboard"),
    [globalSearch, setGlobalSearch] = useState(""),
    [toast, setToast] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const cashier = data?.user.role === "Cashier";
  const page = cashier ? "Point of Sale" : requestedPage;
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (!data) return;
    let active = true;
    const day = TODAY();
    const timer = window.setInterval(async () => {
      try {
        const state = await call("status");
        if (!active) return;
        if(state.user?.id!==data.user.id){await load(); return;}
        setOnline(true);
        if (
          state.user?.id === data.user.id &&
          (TODAY() !== day || state.lastBackupId !== data.backups[0]?.id ||
            state.recoveryMessage !== data.recovery?.recoveryMessage)
        ) {
          await load();
        }
      } catch {
        if (active) setOnline(false);
      }
    }, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [data]);
  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  const request = useRef(0);
  async function load() {
    const token = ++request.current;
    const st = await call("status");
    if (token !== request.current) return;
    const next = st.user ? await call("snapshot",{view:"workspace"}) : null;
    if (token !== request.current) return;
    setStatus(st);
    setOnline(true);
    if (st.user) setData(next);
    else {
      setData(null);
      setPage("Dashboard");
      setGlobalSearch("");
      setError("");
      setToast("");
    }
  }
  useEffect(() => {
    const refresh = () => load().catch((e) => setError(e.message));
    const unsubscribe = window.paintpro?.onStoreChange?.(refresh);
    const stop=(window.paintpro as any)?.onSessionExpired?.(()=>{
      ++request.current;
      setStatus({setup:false,user:null});
      setData(null);
      setError("");
      setToast("");
      setPage("Dashboard");
      setGlobalSearch("");
      refresh();
    });
    refresh();
    return ()=>{unsubscribe?.();stop?.();};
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
        if (!["print","estimate","export","testPrint","openCashier"].includes(action)) await load();
        if (result?.recoveryMessage || message) setToast(result?.recoveryMessage || message);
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
        const search = document.querySelector<HTMLInputElement>(".pos-search input, .catalog-filters input");
        if (search) {
          e.preventDefault();
          search.focus();
        }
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
        "Udhaar & Loans": "sale",
        Categories: "catalog",
        Reports: "reports",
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
          "Udhaar & Loans": "sale",
          Categories: "catalog",
          Reports: "reports",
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
  const dashboard = page === "Dashboard";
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
      <div className={page === "Inventory" ? "app-shell inventory-shell" : "app-shell"}>
        <aside className="sidebar">
          <div
            className="store-mark"
            role="img"
            aria-label="Adnan Paint Store"
          />
          <nav>
            {nav
              .filter(([name]) =>
                cashier ? name === "Point of Sale" : permitted(name),
              )
              .map(([name, Icon]) => (
                <button
                  key={name}
                  aria-current={page === name ? "page" : undefined}
                  aria-label={cashier ? "POS" : name}
                  className={page === name ? "active" : ""}
                  onClick={() => {
                    setPage(name);
                    setGlobalSearch("");
                  }}
                >
                  <Icon size={18} />
                  <span>{cashier ? "POS" : name}</span>
                </button>
              ))}
          </nav>
          <button
            className="profile"
            title="Sign out"
            aria-label="Sign out"
            disabled={busy}
            onClick={() => run("logout", {}, "").catch(() => {})}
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
        <div
          className={
            page === "Point of Sale" ? "main-shell pos-shell" : "main-shell"
          }
        >
          <header className="topbar">
            <StoreTime />
            {page !== "Point of Sale" && (
              <div className="topbar-store">
                <Store size={22} />
                <span>{data!.settings.shopName}</span>
              </div>
            )}
          </header>
          <main>
            {page === "Point of Sale" ? (
              <div className="pos-banner">
                <ShoppingCart aria-hidden="true" />
                <h1>Point of Sale</h1>
                <p>Sell Smart • Grow More</p>
              </div>
            ) : (
              !dashboard &&
              page !== "Sales History" &&
              page !== "Products" &&
              page !== "Categories" &&
              page !== "Customers" &&
              page !== "Reports" &&
              page !== "Settings" &&
              ![
                "Udhaar & Loans",
                "Stock Adjustments",
                "Inventory",
                "Purchases",
                "Suppliers",
              ].includes(page) && (
                <div className="page-heading">
                  <h1>{page}</h1>
                </div>
              )
            )}
            <Page key={page} />
          </main>
        </div>
        <footer className="store-footer">
          <span title="Local store database">
            <span
              className="status-dot"
              style={{ background: online ? undefined : "var(--wine)" }}
            />{" "}
            {online ? "System Online" : "System Offline"} <i />{" "}
            {data?.recovery?.recoveryWarning ? (
              <strong role="alert" className="negative" title={data.recovery.recoveryMessage}>
                Backup needs attention · Check Settings
              </strong>
            ) : cashier ? (
              "Point of Sale"
            ) : (
              <>
                Last Backup:{" "}
                {data!.backups?.[0]
                  ? (date(data!.backups[0].createdAt) === TODAY()
                      ? "Today"
                      : date(data!.backups[0].createdAt)) +
                    " at " +
                    time(data!.backups[0].createdAt)
                  : "No backup yet"}
              </>
            )}
          </span>
          <em>
            Powered by <b>Devzone System</b>
          </em>
        </footer>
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
      return <HistoryScope kind="salesPage"><Transactions kind="sale" /></HistoryScope>;
    case "Purchases":
      return <HistoryScope kind="purchase"><Transactions kind="purchase" /></HistoryScope>;
    case "Products":
      return <Catalog />;
    case "Udhaar & Loans":
      return <UdhaarAndLoans />;
    case "Categories":
      return <Categories />;
    case "Inventory":
      return <Inventory />;
    case "Stock Adjustments":
      return <HistoryScope kind="adjustments"><Inventory adjustments /></HistoryScope>;
    case "Customers":
      return <Master entity="customer" />;
    case "Suppliers":
      return <Master entity="supplier" />;
    case "Reports":
      return <Reports />;
    case "Settings":
      return <Preferences />;
    default:
      return null;
  }
}
function dailyChange(
  current: number,
  previous: number,
  fmt: (value: number) => string,
) {
  if (previous === 0 && current !== 0)
    return (current > 0 ? "+" : "") + fmt(current) + " today";
  const change = previous
    ? ((current - previous) / Math.abs(previous)) * 100
    : 0;
  return (
    change.toLocaleString("en", {
      maximumFractionDigits: 1,
      signDisplay: "exceptZero",
    }) + "% vs yesterday"
  );
}
function useInventoryValue() {
  const { data, can } = useApp();
  const visible = can("profit");
  return React.useMemo(
    () => visible ? totalStockValue(data.variants) : null,
    [visible, data.variants],
  );
}
function DashboardMetric({
  change,
  label,
  value,
  icon: Icon,
  onClick,
}: {
  label: string;
  value: string;
  change: string;
  icon: typeof ShoppingCart;
  onClick?: () => void;
}) {
  const Card = onClick ? "button" : "div";
  return (
    <Card className="dashboard-metric card" onClick={onClick}>
      <span>
        <Icon size={28} />
      </span>
      <div>
        {label}
        <strong className={value.length > 12 ? "long-value" : ""}>
          {value}
        </strong>
        <small>{change}{onClick && <ChevronRight size={13} aria-hidden="true" />}</small>
      </div>
    </Card>
  );
}
function usePrivacy() {
  const [access,setAccess]=useState<{token:string;expires:number}|null>(null);
  const revision=useRef(0);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const lock=React.useCallback(()=>{
    revision.current++;
    setAccess(null);
    setPending(false);
    setError("");
    void call("lockPrivacy").catch(()=>{});
  },[]);
  useEffect(()=>{
    window.addEventListener("blur",lock);
    return ()=>{
      window.removeEventListener("blur",lock);
      revision.current++;
      void call("lockPrivacy").catch(()=>{});
    };
  },[lock]);
  useEffect(()=>{
    if(!access)return;
    const timer=window.setTimeout(lock,Math.max(0,access.expires-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[access,lock]);
  async function unlock(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    const attempt=++revision.current;
    const field=e.currentTarget.elements.namedItem("privacy") as HTMLInputElement;
    setError("");setPending(true);
    const request=call("unlockPrivacy",{password:field.value});
    field.value="";
    try {
      const granted=await request;
      if(attempt===revision.current)setAccess(granted);
    } catch(e:any){
      if(attempt===revision.current)setError(e.message);
    } finally {
      if(attempt===revision.current)setPending(false);
    }
  }
  const prompt=<form className="privacy-prompt" onSubmit={unlock}>
    <div><LockKeyhole/><b>Administrator access</b></div>
    <Field label="Admin password"><input name="privacy" type="password" autoComplete="off" required maxLength={128}/></Field>
    {error && <p className="error" role="alert">{error}</p>}
    <Button kind="primary" disabled={pending}><LockKeyhole size={17}/>Unlock</Button>
  </form>;
  return {token:access?.token,lock,prompt};
}

function PrivacyAccount({onClose}:{onClose:()=>void}){
  const {token,prompt}=usePrivacy();
  return <Modal title="Privacy Account" onClose={onClose} wide={!!token}>
    {token ? <PrivateFigures token={token} onClose={onClose}/> : prompt}
  </Modal>
}

function PrivateFigures({token,onClose}:{token:string;onClose:()=>void}){
  const {data,fmt}=useApp();
  const [period,setPeriod]=useState<PrivacyPeriod>("Daily");
  const [anchor,setAnchor]=useState(TODAY());
  const [result,setResult]=useState<Row|null>(null);
  const [error,setError]=useState("");
  const {from,to}=privacyRange(period,anchor||TODAY());
  useEffect(()=>{
    let active=true;
    setError("");setResult(null);
    if(anchor)call("report",{name:"Net profit",from,to,privacyToken:token})
      .then(r=>{if(active)setResult(r)})
      .catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[from,to,token,data,anchor]);
  const t=result?.from===from && result?.to===to ? result?.totals : null;
  return <div className="privacy-summary">
    <div className="privacy-tools">
      <div>{privacyPeriods.map(p=><button key={p} aria-pressed={period===p} onClick={()=>setPeriod(p)}>{p}</button>)}</div>
      <input type="date" aria-label="Date in period" min="1000-01-01" max="9999-12-31" value={anchor} onChange={e=>setAnchor(e.target.value)}/>
      <Button onClick={()=>setAnchor(TODAY())}>Today</Button>
    </div>
    {!anchor?<p>Choose a date.</p>:error?<p role="alert">{error}</p>:!t?<p>Loading figures…</p>:<>
      <p className="privacy-range">{from===to ? from : from+" – "+to}</p>
      <div className="privacy-cards">
        <div><ShoppingCart/>Total sales<strong>{fmt(t.sales)}</strong></div>
        <div><ChartNoAxesCombined/>Gross profit<strong>{fmt(t.grossProfit)}</strong></div>
        <div><Wallet/>Net profit<strong>{fmt(t.netProfit)}</strong></div>
      </div>
      <dl>{[["Sales returns",t.returns],["Net sales",t.revenue],["Cost of goods sold",t.cogs],["Operating expenses",t.expenses],["Damaged stock loss",t.damage]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{fmt(value)}</dd></div>)}</dl>
    </>}
    <footer>Locks after 2 minutes or when you leave this window.<Button kind="primary" onClick={onClose}><LockKeyhole size={16}/>Lock now</Button></footer>
  </div>
}
function Dashboard() {
  const [privacy,setPrivacy]=useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const { data: d, fmt, setPage, can } = useApp();
  const inventoryValue = useInventoryValue();
  const [period, setPeriod] = useState(7);
  const today = TODAY();
  const activity = d.activity ?? d;
  const {daily,monthCount,monthNet,todayCount} = React.useMemo(
    () => dashboardTotals(activity.sales, activity.returns, today), [activity,today],
  );
  const purchases = activity.purchases.filter(
      (s: Row) => date(s.receivedAt) === today && s.status === "RECEIVED",
    );
  const revenue = daily.get(today) ?? 0;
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
      total: daily.get(key) ?? 0,
    };
  });
  const yesterday = trend[period - 2];
  const previousPurchases = sum(
    activity.purchases.filter(
      (p: Row) =>
        p.status === "RECEIVED" && date(p.receivedAt) === yesterday.date,
    ),
    "total",
  );
  const [highlight, setHighlight] = useState<number | null>(null);
  const selected = highlight ?? period - 1;
  const max = trend.every((day) => day.total === 0)
    ? 10000
    : Math.max(0, ...trend.map((i) => i.total));
  const min = Math.min(0, ...trend.map((i) => i.total));
  const x = (i: number) => (i * 720) / (period - 1);
  const y = (amount: number) => 150 - ((amount - min) * 150) / (max - min);
  const points = trend.map((v, i) => x(i) + "," + y(v.total)).join(" ");
  const ticks = Array.from({ length: 7 }, (_, i) =>
    Math.round((i * (period - 1)) / 6),
  );
  const axis = new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 2,
  });
  return (
    <>
      <div className="dashboard-stage">
        <div className="dashboard-greeting">
          <h1>Welcome Back, {d.user.name.trim().split(/\s+/)[0]}!</h1>
          <p>Manage your store with ease and grow your business.</p>
        </div>
        <div className="dashboard-metrics">
          <DashboardMetric
            label="Today’s Sales"
            change={dailyChange(revenue, yesterday.total, fmt)}
            value={fmt(revenue)}
            icon={ShoppingCart}
          />
          {can("purchase") && (
            <DashboardMetric
              label="Today’s Purchases"
              change={dailyChange(
                sum(purchases, "total"),
                previousPurchases,
                fmt,
              )}
              value={fmt(sum(purchases, "total"))}
              icon={ShoppingBag}
            />
          )}
          {inventoryValue !== null && (
            <DashboardMetric
              label="Inventory Value"
              value={fmt(inventoryValue)}
              change="At cost"
              icon={Wallet}
              onClick={can("inventory") ? () => setPage("Inventory") : undefined}
            />
          )}
          {d.user.role==="Admin" && <button className="dashboard-metric card privacy-card" onClick={()=>setPrivacy(true)} aria-label="Privacy Account">
            <span><LockKeyhole size={27}/></span>
            <div>Privacy Account<strong>Locked</strong><small>Unlock <ChevronRight size={13}/></small></div>
          </button>}
        </div>
        <div className="dashboard-grid">
          <Section
            className="overview"
            title={
              <>
                <ChartNoAxesColumn /> Sales Overview
              </>
            }
            action={
              <div className="period-control">
                <CalendarDays size={18} />
                <select
                  aria-label="Sales period"
                  className="compact"
                  value={period}
                  onChange={(e) => {
                    setHighlight(null);
                    setPeriod(Number(e.target.value));
                  }}
                >
                  <option value={7}>Last 7 Days</option>
                  <option value={30}>Last 30 Days</option>
                </select>
              </div>
            }
          >
            <div className="sales-chart">
              <div className="chart-scale">
                {[4, 3, 2, 1, 0].map((step) => (
                  <span key={step}>
                    {axis.format((min + ((max - min) * step) / 4) / 100)}
                  </span>
                ))}
              </div>
              <div
                className="chart-plot"
                onPointerLeave={() => setHighlight(null)}
                onPointerMove={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  setHighlight(
                    Math.min(
                      period - 1,
                      Math.max(
                        0,
                        Math.round(
                          ((e.clientX - box.left) / box.width) * (period - 1),
                        ),
                      ),
                    ),
                  );
                }}
              >
                <svg
                  viewBox="0 0 720 150"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={trend
                    .map((i) => i.label + " " + fmt(i.total))
                    .join(", ")}
                >
                  <defs>
                    <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                      <stop stopColor="#ad163a" stopOpacity=".26" />
                      <stop offset="1" stopColor="#ad163a" stopOpacity=".015" />
                    </linearGradient>
                  </defs>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <line
                      key={i}
                      x1="0"
                      x2="720"
                      y1={37.5 * i}
                      y2={37.5 * i}
                      stroke="#e5e9f2"
                    />
                  ))}
                  {ticks.map((i) => (
                    <line
                      key={i}
                      x1={x(i)}
                      x2={x(i)}
                      y1="0"
                      y2="150"
                      stroke="#edf0f6"
                    />
                  ))}
                  <polygon
                    points={`0,150 ${points} 720,150`}
                    fill="url(#area)"
                  />
                  <polyline
                    points={points}
                    fill="none"
                    stroke="#a20e32"
                    strokeWidth="2.5"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {trend.map((v, i) => (
                  <span
                    key={v.date}
                    className={
                      selected === i ? "chart-point highlighted" : "chart-point"
                    }
                    title={v.label + " · " + fmt(v.total)}
                    style={{
                      left: x(i) / 7.2 + "%",
                      top: y(v.total) / 1.5 + "%",
                      width: period === 7 ? 10 : 6,
                    }}
                  />
                ))}
                <span
                  className="chart-bubble"
                  style={{
                    left: x(selected) / 7.2 + "%",
                    top: y(trend[selected].total) / 1.5 + "%",
                    transform:
                      "translate(" +
                      (-100 * selected) / (period - 1) +
                      "%," +
                      (y(trend[selected].total) < 44
                        ? "14px"
                        : "calc(-100% - 14px)") +
                      ")",
                  }}
                >
                  {fmt(trend[selected].total)}
                </span>
                {ticks.map((i) => (
                  <span
                    key={i}
                    className="chart-date"
                    style={{ left: x(i) / 7.2 + "%" }}
                  >
                    {trend[i].label}
                  </span>
                ))}
              </div>
            </div>
          </Section>
          <Section
            className="quick-actions"
            title={
              <>
                <Zap fill="currentColor" /> Quick Actions
              </>
            }
          >
            <button onClick={() => setPage("Point of Sale")}>
              <ShoppingCart /> New Sale <ChevronRight size={18} />
            </button>
            {can("catalog") && (
              <button onClick={() => setAddingProduct(true)}>
                <Package /> Add Product <ChevronRight size={18} />
              </button>
            )}
            {can("reports") && (
              <button onClick={() => setPage("Reports")}>
                <ChartNoAxesColumn /> View Reports <ChevronRight size={18} />
              </button>
            )}
            {can("backup") && (
              <button onClick={() => setPage("Settings")}>
                <Settings /> Settings <ChevronRight size={18} />
              </button>
            )}
          </Section>
        </div>
      </div>
      {privacy && <PrivacyAccount onClose={()=>setPrivacy(false)}/>}
      {addingProduct && (
        <MasterEditor
          entity="product"
          record={{}}
          onClose={() => setAddingProduct(false)}
        />
      )}
      <div className="dashboard-details">
        <div className="dashboard-financials">
          <Stat
            label="Net sales"
            value={fmt(sum(trend, "total"))}
            caption={period + " days"}
            icon={ShoppingCart}
          />
          <Stat
            label="Today’s invoices"
            value={todayCount}
            caption={
              can("purchase")
                ? purchases.length + " received purchases"
                : "Completed sales"
            }
            icon={Receipt}
          />

          <Stat
            label="Products in catalog"
            value={d.products.length}
            caption={`${d.variants.length} packaging variants`}
            icon={Boxes}
          />
        </div>
        <Section title="At a glance">
          <div className="glance">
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
                This month<small>{monthCount} sales invoices</small>
              </span>
              <strong>
                {fmt(monthNet)}
              </strong>
            </div>
          </div>
        </Section>
      </div>
      <div className="dashboard-bottom">
        <Section
          title="Recent sales"
          action={
            <Button kind="text" onClick={() => setPage("Sales History")}>
              View all <ArrowRight size={15} />
            </Button>
          }
        >
          <Table
            rows={d.sales.filter((s: Row) => !s.deletedAt).slice(0, 5)}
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
                render: (s: Row) => fmt(s.total - sum(s.returns, "total")),
              },
              {
                key: "outstanding",
                label: "STATUS",
                render: (s: Row) => (
                  <Badge tone={s.outstanding ? "amber" : ""}>
                    {s.returns.length
                      ? canReturn(s)
                        ? "Partial return"
                        : "Returned"
                      : s.outstanding
                        ? "Outstanding"
                        : "Paid"}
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
                  <b><ShadeDot product={v.product}/>{productName(v.product)}</b>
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
  icon?: typeof Store;
  fallbackImage?: string;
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
    case "category":
      return [
        ...common,
        { key: "description", label: "Description", type: "textarea" },
        { key: "image", label: "Category image", type: "image" },
      ];
    case "unit":
      return [
        ...common,
        { key: "symbol", label: "Symbol", required: true },
        {
          key: "dimension",
          label: "Measurement dimension",
          type: "select",
          options: ["volume", "mass", "count", "length"],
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
                type: "customerType",
              },
            ]
          : [
              {
                key: "brandName",
                label: "Brand",
                hint: "Default brand for this supplier’s new products.",
              },
            ]),
        { key: "phone", label: "Phone" },
        { key: "address", label: "Address", type: "textarea" },
        {
          key: "openingBalance",
          label: "Opening outstanding balance",
          type: "number",
          hint: "Enter once when creating this record.",
        },
      ];
    case "product":
      return [
        {
          key: "categoryId",
          label: "Category",
          type: "select",
          options: [
            { value: "", label: "Uncategorized" },
            ...options(d.categories),
          ],
        },
        ...common,
        { key: "brandName", label: "Brand" },
        ...["colour","shadeCode","swatch"].map(key=>({key,label:key,type:"shade"})),
        { key: "description", label: "Description", type: "textarea" },
        { key: "active", label: "Active product", type: "checkbox" },
      ];
    case "variant":
      return [
        {
          key: "productId",
          label: "Product",
          type: "select",
          options: d.products.map((p:Row)=>({value:p.id,label:[productName(p),p.brand?.name].filter(Boolean).join(" · ")})),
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
        { key: "cost", label: "Purchase cost", type: "number" },
        { key: "retail", label: "Retail price", type: "number", hint: "Selling price for Normal sales." },
        { key: "wholesale", label: "Wholesale price", type: "number", hint: "Lower unit price for Shop sales." },
        { key: "minimum", label: "Minimum stock", type: "number" },
        {
          key: "openingStock",
          label: "Opening stock",
          type: "number",
          hint: "Applied on creation only.",
        },
        { key: "active", label: "Active packaging", type: "checkbox" },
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
            label: `${productName(v.product)} · ${v.packageSize}`,
          })),
          required: true,
        },
        { key: "price", label: "Customer price per unit", type: "number" },
      ];
    default:
      return common;
  }
}
function hidesShadeFields(categories: Row[], id: string | number) {
  const name = normal(categories.find(c => c.id === Number(id))?.name);
  return pricedByPiece(name) || [
    "brushes", "patta regmal", "chuna", "neel", "gilo",
    "interior wall putty", "exterior wall putty", "sealer", "wall sealer",
    "undercoat primer", "red ox", "red ox primer", "red oxide primer",
    "paint remover", "varnish", "aluminium paint", "aluminium", "chonnatube",
    "lacquer", "polyurethane varnish", "polythene", "sunrise flexi coat paint",
    "thinners", "distemper",
  ].includes(name);
}
// Only new unmeasured labels need clarification. Never guess a stock conversion.
function usePackMeasure() {
  const { data } = useApp();
  const [pending, setPending] = useState<{size:string; unit:string; resolve:(value:number|null)=>void} | null>(null);
  function ask(size:string, unitId:number|string) {
    const unit = data.units.find((u:Row)=>u.id===Number(unitId))?.symbol || "base units";
    if (normal(size) === "balti" && normal(unit) === "balti") return Promise.resolve(1);
    return new Promise<number|null>(resolve=>setPending({size,unit,resolve}));
  }
  function finish(value:number|null) {
    pending?.resolve(value);
    setPending(null);
  }
  const dialog = pending && createPortal(
    <Modal title="New pack measurement" description="Enter the amount printed on this pack for stock conversions." onClose={()=>finish(null)}>
      <form onSubmit={e=>{
        e.preventDefault();
        e.stopPropagation();
        finish(Number(new FormData(e.currentTarget).get("amount")));
      }}>
        <Field label={pending.size+" ("+pending.unit+")"}>
          <input name="amount" type="number" step="0.001" min="0.001" required />
        </Field>
        <div className="form-actions">
          <Button type="button" onClick={()=>finish(null)}>Cancel</Button>
          <Button type="submit">Continue</Button>
        </div>
      </form>
    </Modal>, document.body);
  return { ask, dialog };
}
function DynamicForm({
  definitions,
  catalog,
  initial = {},
  onSubmit,
  onClose,
  submitLabel = "Save changes",
  children,
}: any) {
  const { busy, data } = useApp();
  const [values, setValues] = useState<Row>(() =>
    Object.fromEntries(
      definitions.map((f: FieldDef) => [
        f.key,
        initial[f.key] ??
          (f.type === "checkbox"
            ? true
            : f.type === "number"
              ? 0
              : f.type === "select"
                ? (f.options?.[0]?.value ?? f.options?.[0] ?? "")
                : ""),
      ]),
    ),
  );
  const measure = usePackMeasure();
  const productFor = (id: number) =>
    catalog?.products.find((p: Row) => p.id === +id);
  const categoryName = productFor(values.productId)?.category?.name;
  const sizes = fixedSizes(categoryName);
  const suggested = sizes.length ? [] : categorySizes(categoryName);
  const suggestionId = React.useId();
  const legacy =
    initial.id &&
    +initial.productId === +values.productId &&
    !sizes.includes(initial.packageSize);
  const hideShade = values.categoryId && hidesShadeFields(data.categories, values.categoryId);
  const visibleFields: FieldDef[] = definitions.filter((f: FieldDef) => !hideShade || f.type !== "shade").map((field: FieldDef) => {
    if (!sizes.length) return field;
    if (field.key === "packageSize")
      return {
        ...field,
        type: "select",
        options: [
          { value: "", label: "Select size" },
          ...sizes,
          ...(legacy ? [initial.packageSize] : []),
        ],
      };
    return field;
  });
  function choose(field: string, value: string) {
    const next = { ...values, [field]: value };
    if (field === "categoryId" && hidesShadeFields(data.categories, value)) {
      Object.assign(next, { colour: "", shadeCode: "", swatch: "" });
    }
    if (catalog && field === "productId") {
      next.packageSize = "";
      next.unitId = catalog.units[0]?.id;
    }
    if (field === "packageSize" && !initial.stock?.quantity && (sizes.length || suggested.length)) {
      const {symbol} = packDefaults(value, categoryName);
      next.unitId =
        catalog.units.find((u: Row) => u.symbol === symbol)?.id ??
        values.unitId;
      if (legacy && value === initial.packageSize) {
        next.unitId = initial.unitId;
      }
    }
    setValues(next);
  }
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          if (catalog && "packageSize" in values) {
            const unchanged = initial.id && +initial.productId === +values.productId &&
              normal(initial.packageSize) === normal(values.packageSize);
            const capacity = unchanged || initial.stock?.quantity
              ? initial.capacity : packDefaults(values.packageSize, categoryName).capacity;
            const amount = capacity || await measure.ask(values.packageSize, values.unitId);
            if (amount === null) return;
            await onSubmit({ ...values, capacity: amount });
          } else {
            await onSubmit(values);
          }
        } catch (e: any) {
          setError(e.message);
        }
      }}
    >
      <div className="form-grid">
        {!!suggested.length && <datalist id={suggestionId}>{suggested.map(size=><option key={size} value={size}/>)}</datalist>}
        {measure.dialog}
        {visibleFields.map((f: FieldDef) => f.type==="shade" ? (f.key==="colour" ? <ShadeFields key="shade" value={values} change={patch=>setValues({...values,...patch})}/> : null) : (
          <Field key={f.key} label={f.icon ? <><f.icon aria-hidden="true" />{f.label}</> : f.label} hint={f.hint}>
            {f.type === "customerType" ? (
              <input readOnly value="Normal customer" />
            ) : f.key==="packageSize" && suggested.length ? (
              <input required list={suggestionId} value={values.packageSize}
                placeholder="Select or type a size" onChange={e=>choose("packageSize",e.target.value)}/>
            ) : f.type === "select" ? (
              <select
                required={f.required}
                value={values[f.key]}
                disabled={!!catalog && ((!!initial.id && (f.key === "productId" || (f.key === "unitId" && !!initial.stock?.quantity))) || (f.key === "unitId" && ((pricedByKg(categoryName) && values.packageSize==="1 kg") || (normal(categoryName)==="patta regmal" && values.packageSize==="1 ft") || pricedByPiece(categoryName, values.packageSize))))}
                onChange={(e) => choose(f.key, e.target.value)}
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
                {(values[f.key] || f.fallbackImage) && <img alt={f.label + " preview"} src={values[f.key] || f.fallbackImage} />}
                <input
                  type="file"
                  aria-label={f.label}
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 2000000) {
                      setError("Select an image under 2 MB");
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      setError("");
                      setValues((previous: Row) => ({
                        ...previous,
                        [f.key]: reader.result,
                      }));
                    };
                    reader.readAsDataURL(file);
                  }}
                />
                {(!f.fallbackImage || values[f.key]) && <button
                  type="button"
                  className="link"
                  onClick={() => setValues({ ...values, [f.key]: "" })}
                >
                  Clear image
                </button>}
              </div>
            ) : (
              <input
                type={f.type || "text"}
                autoComplete={f.type==="password"?(f.key==="adminPassword"?"current-password":"new-password"):undefined}
                value={f.type === "checkbox" ? undefined : values[f.key]}
                readOnly={!!catalog && !!initial.stock?.quantity && f.key === "cost"}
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
function MasterEditor({
  entity,
  record,
  onClose,
  onSaved,
  purchasing = false,
}: any) {
  const { data, run } = useApp();
  const prepared = { ...record };
  // Preserve legacy classifications on edit and use standard pricing for new customers.
  if (entity === "customer") prepared.type = record?.type || "Retail";
  if (entity === "product" || entity === "supplier")
    prepared.brandName = record?.brand?.name || record?.brandName || "";
  for (const key of ["openingBalance", "price"])
    if (prepared[key] !== undefined) prepared[key] /= 100;
  if (entity === "variant") {
    for (const key of ["cost", "retail", "wholesale"])
      if (prepared[key] !== undefined) prepared[key] /= 100;
    prepared.capacity = (record?.capacity ?? 1000) / 1000;
    prepared.minimum = (record?.minimum ?? 0) / 1000;
    prepared.openingStock = 0;
  }
  return (
    <Modal
      title={`${record?.id ? "Edit" : "New"} ${entity === "variant" ? "packaging variant" : entity === "customerPrice" ? "customer price" : entity}`}
      onClose={onClose}
    >
      <DynamicForm
        definitions={fields(entity, data).filter(
          (f) => (!purchasing && !record?.id) || f.key !== "openingStock",
        )}
        catalog={entity === "variant" ? data : undefined}
        initial={prepared}
        onClose={onClose}
        onSubmit={async (values: Row) => {
          if (entity === "product") {
            values.categoryId = values.categoryId ? +values.categoryId : null;
          }
          const saved = await run("saveMaster", {
            entity,
            values: { ...values, ...(record?.id ? { id: record.id } : {}) },
          });
          if (onSaved) onSaved(saved.id, values);
          else onClose();
        }}
      />
    </Modal>
  );
}
// Row-major order of the four-column paint-categories.png sheet.
const categoryPictures = [
  "interior emulsion",
  "exterior paint",
  "distemper",
  "enamel paint",
  "primers & sealers",
  "wall putty & fillers",
  "wood stains & varnishes",
  "waterproofing",
  "spray paint",
  "tints & colorants",
  "thinners & solvents",
  "brushes, rollers & tools",
];
function CategoryPicture({ category }: { category: Row }) {
  if (category.image)
    return <img className="category-picture" src={category.image} alt="" />;
  const name = category.name.trim().toLowerCase();
  const pictures: Record<string, string> = {
    paint: "exterior paint",
    oil: "enamel paint",
    "oil paint": "enamel paint",
    sheet: "interior emulsion",
    wethersheet: "interior emulsion",
    "paint oil": "enamel paint",
    "metallic finish": "enamel paint",
    "matt finish": "interior emulsion",
    "aluminium paint": "enamel paint",
    "aqua stainmree": "wood stains & varnishes",
    "sunrise flexi coat paint": "exterior paint",
    "polyurethane varnish": "wood stains & varnishes",
    lacquer: "wood stains & varnishes",
    brushes: "brushes, rollers & tools",
    roller: "brushes, rollers & tools",
    "roll buff": "brushes, rollers & tools",
    "stick roller": "brushes, rollers & tools",
    neel: "tints & colorants",
    chuna: "wall putty & fillers",
    turpentine: "thinners & solvents",
    thinners: "thinners & solvents",
    "paint spray": "spray paint",
    "wall putty": "wall putty & fillers",
    "interior wall putty": "wall putty & fillers",
    "exterior wall putty": "wall putty & fillers",
    sunyre: "tints & colorants",
    sealer: "primers & sealers",
    "wall sealer": "primers & sealers",
    "waterproof regmal": "brushes, rollers & tools",
    "patta regmal": "brushes, rollers & tools",
    regmal: "brushes, rollers & tools",
    chonnatube: "wall putty & fillers",
    primer: "primers & sealers",
    "interior primer": "primers & sealers",
    "undercoat primer": "primers & sealers",
    "exterior primer": "primers & sealers",
    "red ox": "tints & colorants",
    "red oxide primer": "primers & sealers",
    "paint remover": "thinners & solvents",
    "synthetic varnish": "wood stains & varnishes",
    varnish: "wood stains & varnishes",
  };
  const index = categoryPictures.indexOf(pictures[name] ?? name);
  if (index < 0)
    return (
      <span className="category-picture" aria-hidden="true">
        <PaintBucket size={20} />
      </span>
    );
  const column = index % 4;
  const row = Math.floor(index / 4);
  return (
    <span
      aria-hidden="true"
      className="category-picture category-sheet"
      style={{ backgroundPosition: (column * 100) / 3 + "% " + row * 50 + "%" }}
    />
  );
}
const categoryAliases: Record<string, string> = {
  "paint oil": "oil paint",
  turpentine: "tarpin tarpeen tarpin oil",
  gilo: "glue",
  sunyre: "sunehri sunheri sunyari",
  "paint spray": "spray paint",
  "interior primer": "primer interior",
  "exterior primer": "primer exterior",
  "red ox": "redox red oxide primer red ox primer",
  "polyurethane varnish": "polythene",
  "red oxide primer": "redox primer",
};
function CatalogDelete({ entity, record }: { entity: "product" | "category"; record: Row }) {
  const { data, run, busy } = useApp();
  const [open, setOpen] = useState(false);
  if (data.user.role !== "Admin") return null;
  const label = entity === "product" ? productName(record) : record.name;
  const close = () => setOpen(false);
  async function confirm() {
    close();
    try {
      await run("deleteCatalogItem", { entity, id: record.id, name: record.name },
        entity === "product" ? "Product deleted" : "Category deleted");
    } catch {
      // run displays the reason when a linked item cannot be removed.
    }
  }
  return (
    <>
      <button type="button" className="catalog-delete" aria-label={"Delete " + entity + " " + label}
        onClick={() => setOpen(true)}>
        <Trash2 size={14} /> Delete
      </button>
      {open && createPortal(
        <Modal title={"Delete " + entity + "?"} onClose={close}>
          <p><strong>{label}</strong></p>
          <p>{entity === "product"
            ? "This permanently deletes the product and its packaging. Products with stock or linked records are protected."
            : "This permanently deletes the category. Only empty categories can be deleted."}</p>
          <div className="form-actions">
            <Button onClick={close}>Cancel</Button>
            <Button kind="danger" disabled={busy} onClick={confirm}>Delete {entity}</Button>
          </div>
        </Modal>, document.body
      )}
    </>
  );
}

function Categories() {
  const { data: d, can } = useApp();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState<Row | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const groups = new Map<number, Row[]>();
  const stock = new Map<number, number>();
  for (const v of d.variants)
    stock.set(
      v.productId,
      (stock.get(v.productId) ?? 0) + (v.stock?.quantity ?? 0),
    );
  for (const p of d.products) {
    if (!p.categoryId) continue;
    const group = groups.get(p.categoryId) ?? [];
    group.push(p);
    groups.set(p.categoryId, group);
  }
  const countStock = (products: Row[]) =>
    products.reduce((n, p) => n + (stock.get(p.id) ?? 0), 0);
  const query = search.trim().toLowerCase();
  const rows: Row[] = d.categories.filter((c: Row) => {
    const products = groups.get(c.id) ?? [];
    if (
      (filter === "empty" && products.length) ||
      (filter === "used" && !products.length)
    )
      return false;
    return (
      !query ||
      [
        c.name,
        c.description,
        categoryAliases[c.name.trim().toLowerCase()],
        ...categorySizes(c.name),
        ...products.map((p) => productName(p)),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  });
  const products = rows.flatMap((c) => groups.get(c.id) ?? []);
  const current = d.categories.find((c: Row) => c.id === selected);
  const addProduct = (c: Row) => {
    setSelected(null);
    setEdit({ entity: "product", record: { categoryId: c.id } });
  };
  const editCategory = (record: Row) => setEdit({ entity: "category", record });
  return (
    <div className="category-page">
      <header className="history-banner">
        <h1>Categories</h1>
        {can("catalog") && (
          <Button kind="primary" onClick={() => editCategory({})}>
            <Plus size={18} />
            Add category
          </Button>
        )}
      </header>
      <StoreMetrics
        cards={[
          {
            label: "Categories",
            value: rows.length.toLocaleString(),
            icon: Layers,
          },
          {
            label: "Products",
            value: products.length.toLocaleString(),
            icon: PaintBucket,
          },
          {
            label: "Stock on hand",
            value: qty(countStock(products)),
            icon: Boxes,
          },
          {
            label: "Empty categories",
            value: rows
              .filter((c) => !groups.has(c.id))
              .length.toLocaleString(),
            icon: Package,
          },
        ]}
      />
      <section className="category-directory">
        <div className="history-tools">
          <h2>
            <LayoutGrid /> Product categories
          </h2>
          <div className="history-controls">
            <SearchBox
              value={search}
              onChange={setSearch}
              aria-label="Search categories"
              placeholder="Search categories or products…"
            />
            <select
              aria-label="Category contents"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">All categories</option>
              <option value="used">With products</option>
              <option value="empty">Empty categories</option>
            </select>
            {(filter || search) && (
              <button
                className="link"
                onClick={() => {
                  setSearch("");
                  setFilter("");
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>
        <div className="category-grid">
          {rows.map((c) => {
            const group = groups.get(c.id) ?? [];
            return (
              <article className="card category-tile" key={c.id}>
                <button
                  className="category-open"
                  onClick={() => setSelected(c.id)}
                  aria-label={"View " + c.name}
                >
                  <CategoryPicture category={c} />
                  <span>
                    <strong>{c.name}</strong>
                    <small>
                      {group.length}{" "}
                      {group.length === 1 ? "product" : "products"} ·{" "}
                      {qty(countStock(group))} in stock
                    </small>
                  </span>
                  <ChevronRight size={17} />
                </button>
                {categorySizes(c.name).length > 0 && (
                  <div className="category-sizes">
                    {categorySizes(c.name).map((size) => (
                      <span key={size}>{size}</span>
                    ))}
                  </div>
                )}
                {can("catalog") && (
                  <div className="category-actions">
                    <button onClick={() => addProduct(c)}>
                      <Plus size={15} /> Add product
                    </button>
                    <button onClick={() => editCategory(c)}>Edit</button>
                    <CatalogDelete entity="category" record={c} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
        {!rows.length && (
          <Empty
            icon={Layers}
            title={
              d.categories.length
                ? "No matching categories"
                : "No categories yet"
            }
            text={
              d.categories.length
                ? "Try another search or reset the filters."
                : "Add your first paint category."
            }
          />
        )}
      </section>
      {current && (
        <Modal
          title={current.name}
          description={[
            current.description,
            categorySizes(current.name).join(" · "),
          ]
            .filter(Boolean)
            .join(" — ")}
          onClose={() => setSelected(null)}
        >
          <Table
            rows={groups.get(current.id) ?? []}
            actions={
              can("catalog")
                ? (p: Row) => (
                    <Button
                      kind="small"
                      onClick={() => {
                        setSelected(null);
                        setEdit({
                          entity: "variant",
                          record: { productId: p.id },
                        });
                      }}
                    >
                      Add package
                    </Button>
                  )
                : undefined
            }
            columns={[
              { key: "name", label: "Product", render:(p:Row)=><><ShadeDot product={p}/>{productName(p)}</> },
              {
                key: "brand",
                label: "Brand",
                render: (p: Row) => p.brand?.name || "Unbranded",
              },
              {
                key: "stock",
                label: "Stock",
                render: (p: Row) => qty(stock.get(p.id) ?? 0),
              },
            ]}
            empty={{
              title: "No products yet",
              text: "Add a product to this category.",
            }}
          />
          {can("catalog") && (
            <div className="form-actions">
              <Button kind="primary" onClick={() => addProduct(current)}>
                <Plus size={16} /> Add product
              </Button>
            </div>
          )}
        </Modal>
      )}
      {edit && <MasterEditor {...edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Master({ entity }: any) {
  const { data: d, fmt, can } = useApp(),
    [search, setSearch] = useState(""),
    [edit, setEdit] = useState<Row | null>(null),
    [statement, setStatement] = useState<Row | null>(null);
  const supplier = entity === "supplier";
  const plural: Row = {
    customer: "customers",
    supplier: "suppliers",
  };
  const rows = d[plural[entity]].filter((r: Row) =>
    `${r.name} ${r.phone || ""}`.toLowerCase().includes(search.toLowerCase()),
  );
  const columns: any[] = [
    {
      key: "name",
      label: (
        <span>
          <CircleUserRound /> Name
        </span>
      ),
      render: (r: Row) => (
        <div className="cell-with-icon">
          <span className="mini-avatar">
            {r.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="cell-title">
            {r.name}
            {(r.phone || r.description) && (
              <small>
                {r.phone && <Phone />} {r.phone || r.description}
              </small>
            )}
          </div>
        </div>
      ),
    },
  ];
  if (["customer", "supplier"].includes(entity)) {
    columns.push(
      {
        key: "type",
        label: (
          <span>
            <Tag /> {supplier ? "Brand" : "Type"}
          </span>
        ),
        render: (r: Row) => (
          <Badge tone={supplier && r.balance > 0 ? "due" : ""}>
            {entity === "supplier" ? r.brand?.name || "Unassigned" : "Normal customer"}
          </Badge>
        ),
      },
      {
        key: "balance",
        label: (
          <span>
            <CircleDollarSign /> Outstanding
          </span>
        ),
        render: (r: Row) =>
          r.balance > 0 ? <strong>{fmt(r.balance)}</strong> : fmt(r.balance),
      },
    );
  }
  const allowed = can("parties");
  const addButton = allowed && (
    <Button kind="primary" onClick={() => setEdit({})}>
      <Plus size={17} /> Add {entity}
    </Button>
  );
  return (
    <>
      <div className={`party-directory ${entity}-directory`}>
        <header className="party-banner">
          <Users aria-hidden="true" />
          <div>
            <h1>{supplier ? "Suppliers" : "Customers"}</h1>
            <p>
              {supplier
                ? "Manage your suppliers easily"
                : "Manage your customers"}
            </p>
          </div>
        </header>
        <div className="page-toolbar">
          <SearchBox
            value={search}
            onChange={setSearch}
            aria-label={`Search ${plural[entity]}`}
            placeholder={supplier ? "Search suppliers…" : "Search customer…"}
          />
          <span className="toolbar-spacer" />
          {supplier && (
            <Badge>
              {rows.length} {rows.length === 1 ? "supplier" : "suppliers"}
            </Badge>
          )}
          {addButton}
        </div>
        <div className="card">
          <Table
            rows={rows}
            columns={columns}
            actionsLabel={
              <span>
                <Settings /> Actions
              </span>
            }
            actions={(r: Row) => (
              <>
                <Button kind="text" onClick={() => setStatement(r)}>
                  <FileText /> Statement
                </Button>
                {allowed && (
                  <Button kind="small" onClick={() => setEdit(r)}>
                    <Pencil /> Edit
                  </Button>
                )}
              </>
            )}
            empty={
              search
                ? {
                    title: `No matching ${plural[entity]}`,
                    text: "Try another name or phone number.",
                    icon: Search,
                    children: (
                      <Button kind="text" onClick={() => setSearch("")}>
                        Clear search
                      </Button>
                    ),
                  }
                : {
                    title: allowed
                      ? `Add your first ${entity}`
                      : `No ${plural[entity]} yet`,
                    text: allowed
                      ? `Create ${plural[entity]} to organize your business.`
                      : "",
                    ...(!supplier && { icon: Users, children: addButton }),
                  }
            }
          />
        </div>
      </div>
      {edit && (
        <MasterEditor
          entity={entity}
          record={edit}
          onClose={() => setEdit(null)}
        />
      )}
      {statement && createPortal(
        <Statement accountView
          kind={entity}
          party={statement}
          onClose={() => setStatement(null)}
        />,
        document.body,
      )}
    </>
  );
}
function InvoiceDetails({ detail, isSale, statement = false }: { detail: Row; isSale: boolean; statement?: boolean }) {
  const { fmt } = useApp();
  const returned = sum(detail.returns, "total");
  const refunds = sum(detail.returns, "refund");
  const paid = sum(detail.payments, "amount");
  const due = detail.outstanding;
  const pendingOrder = !isSale && detail.status === "ORDERED";
  const status = due < 0 ? "Credit" : due === 0 ? "Settled" : paid > refunds ? "Partially paid" : "Unpaid";
  return (
    <>
      {statement ? (
        <>
          <div className="invoice-overview">
            <div>{pendingOrder ? "Order total" : isSale ? "Invoice total" : "Purchase total"}<strong>{fmt(detail.total)}</strong></div>
            <div>{refunds ? "Paid after refunds" : "Paid"}<strong>{fmt(paid - refunds)}</strong></div>
            {pendingOrder ? <div className="invoice-due">Delivery<strong>Pending</strong></div> :
            <div className={due > 0 ? "invoice-due" : "invoice-settled"}>
              {due < 0 ? "Credit" : "Balance due"} <span>{status}</span>
              <strong>{fmt(Math.abs(due))}</strong>
            </div>}
          </div>
          {!!(detail.discount || detail.charges || returned || refunds) && (
            <div className="invoice-breakdown">
              <span>Subtotal <b>{fmt(detail.subtotal)}</b></span>
              {!!detail.discount && <span>Discount <b>−{fmt(detail.discount)}</b></span>}
              {!!detail.charges && <span>Charges <b>+{fmt(detail.charges)}</b></span>}
              {!!returned && <span>Returns <b>−{fmt(returned)}</b></span>}
              {!!returned && <span>Net total <b>{fmt(detail.total - returned)}</b></span>}
              {!!refunds && <span>Refunded <b>{fmt(refunds)}</b></span>}
            </div>
          )}
          <h3 className="subheading">Items ({detail.items.length})</h3>
        </>
      ) : (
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
      )}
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
            render: (r: Row) =>
              isSale ? (
                <ReturnStatus item={r} />
              ) : (
                qty(sum(r.returnItems, "quantity"))
              ),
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
          text: "Payments made at checkout appear here.",
          icon: Wallet,
        }}
      />
      {(!statement || detail.returns.length > 0) && <>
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
      </>}
    </>
  );
}
function usePrintAllRows(enabled: boolean) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    // Expand the existing ledger before Chromium captures its print layout.
    const expand = () => flushSync(() => setPrinting(true));
    const restore = () => setPrinting(false);
    window.addEventListener("beforeprint", expand);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", expand);
      window.removeEventListener("afterprint", restore);
    };
  }, [enabled]);
  return printing;
}
function Statement(props: any) {
  return <HistoryScope kind={props.kind} id={props.party.id} onClose={props.onClose}>
    <StatementContent {...props}/>
  </HistoryScope>;
}
function StatementContent({ kind, party: selected, onClose, accountView = false }: any) {
  const { data: d, fmt } = useApp();
  const party = d.party ?? selected;
  const printing = usePrintAllRows(accountView);
  const [invoiceId, setInvoiceId] = useState<number | null>(null);
  const isCustomer = kind === "customer",
    invoices = (isCustomer ? d.sales : d.purchases).filter(
      (i: Row) =>
        (isCustomer ? i.customerId : i.supplierId) === party.id &&
        (isCustomer || i.status === "RECEIVED"),
    );
  const invoice = invoices.find((i: Row) => i.id === invoiceId);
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
      createdAt: isCustomer ? i.createdAt : i.receivedAt ?? i.createdAt,
      reference: i.number,
      invoiceId: i.id,
      sale: isCustomer ? i : null,
      debit: i.total,
      credit: 0,
    })),
    ...party.loans.map((entry: Row) => ({
      createdAt: entry.createdAt,
      reference: [loanLabel(isCustomer, entry.amount), entry.reference, entry.note].filter(Boolean).join(" · "),
      debit: Math.max(0, entry.amount),
      credit: Math.max(0, -entry.amount),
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
  const invoiceRows = events.filter((r) => r.invoiceId != null);
  const index = invoiceRows.findIndex((r) => r.invoiceId === invoiceId);
  let balance = 0;
  events = events.map((e) => ({
    ...e,
    balance: (balance += e.debit - e.credit),
  }));
  return (
    <>
    <Modal wide title={`${party.name} · statement`} onClose={onClose}
      className={accountView ? "account-statement" : ""}
      icon={accountView ? FileText : undefined}
      description={accountView && `${isCustomer ? "Customer" : "Supplier"} Account Statement`}
      footer={accountView && <footer>
        <Button kind="primary" onClick={() => window.print()}><Printer /> Print Statement</Button>
        <Button onClick={onClose}><CheckCircle2 /> Close</Button>
      </footer>}>
      {accountView && <div className="statement-print-shop">{d.settings.shopName}</div>}
      <div className={accountView ? "statement-summary" : "summary-strip"}>
        <span>{accountView && <Wallet />}{isCustomer ? "To collect" : "To pay"}<strong>{fmt(balance)}</strong></span>
        <span>{accountView && <RefreshCw />}Cash loan<strong>{fmt(party.loanBalance)}</strong></span>
        <span>{accountView && <Phone />}Phone<strong>{party.phone || "—"}</strong></span>
        <span>{accountView && <MapPin />}Address<strong>{party.address || "—"}</strong></span>
      </div>
      <Table
        rows={events}
        perPage={printing ? events.length : 12}
        canOpenRow={(r: Row) => r.invoiceId != null}
        onRow={(r: Row) => setInvoiceId(r.invoiceId)}
        rowDetail={({ sale }: Row) => sale && (
          <tr>
            <td colSpan={5} className="statement-purchase">
              <table aria-label={`Items bought on invoice ${sale.number}`}>
                <thead>
                  <tr><th>Product &amp; pack</th><th>Qty</th><th>Unit price</th><th>Line total</th></tr>
                </thead>
                <tbody>
                  {sale.items.map((item: Row) => (
                    <tr key={item.id}>
                      <td>
                        {item.description}
                        {item.returnItems.length > 0 && <ReturnStatus item={item} />}
                      </td>
                      <td>{qty(item.quantity)}</td>
                      <td>{fmt(item.price)}</td>
                      <td>{fmt(item.total)}</td>
                    </tr>
                  ))}
                  {!!sale.discount && (
                    <tr><td colSpan={3}>Invoice discount</td><td>−{fmt(sale.discount)}</td></tr>
                  )}
                </tbody>
              </table>
            </td>
          </tr>
        )}
        columns={[
          {
            key: "createdAt",
            label: accountView ? <span><CalendarDays /> Date</span> : "DATE",
            render: (r: Row) => (r.createdAt ? date(r.createdAt) : "Opening"),
          },
          {
            key: "reference",
            label: accountView ? <span><ClipboardList /> Reference</span> : "REFERENCE",
            render: (r: Row) => r.invoiceId == null ? r.reference : (
              <button type="button" className="statement-invoice" aria-haspopup="dialog">
                <Receipt size={15} aria-hidden="true" /> {r.reference} <ChevronRight size={14} aria-hidden="true" />
              </button>
            ),
          },
          {
            key: "debit",
            label: accountView ? <span><Coins /> Charges / Refunds</span> : "CHARGES / REFUNDS",
            render: (r: Row) => fmt(r.debit),
          },
          {
            key: "credit",
            label: accountView ? <span><CreditCard /> Payments / Returns</span> : "PAYMENTS / RETURNS",
            render: (r: Row) => fmt(r.credit),
          },
          {
            key: "balance",
            label: accountView ? <span><Scale /> Balance</span> : "BALANCE",
            render: (r: Row) => accountView ? <strong>{fmt(r.balance)}</strong> : fmt(r.balance),
          },
        ]}
      />
    </Modal>
    {invoice && (
      <Modal wide title={invoice.number} className="invoice-window sale-details" icon={isCustomer ? Receipt : Truck}
        description={party.name + " · " + (isCustomer ? "Sales invoice" : "Purchase invoice") + " · " + date(invoice.receivedAt ?? invoice.createdAt)}
        onClose={() => setInvoiceId(null)}>
        <div className="invoice-browser">
          <nav aria-label="Statement invoices">
            <Button kind="text" onClick={() => setInvoiceId(null)}>
              <ChevronLeft size={16} /> Back to statement
            </Button>
            {invoiceRows.length > 1 && <div>
              <Button kind="small" disabled={index <= 0}
                onClick={() => setInvoiceId(invoiceRows[index - 1].invoiceId)}>
                <ChevronLeft size={15} /> Previous
              </Button>
              <span aria-live="polite">{index + 1} of {invoiceRows.length}</span>
              <Button kind="small" disabled={index >= invoiceRows.length - 1}
                onClick={() => setInvoiceId(invoiceRows[index + 1].invoiceId)}>
                Next <ChevronRight size={15} />
              </Button>
            </div>}
          </nav>
          <InvoiceDetails key={invoice.id} detail={invoice} isSale={isCustomer} statement />
        </div>
      </Modal>
    )}
    </>
  );
}
function matchesProduct(product: Row, query: string, pack = "") {
  const text = [product.name, product.brand?.name, product.colour,product.shadeCode,pack]
    .join(" ")
    .toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
function StoreMetrics({
  cards,
  fitFigures = false,
}: {
  fitFigures?: boolean;
  cards: { label: string; value: string; icon: typeof Package }[];
}) {
  return (
    <div className="history-metrics">
      {cards.map(({ icon: Icon, label, value }) => (
        <div className="card" key={label}>
          <span>
            <Icon />
          </span>
          <div>
            {label}
            <strong className={value.length > 13 ? "long-value" : ""}
              style={fitFigures ? { "--figure-length": value.length } as React.CSSProperties : undefined}>
              {value}
            </strong>
          </div>
        </div>
      ))}
    </div>
  );
}

function Catalog() {
  const { data: d, fmt, can, globalSearch, setGlobalSearch } = useApp();
  const [packaging, setPackaging] = useState(false);
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [filter, setFilter] = useState("");
  const [productId, setProductId] = useState<number | null>(null);
  const [edit, setEdit] = useState<Row | null>(null);
  const packages = new Map<number, Row[]>();
  const enabled = (v: Row) => v.active && v.product.active;
  const stock = (v: Row) => v.stock?.quantity ?? 0;
  const low = (v: Row) => enabled(v) && stock(v) <= v.minimum;
  for (const v of d.variants) {
    const group = packages.get(v.productId) || [];
    group.push(v);
    packages.set(v.productId, group);
  }
  const packs = (p: Row) => packages.get(p.id) || [];
  const matches = (p: Row, pack: string) =>
    matchesProduct(p, globalSearch, pack) &&
    (!category || p.categoryId === +category) &&
    (!brand || p.brandId === +brand);
  const matchesStock = (v: Row) =>
    filter === "low"
      ? low(v)
      : filter === "out"
        ? enabled(v) && stock(v) <= 0
        : true;
  const activeFilter = (active: boolean) =>
    filter === "archived" ? !active : filter === "active" ? active : true;
  const products: Row[] = d.products.filter(
    (p: Row) =>
      matches(
        p,
        packs(p)
          .map((v) => v.packageSize)
          .join(" "),
      ) &&
      activeFilter(p.active) &&
      (!["low", "out"].includes(filter) || packs(p).some(matchesStock)),
  );
  const variants: Row[] = d.variants.filter(
    (v: Row) =>
      (!productId || productId === v.productId) &&
      matches(v.product, v.packageSize) &&
      matchesStock(v) &&
      activeFilter(enabled(v)),
  );
  const selected = d.products.find((p: Row) => p.id === productId);
  const filtered = Boolean(
    globalSearch || category || brand || filter || productId,
  );
  function reset() {
    setGlobalSearch("");
    setCategory("");
    setBrand("");
    setFilter("");
    setProductId(null);
  }
  function changeTab(next: boolean) {
    setPackaging(next);
    setProductId(null);
  }
  const rows = packaging ? variants : products;
  const counted = packaging ? variants : products.flatMap(packs);
  const cards = [
    {
      label: "Products",
      value: (packaging
        ? new Set(variants.map((v) => v.productId)).size
        : products.length
      ).toLocaleString(),
      icon: PaintBucket,
    },
    {
      label: "Packaging variants",
      value: counted.length.toLocaleString(),
      icon: Package,
    },
    {
      label: "Stock on hand",
      value: qty(counted.reduce((n, v) => n + stock(v), 0)),
      icon: Boxes,
    },
    {
      label: "At or below minimum",
      value: counted.filter(low).length.toLocaleString(),
      icon: AlertTriangle,
    },
  ];
  function productCell(p: Row, caption: string) {
    return (
      <div className="cell-with-icon catalog-product">
        {p.image ? (
          <img className="product-thumb" alt="" src={p.image} />
        ) : (
          <span className="product-icon">
            <PaintBucket size={21} />
          </span>
        )}
        <div>
          <b><ShadeDot product={p}/>{productName(p)}</b>
          {caption && <small>{caption}</small>}
        </div>
      </div>
    );
  }
  function state(active: boolean, v?: Row) {
    const label = !active
      ? "Archived"
      : v && stock(v) <= 0
        ? "Out of stock"
        : v && low(v)
          ? "Low stock"
          : "Active";
    return (
      <span
        className={
          "payment-state " +
          (!active
            ? "Returned"
            : label === "Out of stock"
              ? "Unpaid"
              : label === "Low stock"
                ? "Partial"
                : "")
        }
      >
        {label}
      </span>
    );
  }
  return (
    <div className="catalog-page">
      <header className="history-banner">
        <h1>Products</h1>
        {can("catalog") && (
          <Button
            kind="primary"
            onClick={() =>
              setEdit({
                entity: packaging ? "variant" : "product",
                record: packaging && productId ? { productId } : {},
              })
            }
          >
            <Plus size={18} />
            {packaging ? "Add packaging" : "Add product"}
          </Button>
        )}
      </header>
      <StoreMetrics cards={cards} />
      <section className="history-list card">
        <div className="catalog-tabs">
          <button aria-pressed={!packaging} onClick={() => changeTab(false)}>
            <PaintBucket size={18} />
            Products <span>{d.products.length}</span>
          </button>
          <button aria-pressed={packaging} onClick={() => changeTab(true)}>
            <Package size={18} />
            Packaging variants <span>{d.variants.length}</span>
          </button>
          {selected && (
            <button
              className="catalog-chip"
              onClick={() => setProductId(null)}
              title="Show all packages"
            >
              {productName(selected)}
              <X size={14} />
            </button>
          )}
        </div>
        <div className="history-controls catalog-filters">
          <SearchBox
            value={globalSearch}
            onChange={setGlobalSearch}
            aria-label="Search catalog"
            placeholder="Product, brand, shade or size…"
          />
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {d.categories.map((c: Row) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by brand"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
          >
            <option value="">All brands</option>
            {d.brands.map((b: Row) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="low">At or below minimum</option>
            <option value="out">Out of stock</option>
            <option value="archived">Archived</option>
          </select>
          {filtered && (
            <button className="link" onClick={reset}>
              Reset
            </button>
          )}
        </div>
        <Table
          key={JSON.stringify([
            packaging,
            globalSearch,
            brand,
            category,
            filter,
            productId,
          ])}
          rows={rows}
          columns={
            packaging
              ? [
                  {
                    key: "name",
                    label: "Product / package",
                    render: (v: Row) =>
                      productCell(
                        v.product,
                        v.packageSize + " · " + v.unit.symbol,
                      ),
                  },
                  ...(can("profit")
                    ? [
                        {
                          key: "cost",
                          label: "Cost",
                          className: "mono",
                          render: (v: Row) => fmt(v.cost),
                        },
                      ]
                    : []),
                  {
                    key: "retail",
                    label: "Retail",
                    className: "mono",
                    render: (v: Row) => <b>{fmt(v.retail)}</b>,
                  },
                  {
                    key: "wholesale",
                    label: "Wholesale",
                    className: "mono",
                    render: (v: Row) => isWholesalePrice(v.wholesale, v.retail) ? fmt(v.wholesale) : "Set in cart",
                  },
                  {
                    key: "stock",
                    label: "Stock",
                    className: "mono",
                    render: (v: Row) => qty(stock(v)),
                  },
                  {
                    key: "active",
                    label: "Status",
                    render: (v: Row) => state(enabled(v), v),
                  },
                ]
              : [
                  {
                    key: "name",
                    label: "Product",
                    render: (p: Row) => productCell(p, p.description),
                  },
                  {
                    key: "brand",
                    label: "Brand",
                    render: (p: Row) => p.brand?.name || "Unbranded",
                  },
                  {
                    key: "category",
                    label: "Category",
                    render: (p: Row) => {
                      const c = d.categories.find(
                        (item: Row) => item.id === p.categoryId,
                      );
                      return c ? (
                        <div className="cell-with-icon">
                          <CategoryPicture category={c} />
                          {c.name}
                        </div>
                      ) : (
                        "Uncategorized"
                      );
                    },
                  },
                  {
                    key: "packages",
                    label: "Packaging",
                    render: (p: Row) =>
                      packs(p).length ? (
                        <button
                          className="package-link"
                          onClick={() => {
                            reset();
                            setPackaging(true);
                            setProductId(p.id);
                          }}
                        >
                          {packs(p).length}{" "}
                          {packs(p).length === 1 ? "size" : "sizes"}
                          <ChevronRight size={14} />
                        </button>
                      ) : (
                        "—"
                      ),
                  },
                  {
                    key: "stock",
                    label: "Stock",
                    className: "mono",
                    render: (p: Row) =>
                      qty(packs(p).reduce((n, v) => n + stock(v), 0)),
                  },
                  {
                    key: "active",
                    label: "Status",
                    render: (p: Row) => state(p.active),
                  },
                ]
          }
          actions={
            can("catalog")
              ? (r: Row) => (
                  <>
                    {!packaging && (
                      <Button
                        kind="text"
                        onClick={() =>
                          setEdit({
                            entity: "variant",
                            record: { productId: r.id },
                          })
                        }
                      >
                        <Plus size={14} />
                        Add package
                      </Button>
                    )}
                    <Button
                      kind="small"
                      onClick={() =>
                        setEdit({
                          entity: packaging ? "variant" : "product",
                          record: r,
                        })
                      }
                    >
                      Edit
                    </Button>
                    {!packaging && <CatalogDelete entity="product" record={r} />}
                  </>
                )
              : undefined
          }
          empty={{
            icon: packaging ? Package : PaintBucket,
            title: filtered
              ? "No matching records"
              : packaging
                ? "No packaging yet"
                : "Build your paint catalog",
            text: filtered
              ? "Try another search or reset your filters."
              : packaging
                ? "Add a package size and its prices."
                : "Add a product and its packaging sizes.",
          }}
        />
      </section>
      {edit && <MasterEditor {...edit} onClose={() => setEdit(null)} />}
    </div>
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
            {productName(v.product)} · {v.packageSize} ({qty(v.stock?.quantity || 0)}{" "}
            {v.unit.symbol} available)
          </option>
        ))}
    </select>
  );
}
function PurchaseProduct({ value, onChange, ...props }: any) {
  const { data: d } = useApp();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const choices = d.variants.filter(
    (v: Row) =>
      v.active &&
      v.product.active &&
      matchesProduct(v.product, query, v.packageSize),
  );
  const selected = d.variants.find((v: Row) => v.id === value);
  const label = (v: Row) =>
    [productName(v.product), v.product.brand?.name, v.packageSize]
      .filter(Boolean)
      .join(" · ");
  function choose(v: Row) {
    onChange(v.id);
    setQuery("");
    setOpen(false);
  }
  return (
    <div className="purchase-product">
      <ChevronDown className="product-chevron" size={19} aria-hidden="true" />
      <input
        {...props}
        required
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={props.id + "-list"}
        placeholder="Type a product name…"
        value={selected ? label(selected) : query}
        onFocus={(e) => {
          e.target.select();
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          if (!selected) setQuery("");
        }}
        onChange={(e) => {
          if (value) onChange("");
          setQuery(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            if (open && choices[cursor] && (!selected || query))
              choose(choices[cursor]);
            else setOpen(false);
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            const next = Math.max(
              0,
              Math.min(
                choices.length - 1,
                cursor + (e.key === "ArrowDown" ? 1 : -1),
              ),
            );
            setCursor(next);
            document
              .getElementById(props.id + "-choice-" + next)
              ?.scrollIntoView({ block: "nearest" });
          }
        }}
      />
      {open && (
        <div
          role="listbox"
          id={props.id + "-list"}
          className="purchase-options"
        >
          {choices.map((v: Row, i: number) => (
            <div
              role="option"
              id={props.id + "-choice-" + i}
              key={v.id}
              aria-selected={i === cursor}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(v)}
            >
              {label(v)} · {qty(v.stock?.quantity)} in stock
            </div>
          ))}
          {!choices.length && <div>No matching product</div>}
        </div>
      )}
    </div>
  );
}
function Lines({ items, setItems, pricing = false }: any) {
  function lineLabel(item: Row, price = false) {
    const v = d.variants.find((v:Row)=>v.id===+item.variantId);
    if (v?.packageSize==="1 kg" && pricedByKg(v.product.category?.name)) return price ? "Cost / kg" : "Weight (kg)";
    if (v?.packageSize==="1 ft") return price ? "Cost / ft" : "Feet";
    return price ? "Unit cost" : "Quantity";
  }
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
        <b>{pricing && <Package aria-hidden="true" />}Products &amp; quantities</b>
        <Button
          kind="small"
          type="button"
          onClick={() =>
            setItems([
              ...items,
              {
                lineKey: crypto.randomUUID(),
                variantId: "",
                quantity: 1,
                price: 0,
              },
            ])
          }
        >
          <Plus size={15} />
          Add line
        </Button>
      </div>
      {items.map((item: Row, index: number) => {
        const selected = d.variants.find((v: Row) => v.id === +item.variantId);
        const step = pricedByPiece(selected?.product.category?.name, selected?.packageSize, selected?.unit.symbol) ? 1 : 0.001;
        return (
        <div className="line-item" key={item.lineKey ?? index}>
          <Field label={<>{pricing && <Package aria-hidden="true" />}Product</>}>
            <PurchaseProduct
              value={item.variantId}
              onChange={(v: number | "") => {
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
          <Field label={<>{pricing && <Boxes aria-hidden="true" />}{lineLabel(item)}</>}>
            <input
              required
              type="number"
              min={step}
              step={step}
              value={item.quantity}
              onChange={(e) => update(index, "quantity", e.target.value)}
            />
          </Field>
          {pricing && (
            <Field label={<><Coins aria-hidden="true" />{lineLabel(item,true)}</>}>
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
        );
      })}
    </div>
  );
}
function parsePriceCents(input: string) {
  if (!/^\d*(?:\.\d{0,2})?$/.test(input)) return null;
  const cents = Math.round(Number(input) * 100);
  return cents > 0 && cents <= 2147483647 ? cents : null;
}

function SettleBalance(props: any) {
  return <HistoryScope kind={props.customer ? "customer" : "supplier"} id={props.party.id} onClose={props.onClose}>
    <PaymentForm {...props}/>
  </HistoryScope>;
}
function PaymentForm({ party, customer, filter, onClose }: any) {
  const { data: d, fmt, busy, run } = useApp();
  const partyKey = customer ? "customerId" : "supplierId";
  const invoiceKey = customer ? "saleId" : "purchaseId";
  const bills = (customer ? d.sales : d.purchases).filter(
    (bill: Row) =>
      bill[partyKey] === party.id &&
      (customer || bill.status === "RECEIVED") &&
      bill.outstanding > 0,
  );
  const opening =
    party.openingBalance -
    sum(
      party.payments.filter((p: Row) => !p[invoiceKey]),
      "amount",
    );
  const balances: Row[] =
    opening > 0
      ? [...bills, { id: 0, number: "Opening balance", outstanding: opening }]
      : bills;
  const mixed = balances.length > 0 && party.loanBalance > 0;
  if (party.loanBalance > 0)
    balances.push({
      loan: true,
      number: "Cash loan",
      outstanding: party.loanBalance,
    });
  const [balanceId, setBalanceId] = useState(() =>
    filter === "loans"
      ? "loan"
      : mixed && filter !== "bills"
        ? ""
        : String(balances[0]?.id ?? "loan"),
  );
  const [payment, setPayment] = useState<Row>({
    amount: "",
    method: "Cash",
    accountId: d.accounts[0]?.id,
  });
  const selected = balances.find((b) => String(b.id ?? "loan") === balanceId);
  if (!balances.length || (balanceId && !selected))
    return (
      <Modal title="Balance updated" onClose={onClose}>
        <p>This balance is no longer outstanding.</p>
      </Modal>
    );
  return (
    <Modal
      title={customer ? "Collect payment" : "Pay supplier"}
      description={party.name}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!selected) return;
          try {
            await run(
              selected.loan ? "loan" : "payment",
              {
                repayment: true,
                kind: customer ? "customer" : "supplier",
                partyId: party.id,
                invoiceId: selected.id || undefined,
                ...payment,
              },
              selected.loan
                ? customer
                  ? "Customer repayment received"
                  : "Supplier loan repaid"
                : "Payment recorded",
            );
            onClose();
          } catch {}
        }}
      >
        <Field label="Apply to">
          <select
            required
            value={balanceId}
            onChange={(e) => {
              setBalanceId(e.target.value);
              setPayment({ ...payment, amount: "" });
            }}
          >
            {mixed && (
              <option value="" disabled>
                Choose a bill or cash loan
              </option>
            )}
            {balances.map((b) => (
              <option value={b.id ?? "loan"} key={b.id ?? "loan"}>
                {b.number} · {fmt(b.outstanding)}
              </option>
            ))}
          </select>
        </Field>
        <AccountFields values={payment} setValues={setPayment} />
        <Field label="Payment amount">
          <input
            type="number"
            required
            min="0.01"
            step="0.01"
            max={selected ? selected.outstanding / 100 : undefined}
            disabled={!selected}
            value={payment.amount}
            onChange={(e) => setPayment({ ...payment, amount: e.target.value })}
          />
        </Field>
        {selected?.loan && (
          <div className="loan-impact" role="status">
            <span>
              {customer ? "Money in from customer" : "Money out to supplier"}
            </span>
            <span>
              Loan remaining{" "}
              <b>
                {fmt(
                  Math.max(
                    0,
                    selected.outstanding -
                      Math.round(Number(payment.amount) * 100),
                  ),
                )}
              </b>
            </span>
          </div>
        )}
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary" disabled={busy || !selected}>
            Record payment
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function LoanForm({
  customer,
  onClose,
  onSaved,
}: {
  customer: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { data: d, run, busy, fmt } = useApp();
  const [partyId, setParty] = useState("");
  const [payment, setPayment] = useState<Row>({
    amount: "",
    method: "Cash",
    accountId: d.accounts[0]?.id,
  });
  const [note, setNote] = useState("");
  const party = (customer ? d.customers : d.suppliers).find(
    (p: Row) => p.id === Number(partyId),
  );
  const label = customer ? "Lend to customer" : "Borrow from supplier";
  return (
    <Modal title={label} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await run(
              "loan",
              {
                ...payment,
                partyId,
                kind: customer ? "customer" : "supplier",
                repayment: false,
                note,
              },
              customer
                ? "Money lent to customer"
                : "Money borrowed from supplier",
            );
            onSaved();
          } catch {}
        }}
      >
        <div className="form-grid">
          <Field label={customer ? "Customer" : "Supplier"}>
            <select
              required
              value={partyId}
              onChange={(e) => setParty(e.target.value)}
            >
              <option value="">
                Select {customer ? "customer" : "supplier"}
              </option>
              {(customer ? d.customers : d.suppliers).map((p: Row) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.phone}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Loan amount">
            <input
              type="number"
              required
              min=".01"
              step=".01"
              value={payment.amount}
              onChange={(e) =>
                setPayment({ ...payment, amount: e.target.value })
              }
            />
          </Field>
        </div>
        <AccountFields values={payment} setValues={setPayment} />
        <Field label="Note">
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="loan-impact" role="status">
          <span>
            {customer ? "Money out to customer" : "Money in from supplier"}
          </span>
          {party && (
            <span>
              Loan after entry{" "}
              <b>
                {fmt(
                  party.loanBalance + Math.round(Number(payment.amount) * 100),
                )}
              </b>
            </span>
          )}
        </div>
        <div className="form-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button kind="primary" disabled={busy}>
            Record loan
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function UdhaarAndLoans() {
  const { data: d, can, fmt, setPage } = useApp();
  const [customer, setCustomer] = useState(true);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [statementId, setStatementId] = useState<number | null>(null);
  const [filter, setFilter] = useState("due");
  const parties: Row[] = customer ? d.customers : d.suppliers;
  const kind = customer ? "customer" : "supplier";
  const detail = parties.find((p) => p.id === detailId);
  const statement = parties.find((p) => p.id === statementId);
  const query = search.trim().toLowerCase();
  const matches = parties.filter((p) =>
    [p.name, p.phone].join(" ").toLowerCase().includes(query),
  );
  const showingSettled = filter === "settled";
  const shortcutCount = matches.filter((p) =>
    showingSettled ? p.balance > 0 : p.balance === 0,
  ).length;
  const rows = matches
    .filter((p) => {
      if (
        (filter === "due" && p.balance <= 0) ||
        (filter === "settled" && p.balance !== 0) ||
        (filter === "loans" && p.loanBalance <= 0) ||
        (filter === "bills" && p.balance - p.loanBalance <= 0)
      )
        return false;
      return true;
    })
    .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
  const total = sum(rows, "balance");
  const loanTotal = sum(rows, "loanBalance");
  function reset() {
    setSearch("");
    setFilter("due");
  }
  function switchKind(next: boolean) {
    setCustomer(next);
    reset();
  }
  return (
    <div className="udhaar-page">
      <header className="history-banner">
        <div className="udhaar-heading">
          <Handshake aria-hidden="true" />
          <div>
            <h1>Udhaar &amp; Loans</h1>
            <p>Manage your {kind} udhaar and loans</p>
          </div>
        </div>
        {can("accounts") && (
          <Button
            kind="primary"
            onClick={() =>
              parties.length
                ? setCreating(true)
                : setPage(customer ? "Customers" : "Suppliers")
            }
          >
            <Plus size={17} />
            {parties.length
              ? customer
                ? "Lend to customer"
                : "Borrow from supplier"
              : "Add " + kind + " first"}
          </Button>
        )}
      </header>
      <StoreMetrics fitFigures
        cards={[
          {
            label: customer ? "Customers" : "Suppliers",
            value: rows.length.toLocaleString(),
            icon: customer ? Users : Truck,
          },
          { label: "Udhaar", value: fmt(total - loanTotal), icon: Receipt },
          { label: "Cash loans", value: fmt(loanTotal), icon: Wallet },
          {
            label: customer ? "Total to collect" : "Total to pay",
            value: fmt(total),
            icon: customer ? Download : Upload,
          },
        ]}
      />
      <section className="history-list card">
        <div className="catalog-tabs">
          <button aria-pressed={customer} onClick={() => switchKind(true)}>
            <Users size={18} />
            Customer Udhaar
          </button>
          {can("purchase") && (
            <button aria-pressed={!customer} onClick={() => switchKind(false)}>
              <Truck size={18} />
              Supplier Udhaar
            </button>
          )}
        </div>
        <div className="history-tools">
          <div className="balance-heading">
            <h2>
              <Scale />
              {customer ? "Customer balances" : "Supplier balances"}
            </h2>
            <button type="button" className="balance-shortcut" data-target={showingSettled ? "due" : "settled"}
              onClick={() => setFilter(showingSettled ? "due" : "settled")}>
              {showingSettled ? <ArrowLeftRight size={16} /> : <CheckCircle2 size={16} />}
              {showingSettled ? "Outstanding" : "Settled"} ({shortcutCount})
            </button>
          </div>
          <div className="history-controls">
            <SearchBox
              value={search}
              onChange={setSearch}
              aria-label="Search balances"
              placeholder="Search by name or phone…"
            />
            <select
              aria-label="Balance filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="due">Outstanding</option>
              <option value="all">All balances</option>
              <option value="bills">With udhaar</option>
              <option value="loans">With cash loans</option>
              <option value="settled">Settled</option>
            </select>
            {(search || filter !== "due") && (
              <button className="link" onClick={reset}>
                Reset
              </button>
            )}
          </div>
        </div>
        <Table
          key={JSON.stringify([kind, filter, search])}
          rows={rows}
          columns={[
            {
              key: "name",
              label: customer ? "CUSTOMER" : "SUPPLIER",
              render: (p: Row) => (
                <div className="cell-with-icon">
                  <span className="mini-avatar">
                    {p.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div>
                    <b>{p.name}</b>
                    {p.phone && <small>{p.phone}</small>}
                  </div>
                </div>
              ),
            },
            {
              key: "udhaar",
              className: "mono",
              label: "UDHAAR",
              render: (p: Row) => fmt(p.balance - p.loanBalance),
            },
            {
              key: "loanBalance",
              className: "mono",
              label: "CASH LOAN",
              render: (p: Row) => fmt(p.loanBalance),
            },
            {
              key: "balance",
              className: "mono balance-value",
              label: customer ? "TO COLLECT" : "TO PAY",
              render: (p: Row) => <strong>{fmt(p.balance)}</strong>,
            },
            {
              key: "status",
              label: "Status",
              render: (p: Row) =>
                p.balance > 0 ? (
                  <span className="payment-state Partial">Outstanding</span>
                ) : (
                  <span className="payment-state">
                    {p.balance === 0 ? "Settled" : "Credit"}
                  </span>
                ),
            },
          ]}
          actions={(p: Row) => (
            <>
              <Button kind="text" onClick={() => setStatementId(p.id)}>
                <FileText aria-hidden="true" /> Statement
              </Button>
              {can("payment") && p.balance > 0 && (
                <Button kind="primary" onClick={() => setDetailId(p.id)}>
                  <Coins aria-hidden="true" />
                  {customer ? "Collect" : "Pay"}
                </Button>
              )}
            </>
          )}
          empty={{
            icon: BookOpen,
            title:
              search || filter !== "due"
                ? "No matching balances"
                : "No outstanding balances",
            text:
              search || filter !== "due"
                ? "Try another search or reset the filters."
                : customer
                  ? "Credit sales and cash lent appear here. Select Settled to view cleared customer statements."
                  : "Unpaid purchases and cash borrowed appear here. Select Settled to view cleared supplier statements.",
          }}
        />
      </section>
      {creating && (
        <LoanForm customer={customer} onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            if (showingSettled) reset();
          }} />
      )}
      {detail && (
        <SettleBalance
          filter={filter}
          party={detail}
          customer={customer}
          onClose={() => setDetailId(null)}
        />
      )}
      {statement && createPortal(
        <Statement accountView party={statement} kind={kind} onClose={() => setStatementId(null)} />,
        document.body,
      )}
    </div>
  );
}
function remainingQty(item: Row) {
  return item.quantity - (item.returnItems ? sum(item.returnItems, "quantity") : item.returned ?? 0);
}
function ReturnStatus({ item }: { item: Row }) {
  const returned = sum(item.returnItems, "quantity");
  if (!returned) return <>—</>;
  const complete = returned === item.quantity;
  return (
    <span className={"payment-state " + (complete ? "Returned" : "Partial")}>
      {complete ? "Returned" : "Partial return"} · {qty(returned)} of{" "}
      {qty(item.quantity)}
    </span>
  );
}
function canReturn(sale: Row) {
  return sale.items.some((i: Row) => remainingQty(i) > 0);
}
function ReturnLookup({ onClose, onSelect }: any) {
  const { data: d, fmt } = useApp();
  const [term, setTerm] = useState("");
  const matches = d.sales.filter(
    (s: Row) =>
      canReturn(s) &&
      [
        s.number,
        s.customer?.name || "Walk-in",
        ...s.items.map((i: Row) => i.description),
      ]
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  );
  return (
    <Modal wide title="Sales return" onClose={onClose}>
      <SearchBox
        value={term}
        autoFocus
        onChange={setTerm}
        placeholder="Find invoice, customer or product…"
      />
      <Table
        rows={matches}
        columns={[
          {
            key: "number",
            label: "Invoice",
            render: (s: Row) => (
              <>
                <b>{s.number}</b>
                <small>{new Date(s.createdAt).toLocaleString()}</small>
              </>
            ),
          },
          {
            key: "customer",
            label: "Customer",
            render: (s: Row) => s.customer?.name || "Walk-in",
          },
          {
            key: "items",
            label: "Available to return",
            render: (s: Row) =>
              s.items
                .filter(remainingQty)
                .map((i: Row) => i.description + " × " + qty(remainingQty(i)))
                .join(", "),
          },
          {
            key: "total",
            label: "Net bill",
            render: (s: Row) => fmt(s.total - sum(s.returns, "total")),
          },
        ]}
        actions={(s: Row) => (
          <Button kind="small" onClick={() => onSelect(s)}>
            Return items
          </Button>
        )}
        empty={{
          title: "No eligible sales",
          text: "Check the invoice number or product name.",
          icon: Receipt,
        }}
      />
    </Modal>
  );
}
function ProductStock({variant, line}: {variant: Row; line?: Row}) {
  const available = variant.stock?.quantity ?? 0;
  const requested = Math.round(Number(line?.quantity || 0) * 1000);
  const remaining = available - requested;
  const unit = soldByKg(variant.product.category?.name, variant.packageSize, variant.unit.symbol) ? " kg" : "";
  return <span className="stock-label" data-empty={available <= 0}>
    {available ? "Available: " + qty(available) + unit : "Out of stock · 0"}
    {requested > 0 && <span className="stock-after" data-short={remaining < 0}>
      {remaining < 0 ? "Short by " + qty(-remaining) + unit : "After sale: " + qty(remaining) + unit}
    </span>}
  </span>;
}
function POSArtwork({product}: {product: Row}) {
  if (product.image) return <img src={product.image} alt="" />;
  const category = product.category;
  if (category && !/paint|distemper|emulsion|enamel|primer|sealer|varnish|putty|coat/i.test(category.name))
    return <CategoryPicture category={category} />;
  const colour = product.swatch && (product.colour || product.shadeCode)
    ? product.swatch : ["#163e89","#a00933","#106560","#553c91"][product.id % 4];
  return <span className="pos-tin" aria-hidden="true" style={{backgroundColor:colour}}>
    <span>{product.brand?.name || "Paint"}</span>
  </span>;
}
function POS() {
  const {
    data: d,
    fmt,
    can,
    run,
    busy,
    setPage,
    globalSearch: search,
    setGlobalSearch: setSearch,
  } = useApp();
  const [estimating, setEstimating] = useState(false);
  const [shopPricing, setShopPricing] = useState(false);
  const [estimate, setEstimate] = useState<Row | null>(null);
  const [walkInName, setWalkInName] = useState("");
  const [otherCart, setOtherCart] = useState({items:[] as Row[],customerId:"",discount:"0",percent:true});
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnSale, setReturnSale] = useState<Row | null>(null);
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [paying, setPaying] = useState(false),
    [percent, setPercent] = useState(true),
    [category, setCategory] = useState(""),
    [items, setItems] = useState<Row[]>([]),
    [customerId, setCustomer] = useState(""),
    [discount, setDiscount] = useState("0"),
    [payment, setPayment] = useState<Row>({
      amount: 0,
      method: "Cash",
      accountId: d.accounts[0]?.id,
    }),
    [invoice, setInvoice] = useState<number | null>(null);
  const shopSale = !estimating && can("discount") && shopPricing;
  const mode = shopSale ? "Wholesale" : "Retail";
  function getPrice(v: Row | undefined) {
    if (!v) return 0;
    const saved = (shopSale || estimating) && customerId ? d.prices.find(
      (p: Row) => p.customerId === +customerId && p.variantId === v.id,
    ) : undefined;
    return catalogPrice({ retail: v.retail, wholesale: v.wholesale }, estimating ? "Estimate" : mode, saved?.price);
  }
  const lines = items.map((item) => {
    const variant = d.variants.find((v: Row) => v.id === item.variantId);
    const edited = shopSale && item.shopPrice !== undefined;
    const rate = edited ? parsePriceCents(item.shopPrice) : getPrice(variant);
    const price = shopSale && !isWholesalePrice(rate, variant?.retail) ? null : rate;
    const perKg = !!variant && soldByKg(variant.product.category?.name, variant.packageSize, variant.unit.symbol);
    // Only the last field edited is authoritative. A rate change recomputes the other one.
    const byAmount = perKg && item.kgAmount !== undefined;
    const kgAmountCents = byAmount ? parsePriceCents(item.kgAmount) : undefined;
    const grams = byAmount ? gramsForAmount(kgAmountCents ?? 0, price ?? 0)
      : Math.round(+item.quantity * 1000);
    const quantity = byAmount ? (grams ? grams / 1000 : "") : item.quantity;
    const validWeight = !perKg || (grams > 0 && grams <= 2147483647 &&
      /^\d*(?:\.\d{0,3})?$/.test(String(quantity)));
    const total = validWeight ? kgAmountCents ?? previewAmount(price ?? 0, +quantity) : 0;
    const rounded = !!(byAmount && grams && price && grams * price !== total * 1000);
    const invalidWeight = perKg && (!validWeight || total <= 0 || total > 2147483647);
    return { item, variant, edited, price, total, quantity, perKg, kgAmountCents, rounded, invalidWeight };
  });
  const onlyKg = lines.length > 0 && lines.every(line => line.perKg);
  const currency = d.settings.currency === "PKR" ? "Rs" : d.settings.currency;
  function billItems() {
    return lines.map(({ item, edited, price, quantity, kgAmountCents }) => ({
      variantId: item.variantId, quantity,
      ...(edited ? { unitPriceCents: price } : {}),
      ...(kgAmountCents !== undefined ? { kgAmountCents } : {}),
    }));
  }
  const cartByVariant = new Map(lines.map((line) => [line.item.variantId, line]));
  function displayPrice(v: Row) {
    const line = cartByVariant.get(v.id);
    const price = line ? line.price : getPrice(v);
    return price === null ? "Set in cart" : fmt(price);
  }
  const invalidPrice = lines.some((line) => line.price === null);
  const invalidWeight = lines.some((line) => line.invalidWeight);
  const invalidPiece = lines.some(({ variant, quantity }) => variant &&
    pricedByPiece(variant.product.category?.name, variant.packageSize, variant.unit.symbol) &&
    !Number.isInteger(+quantity));
  const unavailable = lines.some(({ variant }) => !variant?.active || !variant.product.active);
  const { notify } = useApp();
  const subtotal = lines.reduce((sum, line) => sum + line.total, 0),
    discountCents = Math.round(
      percent ? (subtotal * +discount) / 100 : +discount * 100,
    ),
    total = Math.max(0, subtotal - discountCents);
  const cartValue = JSON.stringify([subtotal, lines.filter(line => line.perKg).map(line => [line.price, line.quantity])]);
  const lastCartValue = useRef(cartValue);
  useEffect(() => {
    if (paying && (unavailable || lastCartValue.current !== cartValue)) {
      setPaying(false);
      setPayment((p) => ({ ...p, amount: 0 }));
      notify("The store updated this cart. Review it before payment.");
    }
    lastCartValue.current = cartValue;
  }, [cartValue, paying, unavailable, notify]);
  const invalid =
    unavailable ||
    invalidPrice ||
    invalidWeight ||
    invalidPiece ||
    !items.length ||
    busy ||
    +discount < 0 ||
    discountCents > subtotal ||
    (percent && +discount > 100) ||
    lines.some((line) => !(+line.quantity > 0));
  function restoreNormalPrices() {
    setShopPricing(false);
    setItems(items.map(({ shopPrice, ...item }) => item));
  }
  function chooseCustomer(id: string) {
    if (shopSale && (customerId || lines.some((line) => line.edited))) {
      restoreNormalPrices();
      notify("Customer changed. Normal prices restored.");
    }
    setCustomer(id);
  }
  function clearCart() {
    setItems([]);
    if (estimating) setWalkInName("");
    else setShopPricing(false);
    setDiscount("0");
    setPayment({ amount: 0, method: "Cash", accountId: d.accounts[0]?.id });
    setCustomer("");
  }
  function switchCart() {
    if (busy || paying || invoice || estimate) return;
    setOtherCart({items,customerId,discount,percent});
    setItems(otherCart.items);
    setCustomer(otherCart.customerId);
    setDiscount(otherCart.discount);
    setPercent(otherCart.percent);
    setEstimating(!estimating);
    setSearch("");
    setCategory("");
  }
  function previewEstimate() {
    if (invalid || !estimating || estimate) return;
    setEstimate({
      reference:crypto.randomUUID(), createdAt:new Date().toISOString(),
      cart:{
        customerId:customerId ? +customerId : undefined,
        name:customerId ? "" : walkInName,
        items:billItems(), discount:discountCents/100,
        prices:lines.map((line) => line.price),
      },
    });
  }
  const add = (v: Row) => {
    const exists = cartByVariant.get(v.id);
    setItems(
      exists
        ? items.map((i) =>
            i.variantId === v.id
              ? { ...i, kgAmount: undefined, quantity: (Math.round(+exists.quantity * 1000) + 1000) / 1000 }
              : i,
          )
        : [...items, { variantId: v.id, quantity: 1 }],
    );
    setSearch("");
  };
  function beginPayment() {
    if (estimating) return;
    setPayment((p) => ({ ...p, amount: total / 100 }));
    setPaying(true);
  }
  const paid = Math.round(+payment.amount * 100);
  const due = total - paid;
  const customer = d.customers.find((c: Row) => c.id === +customerId);
  const paymentError =
    payment.amount === "" || !Number.isFinite(paid) || paid < 0 || due < 0
      ? "Enter a payment between zero and the total."
      : due > 0 && !customer
        ? "Select a registered customer before selling on Udhaar."
        : "";
  const checkout = async () => {
    if (estimating || invalid || !paying || paymentError || addingCustomer) return;
    try {
      const result = await run(
        "sale",
        {
          customerId: customerId ? +customerId : undefined,
          mode,
          expectedSubtotal: subtotal,
          discount: discountCents / 100,
          payment,
          items: billItems(),
        },
        "Sale completed",
      );
      clearCart();
      setPaying(false);
      setInvoice(result.id);
      if (d.settings.autoPrint === "true" && d.settings.printerName) {
        try {
          await call("print", {
            id: result.id,
            format: d.settings.paperSize || "A4",
            operation: "print",
          });
          notify("Sale saved and sent to printer");
        } catch (e: any) {
          notify("Sale saved. Print again from the invoice. " + e.message);
        }
      }
    } catch {}
  };
  const checkRef = useRef(checkout);
  checkRef.current = async () => {
    if (
      invalid ||
      invoice ||
      document.querySelector('[role="alertdialog"],.overlay .error')
    )
      return;
    if (addingCustomer || returnOpen || returnSale || estimate) return;
    if (estimating) previewEstimate();
    else if (paying) await checkout();
    else beginPayment();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "F9" && !e.repeat) {
        e.preventDefault();
        checkRef.current();
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  const activeVariants = d.variants.filter(
    (v: Row) => v.active && v.product.active,
  );
  const categoryIds = new Set(
    activeVariants.map((v: Row) => v.product.categoryId),
  );
  const visibleCategories = d.categories.filter((c: Row) =>
    categoryIds.has(c.id),
  );
  const rows = activeVariants.filter(
    (v: Row) =>
      (!category || v.product.categoryId === +category) &&
      matchesProduct(v.product, search, v.packageSize),
  );
  return (
    <div className="pos-layout">
      {returnOpen && (
        <HistoryScope kind="sale" onClose={()=>setReturnOpen(false)}>
        <ReturnLookup
          onClose={() => setReturnOpen(false)}
          onSelect={(s: Row) => {
            setReturnOpen(false);
            setReturnSale(s);
          }}
        />
        </HistoryScope>
      )}
      {returnSale && (
        <ReturnForm
          invoice={returnSale}
          kind="sale"
          onClose={() => setReturnSale(null)}
          onRecorded={() => setInvoice(returnSale.id)}
        />
      )}
      <section className="pos-products">
        <div className="pos-search">
          <SearchBox
            value={search}
            onChange={setSearch}
            autoFocus
            placeholder="Search products…"
            aria-label="Search product, brand, colour or shade code"
            onKeyDown={(e: React.KeyboardEvent) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (search.trim() && rows.length === 1) add(rows[0]);
            }}
          />
          {!estimating && can("returns") && (
            <Button className="pos-return" onClick={() => setReturnOpen(true)}>
              <ArrowLeftRight size={17} />
              Return
            </Button>
          )}
          <details
            className="pos-filter"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                e.currentTarget.open = false;
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") e.currentTarget.open = false;
            }}
          >
            <summary>
              <LayoutGrid size={19} />
              <span>
                {visibleCategories.find((c: Row) => c.id === +category)?.name ||
                  "Category"}
              </span>
              <ChevronDown size={16} />
            </summary>
            <div
              className="category-pills"
              onClick={(e) => {
                if ((e.target as Element).closest("button"))
                  e.currentTarget.closest("details")!.open = false;
              }}
            >
              <button
                className={!category ? "selected" : ""}
                onClick={() => setCategory("")}
              >
                <LayoutGrid size={20} />
                All Products
              </button>
              {visibleCategories.map((c: Row) => (
                <button
                  key={c.id}
                  className={+category === c.id ? "selected" : ""}
                  onClick={() => setCategory(String(c.id))}
                >
                  <CategoryPicture category={c} />
                  {c.name}
                </button>
              ))}
            </div>
          </details>
        </div>
        <div className="pos-shortcuts" role="group" aria-label="Quick categories">
          <button aria-pressed={!category} onClick={()=>setCategory("")}>
            <LayoutGrid size={18}/>All Products
          </button>
          {visibleCategories.slice(0,4).map((c:Row)=>(
            <button key={c.id} title={c.name} aria-label={"Filter by "+c.name}
              aria-pressed={+category===c.id} onClick={()=>setCategory(String(c.id))}>
              <CategoryPicture category={c}/><span>{c.name}</span>
            </button>
          ))}
        </div>
        <div className="pos-results">
          <ProductGrid key={JSON.stringify([category,search])} items={rows} render={(v: Row) => (
              <button
                className="product-card"
                key={v.id}
                onClick={() => add(v)}
              >
                <ProductStock variant={v} line={estimating ? undefined : cartByVariant.get(v.id)} />
                <div className="product-visual">
                  <POSArtwork product={v.product} />
                </div>
                <h3><ShadeDot product={v.product}/>{productName(v.product)}</h3>
                <p>
                  {v.product.brand?.name && v.product.brand.name+" · "}{v.packageSize} · {v.unit.symbol}
                </p>
                <div>
                  <strong>{displayPrice(v)}</strong>
                  <span>
                    <Plus size={17} />
                  </span>
                </div>
              </button>
            )}/>
          {!rows.length && (
            <div className="pos-empty">
              <div className="pos-illustration" aria-hidden="true" />
              <h2>No products found</h2>
              <p>
                {activeVariants.length
                  ? "Try another name or category."
                  : can("catalog")
                    ? "Add products and start billing."
                    : "Ask your administrator to add products."}
              </p>
              {(activeVariants.length > 0 || can("catalog")) && (
                <Button
                  kind="primary"
                  onClick={() => {
                    setSearch("");
                    setCategory("");
                    if (!activeVariants.length) setPage("Products");
                  }}
                >
                  <Plus size={20} /> Browse Products
                </Button>
              )}
            </div>
          )}
        </div>
      </section>
      <section className={`cart card${estimating ? " estimate-mode" : ""}`}>
        <div className="pos-mode" role="group" aria-label="Billing mode">
          <button aria-pressed={!estimating} onClick={()=>estimating && switchCart()}><ShoppingCart size={17}/>Sale</button>
          <button aria-pressed={estimating} onClick={()=>!estimating && switchCart()}><FileText size={17}/>Estimate</button>
        </div>
        <div className="cart-head">
          <span>
            {estimating ? <FileText size={21}/> : <ShoppingCart size={21} />}
            <h3>{estimating ? "Estimate" : "Current Cart"}</h3>
            {items.length > 0 && <Badge>{items.length}</Badge>}
          </span>
          <button className="link" disabled={!items.length && !shopSale && !(estimating && (walkInName || customerId))} onClick={clearCart}>
            <Trash2 size={16} /> Clear
          </button>
        </div>
        <div className="cart-controls">
          <div className="cart-buyer">
            {!estimating && can("parties") && (
              <button
                className="link add-pos-customer"
                onClick={() => setAddingCustomer(true)}
              >
                + Add customer
              </button>
            )}
            <Field label="Customer">
              <select value={customerId} onChange={(e) => chooseCustomer(e.target.value)}>
                <option value="">Walk-in customer</option>
                {d.customers.map((c: Row) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone ? " · " + c.phone : " · #" + c.id}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {!estimating && can("discount") && (
            <div className="field sale-pricing" role="group" aria-label="Sale pricing">
              <span>Pricing</span>
              <div>
                <button aria-pressed={!shopSale} onClick={restoreNormalPrices}
                  title="Use the selling price set for each pack">Normal</button>
                <button aria-pressed={shopSale} onClick={() => setShopPricing(true)}
                  title="Use wholesale prices or enter an agreed price for this sale"><Store size={14}/> Shop</button>
              </div>
            </div>
          )}
          {estimating && !customerId && <input className="quote-name" aria-label="Name on estimate" placeholder="Walk-in name (optional)"
            maxLength={120} value={walkInName} onChange={e=>setWalkInName(e.target.value)}/>}
        </div>
        <div className="cart-columns" aria-hidden="true">
          <span>Product</span><span>{onlyKg ? "Weight (kg)" : "Qty"}</span>
          <span>{onlyKg ? (shopSale ? "Shop / kg" : "Rate / kg") : shopSale ? "Wholesale" : "Price"}</span>
          <span>{onlyKg ? `Amount (${currency})` : "Total"}</span>
        </div>
        <div className="cart-lines">
          {lines.map(({ item, variant: v, price, total: lineTotal, perKg, quantity, invalidWeight: badWeight, rounded }, index) => {
            if (!v?.active || !v.product.active)
              return (
                <div key={item.variantId} className="cart-line">
                  <span>Product unavailable</span>
                  <Button
                    onClick={() =>
                      setItems(items.filter((_, i) => i !== index))
                    }
                  >
                    Remove
                  </Button>
                </div>
              );
            const piece = pricedByPiece(v.product.category?.name, v.packageSize, v.unit.symbol);
            return (
              <div className={`cart-line pos-item${perKg ? " kg-item" : ""}`} key={v.id}>
                <div className="pos-item-name">
                  <span className="pos-mini"><POSArtwork product={v.product}/></span>
                  <div>
                    <b><ShadeDot product={v.product}/>{productName(v.product)}</b>
                    <small>{perKg ? "Per kg" : v.packageSize}</small>
                  </div>
                  {shopSale && <small className="normal-rate">Normal {fmt(v.retail)}</small>}
                </div>
                {perKg ? (
                  <label className="kg-field">
                    {!onlyKg && <span>Weight (kg)</span>}
                    <input
                      aria-label={`Weight for ${productName(v.product)} (kg)`}
                      inputMode="decimal" placeholder="kg"
                      value={quantity}
                      aria-invalid={badWeight && item.kgAmount === undefined}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setItems(items.map((i, n) =>
                        n === index ? { ...i, quantity: e.target.value, kgAmount: undefined } : i))}
                    />
                    {!badWeight && (rounded || +quantity < 1) && (
                      <span>{rounded && "≈ "}{Math.round(+quantity * 1000).toLocaleString("en")} g</span>
                    )}
                  </label>
                ) : (
                  <div className="quantity-control">
                    <button
                      aria-label="Decrease quantity"
                      onClick={() =>
                        setItems(
                          items.map((i, n) =>
                            n === index
                              ? {
                                  ...i,
                                  quantity: Math.max(piece ? 1 : 0.001, +i.quantity - 1),
                                }
                              : i,
                          ),
                        )
                      }
                    >
                      <Minus size={13} />
                    </button>
                    <input
                      aria-label={`Quantity for ${productName(v.product)}`}
                      type="number"
                      min={piece ? 1 : 0.001}
                      step={piece ? 1 : 0.001}
                      aria-invalid={piece && !Number.isInteger(+item.quantity)}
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
                )}
                <span className="pos-item-price">
                  {perKg && !onlyKg && <small>Rate / kg</small>}
                  {shopSale ? (
                    <input
                      className="shop-price"
                      aria-label={`Shop price for ${productName(v.product)} · ${v.packageSize}`}
                      aria-invalid={price === null}
                      inputMode="decimal"
                      placeholder="Enter rate"
                      value={item.shopPrice ?? (price === null ? "" : price / 100)}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setItems(items.map((i, n) =>
                        n === index ? { ...i, shopPrice: e.target.value } : i))}
                    />
                  ) : fmt(price ?? 0)}
                  {v.packageSize === "1 ft" && v.unit?.symbol === "ft" ? " / ft" : ""}
                </span>
                {perKg ? (
                  <label className="kg-field kg-amount">
                    {!onlyKg && <span>Amount ({currency})</span>}
                    <input
                      aria-label={`Amount for ${productName(v.product)} (${currency})`}
                      inputMode="decimal" placeholder={currency}
                      value={item.kgAmount ?? (badWeight ? "" : (lineTotal / 100).toFixed(2))}
                      aria-invalid={badWeight && item.kgAmount !== undefined && price !== null}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setItems(items.map((i, n) =>
                        n === index ? { ...i, kgAmount: e.target.value } : i))}
                    />
                  </label>
                ) : (
                  <strong>{price === null ? "—" : fmt(lineTotal)}</strong>
                )}
                  <button
                    className="icon-btn"
                    aria-label={estimating ? "Remove from estimate" : "Remove from sale"}
                    onClick={() =>
                      setItems(items.filter((_, i) => i !== index))
                    }
                  >
                    <Trash2 size={16} />
                  </button>
              </div>
            );
          })}
          {!items.length && (
            <Empty
              icon={ShoppingCart}
              title={estimating ? "Start an estimate" : "Your cart is empty"}
              text={estimating ? "Choose products to calculate the price." : "Search products and add items to cart."}
            />
          )}
        </div>
        <div className="cart-totals">
          <p>
            <span>{estimating && !discountCents ? "Estimated total" : "Subtotal"}</span>
            <b>{invalidPrice || invalidWeight ? "—" : fmt(subtotal)}</b>
          </p>
          {can("discount") && (
            <p>
              <label htmlFor="discount">Discount</label>
              <span className="inline-amount">
                <input
                  id="discount"
                  max={percent ? 100 : subtotal / 100}
                  type="number"
                  min="0"
                  step=".01"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
                <select
                  aria-label="Discount type"
                  value={percent ? "percent" : "amount"}
                  onChange={(e) => {
                    setPercent(e.target.value === "percent");
                    setDiscount("0");
                  }}
                >
                  <option value="percent">%</option>
                  <option value="amount">{d.settings.currency}</option>
                </select>
              </span>
            </p>
          )}
          {(!estimating || (items.length > 0 && discountCents > 0)) && (
            <p className="pos-total">
              <span>{estimating ? "Estimated total" : "Total Amount"}</span>
              <b>{invalidPrice || invalidWeight ? "—" : fmt(total)}</b>
            </p>
          )}
          {invalidPrice && <p className="shop-price-error" role="alert">Enter a positive wholesale price below Normal, with up to two decimal places.</p>}
          {invalidPiece && <p className="shop-price-error" role="alert">Enter a whole number for products sold by the piece.</p>}
          {!invalidPrice && invalidWeight && <p className="shop-price-error" role="alert">Enter a positive weight (up to 3 decimals) or amount (up to 2 decimals) for at least 1 gram.</p>}
          {estimating && <p className="estimate-note">Temporary only · No sale, payment or stock change</p>}
          <Button
            kind="primary"
            className="full process-sale"
            disabled={invalid}
            title="F9"
            onClick={estimating ? previewEstimate : beginPayment}
          >
            {estimating ? <><FileText size={20}/> Preview estimate</> : <><CreditCard size={21} /> Process Sale</>} <ArrowRight size={17} />
          </Button>
        </div>
      </section>
      {estimate && <Invoice kind="estimate" estimate={estimate} onClose={()=>setEstimate(null)}
        onDone={()=>{setEstimate(null);clearCart();setSearch("");setCategory("")}}/>}
      {!estimating && paying && (
        <Modal
          title="Process Sale"
          onClose={() => {
            if (!busy) setPaying(false);
          }}
        >
          <div className="cart-totals pos-payment">
            <p>
              <span>
                {customer?.name || "Walk-in customer"}{shopSale && " · Shop pricing"}
              </span>
              <b>{fmt(subtotal)}</b>
            </p>
            {discountCents > 0 && (
              <p>
                <span>Discount</span>
                <b>−{fmt(discountCents)}</b>
              </p>
            )}
            <p className="grand-total">
              <span>Total</span>
              <strong>{fmt(total)}</strong>
            </p>
            <div className="payment-choice">
              <button
                aria-pressed={due === 0}
                onClick={() => setPayment({ ...payment, amount: total / 100 })}
              >
                Pay in full
              </button>
              <button
                aria-pressed={due > 0}
                disabled={total <= 0}
                onClick={() => setPayment({ ...payment, amount: 0 })}
              >
                Udhaar / Partial
              </button>
            </div>
            {due > 0 && !customer && (
              <div className="credit-choice">
                <p>Select a customer in the cart before recording Udhaar.</p>
                <Button onClick={() => setPaying(false)}>
                  Choose customer
                </Button>
                {can("parties") && (
                  <Button
                    onClick={() => {
                      setPaying(false);
                      setAddingCustomer(true);
                    }}
                  >
                    Add customer
                  </Button>
                )}
              </div>
            )}
            {paid > 0 && (
              <AccountFields values={payment} setValues={setPayment} />
            )}
            <Field label="Amount paid">
              <input
                type="number"
                min="0"
                step=".01"
                max={total / 100}
                value={payment.amount}
                onChange={(e) =>
                  setPayment({ ...payment, amount: e.target.value })
                }
              />
            </Field>
            <p className="due">
              <span>
                {due > 0 && customer
                  ? "Udhaar · " + customer.name
                  : "Balance due"}
              </span>
              <b>{fmt(due)}</b>
            </p>
            {paymentError && !(due > 0 && !customer) && (
              <div className="error" role="alert">
                {paymentError}
              </div>
            )}
            <Button
              kind="primary"
              className="full checkout"
              disabled={invalid || Boolean(paymentError)}
              onClick={checkout}
            >
              <CheckCircle2 size={19} />
              Complete sale <kbd>F9</kbd>
            </Button>
          </div>
        </Modal>
      )}
      {addingCustomer && (
        <MasterEditor
          entity="customer"
          record={{}}
          onClose={() => setAddingCustomer(false)}
          onSaved={(id: number) => {
            chooseCustomer(String(id));
            setAddingCustomer(false);
          }}
        />
      )}
      {invoice && (
        <Invoice
          id={invoice}
          onClose={() => setInvoice(null)}
          onDone={() => {
            setInvoice(null);
            setSearch("");
            setCategory("");
            requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".pos-search input")?.focus());
          }}
        />
      )}
    </div>
  );
}
function Invoice({ id, onClose, onDone, kind = "sale", estimate }: any) {
  const { data: d, run, fail, busy } = useApp();
  const quoting = kind === "estimate";
  const salePrinter = kind === "sale" && d.settings.salesPrinterFallback === "default";
  const printerLabel = d.settings.printerName || (salePrinter ? "Windows default printer" : "Windows print dialog");
  const bill = !quoting && (kind === "purchase" ? d.purchases : d.sales).find((row: Row) => row.id === id);
  const paper = useRef<HTMLIFrameElement>(null);
  const [localPrint, setLocalPrint] = useState(false);
  const [format, setFormat] = useState(d.settings.paperSize || "A4"),
    [html, setHtml] = useState("");
  useEffect(() => {
    let current = true;
    setHtml("");
    setLocalPrint(false);
    const preview = quoting
      ? call("estimate", {...estimate,format,operation:"preview"})
          .catch(async (error: Error) => {
            if (!/unknown operation/i.test(error.message)) throw error;
            const {cartPreview} = await import("./estimate-preview");
            if (current) setLocalPrint(true);
            return cartPreview(estimate, d, format);
          })
      : call("invoice", { id, format, kind });
    preview
      .then((value) => {
        if (current) setHtml(value);
      })
      .catch((e: any) => {
        if (current) fail(e.message);
      });
    return () => {
      current = false;
    };
  }, [id, format, kind, estimate, quoting]);
  function output(operation:"pdf"|"print") {
    if (quoting && localPrint) {
      paper.current?.contentWindow?.print();
      return;
    }
    const message = operation==="pdf" ? "PDF saved" : quoting ? "Estimate sent to printer" : "Invoice sent to printer";
    return run(quoting ? "estimate" : "print",
      quoting ? {...estimate,format,operation} : {id,format,kind,operation}, message).catch(()=>{});
  }
  return (
    <Modal title={quoting ? "Estimate preview" : kind === "purchase" ? "Purchase preview" : "Invoice preview"}
      className={`invoice-window sale-preview${quoting ? " estimate-preview" : ""}`}
      icon={FileText}
      description={quoting ? "Temporary estimate. Close to edit or choose Done to clear it. No sale, payment or stock change." :
        bill && (kind === "purchase"
          ? `${bill.number} · ${bill.supplier?.name || "No supplier"} · ${date(bill.createdAt)}`
          : `Invoice ${bill.number} · ${bill.customer?.name || "Walk-in customer"} · ${date(bill.createdAt)}`)}
      onClose={onClose} wide>
      <div className="page-toolbar">
        <h3><Ruler /> Paper size</h3>
        <select
          className="compact"
          aria-label={quoting ? "Estimate paper size" : "Invoice paper size"}
          value={format}
          onChange={(e) => setFormat(e.target.value)}
        >
          <PaperOptions />
        </select>
        <h3><Printer /> Printer</h3>
        <span className="muted printer-summary">
          {localPrint ? "Windows print dialog" : <>{printerLabel} ·{" "}
          {d.settings.printCopies || 1}{" "}
          {Number(d.settings.printCopies || 1) === 1 ? "copy" : "copies"}
          {kind === "sale" && " · Single-sided"}</>}
        </span>
        <span className="toolbar-spacer" />
        <Button
          disabled={busy || !html}
          onClick={()=>output("pdf")}
        >
          <Download size={16} />
          Save PDF
        </Button>
        <Button
          kind="primary"
          disabled={busy || !html}
          onClick={()=>output("print")}
        >
          <Printer size={16} />
          Print
        </Button>
        {onDone && (
          <Button disabled={busy} onClick={onDone}>
            <Check size={16} /> Done
          </Button>
        )}
        {localPrint && <p className="estimate-print-tip">For a PDF, select Microsoft Print to PDF in the print dialog, then choose a file name.</p>}
      </div>
      <div
        className="invoice-paper"
        style={{
          maxWidth:
            format === "A4"
              ? "100%"
              : format === "A5"
                ? "148mm"
                : Number(format) * 4,
        }}
      >
        {html && (
          <iframe
            key={format}
            title="Invoice"
            ref={paper}
            sandbox={localPrint ? "allow-same-origin allow-modals" : "allow-same-origin"}
            srcDoc={html}
            onLoad={async event => {
              const frame = event.currentTarget;
              const doc = frame.contentDocument;
              if (!doc?.querySelector("main")) return;
              await fitPrintLayout(doc, format);
              // Fit the preview inside the document's scrollbars without changing the print size.
              const available = doc.documentElement.clientWidth;
              if (available && doc.body?.offsetWidth)
                doc.body.style.zoom = String(Math.min(1, (available - 1) / doc.body.offsetWidth));
            }}
          />
        )}
      </div>
    </Modal>
  );
}
function SalesHistory({
  onReturn,
  onView,
  onPrint,
}: {
  onReturn: (sale: Row) => void;
  onView: (sale: Row) => void;
  onPrint: (id: number) => void;
}) {
  const { data: d, fmt, setPage, can, run, busy } = useApp();
  const admin = d.user.role === "Admin";
  const [pending, setPending] = useState<Row | null>(null);
  const [deleted, setDeleted] = useState(false);
  async function changeHistory(sale: Row, remove: boolean) {
    try {
      await run(
        remove ? "deleteSale" : "restoreSale",
        { id: sale.id, number: sale.number },
        remove ? "Sale removed from history" : "Sale restored",
      );
      return true;
    } catch {
      return false;
    }
  }
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const names = new Map<number, string>(
    d.users.map((u: Row) => [u.id, u.name]),
  );
  const net = (sale: Row) => sale.total - sum(sale.returns, "total");
  const paymentStatus = (sale: Row) => {
    if (sale.returns.length && !canReturn(sale)) return "Returned";
    if (sale.outstanding <= 0) return "Paid";
    return sale.outstanding < net(sale) ? "Partial" : "Unpaid";
  };
  const start = new Date();
  if (period === "week") start.setDate(start.getDate() - 6);
  if (period === "month") start.setDate(1);
  const lower =
    period === "custom" ? from : period === "all" ? "" : date(start);
  const upper = period === "custom" ? to : period === "all" ? "" : TODAY();
  const invalid = Boolean(lower && upper && lower > upper);
  const text = query.trim().toLowerCase();
  const filtered = Boolean(query || status || period !== "all");
  const [pageNumber, changePage] = useState(0);
  const [result, setResult] = useState<Row | null>(null);
  const [index, setIndex] = useState<Row | null>(null);
  const {fail} = useApp();
  const needsIndex = d.salesPage && (deleted || (filtered && d.salesPage.count > d.salesPage.pageSize));
  const indexed = index?.revision === d.sales ? index?.sales : undefined;
  const remote = !deleted && !filtered && d.salesPage;
  useEffect(()=>{
    if (!remote) changePage(0);
    if (!needsIndex && (!remote || !pageNumber)) return;
    if (needsIndex && indexed) return;
    let active = true;
    call("history",needsIndex ? {kind:"sale"} : {kind:"salesPage",page:pageNumber})
      .then(response=>{
        if (!active) return;
        const next = {...response,revision:d.sales};
        if (needsIndex) setIndex(next);
        else setResult(next);
      }).catch(error=>{if(active){changePage(0);fail(error.message)}});
    return ()=>{active=false};
  },[d.sales,needsIndex,indexed,remote,pageNumber,fail]);
  const visible = remote && pageNumber && result?.revision===d.sales ? result : d;
  const summary = remote ? visible.salesPage : null;
  const source = needsIndex ? indexed ?? [] : visible.sales;
  const rows: Row[] = source.filter((sale: Row) => {
    if (Boolean(sale.deletedAt) !== (admin && deleted)) return false;
    const day = lower || upper ? date(sale.createdAt) : "";
    if ((lower && day < lower) || (upper && day > upper)) return false;
    if (status === "Returned") {
      if (!sale.returns.length) return false;
    } else if (status === "FullReturn") {
      if (paymentStatus(sale) !== "Returned") return false;
    } else if (status === "PartialReturn") {
      if (!sale.returns.length || !canReturn(sale)) return false;
    } else if (status && paymentStatus(sale) !== status) return false;
    return (
      !text ||
      [
        sale.number,
        sale.customer?.name || "Walk-in customer",
        names.get(sale.userId),
        ...sale.items.map((i: Row) => i.description),
      ]
        .join(" ")
        .toLowerCase()
        .includes(text)
    );
  });
  const total = summary?.total ?? rows.reduce((n, sale) => n + net(sale), 0);
  const due = summary?.due ?? sum(rows, "outstanding");
  const reset = () => {
    setQuery("");
    setStatus("");
    setPeriod("all");
    setFrom("");
    setTo("");
  };
  const cards = [
    { label: "Invoices", value: (summary?.count ?? rows.length).toLocaleString(), icon: Receipt },
    { label: "Net sales", value: fmt(total), icon: ChartNoAxesColumn },
    { label: "Collected", value: fmt(total - due), icon: Wallet },
    { label: "Outstanding", value: fmt(due), icon: Clock },
  ];
  return (
    <div className="sales-history">
      <header className="history-banner">
        <h1>Sales History</h1>
        <div className="history-controls">
          {admin && (
            <Button
              onClick={() => {
                reset();
                setDeleted(!deleted);
              }}
            >
              {deleted ? "Back to sales" : "Deleted sales"}
            </Button>
          )}
          <Button kind="primary" onClick={() => setPage("Point of Sale")}>
            <Plus size={18} /> New Sale
          </Button>
        </div>
      </header>
      {needsIndex && !indexed ? <p role="status" className="pad">Loading invoice search…</p> : <StoreMetrics cards={cards} />}
      <section className="history-list card">
        <div className="history-tools">
          <h2>
            <Receipt /> {deleted ? "Deleted sales" : "Sales invoices"}
          </h2>
          <div className="history-controls">
            <SearchBox
              value={query}
              onChange={setQuery}
              aria-label="Search sales"
              placeholder="Invoice, customer, product or cashier…"
            />
            <select
              aria-label="Payment status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              <option>Paid</option>
              <option>Partial</option>
              <option>Unpaid</option>
              <option value="Returned">With returns</option>
              <option value="FullReturn">Fully returned</option>
              <option value="PartialReturn">Partially returned</option>
            </select>
            <label className="period-control">
              <CalendarDays size={17} />
              <select
                aria-label="Invoice period"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
              >
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="week">Last 7 days</option>
                <option value="month">This month</option>
                <option value="custom">Custom dates</option>
              </select>
            </label>
            {filtered && (
              <button className="link" onClick={reset}>
                Reset
              </button>
            )}
          </div>
        </div>
        {period === "custom" && (
          <div className="history-dates">
            <label>
              From{" "}
              <input
                type="date"
                aria-label="From date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              To{" "}
              <input
                type="date"
                aria-label="To date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </div>
        )}
        {!(needsIndex && !indexed) && <Table
          rows={rows}
          remote={summary && {...summary,changePage}}
          perPage={summary?.pageSize}
          key={JSON.stringify([query, status, period, from, to, deleted])}
          onRow={onView}
          columns={[
            {
              key: "number",
              label: "Invoice",
              className: "mono",
              render: (r: Row) => <b>{r.number}</b>,
            },
            {
              key: "createdAt",
              label: "Date & time",
              render: (r: Row) => (
                <>
                  {new Date(r.createdAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                  <small>{time(r.createdAt)}</small>
                </>
              ),
            },
            {
              key: "customer",
              label: "Customer",
              render: (r: Row) => (
                <>
                  <b>{r.customer?.name || "Walk-in customer"}</b>
                  <small>{r.mode}</small>
                </>
              ),
            },
            ...(names.size
              ? [
                  {
                    key: "userId",
                    label: "Sold by",
                    render: (r: Row) => names.get(r.userId) || r.userId,
                  },
                ]
              : []),
            {
              key: "total",
              label: "Net total",
              className: "history-money",
              render: (r: Row) => fmt(net(r)),
            },
            {
              key: "outstanding",
              label: "Due",
              className: "history-money",
              render: (r: Row) =>
                r.outstanding ? <b>{fmt(r.outstanding)}</b> : "—",
            },
            {
              key: "status",
              label: "Status",
              render: (r: Row) => (
                <>
                  <span className={"payment-state " + paymentStatus(r)}>
                    {paymentStatus(r)}
                  </span>
                  {r.returns.length > 0 && canReturn(r) && (
                    <small className="partial-return">Partial return</small>
                  )}
                </>
              ),
            },
          ]}
          actions={(sale: Row) => (
            <>
              {!deleted && can("returns") && canReturn(sale) && (
                <Button kind="small" onClick={() => onReturn(sale)}>
                  Return
                </Button>
              )}
              <Button kind="small" onClick={() => onView(sale)}>
                View
              </Button>
              <button
                className="icon-btn"
                title="Invoice preview and print"
                aria-label={"Print " + sale.number}
                onClick={() => onPrint(sale.id)}
              >
                <Printer size={17} />
              </button>
              {admin &&
                (deleted ? (
                  <Button
                    kind="small"
                    disabled={busy}
                    onClick={() => changeHistory(sale, false)}
                  >
                    Restore
                  </Button>
                ) : (
                  <Button kind="small danger" onClick={() => setPending(sale)}>
                    Delete
                  </Button>
                ))}
            </>
          )}
          empty={{
            icon: Receipt,
            title: invalid
              ? "Check the date range"
              : filtered
                ? "No matching invoices"
                : deleted
                  ? "No deleted sales"
                  : "No sales yet",
            text: invalid
              ? "The start date must be on or before the end date."
              : filtered
                ? "Try another search or reset your filters."
                : deleted
                  ? "Deleted invoices can be restored here."
                  : "Completed sales will appear here.",
          }}
        />}
      </section>
      {admin && pending && (
        <Modal
          title="Delete sale from history?"
          onClose={() => setPending(null)}
        >
          <div className="summary-strip">
            <span>
              Invoice<strong>{pending.number}</strong>
            </span>
            <span>
              Net total<strong>{fmt(net(pending))}</strong>
            </span>
            <span>
              Due<strong>{fmt(pending.outstanding)}</strong>
            </span>
          </div>
          <p>
            This hides the invoice from Sales History and recent sales. Stock,
            payments, Udhaar and financial reports stay unchanged. You can
            restore it from Deleted sales.
          </p>
          <div className="form-actions">
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button
              kind="primary"
              disabled={busy}
              onClick={async () => {
                if (await changeHistory(pending, true)) setPending(null);
              }}
            >
              Delete sale
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Transactions({ kind }: any) {
  const [savedPurchase, setSavedPurchase] = useState<Row | null>(null);
  const { data: d, fmt, run, can, busy } = useApp(),
    [filter, setFilter] = useState(""),
    [search, setSearch] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [show, setShow] = useState(false),
    [selected, setDetail] = useState<Row | null>(null),
    [invoice, setInvoice] = useState<number | null>(null),
    [ret, setRet] = useState<Row | null>(null);
  const isSale = kind === "sale";
  const selection = selected;
  // History archives leave supplier statements, stock and financial reports intact.
  const archived = new Set<string>((d.settings.archivedPurchaseNumbers || "").split("\n"));
  const purchaseHistory: Row[] = isSale ? [] : d.purchases.filter((r: Row) => !archived.has(r.number));
  const base: Row[] = purchaseHistory.filter(
        (r: Row) =>
          [
            r.number,
            r.supplier?.name,
            ...r.items.map((i: Row) => i.description),
          ]
            .join(" ")
            .toLowerCase()
            .includes(search.trim().toLowerCase()) &&
          (!from || date(r.createdAt) >= from) &&
          (!to || date(r.createdAt) <= to),
      );
  const received = base.filter((r) => r.status === "RECEIVED");
  const net = (r: Row) => r.total - sum(r.returns, "total");
  const rows =
    filter === "due"
      ? received.filter((r) => r.outstanding > 0)
      : filter
        ? base.filter((r) => r.status === filter)
        : base;
  return (
    <>
      {isSale ? (
        <SalesHistory
          onReturn={setRet}
          onView={setDetail}
          onPrint={setInvoice}
        />
      ) : (
        <div className="operations purchases-view">
          <header className="ops-title">
            <h1>Purchases</h1>
            <Button kind="primary" onClick={() => setShow(true)}>
              <Plus size={17} />
              New purchase
            </Button>
          </header>
          {savedPurchase && <div className="purchase-saved" role="status">
            <CheckCircle2 size={19} /> {savedPurchase.number} saved
            <Button kind="small" onClick={()=>setInvoice(savedPurchase.id)}><Printer size={16}/>View, print or save PDF</Button>
            <button className="icon-btn" aria-label="Dismiss purchase confirmation" onClick={()=>setSavedPurchase(null)}><X size={17}/></button>
          </div>}
          <div className="purchase-summary">
            <button
              aria-pressed={filter === "RECEIVED"}
              onClick={() => setFilter(filter === "RECEIVED" ? "" : "RECEIVED")}
            >
              <ShoppingBag />
              <span>
                Received after returns
                <strong>{fmt(received.reduce((n, r) => n + net(r), 0))}</strong>
              </span>
            </button>
            <button
              aria-pressed={filter === "ORDERED"}
              onClick={() => setFilter(filter === "ORDERED" ? "" : "ORDERED")}
            >
              <Truck />
              <span>
                Awaiting delivery
                <strong>{base.length - received.length}</strong>
              </span>
            </button>
            <button
              aria-pressed={filter === "due"}
              onClick={() => setFilter(filter === "due" ? "" : "due")}
            >
              <Wallet />
              <span>
                Supplier invoices due
                <strong>{fmt(sum(received, "outstanding"))}</strong>
              </span>
            </button>
          </div>
          <section className="history-list card">
            <div className="catalog-tabs">
              {[
                ["", "All purchases"],
                ["ORDERED", "Pending"],
                ["RECEIVED", "Received"],
                ["due", "Outstanding"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={key === filter}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="history-controls catalog-filters">
              <SearchBox
                value={search}
                onChange={setSearch}
                aria-label="Search purchases"
                placeholder="Search supplier, product or invoice…"
              />
              <label>
                From:
                <input
                  aria-label="From date"
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label>
                To:
                <input
                  aria-label="To date"
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
              {(search || filter || from || to) && (
                <button
                  className="link"
                  onClick={() => {
                    setSearch("");
                    setFilter("");
                    setFrom("");
                    setTo("");
                  }}
                >
                  Reset
                </button>
              )}
            </div>
            <Table
              key={JSON.stringify([filter, search, from, to])}
              rows={rows}
              onRow={setDetail}
              columns={[
                {
                  key: "supplier",
                  label: "Supplier",
                  render: (r: Row) => (
                    <div className="cell-with-icon">
                      <span className="product-icon">
                        <Building2 size={18} />
                      </span>
                      <div>
                        <b>{r.supplier?.name || "No supplier"}</b>
                        <small>{r.number}</small>
                      </div>
                    </div>
                  ),
                },
                {
                  key: "createdAt",
                  label: "Created",
                  render: (r: Row) => (
                    <>
                      {date(r.createdAt)}
                      <small>
                        {r.items.length}{" "}
                        {r.items.length === 1 ? "item" : "items"}
                      </small>
                    </>
                  ),
                },
                {
                  key: "status",
                  label: "Delivery",
                  render: (r: Row) =>
                    r.status === "ORDERED" ? (
                      <span className="payment-state Partial">Pending</span>
                    ) : (
                      <>
                        <span className="payment-state">Received</span>
                        <small>{date(r.receivedAt)}</small>
                      </>
                    ),
                },
                {
                  key: "total",
                  label: "Net total",
                  className: "mono",
                  render: (r: Row) => fmt(net(r)),
                },
                {
                  key: "outstanding",
                  label: "Due",
                  className: "mono",
                  render: (r: Row) =>
                    r.status === "ORDERED" ? (
                      "—"
                    ) : r.outstanding ? (
                      <span className="negative">{fmt(r.outstanding)}</span>
                    ) : (
                      <span className="positive">Paid</span>
                    ),
                },
              ]}
              actions={(r: Row) => (
                <>
                  <Button kind="small" onClick={() => setDetail(r)}>
                    View
                  </Button>
                  {r.status === "ORDERED" && (
                    <Button
                      kind="primary"
                      disabled={busy}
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
                icon: Truck,
                title:
                  from && to && from > to
                    ? "Check your date range"
                    : purchaseHistory.length
                      ? "No matching purchases"
                      : "No purchases yet",
                text: purchaseHistory.length
                  ? "Change the dates or reset your filters."
                  : "Record a purchase to restock your shelves.",
              }}
            />
          </section>
        </div>
      )}
      {show && <PurchaseForm onClose={() => setShow(false)} onSaved={setSavedPurchase} />}
      {selection && <HistoryScope kind={kind} id={selection.id} onClose={()=>setDetail(null)}>
        <InvoiceRecord fallback={selection}>{(detail:Row) => (
        <Modal wide title={`${isSale ? "Sales invoice" : detail.status === "ORDERED" ? "Purchase order" : "Purchase bill"} · ${detail.number}`} onClose={() => setDetail(null)}
          className="invoice-window sale-details"
          icon={isSale ? Receipt : Truck}
          description={isSale ? `${detail.customer?.name || "Walk-in customer"} · ${date(detail.createdAt)} · ${detail.mode}` :
            `${detail.supplier?.name || "No supplier"} · Created ${date(detail.createdAt)} · ${detail.status === "ORDERED" ? "Pending delivery" : "Received " + date(detail.receivedAt)}`}>
          <InvoiceDetails detail={detail} isSale={isSale} statement />
          <div className="form-actions">
            {can("returns") &&
              detail.status !== "ORDERED" &&
              canReturn(detail) && (
                <>
                  {isSale && <Button
                    onClick={() => {
                      setRet({ ...detail, exchange: true });
                      setDetail(null);
                    }}
                  >
                    <ArrowLeftRight size={16} /> Exchange
                  </Button>}
                  <Button
                    onClick={() => {
                      setRet(detail);
                      setDetail(null);
                    }}
                  >
                    <RefreshCw size={16} /> Return items
                  </Button>
                </>
              )}
              <Button
                kind="primary"
                onClick={() => {
                  setInvoice(detail.id);
                  setDetail(null);
                }}
              >
                <Printer size={16} />
                {isSale ? "Invoice & print" : "Print / PDF"}
              </Button>
          </div>
        </Modal>
        )}</InvoiceRecord>
      </HistoryScope>}
      {invoice && <Invoice id={invoice} kind={kind} onClose={() => setInvoice(null)} />}
      {ret && (
        <ReturnForm
          invoice={ret}
          onRecorded={() => {
            if (isSale && !ret.exchange) setInvoice(ret.id);
          }}
          kind={kind}
          onClose={() => setRet(null)}
        />
      )}
    </>
  );
}
function ShadeFields({value, change}:{value:Row;change:(patch:Row)=>void}) {
  const {data:d}=useApp();
  const list=React.useId();
  const palette:Record<string,string>={"sky blue":"#87ceeb",white:"#ffffff",black:"#151515",red:"#d42030",green:"#228b22",blue:"#155ed1",yellow:"#ffdc30",cream:"#fffdd0",grey:"#808080",gray:"#808080",pink:"#ffc0cb",brown:"#865439",orange:"#ff8c00",purple:"#783eaa"};
  const names=new Map(Object.entries(palette).map(([k,v])=>[k.replace(/\b\w/g,c=>c.toUpperCase()),v]));
  for(const p of d.products) if(p.colour) names.set(p.colour,p.swatch||palette[normal(p.colour)]||"");
  return <div className="shade-fields">
    <Field label="Colour"><input list={list} value={value.colour || ""} maxLength={80} placeholder="e.g. Sky Blue" onChange={e=>{
      const colour=e.target.value;
      change({colour,swatch:names.get(colour)||palette[normal(colour)]||""});
    }}/></Field>
    <datalist id={list}>{[...names.keys()].map(name=><option key={name} value={name}/>)}</datalist>
    <Field label="Shade code"><input placeholder="e.g. 103" value={value.shadeCode||""} maxLength={40} onChange={e=>change({shadeCode:e.target.value})}/></Field>
    <Field label="Preview"><input type="color" title="Choose an approximate display colour" value={value.swatch||"#e6ebf5"} onChange={e=>change({swatch:e.target.value})}/></Field>
  </div>
}
function ShadeDot({product}:{product:Row}){
  return product.swatch && (product.colour||product.shadeCode) ? <i className="shade-dot" aria-hidden="true" style={{backgroundColor:product.swatch}}/> : null;
}
function PurchaseProductForm({supplier,onSaved,onClose}:any){
  const {data:d,run,busy,fmt}=useApp();
  const [categoryId,setCategory]=useState("");
  const [name,setName]=useState("");
  const [brandName,setBrand]=useState(supplier.brand?.name||"");
  const [shadeInput,setShade]=useState<Row>({});
  const hideShade=hidesShadeFields(d.categories,categoryId);
  const shade=hideShade ? {} : shadeInput;
  const [entries,setEntries]=useState<Record<string,Row>>({});
  const [extra,setExtra]=useState(0);
  const [error,setError]=useState("");
  const categoryName=d.categories.find((c:Row)=>c.id===+categoryId)?.name;
  const perPiece=pricedByPiece(categoryName);
  const perKg=pricedByKg(categoryName);
  const perFoot=normal(categoryName)==="patta regmal";
  const presets=categorySizes(categoryName);
  const flexible=!fixedSizes(categoryName).length;
  const matching=d.products.find((p:Row)=>p.categoryId===+categoryId && normal(p.name)===normal(name) && normal(p.brand?.name)===normal(brandName) && sameShade(p,shade));
  const knownShades=d.products.filter((p:Row)=>p.categoryId===+categoryId && normal(p.name)===normal(name) && normal(p.brand?.name)===normal(brandName) && (p.colour||p.shadeCode));
  const existing:Row[]=matching ? d.variants.filter((v:Row)=>v.productId===matching.id && v.active) : [];
  const sizes=[...presets];
  if(flexible)for(const v of existing)
    if(!sizes.some(label=>normal(label)===normal(v.packageSize))) sizes.push(v.packageSize);
  const labels=[...sizes,...Array.from({length:extra+(sizes.length?0:1)},()=>"")];
  const keyFor=(index:number)=>sizes[index]?"size:"+normal(sizes[index]):"custom:"+(index-sizes.length);
  const unitFor=(symbol:string)=>d.units.find((u:Row)=>u.symbol===symbol)?.id??d.units[0]?.id;
  const packs:Row[]=labels.map((size,index)=>{
    const input=entries[keyFor(index)]??{};
    const packageSize=size||input.packageSize||"";
    const old=existing.find(v=>normal(v.packageSize)===normal(packageSize));
    const defaults=packDefaults(packageSize,categoryName);
    const unitId=old?.unitId??input.unitId??unitFor(defaults.symbol);
    const symbol=d.units.find((u:Row)=>u.id===+unitId)?.symbol;
    const editable=!old && defaults.capacity==="" && symbol!=="balti" && symbol!=="pc";
    return {packageSize,quantity:input.quantity??"",wholesale:input.wholesale??"",
      unitId,editable,symbol,
      capacity:old?old.capacity/1000:editable?(input.capacity??purchaseCapacity(packageSize,symbol)):(defaults.capacity||1),
      cost:input.cost??(old?old.cost/100:""),retail:old?old.retail/100:input.retail??"",
      old,locked:!!old || (!!size && defaults.measured && d.units.some((u:Row)=>u.symbol===defaults.symbol))};
  });
  function update(index:number,key:string,value:string){
    const id=keyFor(index);
    setEntries(prev=>{
      const entry={...prev[id],[key]:value};
      if(key==="packageSize"){delete entry.unitId}
      if(key==="packageSize" || key==="unitId") delete entry.capacity;
      return {...prev,[id]:entry};
    });
  }
  const selected=packs.filter(p=>+p.quantity>0);
  const total=selected.reduce((sum,p)=>sum+previewAmount(+p.cost*100,+p.quantity),0);
  return <Modal wide title="New product" description={"Supplier · "+supplier.name} onClose={onClose}>
    <form className="purchase-product-form" onSubmit={async e=>{
      e.preventDefault();
      if(busy||!selected.length)return;
      setError("");
      try{
        const result=await run("saveMaster",{entity:"purchaseProduct",values:{categoryId,name,brandName,...shade,
          packs:selected.map(({old,locked,editable,symbol,...p})=>({...p,wholesale:old?undefined:p.wholesale||undefined}))}},"Added to purchase");
        onSaved(result.id,result);
      }catch(err:any){setError(err.message)}
    }}>
      <div className="purchase-fields">
        <Field label="Category"><select required data-first-field value={categoryId} onChange={e=>{
          setCategory(e.target.value);
          if (hidesShadeFields(d.categories, e.target.value)) setShade({});
          setEntries({});
          setExtra(0);
          setError("");
        }}>
          <option value="" disabled>Select category</option>{d.categories.map((c:Row)=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select></Field>
        <Field label="Product name"><input required list="paint-names" maxLength={250} value={name} placeholder="Enter product name" onChange={e=>setName(e.target.value)}/></Field>
        <Field label="Brand name"><input list="paint-brands" maxLength={250} value={brandName} placeholder="Enter brand name" onChange={e=>setBrand(e.target.value)}/></Field>
        <datalist id="paint-brands">{d.brands.map((b:Row)=><option key={b.id} value={b.name}/>)}</datalist>
        <datalist id="paint-names">{[...new Set<string>(d.products.filter((p:Row)=>p.categoryId===+categoryId).map((p:Row)=>p.name))].map(n=><option key={n} value={n}/>)}</datalist>
        {!hideShade && !!knownShades.length && <div className="known-shades">{knownShades.map((p:Row)=>
          <button type="button" key={p.id} aria-pressed={matching?.id===p.id} onClick={()=>setShade({colour:p.colour,shadeCode:p.shadeCode,swatch:p.swatch})}>
            <ShadeDot product={p}/>{[p.colour,p.shadeCode].filter(Boolean).join(" · ")}
          </button>)}<button type="button" onClick={()=>setShade({})}>New shade</button></div>}
        {!hideShade && <ShadeFields value={shade} change={patch=>setShade({...shade,...patch})}/>}
      </div>
      {categoryId && <div className="pack-entry">
        <b>{perKg?"Enter the weight in kg and prices per kg. For 500 g, enter 0.5.":perPiece?"Enter the number of pieces and both prices per piece.":perFoot?"Enter the total length in feet and both prices per foot.":sizes.length?"Enter quantity for the sizes you’re buying":"Pack details"}</b>
        <div className="pack-row pack-head"><span>Pack size</span><span>{perKg?"Weight (kg)":perPiece?"Pieces":perFoot?"Feet":"Quantity"}</span><span>Unit</span><span>{perKg?"Cost / kg":perPiece?"Cost / pc":perFoot?"Cost / ft":"Purchase price"}</span><span>{perKg?"Sale / kg":perPiece?"Sale / pc":perFoot?"Sale / ft":"Selling price"}</span></div>
        {packs.map((p,index)=>{
          const size=sizes[index]||"";
          const label=(text:string)=>[size||"Custom "+(index-sizes.length+1),text].join(" ");
          const input=(key:string,title:string,step:string)=><input aria-label={label(title)} type="number" step={step} min="0" required={+p.quantity>0}
            placeholder={key==="quantity"?"0":"—"} value={p[key]} readOnly={(key==="retail"&&!!p.old)} onChange={e=>update(index,key,e.target.value)}/>;
          return <div key={keyFor(index)} className={"pack-row"+(+p.quantity>0?" chosen":"")}>
            {size?<strong>{size}{p.old&&<small>Existing</small>}</strong>:<input aria-label={label("pack size")} required={+p.quantity>0} placeholder="Enter size" maxLength={250} value={p.packageSize} onChange={e=>update(index,"packageSize",e.target.value)}/>}
            {input("quantity","quantity",perPiece || p.symbol==="pc"?"1":".001")}
            <select aria-label={label("unit")} disabled={p.locked} value={p.unitId} onChange={e=>update(index,"unitId",e.target.value)}>
              {d.units.map((u:Row)=><option key={u.id} value={u.id}>{u.symbol}</option>)}
            </select>
            {input("cost","purchase price",".01")}
            {input("retail","selling price",".01")}
          </div>
        })}
      </div>}
      {categoryId && flexible && <div className="pack-custom">
        {packs.length<12 && <button type="button" onClick={()=>setExtra(n=>n+1)}><Plus size={15}/> Add size</button>}
        {extra>0 && <button type="button" onClick={()=>{
          const id=keyFor(packs.length-1);
          setEntries(prev=>{const next={...prev};delete next[id];return next});
          setExtra(n=>n-1);
        }}>Remove last custom size</button>}
      </div>}
      {selected.some(p=>p.editable) && <div className="pack-extra">
        <small>Amount per pack for stock conversions · Adjust if the label differs.</small>
        <div className="purchase-fields">{packs.map((p,index)=>+p.quantity>0 && p.editable &&
          <Field key={index} label={p.packageSize+" ("+p.symbol+")"}>
            <input type="number" required min="0.001" step="0.001" value={p.capacity}
              onChange={e=>update(index,"capacity",e.target.value)}/>
          </Field>)}</div>
      </div>}
      {selected.some(p=>!p.old)&&<details className="pack-extra"><summary>Wholesale prices (optional)</summary>
        <small>Enter a price below the selling price or leave it blank to set it in the Shop cart.</small>
        <div className="purchase-fields">{packs.map((p,index)=>+p.quantity>0&&!p.old?<Field key={index} label={p.packageSize+" wholesale price"}><input type="number" step=".01" min="0" placeholder="Set in cart" value={p.wholesale??""} onChange={e=>update(index,"wholesale",e.target.value)}/></Field>:null)}</div>
      </details>}
      {error&&<p role="alert" className="shade-error">{error}</p>}
      <div className="pack-footer"><div className="total-banner">Purchase subtotal<strong aria-live="polite">{fmt(total)}</strong></div>
      <div className="form-actions"><Button type="button" onClick={onClose}>Cancel</Button><Button kind="primary" type="submit" disabled={busy||!selected.length}><Plus size={17}/>Add to purchase</Button></div></div>
    </form>
  </Modal>
}
function PurchaseBill({items, setItems, supplier, ordered, discount, charges}: any) {
  const {data,fmt} = useApp();
  const [editing,setEditing] = useState<number | null>(null);
  const lines = items.map((item:Row) => ({
    item, variant:data.variants.find((v:Row)=>v.id===+item.variantId),
    amount:previewAmount(+item.price*100,+item.quantity),
  }));
  const change = (index:number, key:string, value:string) =>
    setItems(items.map((item:Row,i:number)=>i===index ? {...item,[key]:value} : item));
  return <section className="purchase-bill" aria-label="Purchase preview">
    <header><Receipt size={21}/><b>{ordered ? "Purchase order" : "Purchase bill"}</b>
      <span>{supplier?.name}</span></header>
    <div className="bill-scroll"><table>
      <thead><tr><th>Product</th><th>Size</th><th>Qty</th><th>Rate</th><th>Amount</th><th aria-label="Actions"/></tr></thead>
      <tbody>{lines.map(({item,variant,amount}:Row,index:number)=>{
        const name=variant ? productName(variant.product) : "Unavailable product";
        const label=name+" "+(variant?.packageSize??"");
        const edit=editing===index;
        const piece=pricedByPiece(variant?.product.category?.name,variant?.packageSize,variant?.unit.symbol);
        return <tr key={item.variantId+"-"+index}>
          <td>{name}</td><td>{variant?.packageSize}</td>
          <td>{edit ? <input aria-label={"Quantity for "+label} type="number" required min={piece?1:0.001}
            step={piece?1:0.001} value={item.quantity} onChange={e=>change(index,"quantity",e.target.value)}/> : qty(Math.round(+item.quantity*1000))}</td>
          <td>{edit ? <input aria-label={"Rate for "+label} type="number" required min="0" step=".01"
            value={item.price} onChange={e=>change(index,"price",e.target.value)}/> : fmt(Math.round(+item.price*100))}</td>
          <td><strong>{fmt(amount)}</strong></td>
          <td><button type="button" className="icon-btn" aria-label={(edit?"Done editing ":"Edit ")+label}
            onClick={e=>{if(editing===null || e.currentTarget.form?.reportValidity()) setEditing(edit?null:index)}}>
            {edit?<Check size={17}/>:<Pencil size={16}/>}</button>
            <button type="button" className="icon-btn danger" aria-label={"Remove "+label}
              onClick={()=>{setEditing(null);setItems(items.filter((_:Row,i:number)=>i!==index))}}><Trash2 size={16}/></button></td>
        </tr>;
      })}</tbody>
      <tfoot><tr><td colSpan={2}>Subtotal</td>
        <td>{qty(items.reduce((n:number,i:Row)=>n+Math.round(+i.quantity*1000),0))}</td>
        <td/><td>{fmt(sum(lines,"amount"))}</td><td/></tr></tfoot>
    </table></div>
    {(!!+discount || !!+charges) && <div className="bill-adjustments">
      Discount −{fmt(Math.round(+discount*100))} · Charges +{fmt(Math.round(+charges*100))}
    </div>}
  </section>;
}
function PurchaseForm({ onClose, onSaved }: any) {
  const { data: d, fmt, run, busy, can } = useApp();
  const [terms, setTerms] = useState<"Cash" | "Udhaar" | null>(null);
  const [editor, setEditor] = useState<Row | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [items, setItems] = useState<Row[]>([]),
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
    items.reduce((s, i) => s + previewAmount(+i.price * 100, +i.quantity), 0) -
    Math.round(+values.discount * 100) +
    Math.round(+values.charges * 100);
  const received = values.status === "RECEIVED";
  const paid = terms === "Cash" ? total : Math.round(Number(payment.amount) * 100);
  const due = total - paid;
  const invalid = !items.length || items.some(i => !i.variantId || !(+i.quantity > 0) || +i.price < 0)
    || (received && (!terms || (terms === "Udhaar" && due <= 0)));
  const supplier = d.suppliers.find((s: Row) => s.id === +values.supplierId);
  function saved(id: number, entry: Row) {
    if (editor?.entity === "supplier") setValues({ ...values, supplierId: id });
    if(editor?.entity==="purchaseProduct"){
      const next=items.filter(i=>i.variantId).map(i=>({...i}));
      for(const line of entry.lines){
        const prior=next.find(i=>+i.variantId===line.variantId);
        if(prior){
          if(+prior.price!==line.price)throw new Error("This pack is already in the purchase at a different cost. Edit its line first.");
          prior.quantity=Math.round((+prior.quantity+line.quantity)*1000)/1000;
        }else next.push(line);
      }
      setItems(next);
      setShowDetails(false);
    }
    setEditor(null);
  }
  return (
    <>
      <Modal
        title="New purchase"
        className="purchase-dialog"
        icon={ShoppingCart}
        description="Receive stock now or save a purchase order for later."
        wide
        onClose={onClose}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              if (invalid) return;
              const result = await run("purchase", {
                ...values, items,
                terms: received ? terms : undefined,
                payment: { ...payment, amount: received ? paid / 100 : 0 },
              }, "");
              onSaved(result);
              onClose();
            } catch {}
          }}
        >
          <div className="form-grid purchase-parties">
            <Field label={<><Users aria-hidden="true" />Supplier</>}>
              <select
                data-first-field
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
                    {s.brand ? " · " + s.brand.name : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={<><ClipboardList aria-hidden="true" />Purchase status</>}>
              <select
                value={values.status}
                onChange={(e) => {
                  setValues({ ...values, status: e.target.value });
                  setTerms(null);
                  setPayment({ ...payment, amount: 0 });
                }}
              >
                <option value="RECEIVED">Received · add to inventory</option>
                <option value="ORDERED">Purchase order · receive later</option>
              </select>
            </Field>
          </div>
          <div className="purchase-setup">
            <Button
              type="button"
              kind="small"
              onClick={() => setEditor({ entity: "supplier", record: {} })}
            >
              <Plus size={15} />
              Add supplier
            </Button>
            {can("catalog") && (
              <Button
                type="button"
                kind="small"
                disabled={!supplier}
                onClick={() =>
                  setEditor({
                    entity: "purchaseProduct",
                  })
                }
              >
                <Package size={17} />
                New product &amp; pack
              </Button>
            )}
            <Button type="button" kind="small" className="purchase-details-toggle"
              aria-expanded={showDetails}
              onClick={() => {
                if (showDetails) setItems(items.filter(i => i.variantId));
                else if (!items.length) setItems([{variantId:"", quantity:1, price:0}]);
                setShowDetails(!showDetails);
              }}>
              <ChevronDown size={16} />
              Purchase details ({items.filter(i => i.variantId).length})
            </Button>
          </div>
          {!showDetails && items.length>0 && <PurchaseBill items={items} setItems={setItems} supplier={supplier}
            ordered={!received} discount={values.discount} charges={values.charges}/>}
          {showDetails && <>
          <Lines items={items} setItems={setItems} pricing />
          <div className="form-grid purchase-adjustments">
            <Field label={<><Tag aria-hidden="true" />Discount</>}>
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
            <Field label={<><Receipt aria-hidden="true" />Additional charges</>}>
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
          </>}
          <div className="total-banner" aria-live="polite">
            {received ? "Purchase total" : "Order total"} <strong>{fmt(total)}</strong>
          </div>
          {received && (
            <>
              <div className="purchase-terms" role="group" aria-label="Purchase payment">
                {(["Cash", "Udhaar"] as const).map((mode) => (
                  <button type="button" key={mode} aria-pressed={terms === mode}
                    onClick={() => {
                      if (terms === mode) return;
                      setTerms(mode);
                      setPayment({
                        method: "Cash", amount: 0,
                        accountId: d.accounts.find((a: Row) => a.type === "Cash")?.id ?? d.accounts[0]?.id,
                      });
                    }}>
                    {mode === "Cash" ? <CircleDollarSign size={18} /> : <BookOpen size={18} />}
                    {mode}
                  </button>
                ))}
              </div>
              {!terms && <p>Choose Cash for full payment or Udhaar for a supplier balance.</p>}
              {terms && (
                <>
                  <div className="form-grid purchase-balance">
                    <Field label="Amount paid">
                      <input type="number" min="0" step=".01"
                        max={Math.max(0, total - (terms === "Udhaar" ? 1 : 0)) / 100}
                        readOnly={terms === "Cash"}
                        value={terms === "Cash" ? (total / 100).toFixed(2) : payment.amount}
                        onChange={(e) => setPayment({ ...payment, amount: e.target.value })}
                      />
                    </Field>
                    <div aria-live="polite">
                      Supplier due on this purchase
                      <strong>{fmt(Math.max(0, due))}</strong>
                    </div>
                  </div>
                  {terms === "Udhaar" && supplier && <div className="supplier-projection" aria-live="polite">
                    <span>Previous supplier balance <b>{fmt(supplier.balance)}</b></span>
                    <span>New supplier balance <b>{fmt(supplier.balance+Math.max(0,due))}</b></span>
                  </div>}
                  {terms === "Udhaar" && due<=0 && <p>Choose Cash for full payment or enter less than the purchase total.</p>}
                  {paid > 0 && <AccountFields values={payment} setValues={setPayment} />}
                </>
              )}
            </>
          )}
          <div className="form-actions">
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button kind="primary" disabled={busy || invalid} type="submit">
              {values.status === "ORDERED"
                ? "Save purchase order"
                : "Receive purchase"}
            </Button>
          </div>
        </form>
      </Modal>
      {editor?.entity === "purchaseProduct" ? (
        <PurchaseProductForm
          supplier={supplier}
          onSaved={saved}
          onClose={() => setEditor(null)}
        />
      ) : (
        editor && (
          <MasterEditor
            key={editor.entity}
            {...editor}
            purchasing
            onSaved={saved}
            onClose={() => setEditor(null)}
          />
        )
      )}
    </>
  );
}
function InvoiceRecord({fallback,children}:{fallback:Row;children:(detail:Row)=>React.ReactNode}) {
  const {data} = useApp();
  return children(data.selectedInvoice ?? fallback);
}
function ReturnForm(props: any) {
  if (props.invoice.payments) return <ReturnEditor {...props}/>;
  return <HistoryScope kind={props.kind} id={props.invoice.id} onClose={props.onClose}>
    <InvoiceRecord fallback={props.invoice}>{invoice=><ReturnEditor {...props} invoice={invoice}/>}</InvoiceRecord>
  </HistoryScope>;
}
function ReturnEditor({ invoice, kind, onClose, onRecorded }: any) {
  const { data: d, run, busy, fmt } = useApp();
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
  const quantities = new Map<number, number>(
    items.map((i) => [i.itemId, Math.round((Number(i.quantity) || 0) * 1000)]),
  );
  const valid = invoice.items.every(
    (i: Row) =>
      quantities.get(i.id)! >= 0 && quantities.get(i.id)! <= remainingQty(i),
  );
  const credits =
    valid
      ? returnValues(invoice, quantities)
      : new Map<number, number>();
  const amount = [...credits.values()].reduce((a, b) => a + b, 0);
  const reduction = Math.min(amount, invoice.outstanding);
  const refund = amount - reduction;
  const selected = items.some((i) => +i.quantity > 0);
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
              expectedReturns: invoice.returns.length,
              expectedRefund: refund,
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
            onRecorded?.();
          } catch {}
        }}
      >
        {kind === "sale" && (
          <div className="return-heading">
            <b>{invoice.customer?.name || "Walk-in customer"}</b>
            <span>Due {fmt(invoice.outstanding)}</span>
            <Button
              kind="small"
              type="button"
              onClick={() =>
                setItems(
                  items.map((i, n) => ({
                    ...i,
                    quantity: remainingQty(invoice.items[n]) / 1000,
                  })),
                )
              }
            >
              Return all remaining
            </Button>
          </div>
        )}
        {invoice.items.map((original: Row, index: number) => (
          <div className="return-line" key={original.id}>
            <span>
              <b>{original.description}</b>
              <small>
                {qty(original.quantity - sum(original.returnItems, "quantity"))}{" "}
                remaining to return{" "}
                {credits.has(original.id) && (
                  <strong> · {fmt(credits.get(original.id)!)}</strong>
                )}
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
                disabled={!remainingQty(original)}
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
                  disabled={!remainingQty(original)}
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
        {kind === "sale" && (
          <>
            <div className="summary-strip return-summary" aria-live="polite">
              <span>
                Return value<strong>{fmt(amount)}</strong>
              </span>
              <span>
                Udhaar reduction<strong>{fmt(reduction)}</strong>
              </span>
              <span>
                Refund to customer<strong>{fmt(refund)}</strong>
              </span>
              <span>
                Remaining due
                <strong>{fmt(invoice.outstanding - reduction)}</strong>
              </span>
            </div>
            <p className="muted">
              Returned items go back into stock unless marked damaged.
            </p>
          </>
        )}
        <div className="form-grid">
          <Field label="Return reason">
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          {(kind !== "sale" || refund > 0) && (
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
          )}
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
          <Button
            kind="primary"
            disabled={busy || !valid || !selected}
            type="submit"
          >
            {invoice.exchange ? "Complete exchange" : "Record return"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

type StockActions = {
  start: (kind: string, id?: number) => void;
  ledger: (record: Row) => void;
};
const movementTypes = [
  { kind: "ADJUSTMENT", label: "Adjust quantity", hint: "Add or remove stock", icon: ClipboardList },
  { kind: "OPENING", label: "Opening stock", hint: "Enter starting quantities", icon: Boxes },
  { kind: "DAMAGE", label: "Record damage", hint: "Deduct damaged goods", icon: AlertTriangle },
  { kind: "CONVERSION", label: "Convert packs", hint: "Change packaging size", icon: ArrowLeftRight },
];
function InventoryList({ start, ledger }: StockActions) {
  const { data: d, fmt, can, run, busy } = useApp();
  const inventoryValue = useInventoryValue();
  const [removing, setRemoving] = useState<Row | null>(null);
  const moved = new Set(d.movedVariants ?? d.movements.map((m:Row) => m.variantId));
  // A removed balance returns automatically when a new movement recreates it.
  const inventory = d.variants.filter((v:Row) => v.stock || !moved.has(v.id));
  async function removeStock() {
    if (!removing || busy) return;
    try {
      await run("deleteStock", {variantId:removing.id, expectedQuantity:removing.stock.quantity}, "Stock deleted");
    } catch {
      // The shared action handler displays the database error.
    } finally {
      setRemoving(null);
    }
  }
  const [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [brand, setBrand] = useState(""),
    [level, setLevel] = useState("");
  const stock = (v: Row) => v.stock?.quantity ?? 0;
  const totalItems = (variants: Row[]) => qty(variants.reduce((n, v) => n + stock(v), 0));
  const today = TODAY();
  const stockDelta = d.activity?.stockDelta ?? sum(
    d.movements.filter((m: Row) => date(m.createdAt) === today),
    "quantity",
  );
  const status = (v: Row) =>
    stock(v) <= 0
      ? "Out of stock"
      : stock(v) <= v.minimum
        ? "Low stock"
        : "In stock";
  const categories = new Map<number, Row>(d.categories.map((c: Row) => [c.id, c]));
  const base: (Row & StockCost)[] = inventory.filter(
    (v: Row) =>
      matchesProduct(v.product, search, [v.packageSize, categories.get(v.product.categoryId)?.name].join(" ")) &&
      (!brand || +brand === v.product.brandId) &&
      (!category || +category === v.product.categoryId),
  );
  const levels = ["In stock", "Low stock", "Out of stock"].map((name) => ({
    name,
    count: base.filter((v) => status(v) === name).length,
  }));
  const rows = base.filter((v) => !level || status(v) === level);
  const filtered = Boolean(search || category || brand || level);
  return (
    <div className="operations inventory-view">
      {removing && <Modal title="Delete stock?" onClose={() => setRemoving(null)}>
        <p><strong>{productName(removing.product)} · {removing.packageSize}</strong></p>
        <p>Delete the entire balance of {qty(removing.stock.quantity)} packs from Inventory? This cannot be undone.</p>
        <p>The product, invoices and stock history will stay on file. Receiving stock will add this pack back to Inventory.</p>
        <div className="form-actions">
          <Button disabled={busy} onClick={() => setRemoving(null)}>Cancel</Button>
          <Button kind="danger" disabled={busy} onClick={removeStock}>Delete stock</Button>
        </div>
      </Modal>}
      <section className="inventory-summary">
        <div className="inventory-stock">
          <Package aria-hidden="true" />
          <span>Total Stock Items</span>
          <strong>{totalItems(inventory)}</strong>
          <small>
            <span className="stock-change">
              {stockDelta ? (stockDelta > 0 ? "+" : "") + qty(stockDelta) + " today" : "No change"}
            </span>
            {filtered && <span>Filtered · {totalItems(rows)}</span>}
          </small>
        </div>
        {inventoryValue !== null && (
          <div className="inventory-value">
            <Wallet aria-hidden="true" />
            <span>Total Inventory Value</span>
            <strong>{fmt(inventoryValue)}</strong>
            <small>{filtered ? `Filtered · ${fmt(totalStockValue(rows))}` : "All stock at cost"}</small>
          </div>
        )}
        <div className="availability">
          <Store />
          <span>Stock Status</span>
          <div className="level-buttons">
            {levels.map(({ name, count }) => (
              <button
                key={name}
                aria-pressed={level === name}
                onClick={() => setLevel(level === name ? "" : name)}
              >
                {name}: <b>{count}</b>
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="history-list card">
        <div className="history-tools">
          <h1>
            <Package />
            Stock Overview
          </h1>
          <button className="icon-btn inventory-add" aria-label="Record stock change" title="Record stock change" onClick={() => start("ADJUSTMENT")}><Plus size={18}/></button>
          <div className="history-controls">
            <SearchBox
              aria-label="Search inventory"
              value={search}
              onChange={setSearch}
              placeholder="Search product, category or shade…"
            />
            <select
              aria-label="Inventory category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All Categories</option>
              {d.categories.map((c: Row) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select aria-label="Inventory brand" value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">All Brands</option>
              {d.brands.map((b: Row) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            {filtered && (
              <button
                className="link"
                onClick={() => {
                  setSearch("");
                  setCategory("");
                  setBrand("");
                  setLevel("");
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>
        <Table
          key={JSON.stringify([category, brand, level, search])}
          rows={rows}
          columns={[
            {
              key: "product",
              label: "Product",
              render: (v: Row) => (
                <div className="cell-with-icon catalog-product">
                  {v.product.image ? (
                    <img
                      className="product-thumb"
                      src={v.product.image}
                      alt=""
                    />
                  ) : (
                    <CategoryPicture category={categories.get(v.product.categoryId) ?? { name: "Paint" }} />
                  )}
                  <div>
                    <b><ShadeDot product={v.product}/>{productName(v.product)}</b>
                    <small>
                      {v.product.brand?.name || "Unbranded"}
                      {!v.active || !v.product.active ? " · Archived" : ""}
                    </small>
                  </div>
                </div>
              ),
            },
            { key: "packageSize", label: "Packaging" },
            {
              key: "stock",
              label: "On hand",
              className: "mono",
              render: (v: Row) => (
                <b className="stock-qty" data-level={status(v)}>
                  {qty(stock(v))} {v.unit.symbol}
                </b>
              ),
            },
            ...(can("profit")
              ? [{
                  key: "cost",
                  label: "Purchase price",
                  className: "mono",
                  render: (v: Row) => fmt(v.cost),
                }]
              : []),
            {
              key: "retail",
              label: "Sale price",
              className: "mono",
              render: (v: Row) => fmt(v.retail),
            },
            {
              key: "minimum",
              label: "Minimum",
              className: "mono",
              render: (v: Row) => qty(v.minimum),
            },
            ...(can("profit")
              ? [
                  {
                    key: "stockValue",
                    label: "Value",
                    className: "mono",
                    render: (v: StockCost) => fmt(stockValue(v)),
                  },
                ]
              : []),
            {
              key: "level",
              label: (
                <select aria-label="Stock level" className="stock-filter" value={level} onChange={(e) => setLevel(e.target.value)}>
                  <option value="">Status</option>
                  {levels.map(({ name }) => <option key={name}>{name}</option>)}
                </select>
              ),
              render: (v: Row) => (
                <span
                  className={
                    "payment-state " +
                    (stock(v) <= 0
                      ? "Unpaid"
                      : stock(v) <= v.minimum
                        ? "Partial"
                        : "")
                  }
                >
                  {status(v)}
                </span>
              ),
            },
          ]}
          actions={(v: Row) => (
            <>
              {d.user.role === "Admin" && v.stock && stock(v) >= 0 && (
                <button type="button" className="catalog-delete" disabled={busy}
                  aria-label={"Delete stock " + productName(v.product) + " " + v.packageSize}
                  onClick={() => setRemoving(v)}>
                  <Trash2 size={14} /> Delete
                </button>
              )}
              <Button kind="small" onClick={() => ledger(v)}>
                <Eye size={16} /> View ledger
              </Button>
              {v.active && v.product.active && (
                <button
                  className="icon-btn"
                  aria-label={"Adjust " + productName(v.product) + " " + v.packageSize}
                  title="Adjust stock"
                  onClick={() => start("ADJUSTMENT", v.id)}
                >
                  <ClipboardList size={17} />
                </button>
              )}
            </>
          )}
          empty={{
            icon: Boxes,
            title: inventory.length
              ? "No matching stock"
              : "No stock records yet",
            text: inventory.length
              ? "Try another search or stock level."
              : "Add packaging or receive a purchase to begin.",
          }}
        />
      </section>
    </div>
  );
}

function AdjustmentLog({ start, ledger }: StockActions) {
  const { data: d } = useApp();
  const [search, setSearch] = useState(""),
    [type, setType] = useState("");
  const operators = new Map<number, string>(
    d.users.map((u: Row) => [u.id, u.name]),
  );
  const changes = new Map<string, Row[]>();
  for (const m of d.movements) {
    const entries = changes.get(m.reference) ?? [];
    entries.push(m);
    changes.set(m.reference, entries);
  }
  const operator = (r: Row) =>
    operators.get(r.userId) || "Operator " + r.userId;
  const lines = (r: Row) => changes.get(r.reference) ?? [];
  const rows = d.adjustments.filter(
    (r: Row) =>
      (!type || lines(r).some((m) => m.type === type)) &&
      [
        r.reason,
        r.reference,
        operator(r),
        ...lines(r).map(
          (m) => productName(m.variant.product) + " " + m.variant.packageSize,
        ),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="operations adjustment-view">
      <header className="ops-title">
        <h1><ClipboardList size={24} /> Stock Adjustments</h1>
        <span className="ops-count">
          {d.adjustments.length}{" "}
          {d.adjustments.length === 1 ? "record" : "records"}
        </span>
      </header>
      <div className="change-buttons">
        {movementTypes.map(({ kind, label, hint, icon: Icon }) => (
          <button key={kind} onClick={() => start(kind)}>
            <span>
              <Icon size={21} />
            </span>
            <div>{label}<small>{hint}</small></div>
            <ArrowRight size={16} />
          </button>
        ))}
      </div>
      <section className="history-list card">
        <div className="history-tools">
          <h2>
            <Clock />
            Adjustment history
          </h2>
          <div className="history-controls">
            <SearchBox
              aria-label="Search adjustments"
              value={search}
              onChange={setSearch}
              placeholder="Product, reference, reason or operator…"
            />
            <select
              value={type}
              aria-label="Filter movement type"
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">All movements</option>
              {movementTypes.map(({ kind }) => (
                <option key={kind} value={kind}>
                  {titleCase(kind)}
                </option>
              ))}
            </select>
            {(search || type) && (
              <button
                className="link"
                onClick={() => {
                  setSearch("");
                  setType("");
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>
        <Table
          key={JSON.stringify([search, type])}
          rows={rows}
          onRow={(r: Row) => ledger({ reference: r.reference, name: r.reference })}
          columns={[
            {
              key: "createdAt",
              label: "Date & time",
              render: (r: Row) => (
                <div className="change-time">
                  {date(r.createdAt)}
                  <small>{time(r.createdAt)}</small>
                </div>
              ),
            },
            {
              key: "reference",
              label: "Movement",
              render: (r: Row) => (
                <>
                  <b className="movement-tag" data-kind={lines(r)[0]?.type}>
                    {titleCase(lines(r)[0]?.type ?? "ADJUSTMENT")}
                  </b>
                  <small>{r.reference}</small>
                </>
              ),
            },
            {
              key: "items",
              label: "Product & packaging",
              render: (r: Row) =>
                lines(r).map((m) => (
                  <div className="change-line" key={m.id}>
                    {productName(m.variant.product)} · {m.variant.packageSize}
                  </div>
                )),
            },
            {
              key: "quantity",
              label: "Change",
              render: (r: Row) =>
                lines(r).map((m) => (
                  <div
                    key={m.id}
                    className={
                      "change-line mono " +
                      (m.quantity < 0 ? "negative" : "positive")
                    }
                  >
                    {m.quantity > 0 ? "+" : ""}
                    {qty(m.quantity)}
                  </div>
                )),
            },
            {
              key: "reason",
              label: "Reason / operator",
              render: (r: Row) => (
                <div className="change-reason">
                  {r.reason}
                  <small>{operator(r)}</small>
                </div>
              ),
            },
          ]}
          actions={(r: Row) => (
            <Button
              kind="small"
              onClick={() =>
                ledger({ reference: r.reference, name: r.reference })
              }
            >
              View ledger
            </Button>
          )}
          empty={{
            icon: ClipboardList,
            title:
              search || type
                ? "No matching changes"
                : "No stock adjustments yet",
            text:
              search || type
                ? "Try a different search or movement type."
                : "Choose a movement above to record your first change.",
          }}
        />
      </section>
    </div>
  );
}
function StockLedger({ ledger, onClose }: { ledger: Row; onClose: () => void }) {
  const { data: d } = useApp();
  const printing = usePrintAllRows(true);
  const pack = ledger.reference ? null : d.variants.find((v: Row) => v.id === ledger.id);
  const entries: Row[] = d.movements.filter((m: Row) =>
    ledger.reference ? m.reference === ledger.reference : m.variantId === ledger.id,
  );
  const incoming = sum(entries.filter(m => m.quantity > 0), "quantity");
  const outgoing = Math.abs(sum(entries.filter(m => m.quantity < 0), "quantity"));
  return createPortal(
    <Modal wide className="invoice-window stock-ledger" icon={ClipboardList}
      title={`Stock ledger · ${ledger.reference || productName((pack || ledger).product)}`}
      description={pack ? [pack.product.brand?.name, pack.packageSize, pack.unit.symbol].filter(Boolean).join(" · ") : "Stock adjustment"}
      onClose={onClose}
      footer={<footer>
        <Button kind="primary" onClick={() => window.print()}><Printer size={17}/> Print ledger</Button>
        <Button onClick={onClose}><CheckCircle2 size={17}/> Close</Button>
      </footer>}>
      <div className="statement-print-shop">{d.settings.shopName}</div>
      {pack && <div className="ledger-summary">
        <div><Boxes/>On hand<strong>{qty(pack.stock?.quantity)} {pack.unit.symbol}</strong></div>
        <div><ArrowDownLeft/>Stock in<strong>{qty(incoming)}</strong></div>
        <div><ArrowUpRight/>Stock out<strong>{qty(outgoing)}</strong></div>
      </div>}
      <h3>Stock movements <span>{entries.length}</span></h3>
      <Table rows={entries} perPage={printing ? Math.max(1, entries.length) : 12}
        empty={{ icon: ClipboardList, title: "No stock movements yet", text: "Movements will appear here when stock changes." }}
        columns={[
          { key: "createdAt", label: "Date & time", render: (m: Row) => (
            <div className="cell-title">{date(m.createdAt)}<small>{time(m.createdAt)}</small></div>
          )},
          { key: "type", label: "Movement", render: (m: Row) => titleCase(m.type) },
          { key: "product", label: "Product", render: (m: Row) => (
            <div className="cell-title">{productName(m.variant.product)}<small>{m.variant.packageSize}</small></div>
          )},
          { key: "reference", label: "Reference", className: "mono" },
          { key: "quantity", label: "Change", render: (m: Row) => (
            <b className={m.quantity < 0 ? "ledger-out" : "ledger-in"}>
              {m.quantity > 0 ? "+" : ""}{qty(m.quantity)}
            </b>
          )},
          { key: "reason", label: "Reason", render: (m: Row) => m.reason || "—" },
        ]}
      />
    </Modal>, document.body,
  );
}
function Inventory({ adjustments = false }: any) {
  const { data: d, run, busy } = useApp();
  const [ledger, setLedger] = useState<Row | null>(null);
  const [show, setShow] = useState(false);
  const [values, setValues] = useState<Row>({});
  function start(kind: string, variantId?: number) {
    setValues({
      kind,
      variantId: variantId ?? "",
      quantity: "",
      direction: "add",
      reason: "",
      targetVariantId: "",
    });
    setShow(true);
  }
  const chosen = d.variants.find((v: Row) => v.id === +values.variantId);
  const converting = values.kind === "CONVERSION";
  const removing = converting || values.kind === "DAMAGE" ||
    (values.kind === "ADJUSTMENT" && values.direction === "remove");
  const amount = Math.round(Number(values.quantity || 0) * 1000);
  const delta = removing ? -amount : amount;
  const onHand = chosen?.stock?.quantity ?? 0;
  const outputs = converting && chosen ? d.variants.filter((v: Row) =>
    v.active && v.id !== chosen.id && v.productId === chosen.productId &&
    compatiblePackUnits(v.unit, chosen.unit)) : [];
  const target = outputs.find((v: Row) => v.id === +values.targetVariantId);
  const output = target ? convertedQuantity(amount, chosen.capacity, target.capacity) : 0;
  const warning = chosen && onHand + delta < 0 && d.settings.allowNegativeStock !== "true"
    ? "Insufficient stock for this change."
    : converting && chosen && !outputs.length
      ? "This product has no other compatible packaging."
      : target && amount > 0 && !output
        ? "Choose an input quantity that converts exactly to three decimal places."
        : "";
  const movement = movementTypes.find((m) => m.kind === values.kind);
  const ready = chosen && amount > 0 && (!converting || target) && !warning && values.reason?.trim();
  return (
    <>
      {adjustments ? (
        <AdjustmentLog start={start} ledger={setLedger} />
      ) : (
        <InventoryList start={start} ledger={setLedger} />
      )}
      {ledger && (ledger.reference
        ? <StockLedger ledger={ledger} onClose={() => setLedger(null)} />
        : <HistoryScope kind="ledger" id={ledger.id} onClose={()=>setLedger(null)}>
            <StockLedger ledger={ledger} onClose={() => setLedger(null)} />
          </HistoryScope>)}
      {show && (
        <Modal
          title={movement?.label}
          description="Review the quantities before saving. This creates a permanent ledger entry."
          onClose={() => setShow(false)}
        >
          <form className="adjustment-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!ready || busy) return;
              try {
                await run("adjustment", {
                  variantId: chosen.id,
                  kind: values.kind,
                  reason: values.reason.trim(),
                  quantity: delta / 1000,
                  targetVariantId: target?.id,
                  targetQuantity: converting ? output / 1000 : undefined,
                });
                setShow(false);
              } catch {}
            }}
          >
            <div className="movement-fields">
            <Field label="Movement type">
              <select
                value={values.kind}
                onChange={(e) => setValues({ ...values, kind: e.target.value, direction: "add", targetVariantId: "", quantity: "" })}
              >
                {movementTypes.map(({ kind: s }) => (
                  <option key={s} value={s}>
                    {titleCase(s)}
                  </option>
                ))}
              </select>
            </Field>
            {values.kind === "ADJUSTMENT" && (
              <div className="stock-direction" role="group" aria-label="Stock action">
                {["add", "remove"].map((direction) => (
                  <button key={direction} type="button" aria-pressed={values.direction === direction}
                    onClick={() => setValues({ ...values, direction })}>
                    {direction === "add" ? <ArrowUpRight size={16}/> : <ArrowDownLeft size={16}/>}
                    {direction === "add" ? "Add stock" : "Remove stock"}
                  </button>
                ))}
              </div>
            )}
            </div>
            <Field label="Product & packaging">
              <PurchaseProduct value={values.variantId}
                onChange={(variantId: number | string) =>
                  setValues({ ...values, variantId, targetVariantId: "" })
                }
              />
            </Field>
            <Field label={converting ? "Packs to convert" : values.kind === "DAMAGE"
              ? "Damaged quantity" : removing ? "Quantity to remove" : "Quantity to add"}>
              <input type="number" min=".001" step=".001" required placeholder="0"
                value={values.quantity}
                onChange={(e) => setValues({ ...values, quantity: e.target.value })} />
            </Field>
            {converting && outputs.length > 0 && (
              <Field label="Output packaging">
                <select required value={values.targetVariantId} onChange={(e) =>
                  setValues({ ...values, targetVariantId: e.target.value })}>
                  <option value="" disabled>Select packaging…</option>
                  {outputs.map((v: Row) => (
                    <option key={v.id} value={v.id}>{v.packageSize}</option>
                  ))}
                </select>
              </Field>
            )}
            {chosen && (
              <div aria-live="polite">
                <div className="adjustment-preview">
                  <span>On hand<b>{qty(onHand)} {chosen.unit.symbol}</b></span>
                  <span>Change<b className={delta < 0 ? "negative" : delta > 0 ? "positive" : ""}>
                    {delta > 0 ? "+" : ""}{qty(delta)} {chosen.unit.symbol}
                  </b></span>
                  <span>After change<b>{qty(onHand + delta)} {chosen.unit.symbol}</b></span>
                </div>
                {target && !warning && (
                  <div className="stock-preview">
                    <span>{target.packageSize} <b>+{qty(output)}</b></span>
                    <ArrowRight size={17} />
                    <span>After change <b>{qty((target.stock?.quantity ?? 0) + output)} {target.unit.symbol}</b></span>
                  </div>
                )}
                {warning && <p role="alert" className="adjustment-warning"><AlertTriangle size={16}/>{warning}</p>}
              </div>
            )}
            <Field label="Reason">
              <input
                required
                placeholder={values.kind === "DAMAGE" ? "e.g. Leaking container" : converting ? "e.g. Repacked for a customer" : values.kind === "OPENING" ? "e.g. Starting inventory" : "e.g. Physical count correction"}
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
              <Button kind="primary" disabled={busy || !ready}>
                <Check size={16} /> Record change
              </Button>
            </div>
          </form>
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
  "Colour-wise inventory", "Inventory valuation",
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
  const { data, run, fail, busy } = useApp();
  const [params, setParams] = useState({
      name: "Daily sales",
      from: TODAY().slice(0, 7) + "-01",
      to: TODAY(),
    }),
    [result, setResult] = useState<Row | null>(null);
  const {token,lock,prompt}=usePrivacy();
  const isPrivate=params.name==="Gross profit"||params.name==="Net profit";
  const reportParams=isPrivate?{...params,privacyToken:token}:params;
  const monthly = params.name === "Monthly sales";
  const [month, setMonth] = useState("");
  const validPeriod = !!params.from && !!params.to && params.from <= params.to;
  const generation=useRef(0);
  function selectMonth(value: string) {
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    const [year, number] = value.split("-").map(Number);
    const day = new Date(year, number, 0).getDate();
    generation.current++;
    setMonth(value);
    setParams({ ...params, from: value + "-01", to: value + "-" + day });
    setResult(null);
  }
  async function generate() {
    const current=++generation.current;
    if(isPrivate&&!token)return;
    try {
      const response=await call("report",reportParams);
      if(current===generation.current)setResult(response);
    } catch (e: any) {
      fail(e.message);
    }
  }
  useEffect(() => {
    if(isPrivate&&!token)setResult(null);
    else generate();
    return ()=>{generation.current++};
  }, [data.sales,token,params.name,month]);
  return (
    <div className="reports-page">
      <h1>Reports</h1>
      <div className="report-layout">
        <div className="card report-menu">
          <div className="card-head">
            <FileText aria-hidden="true" />
            <div>
              <h3>Business reports</h3>
              <p>Get detailed business insights</p>
            </div>
          </div>
          <nav aria-label="Business reports">
            {reportNames.filter(n=>data.user.role==="Admin"||!["Gross profit","Net profit"].includes(n)).map((name, i) => (
              <button
                className={params.name === name ? "active" : ""}
                key={name}
                aria-pressed={params.name === name}
                onClick={() => {
                  if(name===params.name)return;
                  generation.current++;
                  if(isPrivate)lock();
                  setParams({ ...params, name });
                  setResult(null);
                }}
              >
                {i === 0 ? <CalendarDays /> : <FileText />}
                {name}
                <ChevronRight size={14} />
              </button>
            ))}
          </nav>
        </div>
        <div>
          <Section
            className="report-results"
            title={
              <>
                <ChartNoAxesColumn aria-hidden="true" />
                {params.name}
              </>
            }
            subtitle={
              [
                "Colour-wise inventory", "Inventory valuation",
                "Low stock",
                "Outstanding credit",
              ].includes(params.name)
                ? "Current balances and stock · date filters apply to transaction reports"
                : "Figures from actual transactions in your selected period"
            }
          >
            {isPrivate&&!token ? prompt : <>
            <div className="report-filters">
              {monthly && <Field label="Full month">
                <input type="month" value={month} onChange={(e) => selectMonth(e.target.value)} />
              </Field>}
              <Field label="From date">
                <input
                  type="date"
                  value={params.from}
                  onChange={(e) => {
                    generation.current++;
                    setMonth("");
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
                    generation.current++;
                    setMonth("");
                    setParams({ ...params, to: e.target.value });
                    setResult(null);
                  }}
                />
              </Field>
              <Button kind="primary" onClick={generate} disabled={busy || !validPeriod}>
                <RefreshCw size={16} />
                Generate report
              </Button>
              <Button className="report-download" disabled={busy || !validPeriod}
                onClick={() => run("export", {format:"pdf", report: reportParams}, "PDF report saved").catch(() => {})}>
                <Download size={16}/> Download PDF
              </Button>
              {!validPeriod && <span role="alert" className="negative">Choose a valid date range.</span>}
            </div>
            {result ? (
              <>
                <div className="report-summary">
                  <Badge>
                    <Database />
                    {result.rows.length}{" "}
                    {result.rows.length === 1 ? "record" : "records"}
                  </Badge>
                  <span>
                    {result.from} – {result.to}
                  </span>
                  <span className="toolbar-spacer" />
                  <Button
                    kind="small"
                    onClick={() =>
                      run(
                        "export",
                        { format: "xlsx", report: reportParams },
                        "Excel workbook saved",
                      ).catch(() => {})
                    }
                  >
                    <Download size={15} />
                    Excel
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
            </>}
          </Section>
        </div>
      </div>
    </div>
  );
}
function PaperOptions() {
  return (
    <>
      <option value="A4">A4 portrait (210 × 297 mm)</option>
      <option value="A5">A5 portrait (148 × 210 mm)</option>
      <option value="80">80 mm thermal</option>
      <option value="58">58 mm thermal</option>
    </>
  );
}
function BillingSettings() {
  const { data, run, busy, fail } = useApp();
  const settings = data.settings;
  const [printerName, setPrinter] = useState<string>(
    settings.printerName || "",
  );
  const [defaultForSales, setDefaultForSales] = useState(settings.salesPrinterFallback === "default");
  const [paperSize, setPaper] = useState(settings.paperSize || "A4");
  const [autoPrint, setAutoPrint] = useState(settings.autoPrint === "true");
  const [printCopies, setCopies] = useState(settings.printCopies || "1");
  const [printers, setPrinters] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setPrinters(await call("printers"));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  const missing = printerName && !printers.some((p) => p.name === printerName);
  const options = {
    printerName,
    salesPrinterFallback: defaultForSales ? "default" : "dialog",
    paperSize,
    printCopies,
    autoPrint: String(Boolean(printerName) && autoPrint),
  };
  return (
    <Section
      title="Billing & printing"
      action={
        <Button
          onClick={() =>
            call("printerSetup").catch((e: any) => fail(e.message))
          }
        >
          Add printer in Windows
        </Button>
      }
    >
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          run("billing", options, "Billing settings saved").catch(() => {});
        }}
      >
        <div className="printer-picker">
          <Field label="Invoice printer">
            <select
              value={printerName}
              onChange={(e) => setPrinter(e.target.value)}
            >
              <option value="">No saved printer</option>
              {missing && (
                <option value={printerName}>{printerName} (unavailable)</option>
              )}
              {printers.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          <Button type="button" disabled={loading} onClick={refresh}>
            <RefreshCw size={16} />
            Refresh
          </Button>
        </div>
        {error && <p className="error">{error}</p>}
        {!printerName && (
          <label className="check-label">
            <input
              type="checkbox"
              checked={defaultForSales}
              onChange={(e) => setDefaultForSales(e.target.checked)}
            />
            Send sales directly to the Windows default printer
          </label>
        )}
        <label className="check-label">
          <input
            type="checkbox"
            checked={Boolean(printerName) && autoPrint}
            disabled={!printerName}
            onChange={(e) => setAutoPrint(e.target.checked)}
          />
          Print automatically after each sale
        </label>
        <p className="printer-help">
          {loading
            ? "Checking Windows printers…"
            : missing
              ? "Select an available printer or refresh the list."
              : printerName
                ? "Print sends the bill directly to this printer. Sales print single-sided."
                : defaultForSales
                  ? "Print sends sales single-sided to the Windows default printer. Other documents use the print dialog."
                  : "Choose a printer and confirm each bill in the Windows print dialog."}
        </p>
        <div className="form-grid">
          <Field label="Default paper size">
            <select
              value={paperSize}
              onChange={(e) => setPaper(e.target.value)}
            >
              <PaperOptions />
            </select>
          </Field>
          <Field label="Copies per invoice">
            <select
              value={printCopies}
              onChange={(e) => setCopies(e.target.value)}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="form-actions">
          <Button
            type="button"
            disabled={busy || loading || !!missing}
            onClick={() =>
              run("testPrint", options, "Test page sent").catch(() => {})
            }
          >
            <Printer size={16} />
            Print test page
          </Button>
          <Button
            type="submit"
            kind="primary"
            disabled={busy || loading || !!missing}
          >
            Save billing settings
          </Button>
        </div>
      </form>
    </Section>
  );
}
function CashierAccounts() {
  const { data, run } = useApp();
  const [editing, setEditing] = useState<Row | null>(null);
  const role = data.roles.find((r: Row) => r.name === "Cashier");
  const close = () => setEditing(null);
  return (
    <Section
      title="Cashiers"
      action={
        <div className="flex gap-2">
          <Button onClick={() => run("openCashier", {}, "").catch(() => {})}>
            <ShoppingCart size={16} /> Open Cashier POS
          </Button>
          <Button
            kind="primary"
            disabled={!role}
            onClick={() => setEditing({})}
          >
            Add cashier
          </Button>
        </div>
      }
    >
      <Table
        rows={data.users.filter((u: Row) => u.roleId === role?.id)}
        columns={[
          { key: "name", label: "NAME" },
          { key: "username", label: "USERNAME" },
          {
            key: "active",
            label: "STATUS",
            render: (u: Row) => (u.active ? "Active" : "Disabled"),
          },
        ]}
        actions={(u: Row) => (
          <Button onClick={() => setEditing(u)}>Edit</Button>
        )}
      />
      {editing && (
        <Modal
          title={editing.id ? "Edit cashier" : "Add cashier"}
          onClose={close}
        >
          <DynamicForm
            initial={editing}
            onClose={close}
            definitions={[
              { key: "name", label: "Name", required: true },
              { key: "username", label: "Username", required: true },
              {
                key: "password",
                label: "Password",
                type: "password",
                required: !editing.id,
                hint: editing.id
                  ? "Leave blank to keep it, or enter at least 15 characters."
                  : "At least 15 characters",
              },
              { key: "active", label: "Active", type: "checkbox" },
              { key:"adminPassword", label:"Your admin password",type:"password",required:true },
            ]}
            onSubmit={async (values: Row) => {
              await run(
                "saveMaster",
                {
                  entity: "user",
                  values: { ...values, id: editing.id, roleId: role.id },
                },
                "Cashier saved",
              );
              close();
            }}
          />
        </Modal>
      )}
    </Section>
  );
}

function SecurityDialog({restore,onClose}:{restore:boolean;onClose:()=>void}){
  const {run,busy}=useApp();
  const [error,setError]=useState("");
  return <Modal title={restore?"Confirm backup restore":"Change admin password"} onClose={onClose}>
    <form onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const form=e.currentTarget;
      const {currentPassword,newPassword,confirm}=Object.fromEntries(new FormData(form));
      if(!restore&&newPassword!==confirm){setError("New passwords do not match.");return;}
      try{
        if(restore)await run("restore",{adminPassword:currentPassword},"");
        else await run("changePassword",{currentPassword,newPassword},"");
        onClose();
      }catch(err:any){setError(err.message);form.reset()}
    }}>
      <Field label="Current admin password"><input autoFocus name="currentPassword" required type="password" maxLength={128} autoComplete="current-password"/></Field>
      {!restore&&<>
        <Field label="New password" hint="Use at least 15 characters. You’ll sign in again after saving."><input name="newPassword" required type="password" minLength={15} maxLength={128} autoComplete="new-password"/></Field>
        <Field label="Confirm new password"><input name="confirm" required type="password" minLength={15} maxLength={128} autoComplete="new-password"/></Field>
      </>}
      {error&&<p role="alert">{error}</p>}
      <div className="form-actions"><Button type="button" onClick={onClose}>Cancel</Button>
      <Button type="submit" kind="primary" disabled={busy}>{restore?"Choose backup":"Save password"}</Button></div>
    </form>
  </Modal>
}
function BackupHistory({ rows, onClose }: { rows: Row[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [selected, setSelected] = useState<Row | null>(null);
  const typeName = (value: string) => value === "DRIVE" ? "Drive folder" :
    value === "PRE_RESTORE" ? "Safety" : titleCase(value);
  const filtered = rows.filter((r) => (!kind || r.kind === kind) &&
    [date(r.createdAt), time(r.createdAt), r.path, r.hash, typeName(r.kind)]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <Modal wide title="Backup history" description="Select a filename to see the full path and checksum." onClose={onClose}>
        <div className="backup-log">
          <div className="backup-log-tools">
            <SearchBox aria-label="Search backup history" placeholder="Search by date, file or checksum…"
              value={query} onChange={setQuery} />
            <select aria-label="Backup type" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All types</option>
              {Array.from(new Set(rows.map((r) => r.kind as string))).map((k) =>
                <option key={k} value={k}>{typeName(k)}</option>)}
            </select>
            {(query || kind) && <button className="link" onClick={() => { setQuery(""); setKind(""); }}>Reset</button>}
          </div>
          <Table key={JSON.stringify([query, kind])} perPage={5} rows={filtered} onRow={setSelected}
            columns={[
              {key:"createdAt", label:"Date & time", render:(r: Row) => date(r.createdAt) + " " + time(r.createdAt)},
              {key:"kind", label:"Type", render:(r: Row) => <Badge>{typeName(r.kind)}</Badge>},
              {key:"path", label:"File", render:(r: Row) =>
                <button className="link" title={r.path} aria-haspopup="dialog">{r.path.split(/[\\/]/).pop()}</button>},
              {key:"size", label:"Size", render:(r: Row) => (r.size / 1024).toFixed(1) + " KB"},
            ]}
            empty={{title: rows.length ? "No matching backups" : "No backups yet",
              text: rows.length ? "Try another search or reset the filters." : "Create your first backup to see it here.", icon:Database}}
          />
        </div>
      </Modal>
      {selected && <Modal title="Backup details" description={typeName(selected.kind) + " · " + date(selected.createdAt) + " " + time(selected.createdAt)} onClose={() => setSelected(null)}>
        <strong>File location</strong>
        <p className="backup-log-value">{selected.path}</p>
        <strong>SHA-256 checksum</strong>
        <p className="backup-log-value">{selected.hash}</p>
        <Button onClick={() => setSelected(null)}><ChevronLeft size={16}/> Back to history</Button>
      </Modal>}
    </>
  );
}
function Preferences() {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [security,setSecurity]=useState<"password"|"restore"|null>(null);
  const { data: d, run, busy, fmt, can } = useApp();
  const [tab, setTab] = useState(can("settings") ? "store" : "backup"),
    [edit, setEdit] = useState<Row | null>(null),
    [guide, setGuide] = useState(false);
  const s = d.settings;
  const [formRevision, setFormRevision] = useState(0);
  const tabs = [
    {
      key: "store",
      label: "Store & preferences",
      icon: Store,
      permission: "settings",
    },
    {
      key: "billing",
      label: "Billing & printing",
      icon: Printer,
      permission: "settings",
    },
    { key: "users", label: "Users", icon: Users, permission: "users" },
    {
      key: "pricing",
      label: "Customer prices",
      icon: Tag,
      permission: "catalog",
    },
    {
      key: "cashiers",
      label: "Cashiers",
      icon: UserRound,
      permission: "users",
    },
    {
      key: "backup",
      label: "Backup & restore",
      icon: Database,
      permission: "backup",
    },
    {
      key: "audit",
      label: "Audit log",
      icon: FileText,
      permission: "settings",
    },
    { key: "units", label: "Units", icon: Ruler, permission: "catalog" },
  ];
  return (
    <div className="preferences-page">
      {security&&<SecurityDialog restore={security==="restore"} onClose={()=>setSecurity(null)}/>}
      <header className="preferences-banner">
        <Settings aria-hidden="true" />
        <div>
          <h1>Settings</h1>
          <p>Manage your store settings and preferences</p>
        </div>
        <Button onClick={() => setGuide(true)}>
          <BookOpen /> Quick guide
        </Button>
      </header>
      <nav className="preferences-tabs" aria-label="Settings sections">
        {tabs
          .filter(({ permission }) => can(permission))
          .map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
      </nav>
      {tab === "users" && can("users") && (
        <Section
          title="Users"
          action={<Button onClick={()=>setSecurity("password")}>Change admin password</Button>}
          subtitle="Windows locks, sleep and 15 minutes without input sign you out. Save your work first."
        >
          <Table
            rows={d.users}
            columns={[
              { key: "name", label: "NAME" },
              { key: "username", label: "USERNAME" },
              {
                key: "role",
                label: "ROLE",
                render: (user: Row) => user.role?.name,
              },
              {
                key: "active",
                label: "STATUS",
                render: (user: Row) => (user.active ? "Active" : "Disabled"),
              },
            ]}
          />
        </Section>
      )}
      {tab === "cashiers" && can("users") && <CashierAccounts />}
      {tab === "billing" && <BillingSettings />}
      {tab === "store" && (
        <Section
          className="store-preferences"
          title={
            <>
              <Store aria-hidden="true" />
              Your store, your identity
            </>
          }
          subtitle="These details appear on your invoices and receipts."
        >
          <div className="settings-form">
            <DynamicForm
              key={formRevision}
              definitions={[
                {
                  key: "shopName",
                  icon: Store,
                  label: "Shop name",
                  required: true,
                },
                {
                  key: "currency",
                  icon: CircleDollarSign,
                  label: "Currency code",
                  required: true,
                  hint: "ISO code, for example PKR, USD, AED.",
                },
                { key: "phone", icon: Phone, label: "Contact number" },
                {
                  key: "address",
                  icon: MapPin,
                  label: "Address",
                  type: "textarea",
                },
                {
                  key: "receiptFooter",
                  icon: FileText,
                  label: "Receipt footer",
                  type: "textarea",
                },
                {
                  key: "logo",
                  icon: ImageIcon,
                  fallbackImage: storeLogo,
                  label: "Shop logo",
                  type: "image",
                },
                {
                  key: "backupRetention",
                  icon: Database,
                  label: "Backups to retain",
                  type: "number",
                  hint: "1–365 automatically managed backups.",
                },
                {
                  key: "allowNegativeStock",
                  icon: Boxes,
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
          subtitle="Shop uses this customer's price when it is below retail. Estimates use the saved price. Normal sales always use retail."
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
                  return `${v && productName(v.product)} · ${v?.packageSize}`;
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
          <div className="recovery-banner">
            <Database size={26} />
            <div aria-live="polite">
              <strong>{d.recovery?.recoveryMessage || "Daily backups while PaintPro is running"}</strong>
              <p>Keep the store database (.db) and recovery guide (.zip) together. The ZIP is saved once per build.</p>
            </div>
            <Button onClick={() => setHistoryOpen(true)}><Clock size={16}/> View history ({d.backups.length})</Button>
            <Button kind="primary" disabled={busy}
              onClick={() => run("backup", {}, "").catch(() => {})}>
              {busy ? "Working…" : d.recovery?.driveFolder ? "Back up to both" : "Back up now"}
            </Button>
          </div>
          {historyOpen && <BackupHistory rows={d.backups} onClose={() => setHistoryOpen(false)} />}
          <div className="backup-cards">
            <Section title="Local computer" subtitle="Daily and manual backups">
              <p className="path-display">{d.recovery?.local || s.backupDirectory || "PaintPro application data / backups"}</p>
              <div className="backup-actions">
                {can("settings") && <Button disabled={busy}
                  onClick={() => run("backupDirectory", {}, "Local folder updated").catch(() => {})}>
                  Choose local folder
                </Button>}
                <Button disabled={busy} onClick={() => run("backup", {usb:true}, "Database exported").catch(() => {})}>
                  <Download size={16}/> Export .db
                </Button>
              </div>
              <p className="pad muted">Keeps the latest {s.backupRetention || 30} managed database snapshots in this folder.</p>
            </Section>
            <Section title="Google Drive" subtitle={d.recovery?.driveFolder ? "Sync managed by Drive for desktop" : "Folder not connected"}>
              <p className="path-display">{d.recovery?.driveFolder || "Sign in to Google Drive for desktop and choose a private synced folder inside My Drive."}</p>
              {can("settings") && <div className="backup-actions">
                <Button disabled={busy} onClick={() => run("backupDirectory", {drive:true}, "").catch(() => {})}>
                  {d.recovery?.driveFolder ? "Change Drive folder" : "Choose Drive folder"}
                </Button>
                {d.recovery?.driveFolder && <Button disabled={busy}
                  onClick={() => run("backupDirectory", {disconnect:true}, "Future Drive copies stopped").catch(() => {})}>
                  Disconnect
                </Button>}
              </div>}
              <p className="pad muted">Drive copies stay until you remove them. Check sync in Google Drive before relying on the cloud copy.</p>
            </Section>
          </div>
          {can("settings") && <div className="recovery-banner">
            <div><strong>Restore business data</strong>
              <p>Choose a .db file from either folder. PaintPro saves a safety copy before replacing your records and signing you out.</p>
            </div>
            <Button disabled={busy} kind="danger" onClick={() => setSecurity("restore")}>Restore from backup</Button>
          </div>}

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
              categories, products with optional brand names, and a packaging
              variant for each size. Choose the invoice printer and paper size
              in Billing & printing.
            </p>
            <h3>2. Bring stock into the store</h3>
            <p>
              Create suppliers and record received purchases. Use opening stock
              for your starting inventory. A purchase order changes stock only
              when you receive it.
            </p>
            <h3>3. Make a sale</h3>
            <p>
              Press F2, find products by name and enter the quantity. Select a
              customer for credit, enter the amount paid, and complete the sale
              with F9. Preview and print A4, A5, 58 mm, or 80 mm invoices.
            </p>
            <h3>4. Udhaar &amp; Loans</h3>
            <p>
              Choose Customers to collect money owed to the store or Suppliers
              to pay your dues. Open Statement for the full history.
            </p>
            <h3>5. Protect your data</h3>
            <p>
              Back up daily and keep an additional copy on an external drive.
              Store your administrator password safely and sign out when leaving
              the workstation.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
