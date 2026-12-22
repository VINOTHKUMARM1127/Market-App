import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { addMonths, format, getDaysInMonth, startOfMonth, set } from 'date-fns';
import { COLORS, SPACING } from '../constants/theme';

export function Calendar({ date, onPick, events = [], futureOnly = false }) {
  const [month, setMonth] = useState(() => startOfMonth(date));
  const busy = new Set(events.map(value => format(new Date(value), 'yyyy-MM-dd')));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return <View style={styles.panel}>
    <View style={styles.row}>
      <TouchableOpacity accessibilityLabel="Previous month" onPress={() => setMonth(addMonths(month, -1))}>
        <Text style={styles.option}>‹ Prev</Text>
      </TouchableOpacity>
      <Text style={styles.option}>{format(month, 'MMMM yyyy')}</Text>
      <TouchableOpacity accessibilityLabel="Next month" onPress={() => setMonth(addMonths(month, 1))}>
        <Text style={styles.option}>Next ›</Text>
      </TouchableOpacity>
    </View>
    <View style={styles.grid}>
      {['Su','Mo','Tu','We','Th','Fr','Sa'].map(day => <Text key={day} style={styles.day}>{day}</Text>)}
      {Array.from({ length: month.getDay() }, (_, i) => <View key={'pad'+i} style={styles.cell} />)}
      {Array.from({ length: getDaysInMonth(month) }, (_, i) => {
        const d = set(month, { date: i + 1 });
        const selected = d.toDateString() === date.toDateString();
        const disabled = futureOnly && d < today;
        const marked = busy.has(format(d, 'yyyy-MM-dd'));
        return <TouchableOpacity key={i} accessibilityRole="button"
          accessibilityLabel={format(d, 'PPP') + (marked ? ', appointment' : '')}
          accessibilityState={{ selected, disabled }} disabled={disabled}
          style={[styles.cell, selected && styles.chosen, disabled && { opacity: 0.35 }]}
          onPress={() => onPick(set(d, { hours: date.getHours(), minutes: date.getMinutes() }))}>
          <Text style={[styles.option, marked && styles.marked]}>{i + 1}{marked ? '•' : ''}</Text>
        </TouchableOpacity>;
      })}
    </View>
  </View>;
}

export default function AppointmentPicker({ date, onPick }) {
  const [open, setOpen] = useState(false);
  return <View>
    <TouchableOpacity accessibilityRole="button" onPress={() => setOpen(!open)}>
      <Text style={styles.option}>{format(date, 'EEE, dd MMM yyyy · HH:mm')}   {open ? 'Done' : 'Change'}</Text>
    </TouchableOpacity>
    {open && <>
      <Calendar date={date} onPick={onPick} futureOnly />
      {['hours', 'minutes'].map(unit => <View style={styles.row} key={unit}>
        <Text style={styles.option}>{unit === 'hours' ? 'Hour' : 'Min'}</Text>
        <ScrollView horizontal nestedScrollEnabled>
          {Array.from({ length: unit === 'hours' ? 24 : 60 }, (_, value) =>
            <TouchableOpacity key={value} onPress={() => onPick(set(date, { [unit]: value }))}
              style={value === (unit === 'hours' ? date.getHours() : date.getMinutes()) && styles.chosen}>
              <Text style={styles.option}>{String(value).padStart(2,'0')}</Text>
            </TouchableOpacity>)}
        </ScrollView>
      </View>)}
    </>}
  </View>;
}

const styles = StyleSheet.create({
  panel: { paddingVertical: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.28%', alignItems: 'center', justifyContent: 'center', minHeight: 40 },
  day: { width: '14.28%', color: COLORS.textSecondary, textAlign: 'center' },
  option: { color: COLORS.textPrimary, fontSize: 13, paddingHorizontal: 6, paddingVertical: 12 },
  chosen: { backgroundColor: COLORS.brand + '35', borderRadius: 8 },
  marked: { color: COLORS.brand, fontWeight: '700' },
});
