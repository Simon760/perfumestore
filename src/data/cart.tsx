import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

type Quantities = Record<string, number>;

interface CartState {
  quantities: Quantities;
  count: number;
  add(productId: string): void;
  setQty(productId: string, qty: number): void;
  clear(): void;
}

const STORAGE_KEY = 'perfumestore.cart';
const CartContext = createContext<CartState | null>(null);

function load(): Quantities {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Quantities = {};
    for (const [id, qty] of Object.entries(parsed)) {
      if (Number.isInteger(qty) && (qty as number) > 0) clean[id] = qty as number;
    }
    return clean;
  } catch {
    return {};
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [quantities, setQuantities] = useState<Quantities>(load);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(quantities));
  }, [quantities]);

  const value = useMemo<CartState>(() => {
    const setQty = (id: string, qty: number) =>
      setQuantities((prev) => {
        const next = { ...prev };
        if (qty > 0) next[id] = Math.min(999, Math.floor(qty));
        else delete next[id];
        return next;
      });
    return {
      quantities,
      count: Object.values(quantities).reduce((sum, q) => sum + q, 0),
      add: (id) => setQuantities((prev) => ({ ...prev, [id]: Math.min(999, (prev[id] ?? 0) + 1) })),
      setQty,
      clear: () => setQuantities({}),
    };
  }, [quantities]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart doit être appelé sous CartProvider');
  return value;
}
