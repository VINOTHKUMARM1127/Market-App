import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { indiaSlot, appointmentISO } from './appointment';

const pad = n => String(n).padStart(2,'0');
function key(date) { return date.split('/').reverse().join(''); }
export function Calendar({ date, onPick, events = [], futureOnly = false, accent, translate = s => s, locale = 'en-IN' }) {
  const today = indiaSlot().date;
  const [, month, year] = (date || today).split('/').map(Number);
  const [cursor, move] = useState(() => new Date(year, month - 1, 1));
  const y = cursor.getFullYear(), m = cursor.getMonth();
  const busy = new Set(events.map(value => indiaSlot(value).date));
  return <View>
    <View style={styles.row}>
      <TouchableOpacity onPress={() => move(new Date(y, m - 1, 1))}><Text style={styles.option}>{translate('‹ Prev')}</Text></TouchableOpacity>
      <Text>{cursor.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</Text>
      <TouchableOpacity onPress={() => move(new Date(y, m + 1, 1))}><Text style={styles.option}>{translate('Next ›')}</Text></TouchableOpacity>
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: 7 }, (_, i) => <Text style={{ width:'14.28%', textAlign:'center' }} key={i}>
        {new Date(2023,0,1+i).toLocaleDateString(locale,{weekday:'short'})}</Text>)}
      {Array.from({ length: cursor.getDay() }, (_, i) => <View key={'pad'+i} style={styles.cell} />)}
      {Array.from({ length: new Date(y,m+1,0).getDate() }, (_, i) => {
        const value = [pad(i+1), pad(m+1), y].join('/');
        const disabled = futureOnly && key(value) < key(today);
        const selected = value === date;
        return <TouchableOpacity key={value} accessibilityRole="button" accessibilityLabel={value}
          accessibilityState={{ selected, disabled }} disabled={disabled}
          style={[styles.cell, selected && { backgroundColor: accent + '35' }, disabled && { opacity: 0.3 }]}
          onPress={() => onPick(value)}>
          <Text style={busy.has(value) && { color: accent, fontWeight:'700' }}>{i+1}{busy.has(value) ? '•' : ''}</Text>
        </TouchableOpacity>;
      })}
    </View>
  </View>;
}

export default function AppointmentPicker({ date, time, onChange, accent, translate = s => s,
  locale, showDate = true, showTime = true, clearable = false }) {
  const [open, set] = useState(null);
  const [hour, setHour] = useState(time?.slice(0,2));
  const [now, tick] = useState(Date.now);
  React.useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [open]);
  function valid(value) {
    try { return !!appointmentISO(date, value, now); } catch { return false; }
  }
  function options(count) {
    return <ScrollView horizontal nestedScrollEnabled>{Array.from({ length: count }, (_, i) => {
      const value = pad(i);
      const disabled = !valid(count === 24 ? value + ':59' : hour + ':' + value);
      const selected = count === 24 ? value === hour : time === hour + ':' + value;
      return <TouchableOpacity key={i} disabled={disabled} accessibilityRole="button"
        style={[selected && { backgroundColor: accent + '35' }, disabled && { opacity: 0.3 }]}
        onPress={() => {
          if (count === 24) { setHour(value); return; }
          const slot = hour + ':' + value;
          if (valid(slot)) { onChange(date, slot); set(null); }
        }}><Text style={styles.option}>{value}</Text></TouchableOpacity>;
    })}</ScrollView>;
  }
  return <View>
    {showDate && <TouchableOpacity accessibilityRole="button" onPress={() => { tick(Date.now()); set(open === 'date' ? null : 'date'); }}>
      <Text style={[styles.option, {color:accent}]}>{translate('Date')} · {date || 'DD/MM/YYYY'}</Text></TouchableOpacity>}
    {open === 'date' && <Calendar date={date} futureOnly accent={accent} translate={translate} locale={locale}
      onPick={value => {
        let keep;
        try { keep = appointmentISO(value, time); } catch { keep = null; }
        onChange(value, keep ? time : ''); setHour(keep ? time.slice(0,2) : null); set(null);
      }} />}
    {showTime && <TouchableOpacity accessibilityRole="button" disabled={!date} onPress={() => { tick(Date.now()); set(open === 'time' ? null : 'time'); }}>
      <Text style={[styles.option, {color:date ? accent : '#697386'}]}>{translate('Time')} · {time || 'HH:mm'} IST</Text></TouchableOpacity>}
    {open === 'time' && date && <View>
      <Text>{translate('Hour')}</Text>{options(24)}
      {hour && <><Text>{translate('Minute')}</Text>{options(60)}</>}
    </View>}
    {clearable && !!(date || time) && <TouchableOpacity onPress={() => { onChange('', ''); setHour(null); set(null); }}>
      <Text style={styles.option}>{translate('Clear')}</Text></TouchableOpacity>}
  </View>;
}
const styles = StyleSheet.create({
  row: { flexDirection:'row', justifyContent:'space-between', alignItems:'center' },
  cell: { width:'14.28%', minHeight:40, alignItems:'center', justifyContent:'center', borderRadius:8 },
  option: { fontSize:14, paddingVertical:12, paddingHorizontal:10 },
});
