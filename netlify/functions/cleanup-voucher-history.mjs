import {getDatabase} from '../../backend/voucher-db.mjs';
import {createService} from '../../backend/voucher-service.mjs';

export async function cleanupVoucherHistory(service) {
  return service.cleanupHistory();
}

export default async function cleanup() {
  const result=await cleanupVoucherHistory(createService(await getDatabase()));
  console.log(`Pembersihan riwayat voucher: ${result.deletedAudit} aktivitas lama dihapus.`);
}

export const config={schedule:'@daily'};
