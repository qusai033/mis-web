// Convert calendar inputs using the browser's local timezone, including DST.
export function localDateRange(first, last, from = '', through = '') {
  const parse = (day, clock) => {
    const date = new Date(day + 'T' + clock);
    const formatted = [date.getFullYear(), date.getMonth()+1, date.getDate()]
      .map((n,i)=>String(n).padStart(i===0?4:2,'0')).join('-');
    const time = [date.getHours(),date.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
    if (formatted!==day || time!==clock) throw new Error('Choose valid dates and local times.');
    return date;
  };
  const start=+parse(first,from || '00:00');
  const endDay=parse(last || first,through || '00:00');
  if (!through) endDay.setDate(endDay.getDate()+1);
  const end=+endDay+(through?59999:-1);
  if(start>end || end-start>32*86400000) throw new Error('Choose an ordered date range of at most 32 days.');
  return {start,end};
}

export const calendarFields = `<label>Start date<input type="date" data-range-first></label>
<label>Start time (optional)<input type="time" data-range-from></label>
<label>End date (optional)<input type="date" data-range-last></label>
<label>End time (optional)<input type="time" data-range-through></label>`;

export function readCalendar(root) {
  return localDateRange(...['first','last','from','through'].map(key=>root.querySelector('[data-range-'+key+']').value));
}
