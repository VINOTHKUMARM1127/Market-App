const pad = n => String(n).padStart(2, '0');
export function indiaSlot(value = Date.now()) {
  const d = new Date(new Date(value).getTime() + 330 * 60000);
  return { date: [pad(d.getUTCDate()), pad(d.getUTCMonth()+1), d.getUTCFullYear()].join('/'),
    time: pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) };
}
export function appointmentISO(date, time, now = Date.now()) {
  if (!date && !time) return null;
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw Error('Select a date and time together.');
  const [day, month, year] = date.split('/');
  const slot = new Date(year + '-' + month + '-' + day + 'T' + time + ':00+05:30');
  if (!Number.isFinite(+slot) || indiaSlot(slot).date !== date || +slot <= now)
    throw Error('Choose a valid future appointment date.');
  return slot.toISOString();
}
export function displaySlot(value) {
  const { date, time } = indiaSlot(value);
  return date + ' · ' + time + ' IST';
}
