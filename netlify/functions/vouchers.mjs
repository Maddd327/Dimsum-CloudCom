import {voucherApi} from '../../backend/voucher-api.mjs';
export default (request,context) => voucherApi(request,context.ip);
export const config={path:'/api/vouchers'};
