import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CartItem, COLORWAYS, ColorwayId } from '../types/product';
import { ApertureButton, CornerTicks, Diamond } from './Editorial';

interface CartDrawerProps {
  isOpen: boolean;
  colorwayId: ColorwayId;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onClearCart: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  colorwayId,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
}) => {
  const cw = COLORWAYS[colorwayId];
  const [promoInput, setPromoInput] = useState('');
  const [promoApplied, setPromoApplied] = useState(false);
  const [orderSubmitted, setOrderSubmitted] = useState(false);

  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const discount = promoApplied ? Math.round(subtotal * 0.1 * 100) / 100 : 0;
  const total = Math.max(0, subtotal - discount);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    if (promoInput.trim().toUpperCase() === 'FORMA10') {
      setPromoApplied(true);
    }
  };

  const handleCheckout = () => {
    setOrderSubmitted(true);
    window.setTimeout(() => {
      onClearCart();
    }, 400);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setOrderSubmitted(false);
              onClose();
            }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 290 }}
            className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-md bg-[#0C0E12] border-l border-white/10 flex flex-col"
          >
            {/* Header */}
            <div className="p-7 border-b border-white/[0.08] flex items-baseline justify-between">
              <div>
                <span className="font-mono text-[9px] uppercase tracking-[0.34em] text-white/35 block">
                  Forma Direct Dispatch
                </span>
                <h3 className="mt-1.5 text-2xl font-light tracking-[-0.02em] text-white">
                  Commission <em className="font-serif italic">Bag</em>
                </h3>
              </div>
              <button
                onClick={() => {
                  setOrderSubmitted(false);
                  onClose();
                }}
                className="font-mono text-[10px] uppercase tracking-[0.3em] text-white/45 hover:text-white transition-colors"
              >
                Close ×
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-7 space-y-6">
              {orderSubmitted ? (
                <div className="relative py-14 px-6 text-center space-y-5 bg-white/[0.012]">
                  <CornerTicks />
                  <span
                    className="inline-block w-3 h-3 rotate-45"
                    style={{
                      backgroundColor: cw.accentHex,
                      boxShadow: `0 0 18px ${cw.accentHex}`,
                    }}
                  />
                  <h4 className="text-2xl font-light tracking-[-0.02em] text-white">
                    Reserved · <em className="font-serif italic">#FRM-0294</em>
                  </h4>
                  <p className="text-sm text-white/50 font-light max-w-xs mx-auto leading-relaxed">
                    Your FORMA Solo Pro 02 commission has been queued for optical
                    casing assembly, laser etching, and acoustic calibration.
                  </p>
                  <div className="pt-2">
                    <ApertureButton
                      accent={cw.accentHex}
                      onClick={() => {
                        setOrderSubmitted(false);
                        onClose();
                      }}
                    >
                      Return to Studio
                    </ApertureButton>
                  </div>
                </div>
              ) : items.length === 0 ? (
                <div className="py-20 text-center space-y-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.34em] text-white/30">
                    Bag // Empty
                  </p>
                  <p className="text-sm text-white/50 font-light max-w-xs mx-auto leading-relaxed">
                    Select a finish, laser monogram, and silicone flange in the
                    studio to commission a build.
                  </p>
                </div>
              ) : (
                items.map((item) => {
                  const itemCw = COLORWAYS[item.colorway];
                  return (
                    <div
                      key={item.id}
                      className="relative p-5 bg-white/[0.014] space-y-4"
                    >
                      <CornerTicks size={8} />
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <div className="pt-1.5">
                            <Diamond color={itemCw.shellHex} size={10} active />
                          </div>
                          <div>
                            <h4 className="text-base font-light tracking-[-0.01em] text-white">
                              FORMA Solo Pro 02
                            </h4>
                            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45 mt-1">
                              {itemCw.name} · Tip {item.tipSize}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => onRemoveItem(item.id)}
                          className="font-mono text-[9px] uppercase tracking-[0.26em] text-white/30 hover:text-white transition-colors"
                        >
                          Remove
                        </button>
                      </div>

                      {(item.includeLanyard || item.engraving) && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[9px] uppercase tracking-[0.24em] text-white/50">
                          {item.includeLanyard && <span>+ Paracord Loop</span>}
                          {item.engraving && (
                            <span style={{ color: itemCw.accentHex }}>
                              // {item.engraving.toUpperCase()} //
                            </span>
                          )}
                        </div>
                      )}

                      <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between">
                        <div className="flex items-center gap-3 font-mono text-xs">
                          <button
                            onClick={() => onUpdateQty(item.id, -1)}
                            className="w-6 h-6 border border-white/15 hover:border-white/50 text-white/70 hover:text-white flex items-center justify-center transition-colors"
                          >
                            −
                          </button>
                          <span className="w-5 text-center text-white tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => onUpdateQty(item.id, 1)}
                            className="w-6 h-6 border border-white/15 hover:border-white/50 text-white/70 hover:text-white flex items-center justify-center transition-colors"
                          >
                            +
                          </button>
                        </div>
                        <span className="font-mono text-sm text-white tabular-nums">
                          ${item.unitPrice * item.quantity}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Checkout Footer */}
            {items.length > 0 && !orderSubmitted && (
              <div className="p-7 border-t border-white/[0.08] space-y-5 bg-[#090A0D]">
                <form
                  onSubmit={handleApplyPromo}
                  className="flex items-center gap-3 border-b border-white/15 pb-2"
                >
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="PROMO CODE (FORMA10)"
                    className="flex-1 bg-transparent font-mono text-[10px] uppercase tracking-[0.26em] text-white placeholder:text-white/25 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="font-mono text-[10px] uppercase tracking-[0.28em] text-white/55 hover:text-white transition-colors"
                  >
                    Apply
                  </button>
                </form>

                {promoApplied && (
                  <p
                    className="font-mono text-[10px] uppercase tracking-[0.26em]"
                    style={{ color: cw.accentHex }}
                  >
                    Code FORMA10 applied (−10%)
                  </p>
                )}

                <div className="space-y-2 font-mono text-[10px] uppercase tracking-[0.26em]">
                  <div className="flex justify-between text-white/45">
                    <span>Subtotal</span>
                    <span className="tabular-nums">${subtotal.toFixed(2)}</span>
                  </div>
                  {promoApplied && (
                    <div
                      className="flex justify-between"
                      style={{ color: cw.accentHex }}
                    >
                      <span>Privilege</span>
                      <span className="tabular-nums">−${discount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline text-sm text-white pt-3 border-t border-white/[0.08]">
                    <span>Total</span>
                    <span className="text-xl font-sans font-light tracking-[-0.02em] tabular-nums">
                      ${total.toFixed(2)}
                    </span>
                  </div>
                </div>

                <ApertureButton
                  primary
                  accent={cw.accentHex}
                  onClick={handleCheckout}
                  className="w-full"
                >
                  <span>Complete Reservation</span>
                  <span>→</span>
                </ApertureButton>
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
