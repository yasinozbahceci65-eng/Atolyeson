import { View, Text, StyleSheet, TouchableOpacity, TextInput, Image, ScrollView, Alert, ActivityIndicator, Linking, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, useCallback } from 'react';
import { ArrowLeft, Camera, Image as ImageIcon, Send, MessageCircle, X } from 'lucide-react-native';
import { Colors } from '@/lib/colors';
import * as ImagePicker from 'expo-image-picker';
import { File as FSFile } from 'expo-file-system';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase';

const WHATSAPP_NUMBER = '905537743488';

export default function ConsultScreen() {
  const { type } = useLocalSearchParams<{ type: string }>();
  const router = useRouter();
  const isUsta = type === 'usta';
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoType, setPhotoType] = useState<string>('image/jpeg');
  const [description, setDescription] = useState('');
  const [sending, setSending] = useState(false);

  const pickImage = useCallback(async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('İzin gerekli', 'Fotoğraf seçmek için kamera erişim izni verin');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      setPhoto(result.assets[0].uri);
      setPhotoType(result.assets[0].mimeType || 'image/jpeg');
    }
  }, []);

  const pickFromGallery = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('İzin gerekli', 'Galeri erişim izni verin');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      setPhoto(result.assets[0].uri);
      setPhotoType(result.assets[0].mimeType || 'image/jpeg');
    }
  }, []);

  const send = async () => {
    if (!description.trim()) { Alert.alert('Uyarı', 'Lütfen açıklama yazın'); return; }
    if (!photo) { Alert.alert('Uyarı', 'Lütfen fotoğraf yükleyin'); return; }
    setSending(true);

    let photoUrl: string | null = null;
    const prefix = isUsta ? 'Ustaya Danışma' : 'Mimara Danışma';
    const message = `${prefix}\n\n${description.trim()}`;

    // Layer 1: upload via edge function (server-side service key, most reliable)
    try {
      let uploadBody: Blob | ArrayBuffer;
      let contentType = photoType.startsWith('image/') ? photoType : 'image/jpeg';

      if (Platform.OS === 'web') {
        const response = await fetch(photo);
        if (!response.ok) throw new Error('photo_fetch_failed');
        uploadBody = await response.blob();
        if (uploadBody.size === 0) throw new Error('empty_photo');
        if ((uploadBody as Blob).type.startsWith('image/')) contentType = (uploadBody as Blob).type;
      } else {
        const localFile = new FSFile(photo);
        const bytes = await localFile.bytes();
        if (bytes.byteLength === 0) throw new Error('empty_photo');
        uploadBody = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      }

      if ((uploadBody as Blob).size > 8 * 1024 * 1024 && uploadBody instanceof Blob) throw new Error('photo_too_large');
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) contentType = 'image/jpeg';

      const fnResponse = await fetch(`${SUPABASE_URL}/functions/v1/consult-upload`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'apikey': SUPABASE_ANON_KEY,
          'Content-Type': contentType,
        },
        body: uploadBody as Blob,
      });

      if (fnResponse.ok) {
        const fnData = await fnResponse.json().catch(() => null);
        if (fnData?.url) photoUrl = fnData.url;
      }
    } catch {
      // Edge function upload failed — try remaining layers
    }

    // Layer 2: direct Supabase Storage upload from the app
    if (!photoUrl) {
      try {
        let uploadBody: Blob | ArrayBuffer;
        let contentType = photoType.startsWith('image/') ? photoType : 'image/jpeg';

        if (Platform.OS === 'web') {
          const response = await fetch(photo);
          if (!response.ok) throw new Error('photo_fetch_failed');
          uploadBody = await response.blob();
          if ((uploadBody as Blob).type.startsWith('image/')) contentType = (uploadBody as Blob).type;
        } else {
          const localFile = new FSFile(photo);
          const bytes = await localFile.bytes();
          uploadBody = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        }
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) contentType = 'image/jpeg';
        const extension = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
        const fileName = `consult/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from('consult-photos')
          .upload(fileName, uploadBody, { contentType, cacheControl: '3600', upsert: false });
        if (!uploadError) {
          const { data } = supabase.storage.from('consult-photos').getPublicUrl(fileName);
          if (data.publicUrl) photoUrl = data.publicUrl;
        }
      } catch {}
    }

    // Layer 3: store the photo in the consult_photos table and link to the
    // edge function that serves it back as an image
    if (!photoUrl) {
      try {
        let bytes: Uint8Array;
        if (Platform.OS === 'web') {
          const response = await fetch(photo);
          if (!response.ok) throw new Error('photo_fetch_failed');
          bytes = new Uint8Array(await response.arrayBuffer());
        } else {
          bytes = await new FSFile(photo).bytes();
        }
        if (bytes.byteLength > 0) {
          let binary = '';
          const chunk = 0x8000;
          for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
          }
          const contentType = ['image/jpeg', 'image/png', 'image/webp'].includes(photoType) ? photoType : 'image/jpeg';
          const { data: row, error: insertError } = await supabase
            .from('consult_photos')
            .insert({ photo_data: btoa(binary), content_type: contentType })
            .select('id')
            .maybeSingle();
          if (!insertError && row?.id) {
            photoUrl = `${SUPABASE_URL}/functions/v1/consult-upload?id=${row.id}`;
          }
        }
      } catch {}
    }

    setSending(false);

    const fullMessage = photoUrl
      ? `${message}\n\nFotoğraf Linki:\n${photoUrl}`
      : `${message}\n\nFotoğraf yükleme bağlantısı oluşturulamadı.`;
    const encodedMessage = encodeURIComponent(fullMessage);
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
      router.back();
    } catch {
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
                ? 'Sorunlu bölgenin fotoğrafını yükleyin ve açıklama yazın. Gönder butonuna bastığınızda fotoğraf güvenli şekilde yüklenir ve WhatsApp doğrudan açılır.'
                : 'Proje veya tasarım sorularınızı fotoğraf ekleyerek mimara iletin. Fotoğraf linki ve açıklamanız WhatsApp mesajına eklenir.'}
            </Text>
          </View>
        </View>

        <Text style={styles.label}>Fotoğraf Yükle *</Text>
        {photo ? (
          <View style={styles.photoPreview}>
            <Image source={{ uri: photo }} style={styles.photoImage} />
            <TouchableOpacity style={styles.photoRemove} onPress={() => setPhoto(null)}>
              <X color={Colors.white} size={16} />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.photoButtons}>
            <TouchableOpacity style={styles.photoBtn} onPress={pickImage}>
              <Camera color={Colors.primary} size={24} />
              <Text style={styles.photoBtnText}>Kamera ile Çek</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.photoBtn} onPress={pickFromGallery}>
              <ImageIcon color={Colors.primary} size={24} />
              <Text style={styles.photoBtnText}>Galeriden Seç</Text>
            </TouchableOpacity>
          </View>
        )}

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

        <Text style={styles.note}>
          Not: Fotoğraf yüklenir ve açıklamanız fotoğraf bağlantısıyla birlikte doğrudan WhatsApp numarasına gönderilir.
        </Text>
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
  photoButtons: { flexDirection: 'row', gap: 12 },
  photoBtn: {
    flex: 1, backgroundColor: Colors.white, borderRadius: 12, paddingVertical: 24,
    alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1.5, borderColor: Colors.neutral200, borderStyle: 'dashed',
  },
  photoBtnText: { fontFamily: 'Inter-Medium', fontSize: 13, color: Colors.neutral600 },
  photoPreview: { position: 'relative', borderRadius: 14, overflow: 'hidden' },
  photoImage: { width: '100%', height: 200, borderRadius: 14 },
  photoRemove: {
    position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center',
  },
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
  note: { fontFamily: 'Inter-Regular', fontSize: 12, color: Colors.neutral400, textAlign: 'center', marginTop: 16, lineHeight: 17 },
});
