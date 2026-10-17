/**
 * ReceiptModal — saves the receipt as an .html file and shares it.
 *
 * We intentionally skip expo-print's printToFileAsync because on Android
 * it uses the system PrintManager which is unreliable for silent PDF creation
 * (callback-based, can produce 0 pages silently on many devices/Android versions).
 *
 * Instead we write the receipt HTML to a file and share it via expo-sharing.
 * The user can open it in any browser and print/save as PDF from there.
 * This approach is 100% reliable across all Android versions.
 */
import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Modal, View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Animated, ActivityIndicator, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { useTheme } from '../context/ThemeContext';
import { buildReceiptHTML, formatMonth, formatDate } from '../utils/receiptUtils';

// ─── Row helper ───────────────────────────────────────────────────────────────
function ReceiptRow({ label, value, valueColor, C }) {
  return (
    <View style={[rStyles.row, { borderBottomColor: C.border }]}>
      <Text style={[rStyles.label, { color: C.textMuted }]}>{label}</Text>
      <Text style={[rStyles.value, { color: valueColor || C.text }]}>{value}</Text>
    </View>
  );
}
const rStyles = StyleSheet.create({
  row:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1 },
  label: { fontSize: 12, fontWeight: '600', flex: 1 },
  value: { fontSize: 13, fontWeight: '700', textAlign: 'right', flex: 1 },
});

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function ReceiptModal({
  visible, onClose, receiptData,
  instituteName, teacherName, teacherEmail,
}) {
  const { C, isDark } = useTheme();
  const slideAnim = useRef(new Animated.Value(500)).current;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Animated.spring(slideAnim, {
      toValue: visible ? 0 : 500,
      tension: 65, friction: 11, useNativeDriver: true,
    }).start();
  }, [visible]);

  // Write HTML to a cache file and return its URI
  const writeHTMLFile = useCallback(() => {
    const html = buildReceiptHTML({
      ...receiptData,
      instituteName: instituteName || 'EduLedger',
      teacherName:   teacherName   || 'Administrator',
      teacherEmail:  teacherEmail  || '',
    });

    const fileName = `${receiptData?.receiptNumber || 'receipt'}.html`;
    const file = new File(Paths.cache, fileName);
    file.write(html); // synchronous in new API
    return file.uri;
  }, [receiptData, instituteName, teacherName, teacherEmail]);

  const handleShare = async () => {
    setBusy(true);
    try {
      const uri      = writeHTMLFile();
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert('Not supported', 'File sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType:    'text/html',
        dialogTitle: `Receipt ${receiptData?.receiptNumber}`,
        UTI:         'public.html',
      });
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not share the receipt.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const src      = writeHTMLFile();
      const fileName = `${receiptData?.receiptNumber || 'receipt'}.html`;
      const dest     = new File(Paths.document, fileName);
      dest.write(await new File(src).text());

      Alert.alert(
        'Saved',
        `${fileName} saved to your files.`,
        [
          {
            text: 'Share',
            onPress: async () => {
              try {
                const canShare = await Sharing.isAvailableAsync();
                if (canShare) {
                  await Sharing.shareAsync(dest.uri, {
                    mimeType: 'text/html',
                    dialogTitle: `Receipt ${receiptData?.receiptNumber}`,
                    UTI: 'public.html',
                  });
                }
              } catch (e) {
                Alert.alert('Error', e.message);
              }
            },
          },
          { text: 'OK', style: 'cancel' },
        ]
      );
    } catch (err) {
      // fallback: just share from cache
      try {
        const uri      = writeHTMLFile();
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(uri, {
            mimeType: 'text/html',
            dialogTitle: `Receipt ${receiptData?.receiptNumber}`,
          });
        }
      } catch (e2) {
        Alert.alert('Error', e2.message || 'Could not save receipt.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (!receiptData) return null;

  const {
    receiptNumber, studentName, studentClass, studentPhone, parentName,
    month, status, amountDue, amountPaid, paidAt, notes,
  } = receiptData;

  const balance  = Math.max(0, amountDue - amountPaid);
  const isPaid   = status === 'full';
  const accent   = isPaid ? '#00C896' : '#FFB830';
  const accentBg = isPaid ? '#D6F7EF' : '#FFF3D6';
  const ru       = '\u20B9'; // ₹

  return (
    <Modal
      visible={visible} transparent animationType="fade"
      onRequestClose={onClose} statusBarTranslucent
    >
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <Animated.View style={[styles.sheet, { backgroundColor: C.surface, transform: [{ translateY: slideAnim }] }]}>
          <View style={{ flex: 1 }} onStartShouldSetResponder={() => true}>

            {/* ── Header ── */}
            <View style={[styles.sheetHeader, { backgroundColor: '#6C63FF' }]}>
              <View style={styles.headerLeft}>
                <View style={styles.headerIcon}>
                  <Ionicons name="receipt-outline" size={18} color="#fff" />
                </View>
                <View>
                  <Text style={styles.headerTitle}>Fee Receipt</Text>
                  <Text style={styles.headerSub}>{receiptNumber}</Text>
                </View>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                <Ionicons name="close" size={20} color="rgba(255,255,255,0.85)" />
              </TouchableOpacity>
            </View>

            <View style={[styles.dragHandle, { backgroundColor: C.border }]} />

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

              {/* Status */}
              <View style={[styles.statusChip, { backgroundColor: accentBg }]}>
                <Ionicons name={isPaid ? 'checkmark-circle' : 'remove-circle'} size={15} color={accent} />
                <Text style={[styles.statusChipText, { color: accent }]}>
                  {isPaid ? 'Full Payment' : 'Partial Payment (Half)'}
                </Text>
                <Text style={[styles.statusDate, { color: accent }]}>{formatDate(paidAt)}</Text>
              </View>

              {/* Institute */}
              <View style={[styles.instituteStrip, { backgroundColor: C.primaryGhost, borderColor: C.border }]}>
                <Ionicons name="school-outline" size={14} color="#6C63FF" />
                <Text style={[styles.instituteText, { color: '#6C63FF' }]} numberOfLines={1}>
                  {instituteName || 'EduLedger'}
                </Text>
              </View>

              {/* Student */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: C.textMuted }]}>STUDENT</Text>
                <ReceiptRow label="Name"   value={studentName}   C={C} />
                <ReceiptRow label="Class"  value={studentClass}  C={C} />
                {studentPhone ? <ReceiptRow label="Phone"  value={studentPhone} C={C} /> : null}
                {parentName   ? <ReceiptRow label="Parent" value={parentName}   C={C} /> : null}
              </View>

              {/* Payment */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: C.textMuted }]}>PAYMENT</Text>
                <ReceiptRow label="Month"       value={formatMonth(month)} C={C} />
                <ReceiptRow label="Receipt No." value={receiptNumber}      C={C} />
                <ReceiptRow label="Date"        value={formatDate(paidAt)} C={C} />
              </View>

              {/* Amounts */}
              <View style={[styles.amountBox, {
                backgroundColor: isDark ? '#1E1A3A' : '#F8F7FF', borderColor: C.border,
              }]}>
                <View style={styles.amountRow}>
                  <Text style={[styles.amountLabel, { color: C.textSecondary }]}>Monthly Fee</Text>
                  <Text style={[styles.amountValue, { color: C.text }]}>{ru}{amountDue.toLocaleString('en-IN')}</Text>
                </View>
                <View style={[styles.amountDivider, { backgroundColor: C.border }]} />
                <View style={styles.amountRow}>
                  <Text style={[styles.amountLabel, { color: C.textSecondary }]}>Amount Paid</Text>
                  <Text style={[styles.amountPaid, { color: accent }]}>{ru}{amountPaid.toLocaleString('en-IN')}</Text>
                </View>
                {balance > 0 && (
                  <>
                    <View style={[styles.amountDivider, { backgroundColor: C.border }]} />
                    <View style={styles.amountRow}>
                      <Text style={[styles.amountLabel, { color: C.textSecondary }]}>Balance Due</Text>
                      <Text style={[styles.amountBalance, { color: '#FF4D6A' }]}>{ru}{balance.toLocaleString('en-IN')}</Text>
                    </View>
                  </>
                )}
              </View>

              {!!notes && (
                <View style={[styles.notesBox, { backgroundColor: C.surfaceAlt, borderColor: '#6C63FF40' }]}>
                  <Ionicons name="document-text-outline" size={13} color="#6C63FF" />
                  <Text style={[styles.notesText, { color: C.textSecondary }]}>{notes}</Text>
                </View>
              )}

              <Text style={[styles.footerNote, { color: C.textMuted }]}>
                Computer-generated receipt · Issued by {teacherName || 'Administrator'}
              </Text>

              {/* Info tip */}
              <View style={[styles.tipBox, { backgroundColor: isDark ? '#1E1A3A' : '#F0EEFF' }]}>
                <Ionicons name="information-circle-outline" size={14} color="#6C63FF" />
                <Text style={[styles.tipText, { color: C.textSecondary }]}>
                  Tap "Share Receipt" to send via WhatsApp, Email or any app.
                  Open in a browser to print or save as PDF.
                </Text>
              </View>

            </ScrollView>

            {/* Buttons */}
            <View style={[styles.actions, { backgroundColor: C.surface, borderTopColor: C.border }]}>
              <TouchableOpacity
                style={[styles.actionBtn, styles.saveBtn, { borderColor: C.border }, busy && { opacity: 0.6 }]}
                onPress={handleSave} disabled={busy} activeOpacity={0.75}
              >
                {busy
                  ? <ActivityIndicator size="small" color="#6C63FF" />
                  : <Ionicons name="download-outline" size={18} color="#6C63FF" />
                }
                <Text style={[styles.saveBtnText, { color: '#6C63FF' }]}>Save</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, styles.shareBtn, busy && { opacity: 0.6 }]}
                onPress={handleShare} disabled={busy} activeOpacity={0.75}
              >
                {busy
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Ionicons name="share-outline" size={18} color="#fff" />
                }
                <Text style={styles.shareBtnText}>Share Receipt</Text>
              </TouchableOpacity>
            </View>

          </View>
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay:        { flex: 1, backgroundColor: 'rgba(10,10,26,0.6)', justifyContent: 'flex-end' },
  sheet:          { borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '92%', overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: { width: 0, height: -6 }, elevation: 24 },
  sheetHeader:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  headerLeft:     { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIcon:     { width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
  headerTitle:    { fontSize: 17, fontWeight: '900', color: '#fff' },
  headerSub:      { fontSize: 11, color: 'rgba(255,255,255,0.72)', marginTop: 1, fontWeight: '600' },
  closeBtn:       { width: 32, height: 32, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
  dragHandle:     { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginVertical: 10 },
  scrollContent:  { paddingHorizontal: 20, paddingBottom: 16 },
  statusChip:     { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingVertical: 9, paddingHorizontal: 14, marginBottom: 12 },
  statusChipText: { fontSize: 13, fontWeight: '800', flex: 1 },
  statusDate:     { fontSize: 11, fontWeight: '600' },
  instituteStrip: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1, marginBottom: 16 },
  instituteText:  { fontSize: 13, fontWeight: '800', flex: 1 },
  section:        { marginBottom: 16 },
  sectionTitle:   { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, marginBottom: 4, textTransform: 'uppercase' },
  amountBox:      { borderRadius: 16, borderWidth: 1.5, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 16 },
  amountRow:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 },
  amountDivider:  { height: 1, marginVertical: 2 },
  amountLabel:    { fontSize: 13, fontWeight: '600' },
  amountValue:    { fontSize: 14, fontWeight: '800' },
  amountPaid:     { fontSize: 18, fontWeight: '900' },
  amountBalance:  { fontSize: 13, fontWeight: '800' },
  notesBox:       { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 12, borderLeftWidth: 3, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 12 },
  notesText:      { fontSize: 12, fontWeight: '600', flex: 1, lineHeight: 18 },
  footerNote:     { fontSize: 10, textAlign: 'center', marginBottom: 12, lineHeight: 16 },
  tipBox:         { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 12, padding: 12, marginBottom: 4 },
  tipText:        { fontSize: 11, flex: 1, lineHeight: 16 },
  actions:        { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: 1 },
  actionBtn:      { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 14, borderRadius: 16 },
  saveBtn:        { borderWidth: 1.5 },
  saveBtnText:    { fontSize: 14, fontWeight: '800' },
  shareBtn:       { backgroundColor: '#6C63FF' },
  shareBtnText:   { fontSize: 14, fontWeight: '800', color: '#fff' },
});
