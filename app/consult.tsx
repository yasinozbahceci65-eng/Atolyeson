import { View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView, Alert, ActivityIndicator, Linking, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ArrowLeft, Send, MessageCircle } from 'lucide-react-native';
import { Colors } from '@/lib/colors';

const WHATSAPP_NUMBER = '905537743488';

export default function ConsultScreen() {
  const { type } = useLocalSearchParams<{ type: string }>();
  const router = useRouter();
  const isUsta = type === 'usta';
  const [description, setDescription] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!description.trim()) { Alert.alert('Uyarı', 'Lütfen açıklama yazın'); return; }
    setSending(true);

    const prefix = isUsta ? 'Ustaya Danışma' : 'Mimara Danışma';
    const message = `${prefix}\n\n${description.trim()}`;
    const encodedMessage = encodeURIComponent(message);
    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodedMessage}`;
    const nativeWhatsappUrl = `whatsapp://send?phone=${WHATSAPP_NUMBER}&text=${encodedMessage}`;

    try {
      if (Platform.OS !== 'web') {
        try {
          await Linking.openURL(nativeWhatsappUrl);
        } catch {
          await Linking.openURL(whatsappUrl);
        }
      } else {
        await Linking.openURL(whatsappUrl);
      }
      setSending(false);
      router.back();
    } catch {
      setSending(false);
      Alert.alert('WhatsApp açılamadı', 'WhatsApp uygulaması açılamadı. Lütfen tekrar deneyin.');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft color={Colors.white} size={22} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{isUsta ? 'Ustaya Danış' : 'Mimara Danış'}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.infoCard}>
          <View style={[styles.infoIcon, { backgroundColor: isUsta ? '#FEF3C7' : '#DBEAFE' }]}>
            <MessageCircle color={isUsta ? Colors.secondary : Colors.primary} size={24} />
          </View>
          <View style={styles.infoBody}>
            <Text style={styles.infoTitle}>{isUsta ? 'Usta ile İletişim' : 'Mimar ile İletişim'}</Text>
            <Text style={styles.infoDesc}>
              {isUsta
                ? 'Sorununuzu veya sorununuzu detaylıca yazın. Gönder butonuna bastığınızda mesajınız doğrudan WhatsApp üzerinden ustaya iletilir.'
                : 'Proje veya tasarım sorularınızı detaylıca yazın. Mesajınız doğrudan WhatsApp üzerinden mimara iletilir.'}
            </Text>
          </View>
        </View>

        <Text style={styles.label}>Açıklama *</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={description}
          onChangeText={setDescription}
          placeholder="Sorunuzu veya sorununuzu detaylıca açıklayın..."
          multiline
          numberOfLines={5}
          textAlignVertical="top"
        />

        <TouchableOpacity style={styles.sendBtn} onPress={send} disabled={sending}>
          {sending ? <ActivityIndicator color={Colors.white} /> : <>
            <Send color={Colors.white} size={20} />
            <Text style={styles.sendBtnText}>Gönder</Text>
          </>}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.neutral50 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 60, paddingBottom: 12, backgroundColor: Colors.primary,
  },
  backBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontFamily: 'Inter-SemiBold', fontSize: 17, color: Colors.white },
  scroll: { flex: 1, paddingHorizontal: 20 },
  scrollContent: { paddingTop: 20, paddingBottom: 40 },
  infoCard: {
    flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 16, padding: 16, marginBottom: 20,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  infoIcon: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  infoBody: { flex: 1, marginLeft: 14 },
  infoTitle: { fontFamily: 'Inter-SemiBold', fontSize: 15, color: Colors.neutral800 },
  infoDesc: { fontFamily: 'Inter-Regular', fontSize: 13, color: Colors.neutral500, marginTop: 4, lineHeight: 18 },
  label: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: Colors.neutral600, marginBottom: 8, marginTop: 16 },
  input: {
    backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
    fontFamily: 'Inter-Regular', fontSize: 15, color: Colors.neutral800,
    borderWidth: 1, borderColor: Colors.neutral200,
  },
  textArea: { minHeight: 120, paddingTop: 12 },
  sendBtn: {
    flexDirection: 'row', backgroundColor: Colors.primary, borderRadius: 14,
    paddingVertical: 16, justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 24,
  },
  sendBtnText: { fontFamily: 'Inter-SemiBold', fontSize: 16, color: Colors.white },
});
