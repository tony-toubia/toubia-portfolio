// Shared by the isolated signed receiver and authenticated Shippo test reads.
export function carrierEvent(data,now=Date.now()) {
    const scan=data?.tracking_status;
    const tracking=data?.tracking_number;
    if (data?.carrier!=='usps' || data.test===false || typeof tracking!=='string' ||
        !/^\d{8,34}$/.test(tracking) || !['TRANSIT','DELIVERED','FAILURE','RETURNED'].includes(scan?.status)) return;
    const time=typeof scan.status_date==='string'?Date.parse(scan.status_date):NaN;
    if (!Number.isFinite(time) || time<=0 || time>now+300000) return;
    return {tracking,status:scan.status.toLowerCase(),updated:time};
}
