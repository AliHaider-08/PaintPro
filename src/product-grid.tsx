import React, { useLayoutEffect, useRef, useState } from "react";

// Window whole rows so different product names and cart badges can change
// their height. Retain the last measured height while a row is off-screen.
function CardRow<T>({
  items,
  render,
  observe,
}: {
  items: T[];
  render: (item: T) => React.ReactNode;
  observe: IntersectionObserver | null;
}) {
  const root = useRef<HTMLDivElement>(null);
  const height = useRef(300);
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const mounted = visible || focused;
  useLayoutEffect(() => {
    const row = root.current!;
    if (!observe) return;
    const update = (event: Event) =>
      setVisible((event as CustomEvent<boolean>).detail);
    row.addEventListener("rowvisibility", update);
    observe.observe(row);
    return () => {
      observe.unobserve(row);
      row.removeEventListener("rowvisibility", update);
    };
  }, [observe]);
  useLayoutEffect(() => {
    if (!mounted) return;
    const row = root.current!;
    const resize = new ResizeObserver(() => {
      if (row.offsetHeight) height.current = row.offsetHeight;
    });
    resize.observe(row);
    return () => resize.disconnect();
  }, [mounted]);
  return (
    <div
      ref={root}
      className="product-grid"
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      style={mounted ? undefined : { height: height.current }}
    >
      {mounted && items.map(render)}
    </div>
  );
}

export function ProductGrid<T>({
  items,
  render,
}: {
  items: T[];
  render: (item: T) => React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(4);
  const [observer, setObserver] = useState<IntersectionObserver | null>(null);
  const large = items.length > 48;
  useLayoutEffect(() => {
    const element = root.current!;
    const scroller = element.parentElement!;
    scroller.scrollTop = 0;
    if (!large) return;
    const resize = new ResizeObserver(() => {
      const grid = element.firstElementChild!;
      setColumns(getComputedStyle(grid).gridTemplateColumns.split(" ").length);
    });
    resize.observe(element);
    const visibility = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          entry.target.dispatchEvent(
            new CustomEvent("rowvisibility", { detail: entry.isIntersecting }),
          );
      },
      { root: scroller, rootMargin: "650px 0px" },
    );
    setObserver(visibility);
    return () => {
      resize.disconnect();
      visibility.disconnect();
    };
  }, [large]);
  if (!large)
    return (
      <div ref={root} className="product-grid">
        {items.map(render)}
      </div>
    );
  return (
    <div ref={root} style={{ display: "grid", gap: "1vw" }}>
      {Array.from({ length: Math.ceil(items.length / columns) }, (_, i) => (
        <CardRow
          key={i}
          items={items.slice(i * columns, (i + 1) * columns)}
          render={render}
          observe={observer}
        />
      ))}
    </div>
  );
}
