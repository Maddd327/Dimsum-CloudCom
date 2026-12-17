import { requireValue } from './voucher-pricing.mjs';

const nextStatus = {
  received: ['processing', 'cancelled'],
  processing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: []
};
const paymentChanges = {
  QRIS: { review: ['verified', 'rejected'], rejected: ['review', 'verified'], verified: [] },
  COD: { unpaid: ['verified'], verified: [] }
};

export function orderProgress(order) {
  return {
    fulfillment: order.fulfillment || 'received',
    paymentStatus: order.paymentStatus || (order.method === 'QRIS' ? 'review' : 'unpaid')
  };
}

export function listOperationalOrders(state, input) {
  const search = String(input.search || '').trim().slice(0, 100).toLowerCase();
  const offset = Number(input.offset || 0);
  requireValue(Number.isSafeInteger(offset) && offset >= 0, 'PAGE', 'Halaman tidak valid.');
  const orders = Object.values(state.orders)
    .filter(order => order.status === 'confirmed' && (!search ||
      [order.reference, order.customer.customerName, order.customer.customerPhone]
        .some(value => value.toLowerCase().includes(search))))
    .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  return { orders: orders.slice(offset, offset + 30).map(order => ({
    id: order.id, reference: order.reference, method: order.method, createdAt: order.createdAt,
    customer: order.customer, pricing: order.pricing, proofId: order.proofId || null,
    ...orderProgress(order), events: (order.operations || []).slice(-10)
  })), total: orders.length };
}

export function changeOrder(state, input, now) {
  const order = typeof input.id === 'string' && Object.hasOwn(state.orders, input.id) && state.orders[input.id];
  requireValue(order?.status === 'confirmed', 'ORDER', 'Pesanan belum tersedia di antrean.', 404);
  const before = orderProgress(order);
  const field = input.field;
  requireValue(field === 'fulfillment' || field === 'paymentStatus', 'STATUS', 'Status tidak valid.');
  const value = input.value;
  if (before[field] === value) return { progress: before };
  requireValue(before[field] === input.expected, 'ORDER_CHANGED', 'Pesanan sudah diperbarui. Muat ulang daftar.', 409);
  const allowed = field === 'fulfillment' ? nextStatus[before.fulfillment] :
    paymentChanges[order.method]?.[before.paymentStatus];
  requireValue(allowed?.includes(value), 'STATUS', 'Perubahan status ini tidak diizinkan.', 409);
  requireValue(before.fulfillment !== 'cancelled', 'STATUS', 'Pesanan sudah dibatalkan.', 409);
  if (field === 'fulfillment' && value === 'cancelled') {
    requireValue(before.paymentStatus !== 'verified', 'PAYMENT', 'Pembayaran terverifikasi perlu diselesaikan sebelum pembatalan.', 409);
  }
  if (field === 'fulfillment' && (value === 'completed' || (value !== 'cancelled' && order.method === 'QRIS'))) {
    requireValue(before.paymentStatus === 'verified', 'PAYMENT', 'Pembayaran harus dicatat terlebih dahulu.', 409);
  }
  order[field] = value;
  (order.operations ||= []).push({ field, from: before[field], to: value, at: now });
  return { progress: orderProgress(order) };
}
